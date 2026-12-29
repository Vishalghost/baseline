# Shared helpers for the scripts in scripts/aws. Dot-sourced by each script; not run on its own.
#
# Every script follows the same contract:
#   1. DRY RUN is the default. Without -Apply a script only prints what it WOULD create and what that costs.
#   2. It always runs `aws sts get-caller-identity` first and prints the account and region, so you see
#      which account you are about to change before anything happens.
#   3. With -Apply it still stops and waits for you to type YES (exactly, capitals). There is no flag to skip it.
#   4. Nothing is hardcoded: account ids, emails, bucket names, ARNs and regions are parameters.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-RepoRoot {
    return (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
}

# The app name comes from amplify.jsonc, so a rename in one place is enough.
function Get-AppName {
    $cfg = Join-Path (Get-RepoRoot) 'amplify.jsonc'
    if (-not (Test-Path $cfg)) { throw "amplify.jsonc not found at $cfg" }
    $m = [regex]::Match((Get-Content $cfg -Raw), '"name"\s*:\s*"([^"]+)"')
    if (-not $m.Success) { throw 'Could not read "name" from amplify.jsonc.' }
    return $m.Groups[1].Value
}

function Write-Plan {
    param([string]$Title, [string[]]$Creates, [string[]]$Costs)
    Write-Host ''
    Write-Host "== $Title ==" -ForegroundColor Cyan
    Write-Host 'Would create or change:'
    foreach ($c in $Creates) { Write-Host "  - $c" }
    Write-Host 'Cost:'
    foreach ($c in $Costs) { Write-Host "  - $c" }
    Write-Host ''
}

# Step 1 of every script. Prints who and where, and returns the account id.
function Show-Identity {
    param([string]$Region, [string]$AwsProfile)
    $awsArgs = @('sts', 'get-caller-identity', '--output', 'json', '--region', $Region)
    if ($AwsProfile) { $awsArgs += @('--profile', $AwsProfile) }
    $raw = & aws @awsArgs
    if ($LASTEXITCODE -ne 0) { throw 'aws sts get-caller-identity failed. Sign in to the AWS CLI first (aws configure sso, or set credentials).' }
    $id = $raw | ConvertFrom-Json
    Write-Host ''
    Write-Host "AWS account : $($id.Account)" -ForegroundColor Yellow
    Write-Host "Caller      : $($id.Arn)"
    Write-Host "Region      : $Region" -ForegroundColor Yellow
    if ($AwsProfile) { Write-Host "Profile     : $AwsProfile" }
    return $id.Account
}

function Confirm-Yes {
    param([string]$Question)
    $answer = Read-Host "$Question  Type YES to continue (anything else cancels)"
    if ($answer -cne 'YES') { Write-Host 'Cancelled. Nothing was changed.'; return $false }
    return $true
}

# Runs one aws / aws amplifygen3 command, or only prints it in a dry run.
function Invoke-Aws {
    param([bool]$Apply, [string[]]$CliArgs, [string]$Why)
    $shown = 'aws ' + ($CliArgs -join ' ')
    if (-not $Apply) {
        Write-Host "[dry run] $shown" -ForegroundColor DarkGray
        if ($Why) { Write-Host "          $Why" -ForegroundColor DarkGray }
        return
    }
    Write-Host "> $shown" -ForegroundColor Green
    & aws @CliArgs
    if ($LASTEXITCODE -ne 0) { throw "Command failed (exit $LASTEXITCODE): $shown" }
}

# Writes a JSON document to a temp file and returns a file:// URI the AWS CLI can read.
function New-JsonFile {
    param($Object)
    $path = [System.IO.Path]::GetTempFileName()
    $json = ConvertTo-Json -InputObject $Object -Depth 20
    [System.IO.File]::WriteAllText($path, $json, (New-Object System.Text.UTF8Encoding($false)))
    return @{ Path = $path; Uri = 'file://' + ($path -replace '\\', '/') }
}
