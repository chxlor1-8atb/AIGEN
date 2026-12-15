@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\node.exe" (
  echo Please reinstall AIGEN Studio. See START-HERE.txt.
  pause
  exit /b 1
)
echo AIGEN Studio - Windows Preview
echo Keep this window open. Press Ctrl+C to stop.
"runtime\node.exe" start.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
