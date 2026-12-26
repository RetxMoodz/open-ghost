# IP Rotation Guide

Open Ghost keeps the reset flow in one place: the main-process reset engine
(`src/desktop/out/main/open-ghost-engine.js`). Cloudflare WARP is the only
network identity used by that flow. The engine prefers WireGuard tunnel mode
and also supports the WARP client's Local proxy mode; it never forces proxy
mode over a tunnel user. It is rotated only when a usage limit is hit or when
**Reset limit** is pressed.

## Boot sequence

The desktop main bundle imports `ogBoot()` from the reset engine and calls it
during `app.whenReady()`. Unless `OPENCODE_DESKTOP_TEST_ROOT` is set, `ogBoot()`:

1. disables the bundled CLI's own egress/WARP manager by writing
   `openghost-egress.json` with `enabled: false` and `mode: "direct"`;
2. registers the reset and toolbar IPC handlers (`opencode:reset-limit`,
   `opencode:infinite-rotate`, `opencode:infinite-clean`,
   `opencode:infinite-set-auto`, `opencode:restart-app`,
   `opencode:reload-window`, `open-ghost:backend`);
3. keeps the user's WARP mode: in tunnel mode it sets WireGuard
   (`tunnel protocol set WireGuard`, or lowercase `wireguard` on older
   clients); in Local proxy mode it switches the tunnel protocol to MASQUE
   (Local proxy mode rejects WireGuard) and keeps the proxy port; both modes
   then connect;
4. starts the loopback egress lane proxy before the background service spawns
   and mirrors the live port into `~/.config/opencode/service.json`;
5. installs the outbound leak-guard firewall rule and the autostart entry;
6. starts the keeper and log-guard timers and schedules the stuck-session
   rescue and resume passes.

Under `OPENCODE_DESKTOP_TEST_ROOT`, `ogBoot()` registers handlers and returns
without touching WARP, autostart, firewall rules, temp caches or the live CLI
process.

## WARP rotation (`_ouiRotateWarp`)

The engine never switches WARP to local proxy mode when the user chose a
tunnel mode; if Local proxy mode was selected, rotation keeps it in that mode.
A rotation:

1. confirms WARP is in `Connected` state, restores the user's chosen mode and
   protocol, and reconnects;
2. captures a baseline egress trace through the active lane that must show
   `warp=on`;
3. remembers the current IPv6 `/64` and exit address in the rotation blacklist;
4. **primary path:** disconnects, runs `registration delete` then
   `registration new` (or `register`), reconnects, and polls the trace until
   the exit IPv6 `/64` and address are new and `warp=on` (up to two attempts);
5. **fallback path:** runs `tunnel rotate-keys` (up to two attempts) and
   polls for a new identity;
6. on failure, reconnects WARP so the CLI is not stranded without a route,
   and returns `ip_unchanged`.

Successful rotations record `hops`, `current`, `lastHop` and the previous
identity in `infinite-state.json` under the app's user-data directory.

## Egress lane

- A loopback HTTP CONNECT proxy listens on `127.0.0.1:31987`, then `31988`,
  `31989`, then an ephemeral port. It starts even while WARP is connecting,
  disconnected or in Local proxy mode, so the CLI never inherits a dead port.
- In WARP tunnel mode, outbound connections are dialled from the WARP
  tunnel's own IPv6 address so provider requests leave from a different `/64`
  after a rotation.
- In WARP Local proxy mode (port 40000 by default), the lane chains CONNECT
  requests through the client's loopback proxy so traffic still exits through
  WARP with `warp=on`.
- If WARP is unavailable, the lane falls back to a direct connection instead
  of failing with `ECONNREFUSED`.
- `_ouiServiceJson()` writes `HTTPS_PROXY`, `https_proxy`, `HTTP_PROXY`,
  `http_proxy`, `ALL_PROXY`, `all_proxy` and `NO_PROXY` into
  `~/.config/opencode/service.json` so the CLI and its plugins inherit the
  live lane. On exit, the engine removes its still-current proxy entries and
  any legacy loopback proxy entries from 31987-31989 so a previous app's stale
  port cannot break fresh installs.
- The outbound firewall rule `OpenGhost-LeakGuard-CLI` blocks `opencode-cli.exe`
  from reaching public address ranges while leaving loopback and private
  ranges open, forcing CLI traffic through the lane. Creating the rule needs
  one admin consent; the app prompts through UAC once.
- The keeper reconnects WARP if it drops, rebinds the lane when the WARP IPv6
  address changes, and refreshes `service.json`.

## Reset limit (`executeResetLimit`)

The manual button and the automatic guard call the same reset routine:

1. stops `opencode-cli.exe` (skipped under a test root);
2. purges limit, upsell and quota keys from `drafts.sqlite` in user data;
3. cleans `opencode-local.db` (or `opencode.db`): pending/failed limit events,
   stored `provider.free-limit` errors and limit-error messages, rewriting
   affected sessions to idle/succeeded without deleting chat history;
4. writes a fresh `.updaterId`;
5. clears stale `service.json` state and temp caches;
6. queues the chat that hit the limit plus the active chat passed by the
   toolbar in `open-ghost-resume.json`;
7. restarts the app (the clean IPC handler relaunches itself when a chat was
   queued, so a reset can no longer rotate + clean without restarting); on
   the next start `_ouiAutoResume()` waits for the local backend, posts
   `{"text":"continue"}` to `/api/session/<id>/prompt` (the engine's top-level
   prompt body), and falls back to `opencode-cli run --session <id> continue`
   only when that fails.
   Decisions are recorded in `open-ghost-auto-continue.log` in user data.
   The pass skips any queued chat that already has a newer user message than
   the queue timestamp, so a chat or a double launch is never continued twice.
   The cleanup waits briefly for the CLI to exit, then retries opening the core
   SQLite database with a busy timeout, so a locked database no longer aborts
   the reset after the CLI has been stopped.

## Auto-rotate guards

- The log guard tails `opencode-local.log` (fallback `opencode.log`) under
  `opencode/log/` and starts watching at the current end of the file, so a
  relaunch never replays errors that were already handled. Only `ERROR` lines
  for the main session drain (`Failed to drain Session`) carrying an actual
  free-limit failure (`FreeUsageLimitError`, `Free usage limit reached`,
  `provider.free-limit`, `freeUsageExceeded`) count; prompts, tool output,
  info chatter and background title/summary failures that merely mention a
  limit are ignored.
- The renderer toolbar no longer infers a limit from DOM text; auto-rotate is
  driven only by the log guard.
- Auto-rotate is skipped while busy, within 45 seconds of the last automatic
  limit action, and within 120 seconds of the last WARP hop or automatic reset
  recorded in `infinite-state.json` (so the cooldown survives relaunches). It
  respects `auto: false` in `infinite-state.json`, which the toolbar toggles
  through `opencode:infinite-set-auto`.
- Failed automatic rotations retry after 90 seconds, up to two times.

## Egress bridge (`packaging/egress-bridge.mjs`)

The bridge runs in front of the CLI service and answers `/_openghostapp/*`
(translated to the engine wire prefix where needed). For WARP it is strictly
read-only:

- `POST /_openghostapp/egress/rotate` (and `/egress/rotate`) never rotates. It
  returns `{ ok: false, result: { ok: false, detail: "Rotation is handled by the
  Open Ghost Reset limit control" } }` and records the refused entry in
  `state.lastRotation`.
- `POST /_openghostapp/egress/warp` allows only `action: "status"` and
  `action: "version"`. Every other action returns `ok: false` with
  `"WARP is managed by the Open Ghost reset engine (Reset limit / Auto-rotate)."`.
- The bridge contains no WARP mutators (no mode, proxy, connect, disconnect,
  protocol, tunnel, registration or rotate-keys commands).
- The renderer's Network Shield pill is hidden; WARP state is shown through the
  reset controls and status routes.

## Diagnostic helper

`scripts/rotate-ip.ps1` follows the same tunnel-mode rules:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\rotate-ip.ps1 -Method status
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\rotate-ip.ps1 -Method fix-warp
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\rotate-ip.ps1 -Method warp
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\rotate-ip.ps1 -Method warp-new
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\rotate-ip.ps1 -Method warp-flip
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\rotate-ip.ps1 -Method tor
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\rotate-ip.ps1 -Method auto
```

`fix-warp` puts WARP on WireGuard and reconnects (never proxy mode). `warp`,
`warp-new` and `warp-flip` run tunnel-mode rotation paths.

## Verification

```powershell
node scripts\test-egress-bridge.mjs
node scripts\test-service-shim.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify.ps1
```

`verify.ps1` includes a **WARP rotation ownership** section: the bridge must
contain no WARP mutators, must defer to the reset engine, the engine must
carry the full reset flow, and it must support tunnel, Local proxy and direct
fallback egress while respecting the user's selected WARP mode.
