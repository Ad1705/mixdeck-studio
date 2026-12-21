#!/usr/bin/env bash
# Démarre MixDeck Studio en application native Linux (ou en serveur web classique avec --web)
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${APP_DIR}"

if [[ "${1:-}" == "--web" ]]; then
  shift
  exec python3 "${APP_DIR}/server.py" "$@"
fi

exec "${APP_DIR}/launch_app.sh" "$@"
