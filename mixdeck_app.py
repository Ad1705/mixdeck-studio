#!/usr/bin/env python3
"""
mixdeck_app.py — Application de bureau native autonome MixDeck Studio (Linux & Windows).

Aucune ouverture de navigateur web (Chrome/Edge/Firefox) ni d'onglet local :
- Le moteur audio/USB/Rekordbox local tourne dans un thread interne du processus natif
  et s'arrête instantanément dès que vous fermez la fenêtre.
- Linux   : Fenêtre native GTK3 + WebKit2GTK 4.1 (ou QtWebEngine si PySide6/PyQt6 est présent)
            avec icône native, stockage persistant, boîtes de dialogue "Enregistrer sous" natives,
            2e fenêtre native pour le Visualiseur Soirée et raccourci F11 plein écran.
- Windows : Fenêtre native Win32 + Microsoft Edge WebView2 (pywebview, moteur Chromium natif
            intégré à Windows 10/11 avec Web Audio, AudioWorklet, Web MIDI et Double Sortie Casque).
"""

import os
import signal
import sys
from pathlib import Path
from typing import Optional

import server


def _get_app_storage_dir() -> Path:
    """Dossier persistant dédié aux données WebView (localStorage, Hot Cues, options, tags)."""
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
        d = base / "MixDeckStudio" / "WebViewData"
    elif sys.platform == "darwin":
        d = Path.home() / "Library" / "Application Support" / "MixDeck Studio" / "WebViewData"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
        d = base / "mixdeck-studio" / "webview-data"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _get_downloads_dir() -> Path:
    for cand in (Path.home() / "Téléchargements", Path.home() / "Downloads", Path.home()):
        if cand.is_dir():
            return cand
    return Path.home()


# ==============================================================================
# BACKEND 1 : LINUX NATIF GTK3 + WEBKIT2GTK 4.1 (ZÉRO DÉPENDANCE PIP)
# ==============================================================================

def _run_gtk_webkit(url: str, debug: bool = False) -> bool:
    try:
        import gi
        gi.require_version("Gtk", "3.0")
        loaded_wk = False
        for wk_ver in ("4.1", "4.0"):
            try:
                gi.require_version("WebKit2", wk_ver)
                loaded_wk = True
                break
            except ValueError:
                continue
        if not loaded_wk:
            return False
        from gi.repository import Gdk, GLib, Gtk, WebKit2
    except Exception:
        return False

    # Tell Linux PulseAudio / PipeWire this is a stereo music app so Bluetooth headsets stay in A2DP stereo
    os.environ.setdefault("PULSE_PROP_application.name", "MixDeck Studio")
    os.environ.setdefault("PULSE_PROP_media.role", "music")

    GLib.set_prgname("MixDeckStudio")
    GLib.set_application_name("MixDeck Studio")

    # Force dark GTK3 theme so native <select> popups & file dialogs are always readable
    gtk_settings = Gtk.Settings.get_default()
    if gtk_settings is not None:
        try:
            gtk_settings.set_property("gtk-application-prefer-dark-theme", True)
        except Exception:
            pass

    # Persistent WebView storage (localStorage, Hot Cues, 18 Options, Tags, Academy)
    storage_root = _get_app_storage_dir()
    cache_dir = storage_root.parent / "webview-cache"
    cache_dir.mkdir(parents=True, exist_ok=True)

    wdm = WebKit2.WebsiteDataManager(
        base_data_directory=str(storage_root),
        base_cache_directory=str(cache_dir),
    )
    web_ctx = WebKit2.WebContext.new_with_website_data_manager(wdm)

    icon_svg = server.PUBLIC_DIR / "icon.svg"
    icon_ico = server.PUBLIC_DIR / "icon.ico"

    def _apply_window_icon(win):
        for ico in (icon_svg, icon_ico):
            if ico.is_file():
                try:
                    win.set_icon_from_file(str(ico))
                    return
                except Exception:
                    pass

    def _configure_settings(wv):
        s = wv.get_settings()
        s.set_enable_javascript(True)
        s.set_enable_webaudio(True)
        s.set_enable_webgl(True)
        s.set_enable_media_stream(True)
        s.set_enable_mediasource(True)
        s.set_enable_html5_local_storage(True)
        s.set_enable_html5_database(True)
        s.set_javascript_can_open_windows_automatically(True)
        s.set_media_playback_requires_user_gesture(False)
        s.set_enable_developer_extras(debug)
        try:
            s.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ALWAYS)
        except Exception:
            pass

    # Main native GTK window
    window = Gtk.Window(title="MixDeck Studio")
    window.set_wmclass("MixDeckStudio", "MixDeckStudio")
    window.set_role("MixDeckStudio")
    window.set_default_size(1440, 900)
    window.set_size_request(960, 620)
    window.set_position(Gtk.WindowPosition.CENTER)
    _apply_window_icon(window)

    # Dark window background prevents any white flash on startup
    dark_rgba = Gdk.RGBA(0.039, 0.047, 0.075, 1.0)
    webview = WebKit2.WebView.new_with_context(web_ctx)
    webview.set_background_color(dark_rgba)
    try:
        webview.set_is_muted(False)
    except Exception:
        pass
    _configure_settings(webview)

    # Native GTK Save File Dialog for exports (.wav, .zip, .xml, .json, .txt)
    def on_download_started(_ctx, download):
        def on_decide_destination(dl, suggested_filename):
            fname = suggested_filename or "MixDeck-Export"
            dialog = Gtk.FileChooserDialog(
                title="Enregistrer sous — MixDeck Studio",
                parent=window,
                action=Gtk.FileChooserAction.SAVE,
            )
            dialog.add_buttons(
                Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL,
                Gtk.STOCK_SAVE, Gtk.ResponseType.ACCEPT,
            )
            dialog.set_do_overwrite_confirmation(True)
            dialog.set_current_folder(str(_get_downloads_dir()))
            dialog.set_current_name(fname)
            resp = dialog.run()
            chosen = dialog.get_filename()
            dialog.destroy()

            if resp == Gtk.ResponseType.ACCEPT and chosen:
                dl.set_destination(Path(chosen).resolve().as_uri())
            else:
                dl.cancel()
            return True

        download.connect("decide-destination", on_decide_destination)

    web_ctx.connect("download-started", on_download_started)

    # Auto-approve microphone, audio devices & clipboard permissions for native app UX
    def on_permission_request(_wv, request):
        allowed_types = tuple(
            cls for cls in (
                getattr(WebKit2, "UserMediaPermissionRequest", None),
                getattr(WebKit2, "DeviceInfoPermissionRequest", None),
                getattr(WebKit2, "ClipboardPermissionRequest", None),
            )
            if cls is not None
        )
        if allowed_types and isinstance(request, allowed_types):
            request.allow()
            return True
        return False

    webview.connect("permission-request", on_permission_request)

    # Suppress web browser context menu (keep MixDeck right-click actions & text field editing)
    def on_context_menu(_wv, _menu, _event, hit_test):
        if debug or hit_test.context_is_editable():
            return False
        return True

    webview.connect("context-menu", on_context_menu)

    # Native 2nd GTK window for Party Visualizer (🎆) & SoundCloud OAuth popup
    def on_create_popup(parent_wv, _nav_action):
        popup_win = Gtk.Window(title="MixDeck Studio — Visualiseur")
        popup_win.set_wmclass("MixDeckStudio", "MixDeckStudio")
        popup_win.set_default_size(1280, 720)
        popup_win.set_position(Gtk.WindowPosition.CENTER)
        _apply_window_icon(popup_win)

        popup_wv = WebKit2.WebView.new_with_related_view(parent_wv)
        popup_wv.set_background_color(dark_rgba)
        _configure_settings(popup_wv)
        popup_wv.connect("permission-request", on_permission_request)
        popup_wv.connect("context-menu", on_context_menu)

        popup_fs = {"on": False}

        def on_popup_key(_w, ev):
            if ev.keyval == Gdk.KEY_F11:
                popup_fs["on"] = not popup_fs["on"]
                popup_win.fullscreen() if popup_fs["on"] else popup_win.unfullscreen()
                return True
            return False

        popup_win.connect("key-press-event", on_popup_key)
        popup_wv.connect("ready-to-show", lambda _v: popup_win.show_all())
        popup_wv.connect("close", lambda _v: popup_win.destroy())
        popup_wv.connect("notify::title", lambda v, _p: popup_win.set_title(v.get_title() or "MixDeck Studio"))
        popup_win.add(popup_wv)
        return popup_wv

    webview.connect("create", on_create_popup)

    # Native window shortcuts: F11 fullscreen, Ctrl+Q quit
    is_fs = {"on": False}

    def on_key_press(_win, event):
        if event.keyval == Gdk.KEY_F11:
            is_fs["on"] = not is_fs["on"]
            window.fullscreen() if is_fs["on"] else window.unfullscreen()
            return True
        if (event.state & Gdk.ModifierType.CONTROL_MASK) and event.keyval in (Gdk.KEY_q, Gdk.KEY_Q):
            window.close()
            return True
        return False

    window.connect("key-press-event", on_key_press)
    window.connect("destroy", Gtk.main_quit)

    window.add(webview)
    webview.load_uri(url)
    window.show_all()

    # Clean Ctrl+C exit in terminal
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGINT, Gtk.main_quit)
    Gtk.main()
    return True


# ==============================================================================
# BACKEND 2 : WINDOWS / MULTI-OS NATIF PYWEBVIEW (MICROSOFT EDGE WEBVIEW2)
# ==============================================================================

def _run_pywebview(url: str, debug: bool = False) -> bool:
    try:
        import webview
    except Exception:
        return False

    # Enable crisp HiDPI rendering & Windows AppUserModelID for proper taskbar icon grouping
    if os.name == "nt":
        try:
            import ctypes
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("MixDeck.Studio.Desktop.1")
        except Exception:
            pass

    storage_dir = _get_app_storage_dir()
    webview.create_window(
        title="MixDeck Studio",
        url=url,
        width=1440,
        height=900,
        min_size=(960, 620),
        background_color="#0a0c13",
        text_select=False,
        confirm_close=False,
    )

    start_kwargs = {
        "private_mode": False,
        "storage_path": str(storage_dir),
        "debug": debug,
    }
    if os.name == "nt":
        start_kwargs["gui"] = "edgechromium"

    try:
        webview.start(**start_kwargs)
    except Exception:
        # Retry with default pywebview GUI backend if edgechromium hint fails
        start_kwargs.pop("gui", None)
        webview.start(**start_kwargs)
    return True


# ==============================================================================
# BACKEND 3 : QTWEBENGINE NATIF (PYSIDE6 / PYQT6 — CHROMIUM NATIF LINUX/WINDOWS)
# ==============================================================================

def _run_qt_webengine(url: str, debug: bool = False) -> bool:
    qt_mod = None
    for name in ("PySide6", "PyQt6"):
        try:
            __import__(f"{name}.QtWebEngineWidgets")
            qt_mod = name
            break
        except Exception:
            continue
    if not qt_mod:
        return False

    if qt_mod == "PySide6":
        from PySide6.QtCore import QUrl, Qt
        from PySide6.QtGui import QColor, QIcon, QKeySequence, QShortcut
        from PySide6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile, QWebEngineSettings
        from PySide6.QtWebEngineWidgets import QWebEngineView
        from PySide6.QtWidgets import QApplication, QFileDialog, QMainWindow
    else:
        from PyQt6.QtCore import QUrl, Qt
        from PyQt6.QtGui import QColor, QIcon, QKeySequence, QShortcut
        from PyQt6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile, QWebEngineSettings
        from PyQt6.QtWebEngineWidgets import QWebEngineView
        from PyQt6.QtWidgets import QApplication, QFileDialog, QMainWindow

    # Tell Linux PulseAudio / PipeWire this is a stereo music app so Bluetooth headsets stay in A2DP stereo
    os.environ.setdefault("PULSE_PROP_application.name", "MixDeck Studio")
    os.environ.setdefault("PULSE_PROP_media.role", "music")

    app = QApplication(sys.argv)
    app.setApplicationName("MixDeck Studio")
    if hasattr(app, "setDesktopFileName"):
        app.setDesktopFileName("mixdeck-studio")

    icon_path = server.PUBLIC_DIR / ("icon.ico" if os.name == "nt" else "icon.svg")
    if icon_path.is_file():
        app.setWindowIcon(QIcon(str(icon_path)))

    storage_dir = _get_app_storage_dir()
    profile = QWebEngineProfile("MixDeckStudio", app)
    profile.setPersistentStoragePath(str(storage_dir))
    profile.setCachePath(str(storage_dir.parent / "webview-cache"))
    profile.setPersistentCookiesPolicy(QWebEngineProfile.PersistentCookiesPolicy.ForcePersistentCookies)

    settings = profile.settings()
    settings.setAttribute(QWebEngineSettings.WebAttribute.PlaybackRequiresUserGesture, False)
    settings.setAttribute(QWebEngineSettings.WebAttribute.JavascriptCanOpenWindows, True)
    settings.setAttribute(QWebEngineSettings.WebAttribute.LocalStorageEnabled, True)

    popups = []

    class MixDeckPage(QWebEnginePage):
        def __init__(self, prof, parent=None):
            super().__init__(prof, parent)
            self.featurePermissionRequested.connect(self._on_perm)

        def _on_perm(self, origin, feature):
            self.setFeaturePermission(origin, feature, QWebEnginePage.PermissionPolicy.PermissionGrantedByUser)

        def createWindow(self, _wtype):
            pwin = QMainWindow()
            pwin.setWindowTitle("MixDeck Studio — Visualiseur")
            pwin.resize(1280, 720)
            pview = QWebEngineView(pwin)
            ppage = MixDeckPage(profile, pview)
            pview.setPage(ppage)
            pwin.setCentralWidget(pview)
            pwin.show()
            popups.append(pwin)
            return ppage

    win = QMainWindow()
    win.setWindowTitle("MixDeck Studio")
    win.resize(1440, 900)
    win.setMinimumSize(960, 620)

    def on_download(download):
        suggested = download.downloadFileName() or "MixDeck-Export"
        dest, _ = QFileDialog.getSaveFileName(win, "Enregistrer sous — MixDeck Studio", str(_get_downloads_dir() / suggested))
        if dest:
            download.setDownloadDirectory(str(Path(dest).parent))
            download.setDownloadFileName(Path(dest).name)
            download.accept()
        else:
            download.cancel()

    profile.downloadRequested.connect(on_download)

    view = QWebEngineView(win)
    page = MixDeckPage(profile, view)
    page.setBackgroundColor(QColor("#0a0c13"))
    view.setPage(page)
    if not debug:
        view.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
    view.setUrl(QUrl(url))
    win.setCentralWidget(view)

    fs_shortcut = QShortcut(QKeySequence("F11"), win)
    fs_shortcut.activated.connect(lambda: win.showNormal() if win.isFullScreen() else win.showFullScreen())

    quit_shortcut = QShortcut(QKeySequence("Ctrl+Q"), win)
    quit_shortcut.activated.connect(win.close)

    win.show()
    app.exec()
    return True


def _show_missing_runtime_error() -> None:
    msg = (
        "Impossible de démarrer la fenêtre native de MixDeck Studio.\n\n"
        + (
            "Sur Windows, lancez install-windows.bat (installe pywebview automatiquement) "
            "ou exécutez : pip install pywebview"
            if os.name == "nt"
            else "Sur Linux, installez GTK3/WebKit2GTK :\n"
            "  sudo apt install python3-gi gir1.2-webkit2-4.1\n"
            "ou installez PySide6 / pywebview."
        )
    )
    sys.stderr.write(msg + "\n")
    if os.name == "nt":
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, msg, "MixDeck Studio — Dépendance manquante", 0x10)
        except Exception:
            pass


def main() -> None:
    debug = "--debug" in sys.argv
    forced_backend: Optional[str] = None
    preferred_port = int(os.environ.get("PORT", "8080"))

    for arg in sys.argv[1:]:
        if arg.startswith("--backend="):
            forced_backend = arg.split("=", 1)[1].strip().lower()
        elif arg.isdigit():
            preferred_port = int(arg)

    httpd, actual_port = server.start_embedded_server(preferred_port=preferred_port)
    url = f"http://127.0.0.1:{actual_port}/"

    backends_map = {
        "gtk": _run_gtk_webkit,
        "qt": _run_qt_webengine,
        "pywebview": _run_pywebview,
    }

    if forced_backend in backends_map:
        order = [forced_backend]
    elif os.name == "nt":
        # Windows: Edge WebView2 (pywebview) first -> QtWebEngine
        order = ["pywebview", "qt"]
    else:
        # Linux: QtWebEngine (Chromium native if installed) -> GTK3+WebKit2GTK (preinstalled!) -> pywebview
        order = ["qt", "gtk", "pywebview"]

    try:
        launched = False
        for name in order:
            if backends_map[name](url, debug=debug):
                launched = True
                break
        if not launched:
            _show_missing_runtime_error()
            sys.exit(1)
    finally:
        try:
            httpd.shutdown()
            httpd.server_close()
        except Exception:
            pass


if __name__ == "__main__":
    main()
