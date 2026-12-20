@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

echo ==================================================
echo   Installation de MixDeck Studio (Windows)
echo ==================================================
echo.

:: Detecter Python 3 (pythonw.exe pour lancement silencieux sans terminal)
set "PYTHONW="
for /f "delims=" %%i in ('py -3 -c "import sys, pathlib; p = pathlib.Path(sys.executable).with_name('pythonw.exe'); print(p if p.exists() else sys.executable)" 2^>nul') do (
    if not defined PYTHONW set "PYTHONW=%%i"
)

if not defined PYTHONW (
    for /f "delims=" %%i in ('where pythonw 2^>nul') do (
        if not defined PYTHONW set "PYTHONW=%%i"
    )
)

if not defined PYTHONW (
    for /f "delims=" %%i in ('where python 2^>nul') do (
        if not defined PYTHONW set "PYTHONW=%%i"
    )
)

if not defined PYTHONW (
    echo [ERREUR] Python 3 n'est pas installe sur ce PC.
    echo Telechargez-le gratuitement sur https://www.python.org/downloads/
    echo ^(cochez "Add python.exe to PATH" lors de l'installation^), puis relancez ce script.
    echo.
    pause
    exit /b 1
)

echo Python detecte : "%PYTHONW%"
echo Creation des raccourcis ^(Menu Demarrer + Bureau^)...

powershell -NoProfile -ExecutionPolicy Bypass -Command "$WshShell = New-Object -ComObject WScript.Shell; $appDir = $env:APP_DIR; $target = $env:PYTHONW; $scriptArg = '\"' + (Join-Path $appDir 'launch_windows.pyw') + '\"'; $icon = Join-Path $appDir 'public\icon.ico'; $startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'MixDeck Studio.lnk'; $desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) 'MixDeck Studio.lnk'; foreach ($lnkPath in @($startMenu, $desktop)) { $s = $WshShell.CreateShortcut($lnkPath); $s.TargetPath = $target; $s.Arguments = $scriptArg; $s.WorkingDirectory = $appDir; $s.IconLocation = $icon; $s.Description = 'MixDeck Studio - Simulateur de Platines DJ (Rekordbox, USB, Audius, AIFF)'; $s.Save(); }"

if errorlevel 1 (
    echo.
    echo [ERREUR] Impossible de creer les raccourcis Windows.
    pause
    exit /b 1
)

echo.
echo [OK] MixDeck Studio est installe !
echo   - Menu Demarrer : MixDeck Studio
echo   - Bureau        : MixDeck Studio
echo.
echo Vous pouvez maintenant lancer MixDeck Studio depuis votre Bureau ou le Menu Demarrer
echo ^(fenetre d'application autonome, sans terminal^).
echo.
pause
