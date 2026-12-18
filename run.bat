@echo off
REM run.bat - Inicia backend y frontend en ventanas separadas
cd /d "%~dp0"
if not exist "venv\Scripts\python.exe" (
  echo No existe venv\. Ejecuta primero setup_windows.bat
  pause
  exit /b 1
)
start "IQ Backend :8000" cmd /k "%~dp0run_backend.bat"
start "IQ Frontend :5173" cmd /k "%~dp0run_frontend.bat"
echo Backend:  http://localhost:8000
echo Frontend: http://localhost:5173
timeout /t 6 >nul
start "" http://localhost:5173
