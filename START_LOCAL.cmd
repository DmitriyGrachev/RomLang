@echo off
setlocal
cd /d "%~dp0site"
if errorlevel 1 goto missing_project
if not exist "package.json" goto missing_project
where node >nul 2>&1
if errorlevel 1 goto missing_node
where npm >nul 2>&1
if errorlevel 1 goto missing_node
node -e "const v=process.versions.node.split('.').map(Number);if(v[0]<22||(v[0]===22 && v[1]<13))process.exit(1)"
if errorlevel 1 goto old_node
if not exist "node_modules\wrangler\bin\wrangler.js" goto missing_dependencies
if not exist "dist\server\index.js" goto missing_build
if not exist "dist\client\" goto missing_build

echo Starting RomLang locally. Keep this window open.
echo After the server is ready, open this address:
echo http://127.0.0.1:5173/
echo.
echo Press Ctrl+C in this window to stop the server.
call npm run local:start
if errorlevel 1 goto failed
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

:missing_dependencies
echo Dependencies are missing. Run SETUP_LOCAL.cmd first.
pause
exit /b 1

:missing_build
echo The application has not been built. Run SETUP_LOCAL.cmd first.
pause
exit /b 1

:failed
echo.
echo The server stopped. Keep the error above for troubleshooting.
echo Keep the course tab open. Restart START_LOCAL.cmd and retry saving in the same tab.
pause
exit /b 1
