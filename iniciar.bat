@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set "NODE_CMD="

where node >nul 2>nul
if %errorlevel%==0 (
  set "NODE_CMD=node"
) else if exist "%ProgramFiles%\nodejs\node.exe" (
  set "NODE_CMD=%ProgramFiles%\nodejs\node.exe"
) else if exist "%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe" (
  set "ELECTRON_RUN_AS_NODE=1"
  set "NODE_CMD=%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe"
)

if "%NODE_CMD%"=="" (
  echo.
  echo [ERROR] No se encontro Node.js 18+ en este ordenador.
  echo Instala Node.js desde https://nodejs.org/ y vuelve a ejecutar iniciar.bat.
  echo.
  pause
  exit /b 1
)

echo Iniciando Segundo Cerebro Local...
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:3000/"
"%NODE_CMD%" server\local-server.mjs
if %errorlevel% neq 0 (
  echo.
  echo El servidor se detuvo con un error.
  pause
)
endlocal
