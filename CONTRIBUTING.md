# Contributing to Open Ghost

Thanks for stopping by. Issues and pull requests are welcome.

## Ground rules

1. **No activation gates.** Do not add license checks, activation prompts,
   trial timers, or paywalls.
2. **No private material.** Never commit signing keys, license databases,
   customer data, or local caches.
3. **Keep verification green.** `scripts/verify.ps1` and `scripts/check-repo.mjs`
   are the contract. Run them before opening a pull request.
4. **No binary drops.** `app/` and `release/*.zip|*.exe` are git-ignored; source
   and scripts belong in the repository, release binaries belong in Releases.

## Development loop

```powershell
# From the repository root
node scripts\apply-openghost-patch.mjs src\desktop --check
node scripts\check-repo.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build.ps1 -SkipInstaller
```

`src/desktop` is the source of truth. `scripts\build.ps1` stages it over
`app/desktop-pkg` in a local runtime tree extracted from the portable release.

Useful checks while developing:

```powershell
node scripts\test-egress-bridge.mjs
node scripts\test-service-shim.mjs
node scripts\inventory.mjs
```

## Where things live

| Area | Location |
| --- | --- |
| Main process bundle (window, IPC, updater) | `src/desktop/out/main/index.js` |
| Limit reset engine | `src/desktop/out/main/open-ghost-engine.js` |
| Preload bridge | `src/desktop/out/preload/index.cjs` |
| Renderer bundle and toolbar | `src/desktop/out/renderer/` |
| Egress bridge | `packaging/egress-bridge.mjs` |
| Stock-engine service shim | `packaging/stock-engine-service.js` |
| Launcher | `launcher/windows/openghost.c`, `launcher/linux/openghost` |
| Build, patch and verification scripts | `scripts/` |
| Installer assets | `installer/` |
| Docs | `docs/`, `README.md` |

The main bundle is minified Rolldown output. Edit it carefully and keep the
`/* openghost: no license gate */` marker intact. The reset engine and toolbar
are separate readable modules.

## Submitting a pull request

- Keep one topic per pull request and describe the before and after.
- Paste `scripts\verify.ps1` and `scripts\check-repo.mjs` output.
- For bundle changes, confirm `apply-openghost-patch.mjs src\desktop --check`
  still passes.
- Update docs where behavior changes.
