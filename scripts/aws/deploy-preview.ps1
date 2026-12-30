<#
.SYNOPSIS
  Builds the app and deploys it to the PREVIEW environment of Amplify Gen 3. Preview only, never production.

.DESCRIPTION
  RUNS:
    1. `npm run build` here first (typecheck, SPA build, server bundle). A broken build stops the script
       before anything is uploaded.
    2. `aws amplifygen3 deploy --env preview`. Amplify uploads the source and builds it in the cloud with the
       build command in amplify.jsonc (the Node adapter: static files plus the Hono server on /api).
  CREATES (the first time only, if the app does not exist yet):
    - the Amplify app named in amplify.jsonc and its IAM roles
    - the backend for the preview environment: a managed Postgres database (all the migrations in
      /migrations are applied), the sign-in service, and a publishable key
    - the hosted site and the /api server
    Later runs update those; they create nothing new except the new deployment and any new migrations.
  COSTS:
    Amplify Basic plan: $0 with hard stops, per docs/backend.md. Check the current terms at
    https://aws.amazon.com/amplify/pricing/ . Basic pauses idle backends after about 7 days; the 6-hourly
    smoke test is the keep-alive. S3 and Bedrock, if connected, are billed separately (see their scripts).
  NOTE:
    Run budget.ps1 first. Production is deliberately not possible from this script.

  DRY RUN is the default: without -Apply nothing is built or deployed. With -Apply you must type YES.
  Every run starts with `aws sts get-caller-identity` and prints the account and region.

.PARAMETER Region      Region of the app. Required.
.PARAMETER AwsProfile  Optional AWS CLI profile.
.PARAMETER Apply       Really build and deploy.

.EXAMPLE
  .\scripts\aws\deploy-preview.ps1 -Region us-east-1
  .\scripts\aws\deploy-preview.ps1 -Region us-east-1 -Apply
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$Region,
    [string]$AwsProfile,
    [switch]$Apply
)
. (Join-Path $PSScriptRoot '_common.ps1')

$account = Show-Identity -Region $Region -AwsProfile $AwsProfile
$app = Get-AppName
$profileArgs = @(); if ($AwsProfile) { $profileArgs = @('--profile', $AwsProfile) }

Write-Plan -Title "Deploy '$app' to PREVIEW in account $account ($Region)" `
    -Creates @("Local check: npm run build",
               "Amplify app '$app' and its IAM roles (first deploy only)",
               'Preview backend: Postgres database + every migration in /migrations, sign-in service, publishable key',
               'Hosted site and the /api server (Node adapter)') `
    -Costs @('Amplify Basic plan: $0 with hard stops (docs/backend.md). Terms: https://aws.amazon.com/amplify/pricing/',
             'S3 and Bedrock are billed separately when connected')

if ($Apply) {
    if (-not (Confirm-Yes "Build and deploy '$app' to PREVIEW in account ${account}?")) { return }
    Push-Location (Get-RepoRoot)
    try {
        Write-Host '> npm run build' -ForegroundColor Green
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw 'npm run build failed. Nothing was deployed.' }
    } finally { Pop-Location }
} else {
    Write-Host 'Dry run: nothing will be built or deployed. Add -Apply to run it.' -ForegroundColor Yellow
    Write-Host '[dry run] npm run build' -ForegroundColor DarkGray
}

Push-Location (Get-RepoRoot)
try {
    Invoke-Aws -Apply $Apply.IsPresent -CliArgs (@('amplifygen3', 'deploy', '--env', 'preview', '--region', $Region) + $profileArgs) `
        -Why 'Uploads the source, builds it in Amplify, applies new migrations, and prints the preview URL.'
} finally { Pop-Location }

if ($Apply) {
    Write-Host 'Done. Next: put the printed URL in the S3 CORS origins if you have not (s3-bucket.ps1), and run the smoke test.' -ForegroundColor Green
}
