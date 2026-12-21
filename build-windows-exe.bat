@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"
cd /d "%APP_DIR%"

echo ==================================================
echo   Compilation de MixDeckStudio.exe ^(Windows^)
echo ==================================================
echo.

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
    echo [ERREUR] Python 3 est requis pour compiler MixDeckStudio.exe.
    pause
    exit /b 1
)

if not exist "%APP_DIR%\.venv-app\Scripts\python.exe" (
    "%PY_EXE%" -m venv "%APP_DIR%\.venv-app"
)

echo Installation de pywebview et PyInstaller dans .venv-app...
"%APP_DIR%\.venv-app\Scripts\python.exe" -m pip install --quiet --upgrade pywebview pyinstaller
if errorlevel 1 (
    echo [ERREUR] Echec installation des dependances de build.
    pause
    exit /b 1
)

echo Compilation de dist\MixDeckStudio.exe ^(avec icone et interface embarquee^)...
"%APP_DIR%\.venv-app\Scripts\pyinstaller.exe" ^
  --noconfirm ^
  --clean ^
  --onefile ^
  --windowed ^
  --name "MixDeckStudio" ^
  --icon "public\icon.ico" ^
  --add-data "public;public" ^
  mixdeck_app.py

if errorlevel 1 (
    echo [ERREUR] Echec de la compilation.
    pause
    exit /b 1
)

echo.
echo [OK] Application Windows autonome prete : "%APP_DIR%\dist\MixDeckStudio.exe"
echo Vous pouvez copier et partager ce fichier .exe sur n'importe quel PC Windows 10/11
echo ^(aucune installation de Python ni navigateur requis^).
echo.
pause
