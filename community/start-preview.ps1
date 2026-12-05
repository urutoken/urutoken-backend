param([switch]$CheckOnly,[switch]$NoBrowser,[switch]$FullWebsiteTest,[switch]$LiveReadOnly)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$container = $null
$process = $null
$work = $null
try {
  if ($PSVersionTable.PSVersion.Major -lt 5) { throw 'PowerShell 5.1 or later required.' }
  $node = (Get-Command node.exe -ErrorAction Stop).Source
  $npm = (Get-Command npm.cmd -ErrorAction Stop).Source
  $major = & $node -p "process.versions.node.split('.')[0]"
  if ($LASTEXITCODE -ne 0 -or $major -notin @('22','24')) { throw 'Install Node.js 22 or 24 LTS first.' }
  $docker = (Get-Command docker.exe -ErrorAction Stop).Source
  if ($CheckOnly) { Write-Host 'Windows dependency commands available. Docker engine not tested.'; exit 0 }
  # Pin the local Windows Docker named pipe; never use a remote Docker context.
  $dockerHost = 'npipe:////./pipe/docker_engine'
  $engine = & $docker --host $dockerHost info --format '{{.OSType}}'
  if ($LASTEXITCODE -ne 0 -or $engine -ne 'linux') { throw 'Start your local Linux-container Docker engine first.' }
  foreach ($port in @(55439,8765)) {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,$port)
    try { $listener.Start() } finally { $listener.Stop() }
  }
  if (!(Test-Path 'node_modules/express/package.json') -or !(Test-Path 'node_modules/pg/package.json')) {
    & $npm install --ignore-scripts --no-audit --no-fund --package-lock=false
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
  }
  $name = 'uru-preview-' + [Guid]::NewGuid().ToString('N')
  $id = & $docker --host $dockerHost run --rm -d --name $name --label uru.local.preview=true -p 127.0.0.1:55439:5432 -e POSTGRES_USER=uru_preview -e POSTGRES_PASSWORD=uru_local_preview_only -e POSTGRES_DB=uru_preview postgres:16
  if ($LASTEXITCODE -ne 0 -or $id -notmatch '^[a-f0-9]{64}$') { throw 'Disposable database startup failed.' }
  $container = $id
  $ready = $false
  for ($i=0; $i -lt 60; $i++) {
    & $docker --host $dockerHost exec $container pg_isready -U uru_preview -d uru_preview 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $ready=$true; break }
    Start-Sleep -Seconds 1
  }
  if (!$ready) { throw 'Database readiness timed out.' }
  $work = Join-Path ([IO.Path]::GetTempPath()) ('uru-preview-'+[Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $work | Out-Null
  $out = Join-Path $work 'stdout.txt'
  $err = Join-Path $work 'stderr.txt'
  # Only the local preview entrypoint is started. Do not load .env.
  $previewArgs = @('community/local-preview.js')
  if ($LiveReadOnly) { $previewArgs += '--live-read-only' }
  $process = Start-Process -FilePath $node -ArgumentList $previewArgs -WorkingDirectory (Get-Location).Path -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -NoNewWindow
  $ready=$false
  for ($i=0; $i -lt 60; $i++) {
    if ($process.HasExited) { throw ('Preview exited: '+(Get-Content $err -Raw)) }
    if ((Test-Path $out) -and ((Get-Content $out -Raw) -match 'admin login:')) {
      try {
        $r=Invoke-WebRequest -Uri 'http://127.0.0.1:8765/api/community/preview-health' -UseBasicParsing -TimeoutSec 2
        if (($r.Content | ConvertFrom-Json).local -eq $true) {$ready=$true;break}
      } catch {}
    }
    Start-Sleep -Seconds 1
  }
  if (!$ready) { throw 'Local preview readiness timed out.' }
  Get-Content $out
  Write-Host 'LOCAL DEMO ONLY. No production or live payments. Keep this window open.'
  if ($FullWebsiteTest) {
    if (!(Test-Path 'website-preview/URU_PREVIEW_ONLY.txt') -or !(Test-Path 'website-preview/index.html')) { throw 'Extract the sanitized website ZIP into the backend root first.' }
    if (!(Test-Path 'node_modules/playwright/package.json')) {
      & $npm install --ignore-scripts --no-audit --no-fund --package-lock=false --no-save playwright@1.51.1
      if ($LASTEXITCODE -ne 0) { throw 'Playwright installation failed.' }
    }
    & $node 'node_modules/playwright/cli.js' install chromium
    if ($LASTEXITCODE -ne 0) { throw 'Chromium installation failed.' }
    & $node --test 'community/public-preview.browser.test.js'
    if ($LASTEXITCODE -ne 0) { throw 'Public website audit failed; inspect the test output and public-preview-screenshots.' }
    Write-Host 'Public website audit passed. See public-preview-screenshots.'
  }
  if (!$NoBrowser) {
    if ((Test-Path 'website-preview/URU_PREVIEW_ONLY.txt') -and (Test-Path 'website-preview/index.html')) { Start-Process 'http://127.0.0.1:8765/' }
    else { Start-Process 'http://127.0.0.1:8765/community/' }
  }
  Read-Host 'Press Enter to stop the preview and delete its test database' | Out-Null
} finally {
  if ($process -and !$process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue; $process.WaitForExit(5000) | Out-Null }
  if ($container) { & $docker --host $dockerHost stop $container | Out-Null }
  if ($work -and (Test-Path $work)) { Remove-Item -LiteralPath $work -Recurse -Force }
}
