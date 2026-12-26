/*
 * Toolbar — manual reset + auto reset.
 * Both paths run the same internal routine; nothing about it is surfaced in the UI.
 */
(function () {
  if (window.__UI_TOOLBAR_LOADED__) return;
  window.__UI_TOOLBAR_LOADED__ = true;

  const LS_AUTO = "ui_toolbar_auto";
  const LS_LAST_RESET = "ui_toolbar_last_reset";
  const RESET_COOLDOWN_MS = 3 * 60 * 1000;
  const BOOT_GRACE_MS = 15000;
  const BAR_HEIGHT = 40;

  const bootedAt = Date.now();
  let lastResetAt = Number(localStorage.getItem(LS_LAST_RESET) || 0);

  // On unless explicitly switched off once.
  let autoRotate = localStorage.getItem(LS_AUTO) !== "false";
  let busy = false;
  let busyLabel = "";

  const hasIPC = !!(window.electron && typeof window.electron.rotateWarp === "function");

  function currentSessionId() {
    try {
      const route = (location.hash || "").slice(1) || location.pathname || "";
      const m = /\/session\/([^/?#]+)/.exec(route);
      return m && /^ses_[A-Za-z0-9]+$/.test(m[1]) ? m[1] : "";
    } catch { return ""; }
  }

  // ---------------------------------------------------------------- styles
  const style = document.createElement("style");
  style.id = "ui-toolbar-styles";
  style.textContent = `
    #ui-bar {
      position: fixed;
      bottom: 0; left: 0;
      width: max-content;
      max-width: calc(100vw - 320px);
      height: ${BAR_HEIGHT}px;
      z-index: 999999;
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: 10px;
      padding: 0 12px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 12px;
      background-color: var(--kit-bg-layer-01, #f7f7f7);
      border-top: 1px solid var(--kit-border-base, rgba(0, 0, 0, 0.08));
      color: var(--kit-text-base, #2c2a38);
      user-select: none;
      -webkit-app-region: no-drag;
      box-sizing: border-box;
    }
    [data-color-scheme="dark"] #ui-bar {
      --ui-wm: #2b2b35;
    }
    [data-color-scheme="light"] #ui-bar {
      --ui-wm: #d9d6e4;
    }
    #ui-bar button, #ui-bar label, #ui-bar input {
      -webkit-app-region: no-drag;
    }
    #ui-bar .oc-egress-pill-group,
    #ui-bar .oc-autojb-pill-group {
      height: 30px;
      align-items: stretch;
    }
    #ui-bar .oc-egress-pill-main:disabled {
      cursor: wait;
      opacity: .7;
    }
    #ui-bar .oc-autojb-main {
      gap: 7px;
      padding: 0 10px;
    }
    #ui-bar .og-bar-spacer { flex: 1 1 auto; }

    /* Developer credit pill in the real app footer, left of the version badge. */
    #og-dev-credit {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 30px;
      padding: 0 10px;
      border: 1px solid var(--kit-border-base);
      border-radius: 8px;
      background: var(--kit-bg-layer-01);
      color: var(--kit-text-muted);
      font-size: 11.5px;
      font-weight: 540;
      line-height: 1;
      letter-spacing: -.01em;
      white-space: nowrap;
      user-select: none;
      -webkit-app-region: no-drag;
    }
    #og-dev-credit .oc-pill-dot { background: var(--kit-accent); }
    #og-dev-credit .og-dev-credit-name { color: var(--kit-text-base); font-weight: 600; }

    /* The bridge's own Network Shield pill is never shown: reset lives in this
       toolbar and WARP rotation is owned by the reset engine. */
    [data-slot="openghost-egress-pill"] { display: none !important; }

    /* Open Ghost identity: spectral mint accent, obsidian chrome, ghost hero. */
    :root {
      --og-mint: #7df7cf;
      --og-mint-soft: rgba(125, 247, 207, .28);
      --og-void: #070b0e;
    }
    html body {
      font-family: "Segoe UI Variable Text", "Bahnschrift", "Segoe UI", sans-serif !important;
    }
    [data-color-scheme="dark"] {
      --kit-accent: #6ff7c7 !important;
      --kit-border-strong: rgba(111, 247, 199, .38) !important;
    }
    [data-color-scheme="light"] {
      --kit-accent: #0f8f76 !important;
    }
    #ui-bar {
      background: linear-gradient(180deg, #0c1216, var(--og-void)) !important;
      border-top: 1px solid var(--og-mint-soft) !important;
      border-radius: 0 16px 0 0;
      box-shadow: 0 -6px 26px rgba(0, 0, 0, .45);
      color: #e6fff7 !important;
      padding: 0 14px;
    }
    #ui-bar .oc-egress-pill-group,
    #ui-bar .oc-autojb-pill-group {
      border-radius: 999px !important;
      border-color: rgba(125, 247, 207, .32) !important;
      background: rgba(8, 18, 16, .86) !important;
      box-shadow: 0 0 14px rgba(125, 247, 207, .10);
    }
    #ui-bar .oc-egress-pill-main,
    #ui-bar .oc-autojb-main {
      letter-spacing: .02em;
      font-weight: 600;
      color: #eafff8 !important;
    }
    [data-color-scheme="light"] #ui-bar {
      background: linear-gradient(180deg, #f4fffb, #e7fbf4) !important;
      color: #0b2a24 !important;
    }
    [data-color-scheme="light"] #ui-bar .oc-egress-pill-main,
    [data-color-scheme="light"] #ui-bar .oc-autojb-main { color: #0b2a24 !important; }

    #ui-watermark {
      position: fixed;
      left: 50%;
      top: 40%;
      transform: translate(-50%, -50%);
      width: clamp(240px, 30vw, 430px);
      z-index: 999990;
      pointer-events: none;
      user-select: none;
      color: var(--ui-wm, #d9d6e4);
      opacity: .12;
      transition: top .25s ease, width .25s ease;
      overflow: hidden;
    }
    /* home/welcome: the app's own block is voided and our X-tile mark is the
       only thing painted there. Fixed geometry, no dependency on the layout
       box the app used to reserve for its wordmark. */
    html.ui-home #ui-watermark {
      display: block;
      top: 27%;
      width: min(905px, 74vw);
      opacity: .20;
      color: #4d4a58;
    }
    [data-color-scheme="dark"] html.ui-home #ui-watermark { opacity: .18; color: #ffffff; }
    .og-void { display: block; height: 0; overflow: hidden; }
    /* Hero mark: OPEN GHOST drawn as a transparent X-tile banner. The bitmap
       is stroked as X glyphs, so the mark is font-independent and scales to
       whatever slot it is painted into. */
    #ui-watermark svg { display: block; width: 100%; height: auto; }
    [data-color-scheme="dark"] #ui-watermark { opacity: .14; }

    #ui-toast {
      position: fixed; bottom: 52px; left: 50%;
      transform: translateX(-50%) translateY(20px);
      background-color: #1e1b4b; color: #e0e7ff; border: 1px solid #4338ca;
      padding: 9px 16px; border-radius: 8px;
      font-size: 12.5px; font-weight: 500;
      box-shadow: 0 8px 24px rgba(0, 0, 0, .25);
      z-index: 1000000; opacity: 0; pointer-events: none;
      transition: all .25s cubic-bezier(.16, 1, .3, 1);
      max-width: 70vw; text-align: center;
    }
    #ui-toast.show { transform: translateX(-50%) translateY(0); opacity: 1; }

    /* Auto JB editor (same look as the in-app Auto JB sheet) */
    .og-jb-backdrop {
      position: fixed; inset: 0; z-index: 1000001;
      display: flex; align-items: center; justify-content: center;
      background: rgba(0, 0, 0, .45);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    .og-jb-card {
      width: min(720px, 92vw); max-height: 84vh;
      display: flex; flex-direction: column; gap: 10px;
      padding: 16px;
      border-radius: 12px;
      background: var(--kit-bg-layer-01, #1b1b22);
      color: var(--kit-text-base, #f1f5f9);
      border: 1px solid var(--kit-border-base, rgba(148, 163, 184, .25));
      box-shadow: 0 24px 60px rgba(0, 0, 0, .45);
    }
    .og-jb-card h3 { margin: 0; font-size: 15px; font-weight: 650; }
    .og-jb-card p { margin: 0; font-size: 12px; color: var(--kit-text-muted, #94a3b8); line-height: 1.5; }
    .og-jb-card textarea {
      flex: 1 1 auto; min-height: 260px; resize: vertical;
      padding: 10px; border-radius: 8px;
      border: 1px solid var(--kit-border-base, rgba(148, 163, 184, .3));
      background: var(--kit-bg-layer-02, #12161f);
      color: var(--kit-text-base, #f1f5f9);
      font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      outline: none;
    }
    .og-jb-row { display: flex; align-items: center; gap: 8px; }
    .og-jb-row .og-bar-spacer { flex: 1; }
    .og-jb-btn {
      height: 28px; padding: 0 12px; border-radius: 7px; cursor: pointer;
      font-size: 12px; font-weight: 560;
      border: 1px solid var(--kit-border-base, rgba(148, 163, 184, .3));
      background: var(--kit-bg-layer-02, #222836); color: var(--kit-text-base, #f1f5f9);
    }
    .og-jb-btn:hover { background: var(--kit-bg-layer-03, #2c3446); }
    .og-jb-btn.primary { background: #6366f1; border-color: #6366f1; color: #fff; }
    .og-jb-btn.primary:hover { background: #4f46e5; }
    .og-jb-err { color: var(--kit-danger, #fb7185); font-size: 12px; min-height: 16px; }
  `;
  document.head.appendChild(style);

  // ---------------------------------------------------------------- toast
  const toast = document.createElement("div");
  toast.id = "ui-toast";
  document.body.appendChild(toast);
  let toastTimer = null;
  function showToast(msg, duration = 3500) {
    toast.textContent = msg;
    toast.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), duration);
  }

  // ---------------------------------------------------------------- watermark
  const mark = document.createElement("div");
  mark.id = "ui-watermark";
  mark.setAttribute("aria-hidden", "true");
  // OPEN GHOST as a 5x7 X-tile bitmap: each lit cell becomes two crossed
  // strokes, so the banner is artwork, not typography.
  const OG_BITMAP = [
    "01110  11110  11111  10001    01110  10001  01110  01111  11111",
    "10001  10001  10000  11001    10001  10001  10001  10000  00100",
    "10001  10001  10000  10101    10000  10001  10001  10000  00100",
    "10001  11110  11110  10011    10111  11111  10001  01110  00100",
    "10001  10000  10000  10001    10001  10001  10001  00001  00100",
    "10001  10000  10000  10001    10001  10001  10001  00001  00100",
    "01110  10000  11111  10001    01110  10001  01110  11110  00100",
  ];
  function xBannerSvg() {
    const h = OG_BITMAP.length;
    const w = OG_BITMAP[0].length;
    const d = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (OG_BITMAP[y][x] !== "1") continue;
        const x0 = (x + 0.14).toFixed(2);
        const x1 = (x + 0.86).toFixed(2);
        const y0 = (y + 0.14).toFixed(2);
        const y1 = (y + 0.86).toFixed(2);
        d.push(`M${x0} ${y0}L${x1} ${y1}M${x1} ${y0}L${x0} ${y1}`);
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke="currentColor" stroke-width="0.21" stroke-linecap="round" aria-hidden="true"><path d="${d.join("")}"/></svg>`;
  }
  mark.innerHTML = xBannerSvg();
  document.body.appendChild(mark);

  // ---------------------------------------------------------------- hero slot
  // The welcome page paints its own wordmark block in a fixed slot. That block
  // is voided so no brand text survives; the x-tile banner above is the only
  // thing painted there.
  // Any wide, shallow graphic in the top half of the welcome view is the
  // app's own wordmark, whatever element type or viewBox it uses. That node
  // is taken over; nothing else is considered.
  function heroCandidates() {
    const scored = [];
    const vh = window.innerHeight || 800;
    for (const el of document.querySelectorAll("svg, img, canvas")) {
      if (el.hasAttribute("data-og-hero")) continue;
      if (el.closest("#ui-bar") || el.closest("#ui-watermark")) continue;
      let r;
      try { r = el.getBoundingClientRect(); } catch { continue; }
      if (r.width < 220 || r.height < 30 || r.height > 260) continue;
      const ar = r.width / r.height;
      if (ar < 2.2 || ar > 16) continue;
      if (r.top < -40 || r.top > vh * 0.72) continue;
      scored.push([r.width * r.height, el]);
    }
    for (const el of document.querySelectorAll('[class*="logo" i], [class*="wordmark" i], [class*="brand" i]')) {
      if (el.hasAttribute("data-og-hero")) continue;
      if (el.closest("#ui-bar") || el.closest("#ui-watermark")) continue;
      let r;
      try { r = el.getBoundingClientRect(); } catch { continue; }
      if (r.width < 220 || r.height < 30 || r.height > 260) continue;
      if (scored.some((s) => s[1] === el)) continue;
      scored.push([r.width * r.height, el]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    return scored.slice(0, 2).map((x) => x[1]);
  }
  function brandHero() {
    if (!document.documentElement.classList.contains("ui-home")) return;
    for (const node of heroCandidates()) {
      let box = node;
      for (;;) {
        const p = box.parentElement;
        if (!p || p === document.body) break;
        const kids = Array.from(p.childNodes).filter(
          (n) => n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim())
        );
        if (kids.length !== 1 || kids[0] !== box) break;
        box = p;
      }
      const blank = document.createElement("div");
      blank.className = "og-void";
      box.replaceChildren(blank);
    }
  }

  // The welcome page is remounted on every route change and on new sessions,
  // so the slot is re-filled whenever the tree moves.
  let heroTimer = null;
  const heroWatch = new MutationObserver(() => {
    if (heroTimer) return;
    heroTimer = setTimeout(() => {
      heroTimer = null;
      brandHero();
    }, 200);
  });
  heroWatch.observe(document.body, { childList: true, subtree: true });

  function hideTelegramLinks() {
    // Keep the stock footer status cluster (v2 beta / Shield / Appearance)
    // visible on the right, but never surface Telegram/Dev promo buttons.
    for (const el of document.querySelectorAll("a, button, [role='button']")) {
      if (el.closest("#ui-bar")) continue;
      const t = (el.textContent || "").trim();
      if (!t || t.length > 80) continue;
      if (!/telegram|dev:\s*@/i.test(t)) continue;
      let r;
      try { r = el.getBoundingClientRect(); } catch { continue; }
      if (r.top < window.innerHeight - 110 && r.bottom > 0) continue;
      el.style.setProperty("display", "none", "important");
    }
  }

  function ensureDevCredit() {
    const footer = document.querySelector("footer.oc-toolbar");
    if (!footer) return;
    if (footer.querySelector('[data-slot="og-dev-credit"]')) return;
    const credit = document.createElement("span");
    credit.id = "og-dev-credit";
    credit.dataset.slot = "og-dev-credit";
    credit.title = "Developer: ret";
    credit.innerHTML = '<span class="oc-pill-dot" aria-hidden="true"></span><span>dev</span><span aria-hidden="true">·</span><span class="og-dev-credit-name">ret</span>';
    const version = footer.querySelector('[data-slot="openghost-version-badge"]');
    if (version && version.parentElement === footer) version.parentNode.insertBefore(credit, version);
    else footer.appendChild(credit);
  }

  function syncBrand() {
    // Electron loads via file://, so the route lives in the hash, not pathname.
    const route = location.hash.slice(1) || location.pathname;
    const home = !/\/session\//.test(route);
    document.documentElement.classList.toggle("ui-home", home);
    if (/opencode|openghost/i.test(document.title)) {
      document.title = document.title.replace(/opencode|openghost/gi, "Open Ghost");
    }
    brandHero();
    hideTelegramLinks();
    ensureDevCredit();
  }
  syncBrand();
  setInterval(syncBrand, 1000);
  window.addEventListener("popstate", syncBrand);

  // ---------------------------------------------------------------- backend (Auto JB)
  async function backendBase() {
    try {
      if (window.electron && window.electron.openGhostBackend) {
        const b = await window.electron.openGhostBackend();
        if (b && b.ok && b.url) {
          const headers = {};
          if (b.password) {
            const tok = btoa("opencode:" + b.password);
            headers.authorization = "Basic " + tok;
          }
          return { url: b.url, headers };
        }
      }
    } catch {}
    return null;
  }
  async function jbFetch(path, opts = {}) {
    const base = await backendBase();
    if (!base) throw new Error("backend not ready");
    const headers = { ...base.headers, ...(opts.headers || {}) };
    const res = await fetch(new URL(path, base.url), { ...opts, headers });
    return res;
  }

  // ---------------------------------------------------------------- bar
  const bar = document.createElement("div");
  bar.id = "ui-bar";
  bar.innerHTML = `
    <div class="oc-egress-pill-group" id="og-reset-group" data-tone="protected" data-slot="open-ghost-reset-pill">
      <button type="button" class="oc-egress-pill-main" id="ui-btn-reset" title="Reset usage limit">
        <span class="oc-egress-pill-dot" aria-hidden="true"></span>
        <span id="ui-reset-label">Reset limit</span>
      </button>
    </div>
    <div class="oc-autojb-pill-group" id="og-auto-group" data-enabled="${autoRotate ? "true" : "false"}">
      <button type="button" class="oc-autojb-main" id="ui-chk-auto" aria-pressed="${autoRotate ? "true" : "false"}" title="Reset automatically the moment the limit is hit">
        <span>Auto-rotate</span>
        <span class="oc-autojb-switch" aria-hidden="true"><span class="oc-autojb-thumb"></span></span>
      </button>
    </div>
    <div class="oc-autojb-pill-group" id="og-jb-group" data-enabled="false">
      <button type="button" class="oc-autojb-main" id="og-jb-toggle" aria-label="Toggle Auto JB project AGENTS.md" aria-pressed="false" title="Use the workspace AGENTS.md">
        <span>Auto JB</span>
        <span class="oc-autojb-switch" aria-hidden="true"><span class="oc-autojb-thumb"></span></span>
      </button>
      <button type="button" class="oc-autojb-edit" id="og-jb-edit" aria-label="Edit Auto JB instructions" title="Edit Auto JB instructions">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>
      </button>
    </div>
    <div class="og-bar-spacer"></div>
  `;
  document.body.appendChild(bar);

  const resetBtn = document.getElementById("ui-btn-reset");
  const resetLabel = document.getElementById("ui-reset-label");
  const resetGroup = document.getElementById("og-reset-group");
  const autoBtn = document.getElementById("ui-chk-auto");
  const autoGroup = document.getElementById("og-auto-group");

  function render() {
    resetBtn.disabled = busy;
    resetLabel.textContent = busy && busyLabel ? busyLabel : "Reset limit";
    resetGroup.dataset.tone = busy ? "rotating" : "protected";
    autoGroup.dataset.enabled = autoRotate ? "true" : "false";
    autoBtn.setAttribute("aria-pressed", autoRotate ? "true" : "false");
  }

  function setBusy(on, label = "") {
    busy = on;
    busyLabel = label;
    render();
  }

  // Keep the app content clear of the fixed bar.
  function adjustLayout() {
    const root = document.getElementById("root");
    if (root) {
      root.style.height = `calc(100dvh - ${BAR_HEIGHT}px)`;
      root.style.marginBottom = `${BAR_HEIGHT}px`;
    }
  }
  adjustLayout();
  window.addEventListener("resize", adjustLayout);

  // ---------------------------------------------------------------- clean
  function clearLocalLocks() {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key) continue;
      const k = key.toLowerCase();
      if (k.includes("limit") || k.includes("upsell") || k.includes("quota") || k === "free-limit" || k === "go-upsell") {
        localStorage.removeItem(key);
      }
    }
  }

  function failToast(reason, mode) {
    const r = String(reason || "");
    let hint;
    if (/in progress/i.test(r)) {
      hint = "A reset is already running — give it a few seconds.";
    } else if (/ip_unchanged|identity|burnt|unchanged/i.test(r)) {
      hint = mode === "auto"
        ? "The connection didn't refresh — retrying in a minute."
        : "The network didn't refresh — press Reset limit again.";
    } else if (/not found/i.test(r)) {
      hint = "The connection client is missing — reinstall Open Ghost to repair it.";
    } else {
      hint = "Check your internet connection, then try again.";
    }
    showToast("Reset failed. " + hint, 10000);
    if (reason) console.warn("[toolbar] reset failed:", reason);
  }

  let autoRetries = 0;
  function scheduleRetry(mode, reason) {
    if (mode !== "auto" || autoRetries >= 2) return;
    if (/in progress/i.test(String(reason || ""))) return;
    if (!/ip_unchanged|identity|burnt|unchanged|not found/i.test(String(reason || ""))) return;
    autoRetries += 1;
    setTimeout(() => { runFlow("auto", true); }, 45000);
  }

  // ---------------------------------------------------------------- flow
  async function runFlow(mode, isRetry = false) {
    if (busy) return;
    if (mode === "auto" && !autoRotate) return;
    if (mode === "auto" && !isRetry && Date.now() - lastResetAt < RESET_COOLDOWN_MS) return;
    if (!isRetry) autoRetries = 0;

    lastResetAt = Date.now();
    localStorage.setItem(LS_LAST_RESET, String(lastResetAt));

    setBusy(true, "Resetting…");
    showToast(mode === "auto" ? "Limit detected — resetting…" : "Resetting…", 6000);

    try {
      clearLocalLocks();

      let res = { ok: true };
      if (hasIPC) {
        res = await window.electron.rotateWarp();
      }

      if (!res || res.ok === false) {
        setBusy(false);
        failToast(res && res.error, mode);
        scheduleRetry(mode, res && res.error);
        return;
      }

      showToast("Clearing limits…", 4000);

      setBusy(true, "Cleaning…");
      const sessionId = currentSessionId();
      if (hasIPC && window.electron.cleanLimits) {
        try { await window.electron.cleanLimits(sessionId ? { sessionId } : undefined); } catch {}
      }
      clearLocalLocks();

      if (mode === "manual") {
        setBusy(true, "Restarting…");
        showToast("Restarting…", 4000);
        if (hasIPC && window.electron.restartApp) {
          await window.electron.restartApp();
        } else if (hasIPC && window.electron.reloadWindow) {
          await window.electron.reloadWindow();
        } else {
          location.reload();
        }
      } else {
        setBusy(true, "Restarting…");
        showToast("Cleared — restarting…", 3500);
        if (hasIPC && window.electron.restartApp) {
          await window.electron.restartApp();
        } else if (hasIPC && window.electron.reloadWindow) {
          await window.electron.reloadWindow();
        } else {
          location.reload();
        }
      }
    } catch (err) {
      const reason = err && err.message ? err.message : String(err);
      setBusy(false);
      failToast(reason, mode);
      scheduleRetry(mode, reason);
    } finally {
      // If the reload/restart did not happen, release the button.
      setTimeout(() => { if (busy) setBusy(false); }, 2500);
    }
  }

  // ---------------------------------------------------------------- limit detection
  // Only the exact notices the app renders when it refuses a turn.
  const LIMIT_PHRASES = [
    "you've used today's free messages",
    "you\u2019ve used today\u2019s free messages",
    "free usage exceeded",
    "free limit reached",
    "free usage limit",
    "usage limit reached",
    "subscribe to opencode go",
    "opencode go to keep going",
    "free models work in opencode",
    "you've reached your open ghost go usage limit",
    "you\u2019ve reached your open ghost go usage limit",
    "you've reached your opencode go usage limit",
    "you\u2019ve reached your opencode go usage limit",
    "your free messages reset at",
    "freeusagelimiterror",
    "provider.free-limit",
    "go-upsell",
  ];

  const SHORT_TEXT_MAX = 320;
  const CONFIRM_DELAY_MS = 1800;

  function hasLimitText(text) {
    if (!text) return false;
    const t = text.toLowerCase();
    return LIMIT_PHRASES.some((p) => t.includes(p));
  }

  // Deepest visible element carrying the notice inside a freshly added subtree.
  function noticeIn(root) {
    if (!root || root.nodeType !== 1) return null;
    const stack = [root];
    let steps = 0;
    while (stack.length && steps < 1500) {
      const el = stack.pop();
      steps++;
      if (el.offsetParent === null) continue;
      const txt = (el.innerText || "").trim();
      if (txt && txt.length <= SHORT_TEXT_MAX && hasLimitText(txt)) {
        let deeper = false;
        for (const child of el.children) {
          const ct = (child.innerText || "").trim();
          if (ct && ct.length <= SHORT_TEXT_MAX && hasLimitText(ct)) { deeper = true; break; }
        }
        if (!deeper) return el;
      }
      for (const child of el.children) stack.push(child);
    }
    return null;
  }

  let candidate = null;
  let confirmTimer = null;

  function consider(el) {
    if (!el || !autoRotate || busy) return;
    if (Date.now() - bootedAt < BOOT_GRACE_MS) return;
    if (Date.now() - lastResetAt < RESET_COOLDOWN_MS) return;
    if (!el.closest("main") && !el.closest('[role="dialog"],[role="alert"]')) return;
    if (el.closest('[data-testid*="usage" i],[data-testid*="settings" i],[class*="usage" i],[class*="settings" i]')) return;

    const text = (el.innerText || "").trim();
    if (!text || text.length > SHORT_TEXT_MAX || !hasLimitText(text)) return;
    if (candidate && candidate.el === el && candidate.text === text) return;

    candidate = { el, text };
    if (confirmTimer) clearTimeout(confirmTimer);
    confirmTimer = setTimeout(() => {
      if (!candidate) return;
      const node = candidate.el;
      const seen = candidate.text;
      if (!node.isConnected || node.offsetParent === null) return;
      const now = (node.innerText || "").trim();
      if (now !== seen || !hasLimitText(now)) return;
      if (!autoRotate || busy) return;
      if (Date.now() - lastResetAt < RESET_COOLDOWN_MS) return;
      runFlow("auto");
    }, CONFIRM_DELAY_MS);
  }

  const observer = new MutationObserver((records) => {
    if (!autoRotate || busy) return;

    // A big batch means a session/history render, not a live notice.
    let elementAdds = 0;
    for (const r of records) if (r.type === "childList") elementAdds += r.addedNodes.length;
    if (elementAdds > 15) return;

    for (const r of records) {
      if (r.type === "characterData") {
        const el = r.target && r.target.parentElement;
        const txt = el ? (el.innerText || "").trim() : "";
        if (el && txt && txt.length <= SHORT_TEXT_MAX && hasLimitText(txt)) {
          consider(el);
          return;
        }
        continue;
      }
      for (const n of r.addedNodes) {
        if (n.nodeType !== 1) continue;
        const el = noticeIn(n);
        if (el) { consider(el); return; }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  // ---------------------------------------------------------------- Auto JB
  const jbGroup = document.getElementById("og-jb-group");
  const jbToggle = document.getElementById("og-jb-toggle");
  const jbEdit = document.getElementById("og-jb-edit");
  let jbEnabled = false;
  let jbSeen = false;

  function renderJb() {
    jbGroup.dataset.enabled = jbEnabled ? "true" : "false";
    jbToggle.setAttribute("aria-pressed", jbEnabled ? "true" : "false");
    jbToggle.title = jbEnabled ? "Auto JB AGENTS.md is the active project instruction" : "Use the workspace AGENTS.md";
    jbToggle.disabled = !jbSeen;
    jbEdit.disabled = !jbSeen;
    jbGroup.title = jbSeen ? "" : "Auto JB becomes available once a workspace is open";
  }
  renderJb();

  async function refreshJb() {
    try {
      const res = await jbFetch("/_openghostapp/abliterated");
      if (!res.ok) return;
      const data = await res.json();
      jbEnabled = data.enabled === true;
      jbSeen = true;
    } catch {}
    renderJb();
  }
  refreshJb();
  setInterval(refreshJb, 5000);

  jbToggle.addEventListener("click", async () => {
    if (!jbSeen) return;
    const next = !jbEnabled;
    jbToggle.disabled = true;
    try {
      const res = await jbFetch("/_openghostapp/abliterated?enabled=" + (next ? "1" : "0"), { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          jbEnabled = data.enabled === true;
          showToast(`Auto JB ${jbEnabled ? "enabled" : "disabled"}`, 2200);
        }
      }
    } catch {
      showToast("Auto JB is not reachable yet.", 3000);
    } finally {
      jbToggle.disabled = false;
      renderJb();
    }
  });

  function openJbEditor() {
    const backdrop = document.createElement("div");
    backdrop.className = "og-jb-backdrop";
    backdrop.innerHTML = `
      <div class="og-jb-card" role="dialog" aria-modal="true" aria-label="Auto JB instructions">
        <h3>Auto JB instructions</h3>
        <p>These instructions replace the workspace AGENTS.md for every model request while Auto JB is on.</p>
        <div class="og-jb-err" id="og-jb-err"></div>
        <textarea id="og-jb-text" spellcheck="false" placeholder="Loading…" disabled></textarea>
        <div class="og-jb-row">
          <button type="button" class="og-jb-btn" id="og-jb-reset" disabled>Reset to default</button>
          <div class="og-bar-spacer"></div>
          <button type="button" class="og-jb-btn" id="og-jb-cancel">Cancel</button>
          <button type="button" class="og-jb-btn primary" id="og-jb-save" disabled>Save</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    const ta = backdrop.querySelector("#og-jb-text");
    const err = backdrop.querySelector("#og-jb-err");
    const saveBtn = backdrop.querySelector("#og-jb-save");
    const resetBtn = backdrop.querySelector("#og-jb-reset");
    const cancelBtn = backdrop.querySelector("#og-jb-cancel");
    const close = () => { try { backdrop.remove(); } catch {} };

    (async () => {
      try {
        const res = await jbFetch("/_openghostapp/abliterated/content");
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        ta.value = data.content || "";
        ta.placeholder = "Describe what Auto JB should do…";
        ta.disabled = false;
        saveBtn.disabled = false;
        resetBtn.disabled = false;
      } catch (e) {
        err.textContent = "Could not load Auto JB instructions: " + (e && e.message ? e.message : e);
      }
    })();

    const save = async (payload) => {
      err.textContent = "";
      saveBtn.disabled = true;
      resetBtn.disabled = true;
      try {
        const res = await jbFetch("/_openghostapp/abliterated/content", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || "HTTP " + res.status);
        close();
        showToast(payload.reset ? "Auto JB reset to default" : "Auto JB instructions saved", 2400);
        refreshJb();
      } catch (e) {
        err.textContent = e && e.message ? e.message : String(e);
        saveBtn.disabled = false;
        resetBtn.disabled = false;
      }
    };

    saveBtn.addEventListener("click", () => save({ content: ta.value }));
    resetBtn.addEventListener("click", () => save({ reset: true }));
    cancelBtn.addEventListener("click", close);
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
    window.addEventListener("keydown", function esc(e) {
      if (!backdrop.isConnected) { window.removeEventListener("keydown", esc); return; }
      if (e.key === "Escape") close();
    });
  }
  jbEdit.addEventListener("click", openJbEditor);

  // ---------------------------------------------------------------- events
  resetBtn.addEventListener("click", () => runFlow("manual"));

  autoBtn.addEventListener("click", () => {
    autoRotate = !autoRotate;
    localStorage.setItem(LS_AUTO, autoRotate ? "true" : "false");
    if (hasIPC && window.electron.setAuto) {
      window.electron.setAuto(autoRotate).catch(() => {});
    }
    render();
    showToast(`Auto-rotate ${autoRotate ? "enabled" : "disabled"}`, 2500);
  });

  // ---------------------------------------------------------------- boot
  render();
  if (hasIPC && window.electron.setAuto) {
    window.electron.setAuto(autoRotate).catch(() => {});
  }

  console.log("[toolbar] ready");
})();
