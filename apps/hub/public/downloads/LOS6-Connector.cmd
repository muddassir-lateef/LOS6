@echo off
title LOS6 Connector
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText('%~f0'); iex $s.Substring($s.IndexOf('#PS'+'START'))"
echo.
echo   The connector has stopped. Press any key to close this window.
pause >nul
exit /b
#PSSTART
# LOS6 Connector: lets admins control this PC's OBS from the online hub.
#
#   1. switches on OBS's WebSocket server (with a strong password) if it's off
#   2. starts OBS if it isn't running
#   3. opens a Cloudflare quick tunnel (secure https/wss address, no account,
#      no router setup) to OBS
#   4. tells the hub where to find it; shows a pairing code until an admin pairs it
#
# Built into public/downloads/LOS6-Connector.cmd by scripts/build-connector.mjs.
# Keep this window open during the event. Close it to disconnect.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
try { $Host.UI.RawUI.WindowTitle = 'LOS6 Connector' } catch {}

$SUPA = 'https://skpvpmiirayuurtjjcxi.supabase.co'
$KEY = 'sb_publishable_7COohxsRXTzrVicguUP1Yw_FPQcramQ'
$Dir = Join-Path $env:LOCALAPPDATA 'LOS6Connector'
New-Item -ItemType Directory -Force -Path $Dir | Out-Null

function Say([string]$t, [string]$c = 'Gray') { Write-Host $t -ForegroundColor $c }
function NewSecret([int]$n) {
    $b = New-Object byte[] $n
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    ($b | ForEach-Object { $_.ToString('x2') }) -join ''
}
function Rpc([string]$name, $body) {
    Invoke-RestMethod -Method Post -Uri "$SUPA/rest/v1/rpc/$name" -TimeoutSec 20 `
        -Headers @{ apikey = $KEY; Authorization = "Bearer $KEY" } `
        -ContentType 'application/json' -Body ($body | ConvertTo-Json -Compress)
}
function ObsRunning { [bool](Get-Process -Name obs64, obs32 -ErrorAction SilentlyContinue) }
function PortOpen([int]$p) {
    $c = New-Object Net.Sockets.TcpClient
    try { $c.ConnectAsync('127.0.0.1', $p).Wait(800) -and $c.Connected } catch { $false } finally { $c.Close() }
}

Say ''
Say '  LOS6 Connector' 'Yellow'
Say '  League of Shaheens VI: remote control for this PC''s OBS' 'DarkYellow'
Say ''

# ---------- 1. OBS remote control (WebSocket server) ----------
$cfgPath = Join-Path $env:APPDATA 'obs-studio\plugin_config\obs-websocket\config.json'
$obsExe = Join-Path $env:ProgramFiles 'obs-studio\bin\64bit\obs64.exe'
$cfg = $null
if (Test-Path $cfgPath) { try { $cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json } catch { $cfg = $null } }
$ready = $cfg -and $cfg.server_enabled -and $cfg.auth_required -and $cfg.server_password
if (-not $ready) {
    if (-not (Test-Path (Join-Path $env:APPDATA 'obs-studio')) -and -not (Test-Path $obsExe)) {
        Say '  OBS Studio is not installed on this PC. Install it from obsproject.com, then run this again.' 'Red'
        return
    }
    if (ObsRunning) {
        Say '  Please CLOSE OBS for a moment, so the connector can switch on its remote control...' 'Yellow'
        while (ObsRunning) { Start-Sleep -Seconds 1 }
    }
    if (-not $cfg) { $cfg = New-Object PSObject }
    $port0 = 4455
    if ($cfg.server_port) { $port0 = [int]$cfg.server_port }
    $pw0 = NewSecret 12
    if ($cfg.server_password) { $pw0 = [string]$cfg.server_password }
    $set = @{ server_enabled = $true; auth_required = $true; server_port = $port0; server_password = $pw0; alerts_enabled = $false; first_load = $false }
    foreach ($k in $set.Keys) { $cfg | Add-Member -NotePropertyName $k -NotePropertyValue $set[$k] -Force }
    New-Item -ItemType Directory -Force -Path (Split-Path $cfgPath) | Out-Null
    # OBS can't read a byte-order mark, so write plain UTF-8
    [IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
    Say '  OBS remote control switched on (with a new strong password).' 'Green'
}
$port = 4455
if ($cfg.server_port) { $port = [int]$cfg.server_port }
$obsPassword = [string]$cfg.server_password

if (-not (ObsRunning)) {
    if (Test-Path $obsExe) {
        Say '  Starting OBS...'
        Start-Process -FilePath $obsExe -WorkingDirectory (Split-Path $obsExe)
    } else {
        Say '  Please start OBS.' 'Yellow'
    }
}
$waited = 0
while (-not (PortOpen $port)) {
    if ($waited % 10 -eq 0) { Say "  Waiting for OBS to open its remote control on port $port..." }
    Start-Sleep -Seconds 1; $waited++
}
Say '  OBS is ready.' 'Green'

# ---------- 2. Cloudflare tunnel tool ----------
$cf = $null
$cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
if ($cmd) { $cf = $cmd.Source }
foreach ($p in @((Join-Path ${env:ProgramFiles(x86)} 'cloudflared\cloudflared.exe'), (Join-Path $env:ProgramFiles 'cloudflared\cloudflared.exe'), (Join-Path $Dir 'cloudflared.exe'))) {
    if (-not $cf -and (Test-Path $p)) { $cf = $p }
}
if (-not $cf) {
    Say '  Downloading Cloudflare''s tunnel tool (once, about 60 MB)...'
    $cf = Join-Path $Dir 'cloudflared.exe'
    Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $cf
}

# a tunnel left over from a previous run of this window
$pidFile = Join-Path $Dir 'tunnel.pid'
if (Test-Path $pidFile) {
    try { Stop-Process -Id ([int](Get-Content $pidFile)) -Force -ErrorAction SilentlyContinue } catch {}
    Remove-Item $pidFile -ErrorAction SilentlyContinue
}

function Start-Tunnel {
    $log = Join-Path $Dir 'tunnel.log'
    Remove-Item $log, (Join-Path $Dir 'tunnel.out') -ErrorAction SilentlyContinue
    # http2 = over the normal HTTPS port (TCP 443). The default (QUIC, UDP 7844) is often blocked on
    # venue and ISP networks, which makes tunnels fail or drop.
    $proc = Start-Process -FilePath $cf -ArgumentList @('tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', "http://127.0.0.1:$port") `
        -RedirectStandardError $log -RedirectStandardOutput (Join-Path $Dir 'tunnel.out') -NoNewWindow -PassThru
    Set-Content -Path $pidFile -Value $proc.Id
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 1
        if (Test-Path $log) {
            # The tunnel's own address, never api.trycloudflare.com: that one only shows up in
            # cloudflared's error lines when Cloudflare refuses a tunnel (e.g. too many restarts).
            $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches |
                ForEach-Object { $_.Matches } | ForEach-Object { $_.Value } |
                Where-Object { $_ -ne 'https://api.trycloudflare.com' } | Select-Object -First 1
            if ($m) { return @{ proc = $proc; url = $m } }
        }
        if ($proc.HasExited) { break }
    }
    try { $proc.Kill() } catch {}
    # Say why, so the window isn't a silent retry loop.
    $script:tunnelError = ''
    if (Test-Path $log) {
        $err = Select-String -Path $log -Pattern 'ERR|error|failed|429' | Select-Object -Last 1
        if ($err) { $script:tunnelError = ($err.Line -replace '^\S+\s+', '').Trim() }
    }
    return $null
}

# ---------- 3. identity + pairing ----------
$devFile = Join-Path $Dir 'device.json'
if (Test-Path $devFile) { $dev = Get-Content $devFile -Raw | ConvertFrom-Json }
else {
    $dev = [pscustomobject]@{ secret = (NewSecret 24); name = $env:COMPUTERNAME }
    $dev | ConvertTo-Json | Set-Content -Path $devFile
}
$code = '{0:D6}' -f (Get-Random -Minimum 0 -Maximum 1000000)

$tunnel = $null
$fails = 0
$approved = $false
$hubOk = $true
try {
    while ($true) {
        if (-not $tunnel -or $tunnel.proc.HasExited) {
            Say '  Opening a secure tunnel to OBS...'
            $tunnel = Start-Tunnel
            if (-not $tunnel) {
                $fails++
                Say '  Could not open the tunnel.' 'Red'
                if ($script:tunnelError) { Say ('  Cloudflare said: ' + $script:tunnelError) 'DarkGray' }
                if ($fails -ge 3) {
                    Say ''
                    Say '  The tunnel lets OTHER computers (a crew laptop) control this OBS. Things to try:' 'Yellow'
                    Say '   - Is the internet working on this PC? Open any website in a browser.'
                    Say '   - Antivirus or firewall: allow cloudflared.exe (it is in this folder or Program Files).'
                    Say '   - Try another connection (a phone hotspot) to see if this network blocks it.'
                    Say '   - Cloudflare''s free quick tunnels are sometimes down for a while: www.cloudflarestatus.com'
                    Say '  Meanwhile you can still run the show from THIS PC without the tunnel: open the hub in a' 'Yellow'
                    Say '  browser here, then Setup > Connect to OBS > This computer (localhost, port 4455,' 'Yellow'
                    Say '  password from OBS > Tools > WebSocket Server Settings). This window keeps retrying.' 'Yellow'
                    Say ''
                }
                # 429 = Cloudflare is limiting quick tunnels from this network: wait longer before trying again.
                # Otherwise back off a little each time (10, 20, 30... up to 60 s) instead of hammering it.
                $wait = if ($script:tunnelError -match '429|Too Many') { 60 } else { [Math]::Min(60, 10 * $fails) }
                Say ("  Retrying in $wait seconds... (the hub shows this PC as offline meanwhile)") 'Yellow'
                Start-Sleep -Seconds $wait
                continue
            }
            $fails = 0
        }
        try {
            $r = Rpc 'obs_announce' @{ p_secret = $dev.secret; p_name = $dev.name; p_url = $tunnel.url; p_password = $obsPassword; p_code = $code }
            $approved = [bool]$r.approved
            $hubOk = $true
        } catch { $hubOk = $false }

        try { Clear-Host } catch {}
        Say ''
        Say '  LOS6 Connector' 'Yellow'
        Say ''
        Say ("  This PC     : " + $dev.name)
        if (PortOpen $port) { Say '  OBS         : running' 'Green' } else { Say '  OBS         : not running (start OBS)' 'Yellow' }
        Say ("  Tunnel      : " + $tunnel.url)
        if (-not $hubOk) { Say '  Hub         : can''t reach the hub right now, retrying...' 'Red' }
        elseif ($approved) { Say '  Status      : ONLINE. Admins can connect from the hub (Setup > Connect to OBS).' 'Green' }
        else {
            Say ''
            Say '  Not paired yet. In the hub, open Setup > Connect to OBS > "Pair an OBS PC"' 'Yellow'
            Say '  and enter this code:' 'Yellow'
            Say ''
            Say ("        " + $code.Substring(0, 3) + ' ' + $code.Substring(3)) 'White'
        }
        Say ''
        Say '  Keep this window open during the event. Close it to disconnect.' 'DarkGray'
        Start-Sleep -Seconds 15
    }
} finally {
    try { Rpc 'obs_offline' @{ p_secret = $dev.secret } | Out-Null } catch {}
    if ($tunnel) { try { $tunnel.proc.Kill() } catch {} }
    Remove-Item $pidFile -ErrorAction SilentlyContinue
}
