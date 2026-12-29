@echo off
title KoneneKoh CRM de Licencias
cd /d "%~dp0"
where node >nul 2>&1
if %errorlevel% neq 0 (
  echo [ERROR] Node.js no esta instalado en esta computadora.
  pause
  exit /b 1
)
start "" cmd /c "timeout /t 2 >nul && start http://127.0.0.1:5050"
node vendor-crm\server.js
if %errorlevel% neq 0 pause
