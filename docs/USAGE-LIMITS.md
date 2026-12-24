# Usage Limits

The egress bridge counts every prompt the renderer sends to the engine and
can refuse prompts once a local budget runs out. State lives in
`openghost-usage.json` next to `openghost-egress.json`; configuration lives
under `usage` inside `openghost-egress.json`. Everything is local: no network
calls and no account state.

## Routes

`/_openghostapp/usage*` is the public route prefix; bare `/usage*` resolves to
the same handlers.

| Route | Method | Purpose |
| --- | --- | --- |
| `/usage` | GET | Current summary, limits, per-session usage. `?session=<id>` adds that session's counters. |
| `/usage/config` | POST | Patch `usage` config keys; body is `{config:{usage:{...}}}` or `{usage:{...}}`. |
| `/usage/reset` | POST | Clear today's counters and per-session tallies. |

`GET /_openghostapp/usage` answers:

```json
{
  "ok": true,
  "config": { "usage": { "enabled": true, "dailyRequestLimit": 100, "dailyTokenLimit": 0, "perSessionLimit": 0, "resetHour": 0, "warnRatio": 0.8 } },
  "state": {
    "enabled": true, "day": "2026-12-24",
    "requests": 12, "tokens": 480, "blocked": 1,
    "remaining": { "requests": 88, "tokens": null },
    "ratio": 0.12, "warn": false, "exceeded": false,
    "sessions": { "ses_a": { "requests": 3, "tokens": 120 } },
    "recent": [ { "ts": 1790000000000, "session": "ses_a", "model": "unknown", "tokens": 4, "chars": 13, "outcome": "allowed" } ]
  },
  "session": null,
  "sessionLimit": null
}
```

## Config keys

| Key | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | Enforce budgets. Off counts nothing and blocks nothing. |
| `dailyRequestLimit` | `0` | Max prompt POSTs per day; `0` = unlimited. |
| `dailyTokenLimit` | `0` | Max estimated tokens per day; `0` = unlimited. |
| `perSessionLimit` | `0` | Max prompt POSTs per session per day; `0` = unlimited. |
| `resetHour` | `0` | Local hour (0-23) when the day key rolls over. |
| `warnRatio` | `0.8` | Fraction of the tightest limit that flips `state.warn` on. |

Tokens are estimated locally from the prompt text: `ceil(text.length / 4)`,
minimum 1. The estimate drives the daily token budget and the ledger only; it
is not billing.

## Enforcement

Only `POST /api/session/<id>/prompt` is counted. The check runs before the
request is proxied to the engine:

- allowed: counters increment and the prompt is proxied unchanged;
- blocked: HTTP 429 with
  `{ "error": "usage limit reached", "code": "usage_limit", "limit": "daily-requests" | "daily-tokens" | "session-requests", "session": "<id>", "usage": { ...summary } }`.

`blocked` counts refused prompts. `recent` keeps the last 50 decisions. A new
local day at `resetHour` replaces the ledger with fresh counters on the next
request or route call.

## Testing

`node scripts/test-egress-bridge.mjs` covers the budget checks end to end:
daily cap returning 429, per-session cap isolation, summary shape, ledger
file, and pass-through when disabled.
