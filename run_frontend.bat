@echo off
REM Frontend Vite en http://localhost:5173 (proxy /api -> localhost:8000)
cd /d "%~dp0lab-simulator\frontend"
call npm run dev
pause
