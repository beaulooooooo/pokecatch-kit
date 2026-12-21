@echo off
chcp 65001 >nul
cd /d "%~dp0"
node serve_surge_lan.js
pause
