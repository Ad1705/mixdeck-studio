#!/usr/bin/env python3
"""
launch_windows.pyw — Lanceur d'application de bureau Windows silencieux (sans fenêtre terminal).
- Vérifie si MixDeck Studio tourne déjà pour ce dossier via /api/health
- Sinon choisit automatiquement un port libre (8080, 8081, ...) et démarre server.py en arrière-plan
- Ouvre MixDeck Studio en fenêtre d'application autonome (Microsoft Edge / Chrome / Brave --app=)
  ou dans le navigateur par défaut.
"""

import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import webbrowser
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
TEMP_DIR = Path(tempfile.gettempdir())
PORT_FILE = TEMP_DIR / "mixdeck-studio.port"
LOG_FILE = TEMP_DIR / "mixdeck-studio.log"
DEFAULT_PORT = int(os.environ.get("PORT", "8080"))


def is_this_mixdeck(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=0.6) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return (
                data.get("app") == "mixdeck-studio"
                and Path(data.get("root", "")).resolve() == APP_DIR
                and data.get("index_ok") is True
            )
    except Exception:
        return False


def find_free_port(start: int = 8080) -> int:
    candidates = list(range(start, start + 30)) + list(range(8780, 8820))
    for p in candidates:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    return start


def ensure_server_running() -> int:
    # 1. Reuse existing MixDeck Studio instance for this exact directory
    if PORT_FILE.is_file():
        try:
            saved = int(PORT_FILE.read_text(encoding="utf-8").strip())
            if is_this_mixdeck(saved):
                return saved
        except Exception:
            pass

    if is_this_mixdeck(DEFAULT_PORT):
        return DEFAULT_PORT

    # 2. Pick a free port and spawn server.py completely hidden (no console window)
    port = find_free_port(DEFAULT_PORT)
    python_exe = sys.executable
    if os.name == "nt" and python_exe.lower().endswith("python.exe"):
        candidate_w = Path(python_exe).with_name("pythonw.exe")
        if candidate_w.is_file():
            python_exe = str(candidate_w)

    creationflags = 0
    if os.name == "nt":
        creationflags = (
            getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
            | getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
        )

    log_fp = open(LOG_FILE, "w", encoding="utf-8", errors="ignore")
    subprocess.Popen(
        [python_exe, str(APP_DIR / "server.py"), str(port), "--no-open", "--auto-exit", f"--port-file={PORT_FILE}"],
        cwd=str(APP_DIR),
        stdout=log_fp,
        stderr=log_fp,
        stdin=subprocess.DEVNULL,
        creationflags=creationflags,
        close_fds=(os.name != "nt"),
    )

    try:
        PORT_FILE.write_text(str(port), encoding="utf-8")
    except OSError:
        pass

    for _ in range(50):
        if is_this_mixdeck(port):
            break
        time.sleep(0.1)

    return port


def find_chromium_app_browser() -> str | None:
    if os.name == "nt":
        pf = os.environ.get("ProgramFiles", r"C:\Program Files")
        pf86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
        local_app = os.environ.get("LOCALAPPDATA", "")

        candidates = [
            os.path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
            os.path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
            os.path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(local_app, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
            os.path.join(local_app, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
        ]
        for path in candidates:
            if path and os.path.isfile(path):
                return path
        for exe in ("msedge.exe", "chrome.exe", "brave.exe"):
            found = shutil.which(exe)
            if found:
                return found
    else:
        for exe in ("google-chrome", "chromium", "chromium-browser", "brave-browser", "microsoft-edge"):
            found = shutil.which(exe)
            if found:
                return found
    return None


def main() -> None:
    port = ensure_server_running()
    url = f"http://127.0.0.1:{port}"
    browser = find_chromium_app_browser()

    if browser:
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000) if os.name == "nt" else 0
        subprocess.Popen(
            [browser, f"--app={url}", "--window-size=1440,900"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creationflags,
        )
    else:
        webbrowser.open(url)


if __name__ == "__main__":
    main()
