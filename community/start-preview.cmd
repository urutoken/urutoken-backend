@echo off
setlocal
powershell.exe -NoLogo -NoProfile -File "%~dp0start-preview.ps1"
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
