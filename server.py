#!/usr/bin/env python3
"""
Serveur local léger (zéro dépendance) pour MixDeck Studio — Simulateur de Platines DJ.
- Sert l'interface web depuis ./public
- Expose /api/local-tracks pour le dossier ./tracks
- Expose /api/usb-drives et /api/usb-scan pour lire les clés USB & bibliothèques Rekordbox
  (export.pdb, Device Library Plus / USBANLZ, dossiers audio bruts)
- Expose /api/rekordbox/parse-xml et /api/rekordbox/export-xml (Import/Export rekordbox.xml)
- Sert les fichiers audio via /api/audio/<token> avec conversion AIFF/AIFF-C -> WAV transparente
"""

import base64
from collections import OrderedDict
import hashlib
import html as html_lib
import http.server
import json
import mimetypes
import os
import socket
import socketserver
import sys
import tempfile
import threading
import time
import urllib.parse
import webbrowser
from pathlib import Path
from typing import Dict, Optional

from aiff_converter import aiff_file_to_wav_bytes
from audius_client import AudiusClient, AudiusError
from hardware_exporter import (
    HARDWARE_PROFILES,
    build_hardware_export_files,
    generate_m3u8,
    generate_serato_crate,
    generate_traktor_nml,
    generate_virtualdj_xml,
    pack_files_to_zip_bytes,
    sanitize_fat32_name,
    write_files_to_directory,
)
from rekordbox_parser import (
    AUDIO_EXTENSIONS,
    detect_usb_mounts,
    generate_rekordbox_xml,
    parse_rekordbox_xml,
    scan_usb_or_folder,
)
from soundcloud_client import SoundCloudClient, SoundCloudError
from stems_engine import StemsEngine

def _get_user_data_dir() -> Path:
    """Retourne un dossier utilisateur persistant pour les builds autonomes (PyInstaller)."""
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
        d = base / "MixDeckStudio"
    elif sys.platform == "darwin":
        d = Path.home() / "Library" / "Application Support" / "MixDeck Studio"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
        d = base / "mixdeck-studio"
    d.mkdir(parents=True, exist_ok=True)
    return d


IS_FROZEN = bool(getattr(sys, "frozen", False))
RESOURCE_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
BASE_DIR = _get_user_data_dir() if IS_FROZEN else Path(__file__).resolve().parent
PUBLIC_DIR = RESOURCE_DIR / "public"
TRACKS_DIR = BASE_DIR / "tracks"
CUES_DB_PATH = BASE_DIR / ".mixdeck_cues.json"
SC_CLIENT = SoundCloudClient(BASE_DIR / ".soundcloud_config.json")
AUDIUS_CLIENT = AudiusClient()
STEMS_ENGINE = StemsEngine(BASE_DIR)
ACTIVE_PORT = 8080

# Client lifecycle tracker for --auto-exit (stops server cleanly when last app window closes)
_CLIENTS_LOCK = threading.Lock()
_ACTIVE_CLIENTS: Dict[str, float] = {}
_HAD_ANY_CLIENT = False
_EMPTY_SINCE: Optional[float] = None
_SERVER_START_TIME = time.time()


def _client_ping(tab_id: str) -> None:
    global _HAD_ANY_CLIENT, _EMPTY_SINCE
    if not tab_id or len(tab_id) > 128:
        return
    with _CLIENTS_LOCK:
        if len(_ACTIVE_CLIENTS) >= 256 and tab_id not in _ACTIVE_CLIENTS:
            # Drop oldest client entry to keep memory strictly bounded
            oldest = min(_ACTIVE_CLIENTS, key=_ACTIVE_CLIENTS.get)
            _ACTIVE_CLIENTS.pop(oldest, None)
        _ACTIVE_CLIENTS[tab_id] = time.time()
        _HAD_ANY_CLIENT = True
        _EMPTY_SINCE = None


def _client_bye(tab_id: str) -> None:
    global _EMPTY_SINCE
    if not tab_id:
        return
    with _CLIENTS_LOCK:
        _ACTIVE_CLIENTS.pop(tab_id, None)
        if _HAD_ANY_CLIENT and not _ACTIVE_CLIENTS and _EMPTY_SINCE is None:
            _EMPTY_SINCE = time.time()


def _start_auto_exit_watchdog(httpd, port_file: Optional[Path] = None) -> None:
    """Arrête proprement le serveur quelques secondes après la fermeture de la dernière fenêtre."""
    def watch():
        global _EMPTY_SINCE
        while True:
            time.sleep(0.8)
            now = time.time()
            should_stop = False
            with _CLIENTS_LOCK:
                # Expire tabs that stopped pinging (e.g., browser crash) after 10s
                stale = [tid for tid, ts in _ACTIVE_CLIENTS.items() if now - ts > 10.0]
                for tid in stale:
                    _ACTIVE_CLIENTS.pop(tid, None)

                if _HAD_ANY_CLIENT:
                    if not _ACTIVE_CLIENTS:
                        if _EMPTY_SINCE is None:
                            _EMPTY_SINCE = now
                        elif now - _EMPTY_SINCE >= 4.0:
                            # Grace period elapsed (no reload reconnected) -> shutdown!
                            should_stop = True
                    else:
                        _EMPTY_SINCE = None
                elif now - _SERVER_START_TIME > 60.0:
                    # Browser never connected within 60s -> exit cleanly
                    should_stop = True

            if should_stop:
                sys.stderr.write("[MixDeck] Fenêtre fermée — arrêt automatique du serveur local.\n")
                if port_file and port_file.is_file():
                    try:
                        if port_file.read_text(encoding="utf-8").strip() == str(ACTIVE_PORT):
                            port_file.unlink()
                    except OSError:
                        pass
                httpd.shutdown()
                return

    threading.Thread(target=watch, daemon=True).start()

_CUES_LOCK = threading.Lock()


def _read_cues_db() -> Dict[str, dict]:
    with _CUES_LOCK:
        if not CUES_DB_PATH.is_file():
            return {}
        try:
            data = json.loads(CUES_DB_PATH.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}


def _save_cue_entry(track_key: str, entry: dict) -> None:
    if not track_key:
        return
    with _CUES_LOCK:
        db = {}
        if CUES_DB_PATH.is_file():
            try:
                loaded = json.loads(CUES_DB_PATH.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    db = loaded
            except Exception:
                db = {}
        db[track_key] = entry
        tmp_path = CUES_DB_PATH.with_suffix(".json.tmp")
        tmp_path.write_text(json.dumps(db, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp_path, CUES_DB_PATH)

# Ensure proper MIME types on all platforms
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("audio/mpeg", ".mp3")
mimetypes.add_type("audio/wav", ".wav")
mimetypes.add_type("audio/ogg", ".ogg")
mimetypes.add_type("audio/flac", ".flac")
mimetypes.add_type("audio/mp4", ".m4a")
mimetypes.add_type("audio/aiff", ".aiff")
mimetypes.add_type("audio/aiff", ".aif")

# Safe server-side registry mapping opaque tokens -> approved absolute audio file paths (bounded LRU)
_REGISTRY_LOCK = threading.Lock()
_FILE_REGISTRY: "OrderedDict[str, Path]" = OrderedDict()
_FILE_REGISTRY_MAX = 20000

# Sensitive directories blocked as direct USB export targets
_BLOCKED_EXPORT_PARTS = {".ssh", ".gnupg", ".aws", ".kube"}
_BLOCKED_EXPORT_PREFIXES = (
    "/etc", "/usr", "/bin", "/sbin", "/boot", "/sys", "/proc", "/dev", "/var", "/lib", "/lib64", "/root",
)


def _is_safe_export_dir(dest_dir: Path) -> bool:
    try:
        resolved = dest_dir.resolve()
    except OSError:
        return False
    if resolved == Path("/") or resolved == Path.home().resolve():
        return False
    if any(part.lower() in _BLOCKED_EXPORT_PARTS for part in resolved.parts):
        return False
    s = str(resolved)
    if os.name == "nt":
        low = s.lower()
        win_dir = os.environ.get("WINDIR", r"C:\Windows").lower()
        if low == win_dir or low.startswith(win_dir + "\\"):
            return False
    else:
        for pref in _BLOCKED_EXPORT_PREFIXES:
            if s == pref or s.startswith(pref + "/"):
                return False
    return True

# Small LRU cache for AIFF -> WAV conversions (instant reload of recently converted AIFF tracks)
_AIFF_CACHE_LOCK = threading.Lock()
_AIFF_WAV_CACHE: "OrderedDict[str, bytes]" = OrderedDict()
_AIFF_CACHE_MAX_ITEMS = 4


def _get_cached_aiff_wav(target: Path) -> bytes:
    st = target.stat()
    cache_key = f"{target}:{st.st_mtime_ns}:{st.st_size}"
    with _AIFF_CACHE_LOCK:
        cached = _AIFF_WAV_CACHE.get(cache_key)
        if cached is not None:
            _AIFF_WAV_CACHE.move_to_end(cache_key)
            return cached
    wav_bytes = aiff_file_to_wav_bytes(target)
    with _AIFF_CACHE_LOCK:
        _AIFF_WAV_CACHE[cache_key] = wav_bytes
        _AIFF_WAV_CACHE.move_to_end(cache_key)
        while len(_AIFF_WAV_CACHE) > _AIFF_CACHE_MAX_ITEMS:
            _AIFF_WAV_CACHE.popitem(last=False)
    return wav_bytes


def register_audio_file(abs_path: str) -> Optional[str]:
    """Enregistre un chemin audio local/USB validé et retourne un token opaque pour /api/audio/<token>."""
    try:
        p = Path(abs_path).resolve()
    except OSError:
        return None
    if not p.is_file() or p.suffix.lower() not in AUDIO_EXTENSIONS:
        return None
    token = hashlib.sha256(str(p).encode("utf-8")).hexdigest()[:20]
    with _REGISTRY_LOCK:
        _FILE_REGISTRY[token] = p
        _FILE_REGISTRY.move_to_end(token)
        while len(_FILE_REGISTRY) > _FILE_REGISTRY_MAX:
            _FILE_REGISTRY.popitem(last=False)
    return token


def lookup_audio_file(token: str):
    with _REGISTRY_LOCK:
        p = _FILE_REGISTRY.get(token)
        if p is not None:
            _FILE_REGISTRY.move_to_end(token)
        return p


def is_registered_audio_path(p: Path) -> bool:
    try:
        resolved = p.resolve()
    except OSError:
        return False
    if resolved.suffix.lower() not in AUDIO_EXTENSIONS or not resolved.is_file():
        return False
    token = hashlib.sha256(str(resolved).encode("utf-8")).hexdigest()[:20]
    return lookup_audio_file(token) == resolved


class DJRequestHandler(http.server.SimpleHTTPRequestHandler):
    timeout = 30

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; "
            "worker-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'self'",
        )
        super().end_headers()

    def _allowed_hosts(self):
        return {
            f"127.0.0.1:{ACTIVE_PORT}",
            f"localhost:{ACTIVE_PORT}",
            "127.0.0.1",
            "localhost",
        }

    def _validate_request_security(self, is_post: bool = False, allow_cross_site_get: bool = False) -> bool:
        """Bloque le DNS Rebinding (Host) et le CSRF cross-origin (Origin / Referer / Sec-Fetch-Site)."""
        allowed = self._allowed_hosts()
        host = (self.headers.get("Host") or "").strip().lower()
        if host and host not in allowed:
            self._send_json({"error": "En-tête Host non autorisé (protection DNS Rebinding)."}, status=403)
            return False

        fetch_site = (self.headers.get("Sec-Fetch-Site") or "").strip().lower()
        origin = (self.headers.get("Origin") or "").strip()
        referer = (self.headers.get("Referer") or "").strip()

        if is_post or not allow_cross_site_get:
            if fetch_site and fetch_site not in ("same-origin", "none"):
                self._send_json({"error": "Requête cross-site refusée (protection CSRF)."}, status=403)
                return False
            if origin:
                orig_parsed = urllib.parse.urlparse(origin)
                orig_host = (orig_parsed.netloc or "").lower()
                if orig_parsed.scheme not in ("http", "https") or orig_host not in allowed:
                    self._send_json({"error": "Origine non autorisée (protection CSRF)."}, status=403)
                    return False
            elif is_post and referer:
                ref_parsed = urllib.parse.urlparse(referer)
                ref_host = (ref_parsed.netloc or "").lower()
                if ref_host not in allowed:
                    self._send_json({"error": "Referer non autorisé (protection CSRF)."}, status=403)
                    return False

        return True

    def _safe_write(self, data: bytes) -> None:
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, TimeoutError, OSError):
            pass

    def _send_json(self, obj, status=200):
        payload = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self._safe_write(payload)

    def _read_json_body(self, max_bytes: int = 64 * 1024 * 1024):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("En-tête Content-Length invalide.")
        if length <= 0:
            return {}
        if length > max_bytes:
            raise ValueError("Corps de requête trop volumineux.")
        raw = self.rfile.read(length)
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ValueError("Corps JSON invalide.")
        if not isinstance(parsed, dict):
            raise ValueError("Objet JSON attendu.")
        return parsed

    def _serve_audio_path(self, target: Path):
        if not target.is_file():
            self.send_error(404, "Audio file not found")
            return

        ext = target.suffix.lower()
        try:
            if ext in (".aiff", ".aif", ".aifc"):
                # Convert AIFF/AIFF-C to standard WAV on the fly (with bounded LRU cache)
                data = _get_cached_aiff_wav(target)
                self.send_response(200)
                self.send_header("Content-Type", "audio/wav")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Accept-Ranges", "bytes")
                self.end_headers()
                self._safe_write(data)
                return

            file_size = target.stat().st_size
            ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
            start = 0
            end = file_size - 1
            status = 200

            range_hdr = self.headers.get("Range")
            if range_hdr and range_hdr.startswith("bytes=") and file_size > 0:
                spec = range_hdr[6:].split(",", 1)[0].strip()
                parts = spec.split("-", 1)
                try:
                    if parts[0]:
                        start = max(0, int(parts[0]))
                    if len(parts) > 1 and parts[1]:
                        end = min(file_size - 1, int(parts[1]))
                    if start <= end < file_size:
                        status = 206
                    else:
                        start, end = 0, file_size - 1
                except ValueError:
                    start, end = 0, file_size - 1

            length = max(0, end - start + 1) if file_size > 0 else 0
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(length))
            if status == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
            self.end_headers()

            # Stream in 256KB chunks to keep Python RAM flat even on huge WAV/FLAC files
            with target.open("rb") as fh:
                if start > 0:
                    fh.seek(start)
                remaining = length
                chunk_size = 262144
                while remaining > 0:
                    chunk = fh.read(min(chunk_size, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            self._send_json({"error": f"Erreur lecture/conversion audio : {e}"}, status=500)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        is_sensitive_api = path.startswith("/api/") and path not in ("/api/health", "/api/soundcloud/callback")
        if not self._validate_request_security(is_post=False, allow_cross_site_get=not is_sensitive_api):
            return

        if path == "/api/health":
            self._send_json({
                "app": "mixdeck-studio",
                "root": str(BASE_DIR),
                "index_ok": (PUBLIC_DIR / "index.html").is_file(),
                "port": ACTIVE_PORT,
            })
            return

        if path == "/api/local-tracks":
            self._handle_local_tracks()
            return

        if path == "/api/cues":
            self._send_json({"cues": _read_cues_db()})
            return

        if path == "/api/stems/status":
            qs = urllib.parse.parse_qs(parsed.query)
            refresh = (qs.get("refresh") or [""])[0] == "1"
            self._send_json(STEMS_ENGINE.get_status(refresh=refresh))
            return

        if path == "/api/stems/cached":
            qs = urllib.parse.parse_qs(parsed.query)
            key = (qs.get("key") or [""])[0]
            urls = STEMS_ENGINE.get_cached_urls(key) if key else None
            self._send_json({"cached": bool(urls), "stems": urls})
            return

        if path.startswith("/api/stems/job/"):
            jid = path[len("/api/stems/job/") :].strip("/")
            job = STEMS_ENGINE.get_job(jid)
            if not job:
                self._send_json({"error": "Tâche Stems introuvable."}, status=404)
                return
            self._send_json(job)
            return

        if path.startswith("/api/stems/audio/"):
            parts = path[len("/api/stems/audio/") :].strip("/").split("/")
            if len(parts) != 2:
                self.send_error(400, "Invalid stems audio path")
                return
            target = STEMS_ENGINE.resolve_cached_stem_file(parts[0], parts[1])
            if not target:
                self.send_error(404, "Stem file not found")
                return
            self._serve_audio_path(target)
            return

        if path == "/api/usb-drives":
            drives = detect_usb_mounts()
            self._send_json({"drives": drives})
            return

        if path.startswith("/api/audio/"):
            token = path[len("/api/audio/") :].strip("/")
            target = lookup_audio_file(token)
            if not target:
                self.send_error(404, "Audio token not found")
                return
            self._serve_audio_path(target)
            return

        if path == "/api/soundcloud/status":
            self._send_json(SC_CLIENT.get_public_status(ACTIVE_PORT))
            return

        if path == "/api/soundcloud/callback":
            self._handle_sc_callback(parsed.query)
            return

        if path == "/api/soundcloud/search":
            qs = urllib.parse.parse_qs(parsed.query)
            q = (qs.get("q") or [""])[0]
            try:
                tracks = SC_CLIENT.search_tracks(q)
                self._send_json({"tracks": tracks})
            except SoundCloudError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path == "/api/soundcloud/my-library":
            try:
                data = SC_CLIENT.get_my_library()
                self._send_json(data)
            except SoundCloudError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path.startswith("/api/soundcloud/stream/"):
            tid = path[len("/api/soundcloud/stream/") :].strip("/")
            try:
                audio_bytes, ctype = SC_CLIENT.fetch_track_audio_bytes(tid)
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(audio_bytes)))
                self.end_headers()
                self.wfile.write(audio_bytes)
            except SoundCloudError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path == "/api/audius/trending":
            qs = urllib.parse.parse_qs(parsed.query)
            genre = (qs.get("genre") or ["Electronic"])[0]
            try:
                tracks = AUDIUS_CLIENT.get_trending(genre=genre)
                self._send_json({"tracks": tracks})
            except AudiusError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path == "/api/audius/search":
            qs = urllib.parse.parse_qs(parsed.query)
            q = (qs.get("q") or [""])[0]
            try:
                tracks = AUDIUS_CLIENT.search_tracks(q)
                self._send_json({"tracks": tracks})
            except AudiusError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path.startswith("/api/audius/stream/"):
            tid = urllib.parse.unquote(path[len("/api/audius/stream/") :].strip("/"))
            try:
                audio_bytes, ctype = AUDIUS_CLIENT.fetch_track_audio_bytes(tid)
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(audio_bytes)))
                self.end_headers()
                self.wfile.write(audio_bytes)
            except AudiusError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path.startswith("/tracks/"):
            self._handle_track_file(urllib.parse.unquote(path[len("/tracks/") :]))
            return

        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if not self._validate_request_security(is_post=True):
            return

        if path == "/api/usb-scan":
            self._handle_usb_scan()
            return

        if path == "/api/rekordbox/parse-xml":
            self._handle_parse_xml()
            return

        if path == "/api/rekordbox/export-xml":
            self._handle_export_xml()
            return

        if path == "/api/export/hardware":
            self._handle_hardware_export()
            return

        if path == "/api/soundcloud/config":
            try:
                body = self._read_json_body()
                status = SC_CLIENT.configure(body.get("client_id", ""), body.get("client_secret", ""))
                status["redirect_uri"] = f"http://127.0.0.1:{ACTIVE_PORT}/api/soundcloud/callback"
                self._send_json(status)
            except ValueError as e:
                self._send_json({"error": str(e)}, status=400)
            except SoundCloudError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path == "/api/soundcloud/auth-url":
            try:
                redirect_uri = f"http://127.0.0.1:{ACTIVE_PORT}/api/soundcloud/callback"
                url = SC_CLIENT.start_user_oauth(redirect_uri)
                self._send_json({"url": url, "redirect_uri": redirect_uri})
            except SoundCloudError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path == "/api/soundcloud/disconnect":
            try:
                body = self._read_json_body()
            except ValueError:
                body = {}
            if body.get("clear_all"):
                SC_CLIENT.clear_all()
            else:
                SC_CLIENT.disconnect_user()
            self._send_json(SC_CLIENT.get_public_status(ACTIVE_PORT))
            return

        if path == "/api/soundcloud/resolve":
            try:
                body = self._read_json_body()
                data = SC_CLIENT.resolve_url(body.get("url", ""))
                self._send_json(data)
            except ValueError as e:
                self._send_json({"error": str(e)}, status=400)
            except SoundCloudError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path == "/api/audius/resolve":
            try:
                body = self._read_json_body()
                data = AUDIUS_CLIENT.resolve_url(body.get("url", ""))
                self._send_json(data)
            except ValueError as e:
                self._send_json({"error": str(e)}, status=400)
            except AudiusError as e:
                self._send_json({"error": str(e)}, status=e.status)
            return

        if path == "/api/cues/save":
            try:
                body = self._read_json_body()
                tkey = str(body.get("key") or "").strip()
                entry = body.get("data")
                if not tkey or len(tkey) > 300 or not isinstance(entry, dict):
                    self._send_json({"error": "Clé ou données de repères manquantes."}, status=400)
                    return
                _save_cue_entry(tkey, entry)
                self._send_json({"ok": True})
            except ValueError as e:
                self._send_json({"error": str(e)}, status=400)
            except Exception as e:
                self._send_json({"error": str(e)}, status=500)
            return

        if path == "/api/stems/separate":
            try:
                qs = urllib.parse.parse_qs(parsed.query)
                tkey = (qs.get("key") or [""])[0].strip()
                ext = (qs.get("ext") or [".wav"])[0].strip()
                length = int(self.headers.get("Content-Length", "0"))
                if not tkey:
                    self._send_json({"error": "Clé de piste manquante."}, status=400)
                    return
                if length > 160 * 1024 * 1024:
                    self._send_json({"error": "Fichier audio trop volumineux (>160 Mo)."}, status=413)
                    return
                audio_bytes = self.rfile.read(length) if length > 0 else b""
                res = STEMS_ENGINE.start_separation(tkey, audio_bytes, suffix=ext)
                self._send_json(res)
            except Exception as e:
                self._send_json({"error": f"Erreur Stems IA : {e}"}, status=500)
            return

        if path == "/api/client/ping":
            try:
                body = self._read_json_body()
                _client_ping(str(body.get("tabId") or "default"))
            except Exception:
                _client_ping("default")
            self._send_json({"ok": True})
            return

        if path == "/api/client/bye":
            try:
                body = self._read_json_body()
                _client_bye(str(body.get("tabId") or "default"))
            except Exception:
                _client_bye("default")
            self._send_json({"ok": True})
            return

        self.send_error(404, "Unknown API endpoint")

    def _handle_local_tracks(self):
        TRACKS_DIR.mkdir(exist_ok=True)
        tracks = []
        for entry in sorted(TRACKS_DIR.iterdir()):
            if entry.is_file() and entry.suffix.lower() in AUDIO_EXTENSIONS:
                tracks.append({
                    "name": entry.stem,
                    "filename": entry.name,
                    "url": f"/tracks/{urllib.parse.quote(entry.name)}",
                    "size": entry.stat().st_size,
                    "is_aiff": entry.suffix.lower() in (".aiff", ".aif", ".aifc"),
                })
        self._send_json({"tracks": tracks})

    def _handle_track_file(self, rel_name: str):
        try:
            target = (TRACKS_DIR / rel_name).resolve()
            target.relative_to(TRACKS_DIR.resolve())
        except Exception:
            self.send_error(403, "Forbidden")
            return
        self._serve_audio_path(target)

    def _handle_usb_scan(self):
        try:
            body = self._read_json_body()
            raw_path = (body.get("path") or "").strip()
            if not raw_path:
                self._send_json({"error": "Chemin de clé USB ou de dossier manquant."}, status=400)
                return

            target = Path(os.path.expanduser(raw_path)).resolve()
            result = scan_usb_or_folder(target)

            # Register each discovered audio file and replace abs_path with safe /api/audio/<token>
            for t in result["tracks"]:
                abs_p = t.get("abs_path")
                if abs_p:
                    token = register_audio_file(abs_p)
                    if token:
                        t["url"] = f"/api/audio/{token}"

            self._send_json(result)
        except ValueError as e:
            self._send_json({"error": str(e)}, status=400)
        except FileNotFoundError as e:
            self._send_json({"error": str(e)}, status=404)
        except Exception as e:
            self._send_json({"error": f"Erreur lors du scan USB/Rekordbox : {e}"}, status=500)

    def _handle_parse_xml(self):
        try:
            body = self._read_json_body()
            xml_text = body.get("xml") or ""
            if not xml_text.strip():
                self._send_json({"error": "Contenu rekordbox.xml vide."}, status=400)
                return

            parsed = parse_rekordbox_xml(xml_text)
            for t in parsed["tracks"]:
                abs_p = t.get("abs_path")
                if abs_p and t.get("exists_on_disk"):
                    token = register_audio_file(abs_p)
                    if token:
                        t["url"] = f"/api/audio/{token}"
                    else:
                        t["exists_on_disk"] = False
                        t["abs_path"] = None

            self._send_json(parsed)
        except Exception as e:
            self._send_json({"error": f"Erreur parsing rekordbox.xml : {e}"}, status=400)

    def _handle_export_xml(self):
        try:
            body = self._read_json_body()
            tracks = body.get("tracks") or []
            xml_str = generate_rekordbox_xml(tracks)
            payload = xml_str.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/xml; charset=utf-8")
            self.send_header("Content-Disposition", 'attachment; filename="mixdeck-rekordbox.xml"')
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except Exception as e:
            self._send_json({"error": f"Erreur export rekordbox.xml : {e}"}, status=500)

    def _resolve_export_track_audio(self, track: dict, include_audio: bool):
        if not include_audio:
            return None, Path(track.get("filename") or "track.wav").suffix or ".wav"

        # 1. Server-registered USB/local file via /api/audio/<token>
        url = str(track.get("url") or "")
        if url.startswith("/api/audio/"):
            tok = url[len("/api/audio/") :].strip("/")
            p = lookup_audio_file(tok)
            if p and p.is_file():
                return p.read_bytes(), p.suffix.lower()

        # 2. Local ./tracks/ file
        if url.startswith("/tracks/"):
            rel = urllib.parse.unquote(url[len("/tracks/") :])
            try:
                p = (TRACKS_DIR / rel).resolve()
                p.relative_to(TRACKS_DIR.resolve())
                if p.is_file() and p.suffix.lower() in AUDIO_EXTENSIONS:
                    return p.read_bytes(), p.suffix.lower()
            except Exception:
                pass

        # 3. Pre-registered audio file only (never allow reading arbitrary unapproved files!)
        abs_p = track.get("abs_path")
        if abs_p:
            p = Path(abs_p)
            if is_registered_audio_path(p):
                return p.read_bytes(), p.suffix.lower()

        # 4. Inline base64 audio from browser (Studio demo / browser-dropped file)
        if track.get("audio_b64"):
            raw = base64.b64decode(track["audio_b64"], validate=False)
            raw_ext = str(track.get("audio_ext") or ".wav").lower()
            ext = raw_ext if raw_ext in AUDIO_EXTENSIONS else ".wav"
            return raw, ext

        safe_fn_ext = Path(track.get("filename") or "track.wav").suffix.lower()
        return None, (safe_fn_ext if safe_fn_ext in AUDIO_EXTENSIONS else ".wav")

    def _handle_hardware_export(self):
        try:
            body = self._read_json_body(max_bytes=250 * 1024 * 1024)
            if not body:
                self._send_json({"error": "Requête d'export invalide ou vide."}, status=400)
                return

            raw_target = str(body.get("target") or "pioneer_cdj")
            target = raw_target if raw_target in HARDWARE_PROFILES else "pioneer_cdj"
            mode = str(body.get("mode") or "metadata_only")  # metadata_only | zip | usb_dir
            if mode not in ("metadata_only", "zip", "usb_dir"):
                mode = "metadata_only"
            audio_format = str(body.get("audio_format") or "keep")  # keep | wav | aiff
            if audio_format not in ("keep", "wav", "aiff"):
                audio_format = "keep"
            playlist_name = str(body.get("playlist_name") or "MixDeck Studio Set").strip()[:80] or "MixDeck Studio Set"
            tracks = body.get("tracks") or []

            if not isinstance(tracks, list) or not tracks:
                self._send_json({"error": "Aucune piste sélectionnée pour l'export."}, status=400)
                return

            if mode == "metadata_only":
                if target == "traktor":
                    content = generate_traktor_nml(tracks, playlist_name).encode("utf-8")
                    fname, ctype = "collection.nml", "application/xml; charset=utf-8"
                elif target == "virtualdj":
                    content = generate_virtualdj_xml(tracks).encode("utf-8")
                    fname, ctype = "virtualdj_database.xml", "application/xml; charset=utf-8"
                elif target == "serato_denon":
                    safe_pl = sanitize_fat32_name(playlist_name, max_len=48)
                    content = generate_serato_crate(tracks)
                    fname, ctype = f"{safe_pl}.crate", "application/octet-stream"
                else:
                    content = generate_rekordbox_xml(tracks).encode("utf-8")
                    fname, ctype = "rekordbox.xml", "application/xml; charset=utf-8"

                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Disposition", f'attachment; filename="{fname}"')
                self.send_header("Content-Length", str(len(content)))
                self.end_headers()
                self.wfile.write(content)
                return

            # Full audio + hardware metadata pack (ZIP or direct write to USB drive)
            tracks_with_audio = []
            for t in tracks:
                raw_bytes, ext = self._resolve_export_track_audio(t, include_audio=True)
                tracks_with_audio.append((t, raw_bytes, ext))

            files_map = build_hardware_export_files(target, tracks_with_audio, audio_format, playlist_name)

            if mode == "usb_dir":
                dest_raw = str(body.get("dest_path") or "").strip()
                if not dest_raw:
                    self._send_json({"error": "Chemin de clé USB ou dossier de destination manquant."}, status=400)
                    return
                dest_dir = Path(os.path.expanduser(dest_raw)).resolve()
                if not dest_dir.exists() or not dest_dir.is_dir():
                    self._send_json({"error": f"Dossier / clé USB introuvable : {dest_dir}"}, status=404)
                    return
                if not _is_safe_export_dir(dest_dir):
                    self._send_json({"error": "Ce dossier système ou sensible ne peut pas être utilisé comme cible d'export USB."}, status=403)
                    return
                written = write_files_to_directory(dest_dir, files_map)
                self._send_json({
                    "ok": True,
                    "target_name": HARDWARE_PROFILES.get(target, {}).get("name", target),
                    "files_written": written,
                    "tracks_count": len(tracks),
                    "dest_path": str(dest_dir),
                })
                return

            # Default: downloadable ZIP pack ready to unzip onto USB stick
            zip_bytes = pack_files_to_zip_bytes(files_map)
            zip_name = f"MixDeck-Export-{target}.zip"
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Disposition", f'attachment; filename="{zip_name}"')
            self.send_header("Content-Length", str(len(zip_bytes)))
            self.end_headers()
            self._safe_write(zip_bytes)
        except ValueError as e:
            self._send_json({"error": str(e)}, status=400)
        except Exception as e:
            self._send_json({"error": f"Erreur lors de l'export platine : {e}"}, status=500)

    def _handle_sc_callback(self, query_str: str):
        qs = urllib.parse.parse_qs(query_str)
        code = (qs.get("code") or [""])[0]
        state_tok = (qs.get("state") or [""])[0]
        err = (qs.get("error") or [""])[0]

        if err:
            html = self._oauth_popup_html(False, f"Connexion annulée ou refusée ({err}).")
        elif not code or not state_tok:
            html = self._oauth_popup_html(False, "Paramètres OAuth manquants dans le callback SoundCloud.")
        else:
            try:
                user = SC_CLIENT.complete_user_oauth(code, state_tok)
                html = self._oauth_popup_html(True, f"Connecté à SoundCloud en tant que {user['username']} !")
            except SoundCloudError as e:
                html = self._oauth_popup_html(False, str(e))

        payload = html.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    @staticmethod
    def _oauth_popup_html(ok: bool, message: str) -> str:
        safe_msg = html_lib.escape(str(message or ""), quote=True)
        safe_js_msg = json.dumps(str(message or "")).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
        js_flag = "true" if ok else "false"
        return f"""<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>SoundCloud — MixDeck Studio</title>
<style>body{{background:#0d111b;color:#f1f5f9;font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;text-align:center}}
.box{{background:#151a28;border:1px solid rgba(255,112,67,.5);border-radius:10px;padding:24px 28px;max-width:420px}}
h2{{margin:0 0 8px;color:{'#00e676' if ok else '#ff5252'}}}p{{color:#94a3b8;font-size:13px}}</style></head>
<body><div class="box"><h2>{'✓ Connexion réussie' if ok else 'Erreur SoundCloud'}</h2><p>{safe_msg}</p>
<p style="font-size:11px;margin-top:12px">Vous pouvez fermer cette fenêtre.</p></div>
<script>
if (window.opener) {{
  window.opener.postMessage({{ type: 'mixdeck-soundcloud-oauth', ok: {js_flag}, message: {safe_js_msg} }}, window.location.origin);
  if ({js_flag}) setTimeout(() => window.close(), 900);
}}
</script></body></html>"""

    def log_message(self, format, *args):
        # Silence noisy 3s heartbeat logs to keep output readable
        if args and "/api/client/ping" in str(args[0]):
            return
        sys.stderr.write(f"[MixDeck] {self.address_string()} - {format % args}\n")


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def find_available_port(preferred_port: int = 8080) -> int:
    """Choisit le port préféré (conserve l'origine localStorage) ou un port libre de secours."""
    candidates = [preferred_port] + list(range(18080, 18110)) + [0]
    for cand in candidates:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", cand))
                return int(s.getsockname()[1])
            except OSError:
                continue
    return preferred_port


def start_embedded_server(preferred_port: int = 8080):
    """
    Démarre le moteur local dans un thread interne du processus natif (utilisé par mixdeck_app.py).
    Retourne (httpd, actual_port). Aucun processus externe n'est lancé : fermer la fenêtre
    arrête immédiatement et proprement le serveur.
    """
    global ACTIVE_PORT, _SERVER_START_TIME
    _SERVER_START_TIME = time.time()
    TRACKS_DIR.mkdir(parents=True, exist_ok=True)
    port = find_available_port(preferred_port)
    ACTIVE_PORT = port
    httpd = ReusableTCPServer(("127.0.0.1", port), DJRequestHandler)
    actual_port = int(httpd.server_address[1])
    ACTIVE_PORT = actual_port
    thread = threading.Thread(target=httpd.serve_forever, name="MixDeckBackend", daemon=True)
    thread.start()
    return httpd, actual_port


def main():
    global ACTIVE_PORT, _SERVER_START_TIME
    _SERVER_START_TIME = time.time()
    port = int(os.environ.get("PORT", "8080"))
    no_open = "--no-open" in sys.argv
    auto_exit = "--auto-exit" in sys.argv
    port_file: Optional[Path] = None

    for arg in sys.argv[1:]:
        if arg.isdigit():
            port = int(arg)
        elif arg.startswith("--port-file="):
            port_file = Path(arg.split("=", 1)[1])

    ACTIVE_PORT = port
    TRACKS_DIR.mkdir(exist_ok=True)

    with ReusableTCPServer(("127.0.0.1", port), DJRequestHandler) as httpd:
        url = f"http://127.0.0.1:{port}"
        print("==================================================")
        print("  MixDeck Studio — Simulateur de Platines DJ")
        print(f"  Ouvrez dans votre navigateur : {url}")
        print(f"  Dossier pistes locales       : {TRACKS_DIR}")
        print("  Support USB + Rekordbox (PDB / Plus / XML / AIFF)")
        if auto_exit:
            print("  Arrêt automatique actif à la fermeture de la fenêtre")
            _start_auto_exit_watchdog(httpd, port_file)
        print("  Appuyez sur Ctrl+C pour arrêter")
        print("==================================================")
        if not no_open:
            try:
                webbrowser.open(url)
            except Exception:
                pass
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nArrêt de MixDeck Studio.")


if __name__ == "__main__":
    main()
