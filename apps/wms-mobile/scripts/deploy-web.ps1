[CmdletBinding()]
param(
  # The VPS IP is dynamic: follow the domain; identity stays pinned by host key.
  [string]$HostName = 'appqr.lptech.info.vn',
  [string]$RemoteUser = 'wmsdeploy',
  [string]$KeyPath = ''
)

$ErrorActionPreference = 'Stop'

$appRoot = Split-Path -Parent $PSScriptRoot
$credentialDir = Join-Path $appRoot '.deploy'
if (-not $KeyPath) { $KeyPath = Join-Path $credentialDir 'appqr-web-deploy-runtime' }
$knownHostsPath = Join-Path $credentialDir 'preview-14.246.0.210-known_hosts'
$logDir = Join-Path $appRoot '.tmp'
$logPath = Join-Path $logDir 'web-auto-deploy.log'
$uploadDir = '/home/wmsdeploy/upload'
$releaseId = '{0}-{1}' -f [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ'), ([guid]::NewGuid().ToString('N').Substring(0, 8))
$archiveName = "wms-web-$releaseId.tar.gz"
$archivePath = Join-Path $logDir $archiveName

function Write-DeployLog([string]$message) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $message
  $line | Tee-Object -FilePath $logPath -Append
}

function Get-SourceTreeHash {
  $root = (Resolve-Path -LiteralPath $appRoot).Path
  $paths = @(Get-ChildItem -LiteralPath (Join-Path $root 'src') -Recurse -File)
  foreach ($name in @('package.json','package-lock.json','vite.config.mjs','index.html')) {
    $paths += Get-Item -LiteralPath (Join-Path $root $name)
  }
  $lines = @($paths | Sort-Object FullName | ForEach-Object {
    $relative = $_.FullName.Substring($root.Length + 1).Replace('\','/')
    $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    "$relative=$hash"
  })
  $sha = [Security.Cryptography.SHA256]::Create()
  try {
    return [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(($lines -join "`n")))).Replace('-','').ToLowerInvariant()
  } finally { $sha.Dispose() }
}

New-Item -ItemType Directory -Path $logDir -Force | Out-Null

$mutex = New-Object System.Threading.Mutex($false, 'WmsMobileWebDeploy')
if (-not $mutex.WaitOne(0)) {
  Write-DeployLog 'Skipped: another deployment is already running.'
  exit 0
}

try {
  foreach ($requiredPath in @($keyPath, $knownHostsPath)) {
    if (-not (Test-Path -LiteralPath $requiredPath)) {
      throw "Missing local deployment configuration: $requiredPath"
    }
  }

  $npm = (Get-Command npm.cmd -ErrorAction Stop).Source
  $tar = (Get-Command tar.exe -ErrorAction Stop).Source
  $ssh = (Get-Command ssh.exe -ErrorAction Stop).Source
  $scp = (Get-Command scp.exe -ErrorAction Stop).Source

  Write-DeployLog "Starting validation and build for release $releaseId."
  Push-Location $appRoot
  try {
    $sourceBefore = Get-SourceTreeHash
    & $npm run typecheck
    if ($LASTEXITCODE -ne 0) { throw "Typecheck failed (exit $LASTEXITCODE)." }

    & $npm run build:web
    if ($LASTEXITCODE -ne 0) { throw "Web build failed (exit $LASTEXITCODE)." }

    if (-not (Test-Path -LiteralPath (Join-Path $appRoot 'web-dist\index.html'))) {
      throw 'Build did not create web-dist\\index.html.'
    }
    $sourceAfter = Get-SourceTreeHash
    if ($sourceBefore -ne $sourceAfter) { throw 'Source changed during build; refusing to publish a mismatched artifact.' }
    $assets = @(Get-ChildItem -LiteralPath (Join-Path $appRoot 'web-dist\assets') -File -Filter '*.js' | Sort-Object Name | ForEach-Object {
      @{ path = '/assets/' + $_.Name; sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
    })
    $marker = @{ contract = 'app-preview-release-v1'; release_id = $releaseId; profile = 'dev-test';
      logical_backend = 'https://khohoanamdev.lptech.info.vn'; source_kind = 'WORKING_TREE_SNAPSHOT';
      source_tree_sha256 = $sourceAfter; built_at_utc = [DateTime]::UtcNow.ToString('o');
      production_activation = $false; assets = $assets }
    $json = $marker | ConvertTo-Json -Depth 8
    [IO.File]::WriteAllText((Join-Path $appRoot 'web-dist\release-uat.json'), $json, [Text.UTF8Encoding]::new($false))

    if (Test-Path -LiteralPath $archivePath) { Remove-Item -LiteralPath $archivePath -Force }
    & $tar -czf $archivePath -C $appRoot web-dist
    if ($LASTEXITCODE -ne 0) { throw "Release archive failed (exit $LASTEXITCODE)." }
  }
  finally {
    Pop-Location
  }

  $sshOptions = @(
    '-i', $keyPath,
    '-o', 'BatchMode=yes',
    '-o', 'IdentitiesOnly=yes',
    '-o', 'StrictHostKeyChecking=yes',
    '-o', 'HostKeyAlias=14.246.0.210',
    '-o', 'KexAlgorithms=curve25519-sha256',
    # OpenSSH for Windows parses spaces inside -o values poorly. The working
    # directory is pinned below, so use the equivalent relative safe path.
    '-o', 'UserKnownHostsFile=./.deploy/preview-14.246.0.210-known_hosts'
  )
  $remoteTarget = "$remoteUser@$hostName"

  Push-Location $appRoot
  try {
    Write-DeployLog 'Uploading release to VPS.'
    & $scp @sshOptions $archivePath "${remoteTarget}:$uploadDir/$archiveName"
    if ($LASTEXITCODE -ne 0) { throw "VPS upload failed (exit $LASTEXITCODE)." }

    $remoteCommand = "sudo /usr/local/sbin/deploy-wms-web $releaseId"

    Write-DeployLog 'Activating release on VPS.'
    & $ssh @sshOptions $remoteTarget $remoteCommand
    if ($LASTEXITCODE -ne 0) { throw "VPS activation failed (exit $LASTEXITCODE)." }
  }
  finally {
    Pop-Location
  }

  Remove-Item -LiteralPath $archivePath -Force
  Write-DeployLog "Release $releaseId deployed successfully."
}
catch {
  Write-DeployLog "DEPLOYMENT FAILED: $($_.Exception.Message)"
  exit 1
}
finally {
  if ($mutex) {
    $mutex.ReleaseMutex()
    $mutex.Dispose()
  }
}
