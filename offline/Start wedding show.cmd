@echo off
cd /d "%~dp0"
start "Wedding show" /min powershell.exe -NoProfile -ExecutionPolicy Bypass -File "app\server.ps1"
