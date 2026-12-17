param([ValidateSet('backend','web','mobile')][string]$Service)
. (Join-Path $PSScriptRoot 'Common.ps1')
Require-Command 'npm.cmd'
if ($Service -eq 'backend') { Invoke-ProjectNpm 'backend' @('run','start') }
elseif ($Service -eq 'web') { Invoke-ProjectNpm 'web' @('run','dev') }
else { Invoke-ProjectNpm 'mobile' @('run','start') }
