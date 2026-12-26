# Third-party notices

ADB Local is licensed under GPL-2.0-or-later. It bundles unmodified upstream
tool archives and ships libraries under their own licenses. All bundled
binaries are downloaded by `scripts/fetch-binaries.mjs` from official release
URLs and verified by SHA-256 before use.

## Bundled binaries (fetched into `resources/bin/`)

| Tool                                  | Version | License    | Source                                                                    |
| ------------------------------------- | ------- | ---------- | ------------------------------------------------------------------------- |
| scrcpy                                | 5.2     | Apache-2.0 | https://github.com/Genymobile/scrcpy/releases/tag/v5.2                    |
| scrcpy-server                         | 5.2     | Apache-2.0 | https://github.com/Genymobile/scrcpy/releases/tag/v5.2                    |
| adb (Android SDK Platform-Tools)      | 37.0.4  | Apache-2.0 | https://dl.google.com/android/repository/platform-tools_r37.0.4-linux.zip |
| fastboot (Android SDK Platform-Tools) | 37.0.4  | Apache-2.0 | https://dl.google.com/android/repository/platform-tools_r37.0.4-linux.zip |

License texts shipped next to the binaries:

- `resources/bin/LICENSE.scrcpy` — Apache License 2.0 (scrcpy).
- `resources/bin/NOTICE.platform-tools` — Android SDK Platform-Tools notice
  (Apache License 2.0).

The scrcpy Linux tarball statically includes FFmpeg (LGPL-2.1-or-later),
SDL (zlib license) and dav1d (ISC license). Their notices are part of the
upstream scrcpy distribution.

## Android app bundled binaries

The Android app downloads these inputs with `scripts/fetch-android-binaries.mjs`
and verifies every archive by SHA-256 before extracting it. The adb binary and
its shared libraries come from Termux packages built from
[nmeum/android-tools](https://github.com/nmeum/android-tools) (AOSP
platform-tools). They are installed into `jniLibs/arm64-v8a/` and extracted
by Android into the app's native library directory.

| Package             | Version    | License                        |
| ------------------- | ---------- | ------------------------------ |
| android-tools (adb) | 37.0.1     | Apache-2.0                     |
| abseil-cpp          | 20260817.0 | Apache-2.0                     |
| brotli              | 1.2.1      | MIT                            |
| fmt                 | 12.2.1     | MIT                            |
| libc++              | 30         | Apache-2.0 WITH LLVM-exception |
| liblz4              | 1.12.0     | BSD-2-Clause                   |
| libprotobuf         | 36.2       | BSD-3-Clause                   |
| zlib                | 1.4        | Zlib                           |
| zstd                | 1.6.0      | BSD-3-Clause OR GPL-2.0        |

Sources: `https://packages.termux.dev/apt/termux-main/pool/main/` (exact URLs
and checksums are pinned in `scripts/fetch-android-binaries.mjs`).

The Android app also bundles `scrcpy-server` 5.2 from the official scrcpy
release (`android/app/src/main/assets/scrcpy-server`, Apache-2.0) with its
license text at `android/app/src/main/assets/LICENSE.scrcpy`.

## Bundled fonts

Both fonts are bundled through `@fontsource-variable/*` packages on desktop and
as TTF resources in the Android app (`res/font/`); no runtime font downloads
happen.

| Font                     | License                   | Source                                            |
| ------------------------ | ------------------------- | ------------------------------------------------- |
| Instrument Sans Variable | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Instrument+Sans |
| JetBrains Mono Variable  | SIL Open Font License 1.1 | https://www.jetbrains.com/lp/mono/                |

The Android app ships the OFL texts in `res/raw/ofl_instrument_sans.txt` and
`res/raw/ofl_jetbrains_mono.txt`.

## Application libraries

These are installed from npm and keep their own licenses in
`node_modules/<package>/LICENSE`:

- Electron (MIT)
- electron-updater (MIT)
- React and React DOM (MIT)
- Tailwind CSS (MIT)
- Zustand (MIT)
- xterm.js and @xterm/addon-fit (MIT)
- node-pty (MIT)
- zod (MIT)
- zxing-wasm (Apache-2.0; wraps the ZXing C++ port, Apache-2.0)

Android app libraries, resolved from Google Maven and Maven Central and
distributed inside the APK under Apache-2.0 unless noted:

- Kotlin standard library and kotlinx coroutines (Apache-2.0)
- Jetpack Compose UI, Material 3, runtime and foundation (Apache-2.0)
- AndroidX Activity, Lifecycle, ViewModel and Core (Apache-2.0)
- CameraX core, camera2, lifecycle and view (Apache-2.0)
- ZXing core 3.5.3 (Apache-2.0)

Development tools (Vite, electron-vite, electron-builder, TypeScript, Vitest,
Playwright, Biome, Gradle, Android Gradle Plugin) are not distributed with the
app.
