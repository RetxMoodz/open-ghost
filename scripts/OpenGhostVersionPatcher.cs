using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class OpenGhostVersionPatcher
{
    private const uint RT_VERSION = 16;
    private const ushort EN_US = 1033;
    private const uint LOAD_AS_DATA = 2;
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr LoadLibraryExW(string file, IntPtr h, uint flags);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool FreeLibrary(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr FindResourceW(IntPtr h, IntPtr name, IntPtr type);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr LoadResource(IntPtr h, IntPtr res);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr LockResource(IntPtr data);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint SizeofResource(IntPtr h, IntPtr res);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr BeginUpdateResourceW(string file, bool deleteExisting);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool UpdateResourceW(IntPtr h, IntPtr type, IntPtr name, ushort lang, IntPtr data, uint size);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool EndUpdateResourceW(IntPtr h, bool discard);
    private sealed class Block
    {
        public ushort wValueLength;
        public ushort wType;
        public string key;
        public byte[] value;
        public List<Block> children = new List<Block>();
    }
    private static Exception WinError(string what)
    {
        return new Win32Exception(Marshal.GetLastWin32Error(), what);
    }

    private static int Align4(int n) { return (n + 3) & ~3; }

    private static Block Parse(byte[] d, int off, int end)
    {
        if (off + 6 > end) throw new InvalidDataException("truncated version block");
        int len = BitConverter.ToUInt16(d, off);
        if (len < 6 || off + len > end) throw new InvalidDataException("bad version block length");
        Block b = new Block();
        b.wValueLength = BitConverter.ToUInt16(d, off + 2);
        b.wType = BitConverter.ToUInt16(d, off + 4);
        int pos = off + 6;
        StringBuilder sb = new StringBuilder();
        while (pos + 2 <= off + len)
        {
            char ch = (char)BitConverter.ToUInt16(d, pos);
            pos += 2;
            if (ch == '\0') break;
            sb.Append(ch);
        }
        b.key = sb.ToString();
        int valOff = Align4(pos);
        int valLen = b.wType == 1 ? b.wValueLength * 2 : b.wValueLength;
        if (valOff + valLen > off + len) throw new InvalidDataException("bad version value length");
        b.value = new byte[valLen];
        Array.Copy(d, valOff, b.value, 0, valLen);
        int child = Align4(valOff + valLen);
        while (child + 6 <= off + len)
        {
            if (BitConverter.ToUInt16(d, child) == 0) break;
            Block c = Parse(d, child, off + len);
            b.children.Add(c);
            child = Align4(child + BitConverter.ToUInt16(d, child));
        }
        return b;
    }

    private static byte[] Build(Block b)
    {
        using (MemoryStream ms = new MemoryStream())
        using (BinaryWriter w = new BinaryWriter(ms))
        {
            w.Write((ushort)0);
            w.Write(b.wValueLength);
            w.Write(b.wType);
            w.Write(Encoding.Unicode.GetBytes(b.key + "\0"));
            while ((ms.Length & 3) != 0) w.Write((byte)0);
            if (b.value != null) w.Write(b.value);
            while ((ms.Length & 3) != 0) w.Write((byte)0);
            foreach (Block c in b.children)
            {
                w.Write(Build(c));
                while ((ms.Length & 3) != 0) w.Write((byte)0);
            }
            if (ms.Length > ushort.MaxValue) throw new InvalidDataException("version block too large");
            byte[] data = ms.ToArray();
            BitConverter.GetBytes((ushort)data.Length).CopyTo(data, 0);
            return data;
        }
    }

    private static void PatchStrings(Block b, Dictionary<string, string> map)
    {
        string replacement;
        if (b.wType == 1 && b.children.Count == 0 && map.TryGetValue(b.key, out replacement))
        {
            b.value = Encoding.Unicode.GetBytes(replacement + "\0");
            b.wValueLength = (ushort)(b.value.Length / 2);
            return;
        }
        foreach (Block c in b.children) PatchStrings(c, map);
    }
    public static void Apply(string exePath)
    {
        IntPtr mod = LoadLibraryExW(exePath, IntPtr.Zero, LOAD_AS_DATA);
        if (mod == IntPtr.Zero) throw WinError("LoadLibraryEx failed for " + exePath);
        byte[] raw;
        try
        {
            IntPtr res = FindResourceW(mod, (IntPtr)1, (IntPtr)RT_VERSION);
            if (res == IntPtr.Zero) throw WinError("RT_VERSION resource missing in " + exePath);
            uint size = SizeofResource(mod, res);
            IntPtr loaded = LoadResource(mod, res);
            if (loaded == IntPtr.Zero) throw WinError("LoadResource failed for " + exePath);
            IntPtr ptr = LockResource(loaded);
            if (ptr == IntPtr.Zero) throw WinError("LockResource failed for " + exePath);
            raw = new byte[size];
            Marshal.Copy(ptr, raw, 0, (int)size);
        }
        finally { FreeLibrary(mod); }

        Block root = Parse(raw, 0, raw.Length);
        Dictionary<string, string> map = new Dictionary<string, string>();
        map["CompanyName"] = "Open Ghost";
        map["FileDescription"] = "Open Ghost";
        map["InternalName"] = "openghost";
        map["OriginalFilename"] = "openghost.exe";
        map["ProductName"] = "Open Ghost";
        PatchStrings(root, map);
        byte[] updated = Build(root);

        IntPtr h = BeginUpdateResourceW(exePath, false);
        if (h == IntPtr.Zero) throw WinError("BeginUpdateResource failed for " + exePath);
        IntPtr data = Marshal.AllocHGlobal(updated.Length);
        bool done = false;
        try
        {
            Marshal.Copy(updated, 0, data, updated.Length);
            if (!UpdateResourceW(h, (IntPtr)RT_VERSION, (IntPtr)1, EN_US, data, (uint)updated.Length))
                throw WinError("UpdateResource(RT_VERSION) failed for " + exePath);
            if (!EndUpdateResourceW(h, false)) throw WinError("EndUpdateResource failed for " + exePath);
            done = true;
        }
        finally
        {
            Marshal.FreeHGlobal(data);
            if (!done) { try { EndUpdateResourceW(h, true); } catch { } }
        }
    }
}
