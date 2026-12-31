@echo off
setlocal
title SILENT VECTOR - LAN server
cd /d "%~dp0"

set "PY="
python --version >nul 2>nul
if not errorlevel 1 set "PY=python"
if defined PY goto run

py -3 --version >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if defined PY goto run

python3 --version >nul 2>nul
if not errorlevel 1 set "PY=python3"
if defined PY goto run

goto nopython

:run
echo.
echo  SILENT VECTOR - local network server
echo  Keep this window open while you play.
echo.
%PY% tools\net-server.py 12000
goto end

:nopython
echo.
echo  Python 3 was not found on this computer.
echo.
echo  1. Download it from https://www.python.org/downloads/
echo  2. In the installer, tick "Add python.exe to PATH"
echo  3. Run this file again
echo.

:end
echo.
pause
