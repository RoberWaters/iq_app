@echo off
REM setup_windows.bat - Instala todo lo necesario para correr IQ Lab Simulator en Windows
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1

if not exist "venv\Scripts\python.exe" (
  echo [1/3] Creando entorno virtual Python en venv\ ...
  python -m venv venv || (echo ERROR: no se pudo crear el venv. Instala Python 3.11+ & pause & exit /b 1)
) else (
  echo [1/3] venv ya existe, se reutiliza.
)

echo [2/3] Instalando dependencias del backend...
"venv\Scripts\python.exe" -m pip install --upgrade pip
"venv\Scripts\python.exe" -m pip install -r lab-simulator\backend\requirements.txt || (echo ERROR en pip install & pause & exit /b 1)

echo [3/3] Instalando dependencias del frontend...
pushd lab-simulator\frontend
call npm install || (echo ERROR en npm install & popd & pause & exit /b 1)
popd

echo.
echo Listo. Ejecuta run.bat para iniciar backend y frontend.
pause
