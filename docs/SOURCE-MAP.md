# Source Map

Where to find things. Paths are relative to the repository root.

## Top level

| Path | What it is |
| --- | --- |
| `README.md` | Project overview, downloads, quick start, credits |
| `LICENSE` | MIT license text |
| `CHANGELOG.md` | Release history |
| `THIRD_PARTY_NOTICES.md` | Bundled components, npm dependencies and licenses |
| `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` | Contribution rules and reporting |
| `CONTRIBUTORS.md` | Maintainer and contributor listing |
| `CITATION.cff` | Citation metadata |
| `package.json` | Repo scripts (`patch`, `check`, `verify`, `build`, `inventory`, ...) |

## `src/desktop/` - desktop application source

| Path | What it is |
| --- | --- |
| `package.json` | Electron app manifest: name, main entry, runtime dependencies |
| `out/main/index.js` | Main process bundle: window lifecycle, IPC, PTY, theme, updater |
| `out/main/open-ghost-engine.js` | Limit reset engine: WARP rotation, IPv6 lane, DB cleanup, resume queue, firewall/autostart |
| `out/main/*.js` | Main-process code-split chunks |
| `out/preload/index.cjs` | `contextBridge` preload surface and Open Ghost toolbar bindings |
| `out/renderer/index.html` | Renderer entry document |
| `out/renderer/infinite-toolbar.js` | OPEN GHOST X-tile hero, toolbar, footer credit, limit detection, Auto JB UI |
| `out/renderer/assets/` | Renderer bundles, fonts, CSS, WebAssembly document engines |
| `resources/egress-bridge.mjs` | Local egress/usage bridge source copy |
| `resources/bridge-app/` | Minimal Electron host for the egress bridge |
| `resources/opencode-cli.version` | Engine version string |
| `resources/opencode-cli.exe.hash` | SHA-256 of the engine binary |
| `resources/icons/` | Application icons |

The compiled engine binary itself (`resources/opencode-cli.exe`) is in the
portable runtime, not in git.

## `packaging/`

| Path | Purpose |
| --- | --- |
| `egress-bridge.mjs` | Egress bridge: `/_openghostapp/*` routes, usage budgets, SSE proxy, read-only WARP |
| `bridge-app/main.js`, `bridge-app/package.json` | Electron host for the bridge (`bridge.json` lock, RunAsNode safety) |
| `default-app/index.js`, `default-app/package.json` | Default Electron app shim with stock CLI contract and tree-launcher handoff |
| `stock-engine-service.js` | Service shim for stock engine builds without `serve --service` |

## `scripts/`

| Script | Purpose |
| --- | --- |
| `apply-openghost-patch.mjs` | Deterministic startup-guard patch and stock-engine shim install (`--check`, `--dry-run`, `--json`) |
| `check-repo.mjs` | Repository health checks: required files, links, scripts, secrets, sizes, route parity, placeholders |
| `inventory.mjs` | File counts, sizes by area/extension, largest files |
| `verify.ps1` | Windows runtime and source verification |
| `build.ps1` | Stage `src/desktop`, patch, rebuild default app/launcher, verify, installer, archive |
| `build-launcher.ps1` | Compile the native Windows launcher |
| `make-default-app.mjs` | Build `default_app.asar` |
| `package-release.ps1` | Portable zip and `SHA256SUMS.txt` |
| `sign-windows.ps1`, `new-dev-cert.ps1` | Authenticode signing and local test certificate |
| `rotate-ip.ps1` | Diagnostic WARP/Tor rotation helper |
| `repair-db.ps1` | Local database repair helper |
| `test-egress-bridge.mjs` | End-to-end bridge tests: routes, usage budgets, SSE, read-only WARP |
| `test-service-shim.mjs` | Service shim detection and start/stop tests |
| `test-linux-egress.mjs` | Linux egress compatibility tests |
| `fetch-engine.mjs` | Resolve a Linux engine binary into `desktop-pkg/resources` |
| `fetch-deps.mjs` | Fetch optional Linux helpers (WireProxy, curl-impersonate) |
| `openghost-backend.mjs` | Standalone backend CLI (start, presets, init, env, export) |
| `build-linux.sh`, `verify-linux.sh`, `package-release-linux.sh` | Linux build, verification and packaging |

## `installer/`

| Path | Purpose |
| --- | --- |
| `openghost.iss` | Inno Setup 6 script: per-user install, desktop shortcut option, uninstaller |
| `linux/install.sh` | Rootless Linux installer, uninstaller and desktop integration |
| `linux/ai.openghost.desktop` | Freedesktop menu entry |
| `linux/ai.openghost.desktop.metainfo.xml` | AppStream metadata |

## `launcher/`

| Path | Purpose |
| --- | --- |
| `windows/openghost.c`, `windows/openghost.rc` | Native Win32 launcher source and version/icon resource |
| `linux/openghost` | POSIX `sh` launcher: symlink resolution, sandbox selection, Wayland detection |

## `docs/`

| Doc | Content |
| --- | --- |
| `ARCHITECTURE.md` | Process chain, runtime layout, startup guard, data locations |
| `BUILDING.md` | Windows prerequisites, build commands, packaging |
| `BUILDING-LINUX.md` | Linux build, engine resolution, helpers, native modules |
| `INSTALL-LINUX.md` | Linux install paths, state locations, uninstall, limits |
| `PATCHING.md` | Patch anchors, replacements, post-conditions |
| `RELEASING.md` | GitHub push, release assets and checklist |
| `SECURITY-MODEL.md` | Trust boundaries, guarantees, network behavior |
| `SOURCE-MAP.md` | This file |
| `FAQ.md` | Common questions |
| `IP-ROTATION.md` | WARP reset engine, IPv6 lane, read-only bridge, diagnostics |
| `USAGE-LIMITS.md` | Local prompt and token budgets enforced by the bridge |
| `STANDALONE-BACKEND.md` | Standalone backend and multi-CLI proxy usage |
| `TROUBLESHOOTING.md` | App, patcher, build and repo checks |
| `CODE-SIGNING.md` | Signing pipeline and SmartScreen notes |

## `app/` and `release/` (git-ignored runtime and artifacts)

| Path | What it is |
| --- | --- |
| `app/openghost.exe` | Built Win32 launcher |
| `app/desktop-pkg/` | Staged Electron app, including `node_modules` and `opencode-cli.exe` |
| `app/electron/` | Electron 44.9.1 runtime |
| `app/freebuff/` | `freebuff.exe`, `rg.exe`, `tree-sitter.wasm` |
| `app/deps/` | Tor, WireProxy, curl-impersonate |
| `app/shortcuts/` | Legacy shortcut shim |
| `app/VERSION` | Runtime version string |
| `release/` | Built installer, portable zip and `SHA256SUMS.txt` |

## Must not exist anywhere in the tree

- `private.pem`, `public.pem`, `server-key.pem`, `server-cert.pem`
- `licenses.json`, `license.json`
- a `license-server/` directory

`scripts/check-repo.mjs` and `scripts/verify.ps1` fail if any of these appear.
