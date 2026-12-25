#requires -Version 5.1
<#
.SYNOPSIS
    Stages src/desktop into app/desktop-pkg, applies the Open Ghost patch,
    refreshes the launcher and default app, verifies the tree, builds the
    installer and packages the portable archive.

.DESCRIPTION
    Order of operations:
      1. robocopy src\desktop -> app\desktop-pkg (keeps node_modules and opencode-cli.exe)
      2. scripts\set-electron-icon.ps1 + set-electron-metadata.ps1
      3. node scripts\apply-openghost-patch.mjs app    (idempotent)
      4. node scripts\make-default-app.mjs --tree app  (OpenGhost default app, early app-path support)
      5. scripts\build-launcher.ps1                    (native app\openghost.exe)
      6. scripts\verify.ps1
      7. ISCC installer\openghost.iss                  (unless -SkipInstaller)
      8. scripts\package-release.ps1                   (unless -SkipArchive)
#>
[CmdletBinding()]
param(
    [switch]$SkipInstaller,
    [switch]$SkipArchive,
    [string]$Root = ''
)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($Root)) {
    $scriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
    $Root = Split-Path -Parent $scriptDir
} else {
    $scriptDir = $PSScriptRoot
    if ([string]::IsNullOrWhiteSpace($scriptDir)) { $scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path }
}

$src    = Join-Path $Root 'src\desktop'
$appPkg = Join-Path $Root 'app\desktop-pkg'
$node   = (Get-Command node -ErrorAction Stop).Source

if (-not (Test-Path $src))  { throw "source tree missing: $src" }
if (-not (Test-Path $appPkg)) { throw "runtime app tree missing: $appPkg" }

Write-Host '[1/8] Staging src/desktop -> app/desktop-pkg'
& robocopy $src $appPkg /E /PURGE /XD node_modules /XF opencode-cli.exe /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit code $LASTEXITCODE" }

Write-Host '[2/8] Setting Electron application icon and metadata'
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $scriptDir 'set-electron-icon.ps1') -Root $Root
if ($LASTEXITCODE -ne 0) { throw 'Electron icon update failed' }
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $scriptDir 'set-electron-metadata.ps1') -Root $Root
if ($LASTEXITCODE -ne 0) { throw 'Electron metadata update failed' }

Write-Host '[3/8] Applying Open Ghost patch'
& $node (Join-Path $scriptDir 'apply-openghost-patch.mjs') (Join-Path $Root 'app')
if ($LASTEXITCODE -ne 0) { throw 'Open Ghost patch failed' }

Write-Host '[4/8] Installing OpenGhost default app'
& $node (Join-Path $scriptDir 'make-default-app.mjs') --tree (Join-Path $Root 'app')
if ($LASTEXITCODE -ne 0) { throw 'default app build failed' }

Write-Host '[5/8] Building launcher'
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $scriptDir 'build-launcher.ps1') -Root $Root
if ($LASTEXITCODE -ne 0) { throw 'launcher build failed' }

Write-Host '[6/8] Verifying tree'
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $scriptDir 'verify.ps1') -Root $Root
if ($LASTEXITCODE -ne 0) { throw 'verification failed' }

if (-not $SkipInstaller) {
    $debugLog = Join-Path $Root 'app\electron\debug.log'
    if (Test-Path -LiteralPath $debugLog) { Remove-Item -LiteralPath $debugLog -Force -ErrorAction SilentlyContinue }
    Write-Host '[7/8] Building installer'
    $iscc = $null
    $cmd = Get-Command ISCC.exe -ErrorAction SilentlyContinue
    if ($cmd) { $iscc = $cmd.Source }
    if (-not $iscc) {
        $candidate = Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'
        if (Test-Path $candidate) { $iscc = $candidate }
    }
    if (-not $iscc) { throw 'ISCC.exe (Inno Setup 6) not found. Install Inno Setup or pass -SkipInstaller.' }
    & $iscc (Join-Path $Root 'installer\openghost.iss')
    if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }
} else {
    Write-Host '[7/8] Skipping installer'
}

if (-not $SkipArchive) {
    Write-Host '[8/8] Packaging portable archive'
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $scriptDir 'package-release.ps1') -Root $Root
    if ($LASTEXITCODE -ne 0) { throw 'archive failed' }
} else {
    Write-Host '[8/8] Skipping archive'
}

Write-Host 'BUILD: DONE'
