# ADB Local

Local-only Android device toolbench for Linux. Manage Android devices with
ADB, wireless pairing, scrcpy mirroring, a device shell, logcat and fastboot.

No accounts. No telemetry. No cloud. All data stays on your computer.

## Status

Version 0.1.0 is prepared for release. The desktop app builds a Linux x86_64
AppImage and the Android app (arm64-v8a, Android 11+) builds a minified
release APK. Automated desktop and Android checks pass on Node 24 and JDK 21.

The real-device pass in [docs/testing.md](docs/testing.md) is still the last
gate: mirroring, Local mode and 16 KB-page devices need a check on real
hardware. Project page: <https://uzairdeveloper223.github.io/adb-local/>.

## Features

- **Devices** — live device list from `adb devices -l`, device details from
  `getprop`, battery, storage and screen size, reboot menu, screenshot and
  APK install.
- **Connect** — wireless debugging pairing with a phone QR (webcam or image
  file), a six-digit pairing code, a PC QR for Android 17 (`adb pair --qr`),
  mDNS device discovery, manual `adb connect`, USB to TCP/IP and disconnect.
- **Mirror** — launches the bundled scrcpy 5.2 in its own window. Full option
  surface in groups, presets, saved profiles, live command preview, session
  manager, device pickers and shortcut sheet.
- **Shell** — tabbed `adb shell` via xterm.js and node-pty, built-in and user
  snippets, one-shot commands with output and cancellation.
- **Logcat** — live `logcat -v threadtime` stream, filter by level, tag and
  text, pause, clear, export.
- **Fastboot** — `getvar` details, slot and unlock state, reboot, set active
  slot, slot-aware flash, temporary boot, unlock, lock and wipe. Destructive
  actions need the exact device serial typed and show the file hash.
- **Settings** — light, dark and system theme, download folder, private ADB
  server port, tool versions, udev helper command, diagnostics report, manual
  update check and license notes.

## Screenshots

<img src="site/assets/screenshots/desktop-device.png" alt="ADB Local desktop app showing a Pixel 8 device overview with serial, Android version, battery, storage and quick actions." width="820">

| Connect | Mirror |
| --- | --- |
| <img src="site/assets/screenshots/desktop-connect.png" alt="Connect view with pairing tabs, mDNS services, manual connect and troubleshooting." width="400"> | <img src="site/assets/screenshots/desktop-mirror.png" alt="Mirror view with scrcpy option groups and a live command preview." width="400"> |
| **Shell** | **Logcat** |
| <img src="site/assets/screenshots/desktop-shell.png" alt="Shell view with an interactive terminal tab and one-shot command tab." width="400"> | <img src="site/assets/screenshots/desktop-logcat.png" alt="Logcat view with streamed entries and level, tag and text filters." width="400"> |
| **Fastboot** | **Dark theme** |
| <img src="site/assets/screenshots/desktop-fastboot.png" alt="Fastboot view with bootloader variables, slots and destructive actions." width="400"> | <img src="site/assets/screenshots/desktop-logcat-dark.png" alt="Logcat view in the dark Ink theme." width="400"> |

## Requirements

- Linux x86_64 desktop
- Node.js 24 or newer for development (see `.node-version`)
- pnpm 10 for development
- An Android device for real use. No device is needed for tests.

## Quick start

```bash
pnpm install
pnpm fetch:binaries   # downloads pinned scrcpy 5.2 and platform-tools 37.0.4
pnpm dev
```

`pnpm fetch:binaries` verifies SHA-256 checksums before it installs anything.
Bundled tools go to `resources/bin/`, which is not committed.

## Scripts

| Command              | Purpose                                                     |
| -------------------- | ----------------------------------------------------------- |
| `pnpm dev`           | Run the app in development mode                             |
| `pnpm build`         | Build main, preload and renderer bundles                    |
| `pnpm typecheck`     | Typecheck main/preload and renderer code                    |
| `pnpm lint`          | Run Biome checks                                            |
| `pnpm format`        | Format code with Biome                                      |
| `pnpm test`          | Run unit tests with Vitest                                  |
| `pnpm test:e2e`      | Run Playwright end-to-end tests against fake binaries       |
| `pnpm dist`          | Build the Linux x86_64 AppImage                             |
| `pnpm dist:dir`      | Build an unpacked Linux directory                           |
| `pnpm fetch:android` | Fetch pinned Android adb + scrcpy-server (needs `patchelf`) |

Run `pnpm build` before `pnpm test:e2e`.

## Android app

The Android app is a separate Gradle project in `android/`. It ships two modes:

- **Local** pairs the app with this phone's own Wireless debugging over
  loopback and gives a shell with the shell UID. It does not mirror the phone
  onto itself.
- **Remote (beta)** drives another Android phone over Wi-Fi: QR or code
  pairing, mDNS discovery, device info, shell with snippets and history,
  logcat, screenshots, APK install, reboot and embedded scrcpy mirroring with
  touch, scroll, keys and text input.

The bundled arm64 `adb` (Termux `android-tools` 37.0.1, with its shared
libraries) runs from the app's `nativeLibraryDir` and is 16 KB page aligned.
`scrcpy-server` 5.2 is bundled as an uncompressed asset. No Play Services are
used.

Requirements: JDK 21, Android SDK platform 35, build tools 35.0.0, Node.js 24
and `patchelf` (plus binutils and xz-utils). Then:

```bash
pnpm fetch:android
cd android
ANDROID_HOME="$HOME/Android/Sdk" ./gradlew :app:testDebugUnitTest :app:assembleDebug
```

The debug APK lands in `android/app/build/outputs/apk/debug/app-debug.apk`.
Release signing is enabled when `ADBLOCAL_KEYSTORE_FILE`,
`ADBLOCAL_KEYSTORE_PASSWORD`, `ADBLOCAL_KEY_ALIAS` and `ADBLOCAL_KEY_PASSWORD`
are set; the release workflow decodes an optional base64 keystore from the
matching GitHub secrets and falls back to a debug-signed APK otherwise.

## USB access on Linux

USB devices need udev rules before a normal user can talk to them. The app
ships `resources/udev/51-android.rules` and shows the install command in
Settings. Install it once, then unplug and replug the device.

## Architecture

- **Main process** (`src/main/`) owns binaries, process spawning, the private
  ADB server, mDNS parsing, file dialogs, settings and sessions.
- **Preload** (`src/preload/`) exposes a typed `window.adbLocal` bridge over
  validated IPC.
- **Renderer** (`src/renderer/`) is sandboxed React with a strict content
  security policy.
- **Shared** (`src/shared/`) holds the IPC contract, the scrcpy option model,
  parsers, QR payload parsing, shell quoting and confirmation rules. It has
  no Electron dependencies and is unit-tested.

The app runs its own ADB server on a private port, so it never stops or
conflicts with another ADB server you use. scrcpy opens its own window; the
app supervises the process and exposes every option.

The Android app lives in `android/app/src/main/java/dev/uzair/adblocal/`:

- `core/` — process runner around the bundled adb, command result and parser
  models, pairing state machine, wireless snippets, pairing QR parsing and
  persisted command history.
- `scrcpy/` — Kotlin implementation of the scrcpy 5.2 wire protocol, H.264
  `MediaCodec` decoder into a `Surface`, and control message writers.
- `remote/` — `NsdManager` mDNS discovery for pairing and connect services.
- `service/` — special-use foreground service and session bus that keep the
  wireless session alive while the app is backgrounded.
- `ui/` — Compose screens for Home, Pairing (Local and Remote), Workspace
  (Info, Shell, Logcat), QR scanner and Mirror, built from Paper-and-Ink
  primitives.

Android builds fetch their native inputs with `pnpm fetch:android`; the
script verifies SHA-256 for every Termux `.deb` and the scrcpy archive,
checks every ELF load segment for 16 KB alignment, rewrites versioned sonames
(`libz.so.1` to `libz.so`, `libzstd.so.1` to `libzstd.so`), adds
`DT_RUNPATH=$ORIGIN` with `patchelf --page-size 16384`, and installs `adb` as
`jniLibs/arm64-v8a/libadb.so` so Android extracts it next to the other
libraries. `scrcpy-server` is bundled uncompressed in `assets/`.

Read [docs/PLAN.md](docs/PLAN.md) for the product plan, [docs/BRAND.md](docs/BRAND.md)
for the Paper and Ink design system and [docs/adr/](docs/adr/) for the
architecture decisions.

## Testing

- Unit tests: `pnpm test` (Vitest, 42 tests).
- End-to-end tests: `pnpm build && pnpm test:e2e` (Playwright with Electron
  and fake `adb`, `fastboot` and `scrcpy` scripts; no device needed).
- Android unit tests: `cd android && ./gradlew :app:testDebugUnitTest`
  (parsers, pairing flow, pairing QR payloads, scrcpy protocol and controls).
- Manual device matrix: [docs/testing.md](docs/testing.md).

Unit tests and e2e tests need Node.js 24 or newer; Android builds need JDK 21.

## Out of scope

Root exploits, FRP or lock bypasses, EDL or firmware downloaders, one-click
ROM flashing, accounts, telemetry, AI features and Windows or macOS builds.

## License

ADB Local is free software under GPL-2.0-or-later. This includes the bundled
Apache-2.0 tools (scrcpy, adb, fastboot); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
