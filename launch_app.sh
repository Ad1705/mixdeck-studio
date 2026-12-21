#!/usr/bin/env bash
# Lance MixDeck Studio comme une vraie application de bureau (fenêtre autonome)
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
RUNTIME_DIR="${XDG_RUNTIME_DIR:-${HOME}/.cache}/mixdeck-studio"
mkdir -p "${RUNTIME_DIR}"
chmod 700 "${RUNTIME_DIR}" 2>/dev/null || true
PORT_FILE="${RUNTIME_DIR}/server.port"
LOG_FILE="${RUNTIME_DIR}/server.log"

is_this_mixdeck() {
  local p="$1"
  python3 - "$p" "$APP_DIR" <<'PY'
import json, sys, urllib.request
port, expected_root = sys.argv[1], sys.argv[2]
try:
    with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=0.6) as r:
        data = json.loads(r.read().decode("utf-8"))
        ok = (
            data.get("app") == "mixdeck-studio"
            and data.get("root") == expected_root
            and data.get("index_ok") is True
        )
        sys.exit(0 if ok else 1)
except Exception:
    sys.exit(1)
PY
}

find_free_port() {
  python3 - "${1:-8080}" <<'PY'
import socket, sys
start = int(sys.argv[1])
candidates = list(range(start, start + 30)) + list(range(8780, 8820))
for p in candidates:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("127.0.0.1", p))
            print(p)
            sys.exit(0)
        except OSError:
            continue
sys.exit(1)
PY
}

CHOSEN_PORT=""

# 1. Réutiliser le serveur déjà actif pour CE dossier si possible
if [[ -f "${PORT_FILE}" ]]; then
  SAVED_PORT="$(cat "${PORT_FILE}" 2>/dev/null || true)"
  if [[ "${SAVED_PORT}" =~ ^[0-9]+$ ]] && is_this_mixdeck "${SAVED_PORT}"; then
    CHOSEN_PORT="${SAVED_PORT}"
  fi
fi

if [[ -z "${CHOSEN_PORT}" ]] && is_this_mixdeck "${PORT:-8080}"; then
  CHOSEN_PORT="${PORT:-8080}"
fi

# 2. Sinon, choisir automatiquement un port libre et démarrer server.py en arrière-plan
if [[ -z "${CHOSEN_PORT}" ]]; then
  CHOSEN_PORT="$(find_free_port "${PORT:-8080}")"
  nohup python3 "${APP_DIR}/server.py" "${CHOSEN_PORT}" --no-open --auto-exit "--port-file=${PORT_FILE}" >"${LOG_FILE}" 2>&1 &
  echo "${CHOSEN_PORT}" > "${PORT_FILE}"

  for _ in $(seq 1 40); do
    if is_this_mixdeck "${CHOSEN_PORT}"; then
      break
    fi
    sleep 0.1
  done
fi

URL="http://127.0.0.1:${CHOSEN_PORT}"

# 3. Ouvrir en mode fenêtre autonome (Chromium/Chrome/Brave) ou navigateur par défaut (Firefox)
for browser in google-chrome google-chrome-stable chromium chromium-browser brave-browser microsoft-edge vivaldi; do
  if command -v "${browser}" >/dev/null 2>&1; then
    exec "${browser}" --app="${URL}" --class=MixDeckStudio --window-size=1440,900 >/dev/null 2>&1 &
    exit 0
  fi
done

if command -v xdg-open >/dev/null 2>&1; then
  exec xdg-open "${URL}" >/dev/null 2>&1 &
  exit 0
fi

echo "MixDeck Studio tourne sur ${URL}"
