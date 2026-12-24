# Patching the Desktop Bundle

The desktop main bundle carries a startup license guard and version-locked
`2027.x` branches from the upstream build. Open Ghost disables those branches
with a deterministic, idempotent patch so the app boots straight into the
workspace.

Run it with:

```powershell
node scripts\apply-openghost-patch.mjs app
node scripts\apply-openghost-patch.mjs src\desktop --check
```

The script accepts a target directory (`app/`, `src/desktop`, or a path to
`desktop-pkg/out/main/index.js`). `--dry-run` prints the planned change set and
resulting SHA-256; `--json` makes output machine-readable. `--check` exits
non-zero when the bundle still needs patching.

## Anchors and replacements

### 1. Menu guard removed

Original anchor (occurs once):

```js
if(!v.getVersion().startsWith(`2027.`))return;
```

It sat inside the menu registration function and limited the full application
menu to version strings starting with `2027.`. Removed so the full menu is
always registered.

### 2. Startup license guard disabled

Original anchor (occurs once):

```js
async function Wt(e={}){if(v.getVersion().startsWith(`2027.`)||!Fe())return;
```

`Wt()` runs during `app.whenReady()` before the main window is served. In the
upstream bundle it checked a cached license, opened the activation dialog and
could quit the app.

Replacement:

```js
async function Wt(e={}){return;/* openghost: no license gate */}
```

The function returns before any status check, dialog, heartbeat or quit path.
Its remaining body is unreachable dead code.

### 3. Remaining `2027.x` version marks folded to constants

After steps 1 and 2, three occurrences of
`v.getVersion().startsWith(\`2027.\`)` remain:

| Location | Original branch | Patched result |
| --- | --- | --- |
| `sn()` | Skip license IPC handler registration for `2027.` versions | Always skip registration (`!0`) |
| Update check | Select the private update path for `2027.` versions | Always take that branch (`!0`) |
| Installer run flags | Add `/NORESTART` for `2027.` versions | Always add the flags (`=!0`) |

All three become constant `true`, so behavior no longer depends on the version
string.

## Post-conditions asserted by the patcher and verifier

- `async function Wt(e={}){return;` is present.
- `async function Wt(e={}){if(` is absent (guard body unreachable).
- `v.getVersion().startsWith(\`2027.\`)` is absent.
- The `openghost: no license gate` marker is present.
- `app` and `src` main bundles have identical SHA-256.

## Intentionally left alone

- **Dormant licensing class.** Its methods (activation, status, token
  verification, cache crypto) remain in the bundle as unreachable dead code.
  Removing them would mean rewriting minified chunks and risks breaking
  unrelated bindings. No runtime path calls them once the guard returns early
  and license handler registration is skipped.
- **Preload license bridge.** Methods such as
  `window.electron.openghost.licenseStatus()` still exist in
  `out/preload/index.cjs`; invoking them rejects because no handler is
  registered, which the renderer already treats as "no license service".
- **Unrelated updater, theme and engine paths.**

The bundle is Rolldown output. A future refactor could replace it with
TypeScript sources and rebuild without the dormant licensing module; until
then the patch is the supported, verifiable route.
