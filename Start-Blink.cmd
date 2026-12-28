@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24.12 or newer from https://nodejs.org and open this file again.
  pause
  exit /b 1
)
if not exist "node_modules\faye-websocket\package.json" (
  call npm ci --omit=dev --ignore-scripts --no-audit --no-fund
  if errorlevel 1 (
    echo Could not install packages. Check your connection.
    pause
    exit /b 1
  )
)
set "NODE_ENV=development"
set "PORT=4380"
echo Starting Blink. Keep this window open while using the site.
node --env-file-if-exists=.env server/desktop.js
if errorlevel 1 pause
