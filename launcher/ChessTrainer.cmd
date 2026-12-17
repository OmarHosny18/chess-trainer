@echo off
rem Chess Trainer launcher (desktop shortcut target): build if needed, start the local server, open the app window.
cd /d "%~dp0.."
if not exist dist\index.html (
  echo Building Chess Trainer for the first time...
  call npm run build || (echo Build failed. & pause & exit /b 1)
)
rem The app (and its saved data) lives at http://localhost:4173 - keep that port fixed.
netstat -ano | findstr /r /c:":4173 .*LISTENING" >nul || (
  start "Chess Trainer server" /min cmd /c "npm run preview -- --port 4173 --strictPort"
  timeout /t 3 /nobreak >nul
)
start "" chrome --app=http://localhost:4173
