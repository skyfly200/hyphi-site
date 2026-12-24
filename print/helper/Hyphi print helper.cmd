@echo off
title Hyphi print helper
where node >nul 2>nul || (echo Node.js is not installed. Get the LTS version from nodejs.org, then start this again. & pause & exit /b 1)
node "%~dp0run.mjs" %*
pause
