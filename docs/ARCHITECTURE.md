# Architecture

Open Ghost is a Windows x64 desktop application delivered as a self-contained
portable directory. Linux builds use the same layout in source and packaging.

## Process chain

```
app/
+- openghost.exe              native Win32 launcher (~64 KB)
+- VERSION                    application version string
+- electron/
|  +- electron.exe            Electron 44.9.1 runtime (Chromium)
|  +- resources/default_app.asar  Open Ghost default-app shim
+- desktop-pkg/               Electron app root (package.json -> out/main/index.js)
|  +- out/main/               Main bundle, Open Ghost reset engine, split chunks
|  +- out/preload/            contextBridge preload (index.cjs)
|  +- out/renderer/           SPA: index.html, assets, fonts, document previews
|  +- out/renderer/infinite-toolbar.js  Open Ghost toolbar and hero
|  +- resources/              opencode-cli.exe engine, hash/version files, icons
|  |  +- bridge-app/          minimal Electron host for the egress bridge
|  |  +- egress-bridge.mjs    local egress/usage bridge
|  +- node_modules/           runtime npm dependencies
+- deps/                      offline helpers: Tor, WireProxy, curl-impersonate
+- freebuff/                  auxiliary engine: freebuff.exe, rg.exe, tree-sitter.wasm
+- shortcuts/                 shortcut compatibility shim
```

### 1. Launcher - `openghost.exe`

A small native Win32 C launcher (`launcher/windows/openghost.c`, built by
`scripts/build-launcher.ps1`). It resolves its own directory, confirms the
Electron runtime and app payload exist, clears `ELECTRON_RUN_AS_NODE`, starts
`electron\electron.exe desktop-pkg`, waits for exit and returns its code. It
has no update logic, no network access and no license checks.

### 2. Electron runtime - `electron/`

Electron 44.9.1 with Chromium binaries, locale packs, `LICENSE` and
`LICENSES.chromium.html`. `electron/resources/default_app.asar` is built from
`packaging/default-app/index.js`: it keeps the stock Electron command-line
contract (positional app path, `--app=`, `--version`, `--abi`, `--require`,
`--interactive`, HTML/URL targets) and hands off to the tree launcher only when
Electron is started with no app target.

### 3. Desktop app - `desktop-pkg/`

`package.json` declares `"main": "./out/main/index.js"` and `"type": "module"`.

- **Main process** (`out/main/index.js` and split chunks): window lifecycle,
  IPC handlers, terminal/PTY service, theme system, update feed and local CLI
  discovery.
- **Reset engine** (`out/main/open-ghost-engine.js`): imported by the main
  bundle and booted at startup. It owns WARP rotation, the IPv6 egress lane,
  limit-record cleanup, chat resume, firewall rules, autostart and the log-tail
  guard. See [`IP-ROTATION.md`](IP-ROTATION.md).
- **Preload** (`out/preload/index.cjs`): exposes `window.electron` through
  `contextBridge`, including the Open Ghost toolbar bindings
  (`resetLimit`, `reloadWindow`, `getInfo`, `rotateWarp`, `infiniteStatus`,
  `cleanLimits`, `setAuto`, `restartApp`, `openGhostBackend`).
- **Renderer** (`out/renderer/`): single-page application with bundled assets,
  fonts and WebAssembly document preview engines. `infinite-toolbar.js` adds
  the OPEN GHOST X-tile hero, Reset limit / Auto-rotate / Auto JB toolbar, the
  footer credit and UI limit detection.

### 4. Engine - `resources/opencode-cli.exe`

The agent runtime, tool execution, session state and provider calls live in
the bundled OpenCode CLI engine. The desktop shell validates it against
`resources/opencode-cli.exe.hash` (SHA-256) and reads its version from
`opencode-cli.exe.version`.

### 5. Egress bridge host - `resources/bridge-app/`

`resources/egress-bridge.mjs` answers `/_openghostapp/egress*` and
`/_openghostapp/usage*`, translates other `/_openghostapp/*` requests to the
engine's wire prefix and proxies them, including SSE. It is read-only for
WARP: status and version queries only. WARP rotation belongs exclusively to
the reset engine.

The bridge runs inside `resources/bridge-app/`, a minimal Electron app, rather
than through `electron.exe` with `ELECTRON_RUN_AS_NODE=1`. Builds with the
RunAsNode fuse disabled ignore that variable, which would boot the full app and
recurse. The bridge also holds a `bridge.json` lock per state file so a second
start adopts the running instance.

### 6. Offline helpers - `deps/`

- `deps/tor` - Tor client and GeoIP database.
- `deps/wireproxy` - userspace WireGuard proxy.
- `deps/impersonate/curl-impersonate.exe` - TLS-fingerprint-preserving HTTP
  client with bundled component license texts.

### 7. Auxiliary engine - `freebuff/`

`freebuff.exe` (auxiliary OpenCode-derived engine), `rg.exe` (ripgrep) and
`tree-sitter.wasm` support fast code search and parsing.

## Startup guard

The upstream desktop bundle gated startup behind a license check and
version-locked `2027.x` branches. The Open Ghost patch in
`scripts/apply-openghost-patch.mjs` makes the startup function return
immediately, prevents license IPC handler registration, and folds the
version-locked branches to constants. The dormant licensing class remains in
the bundle as unreachable dead code. Exact anchors are in
[`PATCHING.md`](PATCHING.md).

## Data and state

- Electron user data lives in `app.getPath('userData')`. It can be redirected
  with `OPENCODE_DESKTOP_USER_DATA` or isolated under
  `OPENCODE_DESKTOP_TEST_ROOT` for test launches.
- Reset state: `infinite-state.json` and `open-ghost-resume.json` under the
  user-data directory.
- Egress bridge state and usage ledger live next to `openghost-egress.json`
  under `~/.config/opencode` (or the matching XDG location).
- The engine's reset narrative is mirrored into `~/.config/opencode/service.json`.

## Linux layout

Linux builds keep the same portable shape; only the launcher, engine file name
and runtime binaries differ.

```
build/linux/openghost/
|-- openghost                  POSIX sh launcher (launcher/linux/openghost)
|-- VERSION
|-- electron/                 Electron 44.9.1 linux runtime
`-- desktop-pkg/              Electron app root (package.json -> out/main/index.js)
    |-- out/main/             Main process bundle and reset engine
    |-- out/preload/          contextBridge preload (index.cjs)
    |-- out/renderer/         SPA: index.html, assets, fonts, wasm
    |-- resources/            opencode-cli (no .exe), .hash, .version, icons/
    `-- node_modules/         runtime npm dependencies, built for linux
```

Linux differences:

| Area | Windows | Linux |
| --- | --- | --- |
| Launcher | `openghost.exe` (native C) | `openghost` (`/bin/sh`) |
| Engine name | `opencode-cli.exe` | `opencode-cli` |
| Sandbox | OS-managed | setuid `chrome-sandbox` or user namespaces, else `--no-sandbox` |
| State | Electron user data | `$XDG_CONFIG_HOME/open-ghost-desktop` |
| Offline helpers | `deps/`, `freebuff/` | `deps/` via `scripts/fetch-deps.mjs`; Tor from `PATH`; `freebuff/` is Windows-only |
| Reset engine | Full WARP rotation and reset flow | Source included; WARP rotation, firewall and autostart are Windows-only |
