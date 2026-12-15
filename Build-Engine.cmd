@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.7 or later first.
  goto failed
)
where cl.exe >nul 2>&1
if not errorlevel 1 goto build
set "locator=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%locator%" goto needsmsvc
for /f "usebackq delims=" %%i in (`"%locator%" -latest -version "[17.0,18.0)" -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "vsroot=%%i"
if not defined vsroot goto needsmsvc
call "%vsroot%\Common7\Tools\VsDevCmd.bat" -arch=x64 -host_arch=x64
if errorlevel 1 goto needsmsvc
:build
cd /d "%~dp0"
node tools\build-engine.mjs
if errorlevel 1 goto failed
pause
exit /b 0
:needsmsvc
echo Install Visual Studio 2022 with Desktop development with C++ and run from its x64 Native Tools prompt.
:failed
pause
exit /b 1
