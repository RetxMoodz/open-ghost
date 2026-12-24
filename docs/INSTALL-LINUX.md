# Installing on Linux

Two supported paths: the portable tarball from Releases, or the installer
script against a tree you built from source.

## From the tarball

```bash
mkdir -p ~/.local/lib ~/.local/bin
tar -xzf openghost-2027.2.21.21-v2-beta-linux-x64.tar.gz -C ~/.local/lib/openghost
ln -sfn ../lib/openghost/openghost ~/.local/bin/openghost
~/.local/bin/openghost
```

The tarball contains the runtime tree, not the installer script. To install
menu entries, icons and desktop metadata from a source checkout, use the
installer below, or install the desktop files manually:

```bash
install -Dm644 installer/linux/ai.openghost.desktop ~/.local/share/applications/ai.openghost.desktop
install -Dm644 installer/linux/ai.openghost.desktop.metainfo.xml ~/.local/share/metainfo/ai.openghost.desktop.metainfo.xml
install -Dm644 ~/.local/lib/openghost/desktop-pkg/resources/icons/128x128.png \
    ~/.local/share/icons/hicolor/128x128/apps/ai.openghost.desktop.png
update-desktop-database ~/.local/share/applications
```

## From a source build

```bash
bash scripts/build-linux.sh
bash installer/linux/install.sh --from build/linux/openghost
```

See [`BUILDING-LINUX.md`](BUILDING-LINUX.md) for prerequisites, flags and
engine resolution.

## Package installs

```bash
sudo apt install ./openghost-2027.2.21.21-v2-beta-linux-x64.deb
chmod +x openghost-2027.2.21.21-v2-beta-linux-x64.AppImage
./openghost-2027.2.21.21-v2-beta-linux-x64.AppImage
```

The `.deb` installs to `/opt/openghost` with `/usr/bin/openghost` as the entry
point. The AppImage needs `libfuse2` (Ubuntu 24.04: `sudo apt install libfuse2t64`).

## Where state lives

| Path | Content |
| --- | --- |
| `~/.config/open-ghost-desktop` | Electron user data: settings, window state, session index |
| `~/.cache/open-ghost-desktop` | Chromium and GPU caches |
| `~/.config/opencode` | CLI configuration and bridge state (`openghost-egress.json`) |
| `~/.local/state/opencode` | `service.json` and engine logs |

No credential is sent to a license server; there is no activation file.

## Uninstall

```bash
bash installer/linux/install.sh --uninstall
rm -rf ~/.config/open-ghost-desktop ~/.cache/open-ghost-desktop
```

For a package install: `sudo apt remove openghost`.

## Requirements and limits

- glibc distro, x64 or arm64
- a working GPU stack or software rendering (`OPENGHOST_DISABLE_GPU=1`)
- X11 or Wayland (Wayland is detected from `XDG_SESSION_TYPE`)
- `libfuse2` only for the AppImage
- Tor is expected from the distro package (`tor` on `PATH`) or placed in
  `deps/tor/`; WireProxy and curl-impersonate are fetched by
  `scripts/fetch-deps.mjs`
- `freebuff/` is Windows-only
- auto-update is not wired for Linux; replace the tree to upgrade
- automatic limit reset through Cloudflare WARP is Windows-only

## Engine binary

The engine (`resources/opencode-cli`) is resolved during build or install from
`vendor/`, npm (`opencode-linux-<arch>`) or the OpenCode GitHub release. If it
is missing after an upgrade the window opens but sessions fail with
`spawn ... ENOENT`. Fix it in place:

```bash
node scripts/fetch-engine.mjs --target ~/.local/lib/openghost/desktop-pkg/resources
```

The launcher can also seed the engine from an `opencode` binary on `PATH`.
