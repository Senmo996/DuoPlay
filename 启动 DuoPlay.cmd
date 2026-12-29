@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 22.17 or later is required.
  pause
  exit /b 1
)
if not exist node_modules\vite\package.json (
  call npm.cmd ci
  if errorlevel 1 goto fail
)
if not exist dist\index.html (
  call npm.cmd run build
  if errorlevel 1 goto fail
)
node server/index.mjs
if errorlevel 1 goto fail
exit /b 0
:fail
echo If DuoPlay is already running, open http://127.0.0.1:3760/
pause
exit /b 1
