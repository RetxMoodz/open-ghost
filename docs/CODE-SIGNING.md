# Code Signing (Windows)

Release binaries are unsigned by default, so SmartScreen shows an "Unknown
publisher" prompt for a new download. Signing is supported by the build
scripts and is opt-in.

## What SmartScreen checks

| Factor | Effect |
| --- | --- |
| No Authenticode signature | "Unknown publisher" prompt plus reputation warning |
| CA-issued certificate | Publisher name shown; reputation builds over time |
| EV certificate | Immediate SmartScreen reputation |

A self-signed certificate only helps on machines that explicitly trust that
certificate, so it is useful for pipeline testing, not public distribution.

## How the scripts sign

| Script | Job |
| --- | --- |
| `scripts\sign-windows.ps1` | Authenticode-sign files with SHA-256 and an RFC 3161 timestamp, then run `signtool verify /pa /all` |
| `scripts\new-dev-cert.ps1` | Create a self-signed code-signing certificate for local pipeline tests |

`sign-windows.ps1` locates `signtool.exe` on `PATH`, under
`Windows Kits\10\bin`, or downloads the `Microsoft.Windows.SDK.BuildTools`
NuGet package into `%LOCALAPPDATA%`.

`package-release.ps1` signs automatically when `OPENGHOST_SIGN_THUMBPRINT` or
`OPENGHOST_SIGN_PFX` is set:

- `app\openghost.exe` is signed before zipping, so the signed launcher is
  inside the portable archive;
- every `release\*.exe` is signed before `SHA256SUMS.txt` is written, so the
  published hashes cover the signed bytes.

Without those variables the step is skipped and the build is unchanged.

### Store certificate

```powershell
$env:OPENGHOST_SIGN_THUMBPRINT = '0123456789ABCDEF0123456789ABCDEF01234567'
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build.ps1
```

### PFX file

```powershell
$env:OPENGHOST_SIGN_PFX = 'C:\keys\openghost.pfx'
$env:OPENGHOST_SIGN_PFX_PASSWORD = 'secret'
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\package-release.ps1
```

### Sign one file by hand

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sign-windows.ps1 `
  -Path release\openghost-setup.exe,app\openghost.exe `
  -Thumbprint 0123456789ABCDEF0123456789ABCDEF01234567
```

Parameters: `-PfxPath`, `-PfxPassword`, `-TimestampUrl` (default
`http://timestamp.digicert.com`), `-MachineStore`, `-Recurse`, `-VerifyOnly`,
`-AllowUntrusted`.

## What gets signed

| File | Signed | Why |
| --- | --- | --- |
| `app\openghost.exe` | Yes | Launcher built by this repository |
| `release\openghost-setup.exe` | Yes | Installer examined by SmartScreen on download |
| `app\electron\electron.exe` | No | Electron runtime binary; kept as shipped |
| `app\desktop-pkg\resources\opencode-cli.exe` | No | Hash-locked by `opencode-cli.exe.hash`; verify fails if the bytes change |
| `release\*-win-x64.zip` | No | Zip archives have no Authenticode slot; the launcher inside is signed |

## Test certificate for the pipeline

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\new-dev-cert.ps1
```

Creates `CN=Open Ghost Local Dev` under `Cert:\CurrentUser\My` and exports a
`.cer`/`.pfx` pair under `%LOCALAPPDATA%\openghost-signing\`, printing the
thumbprint.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sign-windows.ps1 `
  -Path app\openghost.exe -Thumbprint <thumbprint> -AllowUntrusted
```

`-AllowUntrusted` turns the expected "certificate chain is not trusted"
verification result into a note.

## Verify a signed download

```powershell
Get-AuthenticodeSignature .\openghost-setup.exe | Format-List Status, SignerCertificate, TimeStamperCertificate
signtool verify /pa /all /v .\openghost-setup.exe
```

`Status: Valid` with a `SignerCertificate` naming the publisher confirms the
signature. Compare the SHA-256 against `release\SHA256SUMS.txt` to confirm the
bytes.
