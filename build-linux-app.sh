#!/usr/bin/env bash
# Compile un binaire natif autonome Linux : dist/MixDeckStudio
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${APP_DIR}"

echo "=================================================="
echo "  Compilation Application Native Linux"
echo "=================================================="

if [[ ! -x "${APP_DIR}/.venv-app/bin/python" ]]; then
  python3 -m venv --system-site-packages "${APP_DIR}/.venv-app"
fi

"${APP_DIR}/.venv-app/bin/python" -m pip install --quiet --upgrade pyinstaller

"${APP_DIR}/.venv-app/bin/pyinstaller" \
  --noconfirm \
  --clean \
  --onefile \
  --windowed \
  --name "MixDeckStudio" \
  --add-data "public:public" \
  mixdeck_app.py

echo ""
echo "✓ Exécutable Linux autonome généré : ${APP_DIR}/dist/MixDeckStudio"
