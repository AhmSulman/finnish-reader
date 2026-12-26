@echo off
rem Lukija: set up the venv, install requirements, serve the site.
rem   run.bat          serve the site at http://localhost:8000
rem   run.bat assistant  also install LM Studio and the Poro 2 model (about 6 GB)
rem   run.bat audio    also download the Piper voices and render missing clips
setlocal
cd /d "%~dp0"
set "PY=.venv\Scripts\python.exe"
if not defined PORT set "PORT=8000"

if exist "%PY%" goto have_venv
rem Piper needs onnxruntime, which has no Python 3.15 build yet.
set "PYVER="
for %%V in (3.12 3.13 3.11) do if not defined PYVER (
    py -%%V -c "import sys" >nul 2>&1 && set "PYVER=%%V"
)
if not defined PYVER (
    echo Python 3.11, 3.12 or 3.13 is needed. Try: winget install Python.Python.3.12
    goto fail
)
echo Creating .venv with Python %PYVER%...
py -%PYVER% -m venv .venv || goto fail

:have_venv
echo Checking requirements...
"%PY%" -m pip install -q --disable-pip-version-check -r tools\requirements.txt || goto fail

if /i "%~1"=="assistant" ("%PY%" tools\get_assistant.py || goto fail)
if /i not "%~1"=="audio" goto serve
where ffmpeg >nul 2>&1
if errorlevel 1 (
    echo ffmpeg is missing. Run: winget install Gyan.FFmpeg
    echo Then open a new terminal and run this again.
    goto fail
)
if not exist voices mkdir voices
"%PY%" -m piper_tts.download_voices fi_FI-harri-medium en_US-lessac-medium --data-dir voices || goto fail
"%PY%" tools\build.py --audio || goto fail

:serve
if not exist site\audio\fi echo NOTE: no Piper audio yet, so the page uses browser voices. Run: run.bat audio
echo Serving http://localhost:%PORT%  (Ctrl+C to stop)
if not defined NO_BROWSER start "" "http://localhost:%PORT%"
"%PY%" tools\serve.py %PORT%
exit /b %errorlevel%

:fail
echo.
echo Setup failed. See the message above.
pause
exit /b 1
