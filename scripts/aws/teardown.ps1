<#
.SYNOPSIS
  Removes what s3-bucket.ps1 and bedrock.ps1 set up: lists first, then disconnects and deletes the
  integrations, and optionally empties and deletes the photo bucket.

.DESCRIPTION
  STEP 1, always, read-only: prints the account and region, then lists your Amplify integrations.
  STEP 2, only with -Apply and a typed YES, in this order:
    a. disconnects each named integration from the chosen environment
    b. deletes each integration (skipped with a warning if it is still connected to another environment)
    c. only if you pass -BucketName: DELETES THE BUCKET AND EVERY OBJECT IN IT. This cannot be undone, so
       it needs a further confirmation: you must type the bucket name.
  PRODUCTION: -Environment production needs a second YES on top of the first. So does a -BucketName that is
    also connected to production, even when you tear down preview.
  BUCKET TIE: -BucketName is deleted only if it is the bucket of one of the named integrations AND that
    integration is connected to -Environment (checked read-only with `integration get` before anything changes).
  NOT TOUCHED: the Amplify app, its backend database, its sign-in users, the budget. Those are removed on
    purpose by hand (the commands are printed at the end), because they hold user data.
  COSTS:
    Nothing to create. Deleting the integrations and the bucket stops their charges. See
    https://aws.amazon.com/s3/pricing/ for what a bucket costs while it exists.

  DRY RUN is the default: without -Apply it lists and prints the plan, and changes nothing.

.PARAMETER Region            Region of the app and bucket. Required.
.PARAMETER Environment       preview (default) or production.
.PARAMETER IntegrationNames  Integrations to remove (default: storage, bedrock).
.PARAMETER BucketName        If given, also empty and delete this bucket.
.PARAMETER AwsProfile        Optional AWS CLI profile.
.PARAMETER Apply             Really remove things.

.EXAMPLE
  .\scripts\aws\teardown.ps1 -Region us-east-1
  .\scripts\aws\teardown.ps1 -Region us-east-1 -BucketName my-unique-baseline-photos -Apply
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$Region,
    [ValidateSet('preview', 'production')] [string]$Environment = 'preview',
    [string[]]$IntegrationNames = @('storage', 'bedrock'),
    [string]$BucketName,
    [string]$AwsProfile,
    [switch]$Apply
)
. (Join-Path $PSScriptRoot '_common.ps1')

# Reads the text `aws amplifygen3 integration get` prints:
#   Bucket:     arn:aws:s3:::<name>
#   Referenced by:
#     <app>            (one indent)
#       <environment>  (deeper)
# and returns the bucket NAME and, per app, the exact environment names.
function ConvertFrom-IntegrationText([string]$text) {
    $bucket = $null
    $envs = @{}
    $inRefs = $false
    $app = $null
    $appIndent = -1
    foreach ($line in ($text -split "`r?`n")) {
        if ($line -match '^\s*Bucket:\s+arn:aws[a-z-]*:s3:::(\S+)\s*$') { $bucket = $Matches[1]; continue }
        if ($line -match '^\s*Referenced by:\s*$') { $inRefs = $true; continue }
        if (-not $inRefs -or $line.Trim() -eq '') { continue }
        $indent = $line.Length - $line.TrimStart().Length
        if ($appIndent -lt 0 -or $indent -le $appIndent) { $appIndent = $indent; $app = $line.Trim(); if (-not $envs.ContainsKey($app)) { $envs[$app] = @() } }
        else { $envs[$app] += $line.Trim() }
    }
    return @{ Bucket = $bucket; Environments = $envs }
}

$account = Show-Identity -Region $Region -AwsProfile $AwsProfile
$app = Get-AppName
$profileArgs = @(); if ($AwsProfile) { $profileArgs = @('--profile', $AwsProfile) }

Write-Host ''
Write-Host 'Read-only: your Amplify integrations right now' -ForegroundColor Cyan
& aws amplifygen3 integration list --region $Region @profileArgs
if ($LASTEXITCODE -ne 0) { throw 'Listing integrations failed.' }

# Tie the bucket to an environment BEFORE anything is removed (read-only). A bucket may only be deleted when one of
# the integrations named here is connected to -Environment AND points at this bucket. If that same bucket is also
# connected to production, the production YES is required even for a preview teardown, because deleting it would
# take production's photos with it.
$bucketIsProduction = $false
if ($BucketName) {
    $tied = @()
    foreach ($n in $IntegrationNames) {
        $ErrorActionPreference = 'Continue'
        $info = (& aws amplifygen3 integration get --name $n --region $Region @profileArgs 2>&1 | Out-String)
        $getExit = $LASTEXITCODE
        $ErrorActionPreference = 'Stop'
        if ($getExit -ne 0) { continue }
        $parsed = ConvertFrom-IntegrationText $info
        # Exact comparison of the parsed bucket name: a longer or shorter name that merely contains it does not match.
        if ($parsed.Bucket -ceq $BucketName) { $tied += $parsed }
    }
    if ($tied.Count -eq 0) {
        throw "Bucket '$BucketName' is not the bucket of any of the integrations ($($IntegrationNames -join ', ')), so it cannot be tied to an environment. Refusing to delete it."
    }
    # Environments are compared exactly, and only for this app: 'preview-2' is not 'preview'.
    $envs = @($tied | ForEach-Object { $_.Environments[$app] } | Where-Object { $_ })
    if (-not ($envs | Where-Object { $_ -ceq $Environment })) {
        throw "Bucket '$BucketName' is not connected to the '$Environment' environment of '$app'. Refusing to delete it."
    }
    $bucketIsProduction = [bool]($envs | Where-Object { $_ -ceq 'production' })
    if ($bucketIsProduction -and $Environment -ne 'production') {
        Write-Warning "Bucket '$BucketName' is ALSO connected to production. Deleting it would remove production's photos."
    }
}

$creates = @()
foreach ($n in $IntegrationNames) { $creates += "Disconnect '$n' from '$Environment', then delete the integration '$n'" }
if ($BucketName) { $creates += "EMPTY AND DELETE bucket '$BucketName' (every photo in it is lost)" }
Write-Plan -Title "Teardown for '$app' in account $account ($Region), environment '$Environment'" `
    -Creates $creates -Costs @('Nothing is created. Removing these stops their charges.')

if ($Apply) {
    if (-not (Confirm-Yes "Remove the items above from account $account ('$Environment')?")) { return }
    if (($Environment -eq 'production' -or $bucketIsProduction) -and -not (Confirm-Yes 'This touches PRODUCTION (the environment, or a bucket production uses). A second YES is required.')) { return }
    if ($BucketName) {
        $typed = Read-Host "Deleting bucket '$BucketName' destroys every object in it. Type the bucket name to confirm"
        if ($typed -cne $BucketName) { Write-Host 'Bucket name did not match. Cancelled. Nothing was changed.'; return }
    }
} else {
    Write-Host 'Dry run: nothing will be removed. Add -Apply to run it.' -ForegroundColor Yellow
}

function Step([string[]]$a, [string]$why) { Invoke-Aws -Apply $Apply.IsPresent -CliArgs ($a + @('--region', $Region) + $profileArgs) -Why $why }

foreach ($n in $IntegrationNames) {
    Step @('amplifygen3', 'integration', 'disconnect', '--name', $n, '--env', $Environment) 'Does nothing if it is not connected.'
    try {
        Step @('amplifygen3', 'integration', 'delete', '--name', $n, '--yes') 'Fails if the integration is still connected to another environment.'
    } catch {
        Write-Warning "Could not delete integration '$n' (still connected elsewhere?): $($_.Exception.Message)"
    }
}
if ($BucketName) {
    Step @('s3', 'rb', "s3://$BucketName", '--force') 'Deletes every object, then the bucket.'
}

Write-Host ''
Write-Host 'Left in place on purpose (they hold user data). Remove them by hand if you really want to:' -ForegroundColor Cyan
Write-Host "  aws amplifygen3 env help    # delete the '$Environment' environment of '$app' and its database"
Write-Host "  aws amplifygen3 app help    # delete the app '$app'"
Write-Host "  aws budgets delete-budget --account-id <id> --budget-name <name>   # the budget from budget.ps1"
if ($Apply) { Write-Host 'Done.' -ForegroundColor Green }
