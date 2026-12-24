# Frequently Asked Questions

## What is Open Ghost?

A Windows desktop coding workspace built on Electron and the OpenCode engine.
It bundles the engine, terminal, sessions, document previews and an Open Ghost
interface, and adds automatic recovery from usage limits.

## Do I need a license key or activation?

No. There is no key, no activation screen, no trial timer, and no license
server contact. The app opens straight into the workspace.

## Which download should I pick?

- Installer (`openghost-setup.exe`) for Start-menu integration and an
  uninstaller. It installs per-user and does not require admin rights.
- Portable zip (`openghost-2027.2.21.21-v2-beta-win-x64.zip`) to run from any
  folder. Extract it and launch `openghost.exe`.

## SmartScreen warned me. Is it safe?

Release binaries are unsigned, so SmartScreen shows a publisher prompt for a
new download. Compare the file's SHA-256 with `SHA256SUMS.txt` from the same
release. Signing is supported by the build scripts; see
[`CODE-SIGNING.md`](CODE-SIGNING.md).

## Do I need Node.js or any runtime installed?

No. Electron, the engine and runtime dependencies ship inside the runtime
tree. Cloudflare WARP is not bundled: install the Cloudflare WARP client if you
want automatic limit reset and WARP rotation.

## Do I need Cloudflare WARP?

Yes, for automatic limit reset and WARP rotation. The WARP desktop client is
not bundled. Install it from Cloudflare, launch it once and connect it, then
leave it connected while using Open Ghost. Without WARP the workspace still
opens and runs sessions, but **Reset limit** and **Auto-rotate** cannot change
the network identity.

## How does automatic limit reset work?

When Auto-rotate is enabled, the app watches its log and UI for the usage-limit
notice. On a limit hit, or when you press **Reset limit**, the reset engine
rotates the Cloudflare WARP identity, clears local limit records, restarts the
app and asks the affected chats to continue. Details are in
[`IP-ROTATION.md`](IP-ROTATION.md).

## How do I turn Auto-rotate off?

Click **Auto-rotate** in the toolbar. The setting is saved in the app and in
the reset engine state.

## What is Auto JB?

A toolbar toggle that replaces the active workspace `AGENTS.md` with editable
Open Ghost instructions while enabled. The edit button opens the instruction
editor; instructions are served through `/_openghostapp/abliterated`.

## Does it work on Linux or macOS?

Linux can be built and packaged from source with `scripts/build-linux.sh`; see
[`BUILDING-LINUX.md`](BUILDING-LINUX.md). The automatic reset engine and WARP
rotation are Windows-only. There is no macOS build.

## I cloned the repository and `app/` is missing. Why?

`app/` contains binaries over GitHub's 100 MB per-file limit, so the runtime is
published as a Release archive. Extract the portable zip into `app/` and run
`scripts/build.ps1`. See [`BUILDING.md`](BUILDING.md).

## Can I rebuild `opencode-cli.exe`?

The bundled engine is a prebuilt OpenCode CLI build. Its SHA-256 is recorded in
`resources/opencode-cli.exe.hash`. Replacing the binary is supported; refresh
the `.hash` and `.version` files to match.

## Where is my data?

Electron user data lives in the app's `userData` directory (`%APPDATA%` on
Windows, `~/.config` on Linux). Reset state files (`infinite-state.json`,
`openghost-resume.json`) live there. CLI configuration and bridge state live
under `~/.config/opencode` (or XDG equivalents). See
[`ARCHITECTURE.md`](ARCHITECTURE.md#data-and-state).

## Where do I report a bug or vulnerability?

Open a GitHub issue for normal bugs. Report security issues privately through
GitHub Security Advisories; see [`../SECURITY.md`](../SECURITY.md).
