param([switch]$NoMobile)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts\Common.ps1')
Require-Command 'npm.cmd'; Require-Environment
if (-not (Test-Path (Join-Path $PSScriptRoot 'backend\dist\server.js'))) { throw 'Run INSTALL.ps1 first.' }
$RuntimeDir = Join-Path $PSScriptRoot '.runtime'
if (-not (Test-Path $RuntimeDir)) { New-Item -ItemType Directory -Path $RuntimeDir | Out-Null }
$StateFile = Join-Path $RuntimeDir 'processes.json'
if (Test-Path $StateFile) { throw 'A previous project process file exists. Run STOP.ps1 first.' }
$Services = @('backend','web')
if (-not $NoMobile) { $Services += 'mobile' }
$Processes = @()
foreach ($Service in $Services) {
    $Runner = Join-Path $PSScriptRoot 'scripts\RUN-SERVICE.ps1'
    $Arguments = '-NoExit -File "' + $Runner + '" -Service ' + $Service
    $Child = Start-Process -FilePath 'powershell.exe' -WorkingDirectory $PSScriptRoot -ArgumentList $Arguments -PassThru
    $Processes += [pscustomobject]@{ ProcessId=$Child.Id; Service=$Service }
    ConvertTo-Json -InputObject $Processes | Set-Content -LiteralPath $StateFile -Encoding UTF8
}
Write-Host 'Web: http://localhost:3000 | API: http://localhost:4000/api/v1/health'
