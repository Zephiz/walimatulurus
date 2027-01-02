@echo off
cd /d %~dp0
if "%DL_SECRET%"=="" set DL_SECRET=change-this-secret
python -m pip install -U flask yt-dlp requests
if errorlevel 1 (
  echo.
  echo Python could not install packages. Install Python 3 from python.org and tick "Add python.exe to PATH".
  pause
  exit /b 1
)
title Walimatulurus YouTube download helper - keep this window open
echo.
echo Download helper is running on http://127.0.0.1:8080
echo Keep this window open. Press Ctrl+C to stop it.
echo.
python server.py
pause
