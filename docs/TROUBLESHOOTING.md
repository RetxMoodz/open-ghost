# Troubleshooting

## App

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `warp-cli.exe not found` or Reset limit fails immediately | Cloudflare WARP is not installed or `warp-cli.exe` is not on `PATH` | Install the Cloudflare WARP desktop client, launch it once and connect it, then press **Reset limit** again. |
| `Rotation failed` / `ip_unchanged` | WARP disconnected or the network blocked a fresh registration | Confirm WARP shows `Connected`, then press **Reset limit** again. Auto-rotate retries failed rotations after 45 seconds, up to two times. |
| Window titled `Error` appears on launch, then closes | Main bundle failed to load (syntax error or missing chunk) | Run `node scripts\apply-openghost-patch.mjs src\desktop --check`; rebuild with `scripts\build.ps1` |
| App opens to a license/activation screen | Running an old build, not the Open Ghost runtime | Launch `app\openghost.exe` from this repository or reinstall the current release |
| Second launch immediately exits | Another instance holds the single-instance lock | Bring the existing window forward or close it first |
| Blank window | Renderer assets missing or blocked | Confirm `app\desktop-pkg\out\renderer\index.html` exists; run `scripts\verify.ps1` |
| `Egress rotation failed` / `HTTP 404` / `Loading egress state...` | Renderer called `/_openghostapp/*` but the bridge is missing or stale | Rebuild with `scripts\build.ps1` so `resources\egress-bridge.mjs` and `bridge-app\` are installed; run `node scripts\test-egress-bridge.mjs` |
| `Connecting... 26%` / `CF_HAPPY_EYEBALLS_MITM_FAILURE` in Cloudflare WARP | MASQUE tunnel cannot pass traffic on the current network path | Run `scripts/rotate-ip.ps1 -Method fix-warp` or press **Reset limit**. This selects WireGuard tunnel mode and reconnects. Open Ghost preserves Local proxy mode when you selected it in the WARP client; it never forces proxy mode. See [IP-ROTATION.md](IP-ROTATION.md) |
| `ECONNREFUSED: Unable to connect` or `127.0.0.1:31987` errors on a fresh install | Stale `service.json` proxy port left by a previous app, or WARP Local proxy mode without an IPv6 tunnel | Open Ghost now starts its loopback proxy in tunnel, Local proxy and direct fallback paths, rewrites `~/.config/opencode/service.json` with the live port and removes its entry on exit. Update to the current build, keep WARP connected, and restart the app |
| Hundreds of background `opencode-cli` / `electron` processes after launch | Stale `service.json` plus `ELECTRON_RUN_AS_NODE` ignored in builds with RunAsNode disabled caused recursive app starts | Fixed: the bridge runs in `resources/bridge-app/` with a `bridge.json` lock. Kill leftover processes and relaunch. `GET /_openghostapp/egress` reports bridge state |
| Task Manager lists the app group or processes under an old name instead of `Open Ghost` | An older installed `electron.exe` carries outdated version metadata | Builds now set the runtime version strings to Open Ghost (`scripts/set-electron-metadata.ps1`). Reinstall from the current release; running processes keep the old label until restarted |
| `IP Switch Failed` with no toast | Backend reachable but method failed (WARP missing, no node configured) | Install Cloudflare WARP or add a proxy node |
| `Unable to move the cache: Access is denied` | Two instances sharing one user-data directory | Close other instances or set `OPENCODE_DESKTOP_USER_DATA` to a separate folder |

If the app will not start cleanly, capture logs in an isolated directory:

```powershell
$env:ELECTRON_ENABLE_LOGGING = '1'
$env:OPENCODE_DESKTOP_USER_DATA = "$env:TEMP\openghost-debug"
.\app\openghost.exe
```

Logs land in `%TEMP%\openghost-debug\logs\`.

## Patcher

| Error | Meaning | Fix |
| --- | --- | --- |
| `menu guard anchor found 0x (expected 1)` | Main bundle changed; anchor count moved | Update `MENU_GUARD` in `scripts/apply-openghost-patch.mjs` |
| `gate anchor found 0x (expected 1)` | Startup guard anchor moved | Update `GATE_ANCHOR` |
| `expected 3 remaining version marks, found N` | Version checks differ | Update the count assertion and verify each site |
| `patched bundle fails node --check` | Replacement produced invalid JavaScript | Check for an early `}` in `PATCHED_GATE` |
| `--check` exits 1 with `needs-patch` | Bundle is still unpatched | Run the patcher without `--check` |

`--dry-run` prints the planned change set and resulting SHA-256 without
writing anything; `--json` makes output machine-readable.

## Repo checks

| Error from `npm run check` | Fix |
| --- | --- |
| `required-files: missing: ...` | Restore the file or update `REQUIRED` in `scripts/check-repo.mjs` |
| `local-links: broken: ...` | Fix the markdown link target |
| `npm-scripts: missing: ...` | Point the `package.json` script at an existing file |
| `file-size: over 100 MB: ...` | Move the file to Releases and add it to `.gitignore` |
| `no-placeholders: ...` | Remove placeholder markers from project files |

The placeholder scan skips bundled third-party assets under
`src/desktop/out/renderer/` and `src/desktop/resources/`.

## Build

| Symptom | Fix |
| --- | --- |
| `ISCC.exe (Inno Setup 6) not found` | Install Inno Setup 6 or pass `-SkipInstaller` |
| `runtime app tree missing` | Extract the portable release zip into `app/` first |
| `app and src main bundles differ` | Run `scripts\build.ps1` to re-stage `src` into `app` |
| `tar failed` | Ensure `C:\Windows\System32\tar.exe` exists (Windows 10 1803+) |
| Launcher missing after build | Install MinGW-w64 (`clang.exe`/`gcc.exe`, `windres.exe`) |

All `.ps1` scripts run with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\<name>.ps1
```

If a script reports a parse error, check that new code is compatible with
Windows PowerShell 5.1 (no `??`, `?.`, or `&&` operators).

## Git and GitHub

| Symptom | Fix |
| --- | --- |
| Push rejected for large file | File exceeds GitHub's 100 MB limit; move it to Releases and `.gitignore` it |
| Contributor shows an unlinked name | Commit with the GitHub account email |
| Release asset upload fails with `already_exists` | Delete the existing asset on the release page and upload again |
