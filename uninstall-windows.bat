@echo off
chcp 65001 >nul
echo Desinstallation des raccourcis MixDeck Studio...

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$startMenu = [Environment]::GetFolderPath('Programs') + '\MixDeck Studio.lnk'; " ^
  "$desktop = [Environment]::GetFolderPath('Desktop') + '\MixDeck Studio.lnk'; " ^
  "Remove-Item -Force -ErrorAction SilentlyContinue $startMenu, $desktop;"

echo.
echo [OK] Les raccourcis MixDeck Studio ont ete retires du Menu Demarrer et du Bureau.
pause
