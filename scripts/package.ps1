param([string]$Destination = (Join-Path (Split-Path $PSScriptRoot -Parent) '..\BlockVote-Teslim.zip'))
$ErrorActionPreference='Stop'
$project=Split-Path $PSScriptRoot -Parent
$items=@('Baslat.ps1','config.example.ps1','README.md','package.json','package-lock.json','.gitignore','contracts','docs','measurements','scripts','src','tests','vendor','web')
$sourcePaths=$items | ForEach-Object { Join-Path $project $_ }
Compress-Archive -LiteralPath $sourcePaths -DestinationPath $Destination -Force
Get-Item -LiteralPath $Destination | Select-Object FullName,Length

