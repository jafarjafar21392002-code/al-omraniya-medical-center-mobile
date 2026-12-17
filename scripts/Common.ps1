$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path $PSScriptRoot -Parent
function Require-Command([string]$Name) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) { throw "Required command not found: $Name" }
}
function Invoke-ProjectNpm([string]$Directory, [string[]]$NpmArguments) {
    Push-Location (Join-Path $ProjectRoot $Directory)
    try { & npm.cmd @NpmArguments; if ($LASTEXITCODE -ne 0) { throw "npm failed in $Directory (exit $LASTEXITCODE)" } }
    finally { Pop-Location }
}
function Require-Environment {
    if (-not (Test-Path (Join-Path $ProjectRoot 'backend\.env'))) { throw 'Copy your existing backend .env first. For a fresh install use backend/.env.example. Never overwrite an existing .env.' }
}
