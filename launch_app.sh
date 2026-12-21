#!/usr/bin/env bash
# Lance MixDeck Studio comme une vraie application de bureau native Linux (GTK3 + WebKit2GTK / QtWebEngine)
# Aucun navigateur web n'est ouvert ; fermer la fenêtre arrête immédiatement toute l'application.
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"

if [[ -x "${APP_DIR}/.venv-app/bin/python" ]]; then
  exec "${APP_DIR}/.venv-app/bin/python" "${APP_DIR}/mixdeck_app.py" "$@"
fi

exec python3 "${APP_DIR}/mixdeck_app.py" "$@"
