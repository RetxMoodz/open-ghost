# Security Model

This document describes the trust boundaries of the Open Ghost distribution:
what runs, what it can reach, and what the repository guarantees.

## Trust boundaries

| Boundary | Runs with | Can do |
| --- | --- | --- |
| `app/openghost.exe` launcher | User rights | Starts `electron\electron.exe desktop-pkg` |
| Electron main process | User rights | Windows, IPC, PTY, local files, network as the app |
| Preload bridge | Renderer | Exposes the `window.electron` API through `contextBridge` |
| Renderer | Chromium sandbox | UI only; no direct Node access |
| Reset engine (`out/main/open-ghost-engine.js`) | In the main process, user rights | Runs WARP CLI, edits local limit databases, manages firewall/autostart entries |
| Engine (`opencode-cli.exe`) | User rights | Sessions, tools, model calls; spawned by the main process |
| Egress bridge (`resources/egress-bridge.mjs`) | User rights | Answers local egress/usage routes, proxies requests to the engine, optionally adds a local usage budget |
| Offline helpers (`deps/`, `freebuff/`) | User rights | Invoked when the matching feature is used |

Electron's renderer `webPreferences` keep context isolation enabled and Node
integration disabled. The upstream activation dialog (which used
`nodeIntegration: true`) is never opened because the startup guard returns
before any path that creates it.

## What the repository guarantees

Verified by `scripts/verify.ps1`, `scripts/check-repo.mjs` and the test
scripts:

1. **Startup license guard unreachable.** The startup function returns before
   any license check, dialog, heartbeat or quit path.
2. **No license IPC handlers registered.** Registration returns before
   installing them.
3. **No version-locked behavior.** No `2027.x` checks remain in the main
   bundle.
4. **No secrets in the repository.** No signing keys, license database,
   private keys or license-server material.
5. **Engine integrity.** `opencode-cli.exe` matches
   `resources/opencode-cli.exe.hash`.
6. **Source parity.** `app/desktop-pkg/out/main/index.js` and
   `src/desktop/out/main/index.js` are byte-identical.
7. **WARP ownership.** The egress bridge has no WARP mutators. Only the reset
   engine rotates WARP, on a limit hit or Reset limit.

## What ships in the runtime

- `electron/` - Electron 44.9.1 runtime and license texts.
- `desktop-pkg/` - the Electron app built from `src/desktop`, plus runtime
  `node_modules/`, `resources/opencode-cli.exe` and the egress bridge.
- `deps/` and `freebuff/` - offline networking helpers and the auxiliary
  search/agent engine.
- `openghost.exe` - native Win32 launcher built from `launcher/windows/openghost.c`.

Release binaries are unsigned by default, so SmartScreen may warn on a fresh
download. Verify SHA-256 hashes against `release/SHA256SUMS.txt` or the GitHub
Release asset.

## Network behavior

- **Licensing:** no license server is contacted; the dormant client is
  unreachable.
- **Updates:** the app's normal update check (unless disabled in settings).
- **Features:** model providers, package registries and other services you
  configure.
- **Cloudflare WARP:** used for the reset flow and IPv6 egress lane; WARP
  rotates only when a usage limit is hit or Reset limit is pressed.
- **Egress bridge:** listens on loopback only; it does not rotate WARP or
  expose a remote control endpoint by default.

## Reading the bundle before running

```powershell
# Find every outbound URL in the main process
Select-String -Path src\desktop\out\main\*.js -Pattern 'https?://' -AllMatches |
  ForEach-Object { $_.Matches.Value } | Sort-Object -Unique

# Confirm the startup guard returns immediately
Select-String -Path src\desktop\out\main\index.js -Pattern 'async function Wt'
```

## Reporting

Report vulnerabilities privately through GitHub Security Advisories. See
[`../SECURITY.md`](../SECURITY.md).
