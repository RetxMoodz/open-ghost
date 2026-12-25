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

## Requirements

- Windows 10 or Windows 11, x64.
- An internet connection for model requests and updates.
- A model provider account or API key, configured in the app.
- **Cloudflare WARP for automatic limit reset.** The WARP desktop client is not
  bundled with Open Ghost. Install it from
  [Cloudflare's WARP download page](https://one.one.one.one/), launch it once and
  connect it. Without WARP the workspace still opens and runs normally, but
  **Reset limit** and **Auto-rotate** cannot change the network identity.

No Node.js or separate runtime is needed for the released installer or
portable archive.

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

## Usage after installing

1. **Set up Cloudflare WARP first.** Install the Cloudflare WARP desktop
   client, open it, and connect. Leave it connected while using Open Ghost.
   Open Ghost switches WARP to WireGuard tunnel mode itself; do not set WARP
   to local proxy mode.
2. **Start Open Ghost.** Run the Start Menu / Desktop shortcut from the
   installer, or extract the portable zip and run `openghost.exe` inside the
   extracted folder. Keep the folder layout intact.
3. **Allow the one-time firewall prompt.** On the first reset, Windows asks for
   administrator consent to add the outbound leak-guard rule
   (`OpenGhost-LeakGuard-CLI`) for the CLI. Approve it once so CLI traffic is
   forced through the egress lane.
4. **Open a project and model.** Choose or open your workspace folder, select
   a model/provider in the app, and add your API key in settings. Start a
   session and prompt normally.
5. **Use the toolbar when needed.** `Reset limit` runs a reset on demand;
   `Auto-rotate` (on by default) triggers resets automatically when a usage
   limit notice appears; `Auto JB` toggles the workspace instruction override.
6. **Let Auto-rotate handle limits.** When a limit is hit, Open Ghost rotates
   WARP, clears the local limit records, restarts the app, and resumes the
   affected chats. You can keep working after the restart. To stop automatic
   resets, click `Auto-rotate` in the toolbar.
7. **Uninstall.** Use Windows Settings > Apps for the installer, or delete the
   extracted folder for the portable build. User data is kept separately under
   `%APPDATA%`; remove that folder as well if you want a clean wipe.

## Import OpenCode chats, skills and config

Download [`Import-OpenCode-Chats.bat`](Import-OpenCode-Chats.bat) from this
repository and double-click it. It is a single-file, offline Windows importer;
it makes no network requests.

- Copies all OpenCode chats, projects and messages from
  `%USERPROFILE%\.local\share\opencode\opencode.db` into Open Ghost's
  `opencode-local.db`.
- Keeps Open Ghost's existing sessions and is safe to run again; only missing
  records are inserted. It also syncs each session's `event_sequence` counter
  past the imported messages, so continuing an imported chat never reuses a
  sequence number and fails with `Failed query: insert into "session_message"`.
- Backs up the Open Ghost database first under
  `%USERPROFILE%\.local\share\opencode\db-backup-import-<timestamp>`.
- OpenCode and Open Ghost share the same `%USERPROFILE%\.config\opencode`
  folder. Skills in `skills\`, `agents\`, `plugins\`, `mcp\`, `memory\`,
  `opencode.json` and `AGENTS.md` are already used by both apps through that
  shared config; the importer reports what it finds there.
- Runs offline with OpenCode and Open Ghost open, using SQLite's WAL-safe
  snapshot and backup; press Ctrl+R in Open Ghost (or restart it) after the
  import to see the imported chats. If Node.js 22.5+ is unavailable, it uses
  Open Ghost's bundled Electron runtime as the offline JavaScript engine.

## Troubleshooting

| Symptom | Solution |
| --- | --- |
| `warp-cli.exe not found` or Reset limit fails immediately | Install Cloudflare WARP, launch it once and wait for it to connect. If it is installed in a custom folder, add `warp-cli.exe` to `PATH`. Then press **Reset limit** again. |
| `Rotation failed`, `ip_unchanged` or the IP did not change | Make sure WARP shows **Connected**. Press **Reset limit** again; Auto-rotate retries failed rotations after 45 seconds (up to two times). If WARP is stuck on `Connecting...` or `CF_HAPPY_EYEBALLS_MITM_FAILURE`, press **Reset limit** once more, or in a source checkout run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\rotate-ip.ps1 -Method fix-warp`. |
| Auto-rotate does not start a reset | Check that **Auto-rotate** is enabled in the toolbar. Press **Reset limit** once to confirm WARP rotation works, then restart the app. |
| Windows SmartScreen says "Unknown publisher" | Release binaries are unsigned. Compare the file SHA-256 with `SHA256SUMS.txt` from the same release, then choose **More info > Run anyway**. |
| App opens to a license or activation screen | That is an old build. Uninstall it and install the current release. |
| App does not open, closes immediately or shows a blank window | Extract the whole zip first and run `openghost.exe` from the extracted folder, not `electron.exe`. Close any existing Open Ghost window and relaunch. If it still fails, see [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md). |
| `Egress rotation failed`, `HTTP 404` or `Loading egress state...` | Reinstall the current release, or in a source checkout rebuild with `scripts\build.ps1` so the egress bridge is present. |
| Lots of background `opencode-cli` or `electron` processes | Close old instances and relaunch. Current builds serialize the bridge per state file with `bridge.json`. If processes remain, end leftover `opencode-cli.exe` / `electron.exe` processes and start Open Ghost again. |
| `ECONNREFUSED` / `127.0.0.1:31987` errors after install or WARP mode change | Update to the current build, keep Cloudflare WARP connected, then restart Open Ghost. The reset engine starts its proxy in both tunnel and Local proxy modes and cleans stale `service.json` proxy ports on exit. |
| No model response | Check your provider/model and API key in settings, and confirm the internet connection works. WARP is only required for limit reset and rotation; Local proxy mode is supported. |
| Windows UAC prompt for `OpenGhost-LeakGuard-CLI` | Approve it once. If you cancel, press **Reset limit** again to retry. |
| Forgot to enable Auto-rotate | Click **Auto-rotate** in the toolbar. The setting is saved for the next launch. |

More detail: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) and
[docs/IP-ROTATION.md](docs/IP-ROTATION.md).

## FAQ

**Do I really need Cloudflare WARP?**
Yes, for automatic limit reset and WARP rotation. Open Ghost will open and run
sessions without it, but it cannot rotate the network identity until WARP is
installed, connected and recognized. WARP is not bundled; install the
Cloudflare WARP client separately.

**Do I need a license key or activation?**
No. Open Ghost is MIT licensed and has no key, activation screen, trial timer
or license server.

**Which download should I use?**
Use `openghost-setup.exe` for Start-menu shortcuts and an uninstaller, or the
portable zip to run from any folder. Both contain the complete runtime.

**Do I need Node.js or an API key?**
No Node.js is needed for the release builds. You do need your own model
provider account or API key, configured in the app.

**How do I turn Auto-rotate off or use Auto JB?**
Click the matching button in the toolbar. Auto-rotate controls automatic
resets. Auto JB replaces the workspace `AGENTS.md` with the editable Open Ghost
instructions while enabled; turn it off to return to your workspace file.

**Where are my settings and chats?**
They stay in the local Electron user-data folder under `%APPDATA%` (with CLI
state under `~/.config/opencode`). Nothing is sent to a license server.

**Does it work on Linux or macOS?**
Linux can be built from source; see
[docs/BUILDING-LINUX.md](docs/BUILDING-LINUX.md). The automatic reset engine is
Windows-only, and there is no macOS build.

**Where do I report a bug or security issue?**
Open a GitHub issue for normal bugs. Report vulnerabilities privately through
GitHub Security Advisories; see [SECURITY.md](SECURITY.md).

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
- [Cloudflare WARP](https://one.one.one.one/) - external WARP client requirement, not bundled

The full component, dependency and license list is in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Open Ghost is an independent
project and is not affiliated with or endorsed by OpenCode, Electron,
Cloudflare, or the other projects mentioned here.

## License

MIT. See [`LICENSE`](LICENSE).
