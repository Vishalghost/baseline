<#
.SYNOPSIS
  Creates the eight demo users on the LOCAL Amplify Gen 3 stack and runs seed.sql.

.DESCRIPTION
  LOCAL ONLY. Talks to the Docker stack started by `aws amplifygen3 local run`; creates nothing in AWS and
  costs nothing. Run it from the folder that holds amplify.local.json (the repo root once `local run` has
  been started there), or pass -StackDir.

  The password is never stored in the repo: pass it in the DEMO_PASSWORD environment variable, or leave it
  unset and a random one is generated and printed once (it only works on your own machine's local stack).
  Re-running is safe: users that exist are kept, and seed.sql inserts nothing twice.

.PARAMETER StackDir
  Folder holding amplify.local.json. Defaults to the repo root. seed.sql is always read from the repo root.
#>
param(
  [string]$StackDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
)
$seedFile = (Resolve-Path (Join-Path $PSScriptRoot '..\..\seed.sql')).Path
$ErrorActionPreference = 'Stop'
Set-Location $StackDir
if (-not (Test-Path 'amplify.local.json')) { throw "No amplify.local.json in $StackDir. Run 'aws amplifygen3 local run' there first." }

$password = $env:DEMO_PASSWORD
if (-not $password) {
  $bytes = New-Object byte[] 18
  [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
  $password = [Convert]::ToBase64String($bytes)
  Write-Host "No DEMO_PASSWORD set. Generated one for the demo users (local stack only): $password"
}

$users = @(
  @{ Email = 'ananya@demo.baseline.example'; Name = 'Ananya Rao' },
  @{ Email = 'vikram@demo.baseline.example'; Name = 'Vikram Menon' },
  @{ Email = 'rohan@demo.baseline.example';  Name = 'Rohan Mehta' },
  @{ Email = 'priya@demo.baseline.example';  Name = 'Priya Raman' },
  @{ Email = 'kavya@demo.baseline.example';  Name = 'Kavya Iyer' },
  @{ Email = 'imran@demo.baseline.example';  Name = 'Imran Sheikh' },
  @{ Email = 'maria@demo.baseline.example';  Name = 'Maria Alvarez' },
  @{ Email = 'jordan@demo.baseline.example'; Name = 'Jordan Lee' }
)
foreach ($u in $users) {
  $password | aws amplifygen3 local backend user create --email $u.Email --name $u.Name --email-verified 2>&1 |
    ForEach-Object { Write-Host "  $($u.Email): $_" }
}
aws amplifygen3 local backend seed --file $seedFile
