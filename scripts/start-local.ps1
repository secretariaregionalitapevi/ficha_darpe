$ErrorActionPreference = 'Stop'
$appRoot = Split-Path -Parent $PSScriptRoot
$appPort = 3011
$envFile = Join-Path $appRoot '.env'
if (Test-Path -LiteralPath $envFile) {
    $portLine = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^PORT\s*=' } | Select-Object -First 1
    if ($portLine -and $portLine -match '=\s*["'']?(\d+)') { $appPort = [int]$Matches[1] }
}
$appUrl = "http://127.0.0.1:$appPort/ficha_darpe/"
$healthUrl = $appUrl + 'api/health'
function Get-DarpeHealth {
    try { return Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2 } catch { return $null }
}
$health = Get-DarpeHealth
if (-not $health) {
    $listener = Get-NetTCPConnection -LocalPort $appPort -State Listen -ErrorAction SilentlyContinue
    if ($listener) { throw "A porta $appPort pertence a outro processo. Configure outra PORT no .env." }
    $nodePath = (Get-Command node.exe -ErrorAction Stop).Source
    $serverProcess = Start-Process -FilePath $nodePath -ArgumentList 'src/server.js' -WorkingDirectory $appRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $appRoot 'app-server.log') -RedirectStandardError (Join-Path $appRoot 'app-server-error.log')
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        Start-Sleep -Milliseconds 500
        $health = Get-DarpeHealth
        if ($health -or $serverProcess.HasExited) { break }
    }
}
if (-not $health -or $health.app -ne 'ficha-darpe') { throw 'O aplicativo não respondeu. Confira app-server-error.log.' }
Start-Process $appUrl
Write-Host "Ficha DARPE disponível em $appUrl"
