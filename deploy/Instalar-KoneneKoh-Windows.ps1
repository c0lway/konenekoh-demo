# ==============================================================================
# KoneneKoh Smile Maker — Instalador Oficial para Windows 10 / 11
# ==============================================================================
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
$InstallersDir = Join-Path $ScriptDir "instaladores"
Set-Location $RootDir

function Write-Step($num, $text) {
    Write-Host ""
    Write-Host "[$num] $text" -ForegroundColor Cyan
}

function Refresh-EnvPath {
    $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path = "$machinePath;$userPath"
}

function Invoke-NativeQuiet($FilePath, $Arguments) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $FilePath @Arguments *> $null
        return $LASTEXITCODE
    } catch {
        return 1
    } finally {
        $ErrorActionPreference = $prev
    }
}

function Invoke-NativeVisible($FilePath, $Arguments) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $FilePath @Arguments
        return $LASTEXITCODE
    } catch {
        return 1
    } finally {
        $ErrorActionPreference = $prev
    }
}

function Test-SqliteReady($NodePath) {
    $code = "const s=require('sqlite3');const db=new s.Database(':memory:');db.get('SELECT 1',(e)=>{db.close();process.exit(e?1:0);});"
    $exit = Invoke-NativeQuiet $NodePath @("-e", $code)
    return ($exit -eq 0)
}

function Resolve-NodeExe {
    $portableNode = Join-Path $RootDir "runtime\node\node.exe"
    if (Test-Path $portableNode) { return $portableNode }
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    if (Test-Path "C:\Program Files\nodejs\node.exe") { return "C:\Program Files\nodejs\node.exe" }
    if (Test-Path "C:\Program Files (x86)\nodejs\node.exe") { return "C:\Program Files (x86)\nodejs\node.exe" }
    return $null
}

function Install-PortableNode22 {
    $runtimeDir = Join-Path $RootDir "runtime"
    $targetNodeDir = Join-Path $runtimeDir "node"
    $portableZip = Get-ChildItem -Path $InstallersDir -Filter "node*win-x64.zip" -ErrorAction SilentlyContinue | Select-Object -First 1
    $zipPath = Join-Path $env:TEMP "node-v22.14.0-win-x64.zip"
    $extractedTemp = Join-Path $env:TEMP "konenekoh-node-extract"

    if ($portableZip) {
        Write-Host "    Extrayendo Node.js v22 portable local: $($portableZip.Name)..." -ForegroundColor Green
        Copy-Item $portableZip.FullName $zipPath -Force
    } else {
        $zipUrl = "https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip"
        Write-Host "    Descargando Node.js v22.14.0 LTS portable para $targetNodeDir..." -ForegroundColor Yellow
        Invoke-WebRequest -Uri $zipUrl -OutFile $zipPath -UseBasicParsing
    }

    if (Test-Path $extractedTemp) { Remove-Item $extractedTemp -Recurse -Force }
    Expand-Archive -Path $zipPath -DestinationPath $extractedTemp -Force
    $innerFolder = Get-ChildItem -Path $extractedTemp -Directory | Select-Object -First 1
    if (-not $innerFolder) { throw "No se pudo extraer Node.js portable." }

    New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
    if (Test-Path $targetNodeDir) { Remove-Item $targetNodeDir -Recurse -Force }
    Move-Item -Path $innerFolder.FullName -Destination $targetNodeDir -Force
    Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
    Remove-Item $extractedTemp -Recurse -Force -ErrorAction SilentlyContinue
    return (Join-Path $targetNodeDir "node.exe")
}

function Install-Node22 {
    $localNode = Get-ChildItem -Path $InstallersDir -Filter "node*.msi" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($localNode) {
        Write-Host "    Instalando Node.js desde archivo local: $($localNode.Name)..." -ForegroundColor Green
        Start-Process msiexec.exe -ArgumentList "/i `"$($localNode.FullName)`" /qn /norestart" -Wait -NoNewWindow
    } else {
        $winget = Get-Command winget -ErrorAction SilentlyContinue
        $installedViaWinget = $false
        if ($winget) {
            try {
                Write-Host "    Descargando e instalando Node.js v22 LTS con winget..."
                $exit = Invoke-NativeVisible $winget.Source @("install", "--id", "OpenJS.NodeJS.LTS", "-v", "22.14.0", "--silent", "--accept-package-agreements", "--accept-source-agreements")
                if ($exit -eq 0) { $installedViaWinget = $true }
            } catch {}
        }
        if (-not $installedViaWinget) {
            $nodeUrl = "https://nodejs.org/dist/v22.14.0/node-v22.14.0-x64.msi"
            $nodeMsi = Join-Path $env:TEMP "node-v22.14.0-x64.msi"
            Write-Host "    Descargando Node.js v22.14.0 LTS desde nodejs.org..."
            Invoke-WebRequest -Uri $nodeUrl -OutFile $nodeMsi -UseBasicParsing
            Start-Process msiexec.exe -ArgumentList "/i `"$nodeMsi`" /qn /norestart" -Wait -NoNewWindow
            Remove-Item $nodeMsi -Force -ErrorAction SilentlyContinue
        }
    }
    Refresh-EnvPath
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        $env:Path = "C:\Program Files\nodejs;" + $env:Path
    }
}

Write-Host "============================================================" -ForegroundColor White
Write-Host "  KoneneKoh Smile Maker - Instalador Oficial Windows 10/11  " -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor White
Write-Host "Carpeta de instalacion: $RootDir"

# ------------------------------------------------------------------------------
# 1. VERIFICAR NODE.JS (Solo instala si falta o si sqlite3 falla despues)
# ------------------------------------------------------------------------------
Write-Step "1/7" "Verificando Node.js..."
$nodeExe = Resolve-NodeExe
if (-not $nodeExe) {
    Write-Host "    Node.js no detectado. Instalando Node.js v22 LTS..." -ForegroundColor Yellow
    Install-Node22
    $nodeExe = Resolve-NodeExe
    if (-not $nodeExe) { $nodeExe = Install-PortableNode22 }
    if (-not (Test-Path $nodeExe)) { throw "No se pudo instalar Node.js." }
    Write-Host "    Node.js instalado: $(& $nodeExe -v)" -ForegroundColor Green
} else {
    $nodeVerRaw = (& $nodeExe -v).Trim()
    $nodeArch = (& $nodeExe -p "process.platform + ' ' + process.arch").Trim()
    Write-Host "    Node.js ya instalado ($nodeVerRaw - $nodeArch). Omitiendo descarga innecesaria." -ForegroundColor Green
}

$nodeDir = Split-Path -Parent $nodeExe
if ($env:Path -notlike "*$nodeDir*") {
    $env:Path = "$nodeDir;" + $env:Path
}
$npmCmd = Join-Path $nodeDir "npm.cmd"
if (-not (Test-Path $npmCmd)) { $npmCmd = "npm.cmd" }

# ------------------------------------------------------------------------------
# 2. INSTALAR / VERIFICAR DEPENDENCIAS NATIVAS DE WINDOWS (sqlite3)
# ------------------------------------------------------------------------------
Write-Step "2/7" "Verificando dependencias nativas de Windows (sqlite3)..."
$sqliteOk = $false
if (Test-Path (Join-Path $RootDir "node_modules")) {
    if (Test-SqliteReady $nodeExe) {
        $sqliteOk = $true
        Write-Host "    Dependencias nativas (sqlite3) listas para Windows." -ForegroundColor Green
    } else {
        Write-Host "    node_modules existente no es compatible con Windows x64 (p. ej. binario Mac o danado)." -ForegroundColor Yellow
    }
}

if (-not $sqliteOk) {
    if (Test-Path (Join-Path $RootDir "node_modules")) {
        Write-Host "    Eliminando node_modules incompatible..." -ForegroundColor Yellow
        Remove-Item -Path (Join-Path $RootDir "node_modules") -Recurse -Force
    }
    # Limpiar cache previo de prebuilds para evitar binarios corruptos o de otra arquitectura
    Remove-Item -Path (Join-Path $env:USERPROFILE ".npm\_prebuilds") -Recurse -Force -ErrorAction SilentlyContinue

    Write-Host "    Descargando e instalando dependencias nativas para Windows..."
    Invoke-NativeVisible $npmCmd @("install", "--omit=dev", "--no-audit", "--no-fund") | Out-Null

    if (-not (Test-SqliteReady $nodeExe)) {
        Write-Host "    Reintentando compilacion/descarga limpia de sqlite3..." -ForegroundColor Yellow
        Remove-Item -Path (Join-Path $env:USERPROFILE ".npm\_prebuilds") -Recurse -Force -ErrorAction SilentlyContinue
        Invoke-NativeVisible $npmCmd @("rebuild", "sqlite3", "--foreground-scripts") | Out-Null
    }

    if (-not (Test-SqliteReady $nodeExe)) {
        Write-Host "    El Node del sistema no pudo cargar sqlite3. Instalando runtime Node v22 LTS aislado..." -ForegroundColor Yellow
        $nodeExe = Install-PortableNode22
        $nodeDir = Split-Path -Parent $nodeExe
        $env:Path = "$nodeDir;" + $env:Path
        $npmCmd = Join-Path $nodeDir "npm.cmd"
        Remove-Item -Path (Join-Path $RootDir "node_modules") -Recurse -Force -ErrorAction SilentlyContinue
        Remove-Item -Path (Join-Path $env:USERPROFILE ".npm\_prebuilds") -Recurse -Force -ErrorAction SilentlyContinue
        Invoke-NativeVisible $npmCmd @("install", "--omit=dev", "--no-audit", "--no-fund") | Out-Null
        if (-not (Test-SqliteReady $nodeExe)) {
            Write-Host "    [DIAGNOSTICO sqlite3]" -ForegroundColor Red
            & $nodeExe -e "require('sqlite3')"
            throw "sqlite3 no pudo cargarse en Windows. Si Avast bloqueo node_sqlite3.node, agrega excepcion a $RootDir"
        }
    }
    Write-Host "    Dependencias nativas (sqlite3) instaladas y verificadas correctamente." -ForegroundColor Green
}

# ------------------------------------------------------------------------------
# 3. VERIFICAR E INSTALAR TAILSCALE
# ------------------------------------------------------------------------------
Write-Step "3/7" "Verificando Tailscale..."
$tsExe = "C:\Program Files\Tailscale\tailscale.exe"
if (-not (Test-Path $tsExe)) {
    $localTs = Get-ChildItem -Path $InstallersDir -Filter "tailscale*" -ErrorAction SilentlyContinue |
               Where-Object { $_.Extension -in ".exe", ".msi" } | Select-Object -First 1
    if ($localTs) {
        Write-Host "    Instalando Tailscale desde carpeta local: $($localTs.Name)..." -ForegroundColor Green
        if ($localTs.Extension -eq ".msi") {
            Start-Process msiexec.exe -ArgumentList "/i `"$($localTs.FullName)`" /qn /norestart" -Wait -NoNewWindow
        } else {
            Start-Process $localTs.FullName -ArgumentList "/S" -Wait -NoNewWindow
        }
    } else {
        $tsInstalled = $false
        $winget = Get-Command winget -ErrorAction SilentlyContinue
        if ($winget) {
            try {
                Write-Host "    Intentando instalar Tailscale con winget..."
                & winget install --id Tailscale.Tailscale --silent --accept-package-agreements --accept-source-agreements
                if ($LASTEXITCODE -eq 0 -and (Test-Path $tsExe)) { $tsInstalled = $true }
            } catch {}
        }
        if (-not $tsInstalled) {
            try {
                $tsUrl = "https://pkgs.tailscale.com/stable/tailscale-setup-latest.exe"
                $tsTemp = Join-Path $env:TEMP "tailscale-setup-latest.exe"
                Write-Host "    Descargando Tailscale desde pkgs.tailscale.com..."
                Invoke-WebRequest -Uri $tsUrl -OutFile $tsTemp -UseBasicParsing
                Start-Process $tsTemp -ArgumentList "/S" -Wait -NoNewWindow
                Remove-Item $tsTemp -Force -ErrorAction SilentlyContinue
            } catch {
                Write-Host "    AVISO: No se pudo descargar Tailscale automaticamente." -ForegroundColor Yellow
                Write-Host "    Coloca el instalador en: $InstallersDir\tailscale-setup-latest.exe" -ForegroundColor Yellow
            }
        }
    }
} else {
    Write-Host "    Tailscale ya se encuentra instalado." -ForegroundColor Green
}

# ------------------------------------------------------------------------------
# 4. GENERAR ARCHIVO .env UNICO DE ESTE EQUIPO (Clave 64 chars + Puerto 5001)
# ------------------------------------------------------------------------------
Write-Step "4/7" "Generando archivo .env de seguridad (puerto 5001)..."
& $nodeExe (Join-Path $ScriptDir "setup-env.mjs")
if ($LASTEXITCODE -ne 0) {
    throw "No se pudo generar el archivo .env."
}

# ------------------------------------------------------------------------------
# 5. VERIFICACION PRE-FLIGHT DE SEGURIDAD Y BASE DE DATOS
# ------------------------------------------------------------------------------
Write-Step "5/7" "Ejecutando verificacion de produccion (prodCheck)..."
& $nodeExe (Join-Path $RootDir "server\prodCheck.js")
if ($LASTEXITCODE -ne 0) {
    throw "La verificacion de produccion reporto fallas criticas."
}

# ------------------------------------------------------------------------------
# 6. CONFIGURAR FIREWALL, LIMPIAR SCRIPTS LEGACY Y ARRANCAR SERVIDOR LIMPIO
# ------------------------------------------------------------------------------
Write-Step "6/7" "Configurando Firewall (puerto 5001) y arranque automatico limpio (sin .vbs)..."
try {
    $ruleName = "KoneneKoh Smile Maker (Puerto 5001)"
    if (-not (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort 5001 -Action Allow -Profile Any | Out-Null
    }
    Write-Host "    Regla de Firewall activa para puerto TCP 5001." -ForegroundColor Green
} catch {
    Invoke-NativeQuiet "netsh" @("advfirewall", "firewall", "add", "rule", "name=KoneneKoh Smile Maker 5001", "dir=in", "action=allow", "protocol=TCP", "localport=5001") | Out-Null
}

# Limpiar tareas/scripts .vbs anteriores que provocan falsos positivos de Avast
$taskName = "KoneneKoh-Servidor-Clinico"
try { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue } catch {}
Invoke-NativeQuiet "schtasks" @("/Delete", "/TN", $taskName, "/F") | Out-Null
Remove-Item (Join-Path $ScriptDir "run-hidden.vbs") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $ScriptDir "Abrir-App-Windows.vbs") -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $ScriptDir "win-service-loop.ps1") -Force -ErrorAction SilentlyContinue

# Detener procesos anteriores del supervisor o servidor en puerto 5001
try {
    Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue | Where-Object {
        $_.CommandLine -match "supervisor\.mjs|server[\\/]index\.js"
    } | ForEach-Object {
        Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Get-NetTCPConnection -LocalPort 5001 -State Listen -ErrorAction SilentlyContinue | ForEach-Object {
        Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
    }
} catch {}

# Registrar acceso directo en la carpeta Inicio de Windows apuntando directo a node.exe (limpio para Avast)
$supervisorJs = Join-Path $ScriptDir "supervisor.mjs"
$startupDir = [Environment]::GetFolderPath("Startup")
$startupLnk = Join-Path $startupDir "KoneneKoh-Servidor.lnk"
$iconPath = Join-Path $ScriptDir "konenekoh.ico"

$wsh = New-Object -ComObject WScript.Shell
$sLnk = $wsh.CreateShortcut($startupLnk)
$sLnk.TargetPath = $nodeExe
$sLnk.Arguments = "`"$supervisorJs`""
$sLnk.WorkingDirectory = $RootDir
$sLnk.WindowStyle = 7 # Minimized
if (Test-Path $iconPath) { $sLnk.IconLocation = "$iconPath,0" }
$sLnk.Description = "Servidor Clinico KoneneKoh Smile Maker"
$sLnk.Save()
Write-Host "    Auto-arranque configurado en Inicio de Windows ($startupLnk)." -ForegroundColor Green

# Iniciar servidor inmediatamente mediante node.exe minimizado (sin PowerShell oculto ni VBS)
Start-Process -FilePath $nodeExe -ArgumentList "`"$supervisorJs`"" -WorkingDirectory $RootDir -WindowStyle Minimized

# ------------------------------------------------------------------------------
# 7. VERIFICAR SALUD DEL SERVIDOR Y CREAR ACCESO DIRECTO EN ESCRITORIO
# ------------------------------------------------------------------------------
Write-Step "7/7" "Verificando conexion en http://127.0.0.1:5001/api/health..."

function Test-HealthFast {
    try {
        $req = [System.Net.WebRequest]::Create("http://127.0.0.1:5001/api/health")
        $req.Proxy = $null
        $req.Timeout = 1500
        $resp = $req.GetResponse()
        $code = [int]$resp.StatusCode
        $resp.Close()
        return ($code -eq 200)
    } catch {
        return $false
    }
}

$healthy = $false
Write-Host "    Esperando respuesta del servicio" -NoNewline
for ($i = 0; $i -lt 12; $i++) {
    if (Test-HealthFast) {
        $healthy = $true
        break
    }
    Write-Host "." -NoNewline
    Start-Sleep -Seconds 1
}
Write-Host ""

if (-not $healthy) {
    Write-Host "    AVISO: El servicio no respondio en 12 segundos." -ForegroundColor Yellow
    $logFile = Join-Path $RootDir "server\clinica.log"
    if (Test-Path $logFile) {
        Write-Host "    --- Ultimas lineas de server\clinica.log ---" -ForegroundColor Yellow
        Get-Content $logFile -Tail 20
    } else {
        Write-Host "    Ejecutando diagnostico directo de server\index.js..." -ForegroundColor Yellow
        & $nodeExe (Join-Path $RootDir "server\prodCheck.js")
    }
}

$desktopPath = [Environment]::GetFolderPath("Desktop")
$openBat = Join-Path $ScriptDir "Abrir-KoneneKoh.bat"
$shortcutUrl = Join-Path $desktopPath "KoneneKoh Smile Maker.url"
$shortcutLnk = Join-Path $desktopPath "KoneneKoh Smile Maker.lnk"
if (Test-Path $shortcutUrl) { Remove-Item $shortcutUrl -Force -ErrorAction SilentlyContinue }

$dLnk = $wsh.CreateShortcut($shortcutLnk)
$dLnk.TargetPath = $openBat
$dLnk.WorkingDirectory = $RootDir
$dLnk.WindowStyle = 7 # Minimized
if (Test-Path $iconPath) { $dLnk.IconLocation = "$iconPath,0" }
$dLnk.Description = "Abrir KoneneKoh Smile Maker"
$dLnk.Save()

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
if ($healthy) {
    Write-Host "  INSTALACION COMPLETADA AL 100% - SERVIDOR EN LINEA        " -ForegroundColor Green
    Write-Host "  Abre en tu navegador: http://localhost:5001               " -ForegroundColor White
} else {
    Write-Host "  ATENCION: Revisa los mensajes anteriores o Avast Antivirus" -ForegroundColor Red
    Write-Host "  Si Avast bloqueo Node.js, agrega una excepcion a:         " -ForegroundColor Yellow
    Write-Host "  $RootDir y $nodeExe" -ForegroundColor White
}
if (Test-Path $tsExe) {
    Write-Host "  Tailscale: Abre la app de Tailscale e inicia sesion.      " -ForegroundColor Cyan
    Write-Host "  Luego ejecuta: tailscale serve --bg http://127.0.0.1:5001 " -ForegroundColor Cyan
}
Write-Host "============================================================" -ForegroundColor Green

if ($healthy) {
    Start-Process "http://localhost:5001"
}
