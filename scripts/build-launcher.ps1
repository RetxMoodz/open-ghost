#requires -Version 5.1
<#
.SYNOPSIS
    Builds launcher/windows/openghost.c into app/openghost.exe (or -Out).

.DESCRIPTION
    Uses the LLVM-MinGW clang/gcc toolchain on this machine. The resource
    compile is optional: when windres is available the launcher gets the
    OpenGhost icon and version block, otherwise a bare native exe is built.
#>
[CmdletBinding()]
param(
    [string]$Root = '',
    [string]$Out = ''
)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($Root)) {
    $scriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
    $Root = Split-Path -Parent $scriptDir
}
if ([string]::IsNullOrWhiteSpace($Out)) { $Out = Join-Path $Root 'app\openghost.exe' }

function Find-Tool([string]$Name) {
    $cmd = Get-Command $Name -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $packages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
    $hit = Get-ChildItem -Path $packages -Recurse -Filter $Name -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($hit) { return $hit.FullName }
    return $null
}

$cc = Find-Tool 'clang.exe'
if (-not $cc) { $cc = Find-Tool 'gcc.exe' }
if (-not $cc) {
    if (Test-Path -LiteralPath $Out) {
        Write-Host ("no C compiler found; keeping existing launcher {0}" -f $Out)
        exit 0
    }
    throw 'No C compiler found (clang.exe or gcc.exe required)'
}

$src = Join-Path $Root 'launcher\windows\openghost.c'
if (-not (Test-Path -LiteralPath $src)) { throw "missing launcher source: $src" }

$outDir = Split-Path -Parent $Out
if (-not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('openghost-' + [guid]::NewGuid().ToString('n'))

try {
    New-Item -ItemType Directory -Force -Path $tmp | Out-Null
    $res = Join-Path $tmp 'openghost.res'
    $rc = Join-Path $Root 'launcher\windows\openghost.rc'
    $windres = Find-Tool 'windres.exe'
    $extra = @()
    if ($windres -and (Test-Path -LiteralPath $rc)) {
        Push-Location $Root
        try {
            & $windres -i 'launcher\windows\openghost.rc' -O coff -o $res
            if ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $res)) { $extra += $res }
        } finally {
            Pop-Location
        }
    }

    $outTmp = Join-Path $tmp 'openghost.exe'
    & $cc -O2 -s -Wall -Wextra -mwindows -o $outTmp $src @extra
    if ($LASTEXITCODE -ne 0) { throw "compile failed with exit code $LASTEXITCODE" }
    Copy-Item -LiteralPath $outTmp -Destination $Out -Force
    Write-Host ("built {0} ({1} bytes)" -f $Out, (Get-Item -LiteralPath $Out).Length)
} finally {
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}

