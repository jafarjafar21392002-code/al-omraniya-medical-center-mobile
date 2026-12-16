param([string]$Path)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts\Common.ps1')
Require-Command 'npm.cmd'; Require-Environment
if (-not $Path) {
    $BackupDir = Join-Path $PSScriptRoot 'backups'
    if (-not (Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir | Out-Null }
    $Path = Join-Path $BackupDir ((Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.amr')
}
$Path = [IO.Path]::GetFullPath($Path)
if (Test-Path -LiteralPath $Path) { throw 'Backup already exists. Choose a new path; no file was overwritten.' }
Invoke-ProjectNpm 'backend' @('run','backup','--',$Path)
Write-Host "Encrypted backup saved: $Path. Keep BACKUP_KEY separately."
