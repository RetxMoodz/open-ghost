# Third-Party Notices

Open Ghost is built on open-source software. The project itself is MIT
licensed (see [`LICENSE`](LICENSE)); bundled components remain under their own
licenses. Full license texts ship with the runtime and with each dependency.

## Bundled runtime components

Versions are taken from the shipped runtime files.

| Component | Version / location | License | Source |
| --- | --- | --- | --- |
| Electron | 44.9.1, `app/electron/` | MIT | https://github.com/electron/electron |
| Chromium and Chromium third-party components | `app/electron/LICENSES.chromium.html` | BSD-style and other open-source licenses | https://www.chromium.org |
| OpenCode engine (`opencode-cli.exe`) | `0.0.0-local-202612110913`, `app/desktop-pkg/resources/` | MIT | https://github.com/anomalyco/opencode |
| Bun runtime | embedded in `opencode-cli.exe` and `freebuff.exe` | MIT | https://github.com/oven-sh/bun |
| freebuff (`freebuff.exe`) | `app/freebuff/` | Apache-2.0 | https://github.com/CodebuffAI/freebuff |
| ripgrep (`rg.exe`) | `app/freebuff/` | MIT OR Unlicense | https://github.com/BurntSushi/ripgrep |
| tree-sitter runtime (`tree-sitter.wasm`) | `app/freebuff/` | MIT | https://github.com/tree-sitter/tree-sitter |
| Tor (`tor.exe`) | `app/deps/tor/` | BSD-3-Clause | https://www.torproject.org |
| WireProxy (`wireproxy.exe`) | `app/deps/wireproxy/` | ISC | https://github.com/windtf/wireproxy |
| curl-impersonate (`curl-impersonate.exe`) | `app/deps/impersonate/` | MIT (lexiforest fork) and bundled component licenses | https://github.com/lexiforest/curl-impersonate |

`app/electron/LICENSE` carries the Electron MIT text.
`app/deps/impersonate/LICENSE*` carries the curl-impersonate and its bundled
component license texts.

## npm dependencies

Direct dependencies of the desktop app (`app/desktop-pkg/package.json`). Each
package and every transitive dependency keeps its own license file under
`app/desktop-pkg/node_modules/`.

| Package | Version | License |
| --- | --- | --- |
| `@lydell/node-pty` | 1.2.0-beta.12 | MIT |
| `@zip.js/zip.js` | 2.7.62 | BSD-3-Clause |
| `electron-context-menu` | 5.0.0 | MIT |
| `electron-log` | 5.4.4 | MIT |
| `electron-updater` | 6.8.9 | MIT |
| `ffi-rs` | 1.3.7 | MIT |
| `lighthouse` | 13.4.1 | Apache-2.0 |

## Bundled fonts and preview assets

The renderer bundles fonts for document previews and math rendering under
`src/desktop/out/renderer/assets/`. Each font file keeps its own copyright and
license record; for example, the Liberation and Caladea families are under the
SIL Open Font License 1.1. The bundled document-preview engines (DOCX, PPTX,
XLSX WebAssembly modules) remain under their original licenses and notices.

## Project relationship

Open Ghost is an independent distribution built on the open-source OpenCode
project (MIT) and the Electron runtime (MIT). Original copyright holders retain
all rights to their work. Open Ghost is not affiliated with or endorsed by
OpenCode, Electron, Cloudflare, or the other projects listed here. Product names
and trademarks remain the property of their respective owners.
