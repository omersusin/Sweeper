# Sweeper — System Cleanup & Toolbox 🧹

**The tidy cousin of a certain green Minecraft mob.** Sweeper is a friendly,
all-in-one cleanup, battery, performance & root toolbox module with a polished
**Material You** web interface. It runs on **KernelSU**, **KernelSU Next**,
**SukiSU Ultra**, **APatch**, and **Magisk** (via MMRL / WebUI-X).

- **Version:** 4.2.0
- **Author:** Ömer SÜSİN
- **Module ID:** `sweeper`

---

## 🆕 What's new in 4.2.0 (Material Symbols · internet lists · live battery)

- **Material Symbols icons everywhere.** Replaced the mixed inline-SVG/emoji
  icon set with Google's **Material Symbols (Rounded)** font, bundled *offline*
  inside the module (`webroot/material-symbols.woff2`, ~445 KB) so it renders
  with no network and never falls back to tofu. Navigation, top bar, overflow
  menu, tool grid and section icons all use it.
- **Lag fixed — lazy icon loading.** Long lists (Debloater, Apps) used to fetch
  hundreds of `ksu://icon` bitmaps at once and froze the WebUI. Icons now load
  lazily via an `IntersectionObserver` (only when a row scrolls into view).
- **Battery now always answers "what's eating my battery?"** Added a third,
  *live* data source: when a ROM exposes no per-app mAh (common after charging),
  `battery.sh` falls back to a live `dumpsys cpuinfo` CPU snapshot. System apps
  burning CPU/heat now surface on the Drainers tab with one-tap **Freeze**.
- **Internet-connected lists.**
  - New shared `net.sh` downloader (curl → wget → busybox) with a connectivity
    probe and a 7-day on-device cache (stale-while-offline).
  - **Ad blocker** provider catalog expanded to modern lists: AdAway,
    StevenBlack, **OISD** (small/big), **HaGeZi** Pro + Threat-Intel,
    **1Hosts**, **AdGuard**, Peter Lowe, Disconnect, Frogeye.
  - **Debloater** now pulls the **Universal Android Debloater** community
    database (`lists.sh`) — ~4,200 package safety classifications
    (Recommended / Advanced / Expert / Unsafe) shown as badges, with offline
    cache fallback so it's never blank.
- **Debloater auto-scans** on first open and gained a **Sort: safety** mode.
- **New Creeper-style logo.**

## 🆕 What's new in 4.1.0 (bug-fix & battery/debloat overhaul)

- **Fixed the broken app list / debloater.** Modern app paths contain `==`
  (e.g. `/data/app/~~AbC==/com.foo-Xy==/base.apk`); the old parser split on the
  first `=`, producing garbled "random word" package names and a blank-looking
  Debloat screen. `list_apps.sh` now splits on the **last** `=` and validates
  package ids, so names are always correct.
- **Battery screen no longer goes blank.** A drainer with no per-app mAh value
  used to crash the whole battery view (`.toFixed` on `null`). Drain values are
  now null-safe everywhere.
- **"Which SYSTEM app is eating my battery?"** — the Drainers tab now tags each
  app **system / user**, adds **All / System / User** filter chips, and gives
  battery-hungry **system apps a one-tap reversible Freeze** button.
- **Robust battery analysis.** `battery.sh` falls back from `--charged` to the
  live buffer, and if a ROM exposes no per-app mAh block it ranks drainers by
  CPU-time instead (shown as a relative ranking). All parsing is toybox-awk safe.
- **Debloater is never blank + sortable.** New views — **Bloat lists**,
  **All system**, **All user**, **Disabled** — plus **Sort by battery / name**,
  a battery-drain badge per app, and an "All other apps" catch-all group.

---

## ✨ Features

### 🏠 Home
- **Health score** ring (0–100) with a plain-English grade.
- Live "at a glance" grid: battery temp, level, current draw/voltage, hottest
  sensor, RAM free, storage free, CPU load, dead modules, orphan data, held
  wakelocks and uptime.
- **Issues & suggestions** that deep-link straight to the fix.
- One-tap **Optimize** + quick chips (Free RAM, Trim storage, Clear caches).

### 🧹 Cleanup
- **Orphans** — data left by uninstalled apps in `/data/data`, CE, DE and
  `Android/{data,obb,media}`.
- **Junk** — temp files, caches, ANR traces, tombstones, crash/vendor logs,
  dalvik profiles, thumbnails, downloaded APKs, stale staging.
- **Modules** — enable / disable / remove modules; clean disabled,
  pending-removal & stale-update entries.
- **Big files** — largest folders & files on internal storage.
- Multi-select with a live reclaimable-size footer.

### 🔋 Battery
- **Overview** — level ring, temperature, voltage, current, source, battery
  **health %**, charge **cycles**, technology & capacity, plus a drainer
  **donut chart with app icons**.
- **Drainers** — estimated battery use (mAh) per app with icons & force-stop.
- **Wakelocks** — biggest acquirers (bar chart) and wakelocks held now.
- **Thermal** — live CPU cluster frequencies/governors and per-zone temps.

### 📱 Apps & Debloater
- **Hogs** — heaviest processes by CPU & memory with icons.
- **Manage** — searchable, filterable (User / System / All) app manager with
  per-app details and actions (cache, force-stop, freeze/enable, wipe,
  uninstall, open, app info).
- **Debloat** — Canta-style curated bloat lists (Google, Samsung/One UI,
  Xiaomi/MIUI, Meta, Microsoft, carrier, 3rd-party preloads) with multi-select:
  - **Freeze / Unfreeze** (reversible `pm disable`).
  - **🧨 Nuke (systemless)** — removes *system* apps via OverlayFS/magic-mount
    **whiteouts** so they vanish from the filesystem without ever touching
    `/system`. Fully reversible (select → **Restore**). Falls back to a
    reversible per-user uninstall where whiteouts aren't supported.
    *Whiteout technique adapted from **System App Nuker** / mountify
    (© ChiseWaguri & Contributors).*

### 🛡️ Ad & tracker blocker
Systemless **hosts**-based blocker. Pick from multiple blocklists (AdAway,
StevenBlack, Peter Lowe, Disconnect, …), one-tap update, custom **block** /
**allow** rules. The generated hosts file is **bind-mounted** over
`/system/etc/hosts` and re-applied on every boot — your system partition is
never modified.

### 📊 Process monitor & 📟 Terminal
- **Process monitor** — btop-style live CPU & memory meters and a sortable
  process list with **safe terminate / force-kill** (critical processes
  protected).
- **Terminal** — a real root shell with command history and quick-command chips.

### 🎮 Performance & FPS
Live display **refresh rate**, supported modes, **per-core CPU** freq/governor,
**GPU** freq/load, memory, scheduler load and **frame-jank** stats for the
foreground app.

### 🧰 Tools (Swiss-army toolbox)
Free RAM · Trim storage · Clear caches · System info · Network info · Disk usage
· Property search · Force Doze · Live logcat · Save log · **CPU governor** ·
**Memory tuner** · **Build.prop editor** (systemless via `resetprop`) ·
**Private DNS** · SELinux · Reboot menu. *Advanced tools can be hidden in
Settings.*

### 🎨 Theme & colors (Material You)
- **Theme mode:** System · Light · Dark · **Black (AMOLED)**.
- **Dynamic colors** — pull the palette from your wallpaper / system seed
  (Android 12+); turn off for a grid of curated palettes + custom-color picker.
- **High contrast** mode and **haptic feedback** toggles.
- Dynamic MD3 token engine with a live phone **preview**.

### ⚙️ Settings
Temperature unit, ask-before-actions, auto-refresh Home, landing tab, haptics,
high contrast, show/hide advanced tools, and **auto-clean on boot**.

---

## 🔐 Safety
- Destructive actions always ask for confirmation.
- File deletion is restricted to an **allowlist** of known-safe locations.
- **Nuke** never modifies `/system` (whiteouts in Sweeper's own overlay) and is
  reversible; uninstalling the module restores nuked apps automatically.
- Force-stop / wipe / uninstall / nuke refuse critical system components, and
  Sweeper refuses to act on itself.
- Advanced toggles are clearly marked and reversible.
- Only the ad-blocker's optional list **update** uses the network; everything
  else runs locally.

---

## 📦 Install
Flash `Sweeper-SystemCleanup-v4.1.0.zip` in your root manager
(KernelSU / APatch / Magisk), then open Sweeper from the **WebUI** button.
Most features need no reboot; **Nuke** and **auto-clean on boot** apply on the
next reboot.

---

## 🙏 Credits
- **Ömer SÜSİN** — author & design.
- **ChiseWaguri & Contributors** — System App Nuker / mountify whiteout
  technique that powers Sweeper's systemless Nuke.
- Blocklists by AdAway, StevenBlack, Peter Lowe, Disconnect.

Made with care by **Ömer SÜSİN**.
