@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 goto usepython
py -3 preview.py
goto finish
:usepython
python preview.py
:finish
if errorlevel 1 pause
