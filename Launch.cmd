@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22.4 or newer is required. Install it and run this launcher again.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:4173 in your browser.
node server.mjs
pause
