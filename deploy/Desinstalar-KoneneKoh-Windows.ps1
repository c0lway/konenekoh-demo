# ==============================================================================
# KoneneKoh Smile Maker — Desinstalador Limpio para Windows 10 / 11
# ==============================================================================
$ErrorActionPreference = "SilentlyContinue"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
Set-Location $RootDir

Write-Host "============================================================" -ForegroundColor White
Write-Host "  KoneneKoh Smile Maker - Limpieza / Desinstalacion Windows " -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor White

Write-Host "`n[1/5] Deteniendo procesos activos en puerto 5001 y PM2..." -ForegroundColor Cyan
# Detener PM2 si existiera de instalaciones anteriores
$pm2Cmd = Get-Command pm2 -ErrorAction SilentlyContinue
if ($pm2Cmd) {
    & pm2 delete konenekoh-clinica 2>$null
    & pm2 delete konenekoh-app 2>$null
    & pm2 kill 2>$null
    Write-Host "    PM2 detenido." -ForegroundColor Green
}

# Detener supervisor win-service-loop y cualquier proceso escuchando en puerto 5001
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object {
    $_.CommandLine -match "win-service-loop\.ps1"
} | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}
Get-NetTCPConnection -LocalPort 5001 -State Listen -ErrorAction SilentlyContinue | ForEach-Object {
    Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
}
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object {
    $_.CommandLine -match "server[\\/]index\.js"
} | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

Write-Host "`n[2/5] Eliminando tarea programada de auto-arranque..." -ForegroundColor Cyan
$taskName = "KoneneKoh-Servidor-Clinico"
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
& schtasks /Delete /TN $taskName /F 2>$null | Out-Null
Write-Host "    Tarea programada eliminada." -ForegroundColor Green

Write-Host "`n[3/5] Eliminando reglas de Firewall de Windows..." -ForegroundColor Cyan
Remove-NetFirewallRule -DisplayName "KoneneKoh Smile Maker (Puerto 5001)" -ErrorAction SilentlyContinue
& netsh advfirewall firewall delete rule name="KoneneKoh Smile Maker 5001" 2>$null | Out-Null
Write-Host "    Reglas de Firewall limpiadas." -ForegroundColor Green

Write-Host "`n[4/5] Eliminando accesos directos de Inicio y Escritorio..." -ForegroundColor Cyan
$desktopPath = [Environment]::GetFolderPath("Desktop")
$startupDir = [Environment]::GetFolderPath("Startup")
Remove-Item (Join-Path $desktopPath "KoneneKoh Smile Maker.url") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $desktopPath "KoneneKoh Smile Maker.lnk") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $startupDir "KoneneKoh-Servidor.lnk") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $ScriptDir "run-hidden.vbs") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $ScriptDir "Abrir-App-Windows.vbs") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $ScriptDir "win-service-loop.ps1") -Force -ErrorAction SilentlyContinue
Write-Host "    Accesos directos eliminados." -ForegroundColor Green

Write-Host "`n[5/5] Limpiando dependencias y configuracion (.env / node_modules)..." -ForegroundColor Cyan
if (Test-Path (Join-Path $RootDir "node_modules")) {
    Remove-Item (Join-Path $RootDir "node_modules") -Recurse -Force
    Write-Host "    node_modules eliminado." -ForegroundColor Green
}
if (Test-Path (Join-Path $RootDir ".env")) {
    Remove-Item (Join-Path $RootDir ".env") -Force
    Write-Host "    .env eliminado." -ForegroundColor Green
}

Write-Host ""
$delDb = Read-Host "Deseas borrar tambien la base de datos de pacientes (server\konenekoh.db)? (s/N)"
if ($delDb -eq "s" -or $delDb -eq "S") {
    Remove-Item (Join-Path $RootDir "server\konenekoh.db*") -Force -ErrorAction SilentlyContinue
    Write-Host "    Base de datos eliminada." -ForegroundColor Yellow
} else {
    Write-Host "    Base de datos y respaldos conservados intactos." -ForegroundColor Green
}

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host "  Limpieza completada. Ya puedes reinstalar limpiamente      " -ForegroundColor Green
Write-Host "  ejecutando Instalar-KoneneKoh.bat                         " -ForegroundColor White
Write-Host "============================================================" -ForegroundColor Green
