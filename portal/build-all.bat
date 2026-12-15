@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Opening the download page: install the LTS version, then run this file again.
  start https://nodejs.org
  pause
  exit /b 1
)
echo Building all games. This can take a few minutes the first time...
node tools\build-all.mjs
echo.
pause
