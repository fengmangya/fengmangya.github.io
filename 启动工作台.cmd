@echo off
setlocal
cd /d "%~dp0"
curl.exe --silent --fail --max-time 3 http://127.0.0.1:4173/__archive | findstr /c:"revision" >nul
if not errorlevel 1 (
  start "" http://127.0.0.1:4173/
  exit /b 0
)
if not exist "node_modules\.bin\vite.cmd" (
  call npm.cmd ci --no-fund --no-audit
  if errorlevel 1 goto failed
)
echo TRACE is starting. Keep this window open while editing.
call npm.cmd run dev -- --open
if not errorlevel 1 exit /b 0
:failed
echo Unable to start TRACE. Check Node.js and port 4173.
pause
exit /b 1
