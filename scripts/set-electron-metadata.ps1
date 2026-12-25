#requires -Version 5.1
<#
.SYNOPSIS
    Sets electron.exe version metadata so Task Manager and process listings
    show Open Ghost. Preserves version numbers and all other resources.
    Safe to rerun.
#>
[CmdletBinding()]
param(
    [string]$Root = '',
    [string]$Exe = ''
)
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($Root)) {
    $scriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
    $Root = Split-Path -Parent $scriptDir
}
if ([string]::IsNullOrWhiteSpace($Exe)) { $Exe = Join-Path $Root 'app\electron\electron.exe' }
if (-not (Test-Path -LiteralPath $Exe)) { throw "Executable missing: $Exe" }
$Exe = (Resolve-Path -LiteralPath $Exe).Path
$source = Join-Path $PSScriptRoot 'OpenGhostVersionPatcher.cs'
if (-not ('OpenGhostVersionPatcher' -as [type])) {
    Add-Type -Path $source
}
[OpenGhostVersionPatcher]::Apply($Exe)
$v = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($Exe)
Write-Host ("Electron metadata set: {0} | {1} | {2} | {3}" -f $v.FileDescription, $v.ProductName, $v.CompanyName, $v.OriginalFilename)
