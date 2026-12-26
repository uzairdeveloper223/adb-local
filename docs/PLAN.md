# ADB Local — product and engineering plan

Status: living document. Updated 2026-12-26.

ADB Local is an open-source, local-only Android toolbench: ADB devices, wireless
pairing, scrcpy mirroring, a device shell, logcat and fastboot. It runs on Linux
desktop (AppImage) and on Android (APK). No accounts, no telemetry, no cloud.

## Locked decisions

| Decision       | Value                                                                       |
| -------------- | --------------------------------------------------------------------------- |
| App name       | ADB Local                                                                   |
| App id         | `dev.uzair.adblocal` (Linux desktop id and Android applicationId)           |
| Repository     | `github.com/uzairdeveloper223/adb-local`                                    |
| License        | GPL-2.0-or-later (see "License" below)                                      |
| Desktop stack  | Electron + electron-vite + React + TypeScript + Tailwind CSS                |
| Android stack  | Kotlin + Jetpack Compose, bundled AOSP `adb` binary                         |
| Desktop target | Linux x86_64, AppImage only                                                 |
| Android target | Android 11+ (API 30+), arm64-v8a first                                      |
| UI             | Paper and Ink, two colors, light and dark inversion                         |
| Commit style   | Local Conventional Commits, small logical commits, no push without approval |

### License

The app is GPL-2.0-or-later. "GPL 2.0" alone would mean GPL-2.0-only, which is
incompatible with the Apache-2.0 binaries we bundle (scrcpy, adb, fastboot).
The "or later" clause makes GPLv3 available and resolves that. Bundled tools are
unmodified upstream releases and are listed in `THIRD_PARTY_NOTICES.md`.

## What research established

Verified against upstream on 2026-12-25.

- **scrcpy 5.2** (released 2026-12-22) is current. It ships SDL3, hardware video
  decoding (`--hwdec`), FFmpeg 9, camera torch/zoom, virtual displays (`--new-display`,
  `-x` flex display, `--vd-name`, `--vd-desktop-mode`), recording, OTG and UHID/AOA
  input modes. The official Linux x86_64 tarball is 18 MB (45 MB extracted), is
  mostly static, and includes `scrcpy-server` and `adb` 37.0.4. The local machine
  had scrcpy 3.3.4 and adb 34.0.4, both too old to rely on.
- **Android SDK Platform-Tools 37.0.4** is current (`adb`, `fastboot`). Version 37
  ships ADB Wi-Fi 2.0 for Android 17: new built-in mDNS, automatic reconnect and
  auto-connect on trusted networks, plus terminal QR pairing via `adb pair --qr`
  (37.0.3). `adb` no longer depends on a system mDNS daemon.
- **Wireless pairing** has three flows:
  1. Phone shows a QR; PC scans it (Android 11+). Payload is
     `WIFI:T:ADB;S:<service-name>;P:<code>;;`. It has no IP or port; the host
     resolves those by matching `S` against `_adb-tls-pairing._tcp` in
     `adb mdns services`, then runs `adb pair host:port code`.
  2. Phone shows IP:port and a six-digit code; host runs `adb pair host:port code`.
  3. PC shows a terminal QR via `adb pair --qr`; the phone scans it (Android 17+).
     After pairing, the connection endpoint is advertised as `_adb-tls-connect._tcp`.
- **Electron 45** runs natively on Wayland under Wayland sessions. **electron-builder
  26.18** provides the static AppImage runtime toolset `1.0.3` (no FUSE2 dependency;
  `AppRun` adds `--no-sandbox` only when unprivileged user namespaces are blocked).
- **udev rules** for adb/fastboot come from the distro (for example Debian/Ubuntu's
  `android-sdk-platform-tools-common`). An AppImage cannot install them silently, so
  the app ships a helper that installs a rules file only on explicit consent.
- **LADB** proves an Android app can drive local ADB against the phone's own wireless
  debugging over loopback by bundling an adb binary. **Bugjaeger** proves a phone can
  act as ADB host for another phone over Wi-Fi, using pairing codes and QR codes.

## Platforms

### 1. Linux desktop (primary, AppImage)

Manages Android devices connected over USB or Wi-Fi.

Core features for 1.0:

1. **Devices** — live list from `adb devices -l`; states including unauthorized,
   offline, no permissions, recovery, sideload, bootloader; model, serial, transport,
   IP; lazy details from `getprop`; reboot menu; screenshot; APK install.
2. **Connect** — scan phone QR with camera or dropped image; pairing code; PC QR for
   Android 17 (`adb pair --qr`); mDNS-discovered device list; manual
   `adb connect ip:port`; USB to TCP/IP (`adb tcpip`); disconnect; troubleshooting
   (mDNS status, guest Wi-Fi isolation, adb server state). adb cannot unpair; the app
   explains the phone-side "Forget" step.
3. **Mirror (scrcpy 5.2)** — full typed option surface in groups (Device, Video,
   Audio, Camera, Virtual display, Control/input, Window, Recording, Advanced),
   presets, saved profiles, live command preview, session manager, shortcut sheet,
   app/display/camera/encoder pickers. Presets at launch: Mirror and control, Mirror
   only, Low bandwidth, Virtual display, Camera, OTG, Record only, Audio only.
4. **Shell** — tabbed `adb -s <serial> shell` via xterm.js + node-pty, built-in and
   user snippets, cancellable one-shot commands.
5. **Logcat** — `logcat -v threadtime`, filter by level/tag/text, pause, clear,
   export, capped buffer.
6. **Fastboot** — `getvar` info, slot, unlock state, reboot actions, set active slot,
   flash one partition from a chosen image (slot-aware), temporary boot, unlock/lock,
   wipe. Every destructive action requires typing the device serial after showing
   serial, model, slot, file name, size and locally computed SHA-256. No firmware
   downloads.
7. **Settings** — theme, download folder, adb server controls, tool versions,
   licenses, USB permissions helper, diagnostics, manual update check.

Later: package manager, file push/pull browser, device stats, forward/reverse port
manager, `adb sideload`, terminal splits, tray quick-launch, signed self-updates.

Not in scope: root exploits, FRP or lock bypasses, EDL/firmware downloaders, one-click
ROM flashing, accounts, telemetry, AI features, Windows/macOS builds.

### 2. Android app (APK)

Android 11+ (API 30+), Kotlin and Jetpack Compose, `dev.uzair.adblocal`, GPL-2.0-or-later.
Two modes, shipped in one app:

- **Local (primary)** — an on-device ADB shell for this phone, LADB-style. The app
  bundles an AOSP-built `adb` binary (arm64-v8a; Termux `android-tools` 37.0.1 from
  nmeum/android-tools) as an executable native library, starts a private adb server
  on loopback, and pairs/connects to the phone's own Wireless debugging. Gives
  shell-UID access without root for privileged commands
  (`pm uninstall --user 0`, `appops`, `settings`, `dumpsys`). Requires Android 11+
  Wireless debugging to stay enabled. Known caveats to document in-app: OEMs that
  hide or alter Wireless debugging; conflicts with Shizuku; ports rotate when
  Wireless debugging is toggled. A foreground service keeps the session alive.
- **Remote (beta)** — use this phone as an ADB host for another Android device on the
  same Wi-Fi. Pair with a code, scan the target's pairing QR (CameraX + ZXing), or
  show a QR for the target to scan. Then: device list, shell, device info, reboot
  menu, screenshot, APK install, logcat, snippets. mDNS discovery via Android
  `NsdManager` where the system allows it, manual IP:port always available.

Deferred on Android: USB OTG host transport (needs a custom USB ADB transport), fastboot
(desktop only), and anything requiring root. Builds: debug APK per CI run, signed
release APK attached to GitHub Releases. No Google Play Services dependencies
(F-Droid friendly).

**Scrcpy on Android (remote mirroring).** The Android app ships its own scrcpy client so
a phone can mirror and control _another_ Android device on the same Wi-Fi, without a
computer. Mirroring the phone you are holding onto itself is redundant, so scrcpy lives in
Remote mode. The client reuses the official `scrcpy-server` from the scrcpy v5.2 release
(Apache-2.0, same file the desktop app bundles) and speaks the scrcpy 5.2 wire protocol
in Kotlin, verified against `doc/develop.md` at tag v5.2:

- Push `scrcpy-server` to `/data/local/tmp/scrcpy-server.jar` through the bundled adb,
  open a reverse tunnel (`adb reverse localabstract:scrcpy_<scid> tcp:<port>`, forward
  fallback), then start the server with `app_process`.
- Read the codec id and 12-byte session/frame headers from the video socket, feed
  config and key frames into `MediaCodec` (H.264 first), and render into a `SurfaceView`
  embedded in the Compose UI. The server is asked for H.264 so any target with a
  hardware or software H.264 decoder plays.
- Write touch, key, scroll and text control messages to the control socket so the user
  can actually operate the mirrored device. Multi-touch maps one finger per pointer id.
- Local mode does not mirror itself; it stays the ADB shell for the phone's own
  Wireless debugging.

Delivered as A3 before the Android release polish. Audio forwarding on Android is a
follow-up (OPUS/AAC decode with `MediaCodec` + `AudioTrack`).

### 3. Dev tooling

Developer setup scripts, fixture-based integration tests and a headless CLI are
candidates; scope is open (see open questions in the README).

## Architecture — Linux desktop

- Single modular Electron app. No backend, no database.
- **Main process** owns binaries, process spawning, adb server lifecycle, mDNS
  parsing, file dialogs, settings (`userData/settings.json`, atomic writes), sessions.
- **Renderer** is sandboxed: `contextIsolation`, `sandbox`, `nodeIntegration: false`,
  strict production CSP, no remote content, navigation blocked, camera permission only
  on user gesture. Preload exposes a typed API over `ipcRenderer`.
- **Shared code** in `src/shared`: zod IPC contracts, scrcpy option model and argument
  builder, QR payload parser, adb/fastboot/mDNS parsers, pairing state machine,
  shell-quote helper, destructive-action confirmation rules. Pure and unit-tested.
- **Process runner**: `spawn(bin, args, { shell: false })`, argument arrays only,
  timeouts and cancellation for one-shot calls, line-buffered output, group kill on
  quit. Shell quoting is used only to render the copyable command preview.
- **Bundled binaries** in `resources/bin` (fetched by `scripts/fetch-binaries.mjs`,
  not committed): `scrcpy`, `scrcpy-server`, `adb`, `fastboot`, licenses. Official
  archives only, SHA-256 verified at fetch time.
- **Isolated adb server**: the app talks to its own server on a dedicated
  `ANDROID_ADB_SERVER_PORT` so it never kills or mismatches the user's adb. scrcpy
  receives `ADB`, `ANDROID_ADB_SERVER_PORT` and `SCRCPY_SERVER_PATH`.
- **Device tracking**: poll `adb devices -l` (~2 s) plus immediate refresh after
  actions; `fastboot devices -l` only when relevant; `adb mdns services` while a
  pairing view is open.
- **Mirroring**: scrcpy opens its own SDL window; the app launches, profiles and
  supervises it. Embedding the window is not attempted (unreliable on Wayland).

Repository layout:

```
src/main/       services: binaries, adb, pairing, scrcpy, fastboot, terminal, logcat, settings
src/preload/    typed window.adbLocal bridge
src/renderer/   features, components, icons, styles
src/shared/     contracts, scrcpy options, parsers, quoting
resources/      brand/, udev/, bin/ (fetched)
build/          electron-builder icons
scripts/        fetch-binaries, generate-icons
tests/          unit, e2e, fixtures
docs/           PLAN, BRAND, adr/, testing
android/        Android Gradle project
```

## Architecture — Android

- Single-module Kotlin app, Compose UI, Material3 as the accessibility base skinned
  with Paper and Ink tokens. Min SDK 30.
- **Exec layer**: AOSP `adb` binaries built for Android and shipped as
  `jniLibs/<abi>/libadb.so`, executed from `nativeLibraryDir` (no writable-dir exec).
  16 KB page-size alignment is mandatory for Android 15+ devices. `HOME` points at
  app-private storage so adb keys live under app control and can be reset.
- **Local mode**: start adb server on loopback, discover the pairing and connect ports
  (NsdManager or the user's on-screen values), run `adb pair` then `adb connect`,
  then open the terminal over the connected transport. Session state machine shared
  conceptually with desktop.
- **Remote mode**: same binaries as client; CameraX + ZXing for QR scanning (no Play
  Services); NsdManager for discovery; `adb pair` / `adb connect` for pairing and
  connection.
- **Security**: no exported components except the launcher; no cleartext network
  beyond ADB's own protocol; no analytics; release build minified and signed.
- **CI**: Gradle build + unit tests, upload debug APK artifact, release job attaches a
  signed APK when keystore secrets are configured.

## Design system — Paper and Ink

Two colors only: Ink `#111110` and Bone `#F2EFE6`. Light theme is Ink on Bone; dark
theme is the inversion. Hierarchy comes from inversion, 1px hairlines, spacing and
alpha tints of the same ink (muted text at 65% or more; 40% reserved for disabled and
decorative). No gradients, shadows, glass, or third hue.

- **Type**: Instrument Sans Variable (UI, headings, wordmark) and JetBrains Mono
  Variable (serials, commands, data, terminal). Both OFL, bundled with the app.
- **Mark**: two square brackets around a center square — a device docked locally.
- **Corners**: 0 on layout regions, 2px on controls, pills only for status labels.
- **Status**: shape and label, never color alone. Destructive actions use inversion
  and typed confirmation, not red.
- **Motion**: 120-180 ms ease-out fades and shifts of at most 4 px; respects
  `prefers-reduced-motion`.
- **Voice**: terse, factual, no emojis, no exclamation marks. Errors say what failed
  and what to do next.

Details and tokens live in [BRAND.md](BRAND.md).

## Testing and delivery

- Unit tests (Vitest) for parsers, QR payloads, scrcpy argument builder, pairing state
  machine, quoting and confirmation rules; fixture files from real command output.
- Playwright Electron e2e against fake binary scripts injected through
  `ADB_LOCAL_BIN_DIR`; no real device needed in CI.
- CI: typecheck, lint (Biome), tests, AppImage build, Xvfb smoke launch, artifact
  upload; Android job builds the debug APK.
- Release: on `v*` tags, attach `ADB-Local-<version>-x86_64.AppImage`,
  `SHA256SUMS`, update metadata and APKs to a GitHub Release with build provenance.
- Manual real-device matrix in `docs/testing.md`: USB, camera QR, pairing code,
  Android 17 PC QR, scrcpy presets, fastboot on an unlocked Pixel-class device,
  Android local and remote modes.

## Known risks

- scrcpy mirroring is a separate native window; this is a launcher and control
  center, not an embedded mirror.
- AppImage size around 110-140 MB with Electron plus bundled tools.
- Camera, mDNS and Wi-Fi client isolation are environment-dependent; QR image upload
  and manual IP:port are required fallbacks.
- The Android 17 PC-QR flow depends on `adb pair --qr` terminal output; verify on a
  real Android 17 device before claiming reliability.
- Fastboot operations are destructive; confirmations and hashes reduce mistakes but
  cannot prevent bad images or user error.
- `node-pty` must match Electron 45's ABI; fallback is a non-interactive runner until
  resolved.
- Android local mode depends on OEM Wireless debugging behaviour and conflicts with
  Shizuku; native binary page alignment must be verified on 16 KB devices.
- Initially x86_64 desktop and arm64 Android only.

## Architecture — Android app

- Single-activity Kotlin app, `minSdk 30`, `targetSdk 35`, arm64-v8a, Jetpack Compose
  Material 3 skinned with Paper and Ink tokens.
- `core/` holds the process runner around the bundled adb, command result/parsers,
  pairing state machine, snippets, pairing QR parsing and command history. A private
  adb server runs on a fixed app port with `HOME` and `TMPDIR` in app-private storage.
- `scrcpy/` implements the pinned scrcpy 5.2 protocol in Kotlin: server push, reverse
  tunnel with forward fallback, H.264 decode via `MediaCodec` into a `SurfaceView`,
  big-endian touch/key/scroll/text controls.
- `remote/` discovers `_adb-tls-pairing._tcp` and `_adb-tls-connect._tcp` via
  `NsdManager`; manual IP:port and the local loopback fallback cover blocked mDNS.
- `service/` hosts a `specialUse` foreground service and session bus so a wireless
  session survives backgrounding.
- `ui/` contains Home, Pairing (shared Local/Remote), Workspace (Info, Shell, Logcat),
  QrScanner (CameraX + ZXing core, no Play Services) and Mirror screens.
- Native binaries: `scripts/fetch-android-binaries.mjs` verifies SHA-256-pinned Termux
  `.deb` packages, extracts the arm64 ELF closure of adb, checks every LOAD segment is
  16 KB aligned, rewrites versioned sonames and `DT_NEEDED`, sets `DT_RUNPATH=$ORIGIN`
  with `patchelf --page-size 16384`, and packages adb as `jniLibs/.../libadb.so` with
  `useLegacyPackaging = true` so it extracts next to its libraries and stays executable.
  `scrcpy-server` is stored uncompressed in assets.

## Delivery status

Updated 2026-12-26.

| Area                     | Status                                                                          |
| ------------------------ | ------------------------------------------------------------------------------- |
| Desktop code (M0–M5)     | Done: brand, shell, devices, pairing, mirror, shell, logcat, fastboot, settings |
| Desktop tests            | 42 unit tests and 9 Playwright e2e tests pass on Node 24                        |
| Desktop packaging        | AppImage 0.1.0 builds; CI smoke-launches it; release workflow publishes assets  |
| Desktop repo docs        | README, third-party notices and manual test matrix added                        |
| Project site             | GitHub Pages landing page in `site/` with the Pages workflow                    |
| Real-device verification | Pending the manual matrix in docs/testing.md                                    |
| Android code (A0–A4)     | Implemented: Local and Remote modes, workspace, logcat, embedded scrcpy client  |
| Android build            | 21 unit tests pass; debug and minified release APK build with 16 KB alignment   |
| Android hardening        | Release signing config, CI/release APK workflows and notices added              |
| Android device checks    | Pending the Android section of docs/testing.md; release signing secrets needed  |

## Milestones

Desktop: M0 foundation and brand -> M1 device core and bundled binaries -> M2 wireless
pairing -> M3 scrcpy launcher -> M4 shell and logcat -> M5 fastboot -> M6 quick
actions, polish, release. Preview tag after M3, 1.0 after M6.

Android: A0 Compose scaffold and theme -> A1 exec layer and Local mode pairing ->
A2 terminal, snippets, foreground service -> A3 Remote mode (pair, devices, shell,
quick actions, logcat) -> A4 polish and signed release.
