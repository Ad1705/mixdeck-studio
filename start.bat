@echo off
chcp 65001 >nul
cd /d "%~dp0"

if "%~1"=="--web" (
    shift
    py -3 server.py %* 2>nul || python server.py %*
    pause
    exit /b 0
)

if exist ".venv-app\Scripts\pythonw.exe" (
    start "" ".venv-app\Scripts\pythonw.exe" "mixdeck_app.py" %*
    exit /b 0
)

where pyw >nul 2>&1
if %errorlevel%==0 (
    start "" pyw -3 mixdeck_app.py %*
    exit /b 0
)

where pythonw >nul 2>&1
if %errorlevel%==0 (
    start "" pythonw mixdeck_app.py %*
    exit /b 0
)

echo [ERREUR] Python 3 est requis. Lancez d'abord install-windows.bat ou installez Python 3.
pause
