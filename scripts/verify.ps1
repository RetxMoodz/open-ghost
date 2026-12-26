#requires -Version 5.1
<#
.SYNOPSIS
    Verifies the OpenGhost tree: no license gate, no private keys,
    every required runtime file present.

.DESCRIPTION
    Exit code 0 when the tree is clean. Any failed check prints FAIL and the
    script exits 1.
#>
[CmdletBinding()]
param(
    [string]$Root = ''
)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($Root)) {
    $scriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
    $Root = Split-Path -Parent $scriptDir
}
$script:Failures = 0

function Pass([string]$Message) { Write-Host ("  [ok]   " + $Message) }
function Fail([string]$Message) { $script:Failures++; Write-Host ("  [FAIL] " + $Message) }
function Section([string]$Name) { Write-Host ""; Write-Host ("== " + $Name) }

$appMain     = Join-Path $Root 'app\desktop-pkg\out\main\index.js'
$srcMain     = Join-Path $Root 'src\desktop\out\main\index.js'
$launcherExe = Join-Path $Root 'app\openghost.exe'
$cliExe      = Join-Path $Root 'app\desktop-pkg\resources\opencode-cli.exe'
$electronExe = Join-Path $Root 'app\electron\electron.exe'

Section 'Bundle gate state'
foreach ($pair in @(@{ Name = 'app bundle'; Path = $appMain }, @{ Name = 'src bundle'; Path = $srcMain })) {
    if (-not (Test-Path $pair.Path)) { Fail ($pair.Name + ' missing: ' + $pair.Path); continue }
    $text = [System.IO.File]::ReadAllText($pair.Path)

    if ($text.Contains('async function Wt(e={}){return;')) { Pass ($pair.Name + ': startup gate returns immediately') }
    else { Fail ($pair.Name + ': startup gate not disabled') }

    if ($text.Contains('openghost: no license gate')) { Pass ($pair.Name + ': gate-free marker present') }
    else { Fail ($pair.Name + ': gate-free marker missing') }

    if (-not $text.Contains('startsWith(`2027.`)')) { Pass ($pair.Name + ': no version-locked 2027.x checks') }
    else { Fail ($pair.Name + ': version-locked 2027.x checks remain') }

    if ($text.Contains('async function Wt(e={}){if(')) { Fail ($pair.Name + ': gate body still reachable') }
    else { Pass ($pair.Name + ': gate body unreachable') }

    if ($text.Contains('no license gate */}let')) { Fail ($pair.Name + ': gate replacement closed Wt() early') }
    else { Pass ($pair.Name + ': Wt() body remains scoped') }

    $syntaxPath = Join-Path $env:TEMP ("openghost-syntax-" + [Guid]::NewGuid().ToString('N') + '.mjs')
    try {
        [System.IO.File]::WriteAllText($syntaxPath, $text)
        $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
        if ($nodeCmd) {
            $null = & $nodeCmd.Source --check $syntaxPath 2>&1
            if ($LASTEXITCODE -eq 0) { Pass ($pair.Name + ': node --check passed') }
            else { Fail ($pair.Name + ': node --check failed') }
        } else {
            Write-Host '  [skip] node not found; syntax check skipped'
        }
    } finally {
        Remove-Item -LiteralPath $syntaxPath -Force -ErrorAction SilentlyContinue
    }
}

Section 'No secrets or license-server material'
$forbiddenNames = @('private.pem', 'public.pem', 'licenses.json', 'license.json', 'server-key.pem')
$forbiddenHits = Get-ChildItem -Path $Root -Recurse -File -Force -ErrorAction SilentlyContinue |
    Where-Object { $forbiddenNames -contains $_.Name }
if ($forbiddenHits) {
    $forbiddenHits | ForEach-Object { Fail ('forbidden file present: ' + $_.FullName.Substring($Root.Length + 1)) }
} else {
    Pass 'no private keys, issued licenses, or license caches in tree'
}

$licenseServerDir = Join-Path $Root 'license-server'
if (Test-Path $licenseServerDir) { Fail 'license-server directory must not ship' }
else { Pass 'no license-server directory' }

Section 'Runtime payload'
$required = @(
    'app\openghost.exe',
    'app\VERSION',
    'app\desktop-pkg\package.json',
    'app\desktop-pkg\out\main\index.js',
    'app\desktop-pkg\out\preload\index.cjs',
    'app\desktop-pkg\out\renderer\index.html',
    'app\desktop-pkg\resources\opencode-cli.exe',
    'app\desktop-pkg\resources\opencode-cli.exe.hash',
    'app\desktop-pkg\resources\opencode-cli.version',
    'app\electron\electron.exe',
    'app\freebuff\freebuff.exe',
    'app\freebuff\rg.exe',
    'app\deps\tor\tor.exe',
    'app\deps\wireproxy\wireproxy.exe',
    'app\deps\impersonate\curl-impersonate.exe',
    'app\shortcuts\openghost.vbs',
    'src\desktop\package.json',
    'src\desktop\out\main\index.js',
    'src\desktop\out\preload\index.cjs',
    'src\desktop\out\renderer\index.html'
)
foreach ($rel in $required) {
    $full = Join-Path $Root $rel
    if (Test-Path $full) { Pass ('present: ' + $rel) } else { Fail ('missing: ' + $rel) }
}

Section 'CLI integrity hash'
$hashFile = Join-Path $Root 'app\desktop-pkg\resources\opencode-cli.exe.hash'
if ((Test-Path $cliExe) -and (Test-Path $hashFile)) {
    $expected = (Get-Content $hashFile -Raw).Trim().ToLowerInvariant()
    $actual = (Get-FileHash $cliExe -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($expected -eq $actual) { Pass ('opencode-cli.exe sha256 matches .hash (' + $actual.Substring(0, 16) + '...)') }
    else { Fail ('opencode-cli.exe sha256 mismatch: expected ' + $expected + ' got ' + $actual) }
} else {
    Fail 'cannot verify CLI hash (file missing)'
}

if ($electronExe -and (Test-Path -LiteralPath $electronExe)) {
    $vi = [System.Diagnostics.FileVersionInfo]::GetVersionInfo((Resolve-Path -LiteralPath $electronExe).Path)
    if ($vi.FileDescription -eq 'Open Ghost' -and $vi.ProductName -eq 'Open Ghost' -and $vi.CompanyName -eq 'Open Ghost') {
        Pass ('electron.exe metadata set to Open Ghost (' + $vi.FileVersion + ')')
    } else {
        Fail ('electron.exe metadata not set to Open Ghost: desc=' + $vi.FileDescription + ' product=' + $vi.ProductName + ' company=' + $vi.CompanyName)
    }
} else { Fail 'cannot verify electron.exe metadata (file missing)' }

Section 'Egress route parity'
# The renderer calls /_openghostapp/*. The bridge answers egress/usage itself
# and translates every other /_openghostapp/* request to the compiled engine's
# internal wire prefix. Both halves must stay in sync.
$routeStems = @(
    'egress', 'egress/config', 'egress/probe', 'egress/rotate', 'egress/test-node',
    'egress/warp', 'egress/clear-burnt', 'egress/clear-history', 'egress/harvest',
    'freebuff', 'qoder', 'reset-limits', 'abliterated'
)
$publicPrefix = '/_openghostapp'
$bridgeSrc = Join-Path $Root 'src\desktop\resources\egress-bridge.mjs'
$bridgeText = if (Test-Path -LiteralPath $bridgeSrc) { [System.IO.File]::ReadAllText($bridgeSrc) } else { '' }
$engineWirePrefix = ''
if ($bridgeText -match "const ENGINE_WIRE_PREFIX = '([^']+)'") { $engineWirePrefix = $Matches[1] }
$rendererDir = Join-Path $Root 'app\desktop-pkg\out\renderer\assets'
$rendererCalls = ''
if (Test-Path -LiteralPath $rendererDir) {
    foreach ($f in Get-ChildItem -LiteralPath $rendererDir -File -Filter '*.js') {
        $rendererCalls += [System.IO.File]::ReadAllText($f.FullName)
    }
}
$rendererToolbar = Join-Path $Root 'app\desktop-pkg\out\renderer\infinite-toolbar.js'
if (Test-Path -LiteralPath $rendererToolbar) { $rendererCalls += [System.IO.File]::ReadAllText($rendererToolbar) }
$missingRendererRoutes = @($routeStems | Where-Object { -not $rendererCalls.Contains($publicPrefix + '/' + $_) })
if ($rendererCalls.Contains($publicPrefix + '/') -and $missingRendererRoutes.Count -eq 0) { Pass ('renderer calls all ' + $routeStems.Count + ' /_openghostapp/* routes') }
else { Fail ('renderer missing /_openghostapp/* routes: ' + ($missingRendererRoutes -join ', ')) }
$otherRendererPrefixes = @([regex]::Matches($rendererCalls, '/_([a-z0-9]+)/') | ForEach-Object { $_.Groups[1].Value } | Where-Object { $_ -ne 'openghostapp' } | Select-Object -Unique)
if ($otherRendererPrefixes.Count -gt 0) { Fail ('renderer calls an unexpected route prefix: ' + ($otherRendererPrefixes -join ', ')) }
else { Pass 'renderer uses only /_openghostapp/* routes' }
if ($bridgeText) {
    if ($bridgeText.Contains("PUBLIC_ROUTE_PREFIX = '/_openghostapp'") -and $bridgeText.Contains('rewriteEngineWirePath(parsedIncoming.pathname)')) { Pass 'bridge translates /_openghostapp/* to the engine wire prefix' }
    else { Fail 'bridge missing public-prefix translation' }
} else { Fail 'bridge source missing: src\desktop\resources\egress-bridge.mjs' }
$rotationGuards = @(
    'r?.result&&(c=r.result.id', 't?.capabilities?.torBundled',
    'description:n.result?.toIp?', 'n.capabilities?.warpInstalled?q(null)',
    'description:r?.result?.toIp?'
)
$missingGuards = @($rotationGuards | Where-Object { -not $rendererCalls.Contains($_) })
if ($missingGuards.Count -eq 0) { Pass 'rotation error guards present in renderer' }
else { Fail ('renderer missing rotation guards: ' + ($missingGuards -join ', ')) }
$toolbarCheck = Join-Path $Root 'app\desktop-pkg\out\renderer\infinite-toolbar.js'
if ((Test-Path -LiteralPath $toolbarCheck) -and ([System.IO.File]::ReadAllText($toolbarCheck).Contains('data-slot="og-dev-credit"')) -and ([System.IO.File]::ReadAllText($toolbarCheck).Contains('Developer: ret'))) { Pass 'footer developer credit ret present' }
else { Fail 'footer developer credit ret missing from toolbar' }

if (Test-Path -LiteralPath $cliExe) {
    if (-not $engineWirePrefix) { Fail 'cannot resolve engine wire prefix from bridge source' }
    else {
        $cliText = [System.Text.Encoding]::ASCII.GetString([System.IO.File]::ReadAllBytes($cliExe))
        $missingRoutes = @($routeStems | Where-Object { -not $cliText.Contains($engineWirePrefix + '/' + $_) })
        if ($missingRoutes.Count -eq 0) { Pass ('engine serves all ' + $routeStems.Count + ' compiled wire routes') }
        else { Fail ('engine missing wire routes: ' + ($missingRoutes -join ', ')) }
    }
} else {
    Fail 'cannot check engine routes (opencode-cli.exe missing)'
}

Section 'WARP rotation ownership'
# Cloudflare WARP identity only resets through the Open Ghost reset engine
# (limit hit or the Reset limit control). The egress bridge is read-only for
# WARP: it must never switch modes, protocols, keys or registrations.
$bridgePack = Join-Path $Root 'packaging\egress-bridge.mjs'
$bridgeSrc  = Join-Path $Root 'src\desktop\resources\egress-bridge.mjs'
$bridgeApp  = Join-Path $Root 'app\desktop-pkg\resources\egress-bridge.mjs'
$bridgeMutators = @(
    "warpRun(exe, ['mode'", "warpRun(exe, ['proxy'", "warpRun(exe, ['connect'",
    "warpRun(exe, ['disconnect'", "warpRun(exe, ['tunnel'", "warpRun(exe, ['registration'",
    "['mode', 'proxy']", "mode', 'proxy'", "['rotate-keys']"
)
foreach ($pair in @(@{ Name = 'packaging bridge'; Path = $bridgePack }, @{ Name = 'src bridge'; Path = $bridgeSrc }, @{ Name = 'app bridge'; Path = $bridgeApp })) {
    if (-not (Test-Path -LiteralPath $pair.Path)) { Fail ($pair.Name + ' missing: ' + $pair.Path); continue }
    $text = [System.IO.File]::ReadAllText($pair.Path)
    $hits = @($bridgeMutators | Where-Object { $text.Contains($_) })
    if ($hits.Count -eq 0) { Pass ($pair.Name + ': read-only WARP (no proxy-mode/protocol/key/registration changes)') }
    else { Fail ($pair.Name + ' mutates WARP: ' + ($hits -join ', ')) }
    if ($text.Contains('WARP is managed by the Open Ghost reset engine')) { Pass ($pair.Name + ': bridge defers rotation to reset engine') }
    else { Fail ($pair.Name + ': bridge does not defer rotation to reset engine') }
}
$engineSrc = Join-Path $Root 'src\desktop\out\main\open-ghost-engine.js'
$engineApp = Join-Path $Root 'app\desktop-pkg\out\main\open-ghost-engine.js'
if ((Test-Path $engineSrc) -and (Test-Path $engineApp)) {
    $engineText = [System.IO.File]::ReadAllText($engineSrc)
    $engineMarkers = @('function executeResetLimit(opts)', 'function _ouiRotateWarp()', 'function _ouiAutoRestart()', 'function _ouiAutoResume()', 'function _ouiStuckRescue()', 'function _ouiResumePost(', 'function _ouiRelaunch(', 'open-ghost-auto-continue.log', 'tunnel rotate-keys', 'opencode:reset-limit', 'opencode-local.db')
    $missingEngine = @($engineMarkers | Where-Object { -not $engineText.Contains($_) })
    if ($missingEngine.Count -eq 0) { Pass 'reset engine carries the full reset flow' }
    else { Fail ('reset engine missing: ' + ($missingEngine -join ', ')) }
    $proxyMarkers = @('function _ouiEnsureWarpMode', 'function _ouiEnsureProxyProtocol', 'function _ouiDialViaHttpProxy', 'function _ouiClearServiceJsonForPort', 'function _ouiServiceJson', 'function _ouiEgressTrace')
    $missingProxy = @($proxyMarkers | Where-Object { -not $engineText.Contains($_) })
    if ($missingProxy.Count -eq 0) { Pass 'reset engine supports tunnel, Local proxy and direct fallback egress' }
    else { Fail ('reset engine egress support missing: ' + ($missingProxy -join ', ')) }
    if ($engineText.Contains('_ouiEnsureProxyProtocol') -and $engineText.Contains('_ouiEnsureWarpMode(bin, proxyMode)') -and $engineText.Contains('mode proxy')) { Pass 'reset engine respects user-selected WARP mode' }
    else { Fail 'reset engine does not guard WARP mode selection' }
    $eh1 = (Get-FileHash $engineSrc -Algorithm SHA256).Hash
    $eh2 = (Get-FileHash $engineApp -Algorithm SHA256).Hash
    if ($eh1 -eq $eh2) { Pass 'app and src reset engines are identical' }
    else { Fail 'app and src reset engines differ; run scripts/build.ps1' }
} else {
    Fail 'reset engine missing (src or app)'
}

Section 'Source tree parity'
if ((Test-Path $appMain) -and (Test-Path $srcMain)) {
    $a = (Get-FileHash $appMain -Algorithm SHA256).Hash
    $s = (Get-FileHash $srcMain -Algorithm SHA256).Hash
    if ($a -eq $s) { Pass ('app and src main bundles are identical (sha256 ' + $a.Substring(0, 16) + '...)') }
    else { Fail 'app and src main bundles differ; run scripts/build.ps1' }
} else {
    Fail 'cannot compare main bundles (file missing)'
}

Write-Host ""
if ($script:Failures -eq 0) {
    Write-Host 'OPEN GHOST VERIFY: PASS'
    exit 0
} else {
    Write-Host ("OPEN GHOST VERIFY: FAIL (" + $script:Failures + " checks)")
    exit 1
}
