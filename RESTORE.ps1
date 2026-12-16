param([Parameter(Mandatory=$true)][string]$Path, [Parameter(Mandatory=$true)][string]$TargetDatabase)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts\Common.ps1')
Require-Command 'npm.cmd'; Require-Environment
$Path = (Resolve-Path -LiteralPath $Path).Path
if ($TargetDatabase -notmatch '^[A-Za-z_][A-Za-z0-9_]{0,62}$') { throw 'Invalid database name.' }
Write-Host "Restore target: $TargetDatabase. It must be an empty PostgreSQL database."
$Answer = Read-Host "Type the target database name to confirm"
if ($Answer -cne $TargetDatabase) { throw 'Restore cancelled; no data was changed.' }
$PreviousDatabase = $env:DB_NAME
try {
    $env:DB_NAME = $TargetDatabase
    Invoke-ProjectNpm 'backend' @('run','restore','--',$Path,("--confirm=" + $TargetDatabase))
} finally { $env:DB_NAME = $PreviousDatabase }
Write-Host 'Restore verified by the server transaction. Original database was not changed. Update your local .env only after reviewing the restored database.'
