# ADB Local

Local-only Android device toolbench for Linux. Manage Android devices with
ADB, wireless pairing, scrcpy mirroring, a device shell, logcat and fastboot.

No accounts. No telemetry. No cloud. All data stays on your computer.

## Status

Desktop (Linux x86_64 AppImage) is in development, version 0.1.0.
The Android app described in [docs/PLAN.md](docs/PLAN.md) is not started yet.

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
  snippets, one-shot commands with output.
- **Logcat** — live `logcat -v threadtime` stream, filter by level, tag and
  text, pause, clear, export.
- **Fastboot** — `getvar` details, slot and unlock state, reboot, set active
  slot, slot-aware flash, temporary boot, unlock, lock and wipe. Destructive
  actions need the exact device serial typed and show the file hash.
- **Settings** — light, dark and system theme, download folder, private ADB
  server port, tool versions, udev helper command, manual update check and
  license notes.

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

| Command          | Purpose                                               |
| ---------------- | ----------------------------------------------------- |
| `pnpm dev`       | Run the app in development mode                       |
| `pnpm build`     | Build main, preload and renderer bundles              |
| `pnpm typecheck` | Typecheck main/preload and renderer code              |
| `pnpm lint`      | Run Biome checks                                      |
| `pnpm format`    | Format code with Biome                                |
| `pnpm test`      | Run unit tests with Vitest                            |
| `pnpm test:e2e`  | Run Playwright end-to-end tests against fake binaries |
| `pnpm dist`      | Build the Linux x86_64 AppImage                       |
| `pnpm dist:dir`  | Build an unpacked Linux directory                     |

Run `pnpm build` before `pnpm test:e2e`.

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

Read [docs/PLAN.md](docs/PLAN.md) for the product plan, [docs/BRAND.md](docs/BRAND.md)
for the Paper and Ink design system and [docs/adr/](docs/adr/) for the
architecture decisions.

## Testing

- Unit tests: `pnpm test` (Vitest, 31 tests).
- End-to-end tests: `pnpm build && pnpm test:e2e` (Playwright with Electron
  and fake `adb`, `fastboot` and `scrcpy` scripts; no device needed).
- Manual device matrix: [docs/testing.md](docs/testing.md).

Unit tests and e2e tests need Node.js 24 or newer.

## Out of scope

Root exploits, FRP or lock bypasses, EDL or firmware downloaders, one-click
ROM flashing, accounts, telemetry, AI features and Windows or macOS builds.

## License

ADB Local is free software under GPL-2.0-or-later. This includes the bundled
Apache-2.0 tools (scrcpy, adb, fastboot); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
