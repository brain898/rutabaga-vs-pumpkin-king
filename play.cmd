@echo off
setlocal
cd /d "%~dp0"
if not exist dist\index.html (
  call npm run build
  if errorlevel 1 goto failed
)
call npm run preview -- --host 127.0.0.1 --open
if not errorlevel 1 exit /b 0
:failed
echo Could not start the preview. Check Node.js and run npm install in the project folder.
pause
exit /b 1
