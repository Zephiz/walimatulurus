@echo off
cd /d "%~dp0"
if exist "app\server.ps1" goto go
echo.
echo   The zip isn't unzipped yet.
echo.
echo   1. Close this window.
echo   2. Right click the zip file and choose Extract All.
echo   3. Open "Start Walimatulurus" in the new folder.
echo.
pause
exit /b 1
:go
start "Walimatulurus" /min powershell.exe -NoProfile -ExecutionPolicy Bypass -File "app\server.ps1"
