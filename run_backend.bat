@echo off
REM Backend FastAPI en http://localhost:8000
cd /d "%~dp0lab-simulator\backend"
set PYTHONUTF8=1
"%~dp0venv\Scripts\python.exe" -m uvicorn main:app --reload --port 8000
pause
