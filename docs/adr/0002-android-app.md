# ADR 0002 — Android app as local shell and Wi-Fi ADB host

Status: accepted (2026-12-25)

## Context

ADB Local should also exist on Android. Two proven capabilities exist in the wild:

- An Android app can drive ADB against the phone's own Wireless debugging over
  loopback, giving shell-UID commands without root (LADB).
- An Android app can act as an ADB host for another Android device over Wi-Fi, using
  pairing codes or QR codes (Bugjaeger).

Building an ADB protocol stack from scratch in Kotlin is not justified for the first
release. USB OTG host transport and fastboot from a phone are unreliable across
hardware and out of scope.

## Decision

Ship a Kotlin + Jetpack Compose app (Android 11+, `dev.uzair.adblocal`) with two modes:

1. **Local** — bundled AOSP-built `adb` binary, executed from `nativeLibraryDir`,
   private adb server on loopback, paired and connected to this device's own Wireless
   debugging.
2. **Remote (beta)** — the same bundled binary as a client to pair with and control
   another Android device on the same Wi-Fi. QR scanning uses CameraX + ZXing core (no
   Play Services). Discovery uses `NsdManager` with manual IP:port fallback.

Deferred: scrcpy mirroring, USB OTG transport, fastboot.

## Consequences

- The APK grows by the size of the adb binary per ABI (arm64-v8a first).
- Native binaries must be 16 KB page-size aligned for Android 15+ devices.
- Local mode depends on OEM Wireless debugging behaviour and does not coexist cleanly
  with Shizuku; both must be explained in-app.
- GPL-2.0-or-later with an arm64 artifact and no Play Services keeps F-Droid
  distribution possible later.
- adb binaries are built from AOSP source in CI (or fetched from a pinned build) rather
  than copied from another app; source and license notices are recorded like on desktop.
