"""
soundcloud_client.py — Intégration officielle API SoundCloud (OAuth 2.1 + PKCE & Client Credentials)
en Python 3 pur (zéro dépendance externe).

Fonctionnalités :
- Configuration locale (client_id / client_secret) stockée dans .soundcloud_config.json (ignoré par git)
- Authentification OAuth 2.1 Client Credentials (recherche + URLs publiques de pistes & playlists)
- Authentification OAuth 2.1 Authorization Code + PKCE (accès aux Likes & Playlists de votre compte)
- Résolution d'URL SoundCloud (/resolve), recherche (/tracks), Likes (/me/likes/tracks), Playlists (/me/playlists)
- Streaming audio en mémoire via /tracks/{id}/streams (supporte Progressive HTTP MP3, HLS fMP4, HLS ADTS AAC & HLS MPEG-TS)
  sans jamais enregistrer de fichier audio sur le disque !
"""

import base64
import hashlib
import ipaddress
import json
import os
import re
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

API_BASE = "https://api.soundcloud.com"
AUTH_URL = "https://secure.soundcloud.com/authorize"
TOKEN_URL = "https://secure.soundcloud.com/oauth/token"
MAX_JSON_BYTES = 4 * 1024 * 1024
MAX_AUDIO_BYTES = 80 * 1024 * 1024


def _assert_safe_https_url(url: str) -> urllib.parse.ParseResult:
    """Empêche les requêtes SSRF vers localhost ou des adresses IP privées/locales."""
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not host:
        raise SoundCloudError("URL de flux externe non sécurisée (HTTPS requis).", 400)
    if host in ("localhost", "localhost.localdomain") or host.endswith(".local"):
        raise SoundCloudError("Hôte local interdit pour un flux distant.", 403)
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise SoundCloudError("Adresse IP locale/privée interdite pour un flux distant.", 403)
    except ValueError:
        pass
    return parsed


def _read_bounded(resp, max_bytes: int) -> bytes:
    data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise SoundCloudError("Flux audio ou réponse SoundCloud trop volumineuse.", 413)
    return data


class SoundCloudError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


class SoundCloudClient:
    def __init__(self, config_path: Path):
        self.config_path = config_path
        self._lock = threading.Lock()
        self._pkce_states: Dict[str, Dict[str, Any]] = {}
        self.state: Dict[str, Any] = {
            "client_id": "",
            "client_secret": "",
            "app_access_token": "",
            "app_expires_at": 0,
            "user_access_token": "",
            "user_refresh_token": "",
            "user_expires_at": 0,
            "user_info": None,
        }
        self._load_config()

    def _load_config(self) -> None:
        if self.config_path.is_file():
            try:
                data = json.loads(self.config_path.read_text(encoding="utf-8"))
                self.state.update(data)
            except Exception:
                pass
        # Optional env overrides
        if os.environ.get("SOUNDCLOUD_CLIENT_ID"):
            self.state["client_id"] = os.environ["SOUNDCLOUD_CLIENT_ID"].strip()
        if os.environ.get("SOUNDCLOUD_CLIENT_SECRET"):
            self.state["client_secret"] = os.environ["SOUNDCLOUD_CLIENT_SECRET"].strip()

    def _save_config(self) -> None:
        try:
            payload = json.dumps(self.state, indent=2, ensure_ascii=False).encode("utf-8")
            tmp_path = self.config_path.with_suffix(".json.tmp")
            fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            try:
                os.write(fd, payload)
            finally:
                os.close(fd)
            try:
                os.chmod(tmp_path, 0o600)
            except OSError:
                pass
            os.replace(tmp_path, self.config_path)
        except Exception:
            pass

    def get_public_status(self, port: int = 8080) -> Dict[str, Any]:
        with self._lock:
            now = time.time()
            has_creds = bool(self.state["client_id"] and self.state["client_secret"])
            app_connected = bool(self.state["app_access_token"] and self.state["app_expires_at"] > now + 30)
            user_connected = bool(
                (self.state["user_access_token"] and self.state["user_expires_at"] > now + 30)
                or self.state["user_refresh_token"]
            )
            return {
                "configured": has_creds,
                "client_id_preview": (self.state["client_id"][:6] + "…") if self.state["client_id"] else "",
                "app_connected": app_connected,
                "user_connected": user_connected,
                "user": self.state["user_info"],
                "redirect_uri": f"http://127.0.0.1:{port}/api/soundcloud/callback",
            }

    def configure(self, client_id: str, client_secret: str) -> Dict[str, Any]:
        cid = client_id.strip()
        csec = client_secret.strip()
        if not cid or not csec:
            raise SoundCloudError("Client ID et Client Secret sont requis.", 400)

        with self._lock:
            self.state["client_id"] = cid
            self.state["client_secret"] = csec
            self.state["app_access_token"] = ""
            self.state["app_expires_at"] = 0
            self._save_config()

        # Verify immediately with OAuth 2.1 client_credentials flow
        self._ensure_app_token(force_refresh=True)
        return self.get_public_status()

    def disconnect_user(self) -> None:
        with self._lock:
            self.state["user_access_token"] = ""
            self.state["user_refresh_token"] = ""
            self.state["user_expires_at"] = 0
            self.state["user_info"] = None
            self._save_config()

    def clear_all(self) -> None:
        with self._lock:
            for k in list(self.state.keys()):
                self.state[k] = None if k == "user_info" else (0 if k.endswith("_at") else "")
            if self.config_path.exists():
                try:
                    self.config_path.unlink()
                except OSError:
                    pass

    # ==================== OAUTH 2.1 + PKCE ====================

    def _post_token(self, form_params: Dict[str, str], use_basic_auth: bool = False) -> Dict[str, Any]:
        body = urllib.parse.urlencode(form_params).encode("utf-8")
        headers = {
            "Accept": "application/json; charset=utf-8",
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "MixDeckStudio/1.0",
        }
        if use_basic_auth:
            raw = f"{self.state['client_id']}:{self.state['client_secret']}".encode("utf-8")
            headers["Authorization"] = "Basic " + base64.b64encode(raw).decode("ascii")

        req = urllib.request.Request(TOKEN_URL, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return json.loads(_read_bounded(resp, MAX_JSON_BYTES).decode("utf-8"))
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            raise SoundCloudError(
                f"Authentification SoundCloud refusée (HTTP {e.code}). Vérifiez votre Client ID / Secret. {err_body[:180]}",
                status=e.code,
            )
        except urllib.error.URLError as e:
            raise SoundCloudError(f"Impossible de joindre SoundCloud : {e.reason}", status=502)

    def _ensure_app_token(self, force_refresh: bool = False) -> str:
        with self._lock:
            if not self.state["client_id"] or not self.state["client_secret"]:
                raise SoundCloudError("SoundCloud n'est pas configuré (Client ID / Client Secret manquants).", 401)
            if not force_refresh and self.state["app_access_token"] and self.state["app_expires_at"] > time.time() + 45:
                return self.state["app_access_token"]

        token_data = self._post_token(
            {"grant_type": "client_credentials"},
            use_basic_auth=True,
        )
        access = token_data.get("access_token")
        if not access:
            raise SoundCloudError("Réponse OAuth SoundCloud invalide (access_token absent).", 502)
        expires_in = int(token_data.get("expires_in") or 3600)

        with self._lock:
            self.state["app_access_token"] = access
            self.state["app_expires_at"] = time.time() + expires_in
            self._save_config()
        return access

    def start_user_oauth(self, redirect_uri: str) -> str:
        with self._lock:
            cid = self.state["client_id"]
            if not cid or not self.state["client_secret"]:
                raise SoundCloudError("Configurez d'abord votre Client ID et Client Secret SoundCloud.", 400)

        verifier = secrets.token_urlsafe(64)
        digest = hashlib.sha256(verifier.encode("ascii")).digest()
        challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
        state_tok = secrets.token_urlsafe(24)

        with self._lock:
            self._pkce_states[state_tok] = {
                "verifier": verifier,
                "redirect_uri": redirect_uri,
                "created_at": time.time(),
            }
            # Prune stale PKCE states (> 15 min)
            cutoff = time.time() - 900
            self._pkce_states = {k: v for k, v in self._pkce_states.items() if v["created_at"] > cutoff}

        params = urllib.parse.urlencode({
            "client_id": cid,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "state": state_tok,
        })
        return f"{AUTH_URL}?{params}"

    def complete_user_oauth(self, code: str, state_tok: str) -> Dict[str, Any]:
        with self._lock:
            pkce = self._pkce_states.pop(state_tok, None)
            cid = self.state["client_id"]
            csec = self.state["client_secret"]

        if not pkce:
            raise SoundCloudError("Session OAuth expirée ou invalide. Relancez la connexion.", 400)

        token_data = self._post_token({
            "grant_type": "authorization_code",
            "client_id": cid,
            "client_secret": csec,
            "redirect_uri": pkce["redirect_uri"],
            "code_verifier": pkce["verifier"],
            "code": code,
        })

        access = token_data.get("access_token")
        if not access:
            raise SoundCloudError("Échec d'échange du code OAuth SoundCloud.", 502)

        with self._lock:
            self.state["user_access_token"] = access
            self.state["user_refresh_token"] = token_data.get("refresh_token") or ""
            self.state["user_expires_at"] = time.time() + int(token_data.get("expires_in") or 3600)
            self._save_config()

        me = self._api_get("/me", require_user=True)
        user_summary = {
            "id": me.get("id"),
            "username": me.get("username") or me.get("full_name") or "Utilisateur SoundCloud",
            "avatar_url": me.get("avatar_url") or "",
        }
        with self._lock:
            self.state["user_info"] = user_summary
            self._save_config()
        return user_summary

    def _ensure_user_token(self) -> str:
        with self._lock:
            if self.state["user_access_token"] and self.state["user_expires_at"] > time.time() + 45:
                return self.state["user_access_token"]
            refresh = self.state["user_refresh_token"]
            cid = self.state["client_id"]
            csec = self.state["client_secret"]

        if not refresh:
            raise SoundCloudError("Connectez votre compte SoundCloud (OAuth) pour accéder à vos Likes et Playlists.", 401)

        token_data = self._post_token({
            "grant_type": "refresh_token",
            "client_id": cid,
            "client_secret": csec,
            "refresh_token": refresh,
        })
        access = token_data.get("access_token")
        if not access:
            self.disconnect_user()
            raise SoundCloudError("Session SoundCloud expirée. Veuillez vous reconnecter.", 401)

        with self._lock:
            self.state["user_access_token"] = access
            if token_data.get("refresh_token"):
                self.state["user_refresh_token"] = token_data["refresh_token"]
            self.state["user_expires_at"] = time.time() + int(token_data.get("expires_in") or 3600)
            self._save_config()
        return access

    def _get_best_token(self, require_user: bool = False) -> str:
        if require_user:
            return self._ensure_user_token()
        with self._lock:
            has_user = bool(self.state["user_access_token"] or self.state["user_refresh_token"])
        if has_user:
            try:
                return self._ensure_user_token()
            except SoundCloudError:
                pass
        return self._ensure_app_token()

    # ==================== API CALLS ====================

    def _api_get(self, path_or_url: str, params: Optional[Dict[str, Any]] = None, require_user: bool = False) -> Any:
        token = self._get_best_token(require_user=require_user)
        url = path_or_url if path_or_url.startswith("http") else f"{API_BASE}{path_or_url}"
        if params:
            sep = "&" if "?" in url else "?"
            url = f"{url}{sep}{urllib.parse.urlencode(params)}"

        req = urllib.request.Request(
            url,
            headers={
                "Accept": "application/json; charset=utf-8",
                "Authorization": f"OAuth {token}",
                "User-Agent": "MixDeckStudio/1.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return json.loads(_read_bounded(resp, MAX_JSON_BYTES).decode("utf-8"))
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            raise SoundCloudError(f"Erreur API SoundCloud (HTTP {e.code}) : {err_body[:160]}", status=e.code)
        except urllib.error.URLError as e:
            raise SoundCloudError(f"Erreur réseau SoundCloud : {e.reason}", status=502)

    @staticmethod
    def _normalize_track(tr: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if not isinstance(tr, dict):
            return None
        tid = tr.get("id")
        if not tid:
            return None
        access = tr.get("access") or ("playable" if tr.get("streamable", True) else "blocked")
        if access == "blocked":
            return None

        dur_ms = tr.get("duration") or 0
        bpm_val = tr.get("bpm")
        artist = (tr.get("user") or {}).get("username") or "SoundCloud"
        return {
            "id": f"sc-{tid}",
            "sc_id": str(tid),
            "title": tr.get("title") or f"SoundCloud #{tid}",
            "artist": artist,
            "genre": tr.get("genre") or "SoundCloud",
            "bpm": round(float(bpm_val), 1) if bpm_val and float(bpm_val) > 30 else None,
            "firstBeat": 0,
            "key": tr.get("key_signature") or "—",
            "duration": round(dur_ms / 1000.0, 1) if dur_ms else None,
            "permalink_url": tr.get("permalink_url") or "",
            "artwork_url": tr.get("artwork_url") or "",
            "access": access,  # playable | preview
            "url": f"/api/soundcloud/stream/{tid}",
            "source": "soundcloud",
            "hotCues": [None] * 8,
            "memoryCues": [],
            "loops": [],
        }

    def search_tracks(self, query: str, limit: int = 25) -> List[Dict[str, Any]]:
        q = query.strip()
        if not q:
            return []
        data = self._api_get(
            "/tracks",
            params={
                "q": q,
                "access": "playable,preview",
                "limit": min(50, max(1, limit)),
                "linked_partitioning": "true",
            },
        )
        raw_list = data.get("collection", []) if isinstance(data, dict) else (data if isinstance(data, list) else [])
        out = []
        for tr in raw_list:
            norm = self._normalize_track(tr)
            if norm:
                out.append(norm)
        return out

    def resolve_url(self, sc_url: str) -> Dict[str, Any]:
        u = sc_url.strip()
        if not u.startswith(("http://", "https://")):
            raise SoundCloudError("URL SoundCloud invalide (doit commencer par https://soundcloud.com/...).", 400)
        parsed = urllib.parse.urlparse(u)
        host = (parsed.hostname or "").lower()
        if not (host == "soundcloud.com" or host.endswith(".soundcloud.com") or host == "on.soundcloud.com"):
            raise SoundCloudError("Seules les URLs soundcloud.com sont acceptées.", 400)

        obj = self._api_get("/resolve", params={"url": u})
        kind = obj.get("kind")

        if kind == "track":
            norm = self._normalize_track(obj)
            if not norm:
                raise SoundCloudError("Cette piste SoundCloud n'est pas autorisée en streaming via l'API.", 403)
            return {"tracks": [norm], "playlists": []}

        if kind == "playlist":
            tracks = []
            for tr in obj.get("tracks") or []:
                norm = self._normalize_track(tr)
                if norm:
                    tracks.append(norm)
            pl = {
                "id": f"scpl-{obj.get('id')}",
                "name": obj.get("title") or "Playlist SoundCloud",
                "track_ids": [t["id"] for t in tracks],
            }
            return {"tracks": tracks, "playlists": [pl] if tracks else []}

        if kind == "user":
            uid = obj.get("id")
            data = self._api_get(f"/users/{uid}/tracks", params={"limit": 30, "access": "playable,preview"})
            raw_list = data.get("collection", []) if isinstance(data, dict) else (data if isinstance(data, list) else [])
            tracks = [n for n in (self._normalize_track(t) for t in raw_list) if n]
            pl = {
                "id": f"scuser-{uid}",
                "name": f"Profil {obj.get('username') or uid}",
                "track_ids": [t["id"] for t in tracks],
            }
            return {"tracks": tracks, "playlists": [pl] if tracks else []}

        raise SoundCloudError(f"Type de lien SoundCloud non géré ({kind}). Utilisez une URL de piste, playlist ou artiste.", 400)

    def get_my_library(self) -> Dict[str, Any]:
        """Charge les Likes et Playlists du compte SoundCloud connecté (OAuth PKCE)."""
        tracks_by_id: Dict[str, Dict[str, Any]] = {}
        playlists_out: List[Dict[str, Any]] = []

        # 1. Liked tracks
        likes_data = self._api_get("/me/likes/tracks", params={"limit": 50, "access": "playable,preview"}, require_user=True)
        likes_raw = likes_data.get("collection", []) if isinstance(likes_data, dict) else (likes_data if isinstance(likes_data, list) else [])
        liked_ids = []
        for tr in likes_raw:
            norm = self._normalize_track(tr)
            if norm:
                tracks_by_id[norm["id"]] = norm
                liked_ids.append(norm["id"])
        if liked_ids:
            playlists_out.append({
                "id": "sc-my-likes",
                "name": "Mes Likes SoundCloud",
                "track_ids": liked_ids,
            })

        # 2. User playlists
        pl_data = self._api_get("/me/playlists", params={"limit": 30}, require_user=True)
        pl_raw = pl_data.get("collection", []) if isinstance(pl_data, dict) else (pl_data if isinstance(pl_data, list) else [])
        for pl in pl_raw:
            tids = []
            for tr in pl.get("tracks") or []:
                norm = self._normalize_track(tr)
                if norm:
                    tracks_by_id[norm["id"]] = norm
                    tids.append(norm["id"])
            if tids:
                playlists_out.append({
                    "id": f"scpl-{pl.get('id')}",
                    "name": pl.get("title") or "Playlist",
                    "track_ids": tids,
                })

        return {"tracks": list(tracks_by_id.values()), "playlists": playlists_out}

    # ==================== IN-MEMORY AUDIO STREAMING (NO DISK SAVE) ====================

    def fetch_track_audio_bytes(self, track_id: str) -> Tuple[bytes, str]:
        """
        Récupère le flux audio officiel depuis /tracks/{id}/streams entièrement en mémoire RAM
        (aucun fichier enregistré sur le disque) et retourne (audio_bytes, content_type)
        prêt pour AudioContext.decodeAudioData().
        """
        if not re.fullmatch(r"\d+", str(track_id)):
            raise SoundCloudError("Identifiant de piste SoundCloud invalide.", 400)

        token = self._get_best_token(require_user=False)
        streams = self._api_get(f"/tracks/{track_id}/streams")
        if not isinstance(streams, dict) or not streams:
            raise SoundCloudError("Aucun flux streaming disponible pour cette piste.", 404)

        # Priority order: progressive MP3 (if still offered), HLS AAC 160, HLS AAC 96, HLS MP3, Preview MP3
        priority_keys = [
            ("http_mp3_128_url", "progressive", "audio/mpeg"),
            ("hls_aac_160_url", "hls", "audio/aac"),
            ("hls_aac_96_url", "hls", "audio/aac"),
            ("hls_mp3_128_url", "hls", "audio/mpeg"),
            ("preview_mp3_128_url", "progressive", "audio/mpeg"),
        ]

        chosen_url = None
        chosen_kind = None
        chosen_mime = "audio/mpeg"

        for key, kind, mime in priority_keys:
            if streams.get(key):
                chosen_url = streams[key]
                chosen_kind = kind
                chosen_mime = mime
                break

        if not chosen_url:
            # Fallback to any remaining URL in dict
            for k, v in streams.items():
                if isinstance(v, str) and v.startswith("http"):
                    chosen_url = v
                    chosen_kind = "hls" if "hls" in k else "progressive"
                    chosen_mime = "audio/aac" if "aac" in k else "audio/mpeg"
                    break

        if not chosen_url:
            raise SoundCloudError("Format de flux SoundCloud non supporté.", 404)

        if chosen_kind == "progressive":
            data, ctype = self._fetch_media_url(chosen_url, token)
            return data, ctype or chosen_mime

        return self._fetch_hls_in_memory(chosen_url, token, chosen_mime)

    def _fetch_media_url(self, url: str, token: str, max_bytes: int = MAX_AUDIO_BYTES) -> Tuple[bytes, str]:
        parsed = _assert_safe_https_url(url)
        headers = {"User-Agent": "MixDeckStudio/1.0"}
        # Send OAuth token ONLY to exact api.soundcloud.com host (never substring match!)
        if (parsed.hostname or "").lower() == "api.soundcloud.com":
            headers["Authorization"] = f"OAuth {token}"
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                return _read_bounded(resp, max_bytes), resp.headers.get("Content-Type", "")
        except urllib.error.HTTPError as e:
            raise SoundCloudError(f"Erreur lecture flux audio SoundCloud (HTTP {e.code})", status=e.code)
        except urllib.error.URLError as e:
            raise SoundCloudError(f"Erreur réseau flux SoundCloud : {e.reason}", status=502)

    def _fetch_hls_in_memory(self, m3u8_url: str, token: str, default_mime: str) -> Tuple[bytes, str]:
        """
        Télécharge en mémoire RAM une playlist HLS (.m3u8) et assemble les segments audio
        (supporte fMP4 #EXT-X-MAP + .m4s, ADTS AAC / MP3 brut, et MPEG-TS .ts).
        """
        m3u8_bytes, _ = self._fetch_media_url(m3u8_url, token, max_bytes=MAX_JSON_BYTES)
        text = m3u8_bytes.decode("utf-8", errors="ignore")

        map_url = None
        seg_urls: List[str] = []

        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line:
                continue
            if line.startswith("#EXT-X-MAP:"):
                m = re.search(r'URI="([^"]+)"', line)
                if m:
                    map_url = urllib.parse.urljoin(m3u8_url, m.group(1))
            elif not line.startswith("#"):
                seg_urls.append(urllib.parse.urljoin(m3u8_url, line))

        if not seg_urls:
            raise SoundCloudError("Playlist HLS SoundCloud vide.", 502)

        # Fetch segments cleanly in memory (cap at 180 segments & MAX_AUDIO_BYTES total for RAM safety)
        seg_urls = seg_urls[:180]
        chunks: List[bytes] = []
        total_bytes = 0

        if map_url:
            init_bytes, _ = self._fetch_media_url(map_url, token, max_bytes=MAX_JSON_BYTES)
            chunks.append(init_bytes)
            total_bytes += len(init_bytes)

        for su in seg_urls:
            remaining = MAX_AUDIO_BYTES - total_bytes
            if remaining <= 0:
                break
            seg_data, _ = self._fetch_media_url(su, token, max_bytes=remaining)
            chunks.append(seg_data)
            total_bytes += len(seg_data)

        # Case 1: Fragmented MP4 (fMP4) -> concatenate init + m4s chunks -> audio/mp4
        if map_url or (chunks and len(chunks[0]) >= 8 and chunks[0][4:8] in (b"ftyp", b"moov", b"styp")):
            return b"".join(chunks), "audio/mp4"

        # Case 2: MPEG-TS (.ts) packets (sync byte 0x47 every 188 bytes) -> demux raw ADTS AAC/MP3 payload
        if chunks and len(chunks[0]) >= 376 and chunks[0][0] == 0x47 and chunks[0][188] == 0x47:
            demuxed = _demux_mpegts_audio(b"".join(chunks))
            if demuxed:
                return demuxed, default_mime

        # Case 3: Raw ADTS AAC or MP3 frames
        return b"".join(chunks), default_mime


def _demux_mpegts_audio(ts_data: bytes) -> bytes:
    """Démultiplexeur MPEG-TS minimal (188 octets/paquet) qui extrait les trames audio PES (ADTS AAC / MP3)."""
    out = bytearray()
    total = len(ts_data)
    audio_pid = None
    pos = 0

    while pos + 188 <= total:
        if ts_data[pos] != 0x47:
            pos += 1
            continue
        pkt = ts_data[pos : pos + 188]
        pos += 188

        pusi = (pkt[1] >> 6) & 1
        pid = ((pkt[1] & 0x1F) << 8) | pkt[2]
        afc = (pkt[3] >> 4) & 3
        if pid in (0, 0x1FFF) or (afc & 1) == 0:
            continue

        idx = 4
        if afc & 2:
            adapt_len = pkt[4]
            idx = 5 + adapt_len
        if idx >= 188:
            continue

        payload = pkt[idx:]
        if pusi and len(payload) >= 9 and payload[0:3] == b"\x00\x00\x01":
            stream_id = payload[3]
            if 0xC0 <= stream_id <= 0xDF:  # Audio PES stream
                audio_pid = pid
                pes_hdr_len = payload[8]
                data_start = 9 + pes_hdr_len
                if data_start < len(payload):
                    out.extend(payload[data_start:])
        elif audio_pid is not None and pid == audio_pid:
            out.extend(payload)

    return bytes(out)
