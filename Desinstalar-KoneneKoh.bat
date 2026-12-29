@echo off
title KoneneKoh Smile Maker - Desinstalador Windows
cd /d "%~dp0"

net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Solicitando permisos de Administrador...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\Desinstalar-KoneneKoh-Windows.ps1"
echo.
pause
