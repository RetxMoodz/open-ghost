// Open Ghost — integrated WARP rotation engine.
//
// This module is the working OpenCode-build limit-reset engine copied verbatim
// from the live patched build. Only the import bindings and the path lookups
// for the OpenGhost-lineage runtime layout differ (CLI under <app>/resources,
// opencode-local.db / opencode-local.log).
import { app as g, ipcMain as ee } from "electron";
import { randomUUID as ie } from "node:crypto";
import { existsSync as ae, mkdirSync as oe, readFileSync as y, renameSync as x, rmSync as S, writeFileSync as C, appendFileSync as _ouiAppend } from "node:fs";
import { statSync as _ouiStat, openSync as _ouiOpen, readSync as _ouiRead, closeSync as _ouiClose } from "node:fs";
import { homedir as se, tmpdir as w } from "node:os";
import T from "node:path";
import { DatabaseSync as ce } from "node:sqlite";
import { spawn as _ouiSpawn, execSync as _execSync } from "node:child_process";
import * as _ouiOs from "node:os";
import * as _ouiHttp from "node:http";
import * as _ouiNet from "node:net";
import * as _ouiDns from "node:dns";
import * as _ouiTls from "node:tls";
import * as _ouiHttps from "node:https";

// ============================================================
// OpenCode Infinite — integrated WARP rotation engine
// ============================================================
let _ouiRotating = false;

function _ouiStateFile() {
  return T.join(g.getPath("userData"), "infinite-state.json");
}
function _ouiReadState() {
  try { return JSON.parse(y(_ouiStateFile(), "utf8")); } catch { return {}; }
}
function _ouiWriteState(s) {
  try {
    oe(T.dirname(_ouiStateFile()), { recursive: true });
    C(_ouiStateFile(), JSON.stringify(s, null, 2), "utf8");
  } catch {}
}
function _ouiNorm64(ip) {
  if (!ip) return "";
  let s = String(ip).trim().toLowerCase();
  if (!s.includes(":")) return "";
  s = s.split("%")[0];
  if (s.includes(".")) {
    const idx = s.lastIndexOf(":");
    const v4 = s.slice(idx + 1).split(".");
    if (v4.length === 4) {
      const hi = ((Number(v4[0]) << 8) | Number(v4[1])).toString(16);
      const lo = ((Number(v4[2]) << 8) | Number(v4[3])).toString(16);
      s = s.slice(0, idx + 1) + hi + ":" + lo;
    }
  }
  const halves = s.split("::");
  let groups;
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(":") : [];
    const right = halves[1] ? halves[1].split(":") : [];
    const missing = Math.max(0, 8 - left.length - right.length);
    groups = [...left, ...Array(missing).fill("0"), ...right];
  } else {
    groups = s.split(":");
  }
  groups = groups.map((g) => g.replace(/^0+/, "") || "0");
  return groups.slice(0, 4).join(":");
}
function _ouiKey(ip) {
  const v6 = _ouiNorm64(ip);
  if (v6) return v6;
  const s = String(ip || "").trim();
  return s ? s.toLowerCase() : "";
}

// ---------------------------------------------------------------------------
// Egress lane: every provider request is dialled from the WARP tunnel's own
// IPv6 address, through a loopback CONNECT proxy. That is what makes a key
// rotation produce a genuinely different free-tier bucket: the /64 changes,
// not just the shared IPv4 the OS would otherwise pick.
// ---------------------------------------------------------------------------
let _ouiV6 = "";
let _ouiV6At = 0;
function _ouiWarpV6(force) {
  const now = Date.now();
  if (!force && _ouiV6 && now - _ouiV6At < 1500) return _ouiV6;
  let best = "";
  try {
    const ifs = _ouiOs.networkInterfaces();
    for (const name of Object.keys(ifs)) {
      const low = name.toLowerCase();
      const warpName = low.includes("cloudflare") || low.includes("warp");
      for (const a of ifs[name] || []) {
        if (a.internal) continue;
        const fam = String(a.family);
        if (fam !== "IPv6" && fam !== "6") continue;
        const addr = String(a.address || "").split("%")[0];
        if (!addr) continue;
        if (addr.toLowerCase().startsWith("2606:4700:110") || warpName) { best = addr; break; }
      }
      if (best) break;
    }
  } catch {}
  _ouiV6 = best;
  _ouiV6At = now;
  return best;
}
let _ouiProxySrv = null;
let _ouiProxyPort = 0;
let _ouiAppliedProxyUrl = "";
let _ouiOrigProxyEnv = null;
let _ouiWarpProxyMode = false;
let _ouiWarpProxyPort = 40000;
let _ouiWarpRouteAt = 0;
let _ouiExitCleaned = false;
const _OUI_PROXY_KEYS = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"];
const _OUI_LEGACY_PORTS = new Set([31987, 31988, 31989]);
function _ouiProxyUrl() { return "http://127.0.0.1:" + _ouiProxyPort; }
function _ouiLoopbackProxyPort(value) {
  const m = /^(?:https?|socks5h?|socks4a?):\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(\d+)\/?$/i.exec(String(value || "").trim());
  if (!m) return 0;
  const n = Number(m[1]);
  return n > 0 && n < 65536 ? n : 0;
}
function _ouiScrubInheritedProxyEnv() {
  for (const k of _OUI_PROXY_KEYS) {
    const v = process.env[k];
    const p = v ? _ouiLoopbackProxyPort(v) : 0;
    if (p && _OUI_LEGACY_PORTS.has(p)) { try { delete process.env[k]; } catch {} }
  }
}
function _ouiCaptureProxyEnv() {
  if (_ouiOrigProxyEnv) return;
  _ouiOrigProxyEnv = {};
  for (const k of _OUI_PROXY_KEYS) _ouiOrigProxyEnv[k] = process.env[k];
}
function _ouiEnsureNoProxy(value) {
  const entries = String(value || "").split(",").map((s) => s.trim()).filter(Boolean);
  for (const host of ["127.0.0.1", "localhost", "::1"]) {
    if (!entries.some((e) => e.toLowerCase() === host)) entries.push(host);
  }
  return entries.join(",");
}
function _ouiApplyProxyEnv() {
  if (!_ouiProxyPort) return false;
  _ouiCaptureProxyEnv();
  const url = _ouiProxyUrl();
  for (const k of _OUI_PROXY_KEYS) process.env[k] = url;
  process.env.NO_PROXY = _ouiEnsureNoProxy(process.env.NO_PROXY);
  process.env.no_proxy = _ouiEnsureNoProxy(process.env.no_proxy || process.env.NO_PROXY);
  _ouiAppliedProxyUrl = url;
  return true;
}
function _ouiClearProxyEnv() {
  const url = _ouiAppliedProxyUrl;
  if (!url) return;
  for (const k of _OUI_PROXY_KEYS) {
    if (process.env[k] !== url) continue;
    const orig = _ouiOrigProxyEnv ? _ouiOrigProxyEnv[k] : undefined;
    const origPort = orig ? _ouiLoopbackProxyPort(orig) : 0;
    if (orig && !(origPort && _OUI_LEGACY_PORTS.has(origPort))) process.env[k] = orig;
    else { try { delete process.env[k]; } catch {} }
  }
  _ouiAppliedProxyUrl = "";
}
function _ouiRefreshWarpRoute(force) {
  const now = Date.now();
  if (!force && _ouiWarpRouteAt && now - _ouiWarpRouteAt < 10000) return;
  _ouiWarpRouteAt = now;
  try {
    const bin = _ouiWarpCli();
    if (!bin) { _ouiWarpProxyMode = false; return; }
    let txt = "";
    try { txt = _execSync(`"${bin}" --accept-tos settings`, { encoding: "utf8", timeout: 8000, windowsHide: true }); } catch { return; }
    const m = /Mode:\s*([^\r\n]+)/i.exec(txt);
    if (m && /proxy/i.test(m[1])) {
      _ouiWarpProxyMode = true;
      const pm = /port\s+(\d+)/i.exec(m[1]);
      const p = pm ? Number(pm[1]) : 0;
      if (p > 0 && p < 65536) _ouiWarpProxyPort = p;
    } else {
      _ouiWarpProxyMode = false;
    }
  } catch {}
}
function _ouiConnectTcp(opts, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const sock = _ouiNet.connect(opts);
    let done = false;
    const fail = (err) => { if (done) return; done = true; try { sock.destroy(); } catch {}; reject(err); };
    const ok = () => { if (done) return; done = true; sock.setTimeout(0); resolve(sock); };
    sock.setNoDelay(true);
    sock.setKeepAlive(true, 30000);
    sock.setTimeout(timeoutMs, () => fail(new Error("connect timeout")));
    sock.once("connect", ok);
    sock.once("error", fail);
  });
}
function _ouiDialViaHttpProxy(proxyPort, host, port, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const sock = _ouiNet.connect({ host: "127.0.0.1", port: proxyPort });
    let done = false;
    let buf = "";
    const fail = (err) => {
      if (done) return; done = true; clearTimeout(timer);
      try { sock.destroy(); } catch {}
      reject(err);
    };
    const timer = setTimeout(() => fail(new Error("proxy connect timeout")), timeoutMs);
    sock.once("connect", () => {
      try {
        sock.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\nProxy-Connection: Keep-Alive\r\n\r\n`);
      } catch (e) { fail(e); }
    });
    sock.once("error", fail);
    sock.once("close", () => { if (!done) fail(new Error("proxy closed")); });
    sock.on("data", (chunk) => {
      if (done) return;
      buf += chunk.toString("latin1");
      if (buf.length > 16384) { fail(new Error("proxy response too large")); return; }
      const idx = buf.indexOf("\r\n\r\n");
      if (idx < 0) return;
      clearTimeout(timer);
      if (!/^HTTP\/1\.[01]\s+200\b/.test(buf.slice(0, idx))) { fail(new Error("proxy CONNECT rejected: " + buf.slice(0, 80))); return; }
      done = true;
      sock.removeAllListeners("data");
      sock.removeAllListeners("error");
      sock.removeAllListeners("close");
      const extra = buf.slice(idx + 4);
      if (extra) { try { sock.unshift(Buffer.from(extra, "latin1")); } catch {} }
      resolve(sock);
    });
  });
}
function _ouiDial(host, port, attempt) {
  return (async () => {
    const v6 = _ouiWarpV6(attempt > 0);
    if (v6) {
      try {
        const addr = await new Promise((resolve) => {
          _ouiDns.lookup(host, { family: 6 }, (err, a) => resolve(!err && a ? String(a) : ""));
        });
        if (addr) {
          return await _ouiConnectTcp({ host: addr, port, localAddress: v6, family: 6 });
        }
      } catch {}
    }
    // WARP Local proxy mode: the tunnel is not a system interface, so chain
    // through the client's loopback proxy port (default 40000).
    const proxyPort = _ouiWarpProxyPort > 0 && _ouiWarpProxyPort < 65536 ? _ouiWarpProxyPort : 40000;
    try {
      return await _ouiDialViaHttpProxy(proxyPort, host, port);
    } catch {}
    // Keep the app usable when WARP is disconnected or still connecting.
    return await _ouiConnectTcp({ host, port });
  })();
}
function _ouiCreateEgressProxy() {
  const srv = _ouiHttp.createServer((req, res) => {
    try { res.writeHead(405); res.end(); } catch {}
  });
  srv.on("connect", (req, client, head) => {
    const m = /^\[?([^\]\s]+)\]?:(\d+)$/.exec(String(req.url || ""));
    if (!m) { try { client.destroy(); } catch {}; return; }
    const host = m[1];
    const port = Number(m[2]) || 443;
    let closed = false;
    const drop = () => { if (closed) return; closed = true; try { client.destroy(); } catch {}; };
    (async () => {
      let up = null;
      try { up = await _ouiDial(host, port, 0); }
      catch (e1) {
        const code = e1 && e1.code;
        if (code === "EADDRNOTAVAIL" || code === "ENETUNREACH" || code === "EADDRINUSE") {
          try { up = await _ouiDial(host, port, 1); } catch { drop(); return; }
        } else { drop(); return; }
      }
      if (closed) { try { up.destroy(); } catch {}; return; }
      try {
        client.write("HTTP/1.1 200 Connection Established\r\nProxy-Agent: Open-Ghost\r\n\r\n");
        if (head && head.length) up.write(head);
        up.pipe(client);
        client.pipe(up);
        up.on("error", drop);
        client.on("error", drop);
        up.on("close", drop);
        client.on("close", drop);
      } catch { drop(); }
    })();
  });
  return srv;
}
function _ouiStartEgressProxy() {
  if (_ouiProxySrv) { _ouiApplyProxyEnv(); return _ouiProxyPort; }
  const ports = [31987, 31988, 31989, 0];
  const attempt = (i) => {
    if (i >= ports.length) { _ouiClearProxyEnv(); return; }
    const srv = _ouiCreateEgressProxy();
    const onError = () => {
      try { srv.removeListener("listening", onListening); } catch {}
      try { srv.close(); } catch {}
      setTimeout(() => attempt(i + 1), 25);
    };
    const onListening = () => {
      try { srv.removeListener("error", onError); } catch {}
      _ouiProxySrv = srv;
      _ouiProxyPort = srv.address().port;
      _ouiApplyProxyEnv();
      try { _ouiServiceJson(); } catch {}
    };
    srv.once("error", onError);
    srv.once("listening", onListening);
    try { srv.listen(ports[i], "127.0.0.1"); } catch { onError(); }
  };
  attempt(0);
  return _ouiProxyPort;
}
function _ouiRestartEgressProxy() {
  try { if (!_ouiProxySrv) return; } catch {}
  _ouiApplyProxyEnv();
}
function _ouiServiceJsonPath() {
  return T.join(se(), ".config", "opencode", "service.json");
}
function _ouiServiceJson() {
  try {
    if (!_ouiProxyPort) return false;
    const file = _ouiServiceJsonPath();
    const dir = T.dirname(file);
    let raw = "";
    let cfg = {};
    try {
      raw = y(file, "utf8");
      cfg = JSON.parse(raw.replace(/^\uFEFF/, "")) || {};
    } catch { cfg = {}; }
    if (typeof cfg !== "object" || cfg === null) cfg = {};
    const env = cfg.env && typeof cfg.env === "object" ? cfg.env : {};
    const url = _ouiProxyUrl();
    for (const k of _OUI_PROXY_KEYS) env[k] = url;
    env.NO_PROXY = _ouiEnsureNoProxy(env.NO_PROXY);
    env.no_proxy = _ouiEnsureNoProxy(env.no_proxy || env.NO_PROXY);
    cfg.env = env;
    const next = JSON.stringify(cfg, null, 2);
    if (next !== raw) {
      oe(dir, { recursive: true });
      C(file, next, "utf8");
    }
    return true;
  } catch { return false; }
}
function _ouiClearServiceJsonForPort(port) {
  try {
    if (!port) return;
    const file = _ouiServiceJsonPath();
    if (!ae(file)) return;
    let raw = "";
    try { raw = y(file, "utf8"); } catch { return; }
    let cfg;
    try { cfg = JSON.parse(raw.replace(/^\uFEFF/, "")); } catch { return; }
    if (!cfg || typeof cfg !== "object" || !cfg.env || typeof cfg.env !== "object") return;
    const url = "http://127.0.0.1:" + port;
    let changed = false;
    for (const k of _OUI_PROXY_KEYS) {
      const value = String(cfg.env[k] || "").replace(/\/$/, "");
      const vport = _ouiLoopbackProxyPort(value);
      if (value === url || (vport && _OUI_LEGACY_PORTS.has(vport))) { delete cfg.env[k]; changed = true; }
    }
    if (changed) C(file, JSON.stringify(cfg, null, 2), "utf8");
  } catch {}
}
function _ouiCleanupOnExit() {
  if (_ouiExitCleaned) return;
  _ouiExitCleaned = true;
  try { if (_ouiProxyPort) _ouiClearServiceJsonForPort(_ouiProxyPort); } catch {}
  try { _ouiClearProxyEnv(); } catch {}
  try { if (_ouiProxySrv) _ouiProxySrv.close(); } catch {}
}
function _ouiInstallExitCleanup() {
  try {
    if (g && typeof g.on === "function") {
      g.on("before-quit", _ouiCleanupOnExit);
      g.on("will-quit", _ouiCleanupOnExit);
    }
  } catch {}
  try { process.once("exit", _ouiCleanupOnExit); } catch {}
  try { process.once("SIGINT", () => { _ouiCleanupOnExit(); process.exit(0); }); } catch {}
  try { process.once("SIGTERM", () => { _ouiCleanupOnExit(); process.exit(0); }); } catch {}
}

// ---------------------------------------------------------------------------
// Auto-continue: after a reset/restart, pick the chats that hit the wall and
// ask the CLI to continue them. No window focus, no synthetic keystrokes.
// ---------------------------------------------------------------------------
function _ouiResumeFile() { return T.join(g.getPath("userData"), "open-ghost-resume.json"); }
function _ouiAcLog(msg) {
  try {
    const f = T.join(g.getPath("userData"), "open-ghost-auto-continue.log");
    try { if (_ouiStat(f).size > 262144) S(f, { force: true }); } catch {}
    _ouiAppend(f, new Date().toISOString() + " " + String(msg) + "\n", "utf8");
  } catch {}
}
function _ouiReadResume() {
  try {
    const d = JSON.parse(y(_ouiResumeFile(), "utf8"));
    return d && Array.isArray(d.sessions) ? d : null;
  } catch { return null; }
}
function _ouiWriteResume(data) {
  try {
    const f = _ouiResumeFile();
    const tmp = f + ".tmp";
    C(tmp, JSON.stringify(data), "utf8");
    try { x(tmp, f); } catch { try { S(tmp, { force: true }); } catch {}; C(f, JSON.stringify(data), "utf8"); }
  } catch {}
}
function _ouiSaveResume(sessions) {
  const now = Date.now();
  const prev = _ouiReadResume();
  const keep = prev && now - Number(prev.at || 0) <= 15 * 60 * 1000 ? prev.sessions : [];
  const merged = [];
  for (const s of [...(Array.isArray(sessions) ? sessions : []), ...keep]) {
    if (!s || !s.id) continue;
    const id = String(s.id);
    if (!/^ses_[A-Za-z0-9]+$/.test(id) || merged.some((m) => m.id === id)) continue;
    merged.push({ id, directory: typeof s.directory === "string" ? s.directory : "" });
  }
  if (!merged.length) return;
  _ouiWriteResume({ at: now, runId: ie(), attempts: 0, sessions: merged.slice(0, 4) });
  _ouiAcLog("queued " + merged.slice(0, 4).map((s) => s.id).join(", "));
}
function _ouiCliPath() {
  try {
    const cli = T.join(process.resourcesPath, "opencode-cli.exe");
    if (ae(cli)) return cli;
    const alt = T.join(g.getAppPath(), "resources", "opencode-cli.exe");
    return ae(alt) ? alt : null;
  } catch { return null; }
}
function _ouiResumePost(url, password, sessionId, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; resolve(v); };
    try {
      const u = new URL("/api/session/" + encodeURIComponent(sessionId) + "/prompt", url);
      // This engine's POST /api/session/:id/prompt expects the top-level
      // {id?, text, files?, agents?, skills?, metadata?, delivery?, resume?}
      // shape. A nested {prompt:{text}} is rejected with "Missing key ["text"]".
      const payload = JSON.stringify({ text: "continue" });
      const headers = { "content-type": "application/json", "content-length": Buffer.byteLength(payload) };
      if (password) headers.authorization = "Basic " + Buffer.from("opencode:" + password).toString("base64");
      const req = _ouiHttp.request({ hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: "POST", headers, timeout: timeoutMs || 15000 }, (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c) => { if (body.length < 4096) body += c; });
        res.on("end", () => {
          let text = "";
          try { const j = JSON.parse(body); text = j && (j.error || j.message || j._tag) ? String(j.error?.message || j.message || j._tag) : ""; } catch {}
          done({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode || 0, text: text.slice(0, 160).replace(/\s+/g, " ") });
        });
      });
      req.on("timeout", () => { try { req.destroy(); } catch {}; done({ ok: false, status: 0, text: "timeout" }); });
      req.on("error", (e) => done({ ok: false, status: 0, text: e && e.message ? e.message : String(e) }));
      req.end(payload);
    } catch (e) { done({ ok: false, status: 0, text: e && e.message ? e.message : String(e) }); }
  });
}


function _ouiResumeCliFallback(sessions) {
  const cli = _ouiCliPath();
  if (!cli) return false;
  let home = "";
  try { home = g.getPath("home"); } catch {}
  let n = 0;
  for (const sess of sessions.slice(0, 2)) {
    if (!sess || !sess.id) continue;
    try {
      const cwd = sess.directory && ae(sess.directory) ? sess.directory : home;
      const child = _ouiSpawn(cli, ["run", "--session", sess.id, "continue"], { cwd: cwd || undefined, detached: true, stdio: "ignore", windowsHide: true, env: process.env });
      child.on("error", () => {});
      child.unref();
      n++;
      _ouiAcLog("cli fallback " + sess.id);
    } catch (e) { _ouiAcLog("cli fallback error " + sess.id + ": " + (e && e.message)); }
  }
  return n > 0;
}
function _ouiAlreadyContinued(sessionId, sinceMs) {
  try {
    const p = _ouiCoreDbPath();
    if (!p || !ae(p)) return false;
    const db = new ce(p, { readOnly: true });
    try {
      db.exec("PRAGMA busy_timeout=1200;");
      const r = db.prepare("SELECT COUNT(*) AS n FROM session_message WHERE session_id = ? AND type = 'user' AND time_created > ?").get(sessionId, Number(sinceMs) || 0);
      return !!(r && Number(r.n) > 0);
    } finally { try { db.close(); } catch {} }
  } catch { return false; }
}
let _ouiResuming = false;
async function _ouiAutoResume() {
  if (_ouiResuming) return;
  _ouiResuming = true;
  try { await _ouiAutoResumeInner(); } finally { _ouiResuming = false; }
}
async function _ouiAutoResumeInner() {
  const data = _ouiReadResume();
  if (!data || !data.sessions.length) { _ouiAcLog("startup: no queued chat"); return; }
  if (Date.now() - Number(data.at || 0) > 15 * 60 * 1000) { _ouiAcLog("startup: dropped stale queue"); try { S(_ouiResumeFile(), { force: true }); } catch {}; return; }
  const runId = data.runId || "";
  const remaining = data.sessions.slice(0, 4);
  _ouiAcLog("pass start " + remaining.map((s) => s.id).join(", "));
  let backend = { ok: false, url: "", password: "" };
  for (let i = 0; i < 10 && !backend.ok; i++) {
    backend = _ouiBackend();
    if (!backend.ok) await _ouiSleep(1000);
  }
  const rest = [];
  for (let i = 0; i < remaining.length; i++) {
    const cur = _ouiReadResume();
    if (!cur || cur.runId !== runId) { _ouiAcLog("pass superseded"); return; }
    const sess = remaining[i];
    if (_ouiAlreadyContinued(sess.id, data.at)) { _ouiAcLog("skip active " + sess.id); continue; }
    if (backend.ok) {
      const r = await _ouiResumePost(backend.url, backend.password, sess.id);
      _ouiAcLog("post " + sess.id + " => " + r.status + " " + (r.ok ? "ok" : r.text));
      if (r.ok) continue;
    }
    rest.push(sess);
  }
  if (rest.length) _ouiResumeCliFallback(rest);
  const after = _ouiReadResume();
  if (after && after.runId === runId) { try { S(_ouiResumeFile(), { force: true }); } catch {} }
  _ouiAcLog("pass done");
}

function _ouiRelaunch(ms) {
  _ouiAcLog("relaunch requested");
  setTimeout(() => {
    try {
      g.relaunch();
      _ouiAcLog("relaunch called");
      try { g.exit(0); } catch {}
    } catch (e) {
      _ouiRestarting = false;
      try { _ouiAcLog("relaunch failed: " + (e && e.message)); } catch {}
    }
  }, ms);
}
function _ouiAutoRestart() {
  // Same ending as the manual button: relaunch only after reset/clean has
  // queued the chat to resume. The startup resume pass continues it.
  if (_ouiRestarting) return;
  _ouiRestarting = true;
  _ouiRelaunch(1500);
}
let _ouiRestarting = false;

function _ouiCoreDbPath() {
  const base = (process.env.OPENCODE_DESKTOP_TEST_ROOT && process.env.XDG_DATA_HOME) || T.join(se(), ".local", "share");
  const local = T.join(base, "opencode", "opencode-local.db");
  if (ae(local)) return local;
  return T.join(base, "opencode", "opencode.db");
}
function _ouiStuckRescue() {
  try {
    const dbPath = _ouiCoreDbPath();
    if (!ae(dbPath)) return;
    const db = new ce(dbPath);
    try {
      const cutoff = Date.now() - 15 * 60 * 1000;
      const rows = db.prepare(
        "SELECT DISTINCT m.session_id AS sid FROM session_message AS m " +
        "JOIN session_v2 AS s ON s.id = m.session_id " +
        "WHERE s.time_archived IS NULL AND m.time_created >= ? " +
        "AND json_extract(m.data, '$.finish') = 'error' " +
        "AND COALESCE(json_extract(m.data, '$.error.type'), '') <> 'aborted' " +
        "AND (m.data LIKE '%FreeUsageLimitError%' OR m.data LIKE '%provider.free-limit%' OR m.data LIKE '%Free usage limit%' OR m.data LIKE '%free-limit%' OR m.data LIKE '%go-upsell%')"
      ).all(cutoff);
      const out = [];
      for (const r of rows) {
        let newest = null;
        try {
          newest = db.prepare(
            "SELECT json_extract(data, '$.finish') AS f, COALESCE(json_extract(data, '$.error.type'), '') AS et FROM session_message WHERE session_id = ? ORDER BY time_created DESC, seq DESC LIMIT 1"
          ).get(r.sid);
        } catch {}
        if (!newest || newest.f !== "error" || newest.et === "aborted") continue;
        let dir = "";
        try {
          const s = db.prepare("SELECT directory FROM session_v2 WHERE id = ?").get(r.sid);
          if (s && s.directory) dir = String(s.directory);
        } catch {}
        out.push({ id: String(r.sid), directory: dir });
      }
      if (out.length) { _ouiAcLog("stuck rescue " + out.map((s) => s.id).join(", ")); _ouiSaveResume(out); }
    } finally {
      try { db.close(); } catch {}
    }
  } catch {}
}
function _ouiWarpCli() {
  const env = process.env;
  const cands = [
    T.join(env.ProgramFiles || "C:\\Program Files", "Cloudflare", "Cloudflare WARP", "warp-cli.exe"),
    T.join(env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Cloudflare", "Cloudflare WARP", "warp-cli.exe"),
    T.join(env.LOCALAPPDATA || "", "Cloudflare", "Cloudflare WARP", "warp-cli.exe"),
  ];
  for (const c of cands) {
    try { if (ae(c)) return c; } catch {}
  }
  try {
    const out = _execSync("where warp-cli.exe", { encoding: "utf8", timeout: 5000, windowsHide: true });
    const first = out.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)[0];
    if (first) return first;
  } catch {}
  return null;
}
function _ouiRun(bin, args, timeout = 20000) {
  try {
    _execSync(`"${bin}" --accept-tos ${args}`, { stdio: "ignore", timeout, windowsHide: true });
    return true;
  } catch { return false; }
}
function _ouiOutput(bin, args, timeout = 10000) {
  try {
    return _execSync(`"${bin}" --accept-tos ${args}`, { encoding: "utf8", timeout, windowsHide: true });
  } catch (e) {
    return e && e.stdout ? String(e.stdout) : "";
  }
}
// Newer clients only accept the enum spelling "WireGuard"; older ones only
// accept lowercase "wireguard". Both are tried while disconnected.
function _ouiEnsureWireGuard(bin) {
  _ouiRefreshWarpRoute(true);
  if (_ouiWarpProxyMode) return true;
  const cur = _ouiOutput(bin, "settings");
  if (/Mode:\s*Warp\b/i.test(cur) && /WARP tunnel protocol:\s*WireGuard/i.test(cur)) return true;
  _ouiRun(bin, "mode warp", 10000);
  const active = (s) => /WARP tunnel protocol:\s*WireGuard/i.test(String(s || ""));
  if (active(_ouiOutput(bin, "settings"))) return true;
  _ouiRun(bin, "disconnect", 10000);
  if (!_ouiRun(bin, "tunnel protocol set WireGuard", 10000)) {
    _ouiRun(bin, "tunnel protocol set wireguard", 10000);
  }
  return active(_ouiOutput(bin, "settings"));
}
function _ouiEnsureProxyProtocol(bin) {
  const cur = _ouiOutput(bin, "settings");
  if (/WARP tunnel protocol:\s*MASQUE/i.test(cur)) return true;
  _ouiRun(bin, "disconnect", 10000);
  if (!_ouiRun(bin, "tunnel protocol set MASQUE", 10000)) {
    _ouiRun(bin, "tunnel protocol set masque", 10000);
  }
  return /WARP tunnel protocol:\s*MASQUE/i.test(_ouiOutput(bin, "settings"));
}
function _ouiEnsureWarpMode(bin, proxyMode) {
  _ouiRefreshWarpRoute(true);
  if (proxyMode && !_ouiWarpProxyMode) {
    // Restore the user's Local proxy selection if a registration reset
    // reverted the client to its default tunnel mode.
    _ouiRun(bin, "mode proxy", 10000);
    _ouiRefreshWarpRoute(true);
  }
  if (_ouiWarpProxyMode) {
    // WARP's Local proxy mode only works with the MASQUE protocol.
    _ouiEnsureProxyProtocol(bin);
    return;
  }
  _ouiEnsureWireGuard(bin);
}
function _ouiSleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function _ouiKillCli() {
  if (process.env.OPENCODE_DESKTOP_TEST_ROOT) return;
  try { _execSync('taskkill /F /IM opencode-cli.exe', { stdio: 'ignore' }); } catch {}
}
function _ouiOpenCoreDb(p) {
  for (let i = 0; i < 8; i++) {
    try {
      const db = new ce(p);
      try { db.exec("PRAGMA busy_timeout=2500;"); db.prepare("SELECT count(*) FROM sqlite_master").get(); return db; } catch {}
      try { db.close(); } catch {}
    } catch {}
    _ouiKillCli();
    _ouiWait(250);
  }
  return null;
}
function _ouiWait(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {}
}
function _ouiParseTrace(txt) {
  const s = String(txt || "");
  const ipm = s.match(/^ip=(.+)$/m);
  if (!ipm) return null;
  const wm = s.match(/^warp=(.+)$/m);
  return { ip: ipm[1].trim(), warp: wm ? wm[1].trim().toLowerCase() : "" };
}
function _ouiTraceViaDial(url, timeout) {
  return new Promise((resolve) => {
    let settled = false;
    let raw = null;
    let tls = null;
    let req = null;
    let timer = null;
    const done = (v) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try { if (req) req.destroy(); } catch {}
      try { if (tls) tls.destroy(); } catch {}
      try { if (raw) raw.destroy(); } catch {}
      resolve(v);
    };
    let u;
    try { u = new URL(url); } catch { done(null); return; }
    const port = Number(u.port || 443);
    timer = setTimeout(() => done(null), timeout);
    _ouiDial(u.hostname, port, 0).then((sock) => {
      raw = sock;
      if (settled) { try { raw.destroy(); } catch {}; return; }
      try {
        tls = _ouiTls.connect({ socket: raw, servername: u.hostname, rejectUnauthorized: true });
      } catch { done(null); return; }
      tls.once("error", () => done(null));
      try {
        class _OuiOnceAgent extends _ouiHttps.Agent {
          constructor(s) { super({ keepAlive: false }); this._sock = s; }
          createConnection() { return this._sock; }
        }
        const agent = new _OuiOnceAgent(tls);
        req = _ouiHttps.request({
          host: u.hostname,
          port,
          path: (u.pathname || "/") + (u.search || ""),
          method: "GET",
          agent,
          headers: { host: u.hostname, "user-agent": "OpenGhost/1.0", "cache-control": "no-cache", accept: "*/*", connection: "close" },
        }, (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (c) => { body += c; if (body.length > 65536) done(null); });
          res.on("end", () => done(_ouiParseTrace(body)));
          res.on("error", () => done(null));
        });
      } catch { done(null); return; }
      req.on("error", () => done(null));
      req.end();
    }).catch(() => done(null));
  });
}
async function _ouiEgressTrace(timeout = 6000) {
  const urls = ["https://cloudflare.com/cdn-cgi/trace", "https://1.1.1.1/cdn-cgi/trace"];
  for (const url of urls) {
    const r = await _ouiTraceViaDial(url, timeout);
    if (r) return r;
  }
  return { ip: "", warp: "" };
}
async function _ouiEgressIp(timeout = 6000) {
  return (await _ouiEgressTrace(timeout)).ip;
}
function _ouiPauseKeeper() {
  const pauseFile = T.join(process.env.LOCALAPPDATA || "", "opencode-unlimited", "keeper.pause");
  try {
    oe(T.dirname(pauseFile), { recursive: true });
    C(pauseFile, JSON.stringify({ until: Math.floor(Date.now() / 1000) + 300, reason: "desktop-toolbar", pid: process.pid }), "utf8");
    return pauseFile;
  } catch { return null; }
}
function _ouiResumeKeeper(pauseFile) {
  if (!pauseFile) return;
  try { S(pauseFile, { force: true }); } catch {}
}
let _ouiRotatePromise = null;
function _ouiRotateWarp() {
  if (_ouiRotatePromise) return _ouiRotatePromise;
  _ouiRotating = true;
  _ouiRotatePromise = _ouiRotateWarpInner()
    .catch((e) => ({ ok: false, error: e && e.message ? e.message : String(e) }))
    .finally(() => {
      _ouiRotating = false;
      _ouiRotatePromise = null;
    });
  return _ouiRotatePromise;
}
async function _ouiRotateWarpInner() {
  const bin = _ouiWarpCli();
  if (!bin) return { ok: false, error: "warp-cli.exe not found" };
  _ouiRefreshWarpRoute(true);
  const proxyMode = _ouiWarpProxyMode;

  const state = _ouiReadState();
  state.blacklist = Array.isArray(state.blacklist) ? state.blacklist.filter(Boolean).slice(-200) : [];
  state.hops = Number(state.hops || 0);

  const pauseFile = _ouiPauseKeeper();
  let baseline = await _ouiEgressTrace(8000);
  try {
    let status = "";
    try {
      status = _execSync(`"${bin}" --accept-tos status`, { encoding: "utf8", timeout: 10000, windowsHide: true });
    } catch {}
    if (!/Connected/i.test(status) || /Disconnected/i.test(status)) {
      _ouiRun(bin, "connect", 15000);
      for (let i = 0; i < 8; i++) {
        await _ouiSleep(1500);
        try {
          status = _execSync(`"${bin}" --accept-tos status`, { encoding: "utf8", timeout: 8000, windowsHide: true });
        } catch {}
        if (/Connected/i.test(status) && !/Disconnected/i.test(status)) break;
      }
    }
    _ouiEnsureWarpMode(bin, proxyMode);
    _ouiRun(bin, "connect", 15000);

    // Only traffic that actually leaves through WARP (warp=on) counts. While
    // WARP is reconnecting, the trace can briefly show the ISP address; that
    // must never be mistaken for a new identity.
    if (!baseline.ip || baseline.warp !== "on") {
      for (let i = 0; i < 10; i++) {
        await _ouiSleep(1400);
        const t = await _ouiEgressTrace(5000);
        if (t.ip && t.warp === "on") { baseline = t; break; }
      }
    }
    const oldIp = baseline.ip || "";
    const oldKey = _ouiKey(oldIp);
    const avoid = new Set(state.blacklist.map(_ouiKey).filter(Boolean));
    if (oldKey) avoid.add(oldKey);

    const accept = (t) => {
      if (!t || !t.ip || t.warp !== "on") return false;
      const key = _ouiKey(t.ip);
      if (!key) return false;
      if (oldKey && key === oldKey) return false;
      if (avoid.has(key)) return false;
      if (oldIp && t.ip === oldIp) return false;
      return true;
    };
    const success = (t) => {
      const key = _ouiKey(t.ip);
      state.hops += 1;
      state.current = t.ip;
      state.lastHop = Date.now();
      state.blacklist = [...state.blacklist, oldKey || key].filter(Boolean).slice(-200);
      _ouiWriteState(state);
      return { ok: true, oldIp, newIp: t.ip, hops: state.hops };
    };

    // Primary hop: renew the WARP registration so Cloudflare assigns a fresh
    // device identity and exit address. Key rotation alone often keeps the
    // same identity, so it is tried after the registration path.
    for (let attempt = 0; attempt < 2; attempt++) {
      _ouiRun(bin, "disconnect", 10000);
      _ouiRun(bin, "registration delete", 15000);
      await _ouiSleep(900);
      let created = _ouiRun(bin, "registration new", 30000);
      if (!created) created = _ouiRun(bin, "register", 30000);
      if (!created) { await _ouiSleep(1200); continue; }
      _ouiEnsureWarpMode(bin, proxyMode);
      _ouiRun(bin, "connect", 15000);
      for (let i = 0; i < 12; i++) {
        await _ouiSleep(1300);
        const t = await _ouiEgressTrace(5000);
        if (accept(t)) return success(t);
      }
    }

    // Second path: rotate tunnel keys on the current registration, keeping
    // the tunnel connected between attempts.
    _ouiEnsureWarpMode(bin, proxyMode);
    _ouiRun(bin, "connect", 15000);
    for (let attempt = 0; attempt < 2; attempt++) {
      _ouiRun(bin, "tunnel rotate-keys", 15000);
      _ouiRun(bin, "connect", 15000);
      for (let i = 0; i < 10; i++) {
        await _ouiSleep(1300);
        const t = await _ouiEgressTrace(5000);
        if (accept(t)) return success(t);
      }
    }

    // A failed rotation must leave WARP connected rather than stranding the
    // CLI without a route.
    _ouiEnsureWarpMode(bin, proxyMode);
    _ouiRun(bin, "connect", 15000);
    const after = await _ouiEgressTrace(5000);
    return { ok: false, oldIp, newIp: after.ip || "", error: "ip_unchanged: network identity could not be changed" };
  } finally {
    _ouiResumeKeeper(pauseFile);
  }
}
function _ouiDisableExternalGuard() {
  // The custom bar owns auto-rotation; stop the standalone guard so the two
  // never rotate the tunnel on top of each other.
  try {
    _execSync('schtasks /Change /TN "OpencodeUnlimited-Guard" /DISABLE', { stdio: "ignore", timeout: 6000, windowsHide: true });
    _execSync('schtasks /End /TN "OpencodeUnlimited-Guard"', { stdio: "ignore", timeout: 6000, windowsHide: true });
  } catch {}
}

function executeResetLimit(opts) {
  const result = { success: true, steps: [] };
  const _resumeSessions = [];
  const _activeId = opts && typeof opts.sessionId === "string" && /^ses_[A-Za-z0-9]+$/.test(opts.sessionId) ? opts.sessionId : "";
  if (_activeId) { _resumeSessions.push({ id: _activeId, directory: "" }); _ouiAcLog("reset active " + _activeId); }
  try {
    if (process.env.OPENCODE_DESKTOP_TEST_ROOT) {
      result.steps.push("Test root: skipped taskkill");
    } else {
      _execSync('taskkill /F /IM opencode-cli.exe', { stdio: 'ignore' });
      result.steps.push("Terminated opencode-cli.exe");
    }
  } catch (e) {
    result.steps.push("No opencode-cli running");
  }

  try {
    const draftsPath = T.join(g.getPath("userData"), "drafts.sqlite");
    if (ae(draftsPath)) {
      const db = new ce(draftsPath);
      try { db.exec("PRAGMA busy_timeout=5000;"); } catch {}
      const queries = [
        "DELETE FROM state WHERE key='free-limit';",
        "DELETE FROM state WHERE key='go-upsell';",
        "DELETE FROM state WHERE key='chatgpt-usage-limit';",
        "DELETE FROM state WHERE key='free_usage_limit';",
        "DELETE FROM state WHERE key='usage_limit';",
        "DELETE FROM state WHERE key='quota_exceeded';",
        "DELETE FROM state WHERE key LIKE '%limit%';",
        "DELETE FROM state WHERE key LIKE '%upsell%';",
        "DELETE FROM document WHERE key LIKE '%limit%';",
        "VACUUM;"
      ];
      for (const q of queries) {
        try { db.exec(q); } catch {}
      }
      db.close();
      result.steps.push("drafts.sqlite purged");
    }
  } catch (e) {
    result.steps.push("drafts.sqlite error: " + e.message);
  }

  _ouiWait(900);
  try {
    const coreDbPath = _ouiCoreDbPath();
    if (ae(coreDbPath)) {
      const db = _ouiOpenCoreDb(coreDbPath);
      if (!db) throw new Error("core db busy");
      const coreQueries = [
        "DELETE FROM session_pending;",
        "DELETE FROM event WHERE type LIKE '%fail%' OR type LIKE '%limit%';"
      ];
      for (const q of coreQueries) {
        try { db.exec(q); } catch {}
      }

      // Clear the stored refusal without deleting a single message row.
      try {
        const _rowCutoff = Date.now() - 6 * 60 * 60 * 1000;
        const rows = db.prepare(
          "SELECT id, session_id, time_created, data FROM session_message WHERE type='idle' AND (data LIKE '%provider.free-limit%' OR data LIKE '%Free usage limit%' OR data LIKE '%FreeUsageLimitError%' OR data LIKE '%free-limit%') ORDER BY time_created DESC"
        ).all();
        if (rows.length) {
          const upd = db.prepare("UPDATE session_message SET data=? WHERE id=?");
          const sessionIds = new Set();
          for (const r of rows) {
            sessionIds.add(r.session_id);
            try {
              const d = JSON.parse(r.data);
              d.outcome = "succeeded";
              delete d.error;
              upd.run(JSON.stringify(d), r.id);
            } catch {}
          }
          const ids = [...sessionIds];
          try {
            const recent = new Set(rows.filter((r) => Number(r.time_created) >= _rowCutoff).map((r) => r.session_id));
            for (const id of ids) {
              if (!recent.has(id)) continue;
              let row = null;
              try { row = db.prepare("SELECT directory, time_archived FROM session_v2 WHERE id = ?").get(id); } catch {}
              if (!row || row.time_archived) continue;
              const dir = row.directory ? String(row.directory) : "";
              if (!_resumeSessions.some((s) => s.id === id)) _resumeSessions.push({ id: String(id), directory: dir });
            }
          } catch {}
          const marks = ids.map(() => "?").join(",");
          try {
            db.prepare("UPDATE session_v2 SET idle_outcome='succeeded' WHERE id IN (" + marks + ")").run(...ids);
          } catch {}
          result.steps.push("Cleared " + rows.length + " stored limit errors");
        }
      } catch (e) {
        result.steps.push("limit scrub error: " + e.message);
      }
      if (!_resumeSessions.length) {
        try {
          const r = db.prepare("SELECT id, directory FROM session_v2 WHERE time_archived IS NULL ORDER BY time_updated DESC LIMIT 1").get();
          if (r && r.id) _resumeSessions.push({ id: String(r.id), directory: r.directory ? String(r.directory) : "" });
        } catch {}
      }

      try {
        const errs = db.prepare(
          "SELECT id, session_id, time_created FROM session_message WHERE json_extract(data, '$.finish') = 'error' " +
          "AND (data LIKE '%provider.free-limit%' OR data LIKE '%FreeUsageLimitError%' OR data LIKE '%Free usage limit%' OR data LIKE '%free-limit%' OR data LIKE '%go-upsell%') ORDER BY time_created DESC"
        ).all();
        if (errs.length) {
          const del = db.prepare("DELETE FROM session_message WHERE id = ?");
          for (const r of errs) {
            try { del.run(r.id); } catch {}
            if (r.session_id && Number(r.time_created) >= Date.now() - 6 * 60 * 60 * 1000 && !_resumeSessions.some((x) => x.id === String(r.session_id))) {
              let dir = "";
              try { const s = db.prepare("SELECT directory FROM session_v2 WHERE id = ?").get(r.session_id); dir = s && s.directory ? String(s.directory) : ""; } catch {}
              _resumeSessions.push({ id: String(r.session_id), directory: dir });
            }
          }
          result.steps.push("Removed " + errs.length + " blocked limit message(s)");
        }
      } catch (e) {
        result.steps.push("blocked scrub error: " + e.message);
      }
      db.close();
      result.steps.push("opencode.db purged");
    }
  } catch (e) {
    result.steps.push("opencode.db error: " + e.message);
  }

  try {
    const newId = ie();
    const updaterIdPath = T.join(g.getPath("userData"), ".updaterId");
    C(updaterIdPath, newId, "utf8");
    result.newUpdaterId = newId;
    result.steps.push("New .updaterId: " + newId);
  } catch (e) {
    result.steps.push("updaterId error: " + e.message);
  }

  // Window ids and settings are left untouched: rewriting them is what made
  // every reset open a fresh window with no tabs.

  try {
    if (!process.env.OPENCODE_DESKTOP_TEST_ROOT) {
      const servicePath = T.join(se(), ".local", "state", "opencode", "service.json");
      if (ae(servicePath)) S(servicePath, { force: true });
      const tempDir = T.join(w(), "opencode");
      if (ae(tempDir)) S(tempDir, { recursive: true, force: true });
    }
    result.steps.push("Temp caches cleared");
  } catch (e) {
    result.steps.push("temp error: " + e.message);
  }

  if (_resumeSessions.length) {
    _ouiSaveResume(_resumeSessions);
    result.queued = _resumeSessions.length;
    result.steps.push("Queued auto-continue for " + _resumeSessions.length + " chat(s)");
  }
  return result;
}
// ---------------------------------------------------------------------------
// Always-on stack: everything the desktop build needs is installed and left
// running at startup. No switches in the UI beyond reset + auto-rotate.
// ---------------------------------------------------------------------------
let _ouiKeepTimer = null;
let _ouiGuardTimer = null;
let _ouiTailOff = -1;
let _ouiLastLimitAt = 0;

function _ouiQuotaHit(text) {
  // Only real engine error lines count. Matching loose phrases anywhere in
  // log text (prompts, tool output, plugin chatter) rotated WARP while the
  // account was still fine.
  const s = String(text || "");
  for (const line of s.split(/\r?\n/)) {
    if (!line) continue;
    if (!/level=(?:ERROR|WARN)\b/i.test(line)) continue;
    // Only the main session drain failing means the chat actually hit the
    // wall. A background title/summary/model request hitting a quota while
    // the active chat still works must not trigger a rotation.
    if (!/\bmessage="Failed to drain Session"/.test(line)) continue;
    if (/(?:FreeUsageLimitError|Free usage limit reached|provider\.free-limit|freeUsageExceeded)/i.test(line)) return true;
  }
  return false;
}

// Outbound kill-switch: the CLI may reach loopback only. Public ranges are
// blocked at the OS layer, so nothing can slip past the lane.
function _ouiFirewall() {
  try {
    const cli = _ouiCliPath();
    if (!cli) return false;
    const name = "OpenGhost-LeakGuard-CLI";
    const ranges = "0.0.0.0-9.255.255.255,11.0.0.0-126.255.255.255,128.0.0.0-172.15.255.255,172.32.0.0-192.167.255.255,192.169.0.0-255.255.255.255,2000::/3";
    const add = `netsh advfirewall firewall add rule name="${name}" dir=out action=block program="${cli}" remoteip=${ranges} profile=any enable=yes`;
    let present = false;
    try {
      const out = _execSync(`netsh advfirewall firewall show rule name="${name}"`, { encoding: "utf8", timeout: 8000, windowsHide: true });
      present = out.includes(name);
    } catch {}
    if (present) return true;
    try {
      _execSync(add, { stdio: "ignore", timeout: 15000, windowsHide: true });
      return true;
    } catch {}
    // The app runs unelevated; the rule needs one admin consent, once.
    if (_ouiFwAsked) return false;
    _ouiFwAsked = true;
    try {
      const inner = add.replace(/"/g, '`"');
      _execSync(`powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process netsh -Verb RunAs -WindowStyle Hidden -ArgumentList 'advfirewall firewall add rule name=${name} dir=out action=block program=${cli} remoteip=${ranges} profile=any enable=yes'"`, { stdio: "ignore", timeout: 20000, windowsHide: true });
      return true;
    } catch { return false; }
  } catch { return false; }
}

function _ouiAutostart() {
  try {
    const exe = g.getPath("exe");
    if (!exe) return false;
    const ps = `New-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'OpenGhost' -Value '"${exe}"' -PropertyType String -Force | Out-Null`;
    _execSync(`powershell -NoProfile -ExecutionPolicy Bypass -Command "${ps}"`, { stdio: "ignore", timeout: 10000, windowsHide: true });
    return true;
  } catch { return false; }
}

let _ouiLegacyRetired = 9;
let _ouiFwAsked = false;

// The machine may still be running the Python stack this build replaces. It
// rewrites service.json back to its own port, which quietly steals the lane.
// Retire it: tasks first, then any process it left behind.
function _ouiRetireLegacy() {
  try {
    for (const t of ["OpencodeUnlimited-Keeper", "OpencodeUnlimited-Guard"]) {
      try { _execSync(`schtasks /Change /TN "${t}" /DISABLE`, { stdio: "ignore", timeout: 8000, windowsHide: true }); } catch {}
      try { _execSync(`schtasks /End /TN "${t}"`, { stdio: "ignore", timeout: 8000, windowsHide: true }); } catch {}
    }
  } catch {}
  try {
    const ps = "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'opencode-unlimited|oc-rotator' } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }";
    _execSync(`powershell -NoProfile -ExecutionPolicy Bypass -Command "${ps}"`, { stdio: "ignore", timeout: 20000, windowsHide: true });
    _ouiLegacyRetired++;
    return true;
  } catch { return false; }
}

function _ouiRebindProxy() {
  const oldPort = _ouiProxyPort;
  try { if (_ouiProxySrv) _ouiProxySrv.close(); } catch {}
  try { _ouiClearProxyEnv(); } catch {}
  _ouiProxySrv = null;
  _ouiProxyPort = 0;
  if (oldPort) _ouiClearServiceJsonForPort(oldPort);
  return _ouiStartEgressProxy();
}

// Keep the chosen WARP mode up and the live loopback proxy reflected in the
// CLI service config. Runs on a slow timer; never throws.
async function _ouiKeeperTick() {
  try {
    if (_ouiLegacyRetired < 3) _ouiRetireLegacy();
    _ouiRefreshWarpRoute(true);
    if (!_ouiProxySrv || !_ouiProxyPort) _ouiStartEgressProxy();
    const bin = _ouiWarpCli();
    if (_ouiWarpProxyMode) {
      if (bin) {
        _ouiEnsureProxyProtocol(bin);
        let status = "";
        try { status = _execSync(`"${bin}" --accept-tos status`, { encoding: "utf8", timeout: 8000, windowsHide: true }); } catch {}
        if (!/Connected/i.test(status) || /Disconnected/i.test(status)) _ouiRun(bin, "connect", 15000);
      }
      _ouiServiceJson();
      return;
    }
    const v6 = _ouiWarpV6(true);
    if (!v6) {
      if (bin) {
        let status = "";
        try { status = _execSync(`"${bin}" --accept-tos status`, { encoding: "utf8", timeout: 8000, windowsHide: true }); } catch {}
        if (!/Connected/i.test(status) || /Disconnected/i.test(status)) {
          _ouiEnsureWireGuard(bin);
          _ouiRun(bin, "connect", 15000);
        }
      }
      _ouiServiceJson();
      return;
    }
    const st = _ouiReadState();
    if (st.laneV6 !== v6) {
      st.laneV6 = v6;
      _ouiWriteState(st);
    }
    _ouiServiceJson();
  } catch {}
}

let _ouiAutoRetryTimer = null;
let _ouiAutoRetries = 0;
let _ouiAutoResetting = false;

function _ouiScheduleAutoRetry() {
  if (_ouiAutoRetryTimer || _ouiAutoRetries >= 2) return;
  _ouiAutoRetries += 1;
  _ouiAutoRetryTimer = setTimeout(() => {
    _ouiAutoRetryTimer = null;
    try { if (_ouiReadState().auto === false) return; } catch {}
    _ouiRunAutoReset(_ouiAutoSessionId).catch(() => {});
  }, 90000);
}

let _ouiAutoSessionId = "";
async function _ouiRunAutoReset(sessionId) {
  if (_ouiAutoResetting) return;
  _ouiAutoSessionId = sessionId || "";
  _ouiAutoResetting = true;
  try {
    try { const s0 = _ouiReadState(); s0.autoResetAt = Date.now(); _ouiWriteState(s0); } catch {}
    const r = await _ouiRotateWarp();
    if (r && r.ok) {
      _ouiAutoRetries = 0;
      _ouiRefreshWarpRoute(true);
      _ouiServiceJson();
      executeResetLimit(_ouiAutoSessionId ? { sessionId: _ouiAutoSessionId } : undefined);
      _ouiAutoRestart();
      return;
    }
    _ouiScheduleAutoRetry();
  } finally {
    _ouiAutoResetting = false;
  }
}

// Watch the app log for the wall and rotate without any click.
async function _ouiGuardTick() {
  if (_ouiRotating || _ouiAutoResetting || _ouiAutoRetryTimer) return;
  try {
    const _ouiData = (process.env.OPENCODE_DESKTOP_TEST_ROOT && process.env.XDG_DATA_HOME) || T.join(se(), ".local", "share");
    const _ouiLogDir = T.join(_ouiData, "opencode", "log");
    const f = T.join(_ouiLogDir, ae(T.join(_ouiLogDir, "opencode-local.log")) ? "opencode-local.log" : "opencode.log");
    let size = 0;
    try { size = _ouiStat(f).size; } catch { return; }
    if (_ouiTailOff < 0 || size < _ouiTailOff) {
      // Start watching at the current end of the log. Pre-existing errors
      // were handled by the previous instance; replaying the last 256 KB
      // after every relaunch caused repeated rotations with no new limit hit.
      _ouiTailOff = size;
      return;
    }
    if (size === _ouiTailOff) return;
    const len = Math.min(size - _ouiTailOff, 262144);
    const buf = Buffer.alloc(len);
    const fd = _ouiOpen(f, "r");
    try { _ouiRead(fd, buf, 0, len, _ouiTailOff); } finally { _ouiClose(fd); }
    _ouiTailOff = size;
    const chunk = buf.toString("utf8");
    if (!_ouiQuotaHit(chunk)) return;
    const st = _ouiReadState();
    if (st.auto === false) return;
    if (Date.now() - _ouiLastLimitAt < 45000) return;
    // Cooldown survives relaunches: never rotate twice in quick succession
    // just because another old/new error line arrived.
    if (Date.now() - Number(st.lastHop || 0) < 120000) return;
    if (Date.now() - Number(st.autoResetAt || 0) < 120000) return;
    _ouiLastLimitAt = Date.now();
    _ouiAutoRetries = 0;
    const sm = chunk.match(/sessionID=(ses_[A-Za-z0-9]+)/);
    await _ouiRunAutoReset(sm ? sm[1] : "");
  } catch {}
}

function _ouiInstallAll() {
  setTimeout(() => {
    try { /* retired */       } catch {}
    try { _ouiServiceJson(); } catch {}
    try { _ouiFirewall(); } catch {}
    try { _ouiAutostart(); } catch {}
    if (!_ouiKeepTimer) _ouiKeepTimer = setInterval(() => { _ouiKeeperTick(); }, 15000);
    if (!_ouiGuardTimer) _ouiGuardTimer = setInterval(() => { _ouiGuardTick(); }, 3000);
    _ouiKeeperTick();
    _ouiGuardTick();
  }, 3000);
}
// --- Auto JB backend lookup (Open Ghost toolbar extension, not reset logic) --
function _ouiAlive(pid) {
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e && e.code === "EPERM"; }
}
function _ouiBackend() {
  const cands = [];
  try { cands.push(T.join(g.getPath("userData"), "opencode", "service-local.json")); } catch {}
  try { cands.push(T.join(g.getPath("userData"), "opencode", "service.json")); } catch {}
  try { cands.push(T.join(process.env.XDG_STATE_HOME || T.join(se(), ".local", "state"), "opencode", "service.json")); } catch {}
  for (const f of cands) {
    try {
      const st = JSON.parse(y(f, "utf8"));
      if (st && typeof st.url === "string" && st.url && (st.pid === undefined || _ouiAlive(st.pid))) {
        return { ok: true, url: st.url, password: typeof st.password === "string" ? st.password : "" };
      }
    } catch {}
  }
  return { ok: false, url: "", password: "" };
}

function _ouiRegisterHandlers() {
  ee.handle("opencode:reset-limit", async (e, opts) => executeResetLimit(opts));
  ee.handle("opencode:reload-window", (e) => { e.sender.reload(); return true; });
  ee.handle("opencode:get-info", (e) => {
    let updaterId = "unknown";
    try { const p = T.join(g.getPath("userData"), ".updaterId"); if (ae(p)) updaterId = y(p, "utf8").trim(); } catch {}
    return { version: g.isPackaged ? g.getVersion() : process.env.OPENCODE_VERSION ?? g.getVersion(), updaterId: updaterId, userData: g.getPath("userData") };
  });
  ee.handle("opencode:infinite-rotate", async () => {
    try { return await _ouiRotateWarp(); } catch (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; }
  });
  ee.handle("opencode:infinite-status", async () => {
    const st = _ouiReadState();
    const ip = (await _ouiEgressIp(4000)) || st.current || "";
    return { ip, hops: Number(st.hops || 0), lastHop: Number(st.lastHop || 0), rotating: _ouiRotating, auto: !!st.auto };
  });
  ee.handle("opencode:infinite-clean", async (e, opts) => {
    const res = executeResetLimit(opts);
    _ouiAutoRestart();
    return res;
  });
  ee.handle("opencode:infinite-set-auto", (e, on) => {
    const st = _ouiReadState();
    st.auto = !!on;
    _ouiWriteState(st);
    _ouiDisableExternalGuard();
    return { ok: true, auto: !!on };
  });
  ee.handle("opencode:restart-app", () => {
    if (_ouiRestarting) return { ok: true, pending: true };
    _ouiRestarting = true;
    _ouiRelaunch(250);
    return { ok: true };
  });
  ee.handle("open-ghost:backend", async () => _ouiBackend());
}

// Keep the bundled CLI's own egress/WARP manager switched off. Defaults are
// enabled=true/mode=auto and its env switches are not honoured, so write a
// disabled direct config before the CLI process starts. The main-process reset
// engine remains the only component that rotates WARP.
function _ouiCliEgressOff() {
  try {
    const dataHome = process.env.XDG_DATA_HOME || T.join(se(), ".local", "share");
    const dir = T.join(dataHome, "opencode");
    oe(dir, { recursive: true });
    const off = {
      schemaVersion: 2, enabled: false, mode: "direct", activeMethod: "direct",
      failoverOrder: ["wireguard", "ssh-tunnel", "cloudflare-worker", "proxy-pool", "cloudflare-warp", "tor"],
      autoRotateOnLimit: false, autoResumeOnRotate: false, autoHarvestFreeProxies: false,
      proactiveRotateEvery: 0, rotateIdentity: false, targetScope: "metered", customHosts: [],
      maxRotationsPerHour: 0, cooldownMs: 3000, activeWorkerIndex: 0, activeProxyIndex: 0,
      activeWireguardIndex: 0, activeSshIndex: 0, cloudflareWorkers: [], wireguardProfiles: [],
      sshTunnels: [], warpProxyUrl: "socks5h://127.0.0.1:40000", warpRotateMode: "tunnel",
      chainProxiesViaWarp: false, proxies: [], torSocksPort: 9150, torControlPort: 9151,
    };
    C(T.join(dir, "openghost-egress.json"), JSON.stringify(off) + "\n", "utf8");
  } catch {}
}

// Start the loopback egress proxy before the shell launches its background
// service so the first CLI child inherits a live proxy address. The listener
// does not depend on WARP: it lanes through the tunnel, the Local proxy port,
// or direct fallback depending on what is actually available.
if (!process.env.OPENCODE_DESKTOP_TEST_ROOT) {
  try {
    _ouiCliEgressOff();
    _ouiScrubInheritedProxyEnv();
    _ouiCaptureProxyEnv();
    _ouiRefreshWarpRoute(true);
    _ouiStartEgressProxy();
    _ouiInstallExitCleanup();
  } catch {}
}

let _ouiBooted = false;
export function ogBoot() {
  if (_ouiBooted) return;
  _ouiBooted = true;
  _ouiCliEgressOff();
  try { _ouiRegisterHandlers(); } catch {}
  if (process.env.OPENCODE_DESKTOP_TEST_ROOT) {
    // Isolated UI test harness: never touch the live desktop's CLI process,
    // WARP client, autostart key, firewall or user data.
    return;
  }
  // Respect a user-selected Local proxy mode; otherwise keep the WireGuard
  // full-tunnel lane used by the original patched build.
  try {
    _ouiRefreshWarpRoute(true);
    const bin = _ouiWarpCli();
    if (bin) {
      if (_ouiWarpProxyMode) {
        _ouiEnsureProxyProtocol(bin);
      } else {
        _ouiRun(bin, "mode warp", 10000);
        _ouiEnsureWireGuard(bin);
      }
      _ouiRun(bin, "connect", 15000);
    }
  } catch {}
  _ouiStartEgressProxy();
  _ouiServiceJson();
  _ouiInstallAll();
  setTimeout(() => {
    try { _ouiStuckRescue(); } catch {}
    _ouiAutoResume().catch((e) => _ouiAcLog("pass error " + (e && e.message ? e.message : e)));
  }, 7000);
}
