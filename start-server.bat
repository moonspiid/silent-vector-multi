@echo off
setlocal
title SILENT VECTOR - LAN server
cd /d "%~dp0"

python --version >nul 2>nul && set "PY=python"
if not defined PY py -3 --version >nul 2>nul && set "PY=py -3"
if not defined PY python3 --version >nul 2>nul && set "PY=python3"
if not defined PY goto nopython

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
