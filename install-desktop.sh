#!/usr/bin/env bash
# Installe (ou désinstalle avec --uninstall) l'application de bureau native Linux MixDeck Studio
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

# Vérifier le moteur de fenêtre natif Linux (GTK3 + WebKit2GTK ou QtWebEngine)
if ! python3 -c "
ok = False
try:
    import gi
    gi.require_version('Gtk', '3.0')
    for v in ('4.1', '4.0'):
        try:
            gi.require_version('WebKit2', v)
            ok = True
            break
        except ValueError:
            pass
except Exception:
    pass
if not ok:
    for mod in ('PySide6.QtWebEngineWidgets', 'PyQt6.QtWebEngineWidgets', 'webview'):
        try:
            __import__(mod)
            ok = True
            break
        except Exception:
            pass
raise SystemExit(0 if ok else 1)
"; then
  echo "⚠️  Moteur de fenêtre native Linux manquant."
  echo "    Installez GTK3 + WebKit2GTK :"
  echo "    sudo apt install python3-gi gir1.2-webkit2-4.1"
  exit 1
fi

chmod +x "${APP_DIR}/start.sh" "${APP_DIR}/launch_app.sh" "${APP_DIR}/mixdeck_app.py" "${APP_DIR}/server.py"
[[ -f "${APP_DIR}/build-linux-app.sh" ]] && chmod +x "${APP_DIR}/build-linux-app.sh"

mkdir -p "${APPS_DIR}" "${ICONS_DIR}"
cp "${APP_DIR}/public/icon.svg" "${ICON_DEST}"

cat > "${DESKTOP_FILE}" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=MixDeck Studio
GenericName=Application DJ Native
Comment=Application de bureau DJ native (9 platines, Rekordbox, USB, MIDI, Stems, FX)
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

echo "✓ MixDeck Studio installé en tant qu'application de bureau Linux native !"
echo "  Dossier     : ${APP_DIR}"
echo "  Raccourci   : ${DESKTOP_FILE}"
echo "  Icône       : ${ICON_DEST}"
echo "  Fenêtre     : Native GTK3 + WebKit2GTK (sans navigateur, arrêt automatique à la fermeture)"
