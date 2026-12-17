$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts\Common.ps1')
$StateFile = Join-Path $PSScriptRoot '.runtime\processes.json'
if (-not (Test-Path $StateFile)) { Write-Host 'No project process file found.'; exit 0 }
$Processes = @(Get-Content -Raw $StateFile | ConvertFrom-Json)
foreach ($Entry in $Processes) {
    $Owned = Get-CimInstance Win32_Process -Filter ("ProcessId=" + [int]$Entry.ProcessId) -ErrorAction SilentlyContinue
    if ($Owned -and $Owned.CommandLine -and $Owned.CommandLine.Contains($PSScriptRoot) -and $Owned.CommandLine.Contains('RUN-SERVICE.ps1')) {
        & taskkill.exe /PID ([string]$Entry.ProcessId) /T
        if ($LASTEXITCODE -ne 0) { throw "Could not stop project process $($Entry.ProcessId). State file retained." }
    }
}
Remove-Item -LiteralPath $StateFile
Write-Host 'Project processes stopped. PostgreSQL and other applications were not stopped.'
