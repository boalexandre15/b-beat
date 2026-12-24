# b.beat client for Windows 10, 11 and Server. Sends a signal to your Worker every 5 minutes.
#
#   powershell -ExecutionPolicy Bypass -File b-beat.ps1 install      ask for the address and token, test and schedule
#   powershell -ExecutionPolicy Bypass -File b-beat.ps1 send         send one signal now
#   powershell -ExecutionPolicy Bypass -File b-beat.ps1 status       show what is installed and test it
#   powershell -ExecutionPolicy Bypass -File b-beat.ps1 uninstall    remove the task and the saved token
#
# Run it from an administrator PowerShell. The task runs as SYSTEM, so it works before anyone logs in.
#Requires -Version 5.1
param([Parameter(Mandatory)][ValidateSet('install', 'send', 'status', 'uninstall')][string]$Command)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$TaskName = 'b-beat'
# Program Files, not ProgramData: only administrators can write there, and SYSTEM runs this script.
# ProgramW6432 is the same folder when this runs in a 32-bit PowerShell.
$Dir = "$(if ($env:ProgramW6432) { $env:ProgramW6432 } else { $env:ProgramFiles })\b-beat"

function Assert-Admin {
    $me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
    if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'Open PowerShell as administrator and run this again.'
    }
}

function Get-Saved([string]$Name) {
    if (Test-Path "$Dir\$Name") { (Get-Content "$Dir\$Name" -Raw).Trim() }
}

function Send-Signal([string]$Url, [string]$Token) {
    if ($Url -notmatch '^(https://|http://(localhost|127\.0\.0\.1):)') { throw 'The address must start with https://' }
    if ($Token -notmatch '^[A-Za-z0-9._~+/=-]+$') { throw 'The token is empty or has invalid characters.' }
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    # A redirect, such as one to a login page, would answer 200 without the Worker ever seeing the signal.
    $answer = Invoke-WebRequest -Uri "$Url/ping" -Method Post -Headers @{ Authorization = "Bearer $Token" } -TimeoutSec 20 -MaximumRedirection 0 -UseBasicParsing
    if ($answer.StatusCode -ne 200) { throw "The signal was not accepted: HTTP $($answer.StatusCode)" }
}

function Install-Client {
    Assert-Admin
    $url = $env:B_BEAT_URL
    if (-not $url) { $url = Read-Host 'Worker address (https://...)' }
    $url = $url.Trim().TrimEnd('/')
    $token = $env:B_BEAT_TOKEN
    if (-not $token) {
        $secure = Read-Host 'Token' -AsSecureString
        $token = (New-Object Net.NetworkCredential('', $secure)).Password
    }
    Send-Signal $url $token

    $null = New-Item -ItemType Directory -Path $Dir -Force
    # Only SYSTEM (S-1-5-18) and administrators (S-1-5-32-544) can read the token.
    $null = icacls $Dir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'
    if ($LASTEXITCODE -ne 0) { throw 'Could not restrict access to the b.beat folder.' }
    if ($PSCommandPath -ne "$Dir\b-beat.ps1") { Copy-Item $PSCommandPath "$Dir\b-beat.ps1" -Force }
    Set-Content "$Dir\url" $url -Encoding Ascii
    Set-Content "$Dir\token" $token -Encoding Ascii

    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$Dir\b-beat.ps1`" send"
    $repeat = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
    $boot = New-ScheduledTaskTrigger -AtStartup
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
    $principal = New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -LogonType ServiceAccount
    $null = Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $repeat, $boot -Settings $settings -Principal $principal -Force
    Start-ScheduledTask -TaskName $TaskName
    Write-Output "b.beat installed. The signal goes to $url every 5 minutes."
}

function Send-Saved {
    $url = $env:B_BEAT_URL
    if (-not $url) { $url = Get-Saved 'url' }
    $token = $env:B_BEAT_TOKEN
    if (-not $token) { $token = Get-Saved 'token' }
    if (-not $url) { throw 'b.beat is not installed. Run it again with: install' }
    Send-Signal $url.TrimEnd('/') $token
}

switch ($Command) {
    'install' { Install-Client }
    'send' { Send-Saved }
    'status' {
        Assert-Admin
        Write-Output "address: $(Get-Saved 'url')"
        $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        Write-Output "schedule: $(if ($task) { $task.State } else { 'missing' })"
        Send-Saved
        Write-Output 'signal: accepted'
    }
    'uninstall' {
        Assert-Admin
        if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
        if (Test-Path $Dir) { Remove-Item $Dir -Recurse -Force }
        Write-Output 'b.beat removed. The Worker will report this machine as silent once; delete the Worker if you no longer need it.'
    }
}
