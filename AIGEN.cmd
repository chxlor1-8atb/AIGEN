@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo AIGEN needs Node.js 22.7 or later. See START-HERE.md.
  pause
  exit /b 1
)
node start.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
