<#
.SYNOPSIS
  Creates the private photo bucket and connects it to the app as the `s3` integration.

.DESCRIPTION
  CREATES:
    - One S3 bucket (name you choose) with
        * Block Public Access ON for all four settings
        * Object Ownership = BucketOwnerEnforced (ACLs disabled)
        * default encryption SSE-S3 (AES256) with bucket keys
        * a bucket policy that DENIES every request not made over TLS (aws:SecureTransport = false)
        * CORS that allows PUT (and the preflight) only from the origins you list; never "*". The allowed request
          headers include If-None-Match, because the server signs it (write-once uploads)
        * a lifecycle rule that deletes objects after N days (default 60) and cleans up abandoned
          multipart uploads after 1 day
    - One Amplify `s3` integration (named `storage` by default) connected to the environment you choose.
      The app then receives BUCKET_NAME and BUCKET_REGION, and its role may read, write, delete and list
      objects in this one bucket.
  COSTS:
    S3 is billed by storage, requests and data transfer: https://aws.amazon.com/s3/pricing/
    (the AWS Free Tier covers a small amount for new accounts: https://aws.amazon.com/free/).
    The 60-day lifecycle rule keeps storage from growing without limit. Photos are evidence for deposit
    disputes, so check that 60 days is long enough before applying (open decision in docs/backend.md).
    The Amplify integration itself has no separate charge.

  DRY RUN is the default: without -Apply nothing is created. With -Apply you must still type YES.
  `production` needs a second YES. Every run starts with `aws sts get-caller-identity` and prints the
  account and region.

.PARAMETER BucketName       Globally unique bucket name. Required.
.PARAMETER Region           Region for the bucket. Required.
.PARAMETER AppOrigins       Origins allowed to PUT photos, e.g. the deployed site and http://localhost:5173. Required.
.PARAMETER Environment       Amplify environment to connect: preview (default) or production.
.PARAMETER IntegrationName  Name of the Amplify integration (default: storage). Keep it: the server reads BUCKET_NAME
                            and BUCKET_REGION, which exist only for an integration with no prefix.
.PARAMETER UseExistingBucket  The bucket already exists and you own it: configure it instead of creating it. Without this
                            switch the script REFUSES when the bucket exists. Even with it, an existing bucket policy,
                            CORS or lifecycle is never replaced until the current one has been printed and you have typed
                            the bucket name to confirm, one setting at a time.
.PARAMETER ExpireDays       Lifecycle expiry in days (default 60).
.PARAMETER AwsProfile       Optional AWS CLI profile.
.PARAMETER Apply            Really create things. Without this switch the script only prints the plan.

.EXAMPLE
  .\scripts\aws\s3-bucket.ps1 -BucketName my-unique-baseline-photos -Region us-east-1 -AppOrigins https://example.com,http://localhost:5173
  (add -Apply to run it for real)
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidatePattern('^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$')] [string]$BucketName,
    [Parameter(Mandatory)] [string]$Region,
    [Parameter(Mandatory)] [string[]]$AppOrigins,
    [ValidateSet('preview', 'production')] [string]$Environment = 'preview',
    [string]$IntegrationName = 'storage',
    [switch]$UseExistingBucket,
    [ValidateRange(1, 3650)] [int]$ExpireDays = 60,
    [string]$AwsProfile,
    [switch]$Apply
)
. (Join-Path $PSScriptRoot '_common.ps1')

foreach ($o in $AppOrigins) {
    if ($o -eq '*' -or $o -notmatch '^https?://[^\s*/]+(:\d+)?$') {
        throw "Bad origin '$o'. Use full origins such as https://example.com (no path, no wildcard)."
    }
}

$account = Show-Identity -Region $Region -AwsProfile $AwsProfile
$bucketArn = "arn:aws:s3:::$BucketName"
$profileArgs = @(); if ($AwsProfile) { $profileArgs = @('--profile', $AwsProfile) }

# Read-only check, run in a dry run too: does this bucket name already exist?
#   exit 0      -> it exists and you can reach it
#   404/NotFound -> free, safe to create
#   403/Forbidden -> it exists but belongs to someone else: always refuse
$ErrorActionPreference = 'Continue'   # a native command's stderr must not throw here; the exit code is checked
$headOut = & aws s3api head-bucket --bucket $BucketName --region $Region @profileArgs 2>&1
$headExit = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
$bucketExists = $false
if ($headExit -eq 0) {
    $bucketExists = $true
} elseif (($headOut | Out-String) -match '403|Forbidden') {
    throw "Bucket '$BucketName' exists but is not accessible to this account (S3 bucket names are global). Choose another name."
} elseif (($headOut | Out-String) -notmatch '404|Not Found|NoSuchBucket') {
    throw "Could not check whether bucket '$BucketName' exists: $($headOut | Out-String)"
}
if ($bucketExists -and -not $UseExistingBucket) {
    throw "Bucket '$BucketName' already exists in this account. Refusing to touch it. If you really want to configure the existing bucket, re-run with -UseExistingBucket (existing policy, CORS and lifecycle are still never replaced without a second confirmation)."
}

Write-Plan -Title "Photo bucket in account $account ($Region), connected to '$Environment'" `
    -Creates @("S3 bucket '$BucketName' in $Region",
               'Block Public Access: all four settings ON; ACLs disabled (BucketOwnerEnforced)',
               'Default encryption SSE-S3 (AES256)',
               'Bucket policy: deny any request that is not over TLS',
               "CORS: PUT from $($AppOrigins -join ', ') only",
               "Lifecycle: delete objects after $ExpireDays days; abort incomplete multipart uploads after 1 day",
               $(if ($UseExistingBucket) { 'EXISTING bucket: configured, never re-created; existing public-access-block, ownership, encryption, policy, CORS and lifecycle settings are replaced only after you type the bucket name' } else { 'The bucket must NOT exist yet (checked with head-bucket; the script refuses otherwise)' }),
               "Amplify s3 integration '$IntegrationName' connected to '$Environment' (adds BUCKET_NAME and BUCKET_REGION)") `
    -Costs @('S3 storage, requests and transfer: https://aws.amazon.com/s3/pricing/',
             'Free Tier for new accounts: https://aws.amazon.com/free/',
             'No separate charge for the Amplify integration')

if ($Apply) {
    if (-not (Confirm-Yes "Create bucket '$BucketName' in account $account and connect it to '$Environment'?")) { return }
    if ($Environment -eq 'production' -and -not (Confirm-Yes 'This is PRODUCTION. Are you sure?')) { return }
} else {
    Write-Host 'Dry run: nothing will be created. Add -Apply to create it.' -ForegroundColor Yellow
}

$files = New-Object System.Collections.Generic.List[string]
function Add-Json($obj) { $f = New-JsonFile $obj; $files.Add($f.Path); return $f.Uri }
# For an existing bucket: print what is there now and, with -Apply, ask for the bucket name before replacing it.
# Returns $true when it is fine to write the new setting.
# FAILS CLOSED: only the one named "this setting does not exist" error counts as absent. Any other failure
# (access denied, throttling, a network error) aborts the script instead of being treated as "nothing there".
function Confirm-Replace([string]$what, [string[]]$getArgs, [string]$absentCode) {
    if (-not $bucketExists) { return $true }
    $ErrorActionPreference = 'Continue'
    $current = & aws @getArgs --region $Region @profileArgs 2>&1
    $getExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($getExit -ne 0) {
        if (($current | Out-String) -match [regex]::Escape($absentCode)) { return $true }   # nothing there yet
        throw "Could not read the existing $what on '$BucketName' (expected either the setting or '$absentCode'), so nothing was changed: $($current | Out-String)"
    }
    Write-Host "Existing $what on '$BucketName' (this would be REPLACED):" -ForegroundColor Yellow
    Write-Host ($current | Out-String)
    if (-not $Apply) { Write-Host "[dry run] with -Apply you would be asked to type the bucket name to replace it." -ForegroundColor DarkGray; return $true }
    $typed = Read-Host "Type the bucket name '$BucketName' to replace the existing $what (anything else skips it)"
    if ($typed -cne $BucketName) { Write-Warning "Skipped: the existing $what was left as it is."; return $false }
    return $true
}

function Step([string[]]$a, [string]$why) { Invoke-Aws -Apply $Apply.IsPresent -CliArgs ($a + @('--region', $Region) + $profileArgs) -Why $why }

try {
    if ($bucketExists) {
        Write-Host "Bucket '$BucketName' exists: it will be configured, not created." -ForegroundColor Yellow
    } else {
        $create = @('s3api', 'create-bucket', '--bucket', $BucketName)
        if ($Region -ne 'us-east-1') { $create += @('--create-bucket-configuration', "LocationConstraint=$Region") }
        Step $create 'The bucket. Names are global, so this fails if someone else owns the name.'
    }

    if (Confirm-Replace 'public access block' @('s3api', 'get-public-access-block', '--bucket', $BucketName) 'NoSuchPublicAccessBlockConfiguration') {
        Step @('s3api', 'put-public-access-block', '--bucket', $BucketName, '--public-access-block-configuration',
               'BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true') 'No public access, ever.'
    }

    $own = Add-Json @{ Rules = @(@{ ObjectOwnership = 'BucketOwnerEnforced' }) }
    if (Confirm-Replace 'object ownership setting' @('s3api', 'get-bucket-ownership-controls', '--bucket', $BucketName) 'OwnershipControlsNotFoundError') {
        Step @('s3api', 'put-bucket-ownership-controls', '--bucket', $BucketName, '--ownership-controls', $own) 'Turns ACLs off; the bucket owner owns every object.'
    }

    $enc = Add-Json @{ Rules = @(@{ ApplyServerSideEncryptionByDefault = @{ SSEAlgorithm = 'AES256' }; BucketKeyEnabled = $true }) }
    if (Confirm-Replace 'default encryption' @('s3api', 'get-bucket-encryption', '--bucket', $BucketName) 'ServerSideEncryptionConfigurationNotFoundError') {
        Step @('s3api', 'put-bucket-encryption', '--bucket', $BucketName, '--server-side-encryption-configuration', $enc) 'Encrypt at rest.'
    }

    $policy = Add-Json @{
        Version   = '2012-10-17'
        Statement = @(@{
            Sid       = 'DenyInsecureTransport'
            Effect    = 'Deny'
            Principal = '*'
            Action    = 's3:*'
            Resource  = @($bucketArn, "$bucketArn/*")
            Condition = @{ Bool = @{ 'aws:SecureTransport' = 'false' } }
        })
    }
    if (Confirm-Replace 'bucket policy' @('s3api', 'get-bucket-policy', '--bucket', $BucketName) 'NoSuchBucketPolicy') {
        Step @('s3api', 'put-bucket-policy', '--bucket', $BucketName, '--policy', $policy) 'Refuse plain-HTTP requests.'
    }

    $cors = Add-Json @{ CORSRules = @(@{
        AllowedOrigins = @($AppOrigins)
        AllowedMethods = @('PUT')
        AllowedHeaders = @('Content-Type', 'Content-Length', 'If-None-Match')
        ExposeHeaders  = @('ETag')
        MaxAgeSeconds  = 3000
    }) }
    if (Confirm-Replace 'CORS configuration' @('s3api', 'get-bucket-cors', '--bucket', $BucketName) 'NoSuchCORSConfiguration') {
        Step @('s3api', 'put-bucket-cors', '--bucket', $BucketName, '--cors-configuration', $cors) 'Lets the browser PUT to a presigned URL. The Amplify integration sets no CORS of its own.'
    }

    $life = Add-Json @{ Rules = @(@{
        ID = "expire-after-$ExpireDays-days"
        Status = 'Enabled'
        Filter = @{ Prefix = '' }
        Expiration = @{ Days = $ExpireDays }
        AbortIncompleteMultipartUpload = @{ DaysAfterInitiation = 1 }
    }) }
    if (Confirm-Replace 'lifecycle configuration' @('s3api', 'get-bucket-lifecycle-configuration', '--bucket', $BucketName) 'NoSuchLifecycleConfiguration') {
        Step @('s3api', 'put-bucket-lifecycle-configuration', '--bucket', $BucketName, '--lifecycle-configuration', $life) "Photos older than $ExpireDays days are deleted."
    }

    Step @('amplifygen3', 'integration', 'connect', 's3', '--name', $IntegrationName, '--id', $BucketName, '--env', $Environment) `
         'Registers the bucket and gives the app BUCKET_NAME and BUCKET_REGION. Takes effect on the next deploy.'
} finally {
    foreach ($f in $files) { Remove-Item $f -ErrorAction SilentlyContinue }
}
if ($Apply) { Write-Host "Done. Deploy again so '$Environment' picks up BUCKET_NAME and BUCKET_REGION." -ForegroundColor Green }
