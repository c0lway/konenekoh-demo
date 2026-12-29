@echo off
title KoneneKoh Smile Maker
cd /d "%~dp0.."

curl.exe -fsS --noproxy "*" http://127.0.0.1:5001/api/health >nul 2>&1
if %errorlevel% equ 0 goto OPEN_BROWSER

echo Iniciando servidor clinico KoneneKoh...
if exist "runtime\node\node.exe" (
  start "KoneneKoh Servidor" /min "runtime\node\node.exe" deploy\supervisor.mjs
  goto WAIT_LOOP
)
where node >nul 2>&1
if %errorlevel% equ 0 (
  start "KoneneKoh Servidor" /min node deploy\supervisor.mjs
) else if exist "C:\Program Files\nodejs\node.exe" (
  start "KoneneKoh Servidor" /min "C:\Program Files\nodejs\node.exe" deploy\supervisor.mjs
) else (
  echo [ERROR] No se encontro Node.js. Ejecuta Instalar-KoneneKoh.bat nuevamente.
  pause
  exit /b 1
)

:WAIT_LOOP

for /L %%i in (1,1,12) do (
  timeout /t 1 /nobreak >nul
  curl.exe -fsS --noproxy "*" http://127.0.0.1:5001/api/health >nul 2>&1
  if not errorlevel 1 goto OPEN_BROWSER
)

:OPEN_BROWSER
start "" "http://localhost:5001"
exit /b 0
