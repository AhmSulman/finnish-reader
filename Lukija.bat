@echo off
rem Double-click to open Lukija. Starts it if needed, then opens it in the browser.
rem Keep the window open while you use Lukija; closing it stops Lukija.
setlocal
title Lukija
cd /d "%~dp0"
if not defined PORT set "PORT=8000"
set "URL=http://localhost:%PORT%"
set "ARGS=%*"
if /i "%~1"=="login" (
    set "ARGS="
    set "PAGE=/?login=1"
)

rem Lets "Continue with ChatGPT" on the Lukija website start this file, through a lukija: link.
rem The link's own text is never passed on, so a website can only start Lukija, nothing else.
reg add "HKCU\Software\Classes\lukija" /ve /d "URL:Lukija" /f >nul
reg add "HKCU\Software\Classes\lukija" /v "URL Protocol" /d "" /f >nul
reg add "HKCU\Software\Classes\lukija\shell\open\command" /ve /d "\"%~f0\" login" /f >nul

curl.exe -fs -m 3 -o nul "%URL%/api/chatgpt/status"
if not errorlevel 1 (
    echo Lukija is already running. Opening %URL%
    if not defined NO_BROWSER start "" "%URL%%PAGE%"
    exit /b 0
)

echo Starting Lukija. The first start can take a few minutes.
rem Wait in the background until the server answers, then open the browser.
if not defined NO_BROWSER start "" /b powershell -NoProfile -WindowStyle Hidden -Command "foreach ($i in 1..600) { curl.exe -fs -m 2 -o nul '%URL%/api/chatgpt/status'; if ($LASTEXITCODE -eq 0) { Start-Process '%URL%%PAGE%'; break }; Start-Sleep 1 }"
set "NO_BROWSER=1"
call "%~dp0run.bat" %ARGS%
