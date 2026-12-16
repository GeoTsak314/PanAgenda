@echo off
setlocal EnableExtensions
pushd "%~dp0" || goto path_failed
python panagenda.py --open-browser %*
set "rc=%errorlevel%"
popd
if not "%rc%"=="0" pause
exit /b %rc%

:path_failed
echo Could not access the PanAgenda application folder.
pause
exit /b 1
