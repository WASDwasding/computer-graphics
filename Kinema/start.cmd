@echo off
setlocal
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%LocalAppData%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" goto fallback
set "PROFILE_ARG="
if defined KINEMA_TEST_PROFILE set PROFILE_ARG="--user-data-dir=%KINEMA_TEST_PROFILE%"
start "" "%EDGE%" %PROFILE_ARG% "%~dp0index.html"
exit /b 0
:fallback
start "" "%~dp0index.html"
exit /b 0
