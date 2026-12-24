# Open Ghost

Open Ghost is a Windows desktop coding workspace built on Electron and the
OpenCode engine. It keeps the terminal, sessions, tools and document previews,
adds automatic recovery from usage limits, and ships a clean Open Ghost
interface.

## Download

Builds are attached to
[GitHub Releases](https://github.com/RetxMoodz/open-ghost/releases/latest).

| Artifact | Use |
| --- | --- |
| `openghost-setup.exe` | Windows x64 installer (per-user, no admin rights needed) |
| `openghost-2027.2.21.21-v2-beta-win-x64.zip` | Portable Windows x64 tree; extract and run `openghost.exe` |
| `SHA256SUMS.txt` | SHA-256 checksums for both downloads |

The binaries are unsigned, so SmartScreen may show a publisher prompt on first
launch. Compare the file's SHA-256 with `SHA256SUMS.txt` before running it.

## Features

- **Automatic limit reset** - on a usage limit, rotate the Cloudflare WARP
  identity, clear the local limit records, restart the app, and resume the
  affected chats.
- **Auto-rotate** - watches the app log and UI for the limit notice and runs
  the reset without a click.
- **Reset limit** - runs the same reset on demand from the toolbar.
- **Auto JB** - replaces the active workspace `AGENTS.md` with editable Open
  Ghost instructions served at `/_openghostapp/abliterated`.
- **WARP ownership** - Cloudflare WARP stays in WireGuard tunnel mode with an
  IPv6 egress lane proxy (`127.0.0.1:31987`, fallbacks `31988` and `31989`).
  WARP rotates only on a limit hit or Reset limit; the egress bridge is
  read-only for WARP.
- **Interface** - OPEN GHOST X-tile hero, Reset limit / Auto-rotate / Auto JB
  toolbar, footer credit (`dev · ret`, version, Appearance), and Open Ghost
  icons and title.

## Layout

```
src/desktop/        Electron app source: main bundle, Open Ghost reset engine,
                    preload, renderer and toolbar
packaging/          egress bridge (read-only WARP), Electron default app,
                    stock-engine service shim
launcher/           native Windows C launcher and Linux shell launcher
scripts/            build, verify, patch, package and test scripts
installer/          Inno Setup script and Linux desktop installer assets
docs/               architecture, build, release and troubleshooting guides
app/                staged runtime (git-ignored; not required for a text checkout)
```

`src/desktop` is the source of truth for the desktop app. The runtime tree
(`app/`) holds Electron, the compiled engine binary and npm dependencies. It is
distributed through Releases because several binaries exceed GitHub's 100 MB
file limit.

## Build from source

Requirements: Windows 10/11 x64, Node.js 22 or newer, PowerShell 5.1 or newer,
and Inno Setup 6 for the installer.

1. Download the portable release zip and extract it into `app/` so that
   `app/desktop-pkg/package.json` exists.
2. Run the build from the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build.ps1
```

The script stages `src/desktop` over `app/desktop-pkg`, applies the Open Ghost
patch, rebuilds the default app and launcher, verifies the tree, builds the
installer, and packages the portable zip. Pass `-SkipInstaller` or
`-SkipArchive` to stop earlier.

Linux build and packaging instructions are in
[`docs/BUILDING-LINUX.md`](docs/BUILDING-LINUX.md). The automatic reset engine
and WARP rotation are Windows-only.

## Verification

```powershell
node scripts\apply-openghost-patch.mjs src\desktop --check --json
node scripts\check-repo.mjs
node scripts\test-egress-bridge.mjs
node scripts\test-service-shim.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify.ps1
```

`verify.ps1` checks bundle parity, disabled activation handlers, engine
integrity, renderer route coverage, WARP ownership, required runtime files and
the reset-engine markers. `test-egress-bridge.mjs` covers routes, usage
budgets, SSE proxying and read-only WARP behavior; `test-service-shim.mjs`
covers the stock-engine service shim.

## Credits

- [OpenCode](https://github.com/anomalyco/opencode) - engine and CLI foundation (MIT)
- [Electron](https://github.com/electron/electron) - desktop runtime (MIT)
- [freebuff](https://github.com/CodebuffAI/freebuff) - auxiliary coding engine (Apache-2.0)
- [ripgrep](https://github.com/BurntSushi/ripgrep) - code search (MIT OR Unlicense)
- [tree-sitter](https://github.com/tree-sitter/tree-sitter) - parsing runtime (MIT)
- [Tor](https://www.torproject.org) - Tor client bundled for the Tor egress method (BSD-3-Clause)
- [WireProxy](https://github.com/windtf/wireproxy) - userspace WireGuard proxy (ISC)
- [curl-impersonate](https://github.com/lexiforest/curl-impersonate) - TLS-fingerprint-preserving HTTP client (MIT)
- [Bun](https://github.com/oven-sh/bun) - runtime compiled into the engine binaries (MIT)

The full component, dependency and license list is in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Open Ghost is an independent
project and is not affiliated with or endorsed by OpenCode, Electron,
Cloudflare, or the other upstream projects.

## License

MIT. See [`LICENSE`](LICENSE).
