param([switch]$Initialize)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts\Common.ps1')
Require-Command 'node'; Require-Command 'npm.cmd'; Require-Environment
foreach ($Directory in @('.','backend','web','mobile')) { Invoke-ProjectNpm $Directory @('ci') }
Invoke-ProjectNpm 'backend' @('run','build')
if ($Initialize) { Invoke-ProjectNpm 'backend' @('run','setup') }
else { Invoke-ProjectNpm 'backend' @('run','migrate') }
Invoke-ProjectNpm 'web' @('run','build')
Invoke-ProjectNpm 'mobile' @('exec','tsc','--','--noEmit')
Write-Host 'Installed. Existing data and credentials were retained. Run START.ps1.'
