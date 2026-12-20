#!/usr/bin/env bash
# Lance MixDeck Studio comme une vraie application de bureau (fenêtre autonome)
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${PORT:-8080}"
URL="http://127.0.0.1:${PORT}"
LOG_FILE="/tmp/mixdeck-studio-${USER:-user}.log"

is_server_up() {
  python3 -c "
import urllib.request, sys
try:
    urllib.request.urlopen('${URL}/api/local-tracks', timeout=0.6)
    sys.exit(0)
except Exception:
    sys.exit(1)
" >/dev/null 2>&1
}

# Démarre le serveur local en arrière-plan s'il ne tourne pas déjà
if ! is_server_up; then
  nohup python3 "${APP_DIR}/server.py" "${PORT}" --no-open >"${LOG_FILE}" 2>&1 &
  for _ in $(seq 1 30); do
    if is_server_up; then
      break
    fi
    sleep 0.1
  done
fi

# Ouvre en mode fenêtre d'application autonome (sans barre d'adresse) si un navigateur Chromium est présent
for browser in google-chrome google-chrome-stable chromium chromium-browser brave-browser microsoft-edge vivaldi; do
  if command -v "${browser}" >/dev/null 2>&1; then
    exec "${browser}" --app="${URL}" --class=MixDeckStudio --window-size=1440,900 >/dev/null 2>&1 &
    exit 0
  fi
done

# Repli sur le navigateur par défaut (ex: Firefox)
if command -v xdg-open >/dev/null 2>&1; then
  exec xdg-open "${URL}" >/dev/null 2>&1 &
  exit 0
fi

echo "MixDeck Studio tourne sur ${URL}"
