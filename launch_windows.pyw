#!/usr/bin/env python3
"""
launch_windows.pyw — Point d'entrée silencieux (sans fenêtre terminal) de l'application
de bureau native Windows MixDeck Studio (fenêtre Win32 + Microsoft Edge WebView2).
"""

import os
import sys
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))
os.chdir(str(APP_DIR))

import mixdeck_app

if __name__ == "__main__":
    mixdeck_app.main()
