<#
.SYNOPSIS
  Creates a small monthly cost budget with email alerts. Run this FIRST, before any other script.

.DESCRIPTION
  CREATES (one resource):
    - An AWS Budgets cost budget, MONTHLY, in USD, with a limit you choose (the plan is $1).
      Two email alerts to the address you pass:
        * 80 percent of the limit, on ACTUAL spend
        * 100 percent of the limit, on FORECASTED spend
  COSTS:
    A basic budget with email alerts and no budget actions. AWS documents a free allowance of budgets per
    account; check https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/ for the current terms.
  WHAT IT DOES NOT DO:
    A budget only alerts. It cannot stop spending by itself. The hard stops are the Amplify Basic plan's
    limits (see docs/backend.md); this budget is the early warning.

  DRY RUN is the default: without -Apply nothing is created. With -Apply you must still type YES.
  The first thing every run does is `aws sts get-caller-identity`, and it prints the account and region.

.PARAMETER Email     Where the alerts go. Required; never hardcoded.
.PARAMETER LimitUsd  Monthly limit in US dollars (1 to 1000). Required.
.PARAMETER Region    Region for the CLI call. Required. (AWS Budgets is a global service, served from us-east-1.)
.PARAMETER AwsProfile Optional AWS CLI profile.
.PARAMETER Apply     Really create it. Without this switch the script only prints the plan.

.EXAMPLE
  .\scripts\aws\budget.ps1 -Email you@example.com -LimitUsd 1 -Region us-east-1
  .\scripts\aws\budget.ps1 -Email you@example.com -LimitUsd 1 -Region us-east-1 -Apply
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidatePattern('^[^@\s]+@[^@\s]+\.[^@\s]+$')] [string]$Email,
    [Parameter(Mandatory)] [ValidateRange(1, 1000)] [int]$LimitUsd,
    [Parameter(Mandatory)] [string]$Region,
    [string]$AwsProfile,
    [switch]$Apply
)
. (Join-Path $PSScriptRoot '_common.ps1')

$account = Show-Identity -Region $Region -AwsProfile $AwsProfile
$app = Get-AppName
$budgetName = "$app-monthly-$LimitUsd-usd"

Write-Plan -Title "Budget for account $account" `
    -Creates @("Budget '$budgetName': MONTHLY cost budget, limit $LimitUsd USD",
               "Alert 1: ACTUAL spend over 80 percent -> $Email",
               "Alert 2: FORECASTED spend over 100 percent -> $Email") `
    -Costs @('A basic alert-only budget. See https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/',
             'It does not stop spending. It only emails you.')

if ($Apply) {
    if (-not (Confirm-Yes "Create budget '$budgetName' in account ${account}?")) { return }
} else {
    Write-Host 'Dry run: nothing will be created. Add -Apply to create it.' -ForegroundColor Yellow
}

$budget = @{
    BudgetName = $budgetName
    BudgetType = 'COST'
    TimeUnit   = 'MONTHLY'
    BudgetLimit = @{ Amount = "$LimitUsd"; Unit = 'USD' }
}
function New-Alert([string]$type, [int]$threshold) {
    return @{
        Notification = @{ NotificationType = $type; ComparisonOperator = 'GREATER_THAN'; Threshold = [double]$threshold; ThresholdType = 'PERCENTAGE' }
        Subscribers  = @(@{ SubscriptionType = 'EMAIL'; Address = $Email })
    }
}
$alerts = @((New-Alert 'ACTUAL' 80), (New-Alert 'FORECASTED' 100))

$budgetFile = New-JsonFile $budget
$alertFile = New-JsonFile $alerts
try {
    $cliArgs = @('budgets', 'create-budget', '--account-id', $account, '--budget', $budgetFile.Uri,
                 '--notifications-with-subscribers', $alertFile.Uri, '--region', 'us-east-1')
    if ($AwsProfile) { $cliArgs += @('--profile', $AwsProfile) }
    Invoke-Aws -Apply $Apply.IsPresent -CliArgs $cliArgs -Why 'Creates the budget and both email alerts in one call.'
} finally {
    Remove-Item $budgetFile.Path, $alertFile.Path -ErrorAction SilentlyContinue
}
if ($Apply) { Write-Host "Done. AWS may send a confirmation email to $Email." -ForegroundColor Green }
