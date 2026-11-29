@echo off
setlocal
cd /d "%~dp0site"
if errorlevel 1 goto missing_project
if not exist "package.json" goto missing_project
where node >nul 2>&1
if errorlevel 1 goto missing_node
where npm >nul 2>&1
if errorlevel 1 goto missing_node
where npx >nul 2>&1
if errorlevel 1 goto missing_node
node -e "const v=process.versions.node.split('.').map(Number);if(v[0]<22||(v[0]===22 && v[1]<13))process.exit(1)"
if errorlevel 1 goto old_node

echo Installing RomLang v17 dependencies. Internet is required.
call npx --yes pnpm@11.25.0 install --frozen-lockfile
if errorlevel 1 goto failed

echo Building RomLang v17. This may take a few minutes.
call npm run build
if errorlevel 1 goto failed

echo Preparing the local database.
call npm run local:db
if errorlevel 1 goto failed

echo.
echo Setup completed.
echo Open START_LOCAL.cmd to start RomLang v17.
pause
exit /b 0

:missing_project
echo The site folder is missing. Extract the complete ZIP before running this file.
pause
exit /b 1

:missing_node
echo Node.js and npm were not found. Install Node.js 24, then reopen this file.
pause
exit /b 1

:old_node
echo Node.js 22.13.0 or newer is required. Node.js 24 is recommended.
pause
exit /b 1

:failed
echo.
echo Setup did not complete. Keep the error above for troubleshooting.
pause
exit /b 1
