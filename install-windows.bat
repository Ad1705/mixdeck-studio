@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

echo ==================================================
echo   Installation de MixDeck Studio (App Native Win)
echo ==================================================
echo.

:: Detecter Python 3
set "PY_EXE="
for /f "delims=" %%i in ('py -3 -c "import sys; print(sys.executable)" 2^>nul') do (
    if not defined PY_EXE set "PY_EXE=%%i"
)
if not defined PY_EXE (
    for /f "delims=" %%i in ('where python 2^>nul') do (
        if not defined PY_EXE set "PY_EXE=%%i"
    )
)

if not defined PY_EXE (
    echo [ERREUR] Python 3 n'est pas installe sur ce PC.
    echo Telechargez-le gratuitement sur https://www.python.org/downloads/
    echo ^(cochez "Add python.exe to PATH" lors de l'installation^), puis relancez ce script.
    echo.
    pause
    exit /b 1
)

echo Python detecte : "%PY_EXE%"
echo Preparation de l'environnement d'application native ^(Microsoft Edge WebView2^)...

if not exist "%APP_DIR%\.venv-app\Scripts\pythonw.exe" (
    "%PY_EXE%" -m venv "%APP_DIR%\.venv-app"
    if errorlevel 1 (
        echo [ERREUR] Impossible de creer l'environnement .venv-app.
        pause
        exit /b 1
    )
)

"%APP_DIR%\.venv-app\Scripts\python.exe" -m pip install --quiet --upgrade pywebview
if errorlevel 1 (
    echo [ERREUR] Impossible d'installer pywebview ^(verifiez votre connexion internet^).
    pause
    exit /b 1
)

set "PYTHONW=%APP_DIR%\.venv-app\Scripts\pythonw.exe"
echo Creation des raccourcis ^(Menu Demarrer + Bureau^)...

powershell -NoProfile -ExecutionPolicy Bypass -Command "$WshShell = New-Object -ComObject WScript.Shell; $appDir = $env:APP_DIR; $target = $env:PYTHONW; $scriptArg = '\"' + (Join-Path $appDir 'mixdeck_app.py') + '\"'; $icon = Join-Path $appDir 'public\icon.ico'; $startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'MixDeck Studio.lnk'; $desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) 'MixDeck Studio.lnk'; foreach ($lnkPath in @($startMenu, $desktop)) { $s = $WshShell.CreateShortcut($lnkPath); $s.TargetPath = $target; $s.Arguments = $scriptArg; $s.WorkingDirectory = $appDir; $s.IconLocation = $icon; $s.Description = 'MixDeck Studio - Application DJ Native (Rekordbox, USB, MIDI, Stems)'; $s.Save(); }"

if errorlevel 1 (
    echo.
    echo [ERREUR] Impossible de creer les raccourcis Windows.
    pause
    exit /b 1
)

echo.
echo [OK] MixDeck Studio est installe en tant que vraie application Windows native !
echo   - Menu Demarrer : MixDeck Studio
echo   - Bureau        : MixDeck Studio
echo   - Fenetre Win32 native ^(WebView2^), sans navigateur et sans terminal.
echo   - Astuce : lancez build-windows-exe.bat pour compiler un fichier MixDeckStudio.exe autonome !
echo.
pause
