# Building on Windows

All Windows build steps are scripted for PowerShell 5.1 or newer, plus Node.js
22 or newer. Linux has its own toolchain; see
[`BUILDING-LINUX.md`](BUILDING-LINUX.md).

## Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| Windows | 10/11 x64 | runtime and build |
| Node.js | 22 or newer | staging, patch, checks |
| PowerShell | 5.1 or newer | build scripts |
| Inno Setup | 6.x | installer only |
| MinGW-w64 (`clang.exe`/`gcc.exe`, `windres.exe`) | current | rebuilding the native launcher |

`tar.exe` ships with Windows 10 1803 or newer and is used for the portable
zip. The build scripts also rebuild `resources\default_app.asar` with
`scripts\make-default-app.mjs`.

## Commands

Run from the repository root.

### 1. Verify the staged tree

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify.ps1
```

Checks include:

- `app` and `src` main bundles are patched and byte-identical;
- startup guard is unreachable (`async function Wt(e={}){return;`) and the
  patch marker is present;
- no version-locked `2027.` checks remain;
- no private keys, license databases or license-server material exist;
- every required runtime file is present;
- `opencode-cli.exe` matches its `.hash`;
- renderer routes use `/_openghostapp/*` only;
- the bridge and reset engine preserve WARP ownership and reset markers.

### 2. Re-apply the Open Ghost patch

```powershell
node scripts\apply-openghost-patch.mjs app
```

Idempotent. It also installs the stock-engine service shim when the bundled
CLI lacks the `--service` contract. `--check`, `--dry-run` and `--json` are
supported.

### 3. Stage source into the runtime

`scripts\build.ps1` copies `src\desktop` over `app\desktop-pkg` while preserving
runtime-only pieces (`node_modules\` and `resources\opencode-cli.exe`), then
rebuilds the default app and launcher, applies the patch, verifies the tree,
optionally compiles the installer and packages the portable zip.

```powershell
# full build (installer + zip)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build.ps1

# skip the installer step
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build.ps1 -SkipInstaller

# stage and verify only
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build.ps1 -SkipInstaller -SkipArchive
```

### 4. Build only the portable zip

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\package-release.ps1
```

Output: `release\openghost-2027.2.21.21-v2-beta-win-x64.zip` and updated
`release\SHA256SUMS.txt`.

### 5. Build the installer manually

```powershell
& "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe" installer\openghost.iss
```

Output: `release\openghost-setup.exe`.

### 6. Sign release binaries

Signing is opt-in. With `OPENGHOST_SIGN_THUMBPRINT` or `OPENGHOST_SIGN_PFX`
set, `package-release.ps1` signs the launcher and installer before writing
`SHA256SUMS.txt`. See [`CODE-SIGNING.md`](CODE-SIGNING.md) for certificate
setup, manual signing and test certificates.

## Output layout

```
release/
  openghost-setup.exe
  openghost-2027.2.21.21-v2-beta-win-x64.zip
  SHA256SUMS.txt
```

## Rebuilding from scratch

`app/` is excluded from git. After cloning the repository, download the
portable release zip from GitHub Releases and extract it into `app/` so that
`app\desktop-pkg\package.json` exists. Then run `scripts\build.ps1` to re-stage
`src\desktop` and verify.

`src\desktop` contains the editable desktop application and Open Ghost
additions. The large upstream runtime binaries (`electron/`, `opencode-cli.exe`,
`freebuff.exe`) come from the portable release archive.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `ISCC.exe (Inno Setup 6) not found` | Install Inno Setup 6 or pass `-SkipInstaller` |
| `runtime app tree missing` | Extract the portable release zip into `app/` first |
| `patch aborted: ... anchor found 0x` | The main bundle changed; update the anchors in `scripts/apply-openghost-patch.mjs` |
| `app and src main bundles differ` | Run `scripts\build.ps1` to re-stage `src` into `app` |
| `tar failed` | Ensure `C:\Windows\System32\tar.exe` exists (Windows 10 1803+) |
| Launcher not rebuilt | Install MinGW-w64 or pass a prebuilt `app\openghost.exe` |
