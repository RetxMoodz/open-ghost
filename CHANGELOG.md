# Changelog

All notable changes to Open Ghost are documented here. Release files follow
the version in `app/VERSION`.

## [Unreleased]

### Fixed

- Auto-continue now resumes the chat that actually hit the limit (or the chat
  open in the toolbar when Reset was pressed) instead of a stale scan match.
  The reset queues the active session, guarantees an app relaunch after every
  clean, posts `{"text":"continue"}` to the restarted local backend
  (waiting for it to come up, with the CLI `run --session` command kept only
  as a fallback), and writes every decision to `open-ghost-auto-continue.log`
  in user data.
- Auto-rotate no longer fires from ordinary chat/tool text or replays old log
  errors after a relaunch. The log guard only accepts `ERROR` lines where the
  main session drain failed with a real free-limit error, starts at the
  current end of the log, and enforces a 120-second cooldown persisted in
  `infinite-state.json`; the renderer DOM limit observer was removed.

## [2027.2.21.21-v2-beta] - 2026-12-21

### Added

- Windows x64 desktop workspace on Electron 44.9.1 and the OpenCode engine,
  with terminal/PTY, sessions, document previews and updater support.
- Always-on limit reset engine (`src/desktop/out/main/open-ghost-engine.js`):
  Cloudflare WARP identity rotation in WireGuard tunnel mode, IPv6 egress lane
  proxy (`127.0.0.1:31987`, fallbacks `31988`, `31989`), local limit-record and
  blocked-message cleanup, resume queue with automatic chat continue,
  app auto-restart, `service.json` mirror, leak-guard firewall rule, autostart
  entry and legacy task retirement.
- Renderer toolbar (`src/desktop/out/renderer/infinite-toolbar.js`) with
  Reset limit, Auto-rotate and Auto JB controls, log and UI limit detection,
  editable Auto JB instructions, OPEN GHOST X-tile hero banner and the
  `dev · ret` footer credit.
- Egress bridge (`packaging/egress-bridge.mjs`) answering
  `/_openghostapp/egress*` and `/_openghostapp/usage*`, translating other
  `/_openghostapp/*` requests to the engine wire prefix, proxying SSE, keeping
  a per-state lock file, and enforcing optional local usage budgets.
- Read-only WARP handling in the bridge: status and version queries only;
  rotation and WARP mutation requests are refused and owned by the reset
  engine.
- Stock-engine service shim (`packaging/stock-engine-service.js`) for CLI
  builds that do not implement `serve --service`.
- Native Win32 launcher (`launcher/windows/openghost.c`), Inno Setup installer,
  portable zip and `SHA256SUMS.txt`.
- Linux build, verify, packaging and installer scripts with desktop entry and
  AppStream metadata.
- GitHub Actions workflows for Windows source checks and Linux build/package.
- Offline single-file `Import-OpenCode-Chats.bat`: merges OpenCode projects,
  sessions and messages into Open Ghost's database with a backup and
  verification pass, and reports the shared skills/config folder. Works with
  Node.js 22.5+ or Open Ghost's bundled Electron runtime; no network access.

### Fixed

- Fresh installs no longer fail with `ECONNREFUSED` / `127.0.0.1:31987`
  retries when `~/.config/opencode/service.json` carries a stale loopback
  proxy from an earlier run. The reset engine now starts its loopback egress
  proxy before the background service spawns, keeps it alive in WARP Local
  proxy mode (port 40000), tunnel mode and direct fallback, routes rotation
  traces through the same lane, preserves the user's WARP mode, and removes
  its own live `service.json` proxy entry on exit.
- WARP Local proxy mode now switches the tunnel protocol to MASQUE before
  connecting (proxy mode rejects WireGuard), so Open Ghost's traffic stays
  in the WARP proxy while other apps keep the real network path.
- Task Manager and process listings now show Open Ghost for every runtime
  process. `scripts/set-electron-metadata.ps1` sets the RT_VERSION strings on
  `electron.exe` to Open Ghost (`FileDescription`, `ProductName`,
  `CompanyName`, `InternalName`, `OriginalFilename`) while keeping the
  Electron version and other resources; the build runs it with the icon step.
- Windows pinned-taskbar icon now shows the Open Ghost ghost instead of
  Electron's generic `AC` icon. `scripts/set-electron-icon.ps1` rewrites
  `electron.exe` icon resources and the build runs it before packaging.
- Electron 44 default app resolved explicit app paths, preventing the launcher
  handoff from looping: `packaging/default-app/index.js` keeps the stock
  Electron CLI contract and only hands off when no app target is given.
- Egress requests failed with `HTTP 404` when renderer routes used a stale
  prefix; the renderer now calls `/_openghostapp/*` only, with origin retry.
- Rotation responses with missing `result` or `capabilities` no longer throw
  in renderer guards.
- Bridge startup no longer forks Electron processes when `ELECTRON_RUN_AS_NODE`
  is ignored; it runs in `resources/bridge-app/` with a `bridge.json` lock.

### Removed

- Startup license gate, license IPC handler registration and version-locked
  `2027.x` branches are disabled in the desktop bundle; the licensing class
  remains only as unreachable dead code.
- Unused repository media assets.
