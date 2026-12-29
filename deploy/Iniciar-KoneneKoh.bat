@echo off
title KoneneKoh Smile Maker - Servidor Clinico
cd /d "%~dp0\.."

set "NODE_BIN=node"
set "NPM_BIN=npm"
if exist "runtime\node\node.exe" (
  set "NODE_BIN=%CD%\runtime\node\node.exe"
  set "NPM_BIN=%CD%\runtime\node\npm.cmd"
  set "PATH=%CD%\runtime\node;%PATH%"
) else (
  where node >nul 2>&1
  if errorlevel 1 (
    if exist "C:\Program Files\nodejs\node.exe" (
      set "NODE_BIN=C:\Program Files\nodejs\node.exe"
      set "NPM_BIN=C:\Program Files\nodejs\npm.cmd"
      set "PATH=C:\Program Files\nodejs;%PATH%"
    ) else (
      echo [ERROR] Node.js no esta instalado en esta PC. Ejecuta Instalar-KoneneKoh.bat.
      pause
      exit /b 1
    )
  )
)

"%NODE_BIN%" -e "require('sqlite3')" >nul 2>&1
if errorlevel 1 (
  echo Reparando dependencias nativas para Windows ^(sqlite3^)...
  if exist "node_modules" rmdir /s /q "node_modules"
  call "%NPM_BIN%" install --omit=dev --no-audit --no-fund
  "%NODE_BIN%" -e "require('sqlite3')" >nul 2>&1
  if errorlevel 1 (
    echo [ERROR] sqlite3 sigue sin cargar en Windows. Ejecuta Instalar-KoneneKoh.bat para reparar el entorno.
    pause
    exit /b 1
  )
)

"%NODE_BIN%" deploy\start-clinica.mjs
if %errorlevel% neq 0 (
  echo.
  echo El servidor se detuvo con un error. Revisa los mensajes anteriores.
  pause
)
