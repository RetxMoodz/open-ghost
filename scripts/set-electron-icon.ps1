#requires -Version 5.1
<#
.SYNOPSIS
    Replaces the icon resources embedded in Electron's executable with the
    Open Ghost icon so Windows pins and shortcuts show the right logo.

.DESCRIPTION
    Electron's stock electron.exe carries a generic "AC" icon. The running
    window uses the icon passed to BrowserWindow, but a taskbar pin falls back
    to the executable's embedded icon resources. This script rewrites the
    RT_ICON and RT_GROUP_ICON resources directly through the Win32 resource
    update APIs, without changing version metadata or other resources.
#>
[CmdletBinding()]
param(
    [string]$Root = '',
    [string]$Exe = '',
    [string]$Icon = ''
)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($Root)) {
    $scriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
    $Root = Split-Path -Parent $scriptDir
}
if ([string]::IsNullOrWhiteSpace($Exe))  { $Exe  = Join-Path $Root 'app\electron\electron.exe' }
if ([string]::IsNullOrWhiteSpace($Icon)) { $Icon = Join-Path $Root 'src\desktop\resources\icons\icon.ico' }

if (-not (Test-Path -LiteralPath $Exe))  { throw "Electron executable missing: $Exe" }
if (-not (Test-Path -LiteralPath $Icon)) { throw "Icon file missing: $Icon" }

$type = @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

public static class OpenGhostIconPatcher
{
    private const uint RT_ICON = 3;
    private const uint RT_GROUP_ICON = 14;
    private const ushort EN_US = 1033;

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr BeginUpdateResourceW(string pFileName, [MarshalAs(UnmanagedType.Bool)] bool bDeleteExistingResources);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool UpdateResourceW(IntPtr hUpdate, IntPtr lpType, IntPtr lpName, ushort wLanguage, IntPtr lpData, uint cbData);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EndUpdateResourceW(IntPtr hUpdate, [MarshalAs(UnmanagedType.Bool)] bool fDiscard);

    private static Win32Exception WinError(string what)
    {
        return new Win32Exception(Marshal.GetLastWin32Error(), what);
    }

    public static int Apply(string exePath, string icoPath)
    {
        byte[] ico = File.ReadAllBytes(icoPath);
        if (ico.Length < 6 || BitConverter.ToUInt16(ico, 0) != 0 || BitConverter.ToUInt16(ico, 2) != 1)
            throw new InvalidDataException("Not a Windows .ico file: " + icoPath);
        int count = BitConverter.ToUInt16(ico, 4);
        if (count <= 0 || count > 64)
            throw new InvalidDataException("Unexpected icon count in " + icoPath + ": " + count);
        if (ico.Length < 6 + 16 * count)
            throw new InvalidDataException("Truncated .ico directory: " + icoPath);

        var entries = new int[count][];
        for (int i = 0; i < count; i++)
        {
            int o = 6 + 16 * i;
            int size = checked((int)BitConverter.ToUInt32(ico, o + 8));
            int offset = checked((int)BitConverter.ToUInt32(ico, o + 12));
            if (size <= 0 || offset < 6 + 16 * count || offset + size > ico.Length)
                throw new InvalidDataException("Invalid icon entry " + i + " in " + icoPath);
            entries[i] = new int[] {
                ico[o], ico[o + 1], ico[o + 2], ico[o + 3],
                BitConverter.ToUInt16(ico, o + 4),
                BitConverter.ToUInt16(ico, o + 6),
                size, offset
            };
        }

        IntPtr h = BeginUpdateResourceW(exePath, false);
        if (h == IntPtr.Zero) throw WinError("BeginUpdateResource failed for " + exePath);
        var allocations = new List<IntPtr>();
        bool finished = false;
        try
        {
            for (int i = 0; i < count; i++)
            {
                int[] e = entries[i];
                int size = e[6];
                int offset = e[7];
                IntPtr data = Marshal.AllocHGlobal(size);
                allocations.Add(data);
                Marshal.Copy(ico, offset, data, size);
                if (!UpdateResourceW(h, (IntPtr)RT_ICON, (IntPtr)(i + 1), EN_US, data, (uint)size))
                    throw WinError("UpdateResource(RT_ICON " + (i + 1) + ") failed for " + exePath);
            }

            int groupSize = 6 + 14 * count;
            byte[] group = new byte[groupSize];
            group[0] = 0; group[1] = 0;
            group[2] = 1; group[3] = 0;
            group[4] = (byte)(count & 0xff);
            group[5] = (byte)((count >> 8) & 0xff);
            for (int i = 0; i < count; i++)
            {
                int[] e = entries[i];
                int g = 6 + 14 * i;
                group[g + 0] = (byte)e[0];
                group[g + 1] = (byte)e[1];
                group[g + 2] = (byte)e[2];
                group[g + 3] = (byte)e[3];
                group[g + 4] = (byte)(e[4] & 0xff);
                group[g + 5] = (byte)((e[4] >> 8) & 0xff);
                group[g + 6] = (byte)(e[5] & 0xff);
                group[g + 7] = (byte)((e[5] >> 8) & 0xff);
                int sz = e[6];
                group[g + 8] = (byte)(sz & 0xff);
                group[g + 9] = (byte)((sz >> 8) & 0xff);
                group[g + 10] = (byte)((sz >> 16) & 0xff);
                group[g + 11] = (byte)((sz >> 24) & 0xff);
                int id = i + 1;
                group[g + 12] = (byte)(id & 0xff);
                group[g + 13] = (byte)((id >> 8) & 0xff);
            }
            IntPtr groupPtr = Marshal.AllocHGlobal(groupSize);
            allocations.Add(groupPtr);
            Marshal.Copy(group, 0, groupPtr, groupSize);
            if (!UpdateResourceW(h, (IntPtr)RT_GROUP_ICON, (IntPtr)1, EN_US, groupPtr, (uint)groupSize))
                throw WinError("UpdateResource(RT_GROUP_ICON 1) failed for " + exePath);

            if (!EndUpdateResourceW(h, false))
                throw WinError("EndUpdateResource failed for " + exePath);
            finished = true;
            return count;
        }
        finally
        {
            if (!finished)
            {
                try { EndUpdateResourceW(h, true); } catch { }
            }
            foreach (IntPtr p in allocations) Marshal.FreeHGlobal(p);
        }
    }
}
'@

if (-not ('OpenGhostIconPatcher' -as [type])) {
    Add-Type -TypeDefinition $type -Language CSharp
}

$count = [OpenGhostIconPatcher]::Apply((Resolve-Path -LiteralPath $Exe).Path, (Resolve-Path -LiteralPath $Icon).Path)
Write-Host ("Electron icon set ({0} sizes): {1}" -f $count, $Exe)
