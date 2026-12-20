@echo off
chcp 65001 >nul
cd /d "%~dp0"

where pyw >nul 2>&1
if %errorlevel%==0 (
    start "" pyw -3 launch_windows.pyw
    exit /b 0
)

where pythonw >nul 2>&1
if %errorlevel%==0 (
    start "" pythonw launch_windows.pyw
    exit /b 0
)

where py >nul 2>&1
if %errorlevel%==0 (
    py -3 server.py %*
    pause
    exit /b 0
)

where python >nul 2>&1
if %errorlevel%==0 (
    python server.py %*
    pause
    exit /b 0
)

echo [ERREUR] Python 3 est requis. Telechargez-le sur https://www.python.org/downloads/
pause
