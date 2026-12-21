"""
audius_client.py — Intégration officielle de l'API publique gratuite Audius (zéro dépendance, zéro compte, zéro clé API).

Permet de :
- Parcourir les tendances Audius par genre (Electronic, House, Techno, Hip-Hop/Rap, Drum & Bass, Disco, etc.)
- Rechercher des morceaux sur tout le catalogue ouvert Audius
- Résoudre n'importe quelle URL audius.co (piste ou playlist)
- Diffuser l'audio en streaming directement en mémoire RAM (/api/audius/stream/<id>) sans rien télécharger sur le disque
"""

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

AUDIUS_API_BASE = "https://api.audius.co/v1"
APP_NAME = "MixDeckStudio"
MAX_JSON_BYTES = 4 * 1024 * 1024
MAX_AUDIO_BYTES = 80 * 1024 * 1024


def _read_bounded(resp, max_bytes: int) -> bytes:
    data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise AudiusError("Flux audio Audius trop volumineux (> 80 Mo).", status=413)
    return data


class AudiusError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


class AudiusClient:
    def _api_get(self, path: str, params: Optional[Dict[str, Any]] = None) -> Any:
        q = dict(params or {})
        q["app_name"] = APP_NAME
        url = f"{AUDIUS_API_BASE}{path}?{urllib.parse.urlencode(q)}"

        req = urllib.request.Request(
            url,
            headers={
                "Accept": "application/json",
                "User-Agent": "MixDeckStudio/1.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return json.loads(_read_bounded(resp, MAX_JSON_BYTES).decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="ignore")
            raise AudiusError(f"Erreur API Audius (HTTP {e.code}) : {body[:140]}", status=e.code)
        except urllib.error.URLError as e:
            raise AudiusError(f"Impossible de joindre Audius : {e.reason}", status=502)

    @staticmethod
    def _normalize_track(tr: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if not isinstance(tr, dict):
            return None
        tid = tr.get("id")
        if not tid:
            return None
        if tr.get("is_streamable") is False:
            return None
        # Skip gated/paid-only tracks that cannot stream publicly
        if tr.get("is_stream_gated"):
            return None

        user = tr.get("user") or {}
        artist = user.get("name") or user.get("handle") or "Audius"
        bpm_raw = tr.get("bpm")
        dur_raw = tr.get("duration")
        artwork = tr.get("artwork") or {}
        artwork_url = artwork.get("150x150") or artwork.get("480x480") or ""

        return {
            "id": f"aud-{tid}",
            "audius_id": str(tid),
            "title": tr.get("title") or f"Audius #{tid}",
            "artist": artist,
            "genre": tr.get("genre") or "Electronic",
            "bpm": round(float(bpm_raw), 1) if bpm_raw and float(bpm_raw) > 30 else None,
            "firstBeat": 0,
            "key": tr.get("musical_key") or "—",
            "duration": float(dur_raw) if dur_raw else None,
            "artwork_url": artwork_url,
            "permalink": tr.get("permalink") or "",
            "url": f"/api/audius/stream/{urllib.parse.quote(str(tid))}",
            "source": "audius",
            "hotCues": [None] * 8,
            "memoryCues": [],
            "loops": [],
        }

    def get_trending(self, genre: str = "Electronic", limit: int = 25) -> List[Dict[str, Any]]:
        params: Dict[str, Any] = {"limit": min(50, max(1, limit))}
        if genre and genre.lower() != "all":
            params["genre"] = genre
        payload = self._api_get("/tracks/trending", params)
        raw = payload.get("data") if isinstance(payload, dict) else []
        out = []
        for tr in raw or []:
            norm = self._normalize_track(tr)
            if norm:
                out.append(norm)
        return out

    def search_tracks(self, query: str, limit: int = 25) -> List[Dict[str, Any]]:
        q = query.strip()
        if not q:
            return []
        payload = self._api_get("/tracks/search", {"query": q, "limit": min(50, max(1, limit))})
        raw = payload.get("data") if isinstance(payload, dict) else []
        out = []
        for tr in raw or []:
            norm = self._normalize_track(tr)
            if norm:
                out.append(norm)
        return out

    def resolve_url(self, audius_url: str) -> Dict[str, Any]:
        u = audius_url.strip()
        if not u.startswith(("http://", "https://")):
            raise AudiusError("URL Audius invalide (doit commencer par https://audius.co/...).", 400)
        parsed = urllib.parse.urlparse(u)
        host = (parsed.hostname or "").lower()
        if not (host == "audius.co" or host.endswith(".audius.co")):
            raise AudiusError("Seules les URLs audius.co sont acceptées.", 400)

        payload = self._api_get("/resolve", {"url": u})
        data = payload.get("data") if isinstance(payload, dict) else None
        if not data:
            raise AudiusError("Piste ou playlist Audius introuvable à cette URL.", 404)

        # Resolve can return a single track dict, a list (playlist), or a playlist dict
        if isinstance(data, list) and data:
            data = data[0]

        if isinstance(data, dict) and "playlist_name" in data:
            tracks = []
            for tr in data.get("tracks") or []:
                norm = self._normalize_track(tr)
                if norm:
                    tracks.append(norm)
            pl = {
                "id": f"audpl-{data.get('id')}",
                "name": data.get("playlist_name") or "Playlist Audius",
                "track_ids": [t["id"] for t in tracks],
            }
            return {"tracks": tracks, "playlists": [pl] if tracks else []}

        if isinstance(data, dict) and "title" in data:
            norm = self._normalize_track(data)
            if not norm:
                raise AudiusError("Cette piste Audius n'est pas disponible en streaming public.", 403)
            return {"tracks": [norm], "playlists": []}

        raise AudiusError("Lien Audius non reconnu (utilisez un lien de piste ou de playlist).", 400)

    def fetch_track_audio_bytes(self, track_id: str) -> Tuple[bytes, str]:
        """
        Récupère le flux audio MP3 depuis Audius entièrement en mémoire RAM (zéro écriture disque).
        """
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", str(track_id)):
            raise AudiusError("Identifiant de piste Audius invalide.", 400)

        url = f"{AUDIUS_API_BASE}/tracks/{urllib.parse.quote(track_id)}/stream?app_name={APP_NAME}"
        req = urllib.request.Request(url, headers={"User-Agent": "MixDeckStudio/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = _read_bounded(resp, MAX_AUDIO_BYTES)
                ctype = resp.headers.get("Content-Type") or "audio/mpeg"
                return data, ctype
        except urllib.error.HTTPError as e:
            raise AudiusError(f"Erreur lecture flux Audius (HTTP {e.code})", status=e.code)
        except urllib.error.URLError as e:
            raise AudiusError(f"Erreur réseau flux Audius : {e.reason}", status=502)
