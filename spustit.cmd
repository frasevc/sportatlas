@echo off
cd /d "%~dp0"
start "" "http://localhost:4173"
node --use-system-ca server.mjs
pause
