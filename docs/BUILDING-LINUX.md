# Building on Linux

Open Ghost can be staged, packaged and installed as a portable Electron tree
from source on Linux. The Windows reset engine is included but its WARP
rotation, firewall rule, scheduled-task cleanup and autostart logic are
Windows-only; on Linux the app builds and runs, but automatic limit reset does
not rotate WARP.

## Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| Linux | x64 or arm64, glibc distro | runtime and build |
| Node.js | 22 or newer | staging, patch, checks, dependencies |
| npm | bundled with Node | production `node_modules` |
| `tar`, `gzip` | any | staging and packaging |
| `curl`, `unzip` (or `python3`) | any | fetching Electron |
| `sha256sum` | coreutils | checksums |
| build tools (`gcc`, `make`, `python3`) | distro packages | native modules |
| `dpkg-deb` | optional | `--deb` artifact |
| `appimagetool` | optional | `--appimage` artifact |
| `appstreamcli` | optional | AppStream validation in verify |

On Debian/Ubuntu:

```bash
sudo apt-get install -y build-essential python3 curl unzip tar gzip coreutils dpkg-dev appstream
```

On Fedora:

```bash
sudo dnf install -y gcc gcc-c++ make python3 curl unzip tar gzip coreutils dpkg appstream
```

## Build

Run from the repository root.

```bash
bash scripts/build-linux.sh
```

The script:

1. stages `src/desktop` into `build/linux/openghost/desktop-pkg`;
2. unpacks Electron 44.9.1 (`electron-v44.9.1-linux-<arch>.zip`) into
   `build/linux/openghost/electron`, cached in `vendor/electron/`;
3. installs production dependencies and fetches optional helper binaries
   (WireProxy, curl-impersonate) into `deps/`;
4. resolves a Linux engine into `desktop-pkg/resources/opencode-cli` and
   writes its `.hash` and `.version`;
5. installs the `launcher/linux/openghost` launcher;
6. applies the Open Ghost patch and runs `scripts/verify-linux.sh`.

Options:

```bash
bash scripts/build-linux.sh --arch arm64
bash scripts/build-linux.sh --out build/linux/dev
bash scripts/build-linux.sh --skip-electron
bash scripts/build-linux.sh --skip-deps
bash scripts/build-linux.sh --skip-helpers
bash scripts/build-linux.sh --skip-engine
bash scripts/build-linux.sh --skip-patch --skip-verify
bash scripts/build-linux.sh --engine-from /path/to/opencode
```

Environment variables:

| Variable | Effect |
| --- | --- |
| `OPENGHOST_ELECTRON_CACHE` | directory holding the Electron zip (default `vendor/electron`) |
| `OPENGHOST_ELECTRON_MIRROR` | base URL for the Electron download |
| `OPENGHOST_SKIP_DOWNLOAD=1` | fail instead of downloading when the zip is not cached |

### Run the staged tree

```bash
./build/linux/openghost/openghost
```

The launcher selects a sandbox mode, uses Wayland when `XDG_SESSION_TYPE=wayland`,
and adds `--disable-dev-shm-usage` when `/dev/shm` is small. Overrides:

| Variable | Effect |
| --- | --- |
| `OPENGHOST_NO_SANDBOX=1` | always pass `--no-sandbox` |
| `OPENGHOST_DISABLE_GPU=1` | pass `--disable-gpu` |
| `OPENGHOST_OZONE_PLATFORM=wayland\|x11\|auto` | pin the display backend |
| `OPENGHOST_ELECTRON=/path/to/electron` | use another Electron binary |

### Install without root

```bash
bash installer/linux/install.sh --from build/linux/openghost
```

Installs under `~/.local` (or `/usr/local` with `--system`):

```
~/.local/lib/openghost/                  portable tree
~/.local/bin/openghost -> ../lib/openghost/openghost
~/.local/share/applications/ai.openghost.desktop
~/.local/share/metainfo/ai.openghost.desktop.metainfo.xml
~/.local/share/icons/hicolor/{32,64,128,256}x.../apps/ai.openghost.desktop.png
```

`--no-desktop` skips menu entries and icons; `--uninstall` removes installed
files while keeping user state.

### Package release artifacts

```bash
bash scripts/package-release-linux.sh
bash scripts/package-release-linux.sh --deb --appimage
```

Outputs in `release/`:

```
openghost-2027.2.21.21-v2-beta-linux-x64.tar.gz
openghost-2027.2.21.21-v2-beta-linux-x64.deb        (with --deb)
openghost-2027.2.21.21-v2-beta-linux-x64.AppImage   (with --appimage)
SHA256SUMS.txt                                      (merged)
```

## Engine binary

The Electron shell expects `<app>/resources/opencode-cli` and its
`.version`/`.hash` files. `scripts/fetch-engine.mjs` resolves the engine from:

1. `--engine-from <file>` or `--from <file>`;
2. `vendor/opencode-cli-linux-<arch>`, then `vendor/opencode-cli`;
3. the npm package `opencode-linux-<arch>`;
4. the `sst/opencode` GitHub release asset.

The fallback engine may not implement `serve --service`. In that case
`scripts/apply-openghost-patch.mjs` installs `packaging/stock-engine-service.js`
in place of the service client. The shim starts a plain
`serve --hostname 127.0.0.1 --port 0`, reads the URL from stdout and records
it in `service.json`. If the engine accepts `--service`, the original client is
kept untouched. `node scripts/test-service-shim.mjs` covers detection and
start/stop behavior, and `scripts/verify-linux.sh` asserts the pairing.

## Helper binaries

`scripts/fetch-deps.mjs` downloads optional helpers into `deps/`:

- WireProxy (`pufferffish/wireproxy` releases) for WireGuard egress;
- curl-impersonate (`lexiforest/curl-impersonate` releases) for
  TLS-fingerprint-preserving probes.

Tor is not downloaded by the script; install the distro `tor` package or pass
a binary with `--tor /usr/bin/tor`. Missing helpers are non-fatal; the egress
bridge falls back to `PATH` and reports what is available.

## Native modules

`@lydell/node-pty` and `ffi-rs` are native modules compiled during the
dependency install. After an Electron upgrade, remove
`build/linux/openghost/desktop-pkg/node_modules` and rebuild. If `node-pty`
fails to compile, install `make`, `g++` and `python3` and retry.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Electron archive not cached` | unset `OPENGHOST_SKIP_DOWNLOAD` or place the zip in `vendor/electron/` |
| `curl: (22) 404` | check `--electron-version` or set `OPENGHOST_ELECTRON_MIRROR` |
| `unzip: command not found` | install `unzip` (or `python3`, used as fallback) |
| SUID sandbox helper error | `sudo chown root:root electron/chrome-sandbox && sudo chmod 4755 electron/chrome-sandbox`, or set `OPENGHOST_NO_SANDBOX=1` |
| Blank window on older drivers | `OPENGHOST_DISABLE_GPU=1 ./openghost` |
| No title bar on Wayland | `OPENGHOST_OZONE_PLATFORM=x11 ./openghost` |
| `libfuse.so.2` missing for AppImage | install `libfuse2t64` (Ubuntu 24.04) or use the tarball |
| `Server process exited with code 1` | engine lacks `--service`; re-run `node scripts/apply-openghost-patch.mjs build/linux/openghost`, then `bash scripts/verify-linux.sh --app build/linux/openghost` |
| Launcher prints `application directory not found` | run the staged `build/linux/openghost/openghost`, not a copied launcher |
