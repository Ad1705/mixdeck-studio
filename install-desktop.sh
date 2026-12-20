#!/usr/bin/env bash
# Installe (ou désinstalle avec --uninstall) MixDeck Studio dans le menu des applications Linux
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
APPS_DIR="${HOME}/.local/share/applications"
ICONS_DIR="${HOME}/.local/share/icons/hicolor/scalable/apps"
DESKTOP_FILE="${APPS_DIR}/mixdeck-studio.desktop"
ICON_DEST="${ICONS_DIR}/mixdeck-studio.svg"

if [[ "${1:-}" == "--uninstall" ]]; then
  rm -f "${DESKTOP_FILE}" "${ICON_DEST}"
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "${APPS_DIR}" || true
  echo "✓ MixDeck Studio a été retiré du menu des applications."
  exit 0
fi

chmod +x "${APP_DIR}/start.sh" "${APP_DIR}/launch_app.sh" "${APP_DIR}/server.py"

mkdir -p "${APPS_DIR}" "${ICONS_DIR}"
cp "${APP_DIR}/public/icon.svg" "${ICON_DEST}"

cat > "${DESKTOP_FILE}" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=MixDeck Studio
GenericName=Simulateur de Platines DJ
Comment=Simulateur de platines DJ 2 voies (Rekordbox, USB, Audius, AIFF, FX)
Exec=${APP_DIR}/launch_app.sh
Icon=${ICON_DEST}
Path=${APP_DIR}
Terminal=false
Categories=AudioVideo;Audio;Music;
Keywords=DJ;Mix;Platines;Rekordbox;Turntable;Audio;
StartupNotify=true
StartupWMClass=MixDeckStudio
EOF

chmod +x "${DESKTOP_FILE}"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "${APPS_DIR}" || true

echo "✓ MixDeck Studio installé comme application de bureau !"
echo "  Dossier     : ${APP_DIR}"
echo "  Raccourci   : ${DESKTOP_FILE}"
echo "  Icône       : ${ICON_DEST}"
echo "  Vous pouvez maintenant lancer 'MixDeck Studio' depuis votre menu d'applications."
