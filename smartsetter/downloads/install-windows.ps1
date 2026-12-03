# SmartSetter Chat installer for Windows (PowerShell).
#   irm https://chat.smartsetter.io/downloads/install-windows.ps1 | iex
# Downloads the current installer (version from latest.json) to %TEMP% and runs it silently
# for the current user. Files downloaded this way carry no "downloaded from the internet" mark,
# so SmartScreen doesn't stop the unsigned installer.
# Options (env): SSCHAT_DOWNLOADS=<base url>, SSCHAT_NO_OPEN=1 (install only).
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $base = if ($env:SSCHAT_DOWNLOADS) { $env:SSCHAT_DOWNLOADS } else { 'https://chat.smartsetter.io/downloads' }
    $appName = 'SmartSetter Chat'
    function Say($msg) { Write-Host "==> $msg" -ForegroundColor Magenta }

    Say 'Checking the latest SmartSetter Chat version'
    $latest = Invoke-RestMethod -Uri "$base/latest.json" -UseBasicParsing
    if (-not $latest.windows) { throw 'latest.json has no Windows download' }
    Say "Version $($latest.version): $($latest.windows)"

    $installer = Join-Path $env:TEMP $latest.windows
    Say 'Downloading'
    Invoke-WebRequest -Uri "$base/$($latest.windows)" -OutFile $installer -UseBasicParsing
    if ($latest.windows_sha256) {
        $got = (Get-FileHash -Path $installer -Algorithm SHA256).Hash.ToLower()
        if ($got -ne $latest.windows_sha256) { throw "Checksum mismatch (expected $($latest.windows_sha256), got $got)" }
        Say 'Checksum OK'
    }
    # Just in case the file picked up a zone mark, drop it.
    Unblock-File -Path $installer -ErrorAction SilentlyContinue

    $running = Get-Process -Name $appName -ErrorAction SilentlyContinue
    if ($running) {
        Say 'Closing the running SmartSetter Chat'
        $running | Stop-Process -Force
        Start-Sleep -Seconds 2
    }

    Say 'Installing (for this Windows user, no admin needed)'
    $p = Start-Process -FilePath $installer -ArgumentList '/S', '/currentuser' -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw "Installer exited with code $($p.ExitCode)" }
    Remove-Item -Path $installer -Force -ErrorAction SilentlyContinue

    $exe = Join-Path $env:LOCALAPPDATA "Programs\$appName\$appName.exe"
    if (-not (Test-Path $exe)) { throw "Install finished but $exe was not found" }
    Say "Installed SmartSetter Chat $($latest.version) in $(Split-Path $exe)"

    if ($env:SSCHAT_NO_OPEN -ne '1') {
        Say 'Opening SmartSetter Chat'
        Start-Process -FilePath $exe
    }
}
