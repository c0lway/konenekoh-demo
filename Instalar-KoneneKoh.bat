@echo off
title KoneneKoh Smile Maker - Instalador Windows 10/11
cd /d "%~dp0"

:: Solicitar permisos de Administrador automaticamente si no los tiene
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Solicitando permisos de Administrador para instalar KoneneKoh...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\Instalar-KoneneKoh-Windows.ps1"
echo.
if %errorlevel% neq 0 (
  echo [ERROR] La instalacion encontro un problema. Revisa los mensajes anteriores.
)
pause
