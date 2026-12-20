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

import hashlib
import http.server
import json
import mimetypes
import os
import socketserver
import sys
import threading
import urllib.parse
import webbrowser
from pathlib import Path
from typing import Dict

from aiff_converter import aiff_file_to_wav_bytes
from rekordbox_parser import (
    AUDIO_EXTENSIONS,
    detect_usb_mounts,
    generate_rekordbox_xml,
    parse_rekordbox_xml,
    scan_usb_or_folder,
)

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
TRACKS_DIR = BASE_DIR / "tracks"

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

# Safe server-side registry mapping opaque tokens -> approved absolute audio file paths
_REGISTRY_LOCK = threading.Lock()
_FILE_REGISTRY: Dict[str, Path] = {}


def register_audio_file(abs_path: str) -> str:
    """Enregistre un chemin audio local/USB et retourne un token opaque pour /api/audio/<token>."""
    p = Path(abs_path).resolve()
    token = hashlib.sha256(str(p).encode("utf-8")).hexdigest()[:20]
    with _REGISTRY_LOCK:
        _FILE_REGISTRY[token] = p
    return token


def lookup_audio_file(token: str):
    with _REGISTRY_LOCK:
        return _FILE_REGISTRY.get(token)


class DJRequestHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, obj, status=200):
        payload = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 64 * 1024 * 1024:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def _serve_audio_path(self, target: Path):
        if not target.is_file():
            self.send_error(404, "Audio file not found")
            return

        ext = target.suffix.lower()
        try:
            if ext in (".aiff", ".aif", ".aifc"):
                # Convert AIFF/AIFF-C to standard WAV on the fly for 100% browser compatibility
                data = aiff_file_to_wav_bytes(target)
                ctype = "audio/wav"
            else:
                data = target.read_bytes()
                ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        except Exception as e:
            self._send_json({"error": f"Erreur lecture/conversion audio : {e}"}, status=500)
            return

        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/local-tracks":
            self._handle_local_tracks()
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

        if path.startswith("/tracks/"):
            self._handle_track_file(urllib.parse.unquote(path[len("/tracks/") :]))
            return

        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/usb-scan":
            self._handle_usb_scan()
            return

        if path == "/api/rekordbox/parse-xml":
            self._handle_parse_xml()
            return

        if path == "/api/rekordbox/export-xml":
            self._handle_export_xml()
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
                    t["url"] = f"/api/audio/{token}"

            self._send_json(result)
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
                    t["url"] = f"/api/audio/{token}"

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

    def log_message(self, format, *args):
        sys.stderr.write(f"[MixDeck] {self.address_string()} - {format % args}\n")


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    port = int(os.environ.get("PORT", "8080"))
    no_open = "--no-open" in sys.argv
    for arg in sys.argv[1:]:
        if arg.isdigit():
            port = int(arg)

    TRACKS_DIR.mkdir(exist_ok=True)

    with ReusableTCPServer(("127.0.0.1", port), DJRequestHandler) as httpd:
        url = f"http://127.0.0.1:{port}"
        print("==================================================")
        print("  MixDeck Studio — Simulateur de Platines DJ")
        print(f"  Ouvrez dans votre navigateur : {url}")
        print(f"  Dossier pistes locales       : {TRACKS_DIR}")
        print("  Support USB + Rekordbox (PDB / Plus / XML / AIFF)")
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
