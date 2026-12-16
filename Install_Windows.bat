@echo off
setlocal EnableExtensions
pushd "%~dp0" || goto path_failed
python -m pip install -r requirements.txt
set "rc=%errorlevel%"
popd
if not "%rc%"=="0" goto failed
echo Installation complete. Run StartPanAgenda.bat.
pause
exit /b 0

:failed
echo Installation failed. Ensure Python 3.10 or newer is installed and available in PATH.
pause
exit /b %rc%

:path_failed
echo Could not access the PanAgenda application folder.
pause
exit /b 1
