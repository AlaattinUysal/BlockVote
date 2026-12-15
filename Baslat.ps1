param([switch]$Temiz)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 24 LTS kurulmalı.' }
if (-not (Test-Path -LiteralPath 'node_modules/.package-lock.json')) {
    npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
if ($Temiz) { node scripts/start.mjs --clean } else { node scripts/start.mjs }
exit $LASTEXITCODE

