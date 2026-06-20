/* ============================================================
   Sweeper — WebUI logic. Vanilla JS, offline, Material Design 3.
   Compatible with KernelSU / KernelSU Next / SukiSU / APatch
   (ksu.exec bridge) and MMRL WebUI-X.   Author: Ömer SÜSİN
   ============================================================ */
"use strict";

const SCRIPTS = "/data/adb/sweeper/scripts/";
const DATA = "/data/adb/sweeper/";
const UAD_URL = "https://raw.githubusercontent.com/Universal-Debloater-Alliance/universal-android-debloater-next-generation/main/resources/assets/uad_lists.json";
let BRIDGE_OK = true;

/* Native HTTP download via the app (works without curl/wget on the device).
   Fetches `url` straight into `dest` (root path) and resolves with the path. */
function hasDownloader() {
  return typeof ksu !== "undefined" && ksu && typeof ksu.download === "function";
}
function nativeDownload(url, dest) {
  return new Promise((resolve, reject) => {
    if (!hasDownloader()) { reject(new Error("no-downloader")); return; }
    const cb = "sw_dl_" + Math.random().toString(36).slice(2) + Date.now();
    let settled = false;
    const cleanup = () => { try { delete window[cb]; } catch (e) { window[cb] = undefined; } };
    window[cb] = (errno, path, err) => {
      if (settled) return; settled = true; cleanup();
      if (Number(errno) === 0) resolve(path || dest); else reject(new Error(err || "download failed"));
    };
    try { ksu.download(url, dest, cb); }
    catch (e) { if (!settled) { settled = true; cleanup(); reject(e); } }
    setTimeout(() => { if (!settled) { settled = true; cleanup(); reject(new Error("timeout")); } }, 90000);
  });
}

/* ============================================================
   Root shell bridge
   ============================================================ */
function hasBridge() {
  return typeof ksu !== "undefined" && ksu && typeof ksu.exec === "function";
}
function exec(command, options) {
  return new Promise((resolve) => {
    if (!hasBridge()) { resolve({ errno: -1, stdout: "", stderr: "no-bridge" }); return; }
    const cb = "sweeper_cb_" + Math.random().toString(36).slice(2) + Date.now();
    let settled = false;
    const cleanup = () => { try { delete window[cb]; } catch (e) { window[cb] = undefined; } };
    window[cb] = (errno, stdout, stderr) => {
      if (settled) return;
      settled = true; cleanup();
      resolve({ errno, stdout: stdout || "", stderr: stderr || "" });
    };
    try {
      ksu.exec(command, JSON.stringify(options || {}), cb);
    } catch (e1) {
      try { ksu.exec(command, cb); }
      catch (e2) {
        try {
          const out = ksu.exec(command);
          if (!settled) { settled = true; cleanup(); resolve({ errno: 0, stdout: String(out || ""), stderr: "" }); }
        } catch (e3) {
          if (!settled) { settled = true; cleanup(); resolve({ errno: -1, stdout: "", stderr: String(e3) }); }
        }
      }
    }
    setTimeout(() => { if (!settled) { settled = true; cleanup(); resolve({ errno: -2, stdout: "", stderr: "timeout" }); } }, 60000);
  });
}
function shq(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
async function runScript(name, args) {
  const argStr = (args || []).map(shq).join(" ");
  const cmd = "sh " + shq(SCRIPTS + name) + (argStr ? " " + argStr : "");
  return exec(cmd);
}
async function runJSON(name, args) {
  const res = await runScript(name, args);
  if (res.errno === -1 && res.stderr === "no-bridge") throw new Error("no-bridge");
  if (res.errno === -2) throw new Error("Timed out");
  const text = (res.stdout || "").trim();
  if (!text) throw new Error(res.stderr || ("Empty output from " + name));
  try { return JSON.parse(text); }
  catch (e) { throw new Error("Could not read result from " + name); }
}

/* ============================================================
   Formatting helpers
   ============================================================ */
function humanKB(kb) {
  kb = Number(kb) || 0;
  let b = kb * 1024, u = ["B", "KB", "MB", "GB", "TB"], i = 0;
  while (b >= 1024 && i < 4) { b /= 1024; i++; }
  return (i === 0 ? Math.round(b) : b.toFixed(1)) + " " + u[i];
}
function fmtTemp(c) {
  if (c === null || c === undefined) return "—";
  if (Settings.tempUnit === "f") return (Number(c) * 9 / 5 + 32).toFixed(1) + "°F";
  return Number(c).toFixed(1) + "°C";
}
function fmtTempShort(c) {
  if (c === null || c === undefined) return "—";
  if (Settings.tempUnit === "f") return (Number(c) * 9 / 5 + 32).toFixed(0) + "°";
  return Number(c).toFixed(1) + "°";
}
function fmtUptime(sec) {
  sec = Number(sec) || 0;
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  if (d > 0) return d + "d " + h + "h";
  if (h > 0) return h + "h " + m + "m";
  return m + "m";
}
function MI(name, extra) { return '<span class="msym' + (extra ? ' ' + extra : '') + '">' + name + '</span>'; }
const CHECK = MI('check');
const CHEV = MI('chevron_right');
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));

/* App icon (ksu://icon with letter-avatar fallback) */
/* Lazy icon loader — swaps data-ic -> src only when the icon enters the viewport.
   Dramatically reduces ksu://icon resolution storms that froze long lists. */
window.__swIconIO = (typeof IntersectionObserver !== "undefined") ? new IntersectionObserver(function (entries, obs) {
  entries.forEach(function (e) {
    if (!e.isIntersecting) return;
    var img = e.target, src = img.getAttribute("data-ic");
    if (src) { img.src = src; img.removeAttribute("data-ic"); }
    obs.unobserve(img);
  });
}, { rootMargin: "200px 0px" }) : null;
window.__swObserveIcons = function (scope) {
  var root = scope || document;
  var imgs = root.querySelectorAll ? root.querySelectorAll("img[data-ic]") : [];
  if (window.__swIconIO) { imgs.forEach(function (i) { window.__swIconIO.observe(i); }); }
  else { imgs.forEach(function (i) { i.src = i.getAttribute("data-ic"); i.removeAttribute("data-ic"); }); }
};
window.__swIconErr = function (img) {
  const p = img.parentNode; if (!p) return;
  try { p.removeChild(img); } catch (e) {}
  p.classList.add("noimg");
  p.textContent = p.getAttribute("data-l") || "?";
};
function appIcon(pkg, label, cls) {
  const name = label || pkg || "?";
  let letter = "?";
  for (const ch of String(name)) { if (/[a-zA-Z0-9]/.test(ch)) { letter = ch.toUpperCase(); break; } }
  const c = "appicon" + (cls ? " " + cls : "");
  if (pkg && pkg.indexOf(".") !== -1 && !/\s/.test(pkg)) {
    // Lazy-load icons: only fetch ksu://icon when the row scrolls into view.
    // This is the key fix for WebUI lag when rendering hundreds of app rows.
    return `<span class="${c}" data-l="${esc(letter)}"><img alt="" loading="lazy" decoding="async" fetchpriority="low" data-ic="ksu://icon/${esc(pkg)}" onerror="window.__swIconErr(this)"></span>`;
  }
  return `<span class="${c} noimg">${esc(letter)}</span>`;
}

/* ============================================================
   Settings (persisted to /data/adb/sweeper + localStorage cache)
   ============================================================ */
const Settings = {
  themeMode: localStorage.getItem("sweeper.themeMode") || "system",
  accent: localStorage.getItem("sweeper.accent") || "teal",
  customHue: parseInt(localStorage.getItem("sweeper.customHue") || "200", 10),
  tempUnit: localStorage.getItem("sweeper.tempUnit") || "c",
  askFirst: localStorage.getItem("sweeper.askFirst") !== "0",
  autoRefresh: localStorage.getItem("sweeper.autoRefresh") === "1",
  autocleanBoot: localStorage.getItem("sweeper.autocleanBoot") === "1",
  landing: localStorage.getItem("sweeper.landing") || "home",
  haptics: localStorage.getItem("sweeper.haptics") !== "0",
  dynamicColors: localStorage.getItem("sweeper.dynamicColors") === "1",
  highContrast: localStorage.getItem("sweeper.highContrast") === "1",
  advTools: localStorage.getItem("sweeper.advTools") !== "0",
  _cache() {
    localStorage.setItem("sweeper.themeMode", this.themeMode);
    localStorage.setItem("sweeper.accent", this.accent);
    localStorage.setItem("sweeper.customHue", String(this.customHue));
    localStorage.setItem("sweeper.tempUnit", this.tempUnit);
    localStorage.setItem("sweeper.askFirst", this.askFirst ? "1" : "0");
    localStorage.setItem("sweeper.autoRefresh", this.autoRefresh ? "1" : "0");
    localStorage.setItem("sweeper.autocleanBoot", this.autocleanBoot ? "1" : "0");
    localStorage.setItem("sweeper.landing", this.landing);
    localStorage.setItem("sweeper.haptics", this.haptics ? "1" : "0");
    localStorage.setItem("sweeper.dynamicColors", this.dynamicColors ? "1" : "0");
    localStorage.setItem("sweeper.highContrast", this.highContrast ? "1" : "0");
    localStorage.setItem("sweeper.advTools", this.advTools ? "1" : "0");
  },
  persist(key, val) {
    this._cache();
    const map = { themeMode: "theme", accent: "accent", tempUnit: "temp_unit",
      askFirst: "ask_first", autoRefresh: "auto_refresh", autocleanBoot: "autoclean_boot", landing: "landing",
      haptics: "haptics", dynamicColors: "dynamic_colors", highContrast: "high_contrast", advTools: "adv_tools", customHue: "custom_hue" };
    const sk = map[key];
    if (sk && hasBridge()) {
      let v = val;
      if (typeof v === "boolean") v = v ? "1" : "0";
      runScript("settings.sh", ["set", sk, String(v)]).catch(() => {});
    }
  },
  async loadFromDevice() {
    if (!hasBridge()) return;
    try {
      const s = await runJSON("settings.sh", ["get"]);
      if (s.theme) this.themeMode = s.theme;
      if (s.accent) this.accent = s.accent;
      if (s.temp_unit) this.tempUnit = s.temp_unit;
      if (typeof s.ask_first === "boolean") this.askFirst = s.ask_first;
      if (typeof s.auto_refresh === "boolean") this.autoRefresh = s.auto_refresh;
      if (typeof s.autoclean_boot === "boolean") this.autocleanBoot = s.autoclean_boot;
      if (s.landing) this.landing = s.landing;
      if (typeof s.haptics === "boolean") this.haptics = s.haptics;
      if (typeof s.dynamic_colors === "boolean") this.dynamicColors = s.dynamic_colors;
      if (typeof s.high_contrast === "boolean") this.highContrast = s.high_contrast;
      if (typeof s.adv_tools === "boolean") this.advTools = s.adv_tools;
      if (s.custom_hue != null) this.customHue = parseInt(s.custom_hue, 10) || this.customHue;
      this._cache();
    } catch (e) {}
  },
};

/* ============================================================
   Dynamic color engine  (Material-You style from a seed hue)
   ============================================================ */
const PALETTES = {
  teal:   { hue: 168, sat: 38 },
  green:  { hue: 140, sat: 42 },
  blue:   { hue: 208, sat: 55 },
  indigo: { hue: 248, sat: 46 },
  purple: { hue: 280, sat: 42 },
  pink:   { hue: 330, sat: 52 },
  red:    { hue: 2,   sat: 58 },
  orange: { hue: 28,  sat: 62 },
  amber:  { hue: 45,  sat: 60 },
};
let DYNAMIC_SEED = null; // {hue,sat} pulled from the system Monet palette
function accentSeed() {
  if (Settings.dynamicColors && DYNAMIC_SEED) return DYNAMIC_SEED;
  if (Settings.accent === "custom") return { hue: Settings.customHue, sat: 52 };
  return PALETTES[Settings.accent] || PALETTES.teal;
}
function hexToHueSat(hex) {
  if (!hex) return null;
  hex = String(hex).replace(/^#/, "");
  if (hex.length === 8) hex = hex.slice(2); // strip alpha (ARGB)
  if (hex.length !== 6) return null;
  const r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d !== 0) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = Math.round(h * 60); if (h < 0) h += 360;
  }
  const l = (mx + mn) / 2;
  const s = d === 0 ? 0 : Math.round((d / (1 - Math.abs(2 * l - 1))) * 100);
  return { hue: h, sat: Math.max(34, Math.min(64, s || 46)) };
}
async function loadMonetSeed() {
  if (!hasBridge()) return;
  try {
    const r = await runJSON("settings.sh", ["monet"]);
    const hs = hexToHueSat(r && r.seed);
    if (hs) { DYNAMIC_SEED = hs; applyAppearance(); }
  } catch (e) {}
}
function hsl(h, s, l) { return "hsl(" + ((h % 360) + 360) % 360 + ", " + s + "%, " + l + "%)"; }
function genTokens(mode, hue, sat) {
  const tert = (hue + 38) % 360;
  const dark = (mode === "dark" || mode === "black");
  let t = {};
  if (!dark) {
    t = {
      "--primary": hsl(hue, sat + 8, 32), "--on-primary": hsl(hue, 30, 99),
      "--primary-container": hsl(hue, sat, 86), "--on-primary-container": hsl(hue, sat + 22, 14),
      "--secondary-container": hsl(hue, sat - 14, 88), "--on-secondary-container": hsl(hue, sat, 16),
      "--tertiary": hsl(tert, 72, 72),
      "--surface": hsl(hue, 18, 98), "--surface-1": hsl(hue, 16, 96),
      "--surface-2": hsl(hue, 14, 93.5), "--surface-3": hsl(hue, 12, 90.5),
      "--on-surface": hsl(hue, 14, 12), "--on-surface-variant": hsl(hue, 10, 34),
      "--outline": hsl(hue, 8, 48), "--outline-variant": hsl(hue, 12, 80),
      "--error": "#ba1a1a", "--on-error": "#ffffff", "--error-container": "#ffdad6",
      "--warn": "#9a6700", "--warn-container": "#ffde9e",
      "--good": hsl(hue, sat + 8, 32),
      "--scrim": "rgba(0,0,0,.45)",
      "--shadow": "0 1px 2px rgba(0,0,0,.10),0 2px 8px rgba(0,0,0,.06)",
      "--shadow-lg": "0 6px 24px rgba(0,0,0,.18)",
    };
  } else {
    const s0 = mode === "black" ? 5 : 7;
    const s1 = mode === "black" ? 7 : 10;
    const s2 = mode === "black" ? 10 : 13;
    const s3 = mode === "black" ? 14 : 16.5;
    t = {
      "--primary": hsl(hue, sat + 2, 72), "--on-primary": hsl(hue, sat, 12),
      "--primary-container": hsl(hue, sat - 2, 26), "--on-primary-container": hsl(hue, sat, 86),
      "--secondary-container": hsl(hue, sat - 20, 26), "--on-secondary-container": hsl(hue, sat - 8, 86),
      "--tertiary": hsl(tert, 58, 70),
      "--surface": mode === "black" ? "#000000" : hsl(hue, 16, s0),
      "--surface-1": hsl(hue, 15, s1), "--surface-2": hsl(hue, 14, s2), "--surface-3": hsl(hue, 13, s3),
      "--on-surface": hsl(hue, 10, 89), "--on-surface-variant": hsl(hue, 9, 74),
      "--outline": hsl(hue, 8, 55), "--outline-variant": hsl(hue, 10, mode === "black" ? 22 : 26),
      "--error": "#ffb4ab", "--on-error": "#690005", "--error-container": "#93000a",
      "--warn": "#ffb955", "--warn-container": "#5a3f00",
      "--good": hsl(hue, sat + 2, 72),
      "--scrim": "rgba(0,0,0,.6)",
      "--shadow": "0 1px 2px rgba(0,0,0,.4),0 2px 10px rgba(0,0,0,.3)",
      "--shadow-lg": "0 8px 30px rgba(0,0,0,.5)",
    };
  }
  return t;
}
function effectiveMode() {
  if (Settings.themeMode === "system") {
    return (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  }
  return Settings.themeMode;
}
function applyAppearance() {
  const seed = accentSeed();
  const mode = effectiveMode();
  const tokens = genTokens(mode, seed.hue, seed.sat);
  if (Settings.highContrast) {
    const dark = (mode !== "light");
    tokens["--on-surface"] = dark ? "#ffffff" : "#000000";
    tokens["--on-surface-variant"] = dark ? hsl(seed.hue, 12, 86) : hsl(seed.hue, 14, 22);
    tokens["--outline"] = dark ? hsl(seed.hue, 10, 70) : hsl(seed.hue, 12, 34);
    tokens["--outline-variant"] = dark ? hsl(seed.hue, 10, 40) : hsl(seed.hue, 14, 62);
  }
  const root = document.documentElement;
  for (const k in tokens) root.style.setProperty(k, tokens[k]);
  root.setAttribute("data-theme", Settings.themeMode);
  root.setAttribute("data-accent", Settings.accent);
  root.setAttribute("data-mode", mode);
  root.setAttribute("data-contrast", Settings.highContrast ? "high" : "normal");
}
/* Light haptic feedback (respects the haptics setting). */
function haptic(ms) {
  if (!Settings.haptics) return;
  try { if (navigator.vibrate) navigator.vibrate(ms || 12); } catch (e) {}
}
if (window.matchMedia) {
  try {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (Settings.themeMode === "system") applyAppearance();
    });
  } catch (e) {}
}

/* Chart colors derived from the accent hue (categorical, theme-aware). */
function chartColors(n) {
  const seed = accentSeed();
  const dark = (effectiveMode() !== "light");
  const out = [];
  const step = 360 / Math.max(6, n);
  for (let i = 0; i < n; i++) {
    const h = (seed.hue + i * step) % 360;
    out.push(dark ? hsl(h, 55, 64) : hsl(h, 52, 46));
  }
  return out;
}

/* ============================================================
   UI utilities — snackbar & dialogs
   ============================================================ */
let snackTimer = null;
function snack(msg) {
  const el = document.getElementById("snackbar");
  document.getElementById("snackbar-text").textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(snackTimer);
  snackTimer = setTimeout(() => el.classList.add("hidden"), 3600);
}
const KEEP = Symbol("keep-open");
let dialogResolver = null;
function showDialog(opts) {
  return new Promise((resolve) => {
    const scrim = document.getElementById("scrim");
    const titleEl = document.getElementById("dialog-title");
    const bodyEl = document.getElementById("dialog-body");
    const actionsEl = scrim.querySelector(".dialog-actions");
    titleEl.textContent = opts.title || "";
    bodyEl.className = opts.rich || opts.html ? "rich" : "";
    if (opts.html != null) bodyEl.innerHTML = opts.html;
    else bodyEl.textContent = opts.body || "";
    if (typeof opts.render === "function") opts.render(bodyEl);
    const finish = (val) => {
      scrim.classList.add("hidden");
      actionsEl.innerHTML = "";
      scrim.removeEventListener("click", onScrim);
      dialogResolver = null;
      resolve(val);
    };
    dialogResolver = finish;
    actionsEl.innerHTML = "";
    const actions = opts.actions || [{ label: "Close", kind: "text", value: null }];
    actions.forEach((a) => {
      const b = document.createElement("button");
      b.className = "btn " + (a.kind || "text");
      b.textContent = a.label;
      b.addEventListener("click", async () => {
        let val = a.value;
        if (typeof a.onClick === "function") {
          const r = await a.onClick(bodyEl);
          if (r === KEEP) return;
          if (r !== undefined) val = r;
        }
        finish(val);
      });
      actionsEl.appendChild(b);
    });
    const onScrim = (e) => { if (e.target === scrim && opts.dismissible !== false) finish(null); };
    scrim.addEventListener("click", onScrim);
    scrim.classList.remove("hidden");
  });
}
function closeDialog(val) { if (dialogResolver) dialogResolver(val); }
function confirmDialog(title, body, confirmLabel, danger) {
  return showDialog({ title, body, actions: [
    { label: "Cancel", kind: "text", value: false },
    { label: confirmLabel || "Confirm", kind: danger ? "danger" : "filled", value: true },
  ] });
}
function infoDialog(title, html) {
  return showDialog({ title, html, rich: true, actions: [{ label: "Close", kind: "filled", value: null }] });
}
async function maybeConfirm(title, body, label, danger) {
  if (!Settings.askFirst) return true;
  return confirmDialog(title, body, label, danger);
}
function spinnerInto(el, text) {
  el.innerHTML = '<div class="loading-row"><span class="spinner"></span><span>' + esc(text || "Working…") + '</span></div>';
}
function scanErr(e) {
  return e.message === "no-bridge"
    ? "Open Sweeper from your root manager's WebUI to run this."
    : "Failed: " + e.message;
}

/* ============================================================
   Navigation
   ============================================================ */
function showPage(name) {
  document.querySelectorAll(".page").forEach((p) => p.classList.add("hidden"));
  const pg = document.getElementById("page-" + name);
  if (pg) pg.classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.page === name));
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (name === "tools") renderTools();
  if (name === "appearance") buildAppearance();
  if (name === "settings") buildSettings();
  if (name === "adblock") buildAdblock();
  if (name === "buildprop") buildBuildprop();
  if (name === "procs") openProcs();
  if (name === "perf") openPerf();
  if (name === "terminal") openTerminal();
}
function activePage() {
  const a = document.querySelector(".nav-item.active");
  return a ? a.dataset.page : "home";
}

/* ---- shared icon set ---- */
const ICONS = {
  thermo: MI('thermostat'), fire: MI('local_fire_department'), battery: MI('battery_full'),
  ram: MI('memory'), disk: MI('sd_storage'), cube: MI('widgets'), folder: MI('folder'),
  lock: MI('lock'), clock: MI('schedule'), cpu: MI('developer_board'), bolt: MI('bolt'),
};

/* ============================================================
   Chart builders (pure SVG, offline)
   ============================================================ */
function donutChart(items, opts) {
  opts = opts || {};
  const total = items.reduce((a, b) => a + (Number(b.value) || 0), 0);
  const colors = chartColors(items.length);
  const R = 52, C = 2 * Math.PI * R, sw = 22;
  let off = 0, segs = "";
  if (total <= 0) {
    segs = `<circle cx="60" cy="60" r="${R}" fill="none" stroke="var(--surface-3)" stroke-width="${sw}"/>`;
  } else {
    items.forEach((it, i) => {
      const frac = (Number(it.value) || 0) / total;
      const len = frac * C;
      segs += `<circle cx="60" cy="60" r="${R}" fill="none" stroke="${colors[i]}" stroke-width="${sw}" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 60 60)"></circle>`;
      off += len;
    });
  }
  const center = opts.center ? `<div class="center"><div class="big">${esc(opts.center)}</div><div class="small">${esc(opts.centerSub || "")}</div></div>` : "";
  const svg = `<div class="donut"><svg viewBox="0 0 120 120">${segs}</svg>${center}</div>`;
  const legend = '<div class="legend">' + items.map((it, i) => {
    const pct = total > 0 ? Math.round((Number(it.value) || 0) / total * 100) : 0;
    const ic = it.pkg ? appIcon(it.pkg, it.label) : `<span class="dot" style="background:${colors[i]}"></span>`;
    return `<div class="legend-row">${ic}<span class="nm">${esc(it.label)}</span><span class="vl">${esc(it.valueLabel != null ? it.valueLabel : pct + "%")}</span></div>`;
  }).join("") + "</div>";
  return `<div class="chart-wrap">${svg}${legend}</div>`;
}

/* ============================================================
   HOME / DASHBOARD
   ============================================================ */
function gradeFor(score) {
  if (score >= 90) return "Excellent";
  if (score >= 75) return "Good";
  if (score >= 55) return "Fair";
  if (score >= 35) return "Needs attention";
  return "Poor";
}
async function loadDashboard() {
  const grid = document.getElementById("health-grid");
  const issues = document.getElementById("issue-list");
  const hint = document.getElementById("health-hint");
  const dsub = document.getElementById("device-sub");
  const dname = document.getElementById("device-name");
  const grade = document.getElementById("health-grade");
  spinnerInto(grid, "Reading device status…");
  issues.innerHTML = ""; hint.textContent = "";
  let d;
  try { d = await runJSON("dashboard.sh"); }
  catch (e) {
    grid.innerHTML = "";
    grade.textContent = "Unavailable";
    hint.textContent = (e.message === "no-bridge")
      ? "Open Sweeper from your root manager's WebUI to read live status."
      : "Could not read status: " + e.message;
    setRing(0);
    return;
  }
  // ring + grade
  setRing(d.health_score == null ? 0 : d.health_score);
  document.getElementById("ring-num").textContent = (d.health_score == null ? "—" : d.health_score);
  grade.textContent = gradeFor(d.health_score || 0);
  dname.textContent = (d.brand ? (d.brand + " ") : "") + (d.model || "Your device");
  dsub.textContent = "Android " + (d.android || "?") + " · " + (d.root_impl || "root") + " · gov " + (d.governor || "?");

  const cls = (v, w, b) => (v == null ? "" : (v >= b ? "bad" : (v >= w ? "warn" : "good")));
  const memFree = d.mem_total_kb ? humanKB(d.mem_avail_kb) : "—";
  const cards = [
    { ic: ICONS.thermo, label: "Battery temp", value: fmtTempShort(d.battery_temp_c), sub: "current", c: cls(d.battery_temp_c, 38, 43) },
    { ic: ICONS.battery, label: "Battery", value: (d.battery_level == null ? "—" : d.battery_level + "%"), sub: (d.battery_status || ""), c: "" },
    { ic: ICONS.bolt, label: "Draw", value: (d.battery_ma == null ? "—" : Math.abs(d.battery_ma) + " mA"), sub: (d.battery_mv == null ? "" : (d.battery_mv/1000).toFixed(2) + " V"), c: "" },
    { ic: ICONS.fire, label: "Hottest sensor", value: fmtTempShort(d.hottest_zone_c), sub: "all zones", c: cls(d.hottest_zone_c, 55, 70) },
    { ic: ICONS.ram, label: "RAM free", value: memFree, sub: (d.mem_used_pct == null ? "" : d.mem_used_pct + "% used"), c: cls(d.mem_used_pct, 80, 92) },
    { ic: ICONS.disk, label: "Storage free", value: humanKB(d.data_free_kb), sub: (d.data_used_pct == null ? "on /data" : d.data_used_pct + "% used"), c: cls(d.data_used_pct, 85, 95) },
    { ic: ICONS.cpu, label: "Load (1m)", value: (d.load1 == null ? "—" : d.load1), sub: "scheduler", c: "" },
    { ic: ICONS.cube, label: "Dead modules", value: d.dead_modules, sub: "disabled / removed", c: d.dead_modules > 0 ? "warn" : "good" },
    { ic: ICONS.folder, label: "Orphan data", value: d.orphans, sub: "uninstalled apps", c: d.orphans > 0 ? "warn" : "good" },
    { ic: ICONS.lock, label: "Held wakelocks", value: d.held_wakelocks, sub: "right now", c: cls(d.held_wakelocks, 4, 9) },
    { ic: ICONS.clock, label: "Uptime", value: fmtUptime(d.uptime), sub: "since boot", c: "" },
  ];
  grid.innerHTML = cards.map((s) => `
    <div class="stat ${s.c}">
      <div class="stat-top">${s.ic}<span class="stat-label">${esc(s.label)}</span></div>
      <div class="stat-value">${esc(s.value)}</div>
      <div class="stat-sub">${esc(s.sub)}</div>
    </div>`).join("");

  // issues & suggestions (deep links)
  const list = [];
  if (d.battery_temp_c != null && d.battery_temp_c >= 40) list.push({ t: "Battery is warm (" + fmtTempShort(d.battery_temp_c) + ")", d: "Check drainers and overheating advice.", go: "battery" });
  if (d.orphans > 0) list.push({ t: d.orphans + " orphaned data folder(s)", d: "Left by uninstalled apps — reclaim space.", go: "cleanup", sub: "orphans" });
  if (d.dead_modules > 0) list.push({ t: d.dead_modules + " dead module(s)", d: "Disabled / pending-removal modules.", go: "cleanup", sub: "modules" });
  if (d.mem_used_pct != null && d.mem_used_pct >= 85) list.push({ t: "RAM is " + d.mem_used_pct + "% used", d: "Free up memory to keep things smooth.", go: "tools" });
  if (d.data_used_pct != null && d.data_used_pct >= 88) list.push({ t: "Storage " + d.data_used_pct + "% full", d: "Scan junk & big files to reclaim space.", go: "cleanup", sub: "junk" });
  if (d.held_wakelocks > 6) list.push({ t: d.held_wakelocks + " wakelocks held now", d: "Apps may be keeping the CPU awake.", go: "battery", sub: "wakelocks" });
  if (!list.length) list.push({ t: "Everything looks healthy 🎉", d: "No issues detected right now.", ok: true });
  issues.innerHTML = "";
  list.forEach((it) => {
    const row = document.createElement("div");
    row.className = "issue" + (it.ok ? " ok" : "");
    row.innerHTML = `<span class="ic">${it.ok ? CHECK : ICONS.fire}</span>
      <div class="it"><div class="t">${esc(it.t)}</div><div class="d">${esc(it.d)}</div></div>
      ${it.ok ? "" : '<span class="chev">' + CHEV + "</span>"}`;
    if (!it.ok) row.addEventListener("click", () => {
      showPage(it.go);
      if (it.sub) { const b = document.querySelector('.seg-item[data-sub="' + it.sub + '"]'); if (b) b.click(); }
    });
    issues.appendChild(row);
  });
  hint.textContent = "Tap Optimize for a quick tune-up, or explore the tabs below.";
}
function setRing(score) {
  const C = 2 * Math.PI * 52;
  const prog = document.getElementById("ring-prog");
  prog.setAttribute("stroke-dasharray", C.toFixed(1));
  prog.setAttribute("stroke-dashoffset", (C * (1 - (score / 100))).toFixed(1));
  const col = score >= 75 ? "var(--good)" : score >= 45 ? "var(--warn)" : "var(--error)";
  prog.style.stroke = col;
}
async function runOptimize() {
  const ok = await maybeConfirm("Optimize now",
    "Sweeper will trim app caches, run fstrim, drop kernel caches, compact memory and stop cached background apps. Your data is not touched. Foreground apps may briefly relaunch.",
    "Optimize");
  if (!ok) return;
  snack("Optimizing…");
  try {
    const res = await runJSON("optimize.sh");
    const done = (res.steps || []).filter((s) => s.ok).length;
    snack("Done — " + done + " of " + (res.steps || []).length + " steps applied.");
    loadDashboard();
  } catch (e) { snack(scanErr(e)); }
}
async function quickAction(which) {
  if (which === "freeram") {
    if (!(await maybeConfirm("Free RAM", "Drop kernel caches, compact memory and stop cached background apps?", "Free RAM"))) return;
    snack("Freeing memory…");
    try { const r = await runJSON("tools.sh", ["freeram"]); snack(r.ok ? ("Freed " + humanKB(r.value || 0) + " of RAM.") : ("Failed: " + r.error)); loadDashboard(); }
    catch (e) { snack(scanErr(e)); }
  } else if (which === "fstrim") {
    snack("Trimming filesystems…");
    try { const r = await runJSON("tools.sh", ["fstrim"]); snack(r.ok ? r.detail : ("Failed: " + r.error)); }
    catch (e) { snack(scanErr(e)); }
  } else if (which === "caches") {
    if (!(await confirmDialog("Clear all caches", "Clear cache and code_cache for every app? Apps will rebuild caches as needed.", "Clear"))) return;
    snack("Clearing caches…");
    try { const r = await runJSON("clean_caches.sh"); snack("Cleared " + humanKB(r.freed_kb || 0) + " of cache."); loadDashboard(); }
    catch (e) { snack(scanErr(e)); }
  }
}

/* ============================================================
   CLEANUP — orphans, junk, modules, big files
   ============================================================ */
const selections = { orphans: new Set(), junk: new Set(), bigfiles: new Set() };
const selMeta = {};
function selFooter(group) {
  const set = selections[group];
  let kb = 0; set.forEach((p) => { kb += selMeta[p] || 0; });
  const id = "foot-" + group;
  let foot = document.getElementById(id);
  const sub = document.getElementById(group === "bigfiles" ? "sub-bigfiles" : "sub-" + group);
  if (!set.size) { if (foot) foot.remove(); return; }
  if (!foot) {
    foot = document.createElement("div");
    foot.id = id; foot.className = "row";
    foot.style.position = "sticky"; foot.style.bottom = "78px"; foot.style.marginTop = "12px";
    foot.style.zIndex = "5"; foot.style.boxShadow = "var(--shadow-lg)";
    sub.appendChild(foot);
  }
  foot.innerHTML = `<div class="row-main"><div class="row-title">${set.size} selected</div>
    <div class="row-sub">${humanKB(kb)} reclaimable</div></div>`;
  const btn = document.createElement("button");
  btn.className = "btn danger small"; btn.textContent = "Clean";
  btn.addEventListener("click", () => cleanSelected(group));
  foot.appendChild(btn);
}
function makeSelRow(group, item) {
  const row = document.createElement("div");
  row.className = "row";
  selMeta[item.path] = item.size_kb || 0;
  row.innerHTML = `
    <button class="checkbox" aria-label="Select">${CHECK}</button>
    ${item.icon ? item.icon : ""}
    <div class="row-main">
      <div class="row-title">${esc(item.title)}</div>
      <div class="row-sub">${esc(item.sub)}</div>
    </div>
    <span class="row-size">${esc(humanKB(item.size_kb))}</span>`;
  const cb = row.querySelector(".checkbox");
  cb.addEventListener("click", () => {
    const on = cb.classList.toggle("checked");
    if (on) selections[group].add(item.path); else selections[group].delete(item.path);
    selFooter(group);
  });
  return row;
}
async function scanOrphans() {
  const list = document.getElementById("list-orphans");
  selections.orphans.clear(); selFooter("orphans");
  spinnerInto(list, "Scanning for orphaned app data…");
  try {
    const items = await runJSON("scan_orphans.sh");
    list.innerHTML = "";
    if (!items.length) { list.innerHTML = '<div class="empty-note">No orphaned app data found. 🎉</div>'; return; }
    items.sort((a, b) => b.size_kb - a.size_kb);
    items.forEach((it) => list.appendChild(makeSelRow("orphans", {
      title: it.package, sub: it.location + " · " + it.path, size_kb: it.size_kb, path: it.path,
      icon: appIcon(it.package, it.package) })));
    snack(items.length + " orphan folder(s) found.");
  } catch (e) { list.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; }
}
async function scanJunk() {
  const list = document.getElementById("list-junk");
  selections.junk.clear(); selFooter("junk");
  spinnerInto(list, "Scanning junk & caches…");
  try {
    const items = await runJSON("scan_junk.sh");
    list.innerHTML = "";
    if (!items.length) { list.innerHTML = '<div class="empty-note">No reclaimable junk found.</div>'; return; }
    items.sort((a, b) => b.size_kb - a.size_kb);
    items.forEach((it) => list.appendChild(makeSelRow("junk", {
      title: it.category + (it.safe ? "" : "  ·  review"), sub: it.path, size_kb: it.size_kb, path: it.path })));
    snack(items.length + " junk item(s) found.");
  } catch (e) { list.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; }
}
async function scanBigFiles() {
  const list = document.getElementById("list-bigfiles");
  selections.bigfiles.clear(); selFooter("bigfiles");
  spinnerInto(list, "Finding the biggest files & folders…");
  try {
    const items = await runJSON("scan_bigfiles.sh");
    list.innerHTML = "";
    if (!items.length) { list.innerHTML = '<div class="empty-note">No large items found.</div>'; return; }
    items.sort((a, b) => b.size_kb - a.size_kb);
    items.forEach((it) => list.appendChild(makeSelRow("bigfiles", {
      title: it.name + (it.type === "dir" ? "  ·  folder" : ""), sub: it.path, size_kb: it.size_kb, path: it.path })));
    snack(items.length + " large item(s) found.");
  } catch (e) { list.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; }
}
async function cleanSelected(group) {
  const set = selections[group];
  if (!set.size) return;
  const paths = Array.from(set);
  const labelMap = { orphans: "orphaned data folders", junk: "junk files", bigfiles: "files / folders" };
  const ok = await confirmDialog("Delete " + paths.length + " item(s)?",
    "This permanently deletes the selected " + labelMap[group] + ". This cannot be undone.", "Delete", true);
  if (!ok) return;
  snack("Cleaning…");
  let freed = 0, fails = 0;
  for (const p of paths) {
    try {
      const r = (p.indexOf("*") !== -1) ? await runJSON("clean_caches.sh") : await runJSON("delete_path.sh", [p]);
      if (r.ok) freed += (r.freed_kb || 0); else fails++;
    } catch (e) { fails++; }
  }
  snack("Freed " + humanKB(freed) + (fails ? (" · " + fails + " failed") : "") + ".");
  if (group === "orphans") scanOrphans(); else if (group === "junk") scanJunk(); else scanBigFiles();
  loadDashboard();
}
async function scanModules() {
  const list = document.getElementById("list-modules");
  spinnerInto(list, "Scanning modules…");
  try {
    const items = await runJSON("scan_modules.sh");
    list.innerHTML = "";
    if (!items.length) { list.innerHTML = '<div class="empty-note">No modules found.</div>'; return; }
    const order = { "stale-update": 0, "pending-removal": 1, "disabled": 2, "active": 3, "self": 4 };
    items.sort((a, b) => (order[a.state] - order[b.state]) || (b.size_kb - a.size_kb));
    items.forEach((it) => list.appendChild(moduleRow(it)));
  } catch (e) { list.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; }
}
function moduleRow(it) {
  const row = document.createElement("div");
  row.className = "row";
  const tagClass = { "stale-update": "bad", "pending-removal": "warn", "disabled": "warn", "active": "ok", "self": "ok" }[it.state] || "";
  const tagText = { "stale-update": "stale update", "pending-removal": "pending removal", "disabled": "disabled", "active": "active", "self": "Sweeper (this)" }[it.state] || it.state;
  row.innerHTML = `
    <div class="row-main">
      <div class="row-title">${esc(it.name)} <span class="tag ${tagClass}">${esc(tagText)}</span></div>
      <div class="row-sub">${esc(it.id)} · ${esc(it.version)} · ${esc(it.author)} · ${esc(humanKB(it.size_kb))}</div>
    </div>`;
  const wrap = document.createElement("div");
  wrap.style.display = "flex"; wrap.style.gap = "6px"; wrap.style.flex = "0 0 auto";
  if (it.state === "active" || it.state === "disabled") {
    const t = document.createElement("button");
    t.className = "btn small tonal";
    t.textContent = it.state === "disabled" ? "Enable" : "Disable";
    t.addEventListener("click", async () => {
      try { const r = await runJSON("module_action.sh", [it.state === "disabled" ? "enable" : "disable", it.id]);
        snack(r.ok ? ("Module: " + r.detail) : ("Failed: " + r.error)); scanModules(); }
      catch (e) { snack(scanErr(e)); }
    });
    wrap.appendChild(t);
  }
  if (it.state !== "self") {
    const btn = document.createElement("button");
    btn.className = "btn small danger";
    btn.textContent = "Remove";
    btn.addEventListener("click", async () => {
      const ok = await confirmDialog("Remove module",
        `Remove "${it.name}" (${it.id})? Stale staging is deleted now; installed modules are removed on the next reboot.`,
        "Remove", true);
      if (!ok) return;
      try { const r = await runJSON("module_action.sh", ["remove", it.id]);
        snack(r.ok ? ("Module: " + r.detail) : ("Failed: " + r.error)); scanModules(); }
      catch (e) { snack(scanErr(e)); }
    });
    wrap.appendChild(btn);
  }
  if (wrap.children.length) row.appendChild(wrap);
  return row;
}

/* ============================================================
   BATTERY — overview, drainers, wakelocks, thermal
   ============================================================ */
let batData = null, thermData = null;
function activeBSub() {
  const a = document.querySelector(".seg-item[data-bsub].active");
  return a ? a.dataset.bsub : "overview";
}
async function scanBattery() {
  const box = document.getElementById("bat-results");
  spinnerInto(box, "Analyzing battery, wakelocks & temperatures…");
  try { [batData, thermData] = await Promise.all([runJSON("battery.sh"), runJSON("thermal.sh")]); }
  catch (e) { box.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; return; }
  renderBattery();
}
function renderBattery() {
  const box = document.getElementById("bat-results");
  if (!batData || !thermData) { spinnerInto(box, "Loading…"); scanBattery(); return; }
  const sub = activeBSub();
  if (sub === "overview") box.innerHTML = batOverview();
  else if (sub === "drainers") box.innerHTML = batDrainers();
  else if (sub === "wakelocks") box.innerHTML = batWakelocks();
  else box.innerHTML = batThermal();
  bindStopButtons(box, scanBattery);
  bindFreezeButtons(box, scanBattery);
  bindNukeButtons(box, scanBattery);
  window.__swObserveIcons(box);
  // drainer All/System/User filter chips
  box.querySelectorAll("[data-bdfilter]").forEach((b) =>
    b.addEventListener("click", () => { batDrainFilter = b.dataset.bdfilter; haptic(); renderBattery(); }));
}
function batOverview() {
  const b = batData, info = b.info || {}, t = thermData;
  const lvl = info.level == null ? 0 : info.level;
  const C = 2 * Math.PI * 40;
  const col = lvl <= 15 ? "var(--error)" : lvl <= 35 ? "var(--warn)" : "var(--good)";
  let html = '<div class="card"><div class="bat-hero">';
  html += `<div class="bat-figure"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="none" stroke="var(--surface-3)" stroke-width="9"/>
    <circle cx="50" cy="50" r="40" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C*(1-lvl/100)).toFixed(1)}" transform="rotate(-90 50 50)"/></svg>
    <div class="center"><div class="lv">${info.level == null ? "—" : info.level + "%"}</div><div class="st">${esc(info.status || "")}</div></div></div>`;
  const facts = [
    ["Temperature", fmtTemp(info.temp_c)],
    ["Voltage", info.mv == null ? "—" : (info.mv / 1000).toFixed(2) + " V"],
    ["Current", info.ma == null ? "—" : Math.abs(info.ma) + " mA"],
    ["Power source", info.plugged || "—"],
    ["Health", (info.health_pct != null ? info.health_pct + "% · " : "") + (info.health || "—")],
    ["Cycles", info.cycles == null ? "—" : info.cycles],
    ["Technology", info.tech || "—"],
    ["Capacity", info.charge_full == null ? "—" : Math.round(info.charge_full / 1000) + " mAh"],
  ];
  html += '<div class="bat-facts">' + facts.map((f) => `<div class="bat-fact"><div class="k">${esc(f[0])}</div><div class="v">${esc(f[1])}</div></div>`).join("") + "</div>";
  html += "</div></div>";

  // overheating advice
  const bt = info.temp_c, hot = t.hottest ? t.hottest.temp_c : null;
  let advice;
  if (bt != null && bt >= 43) advice = "Battery is hot. Stop heavy apps, remove the case, and avoid charging while gaming. Run Optimize to cut background load.";
  else if (hot != null && hot >= 70) advice = "A sensor (" + (t.hottest.type) + ") is very hot. Close demanding apps and let the device rest.";
  else if (bt != null && bt >= 38) advice = "Slightly warm but within normal range. Keep an eye on the drainers tab.";
  else advice = "Temperatures look healthy. Nothing to worry about right now.";
  html += `<div class="advice">${esc(advice)}</div>`;

  // mini drainer donut preview
  if (b.power && b.power.length) {
    const items = b.power.slice(0, 6).map((p) => ({ label: p.name, value: drainNum(p), pkg: p.pkg, valueLabel: drainLabel(p) }));
    html += '<div class="subhead">Top drainers</div><div class="card">' + donutChart(items, { center: "Battery", centerSub: "since unplug" }) + "</div>";
  }
  return html;
}
/* Drain value helpers — tolerate both real mAh and the CPU-time fallback,
   and never call .toFixed on a null (that used to blank the whole screen). */
function drainNum(p) { return p && p.mah != null ? Number(p.mah) : (p && p.score != null ? Number(p.score) : 0); }
function drainLabel(p) {
  if (p && p.mah != null) return Number(p.mah).toFixed(1) + " mAh";
  if (p && p.score != null) {
    if (p.unit === "cpu-pct") return (Number(p.score) / 100).toFixed(1) + "% CPU";
    return "~" + Math.max(1, Math.round(Number(p.score) / 1000)) + "s CPU";
  }
  return "—";
}
let batDrainFilter = "all"; // all | system | user
function batDrainers() {
  const b = batData;
  let all = (b && b.power) ? b.power.slice() : [];
  const approx = all.some((p) => p.mah == null);
  let html = '<div class="subhead">Estimated battery use (since unplug)</div>';
  if (approx) html += '<div class="hint">Per-app mAh not exposed by this ROM — showing a live CPU usage ranking instead. System apps high on this list are the ones heating your device; freeze or nuke them below.</div>';
  // Filter chips: All / System / User — lets you zero in on system drainers.
  const chip = (id, lbl) => `<button class="seg-item ${batDrainFilter === id ? "active" : ""}" data-bdfilter="${id}">${lbl}</button>`;
  html += `<div class="seg" style="margin:4px 0 10px">${chip("all", "All")}${chip("system", "System")}${chip("user", "User")}</div>`;
  let rows = all.filter((p) => batDrainFilter === "all" ? true : batDrainFilter === "system" ? p.system : !p.system);
  rows.sort((a, c) => drainNum(c) - drainNum(a));
  if (!rows.length) { html += '<div class="empty-note">No matching drainers. Use the device for a while and re-scan.</div>'; return html; }
  if (batDrainFilter === "all") {
    const items = rows.slice(0, 8).map((p) => ({ label: p.name, value: drainNum(p), pkg: p.pkg, valueLabel: drainLabel(p) }));
    html += '<div class="card">' + donutChart(items, { center: rows.length, centerSub: "apps" }) + "</div>";
  }
  const maxV = Math.max(1, ...rows.map(drainNum));
  html += rows.map((p) => {
    const pct = Math.round((drainNum(p) / maxV) * 100);
    const m = pct > 66 ? "bad" : pct > 33 ? "warn" : "";
    const sysTag = p.system ? '<span class="tag">system</span>' : "";
    // System drainers get a reversible Freeze AND a one-tap Delete (systemless
    // Nuke) so you can remove the system app that's heating the device; user
    // apps get Stop.
    let act = "";
    if (p.stoppable) {
      if (p.system) {
        act = `<button class="btn small tonal" data-freeze="${esc(p.pkg)}">Freeze</button>`
            + `<button class="btn small" data-nuke="${esc(p.pkg)}">Delete</button>`;
      } else {
        act = `<button class="btn small tonal" data-stop="${esc(p.pkg || p.name)}">Stop</button>`;
      }
    }
    return `<div class="row">${appIcon(p.pkg, p.name)}<div class="row-main">
      <div class="row-title">${esc(p.name)} ${sysTag}</div>
      <div class="meter ${m}"><span style="width:${pct}%"></span></div></div>
      <span class="row-size">${drainLabel(p)}</span>
      ${act}</div>`;
  }).join("");
  return html;
}
function batWakelocks() {
  const b = batData;
  let html = '<div class="subhead">Most wakelocks acquired</div>';
  if (!b.wakelocks || !b.wakelocks.length) html += '<div class="empty-note">No wakelock history available.</div>';
  else {
    const maxC = Math.max(1, ...b.wakelocks.map((w) => w.count));
    html += b.wakelocks.map((w) => {
      const pct = Math.round((w.count / maxC) * 100);
      return `<div class="row">${appIcon(w.pkg, w.name)}<div class="row-main"><div class="row-title">${esc(w.name)}</div>
       <div class="meter"><span style="width:${pct}%"></span></div></div>
       <span class="row-size">${w.count}×</span>
       ${w.stoppable ? `<button class="btn small tonal" data-stop="${esc(w.pkg || w.name)}">Stop</button>` : ""}</div>`;
    }).join("");
  }
  html += '<div class="subhead">Held right now</div>';
  if (!b.held || !b.held.length) html += '<div class="empty-note">No wakelocks held. The CPU can sleep. 👍</div>';
  else html += b.held.map((h) =>
    `<div class="row"><div class="row-main"><div class="row-title">${esc(h.tag || h.type)}</div>
     <div class="row-sub">${esc(h.type)}${h.uid ? " · uid " + esc(h.uid) : ""}</div></div></div>`).join("");
  return html;
}
function batThermal() {
  const t = thermData;
  let html = '<div class="subhead">CPU clusters</div>';
  if (!t.clusters || !t.clusters.length) html += '<div class="empty-note">CPU frequency data not exposed.</div>';
  else html += t.clusters.map((c) =>
    `<div class="row"><div class="row-main"><div class="row-title">${esc(c.cpu)} <span class="tag">${esc(c.governor)}</span></div>
     <div class="meter"><span style="width:${c.max_mhz ? Math.round(c.cur_mhz / c.max_mhz * 100) : 0}%"></span></div>
     <div class="row-sub">${c.cur_mhz} / ${c.max_mhz} MHz</div></div>
     <span class="row-size">${c.max_mhz ? Math.round(c.cur_mhz / c.max_mhz * 100) : 0}%</span></div>`).join("");
  html += '<div class="subhead">Thermal zones</div>';
  if (!t.zones || !t.zones.length) html += '<div class="empty-note">No thermal zones exposed by this kernel.</div>';
  else {
    const maxZ = Math.max(60, ...t.zones.map((z) => z.temp_c));
    html += t.zones.slice().sort((a, b2) => b2.temp_c - a.temp_c).map((z) => {
      const pct = Math.max(2, Math.min(100, Math.round((z.temp_c / maxZ) * 100)));
      const m = z.temp_c >= 70 ? "bad" : z.temp_c >= 55 ? "warn" : "";
      return `<div class="row"><div class="row-main"><div class="row-title">${esc(z.type)}</div>
        <div class="meter ${m}"><span style="width:${pct}%"></span></div></div>
        <span class="row-size">${fmtTempShort(z.temp_c)}</span></div>`;
    }).join("");
  }
  return html;
}
function bindStopButtons(scope, refresh) {
  scope.querySelectorAll("[data-stop]").forEach((b) => {
    b.addEventListener("click", async () => {
      const pkg = b.getAttribute("data-stop");
      if (!/^[a-zA-Z][a-zA-Z0-9._]*$/.test(pkg) || pkg.indexOf(".") === -1) { snack("Not a stoppable package."); return; }
      const ok = await maybeConfirm("Force-stop app", `Force-stop "${pkg}"? It will close until you open it again.`, "Force stop");
      if (!ok) return;
      try { const r = await runJSON("force_stop.sh", [pkg]);
        snack(r.ok ? ("Stopped " + pkg) : ("Failed: " + r.error)); if (r.ok && refresh) refresh(); }
      catch (e) { snack(scanErr(e)); }
    });
  });
}
/* Systemless delete (Nuke) for a single battery-hungry system app. Reversible
   from Apps ▸ Debloat ▸ Restore; critical components are refused by nuke.sh. */
function bindNukeButtons(scope, refresh) {
  scope.querySelectorAll("[data-nuke]").forEach((b) => {
    b.addEventListener("click", async () => {
      const pkg = b.getAttribute("data-nuke");
      if (!/^[a-zA-Z][a-zA-Z0-9._]*$/.test(pkg) || pkg.indexOf(".") === -1) { snack("Not a removable package."); return; }
      const ok = await confirmDialog("Delete " + pkg + "?",
        "This system app will be removed systemlessly (reversible — restore it any time from Apps ▸ Debloat). A reboot finishes the removal. Critical components are refused.",
        "Delete", true);
      if (!ok) return;
      try {
        const r = await runJSON("nuke.sh", ["nuke", pkg]);
        snack(r && r.ok ? (r.detail || ("Deleted " + pkg)) : ((r && r.error) || "Could not delete (protected component?)"));
        haptic(22);
        if (refresh) refresh();
      } catch (e) { snack(scanErr(e)); }
    });
  });
}

/* Reversible freeze (pm disable-user) — used for battery-hungry system apps. */
function bindFreezeButtons(scope, refresh) {
  scope.querySelectorAll("[data-freeze]").forEach((b) => {
    b.addEventListener("click", async () => {
      const pkg = b.getAttribute("data-freeze");
      if (!/^[a-zA-Z][a-zA-Z0-9._]*$/.test(pkg) || pkg.indexOf(".") === -1) { snack("Not a freezable package."); return; }
      const ok = await confirmDialog("Freeze " + pkg + "?",
        "Freezing disables this system app (reversible). Its background battery drain and wakeups stop, but data is kept — unfreeze any time from Apps ▸ Debloat.", "Freeze", false);
      if (!ok) return;
      try { const r = await runJSON("batch.sh", ["freeze", pkg]);
        snack(r && r.done ? ("Froze " + pkg) : ("Could not freeze (protected component?)")); haptic(18);
        if (refresh) refresh(); }
      catch (e) { snack(scanErr(e)); }
    });
  });
}

/* ============================================================
   APPS — resource hogs + full app manager
   ============================================================ */
async function scanApps() {
  const box = document.getElementById("apps-results");
  spinnerInto(box, "Sampling running processes…");
  let d;
  try { d = await runJSON("apps.sh"); }
  catch (e) { box.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; return; }
  let html = '<div class="subhead">Highest CPU usage</div>';
  if (!d.cpu.length) html += '<div class="empty-note">No CPU data available.</div>';
  else {
    const maxC = Math.max(1, ...d.cpu.map((c) => c.pct));
    html += d.cpu.map((c) => {
      const pct = Math.round((c.pct / maxC) * 100);
      const m = c.pct >= 25 ? "bad" : c.pct >= 10 ? "warn" : "";
      return `<div class="row">${appIcon(c.pkg, c.name)}<div class="row-main"><div class="row-title">${esc(c.name)}</div>
        <div class="meter ${m}"><span style="width:${pct}%"></span></div></div>
        <span class="row-size">${c.pct}%</span>
        ${c.stoppable ? `<button class="btn small tonal" data-stop="${esc(c.pkg || c.name)}">Stop</button>` : ""}</div>`;
    }).join("");
  }
  html += '<div class="subhead">Highest memory usage (PSS)</div>';
  if (!d.mem.length) html += '<div class="empty-note">No memory data available.</div>';
  else {
    const maxM = Math.max(1, ...d.mem.map((m) => m.pss_kb));
    html += d.mem.map((mm) => {
      const pct = Math.round((mm.pss_kb / maxM) * 100);
      return `<div class="row">${appIcon(mm.pkg, mm.name)}<div class="row-main"><div class="row-title">${esc(mm.name)}</div>
        <div class="meter"><span style="width:${pct}%"></span></div></div>
        <span class="row-size">${humanKB(mm.pss_kb)}</span>
        ${mm.stoppable ? `<button class="btn small tonal" data-stop="${esc(mm.pkg || mm.name)}">Stop</button>` : ""}</div>`;
    }).join("");
  }
  box.innerHTML = html;
  bindStopButtons(box, scanApps);
}

let allApps = [];
function activeAFilter() {
  const a = document.querySelector(".seg-item[data-afilter].active");
  return a ? a.dataset.afilter : "user";
}
async function loadAllApps() {
  const list = document.getElementById("list-apps");
  spinnerInto(list, "Listing installed apps…");
  try {
    allApps = await runJSON("list_apps.sh", [activeAFilter()]);
    allApps.sort((a, b) => a.pkg.localeCompare(b.pkg));
    renderAppList();
  } catch (e) { list.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; }
}
function renderAppList() {
  const list = document.getElementById("list-apps");
  const q = (document.getElementById("apps-search").value || "").toLowerCase().trim();
  const rows = allApps.filter((a) => !q || a.pkg.toLowerCase().indexOf(q) !== -1);
  if (!rows.length) { list.innerHTML = '<div class="empty-note">No apps match.</div>'; return; }
  list.innerHTML = "";
  rows.slice(0, 400).forEach((a) => {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `${appIcon(a.pkg, a.pkg)}
      <div class="row-main"><div class="row-title">${esc(a.pkg)} ${a.enabled ? "" : '<span class="tag warn">disabled</span>'} ${a.system ? '<span class="tag">system</span>' : ""}</div>
      <div class="row-sub">uid ${a.uid == null ? "—" : a.uid}</div></div>
      <span class="chev" style="width:18px;height:18px;color:var(--on-surface-variant)">${CHEV}</span>`;
    row.addEventListener("click", () => openAppDetail(a));
    list.appendChild(row);
  });
  if (rows.length > 400) {
    const note = document.createElement("div");
    note.className = "hint";
    note.textContent = rows.length + " apps match — refine your search to see more.";
    list.appendChild(note);
  }
  window.__swObserveIcons(list);
}
async function openAppDetail(a) {
  let info = null;
  await showDialog({
    title: a.pkg,
    html: '<div class="loading-row"><span class="spinner"></span><span>Reading app details…</span></div>',
    rich: true,
    actions: [{ label: "Close", kind: "text", value: null }],
    render: async (bodyEl) => {
      try { info = await runJSON("app_info.sh", [a.pkg]); }
      catch (e) { bodyEl.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; return; }
      if (!info.ok) { bodyEl.innerHTML = '<div class="empty-note">' + esc(info.error || "No info") + '</div>'; return; }
      const kv = (k, v) => `<div class="kv"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`;
      bodyEl.innerHTML =
        '<div style="display:flex;gap:12px;align-items:center;margin-bottom:10px">' + appIcon(a.pkg, a.pkg) +
        `<div><div style="font-weight:600">${esc(info.version)} (${info.vcode})</div><div style="font-size:11.5px;color:var(--on-surface-variant)">${info.system ? "System app" : "User app"} · ${info.enabled ? "enabled" : "disabled"}</div></div></div>` +
        kv("Target SDK", info.target_sdk) + kv("Min SDK", info.min_sdk) +
        kv("Installer", info.installer) +
        kv("App data", humanKB(info.data_kb)) + kv("Cache", humanKB(info.cache_kb)) +
        kv("External", humanKB(info.external_kb)) + kv("UID", info.uid) +
        '<div class="quick-row" style="margin-top:14px">' +
          actBtn("clearcache", "Clear cache", "tonal") +
          actBtn("forcestop", "Force stop", "tonal") +
          actBtn("details", "App info", "tonal") +
          actBtn("open", "Open", "tonal") +
          (info.system ? "" : actBtn("disable", info.enabled ? "Disable" : "Enable", "outline")) +
          (info.system ? "" : actBtn("cleardata", "Wipe data", "danger small")) +
          (info.system ? "" : actBtn("uninstall", "Uninstall", "danger small")) +
        '</div>';
      bodyEl.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => appAction(b.dataset.act, a, info)));
    },
  });
}
function actBtn(act, label, kind) {
  return `<button class="btn ${kind} small" data-act="${act}">${esc(label)}</button>`;
}
async function appAction(act, a, info) {
  const dangerous = { cleardata: "Wipe ALL data for " + a.pkg + "? This is like a fresh install — accounts, settings and files inside the app are lost.",
                      uninstall: "Uninstall " + a.pkg + " completely?" };
  let action = act;
  if (act === "disable") action = info && info.enabled ? "disable" : "enable";
  if (dangerous[act]) { if (!(await confirmDialog(act === "cleardata" ? "Wipe data" : "Uninstall", dangerous[act], act === "cleardata" ? "Wipe" : "Uninstall", true))) return; }
  else if (["forcestop", "disable"].indexOf(act) !== -1) { if (!(await maybeConfirm("Confirm", "Apply '" + action + "' to " + a.pkg + "?", "Apply"))) return; }
  try {
    const r = await runJSON("app_action.sh", [action, a.pkg]);
    snack(r.ok ? (r.detail + (r.value ? " (" + humanKB(r.value) + ")" : "")) : ("Failed: " + r.error));
    if (r.ok && (act === "uninstall" || act === "disable")) { closeDialog(null); loadAllApps(); }
  } catch (e) { snack(scanErr(e)); }
}

/* ============================================================
   TOOLS
   ============================================================ */
const SVG = {
  shield: MI('shield'), proc: MI('monitoring'), speed: MI('speed'), term: MI('terminal'),
  tune: MI('tune'), trash: MI('delete'), snow: MI('ac_unit'), trim: MI('cached'),
  info: MI('info'), net: MI('lan'), disk: MI('storage'), search: MI('search'),
  gov: MI('developer_board'), moon: MI('dark_mode'), swap: MI('swap_vert'), dns: MI('dns'),
  log: MI('description'), save: MI('save'), reboot: MI('restart_alt'),
};
const TOOLS = [
  { id: "freeram", name: "Free RAM", desc: "Drop caches & stop apps", adv: false, ic: ICONS.ram },
  { id: "fstrim", name: "Trim storage", desc: "fstrim filesystems", adv: false, ic: SVG.trim },
  { id: "caches", name: "Clear caches", desc: "All app caches", adv: false, ic: '<svg viewBox="0 0 24 24"><path d="M19 4h-3.5l-1-1h-5l-1 1H5v2h14M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12Z"/></svg>' },
  { id: "sysinfo", name: "System info", desc: "Device & kernel facts", adv: false, ic: SVG.info },
  { id: "netinfo", name: "Network", desc: "IP, Wi-Fi, DNS, radio", adv: false, ic: SVG.net },
  { id: "diskusage", name: "Disk usage", desc: "Storage breakdown", adv: false, ic: SVG.disk },
  { id: "props", name: "Properties", desc: "Search system props", adv: false, ic: SVG.search },
  { id: "doze", name: "Force Doze", desc: "Deep sleep now", adv: false, ic: SVG.moon },
  { id: "logcat", name: "Live logcat", desc: "Recent system log", adv: false, ic: SVG.log },
  { id: "savelog", name: "Save log", desc: "logcat + dmesg to file", adv: false, ic: SVG.save },
  { id: "adblock", name: "Ad blocker", desc: "Block ads & trackers", adv: false, ic: SVG.shield },
  { id: "procs", name: "Process monitor", desc: "Live CPU / RAM & kill", adv: false, ic: SVG.proc },
  { id: "perf", name: "Performance", desc: "FPS, CPU, GPU live", adv: false, ic: SVG.speed },
  { id: "terminal", name: "Terminal", desc: "Root shell", adv: true, ic: SVG.term },
  { id: "governor", name: "CPU governor", desc: "Switch scaling mode", adv: true, ic: SVG.gov },
  { id: "swappiness", name: "Memory tuner", desc: "Adjust vm.swappiness", adv: true, ic: SVG.swap },
  { id: "buildprop", name: "Build.prop", desc: "Edit system props", adv: true, ic: SVG.tune },
  { id: "dns", name: "Private DNS", desc: "Set DNS-over-TLS", adv: true, ic: SVG.dns },
  { id: "selinux", name: "SELinux", desc: "Enforcing / Permissive", adv: true, ic: ICONS.lock },
  { id: "reboot", name: "Reboot menu", desc: "System / recovery / …", adv: true, ic: SVG.reboot },
];
function renderTools() {
  const grid = document.getElementById("tool-grid");
  const list = TOOLS.filter((t) => Settings.advTools || !t.adv);
  grid.innerHTML = list.map((t) => `
    <button class="tool ${t.adv ? "adv" : ""}" data-tool="${t.id}">
      <div class="tool-ic">${t.ic}</div>
      <div class="tool-name">${esc(t.name)}</div>
      <div class="tool-desc">${esc(t.desc)}</div>
    </button>`).join("");
  grid.querySelectorAll("[data-tool]").forEach((b) =>
    b.addEventListener("click", () => { haptic(); openTool(b.dataset.tool); }));
}
async function openTool(id) {
  switch (id) {
    case "freeram": return quickAction("freeram");
    case "fstrim": return quickAction("fstrim");
    case "caches": return quickAction("caches");
    case "sysinfo": return toolSysInfo();
    case "netinfo": return toolNetInfo();
    case "diskusage": return toolDiskUsage();
    case "props": return toolProps();
    case "doze": return toolDoze();
    case "logcat": return toolLogcat();
    case "savelog": return toolSaveLog();
    case "governor": return toolGovernor();
    case "swappiness": return toolSwappiness();
    case "dns": return toolDns();
    case "selinux": return toolSelinux();
    case "reboot": return toolReboot();
    case "adblock": return showPage("adblock");
    case "procs": return showPage("procs");
    case "perf": return showPage("perf");
    case "terminal": return showPage("terminal");
    case "buildprop": return showPage("buildprop");
  }
}
async function toolSysInfo() {
  let d;
  try { d = await runJSON("sysinfo.sh"); } catch (e) { snack(scanErr(e)); return; }
  const kv = (k, v) => `<div class="kv"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`;
  infoDialog("System info",
    kv("Model", (d.brand ? d.brand + " " : "") + d.model) +
    kv("Android", d.android + " (SDK " + d.sdk + ")") +
    kv("Root", d.root_impl) + kv("Kernel", d.kernel) +
    kv("Arch / ABI", d.arch + " · " + d.abi) +
    kv("CPU", d.cores + " cores · " + d.max_mhz + " MHz") +
    kv("RAM", humanKB(d.mem_avail_kb) + " free of " + humanKB(d.mem_total_kb)) +
    kv("Swap", humanKB(d.swap_total_kb)) +
    kv("Storage", humanKB(d.data_free_kb) + " free of " + humanKB(d.data_total_kb)) +
    kv("SELinux", d.selinux) + kv("Swappiness", d.swappiness) + kv("Uptime", fmtUptime(d.uptime)));
}
async function toolNetInfo() {
  let d;
  try { d = await runJSON("netinfo.sh"); } catch (e) { snack(scanErr(e)); return; }
  const kv = (k, v) => `<div class="kv"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`;
  let html = kv("Wi-Fi SSID", d.ssid) + (d.link_mbps != null ? kv("Link speed", d.link_mbps + " Mbps") : "") +
    kv("Mobile", (d.net_type || "—") + (d.operator && d.operator !== "—" ? " · " + d.operator : "")) +
    kv("Gateway", d.gateway) + kv("DNS", d.dns1) +
    kv("Private DNS", d.private_dns_mode + (d.private_dns_host !== "—" ? " · " + d.private_dns_host : "")) +
    kv("Airplane mode", d.airplane ? "On" : "Off");
  if (d.interfaces && d.interfaces.length) {
    html += '<div class="subhead" style="margin-top:14px">Interfaces</div>';
    html += d.interfaces.map((i) => kv(i.name, i.addr || "—")).join("");
  }
  infoDialog("Network", html);
}
async function toolDiskUsage() {
  await showDialog({
    title: "Disk usage",
    html: '<div class="loading-row"><span class="spinner"></span><span>Measuring storage…</span></div>',
    rich: true, actions: [{ label: "Close", kind: "filled", value: null }],
    render: async (bodyEl) => {
      let d;
      try { d = await runJSON("diskusage.sh"); } catch (e) { bodyEl.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; return; }
      let html = "";
      if (d.mounts && d.mounts.length) {
        html += '<div class="subhead">Filesystems</div>';
        html += d.mounts.map((m) => {
          const cls = m.used_pct >= 90 ? "bad" : m.used_pct >= 75 ? "warn" : "";
          return `<div class="row"><div class="row-main"><div class="row-title">${esc(m.mount)}</div>
            <div class="meter ${cls}"><span style="width:${m.used_pct}%"></span></div>
            <div class="row-sub">${humanKB(m.free_kb)} free of ${humanKB(m.total_kb)}</div></div>
            <span class="row-size">${m.used_pct}%</span></div>`;
        }).join("");
      }
      if (d.areas && d.areas.length) {
        d.areas.sort((a, b) => b.size_kb - a.size_kb);
        const items = d.areas.map((a) => ({ label: a.label, value: a.size_kb, valueLabel: humanKB(a.size_kb) }));
        html += '<div class="subhead" style="margin-top:14px">What\u2019s using space</div>';
        html += donutChart(items.slice(0, 8));
      }
      bodyEl.innerHTML = html || '<div class="empty-note">No data.</div>';
    },
  });
}
async function toolProps() {
  await showDialog({
    title: "System properties",
    html: `<div class="field"><label>Search getprop (e.g. ro.product, dalvik, version)</label>
      <input type="text" id="prop-q" placeholder="ro.build.version" autocomplete="off"></div>
      <div class="prop-list" id="prop-results"><div class="empty-note">Type a query and press Search.</div></div>`,
    actions: [
      { label: "Close", kind: "text", value: null },
      { label: "Search", kind: "filled", onClick: (bodyEl) => { doPropSearch(bodyEl); return KEEP; } },
    ],
    render: (bodyEl) => {
      const inp = bodyEl.querySelector("#prop-q");
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") doPropSearch(bodyEl); });
      setTimeout(() => inp.focus(), 50);
    },
  });
}
async function doPropSearch(bodyEl) {
  const q = bodyEl.querySelector("#prop-q").value.trim();
  const out = bodyEl.querySelector("#prop-results");
  if (!q) { out.innerHTML = '<div class="empty-note">Type a query first.</div>'; return; }
  out.innerHTML = '<div class="loading-row"><span class="spinner"></span><span>Searching…</span></div>';
  try {
    const r = await runJSON("tools.sh", ["getprop", q]);
    if (!r.props || !r.props.length) { out.innerHTML = '<div class="empty-note">No matching properties.</div>'; return; }
    out.innerHTML = r.props.map((p) => `<div class="prop-row"><div class="pk">${esc(p.key)}</div><div class="pv">${esc(p.val || "—")}</div></div>`).join("");
  } catch (e) { out.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; }
}
async function toolDoze() {
  if (!(await confirmDialog("Force Doze", "Put the device into deep Doze now? With the screen off it will aggressively sleep to save battery. Notifications may be delayed until you wake it.", "Force Doze"))) return;
  snack("Entering Doze…");
  try { const r = await runJSON("tools.sh", ["doze"]); snack(r.ok ? r.detail : ("Failed: " + r.error)); }
  catch (e) { snack(scanErr(e)); }
}
async function toolLogcat() {
  await showDialog({
    title: "Live logcat",
    html: `<div class="logbox" id="logbox"><div class="loading-row"><span class="spinner"></span><span>Reading log…</span></div></div>`,
    rich: true,
    actions: [
      { label: "Close", kind: "text", value: null },
      { label: "Refresh", kind: "filled", onClick: (bodyEl) => { loadLog(bodyEl); return KEEP; } },
    ],
    render: (bodyEl) => loadLog(bodyEl),
  });
}
async function loadLog(bodyEl) {
  const box = bodyEl.querySelector("#logbox");
  box.innerHTML = '<div class="loading-row"><span class="spinner"></span><span>Reading log…</span></div>';
  try {
    const r = await runJSON("tools.sh", ["logcat", "250"]);
    if (!r.lines || !r.lines.length) { box.innerHTML = '<div class="empty-note">No log lines.</div>'; return; }
    box.innerHTML = r.lines.map((l) => `<div class="logline ${esc(l.lvl)}">${esc(l.text)}</div>`).join("");
    box.scrollTop = box.scrollHeight;
  } catch (e) { box.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + '</div>'; }
}
async function toolSaveLog() {
  if (!(await confirmDialog("Save diagnostic log", "Capture the recent logcat and dmesg to /sdcard/Sweeper-logs/ ? Useful for bug reports.", "Save"))) return;
  snack("Capturing logs…");
  try { const r = await runJSON("tools.sh", ["savelog"]); snack(r.ok ? r.detail : ("Failed: " + r.error)); }
  catch (e) { snack(scanErr(e)); }
}
async function toolGovernor() {
  let g;
  try { g = await runJSON("governor.sh", ["get"]); } catch (e) { snack(scanErr(e)); return; }
  if (!g.ok) { snack("Governor data unavailable"); return; }
  await showDialog({
    title: "CPU governor",
    html: `<div class="rich">Current: <b>${esc(g.current)}</b>. Pick a scaling governor. <b>schedutil</b>/<b>ondemand</b> balance power &amp; speed; <b>performance</b> is fastest (hot); <b>powersave</b> is coolest (slow).</div>
      <div class="choice-list" id="gov-list">${(g.available || []).map((x) => `<button class="choice" data-gov="${esc(x)}"><span>${SVG.gov}</span><span><div class="ct">${esc(x)}</div>${x === g.current ? '<div class="cd">current</div>' : ""}</span></button>`).join("")}</div>
      <div class="subhead">Per-cluster</div>${(g.policies || []).map((p) => `<div class="kv"><span class="k">${esc(p.cpu)} (${esc(p.policy)})</span><span class="v">${esc(p.governor)} · ${p.min_mhz}-${p.max_mhz} MHz</span></div>`).join("")}`,
    rich: true, actions: [{ label: "Close", kind: "text", value: null }],
    render: (bodyEl) => {
      bodyEl.querySelectorAll("[data-gov]").forEach((b) => b.addEventListener("click", async () => {
        const gov = b.getAttribute("data-gov");
        if (!(await maybeConfirm("Set governor", "Set CPU governor to '" + gov + "' on all clusters?", "Apply"))) return;
        try { const r = await runJSON("governor.sh", ["set", gov]); snack(r.ok ? r.detail : ("Failed: " + r.error)); }
        catch (e) { snack(scanErr(e)); }
        closeDialog(null);
      }));
    },
  });
}
async function toolSwappiness() {
  let cur = 60;
  try { const r = await runJSON("tools.sh", ["swappiness_get"]); if (r.ok) cur = r.value; }
  catch (e) { snack(scanErr(e)); return; }
  await showDialog({
    title: "Memory tuner",
    html: `<div class="rich">Higher swappiness moves more memory to swap/zRAM (frees RAM, may add latency). Lower keeps apps in RAM. Default is 60.</div>
      <div class="field"><label>vm.swappiness — <b id="sw-val">${cur}</b></label>
      <input type="range" min="0" max="100" value="${cur}" id="sw-range"></div>`,
    rich: true,
    actions: [
      { label: "Cancel", kind: "text", value: null },
      { label: "Apply", kind: "filled", onClick: async (bodyEl) => {
          const v = bodyEl.querySelector("#sw-range").value;
          try { const r = await runJSON("tools.sh", ["swappiness_set", v]); snack(r.ok ? r.detail : ("Failed: " + r.error)); }
          catch (e) { snack(scanErr(e)); }
        } },
    ],
    render: (bodyEl) => {
      const rng = bodyEl.querySelector("#sw-range"), lbl = bodyEl.querySelector("#sw-val");
      rng.addEventListener("input", () => { lbl.textContent = rng.value; });
    },
  });
}
async function toolDns() {
  let cur = { mode: "—", host: "—" };
  try { const r = await runJSON("tools.sh", ["dns_get"]); if (r.ok) cur = r; } catch (e) { snack(scanErr(e)); return; }
  await showDialog({
    title: "Private DNS",
    html: `<div class="rich">Current: <b>${esc(cur.mode)}</b>${cur.host && cur.host !== "—" ? " · " + esc(cur.host) : ""}. Encrypts your DNS lookups (DNS-over-TLS).</div>
      <div class="choice-list">
        <button class="choice" data-dns="off"><span>${SVG.dns}</span><span><div class="ct">Off</div><div class="cd">No private DNS</div></span></button>
        <button class="choice" data-dns="auto"><span>${SVG.dns}</span><span><div class="ct">Automatic</div><div class="cd">Opportunistic</div></span></button>
      </div>
      <div class="field"><label>Custom hostname</label><input type="text" id="dns-host" placeholder="dns.google / 1dot1dot1dot1.cloudflare-dns.com" autocomplete="off" value="${cur.host && cur.host !== "—" ? esc(cur.host) : ""}"></div>`,
    rich: true,
    actions: [
      { label: "Close", kind: "text", value: null },
      { label: "Set host", kind: "filled", onClick: async (bodyEl) => {
          const h = bodyEl.querySelector("#dns-host").value.trim();
          if (!h) { snack("Enter a hostname"); return KEEP; }
          try { const r = await runJSON("tools.sh", ["dns_set", h]); snack(r.ok ? r.detail : ("Failed: " + r.error)); }
          catch (e) { snack(scanErr(e)); }
        } },
    ],
    render: (bodyEl) => {
      bodyEl.querySelectorAll("[data-dns]").forEach((b) => b.addEventListener("click", async () => {
        try { const r = await runJSON("tools.sh", ["dns_set", b.getAttribute("data-dns")]); snack(r.ok ? r.detail : ("Failed: " + r.error)); }
        catch (e) { snack(scanErr(e)); }
        closeDialog(null);
      }));
    },
  });
}
async function toolSelinux() {
  let cur = "?";
  try { const r = await runJSON("tools.sh", ["selinux_get"]); if (r.ok) cur = r.detail; }
  catch (e) { snack(scanErr(e)); return; }
  await showDialog({
    title: "SELinux",
    html: `<div class="rich">Current status: <b>${esc(cur)}</b>.<br><br>
      ⚠️ Setting SELinux to <b>Permissive</b> weakens security and may trip Play Integrity / banking apps. Only do this temporarily for debugging. It resets to Enforcing on reboot.</div>
      <div class="choice-list">
        <button class="choice" data-se="enforcing"><span>${ICONS.lock}</span><span><div class="ct">Enforcing</div><div class="cd">Recommended (secure)</div></span></button>
        <button class="choice danger" data-se="permissive"><span>${ICONS.lock}</span><span><div class="ct">Permissive</div><div class="cd">Advanced · temporary</div></span></button>
      </div>`,
    rich: true, actions: [{ label: "Close", kind: "text", value: null }],
    render: (bodyEl) => {
      bodyEl.querySelectorAll("[data-se]").forEach((b) => b.addEventListener("click", async () => {
        try { const r = await runJSON("tools.sh", ["selinux_set", b.getAttribute("data-se")]); snack(r.ok ? r.detail : ("Failed: " + r.error)); }
        catch (e) { snack(scanErr(e)); }
        closeDialog(null);
      }));
    },
  });
}
async function toolReboot() {
  const targets = [
    { id: "system", t: "Reboot", d: "Normal restart" },
    { id: "soft", t: "Soft reboot", d: "Restart UI only (fast)" },
    { id: "recovery", t: "Recovery", d: "Boot to recovery" },
    { id: "bootloader", t: "Bootloader", d: "Boot to fastboot" },
    { id: "edl", t: "EDL", d: "Emergency download mode" },
  ];
  await showDialog({
    title: "Reboot menu",
    html: `<div class="choice-list">` + targets.map((x) =>
      `<button class="choice ${x.id === "edl" ? "danger" : ""}" data-rb="${x.id}"><span>${SVG.reboot}</span>
      <span><div class="ct">${esc(x.t)}</div><div class="cd">${esc(x.d)}</div></span></button>`).join("") + `</div>`,
    rich: true, actions: [{ label: "Cancel", kind: "text", value: null }],
    render: (bodyEl) => {
      bodyEl.querySelectorAll("[data-rb]").forEach((b) => b.addEventListener("click", async () => {
        const tgt = b.getAttribute("data-rb");
        closeDialog(null);
        const ok = await confirmDialog("Confirm reboot", "Reboot target: " + tgt + ". Save your work first.", "Reboot", tgt === "edl");
        if (!ok) return;
        try { const r = await runJSON("tools.sh", ["reboot", tgt]); snack(r.ok ? r.detail : ("Failed: " + r.error)); }
        catch (e) { snack(scanErr(e)); }
      }));
    },
  });
}

/* ============================================================
   APPEARANCE (theme & colors)
   ============================================================ */
const MODE_AUTO = "system";
function buildAppearance() {
  // theme-mode active states
  document.getElementById("mode-system").classList.toggle("active", Settings.themeMode === "system");
  document.querySelectorAll(".swatch[data-mode]").forEach((s) =>
    s.classList.toggle("active", Settings.themeMode === s.dataset.mode));
  // palette swatches
  const row = document.getElementById("palette-row");
  const keys = Object.keys(PALETTES);
  let html = `<button class="pal custom ${Settings.accent === "custom" ? "active" : ""}" data-pal="custom" title="Custom color">
    <svg viewBox="0 0 24 24"><path d="M12 22A10 10 0 0 1 2 12A10 10 0 0 1 12 2c5.5 0 10 4 10 9a6 6 0 0 1-6 6h-1.8c-.3 0-.5.2-.5.5c0 .1.1.2.1.3c.4.5.6 1 .6 1.6c0 1.4-1.1 2.1-2.4 2.1m0-18a8 8 0 0 0-8 8a8 8 0 0 0 8 8c.3 0 .4-.1.4-.1v-.3c-.4-.5-.6-1-.6-1.6c0-1.4 1.1-2.5 2.5-2.5H16a4 4 0 0 0 4-4c0-3.9-3.6-7-8-7m-5.5 6A1.5 1.5 0 0 1 8 11.5A1.5 1.5 0 0 1 6.5 13A1.5 1.5 0 0 1 5 11.5A1.5 1.5 0 0 1 6.5 10m3-4A1.5 1.5 0 0 1 11 7.5A1.5 1.5 0 0 1 9.5 9A1.5 1.5 0 0 1 8 7.5A1.5 1.5 0 0 1 9.5 6m5 0A1.5 1.5 0 0 1 16 7.5A1.5 1.5 0 0 1 14.5 9A1.5 1.5 0 0 1 13 7.5A1.5 1.5 0 0 1 14.5 6m3 4a1.5 1.5 0 0 1 1.5 1.5a1.5 1.5 0 0 1-1.5 1.5a1.5 1.5 0 0 1-1.5-1.5a1.5 1.5 0 0 1 1.5-1.5Z"/></svg>
  </button>`;
  html += keys.map((k) => {
    const p = PALETTES[k];
    const top = hsl(p.hue, p.sat + 6, 46), bl = hsl(p.hue, p.sat, 80), br = hsl((p.hue + 38) % 360, 70, 72);
    return `<button class="pal ${Settings.accent === k ? "active" : ""}" data-pal="${k}" title="${k}">
      <span class="top" style="background:${top}"></span><span class="bl" style="background:${bl}"></span><span class="br" style="background:${br}"></span></button>`;
  }).join("");
  row.innerHTML = html;
  row.querySelectorAll("[data-pal]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.pal;
    if (k === "custom") { openCustomColor(); return; }
    Settings.accent = k; Settings.persist("accent", k); applyAppearance(); buildAppearance();
  }));

  // Dynamic colors / high contrast / haptics toggles
  const dyn = document.getElementById("ap-dynamic");
  const palCard = document.getElementById("palette-card");
  if (dyn) {
    dyn.checked = Settings.dynamicColors;
    palCard.classList.toggle("dimmed", Settings.dynamicColors);
    dyn.onchange = (e) => {
      Settings.dynamicColors = e.target.checked; Settings.persist("dynamicColors", Settings.dynamicColors);
      palCard.classList.toggle("dimmed", Settings.dynamicColors);
      if (Settings.dynamicColors) { loadMonetSeed(); snack("Dynamic colors on — palette follows your system"); }
      else { DYNAMIC_SEED = null; }
      applyAppearance(); haptic();
    };
  }
  const hc = document.getElementById("ap-contrast");
  if (hc) { hc.checked = Settings.highContrast; hc.onchange = (e) => { Settings.highContrast = e.target.checked; Settings.persist("highContrast", Settings.highContrast); applyAppearance(); haptic(); }; }
  const hp = document.getElementById("ap-haptics");
  if (hp) { hp.checked = Settings.haptics; hp.onchange = (e) => { Settings.haptics = e.target.checked; Settings.persist("haptics", Settings.haptics); haptic(20); }; }
}
function openCustomColor() {
  showDialog({
    title: "Custom color",
    html: `<div class="rich">Drag to choose any accent hue. Light, dark &amp; AMOLED palettes are generated automatically.</div>
      <div class="field"><label>Hue — <b id="hue-val">${Settings.customHue}</b>°</label>
      <input type="range" min="0" max="360" value="${Settings.customHue}" id="hue-range"></div>`,
    rich: true,
    actions: [{ label: "Done", kind: "filled", value: null }],
    render: (bodyEl) => {
      const rng = bodyEl.querySelector("#hue-range"), lbl = bodyEl.querySelector("#hue-val");
      const apply = () => {
        Settings.accent = "custom"; Settings.customHue = parseInt(rng.value, 10);
        lbl.textContent = rng.value;
        Settings.persist("accent", "custom"); localStorage.setItem("sweeper.customHue", rng.value);
        applyAppearance();
      };
      rng.addEventListener("input", apply);
      apply();
    },
  }).then(() => buildAppearance());
}
function setMode(mode) {
  Settings.themeMode = mode; Settings.persist("themeMode", mode);
  applyAppearance(); buildAppearance(); setupAutoRefresh();
}

/* ============================================================
   SETTINGS
   ============================================================ */
function switchRow(id, label, desc, checked) {
  return `<div class="switch-row"><div><div class="sl">${esc(label)}</div><div class="sd">${esc(desc)}</div></div>
    <label class="switch"><input type="checkbox" id="${id}" ${checked ? "checked" : ""}><span class="track"></span><span class="thumb"></span></label></div>`;
}
function buildSettings() {
  const body = document.getElementById("settings-body");
  body.innerHTML = `
    <div class="set-group"><div class="gh">Appearance</div>
      <div class="set-card">
        <div class="switch-row"><div><div class="sl">Theme &amp; colors</div><div class="sd">Mode, palette &amp; custom color</div></div>
          <button class="btn tonal small" id="open-appearance">Open</button></div>
        <div class="switch-row"><div><div class="sl">Temperature unit</div><div class="sd">Celsius or Fahrenheit</div></div>
          <div class="seg" style="margin:0;width:150px"><button class="seg-item ${Settings.tempUnit === "c" ? "active" : ""}" data-temp="c">°C</button><button class="seg-item ${Settings.tempUnit === "f" ? "active" : ""}" data-temp="f">°F</button></div></div>
      </div>
    </div>
    <div class="set-group"><div class="gh">Behaviour</div>
      <div class="set-card">
        ${switchRow("set-ask", "Ask before quick actions", "Confirm Optimize / Free RAM / force-stop", Settings.askFirst)}
        ${switchRow("set-auto", "Auto-refresh Home", "Update health every few seconds", Settings.autoRefresh)}
        <div class="switch-row"><div><div class="sl">Landing tab</div><div class="sd">Tab shown when Sweeper opens</div></div>
          <div class="seg" style="margin:0;width:210px">
            <button class="seg-item ${Settings.landing === "home" ? "active" : ""}" data-land="home">Home</button>
            <button class="seg-item ${Settings.landing === "battery" ? "active" : ""}" data-land="battery">Battery</button>
            <button class="seg-item ${Settings.landing === "tools" ? "active" : ""}" data-land="tools">Tools</button>
          </div></div>
      </div>
    </div>
    <div class="set-group"><div class="gh">Interaction</div>
      <div class="set-card">
        ${switchRow("set-haptics", "Haptic feedback", "Subtle vibration on actions", Settings.haptics)}
        ${switchRow("set-contrast", "High contrast", "Stronger text & outlines", Settings.highContrast)}
        ${switchRow("set-advtools", "Show advanced tools", "Governor, SELinux, build.prop, terminal…", Settings.advTools)}
      </div>
    </div>
    <div class="set-group"><div class="gh">Automation</div>
      <div class="set-card">
        ${switchRow("set-autoclean", "Auto-clean on boot", "Trim app & kernel caches each boot", Settings.autocleanBoot)}
      </div>
    </div>
    <div class="set-group"><div class="gh">About</div>
      <div class="set-card">
        <div class="switch-row"><div><div class="sl">Sweeper v4.1.0</div><div class="sd">by Ömer SÜSİN</div></div>
          <button class="btn tonal small" id="open-about">Details</button></div>
      </div>
    </div>`;
  body.querySelector("#open-appearance").addEventListener("click", () => showPage("appearance"));
  body.querySelector("#open-about").addEventListener("click", showAbout);
  body.querySelectorAll("[data-temp]").forEach((b) => b.addEventListener("click", () => {
    Settings.tempUnit = b.dataset.temp; Settings.persist("tempUnit", Settings.tempUnit); buildSettings();
  }));
  body.querySelectorAll("[data-land]").forEach((b) => b.addEventListener("click", () => {
    Settings.landing = b.dataset.land; Settings.persist("landing", Settings.landing); buildSettings();
  }));
  body.querySelector("#set-ask").addEventListener("change", (e) => { Settings.askFirst = e.target.checked; Settings.persist("askFirst", Settings.askFirst); });
  body.querySelector("#set-auto").addEventListener("change", (e) => { Settings.autoRefresh = e.target.checked; Settings.persist("autoRefresh", Settings.autoRefresh); setupAutoRefresh(); });
  body.querySelector("#set-autoclean").addEventListener("change", (e) => {
    Settings.autocleanBoot = e.target.checked; Settings.persist("autocleanBoot", Settings.autocleanBoot);
    snack(e.target.checked ? "Auto-clean on boot enabled" : "Auto-clean on boot disabled");
  });
  body.querySelector("#set-haptics").addEventListener("change", (e) => { Settings.haptics = e.target.checked; Settings.persist("haptics", Settings.haptics); haptic(20); });
  body.querySelector("#set-contrast").addEventListener("change", (e) => { Settings.highContrast = e.target.checked; Settings.persist("highContrast", Settings.highContrast); applyAppearance(); });
  body.querySelector("#set-advtools").addEventListener("change", (e) => { Settings.advTools = e.target.checked; Settings.persist("advTools", Settings.advTools); snack(e.target.checked ? "Advanced tools shown" : "Advanced tools hidden"); });
}
function showAbout() {
  infoDialog("About Sweeper",
    `<div style="margin-bottom:12px">
       <div style="font-size:18px;font-weight:800;letter-spacing:-.2px">Sweeper v4.2.0</div>
       <div style="font-size:12px;color:var(--on-surface-variant)">by Ömer SÜSİN</div></div>
     <p style="margin:0 0 10px">A friendly, all-in-one system cleanup, battery, performance &amp; toolbox app — the tidy cousin of a certain green Minecraft mob. 🧹</p>
     <ul style="margin:0 0 10px; padding-left:18px; line-height:1.7">
       <li>Health score, orphan/junk/big-file cleanup &amp; dead-module removal</li>
       <li>Battery monitor: drainer chart, wakelocks, health, cycles &amp; thermal</li>
       <li>App manager + Canta-style <b>debloater</b> with batch freeze &amp; remove</li>
       <li>Systemless <b>ad &amp; tracker blocker</b> (hosts), <b>process monitor</b> &amp; <b>terminal</b></li>
       <li><b>Performance/FPS</b> view, <b>build.prop editor</b>, governor, DNS, Doze &amp; more</li>
       <li>Material You theming: dynamic colors, palettes, AMOLED, high-contrast &amp; haptics</li>
     </ul>
     <p style="margin:0;color:var(--on-surface-variant)">Everything runs locally. Destructive actions always ask first, and Sweeper never deletes outside known-safe locations.</p>`);
}

/* ============================================================
   Auto-refresh + overflow
   ============================================================ */
let autoTimer = null;
function setupAutoRefresh() {
  if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
  if (Settings.autoRefresh) {
    autoTimer = setInterval(() => {
      if (activePage() === "home" && document.getElementById("scrim").classList.contains("hidden")) loadDashboard();
    }, 6000);
  }
}
function toggleOverflow(force) {
  const ov = document.getElementById("overflow");
  if (force === false) { ov.classList.add("hidden"); return; }
  ov.classList.toggle("hidden");
}

/* ============================================================
   Wiring
   ============================================================ */
document.addEventListener("DOMContentLoaded", async () => {
  applyAppearance();
  BRIDGE_OK = hasBridge();
  if (!BRIDGE_OK) document.getElementById("bridge-warning").classList.remove("hidden");
  await Settings.loadFromDevice();
  applyAppearance();

  // bottom nav
  document.querySelectorAll(".nav-item").forEach((n) =>
    n.addEventListener("click", () => showPage(n.dataset.page)));

  // back buttons (appearance / settings -> home)
  document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => showPage("home")));
  // tool sub-pages -> back to a named page (default tools)
  document.querySelectorAll("[data-backto]").forEach((b) => b.addEventListener("click", () => showPage(b.dataset.backto || "tools")));

  // cleanup sub-tabs
  document.querySelectorAll(".seg-item[data-sub]").forEach((s) =>
    s.addEventListener("click", () => {
      document.querySelectorAll(".seg-item[data-sub]").forEach((x) => x.classList.toggle("active", x === s));
      document.querySelectorAll("#page-cleanup .subpage").forEach((p) => p.classList.add("hidden"));
      document.getElementById("sub-" + s.dataset.sub).classList.remove("hidden");
    }));

  // battery sub-tabs
  document.querySelectorAll(".seg-item[data-bsub]").forEach((s) =>
    s.addEventListener("click", () => {
      document.querySelectorAll(".seg-item[data-bsub]").forEach((x) => x.classList.toggle("active", x === s));
      renderBattery();
    }));

  // apps sub-tabs
  document.querySelectorAll(".seg-item[data-asub]").forEach((s) =>
    s.addEventListener("click", () => {
      document.querySelectorAll(".seg-item[data-asub]").forEach((x) => x.classList.toggle("active", x === s));
      document.querySelectorAll("#page-apps .subpage").forEach((p) => p.classList.add("hidden"));
      document.getElementById("asub-" + s.dataset.asub).classList.remove("hidden");
      if (s.dataset.asub === "all" && !allApps.length) loadAllApps();
      // Auto-scan the debloater the first time its tab is opened so it is never blank.
      if (s.dataset.asub === "debloat" && !debloatState.apps.size) scanDebloat();
    }));
  // apps filter + search
  document.querySelectorAll(".seg-item[data-afilter]").forEach((s) =>
    s.addEventListener("click", () => {
      document.querySelectorAll(".seg-item[data-afilter]").forEach((x) => x.classList.toggle("active", x === s));
      loadAllApps();
    }));
  document.getElementById("apps-search").addEventListener("input", () => renderAppList());

  // theme mode buttons
  document.getElementById("mode-system").addEventListener("click", () => setMode("system"));
  document.querySelectorAll(".swatch[data-mode]").forEach((s) => s.addEventListener("click", () => setMode(s.dataset.mode)));

  // top bar
  document.getElementById("btn-refresh").addEventListener("click", () => {
    const p = activePage();
    if (p === "home") loadDashboard();
    else document.querySelector("#page-" + p + " .scan-btn")?.click();
  });
  document.getElementById("btn-menu").addEventListener("click", (e) => { e.stopPropagation(); toggleOverflow(); });
  document.addEventListener("click", () => toggleOverflow(false));
  document.querySelectorAll(".overflow-item").forEach((b) =>
    b.addEventListener("click", () => {
      toggleOverflow(false);
      if (b.dataset.ovf === "settings") showPage("settings");
      else if (b.dataset.ovf === "appearance") showPage("appearance");
      else showAbout();
    }));

  // home actions
  document.getElementById("btn-optimize").addEventListener("click", runOptimize);
  document.querySelectorAll("[data-quick]").forEach((b) => b.addEventListener("click", () => quickAction(b.dataset.quick)));

  // scan buttons
  document.querySelectorAll(".scan-btn").forEach((b) => b.addEventListener("click", () => ({
    "scan-orphans": scanOrphans, "scan-modules": scanModules, "scan-junk": scanJunk, "scan-bigfiles": scanBigFiles,
    "scan-battery": scanBattery, "scan-apps": scanApps, "scan-debloat": scanDebloat,
  }[b.dataset.action] || (() => {}))()));

  // initial landing
  showPage(Settings.landing || "home");
  loadDashboard();
  setupAutoRefresh();
});

/* ============================================================
   DEBLOATER  (Canta-style preset lists + batch freeze/remove)
   ============================================================ */
const DEBLOAT_PRESETS = [
  { id: "google", name: "Google extras", desc: "Non-essential Google apps", pkgs: [
    "com.google.android.apps.docs","com.google.android.apps.tachyon","com.google.android.videos",
    "com.google.android.apps.youtube.music","com.google.android.youtube","com.google.android.apps.magazines",
    "com.google.android.apps.books","com.google.android.play.games","com.google.android.apps.maps",
    "com.google.android.apps.photos","com.google.android.apps.googleassistant","com.google.android.apps.wellbeing",
    "com.google.android.apps.subscriptions.red","com.google.android.apps.turbo","com.google.android.keep",
    "com.google.android.apps.nbu.files","com.google.android.apps.walletnfcrel","com.google.android.googlequicksearchbox",
    "com.google.android.apps.youtube.kids","com.google.android.apps.podcasts","com.google.android.feedback",
    "com.google.android.marvin.talkback","com.google.android.projection.gearhead","com.google.ar.core",
  ]},
  { id: "samsung", name: "Samsung / One UI", desc: "Samsung pre-installs", pkgs: [
    "com.samsung.android.bixby.agent","com.samsung.android.bixby.wakeup","com.samsung.android.bixbyvision.framework",
    "com.samsung.android.app.spage","com.samsung.android.game.gamehome","com.samsung.android.game.gametools",
    "com.samsung.android.kidsinstaller","com.samsung.android.app.tips","com.samsung.android.scloud",
    "com.samsung.android.app.sharelive","com.samsung.android.aremoji","com.samsung.android.ardrawing",
    "com.samsung.android.arzone","com.samsung.android.app.galaxyfinder","com.sec.android.app.samsungapps",
    "com.samsung.android.spay","com.samsung.android.shealthmonitor","com.samsung.android.voc",
    "com.samsung.android.app.sbrowseredge","com.facebook.appmanager","com.facebook.services","com.facebook.system",
  ]},
  { id: "xiaomi", name: "Xiaomi / MIUI", desc: "MIUI / HyperOS bloat", pkgs: [
    "com.miui.analytics","com.miui.cleanmaster","com.miui.player","com.miui.video","com.miui.videoplayer",
    "com.miui.bugreport","com.miui.cloudservice","com.miui.cloudbackup","com.miui.msa.global",
    "com.xiaomi.mipicks","com.xiaomi.glgm","com.miui.systemAdSolution","com.miui.miservice",
    "com.mi.globalbrowser","com.miui.weather2","com.miui.notes","com.miui.compass","com.android.thememanager",
  ]},
  { id: "meta", name: "Meta / Facebook", desc: "Facebook stubs & services", pkgs: [
    "com.facebook.katana","com.facebook.system","com.facebook.appmanager","com.facebook.services","com.instagram.android",
  ]},
  { id: "microsoft", name: "Microsoft", desc: "Pre-installed MS apps", pkgs: [
    "com.microsoft.office.officehubrow","com.microsoft.skydrive","com.microsoft.office.outlook",
    "com.microsoft.office.word","com.microsoft.office.excel","com.microsoft.office.powerpoint",
    "com.linkedin.android","com.skype.raider",
  ]},
  { id: "carrier", name: "Carrier / operator", desc: "Common carrier bloat", pkgs: [
    "com.dti.att","com.att.myWireless","com.att.android.attsmartwifi","com.tmobile.pr.adapt","com.tmobile.simlock",
    "com.vzw.hss.myverizon","com.verizon.mips.services","com.verizon.messaging.vzmsgs","com.sprint.w.installer",
    "com.customermobile.preload.vzw","com.dt.iqi","com.ironsrc.aura.vodafone",
  ]},
  { id: "misc", name: "3rd-party preloads", desc: "Netflix, Spotify, etc.", pkgs: [
    "com.netflix.partner.activation","com.netflix.mediaclient","com.spotify.music","com.amazon.appmanager",
    "com.amazon.mShop.android.shopping","com.amazon.avod.thirdpartyclient","com.booking","com.ebay.mobile",
    "com.linkedin.android","com.king.candycrushsaga","com.aura.oobe.samsung",
  ]},
];
const debloatState = { apps: new Map(), selected: new Set(), open: new Set(), nuked: new Set(), support: null, drain: new Map(), view: "presets", sort: "drain", uad: new Map(), uadInfo: null };

async function scanDebloat() {
  const box = document.getElementById("debloat-results");
  spinnerInto(box, "Scanning installed packages…");
  let apps;
  try { apps = await runJSON("list_apps.sh", ["all"]); }
  catch (e) { box.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + "</div>"; return; }
  debloatState.apps = new Map();
  apps.forEach((a) => debloatState.apps.set(a.pkg, a));
  debloatState.selected = new Set();
  // Battery drain map (so we can rank/flag which apps eat the most battery) — best effort.
  debloatState.drain = new Map();
  try {
    if (!batData) batData = await runJSON("battery.sh");
    (batData.power || []).forEach((p) => { if (p.pkg) debloatState.drain.set(p.pkg, drainNum(p)); });
  } catch (e) { /* battery optional */ }
  // capability + current nuke list (best-effort)
  try { debloatState.support = await runJSON("nuke.sh", ["support"]); } catch (e) { debloatState.support = null; }
  try { const nl = await runJSON("nuke.sh", ["list"]); debloatState.nuked = new Set(nl.items || []); } catch (e) { debloatState.nuked = new Set(); }
  // Community debloat classifications (Universal Android Debloater DB) — fetched
  // via the app's native downloader into the script cache, then parsed by lists.sh
  // (which falls back to that cache when the shell has no curl/wget).
  try {
    try { await nativeDownload(UAD_URL, DATA + "netcache/uad_lists.json"); } catch (dlErr) { /* use stale cache */ }
    const u = await runJSON("lists.sh", ["debloat"]);
    if (u && u.ok && u.map) { debloatState.uad = new Map(Object.entries(u.map)); debloatState.uadInfo = { count: u.count, online: u.online }; }
  } catch (e) { /* offline / not cached — curated presets still work */ }
  const sh = document.getElementById("debloat-support");
  if (sh) {
    if (debloatState.support && debloatState.support.whiteout)
      sh.innerHTML = MI("verified","sm") + " Systemless <b>Nuke</b> ready — system apps can be fully removed (reboot to apply, reversible from the Nuked list).";
    else
      sh.innerHTML = MI("gpp_maybe","sm") + " Whiteout nuke unsupported here — <b>Nuke</b> falls back to a reversible per-user uninstall.";
    if (debloatState.uadInfo && debloatState.uadInfo.count) {
      sh.innerHTML += `<br>${MI("public","sm")} Community safety DB: <b>${Number(debloatState.uadInfo.count).toLocaleString()}</b> classifications loaded `
        + (debloatState.uadInfo.online ? "(updated from internet)." : "(from offline cache).");
    }
  }
  renderDebloat();
}
const UAD_REMOVAL = { R: ["safe", "good", "Recommended — generally safe to remove"],
  A: ["advanced", "", "Advanced — safe for most, know what it does"],
  E: ["expert", "warn", "Expert — may affect features"],
  U: ["unsafe", "bad", "Unsafe — can break the system / bootloop"] };
function dblSafety(pk) {
  const v = debloatState.uad.get(pk); if (!v) return null;
  return { list: v.split(":")[0], removal: v.split(":")[1] || "" };
}
function dblBadges(a, pk) {
  const frozen = a && a.enabled === false;
  const nuked = debloatState.nuked.has(pk);
  const drain = debloatState.drain.get(pk);
  let b = nuked ? `<span class="badge warn">nuked</span>`
    : frozen ? `<span class="badge warn">frozen</span>`
    : `<span class="badge ${a && a.system ? "" : "good"}">${a && a.system ? "system" : "user"}</span>`;
  // Community safety classification (UAD) — tells you if it's safe to remove.
  const s = dblSafety(pk);
  if (s && UAD_REMOVAL[s.removal]) {
    const r = UAD_REMOVAL[s.removal];
    b += ` <span class="badge ${r[1]}" title="${esc(r[2])}">${r[0]}</span>`;
  }
  if (drain != null && drain > 0) {
    const pe = batData && (batData.power || []).find((p) => p.pkg === pk);
    b += ` <span class="badge bad">${MI("bolt","sm")} ${pe ? drainLabel(pe) : Math.round(drain)}</span>`;
  }
  return b;
}
function dblRow(pk) {
  const a = debloatState.apps.get(pk);
  const sel = debloatState.selected.has(pk);
  return `<label class="dbl-row ${sel ? "sel" : ""}">
    <input type="checkbox" class="dbl-cb" data-pkg="${esc(pk)}" ${sel ? "checked" : ""}>
    ${appIcon(pk, pk)}
    <span class="dbl-pkg">${esc(pk)}</span>
    ${dblBadges(a, pk)}
  </label>`;
}
function dblSort(pkgs) {
  if (debloatState.sort === "name") return pkgs.slice().sort((a, b) => a.localeCompare(b));
  if (debloatState.sort === "safety") {
    // Safest-to-remove first: Recommended > Advanced > Expert > Unsafe > unknown.
    const rank = { R: 0, A: 1, E: 2, U: 3 };
    const r = (p) => { const s = dblSafety(p); return s ? (rank[s.removal] != null ? rank[s.removal] : 4) : 5; };
    return pkgs.slice().sort((a, b) => r(a) - r(b) || a.localeCompare(b));
  }
  // by battery drain desc, then name
  return pkgs.slice().sort((a, b) => {
    const da = debloatState.drain.get(a) || 0, db = debloatState.drain.get(b) || 0;
    return db - da || a.localeCompare(b);
  });
}
function renderDebloat() {
  const box = document.getElementById("debloat-results");
  const q = (document.getElementById("debloat-search").value || "").toLowerCase().trim();
  if (!debloatState.apps.size) { box.innerHTML = '<div class="empty-note">Tap “Scan device for bloat”.</div>'; updateDebloatBar(); return; }
  let html = "";

  if (debloatState.view === "presets") {
    // Curated Canta-style preset groups…
    DEBLOAT_PRESETS.forEach((p) => {
      const present = dblSort(p.pkgs.filter((pk) => debloatState.apps.has(pk) && (!q || pk.toLowerCase().includes(q))));
      if (!present.length) return;
      const opened = debloatState.open.has(p.id) || !!q;
      html += `<div class="dbl-group">
        <button class="dbl-head" data-dgroup="${p.id}">
          <div><div class="dbl-name">${esc(p.name)}</div><div class="dbl-desc">${esc(p.desc)}</div></div>
          <span class="dbl-count">${present.length}</span>
          <span class="dbl-chev ${opened ? "open" : ""}">${CHEV}</span>
        </button>
        <div class="dbl-body ${opened ? "" : "hidden"}" id="dgrp-${p.id}">`;
      present.forEach((pk) => { html += dblRow(pk); });
      html += "</div></div>";
    });
    // …plus an always-present "Everything else" group so the screen is never blank.
    const inPreset = new Set();
    DEBLOAT_PRESETS.forEach((p) => p.pkgs.forEach((pk) => inPreset.add(pk)));
    const others = dblSort(Array.from(debloatState.apps.keys())
      .filter((pk) => !inPreset.has(pk) && (!q || pk.toLowerCase().includes(q))));
    if (others.length) {
      const opened = debloatState.open.has("__other") || !!q;
      html += `<div class="dbl-group">
        <button class="dbl-head" data-dgroup="__other">
          <div><div class="dbl-name">All other apps</div><div class="dbl-desc">Everything not in a curated list</div></div>
          <span class="dbl-count">${others.length}</span>
          <span class="dbl-chev ${opened ? "open" : ""}">${CHEV}</span>
        </button>
        <div class="dbl-body ${opened ? "" : "hidden"}" id="dgrp-__other">`;
      others.slice(0, 500).forEach((pk) => { html += dblRow(pk); });
      html += "</div></div>";
    }
    if (!html) html = '<div class="empty-note">No packages match your filter.</div>';
  } else {
    // Flat list views: system / user / disabled — guarantees content, sortable by battery.
    let pkgs = Array.from(debloatState.apps.keys()).filter((pk) => {
      const a = debloatState.apps.get(pk);
      if (q && pk.toLowerCase().indexOf(q) === -1) return false;
      if (debloatState.view === "system") return a && a.system;
      if (debloatState.view === "user") return a && !a.system;
      if (debloatState.view === "disabled") return a && a.enabled === false;
      return true;
    });
    pkgs = dblSort(pkgs);
    const titles = { system: "All system apps", user: "All user apps", disabled: "Disabled apps" };
    html += `<div class="subhead">${esc(titles[debloatState.view] || "Apps")} · ${pkgs.length}</div>`;
    if (!pkgs.length) html += '<div class="empty-note">No apps match.</div>';
    else { html += '<div class="dbl-body">'; pkgs.slice(0, 600).forEach((pk) => { html += dblRow(pk); }); html += "</div>"; }
  }

  box.innerHTML = html;
  window.__swObserveIcons(box);
  box.querySelectorAll("[data-dgroup]").forEach((b) => b.addEventListener("click", () => {
    const id = b.dataset.dgroup;
    if (debloatState.open.has(id)) debloatState.open.delete(id); else debloatState.open.add(id);
    renderDebloat();
  }));
  box.querySelectorAll(".dbl-cb").forEach((cb) => cb.addEventListener("change", () => {
    const pk = cb.dataset.pkg;
    if (cb.checked) debloatState.selected.add(pk); else debloatState.selected.delete(pk);
    cb.closest(".dbl-row").classList.toggle("sel", cb.checked);
    updateDebloatBar(); haptic();
  }));
  updateDebloatBar();
}
function updateDebloatBar() {
  const n = debloatState.selected.size;
  document.getElementById("debloat-count").textContent = n + " selected";
  document.querySelectorAll("#debloat-multibar [data-dbatch]").forEach((b) => b.disabled = (n === 0));
  const nb = document.getElementById("debloat-nuke");
  if (nb) {
    nb.disabled = (n === 0);
    const sel = Array.from(debloatState.selected);
    const allNuked = sel.length > 0 && sel.every((p) => debloatState.nuked.has(p));
    nb.textContent = allNuked ? "Restore" : "Nuke";
  }
}
async function debloatNuke() {
  const sel = Array.from(debloatState.selected);
  if (!sel.length) return;
  const allNuked = sel.every((p) => debloatState.nuked.has(p));
  const box = document.getElementById("debloat-results");
  if (allNuked) {
    const ok = await confirmDialog("Restore " + sel.length + " app(s)?",
      "These system apps will be re-listed and reinstalled. Reboot to fully restore.", "Restore", false);
    if (!ok) return;
    spinnerInto(box, "Restoring…");
    try { const r = await runJSON("nuke.sh", ["restore"].concat(sel)); snack(r.ok ? r.detail : r.error); haptic(18); }
    catch (e) { snack(scanErr(e)); }
  } else {
    const wo = debloatState.support && debloatState.support.whiteout;
    const ok = await confirmDialog("Nuke " + sel.length + " app(s)?",
      (wo ? "Selected apps will be removed systemlessly via whiteouts — they vanish from the system after a reboot. "
          : "Whiteouts aren't supported here, so a reversible per-user uninstall will be used instead. ") +
      "This is fully reversible (select them again → Restore). Critical components are skipped.", "Nuke", true);
    if (!ok) return;
    spinnerInto(box, "Nuking " + sel.length + " app(s)…");
    try { const r = await runJSON("nuke.sh", ["nuke"].concat(sel)); snack(r.ok ? r.detail : r.error); haptic(22); }
    catch (e) { snack(scanErr(e)); }
  }
  await scanDebloat();
}
async function debloatBatch(action) {
  const pkgs = Array.from(debloatState.selected);
  if (!pkgs.length) return;
  const labels = { freeze: "Freeze", defreeze: "Unfreeze", uninstall: "Remove" };
  const danger = action === "uninstall";
  const ok = await confirmDialog(
    labels[action] + " " + pkgs.length + " app" + (pkgs.length > 1 ? "s" : "") + "?",
    (danger ? "These will be uninstalled for the current user (data kept, restorable via Unfreeze→reinstall). "
            : "") + "Critical system components are automatically skipped.",
    labels[action], danger);
  if (!ok) return;
  const box = document.getElementById("debloat-results");
  spinnerInto(box, labels[action] + "ing " + pkgs.length + " app(s)…");
  let r;
  try { r = await runJSON("batch.sh", [action].concat(pkgs)); }
  catch (e) { snack(scanErr(e)); renderDebloat(); return; }
  snack(`${labels[action]}: ${r.done} done, ${r.failed} skipped`);
  // refresh states
  await scanDebloat();
}

/* ============================================================
   PROCESS MONITOR  (btop-style, safe kill)
   ============================================================ */
let procTimer = null, procData = [], procSort = "cpu";
function meter(label, pct, sub) {
  pct = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  const cls = pct >= 90 ? "bad" : pct >= 70 ? "warn" : "";
  return `<div class="pm-meter"><div class="pm-top"><span>${esc(label)}</span><b>${pct == null ? "—" : pct + "%"}</b></div>
    <div class="meter ${cls}"><span style="width:${pct}%"></span></div>
    ${sub ? `<div class="pm-sub">${esc(sub)}</div>` : ""}</div>`;
}
async function openProcs() {
  document.getElementById("proc-meters").innerHTML = "";
  const list = document.getElementById("proc-list");
  spinnerInto(list, "Sampling processes (1s)…");
  await loadProcs();
}
async function loadProcs() {
  let d;
  try { d = await runJSON("processes.sh", ["list"]); }
  catch (e) { document.getElementById("proc-list").innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + "</div>"; return; }
  procData = d.procs || [];
  document.getElementById("proc-meters").innerHTML =
    meter("CPU", d.cpu_pct, (procData.length) + " processes") + meter("Memory", d.mem_used_pct, "");
  renderProcs();
}
function renderProcs() {
  const list = document.getElementById("proc-list");
  const arr = procData.slice().sort((a, b) => {
    if (procSort === "name") return String(a.name).localeCompare(String(b.name));
    return (b[procSort] || 0) - (a[procSort] || 0);
  });
  if (!arr.length) { list.innerHTML = '<div class="empty-note">No processes.</div>'; return; }
  list.innerHTML = arr.map((p) => {
    const cpu = (p.cpu == null ? 0 : p.cpu);
    const cc = cpu >= 25 ? "bad" : cpu >= 8 ? "warn" : "";
    return `<button class="proc-row" data-pid="${p.pid}" data-name="${esc(p.name)}">
      <span class="proc-name">${esc(p.name)}</span>
      <span class="proc-meta">${humanKB(p.rss_kb)} · pid ${p.pid}</span>
      <span class="proc-cpu ${cc}">${cpu.toFixed ? cpu.toFixed(1) : cpu}%</span>
    </button>`;
  }).join("");
  list.querySelectorAll(".proc-row").forEach((b) =>
    b.addEventListener("click", () => procActions(b.dataset.pid, b.dataset.name)));
}
async function procActions(pid, name) {
  const v = await showDialog({
    title: name || ("PID " + pid),
    html: `<div class="rich">PID <b>${esc(pid)}</b>. Send a stop signal to this process. The system may restart managed services automatically.</div>`,
    actions: [
      { label: "Cancel", kind: "text", value: null },
      { label: "Terminate", kind: "tonal", value: "kill" },
      { label: "Force kill", kind: "danger", value: "force" },
    ],
  });
  if (!v) return;
  try {
    const r = await runJSON("processes.sh", [v, pid]);
    snack(r.ok ? r.detail : (r.error || "Failed")); haptic(18);
  } catch (e) { snack(scanErr(e)); }
  setTimeout(loadProcs, 400);
}
function setProcAuto(on) {
  clearInterval(procTimer); procTimer = null;
  if (on) procTimer = setInterval(loadProcs, 2500);
}

/* ============================================================
   TERMINAL  (root shell)
   ============================================================ */
let termCwd = "/data/adb", termHist = [], termHistIdx = -1;
const TERM_QUICK = ["ls -la", "df -h", "free -m", "id", "uname -a", "getprop | head -40", "dmesg | tail -40", "top -b -n1 | head -20"];
function openTerminal() {
  const q = document.getElementById("term-quick");
  if (!q.dataset.built) {
    q.dataset.built = "1";
    q.innerHTML = TERM_QUICK.map((c) => `<button class="chip-btn small" data-tq="${esc(c)}">${esc(c)}</button>`).join("");
    q.querySelectorAll("[data-tq]").forEach((b) => b.addEventListener("click", () => {
      const inp = document.getElementById("term-cmd"); inp.value = b.dataset.tq; inp.focus();
    }));
  }
  const out = document.getElementById("term-out");
  if (!out.dataset.greeted) {
    out.dataset.greeted = "1";
    if (!hasBridge()) termPrint("Open Sweeper from your root manager's WebUI to use the terminal.", "err");
    else termPrint("Sweeper root shell — type a command and press ↵. Use the chips for quick commands.", "sys");
  }
  document.getElementById("term-ps").textContent = termCwd + " #";
  setTimeout(() => document.getElementById("term-cmd").focus(), 80);
}
function termPrint(text, cls) {
  const out = document.getElementById("term-out");
  const div = document.createElement("div");
  div.className = "term-line" + (cls ? " " + cls : "");
  div.textContent = text;
  out.appendChild(div);
  out.scrollTop = out.scrollHeight;
}
async function termRun() {
  const inp = document.getElementById("term-cmd");
  const cmd = inp.value.trim();
  if (!cmd) return;
  termHist.push(cmd); termHistIdx = termHist.length;
  termPrint(termCwd + " # " + cmd, "cmd");
  inp.value = "";
  if (cmd === "clear") { document.getElementById("term-out").innerHTML = ""; return; }
  let r;
  try { r = await runJSON("term.sh", ["run", termCwd, cmd]); }
  catch (e) { termPrint(scanErr(e), "err"); return; }
  if (r.cwd) { termCwd = r.cwd; document.getElementById("term-ps").textContent = termCwd + " #"; }
  if (r.out) termPrint(r.out, r.code === 0 ? "" : "err");
  if (r.code !== 0 && !r.out) termPrint("[exit " + r.code + "]", "err");
  haptic(8);
}

/* ============================================================
   AD & TRACKER BLOCKER
   ============================================================ */
/* Fetch every enabled blocklist via the app's native downloader, writing each
   straight into the script data dir. Returns the count fetched. Falls back to
   the shell `update` action on the rare device that does have curl/wget. */
async function adblockFetchLists(progress) {
  try {
    const defs = await runJSON("adblock.sh", ["defs"]);
    const dir = (defs && defs.dir) || (DATA + "adblock/sources");
    const enabled = ((defs && defs.sources) || []).filter((s) => s.enabled && s.url);
    if (!enabled.length) return 0;
    if (!hasDownloader()) {
      try { const r = await runJSON("adblock.sh", ["update"]); return r && r.ok ? enabled.length : 0; }
      catch (e) { return 0; }
    }
    let got = 0;
    for (let i = 0; i < enabled.length; i++) {
      const s = enabled[i];
      if (progress) progress(`Downloading ${i + 1}/${enabled.length}…`);
      try { await nativeDownload(s.url, dir + "/" + s.id + ".txt"); got++; }
      catch (e) { /* skip a single failing list, keep going */ }
    }
    return got;
  } catch (e) { return 0; }
}

async function buildAdblock() {
  const body = document.getElementById("adblock-body");
  spinnerInto(body, "Reading ad-blocker status…");
  let st, src;
  try { st = await runJSON("adblock.sh", ["status"]); src = await runJSON("adblock.sh", ["sources"]); }
  catch (e) { body.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + "</div>"; return; }
  const sources = (src && src.sources) || [];
  let html = `
    <div class="card hero-mini">
      <div class="hm-ic">${SVG.shield}</div>
      <div class="hm-meta"><div class="hm-big">${st.enabled ? "Protected" : "Off"}</div>
        <div class="hm-sub">${st.blocked ? Number(st.blocked).toLocaleString() + " domains blocked" : "No list applied yet"}</div></div>
      <label class="switch big"><input type="checkbox" id="ab-master" ${st.enabled ? "checked" : ""}><span class="track"></span><span class="thumb"></span></label>
    </div>
    <div class="cta-row"><button class="btn tonal big" id="ab-update">${SVG.shield} Download / update lists</button></div>
    <div class="section-head">Blocklists</div>
    <div class="set-card">` +
    sources.map((s) => `<div class="switch-row"><div><div class="sl">${esc(s.name)}</div>
      <div class="sd">${s.entries ? Number(s.entries).toLocaleString() + " entries" : "not downloaded"}</div></div>
      <label class="switch"><input type="checkbox" class="ab-src" data-id="${esc(s.id)}" ${s.enabled ? "checked" : ""}><span class="track"></span><span class="thumb"></span></label></div>`).join("") +
    `</div>
    <div class="section-head">Custom rules</div>
    <div class="set-card">
      <div class="field-row"><input type="text" id="ab-block" placeholder="block a host e.g. ads.example.com" autocomplete="off"><button class="btn tonal small" id="ab-block-add">Block</button></div>
      <div id="ab-block-list" class="chip-list"></div>
      <div class="field-row" style="margin-top:10px"><input type="text" id="ab-allow" placeholder="allow (whitelist) a host" autocomplete="off"><button class="btn tonal small" id="ab-allow-add">Allow</button></div>
      <div id="ab-allow-list" class="chip-list"></div>
    </div>
    <p class="hint">Systemless: a generated hosts file is bind-mounted over <code>/system/etc/hosts</code> and re-applied on every boot. Your system partition is never modified.</p>`;
  body.innerHTML = html;
  document.getElementById("ab-master").addEventListener("change", async (e) => {
    if (e.target.checked) {
      spinnerInto(body, "Downloading blocklists…");
      const got = await adblockFetchLists((m) => spinnerInto(body, m));
      spinnerInto(body, "Enabling…");
      try { const r = await runJSON("adblock.sh", ["enable"]); snack(r.ok ? r.detail : r.error); }
      catch (er) { snack(scanErr(er)); }
    } else {
      spinnerInto(body, "Disabling…");
      try { const r = await runJSON("adblock.sh", ["disable"]); snack(r.ok ? r.detail : r.error); }
      catch (er) { snack(scanErr(er)); }
    }
    buildAdblock();
  });
  document.getElementById("ab-update").addEventListener("click", async () => {
    const b = document.getElementById("ab-update"); b.disabled = true; b.textContent = "Downloading…";
    const got = await adblockFetchLists((m) => { b.textContent = m; });
    if (got > 0) {
      try { const r = await runJSON("adblock.sh", ["rebuild"]); snack(r.ok ? r.detail : r.error); }
      catch (e) { snack(scanErr(e)); }
    } else {
      snack(hasDownloader() ? "No lists enabled, or download failed — check connection." : "Downloader unavailable.");
    }
    buildAdblock();
  });
  body.querySelectorAll(".ab-src").forEach((cb) => cb.addEventListener("change", async () => {
    try { await runJSON("adblock.sh", ["toggle_source", cb.dataset.id, cb.checked ? "1" : "0"]); snack("Updated — tap Update to rebuild"); }
    catch (e) { snack(scanErr(e)); }
  }));
  const renderRules = async () => {
    try {
      const bl = await runJSON("adblock.sh", ["block_list"]);
      const al = await runJSON("adblock.sh", ["allow_list"]);
      document.getElementById("ab-block-list").innerHTML = (bl.items || []).map((h) => chipDel(h, "block")).join("") || '<span class="muted">none</span>';
      document.getElementById("ab-allow-list").innerHTML = (al.items || []).map((h) => chipDel(h, "allow")).join("") || '<span class="muted">none</span>';
      bindRuleChips();
    } catch (e) {}
  };
  const chipDel = (h, kind) => `<span class="rule-chip" data-kind="${kind}" data-host="${esc(h)}">${esc(h)}<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5L12 10.59L6.41 5L5 6.41L10.59 12L5 17.59L6.41 19L12 13.41L17.59 19L19 17.59L13.41 12L19 6.41Z"/></svg></span>`;
  const bindRuleChips = () => document.querySelectorAll(".rule-chip").forEach((c) => c.addEventListener("click", async () => {
    const act = c.dataset.kind === "block" ? "block_del" : "allow_del";
    try { await runJSON("adblock.sh", [act, c.dataset.host]); renderRules(); } catch (e) {}
  }));
  window.__abRenderRules = renderRules;
  document.getElementById("ab-block-add").addEventListener("click", async () => {
    const v = document.getElementById("ab-block").value.trim(); if (!v) return;
    try { const r = await runJSON("adblock.sh", ["block_add", v]); snack(r.ok ? r.detail : r.error); document.getElementById("ab-block").value = ""; renderRules(); } catch (e) { snack(scanErr(e)); }
  });
  document.getElementById("ab-allow-add").addEventListener("click", async () => {
    const v = document.getElementById("ab-allow").value.trim(); if (!v) return;
    try { const r = await runJSON("adblock.sh", ["allow_add", v]); snack(r.ok ? r.detail : r.error); document.getElementById("ab-allow").value = ""; renderRules(); } catch (e) { snack(scanErr(e)); }
  });
  renderRules();
}

/* ============================================================
   BUILD.PROP EDITOR
   ============================================================ */
async function buildBuildprop() {
  const body = document.getElementById("buildprop-body");
  spinnerInto(body, "Reading system properties…");
  let common, custom;
  try { common = await runJSON("buildprop.sh", ["common"]); custom = await runJSON("buildprop.sh", ["custom"]); }
  catch (e) { body.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + "</div>"; return; }
  const rp = common.resetprop;
  let html = "";
  if (!rp) html += `<div class="banner soft">${SVG.info}<span>resetprop not found — changes can't be applied live, only saved for next boot.</span></div>`;
  html += `<div class="searchbar"><svg viewBox="0 0 24 24"><path d="M9.5 3A6.5 6.5 0 0 1 16 9.5c0 1.61-.59 3.09-1.56 4.23l.27.27h.79l5 5l-1.5 1.5l-5-5v-.79l-.27-.27A6.516 6.516 0 0 1 9.5 16A6.5 6.5 0 0 1 3 9.5A6.5 6.5 0 0 1 9.5 3Z"/></svg>
    <input type="text" id="bp-search" placeholder="Search any property…" autocomplete="off"></div>
    <div id="bp-search-results"></div>`;
  if (custom.props && custom.props.length) {
    html += '<div class="section-head">Your overrides</div><div class="set-card" id="bp-custom">';
    html += custom.props.map((p) => bpRow(p.key, p.val, true)).join("");
    html += "</div>";
  }
  html += '<div class="section-head">Common tweaks</div><div class="set-card">';
  html += (common.props || []).map((p) => bpEditRow(p)).join("");
  html += "</div>";
  html += `<div class="section-head">Add property</div><div class="set-card">
    <div class="field-row"><input type="text" id="bp-k" placeholder="ro.some.property" autocomplete="off"></div>
    <div class="field-row" style="margin-top:8px"><input type="text" id="bp-v" placeholder="value" autocomplete="off"><button class="btn tonal small" id="bp-add">Set</button></div></div>`;
  html += `<p class="hint">Changes are written to the module's <code>system.prop</code> (systemless) and applied live via <code>resetprop</code> when available. Some props only take effect after a reboot.</p>`;
  body.innerHTML = html;

  body.querySelectorAll(".bp-set").forEach((b) => b.addEventListener("click", async () => {
    const k = b.dataset.k; const inp = body.querySelector(`input[data-k="${cssEsc(k)}"]`);
    const v = inp ? inp.value : ""; await bpSet(k, v);
  }));
  body.querySelectorAll(".bp-reset").forEach((b) => b.addEventListener("click", async () => {
    const ok = await confirmDialog("Remove override?", "Delete the saved override for " + b.dataset.k + "?", "Remove", true);
    if (!ok) return;
    try { const r = await runJSON("buildprop.sh", ["reset", b.dataset.k]); snack(r.ok ? r.detail : r.error); buildBuildprop(); } catch (e) { snack(scanErr(e)); }
  }));
  const addBtn = body.querySelector("#bp-add");
  if (addBtn) addBtn.addEventListener("click", async () => {
    const k = body.querySelector("#bp-k").value.trim(); const v = body.querySelector("#bp-v").value;
    if (!k) return; await bpSet(k, v); buildBuildprop();
  });
  const s = body.querySelector("#bp-search");
  let bpT;
  s.addEventListener("input", () => { clearTimeout(bpT); bpT = setTimeout(() => bpSearch(s.value), 350); });
}
function cssEsc(s) { return String(s).replace(/[^a-zA-Z0-9_.\-]/g, "\\$&"); }
function bpEditRow(p) {
  return `<div class="bp-row"><div class="bp-info"><div class="bp-label">${esc(p.label)}</div>
    <div class="bp-key">${esc(p.key)}</div><div class="bp-hint">${esc(p.hint)}</div></div>
    <div class="bp-edit"><input type="text" data-k="${esc(p.key)}" value="${esc(p.value === "—" ? "" : p.value)}" placeholder="—" autocomplete="off">
    <button class="btn tonal small bp-set" data-k="${esc(p.key)}">Set</button></div></div>`;
}
function bpRow(k, v, custom) {
  return `<div class="bp-row"><div class="bp-info"><div class="bp-key">${esc(k)}</div></div>
    <div class="bp-edit"><input type="text" data-k="${esc(k)}" value="${esc(v)}" autocomplete="off">
    <button class="btn tonal small bp-set" data-k="${esc(k)}">Set</button>
    ${custom ? `<button class="btn text small bp-reset" data-k="${esc(k)}">✕</button>` : ""}</div></div>`;
}
async function bpSet(k, v) {
  try { const r = await runJSON("buildprop.sh", ["set", k, v]); snack(r.ok ? r.detail : r.error); haptic(); }
  catch (e) { snack(scanErr(e)); }
}
async function bpSearch(q) {
  const box = document.getElementById("bp-search-results");
  if (!q || !q.trim()) { box.innerHTML = ""; return; }
  try {
    const r = await runJSON("buildprop.sh", ["search", q.trim()]);
    box.innerHTML = '<div class="set-card">' + ((r.props || []).slice(0, 60).map((p) =>
      `<div class="kv"><span class="k">${esc(p.key)}</span><span class="v">${esc(p.val)}</span></div>`).join("") || '<div class="empty-note">No matches.</div>') + "</div>";
  } catch (e) { box.innerHTML = ""; }
}

/* ============================================================
   PERFORMANCE & FPS
   ============================================================ */
let perfTimer = null;
async function openPerf() { await loadPerf(); }
async function loadPerf() {
  const body = document.getElementById("perf-body");
  if (!body.dataset.loaded) spinnerInto(body, "Reading sensors…");
  let d;
  try { d = await runJSON("perf.sh", ["snapshot"]); }
  catch (e) { body.innerHTML = '<div class="empty-note">' + esc(scanErr(e)) + "</div>"; return; }
  body.dataset.loaded = "1";
  const hz = d.hz == null ? "—" : Math.round(d.hz) + " Hz";
  const gridCards = [
    { label: "Refresh rate", value: hz, sub: d.modes ? d.modes + " Hz" : "display", c: "" },
    { label: "CPU governor", value: d.cpu_gov || "—", sub: (d.cores ? d.cores.length + " cores" : ""), c: "" },
    { label: "GPU", value: d.gpu_mhz == null ? "—" : d.gpu_mhz + " MHz", sub: (d.gpu_load == null ? (d.gpu_gov || "") : d.gpu_load + "% load"), c: "" },
    { label: "Memory", value: d.mem_used_pct == null ? "—" : d.mem_used_pct + "%", sub: "used", c: d.mem_used_pct >= 88 ? "bad" : d.mem_used_pct >= 70 ? "warn" : "" },
    { label: "Load (1m)", value: d.load1 == null ? "—" : d.load1, sub: "scheduler", c: "" },
    { label: "Jank", value: d.janky_pct == null ? "—" : d.janky_pct + "%", sub: (d.frames == null ? "no app data" : d.frames + " frames"), c: d.janky_pct >= 20 ? "bad" : d.janky_pct >= 8 ? "warn" : "good" },
  ];
  let html = `<div class="stat-grid">` + gridCards.map((c) =>
    `<div class="stat ${c.c}"><div class="stat-top"><span class="stat-label">${esc(c.label)}</span></div><div class="stat-value">${esc(c.value)}</div><div class="stat-sub">${esc(c.sub)}</div></div>`).join("") + "</div>";
  if (d.fg_app && d.fg_app !== "—") html += `<p class="hint">Foreground app: <b>${esc(d.fg_app)}</b> — frame stats are sampled from this app.</p>`;
  // per-core bars
  if (d.cores && d.cores.length) {
    html += '<div class="section-head">CPU cores</div><div class="set-card">';
    html += d.cores.map((c) => {
      const pct = c.max_mhz > 0 ? Math.round(c.cur_mhz / c.max_mhz * 100) : 0;
      return `<div class="core-row"><span class="core-n">${c.online ? "" : "○ "}CPU${c.core}</span>
        <div class="meter ${pct >= 85 ? "warn" : ""}"><span style="width:${pct}%"></span></div>
        <span class="core-f">${c.cur_mhz}/${c.max_mhz}</span></div>`;
    }).join("");
    html += "</div>";
  }
  html += `<p class="hint">A true always-on FPS overlay needs a system-level companion app (coming to the native build). This panel reports live display, CPU, GPU & frame-jank telemetry.</p>`;
  body.innerHTML = html;
}
function setPerfAuto(on) {
  clearInterval(perfTimer); perfTimer = null;
  if (on) perfTimer = setInterval(loadPerf, 1500);
}

/* ============================================================
   Wiring for new features
   ============================================================ */
function initNewFeatures() {
  // apps sub-tab -> debloat (scan lazily handled by its own button)
  // debloat search + batch
  const ds = document.getElementById("debloat-search");
  if (ds) ds.addEventListener("input", () => renderDebloat());
  document.querySelectorAll("#debloat-view [data-dview]").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll("#debloat-view [data-dview]").forEach((x) => x.classList.toggle("active", x === b));
      debloatState.view = b.dataset.dview; haptic();
      if (debloatState.apps.size) renderDebloat();
    }));
  document.querySelectorAll("#debloat-sort [data-dsort]").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll("#debloat-sort [data-dsort]").forEach((x) => x.classList.toggle("active", x === b));
      debloatState.sort = b.dataset.dsort; haptic();
      if (debloatState.apps.size) renderDebloat();
    }));
  document.querySelectorAll("#debloat-multibar [data-dbatch]").forEach((b) =>
    b.addEventListener("click", () => debloatBatch(b.dataset.dbatch)));
  const dnuke = document.getElementById("debloat-nuke");
  if (dnuke) dnuke.addEventListener("click", debloatNuke);
  updateDebloatBar();

  // process monitor
  document.querySelectorAll(".seg-item[data-psort]").forEach((s) => s.addEventListener("click", () => {
    document.querySelectorAll(".seg-item[data-psort]").forEach((x) => x.classList.toggle("active", x === s));
    procSort = s.dataset.psort; renderProcs();
  }));
  const pa = document.getElementById("proc-auto");
  if (pa) pa.addEventListener("change", (e) => setProcAuto(e.target.checked));

  // terminal
  const tc = document.getElementById("term-cmd");
  if (tc) {
    tc.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); termRun(); }
      else if (e.key === "ArrowUp") { if (termHistIdx > 0) { termHistIdx--; tc.value = termHist[termHistIdx] || ""; } }
      else if (e.key === "ArrowDown") { if (termHistIdx < termHist.length - 1) { termHistIdx++; tc.value = termHist[termHistIdx] || ""; } else { termHistIdx = termHist.length; tc.value = ""; } }
    });
    document.getElementById("term-run").addEventListener("click", termRun);
    document.getElementById("term-clear").addEventListener("click", () => { document.getElementById("term-out").innerHTML = ""; });
  }

  // performance live toggle
  const pf = document.getElementById("perf-auto");
  if (pf) pf.addEventListener("change", (e) => setPerfAuto(e.target.checked));

  // stop live timers when navigating away
  document.querySelectorAll(".nav-item,[data-backto],.overflow-item").forEach((b) =>
    b.addEventListener("click", () => { setProcAuto(false); setPerfAuto(false);
      const pac = document.getElementById("proc-auto"); if (pac) pac.checked = false;
      const pfc = document.getElementById("perf-auto"); if (pfc) pfc.checked = false; }));

  // dynamic colors at boot
  if (Settings.dynamicColors) loadMonetSeed();
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initNewFeatures);
else initNewFeatures();


/* ============================================================
   Native app integration — hardware back + scroll elevation.
   ============================================================ */
// Elevate the top app bar once the content scrolls (MD3 behavior).
window.addEventListener("scroll", function () {
  document.body.classList.toggle("scrolled", (window.scrollY || document.documentElement.scrollTop) > 4);
}, { passive: true });

// Called by MainActivity when the hardware back button is pressed.
// Returns true if Sweeper handled it (closed a sheet/dialog or navigated to
// Home); false means "nothing to go back to" so the app may exit.
window.__sweeperBack = function () {
  try {
    // 1) Close an open confirm dialog / sheet.
    var scrim = document.getElementById("scrim");
    if (scrim && !scrim.classList.contains("hidden")) {
      var cancel = document.getElementById("dialog-cancel");
      if (cancel) cancel.click(); else scrim.classList.add("hidden");
      return true;
    }
    // 2) Close the overflow menu.
    var ov = document.getElementById("overflow");
    if (ov && !ov.classList.contains("hidden")) { ov.classList.add("hidden"); return true; }
    // 3) If we're not on Home (including tool sub-screens), go Home.
    var visible = document.querySelector(".page:not(.hidden)");
    var id = visible ? visible.id.replace("page-", "") : "home";
    if (id !== "home" && typeof showPage === "function") { showPage("home"); return true; }
  } catch (e) { /* fall through to exit */ }
  return false;
};
