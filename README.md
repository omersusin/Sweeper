# Sweeper — Android app 🧹

This branch (`app`) turns the **Sweeper** root module into a **standalone Android
app**. It is *not* a Magisk/KernelSU module — it's a real APK you install like any
other app. (`main` / `mosule` still hold the original module.)

## How it works

The app is a thin native shell around the module's polished WebUI:

- **WebView** loads the exact same Material You interface (`app/src/main/assets/webroot/`).
- A **JavaScript bridge** named `ksu` reimplements the KernelSU `ksu.exec()` contract,
  so the unchanged UI keeps calling `ksu.exec(cmd, opts, cb)`.
- Root commands run through **[libsu](https://github.com/topjohnwu/libsu)** (topjohnwu),
  the same library Magisk uses — no module runtime required.
- On launch the bundled backend scripts (`app/src/main/assets/scripts/`) are deployed
  as root to `/data/adb/sweeper/scripts/`, exactly where the UI expects them.
- `ksu://icon/<pkg>` image requests are resolved to real app icons via `PackageManager`.

Every feature of the module works unchanged: live **battery/CPU drainer ranking**
(find the system app heating your device, freeze/nuke in one tap), community
**debloat** database, **ad/tracker blocker**, process monitor, root terminal,
build.prop editor, app manager and the toolbox.

## Requirements

- A **rooted** device (KernelSU / KernelSU Next / SukiSU / APatch / Magisk).
- Grant root to **Sweeper** on first launch.

## Build

Pushing to the `app` branch triggers `.github/workflows/build.yml`, which builds and
signs the APK and attaches it to a Release + run artifacts. No annotation processors
(Hilt/KSP) are used, so the build is simple and stable.

To build locally:

```bash
gradle assembleDebug      # → app/build/outputs/apk/debug/app-debug.apk
```

## Stack

Kotlin · AppCompat · WebView · androidx.webkit · libsu 6.0.0 ·
AGP 8.5.2 · Gradle 8.9 · Kotlin 1.9.24 · minSdk 26 / targetSdk 34.

Author: **Ömer SÜSİN**.
