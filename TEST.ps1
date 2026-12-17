param([Parameter(Mandatory=$true)][string]$TestDatabase, [switch]$Browser)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts\Common.ps1')
Require-Command 'npm.cmd'; Require-Environment
if ($TestDatabase -notmatch '^[A-Za-z_][A-Za-z0-9_]*test[A-Za-z0-9_]*$') { throw 'Use an existing disposable database containing test in its name.' }
$PreviousDatabase = $env:DB_NAME
try {
    $env:DB_NAME = $TestDatabase
    Invoke-ProjectNpm 'backend' @('test')
    Invoke-ProjectNpm 'web' @('run','build')
    Invoke-ProjectNpm 'mobile' @('exec','tsc','--','--noEmit')
    Invoke-ProjectNpm 'mobile' @('run','lint')
    if ($Browser) { Invoke-ProjectNpm '.' @('run','test:web') }
} finally { $env:DB_NAME = $PreviousDatabase }
