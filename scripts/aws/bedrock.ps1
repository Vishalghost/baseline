<#
.SYNOPSIS
  Lists Bedrock system-defined inference profiles, and pins ONE of them to the app as the `bedrock` integration.

.DESCRIPTION
  Two modes:
    -ListOnly   Read-only. Prints the system-defined inference profiles in your Region so you can choose one.
                It changes nothing, so it asks for no YES; it still prints the account and region first.
    -ProfileArn Pins that profile: connects a `bedrock` integration limited to that single model/profile.

  CREATES (with -ProfileArn and -Apply):
    - One Amplify `bedrock` integration (named `bedrock` by default) connected to the environment you choose,
      allowing the app's role to invoke ONLY the pinned profile. The app receives BEDROCK_REGION and
      BEDROCK_MODEL_ID. Nothing is billed for the integration itself.
    - Optionally (-EnableTriage) sets the plain variable TRIAGE_MODE=bedrock for that environment. Without it
      the server stays in free `rules` mode, which is the default, and never calls Bedrock.
  COSTS:
    Bedrock bills per input and output token, for the model you pin: https://aws.amazon.com/bedrock/pricing/
    The server limits spend itself: BEDROCK_DAILY_CAP calls per user per day (default 20), 500 output tokens
    per call, and the model never sets a price (see docs/backend.md). The $1 budget from budget.ps1 is the
    backstop. Bedrock is outside the Amplify Basic plan's hard stops, so it is the one thing that can cost money.

  FIRST CALL: Bedrock turns most models on the first time they are called, but a model sold through AWS
    Marketplace (Anthropic models, for example) can need a one-time step the app cannot do for itself. Call
    the model once yourself, in the Bedrock console playground, before turning TRIAGE_MODE on:
    https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html

  DRY RUN is the default: without -Apply nothing is changed. With -Apply you must type YES.
  `production` needs a second YES. Every run starts with `aws sts get-caller-identity`.

.PARAMETER Region           Region whose profiles to list and pin. Required.
.PARAMETER ListOnly         Only list profiles.
.PARAMETER ProfileArn       ARN of the inference profile to pin (from -ListOnly). Required unless -ListOnly.
.PARAMETER Environment      preview (default) or production.
.PARAMETER IntegrationName  Name of the integration (default: bedrock).
.PARAMETER EnableTriage     Also set TRIAGE_MODE=bedrock for the environment.
.PARAMETER AwsProfile       Optional AWS CLI profile.
.PARAMETER Apply            Really change things.

.EXAMPLE
  .\scripts\aws\bedrock.ps1 -Region us-east-1 -ListOnly
  .\scripts\aws\bedrock.ps1 -Region us-east-1 -ProfileArn <arn from the list>
  (add -Apply to run it for real)
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$Region,
    [switch]$ListOnly,
    [ValidatePattern('^arn:aws[a-z-]*:bedrock:[a-z0-9-]+:\d{12}:inference-profile/.+$|^arn:aws[a-z-]*:bedrock:[a-z0-9-]*::foundation-model/.+$')]
    [string]$ProfileArn,
    [ValidateSet('preview', 'production')] [string]$Environment = 'preview',
    [string]$IntegrationName = 'bedrock',
    [switch]$EnableTriage,
    [string]$AwsProfile,
    [switch]$Apply
)
. (Join-Path $PSScriptRoot '_common.ps1')

if (-not $ListOnly -and -not $ProfileArn) { throw 'Pass -ProfileArn <arn> (get one with -ListOnly), or -ListOnly.' }

$account = Show-Identity -Region $Region -AwsProfile $AwsProfile
$profileArgs = @(); if ($AwsProfile) { $profileArgs = @('--profile', $AwsProfile) }

if ($ListOnly) {
    Write-Host 'Read-only: listing system-defined inference profiles (nothing is created).' -ForegroundColor Cyan
    & aws bedrock list-inference-profiles --type-equals SYSTEM_DEFINED --region $Region @profileArgs `
        --query 'inferenceProfileSummaries[].{id:inferenceProfileId,name:inferenceProfileName,arn:inferenceProfileArn}' --output table
    if ($LASTEXITCODE -ne 0) { throw 'Listing failed.' }
    Write-Host 'Pick one, then re-run with -ProfileArn <arn>. Prices differ a lot between models: https://aws.amazon.com/bedrock/pricing/'
    return
}

Write-Plan -Title "Bedrock integration in account $account ($Region), connected to '$Environment'" `
    -Creates @("Amplify bedrock integration '$IntegrationName' pinned to $ProfileArn",
               "Connected to '$Environment' (adds BEDROCK_REGION and BEDROCK_MODEL_ID on the next deploy)",
               $(if ($EnableTriage) { "Variable TRIAGE_MODE=bedrock on '$Environment' (turns AI triage ON)" } else { 'TRIAGE_MODE stays at its default, rules (AI triage stays OFF)' })) `
    -Costs @('Bedrock per-token pricing for the pinned model: https://aws.amazon.com/bedrock/pricing/',
             'Capped by the server: BEDROCK_DAILY_CAP calls per user per day, 500 output tokens per call',
             'No charge for the integration itself')

if ($Apply) {
    if (-not (Confirm-Yes "Pin $ProfileArn to '$Environment' in account ${account}?")) { return }
    if ($Environment -eq 'production' -and -not (Confirm-Yes 'This is PRODUCTION. Are you sure?')) { return }
} else {
    Write-Host 'Dry run: nothing will be changed. Add -Apply to run it.' -ForegroundColor Yellow
}

function Step([string[]]$a, [string]$why) { Invoke-Aws -Apply $Apply.IsPresent -CliArgs ($a + @('--region', $Region) + $profileArgs) -Why $why }

Step @('amplifygen3', 'integration', 'connect', 'bedrock', '--name', $IntegrationName, '--arn', $ProfileArn, '--env', $Environment) `
     'Allows the app to invoke only this profile. Takes effect on the next deploy.'
if ($EnableTriage) {
    Step @('amplifygen3', 'var', 'set', 'TRIAGE_MODE', 'bedrock', '--env', $Environment) 'Turns on AI triage. Rules remain the fallback.'
}

if ($Apply) {
    Write-Host 'Done. Before turning TRIAGE_MODE on: call the model once in the Bedrock console playground (model access),' -ForegroundColor Green
    Write-Host 'then deploy again so the app receives BEDROCK_REGION and BEDROCK_MODEL_ID.' -ForegroundColor Green
}
