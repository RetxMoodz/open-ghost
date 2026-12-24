# Standalone Backend and Multi-CLI Proxy

The egress bridge (`packaging/egress-bridge.mjs`) can run on its own under
Node.js 22 or newer, without Electron, the renderer bundle or a local
`opencode-cli`. Point it at any HTTP/HTTPS upstream with an API key and auth
style, or wrap a local CLI server while routing outbound traffic through the
active egress transport.

## Running without Electron

```bash
node scripts/openghost-backend.mjs start \
  --upstream https://api.anthropic.com \
  --auth x-api-key \
  --api-key "$ANTHROPIC_API_KEY" \
  --port 4318
```

Or use a built-in CLI preset:

```bash
node scripts/openghost-backend.mjs presets
node scripts/openghost-backend.mjs start --preset codex --api-key "$OPENAI_API_KEY" --port 4318
```

Presets cover `claude-code`, `codex`, `gemini`, `openrouter`, `opencode` and
`custom`. Other options include `--host`, `--port`, `--config`, `--profile`,
`--server-key`, `--state`, `--engine`, `--engine-args`, `--header`,
`--auth-header`, `--auth-user` and `--no-lock`.

## Multi-profile configuration

```bash
node scripts/openghost-backend.mjs init --out ./openghost-backend.json
node scripts/openghost-backend.mjs start --config ./openghost-backend.json
```

Values starting with `$` (such as `$ANTHROPIC_API_KEY` or
`$OPENGHOST_BACKEND_SERVER_KEY`) are read from the environment at startup, so
secrets do not need to be written to the file.

One backend process serves the `defaultProfile` at the root and named profiles
under `/p/<profile>/...`. To print client environment variables for a profile:

```bash
eval "$(node scripts/openghost-backend.mjs env --config ./openghost-backend.json --profile claude-code --url http://127.0.0.1:4318 --prefix)"
```

## Local engine mode

With `--engine <path>` (and optional `--engine-args`), the backend spawns the
local CLI server instead of proxying to a remote host. When an egress proxy is
active (WARP, Tor, WireGuard via WireProxy, SSH tunnel or a proxy pool entry),
the backend injects `HTTP_PROXY`, `HTTPS_PROXY` and `ALL_PROXY` into the
spawned process environment.

## Control routes and inbound authentication

- `GET /health` reports backend mode, active profile, configured profile names
  and egress status.
- `GET /egress`, `POST /egress/config`, `POST /egress/probe` and the other
  egress routes work under both `/egress/*` and the desktop
  `/_openghostapp/egress*` prefix.
- `POST /egress/rotate` does not rotate WARP; the bridge is read-only for WARP
  and returns a refusal pointing to the desktop reset engine's Reset limit
  control.
- `--server-key <key>` (or `OPENGHOST_BACKEND_SERVER_KEY`) requires clients to
  present the key via `Authorization: Bearer`, `x-api-key`, `x-goog-api-key`
  or `x-openghost-key`.

## Exporting a standalone directory

```bash
node scripts/openghost-backend.mjs export --out ~/openghost-backend
```

This writes a self-contained Node.js backend package without the Electron
shell, installers or renderer.
