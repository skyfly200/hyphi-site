@echo off
where node >nul 2>nul || (echo Node.js is not installed. Get the LTS version from nodejs.org. & exit /b 1)
node "%~dp0hyphi-print.mjs" %*
