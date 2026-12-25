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

The user requires scrcpy on Android too. Genymobile ships no Android client, and the
existing community clients are separate apps we do not control. An ADB shell alone does
not replace mirroring, so the Android app includes a scrcpy client for Remote mode. The
protocol is documented by upstream (`doc/develop.md`, tag v5.2) and the server is a
standalone jar that any matching client may drive.

## Decision

Ship a Kotlin + Jetpack Compose app (Android 11+, `dev.uzair.adblocal`) with two modes:

1. **Local** — bundled AOSP-built `adb` binary, executed from `nativeLibraryDir`,
   private adb server on loopback, paired and connected to this device's own Wireless
   debugging.
2. **Remote (beta)** — the same bundled binary as a client to pair with and control
   another Android device on the same Wi-Fi. QR scanning uses CameraX + ZXing core (no
   Play Services). Discovery uses `NsdManager` with manual IP:port fallback.

Remote mode also includes **scrcpy**:

- Bundle the official `scrcpy-server` file (Apache-2.0) from the scrcpy v5.2 release.
- A Kotlin client in the app pushes and starts the server over the existing adb
  connection, opens the video and control sockets, decodes H.264 with `MediaCodec` into
  an embedded `SurfaceView`, and sends touch/key/scroll control messages back.
- Local mode deliberately does not mirror the phone onto itself.
- Audio forwarding on Android and non-H.264 codecs are follow-ups.

## Consequences

- The APK grows by the size of the adb binary per ABI (arm64-v8a first) plus the
  scrcpy server (about 0.7 MB).
- Native binaries must be 16 KB page-size aligned for Android 15+ devices.
- Local mode depends on OEM Wireless debugging behaviour and does not coexist cleanly
  with Shizuku; both must be explained in-app.
- GPL-2.0-or-later with an arm64 artifact and no Play Services keeps F-Droid
  distribution possible later.
- adb binaries are built from AOSP source in CI (or fetched from a pinned build) rather
  than copied from another app; source and license notices are recorded like on desktop.
- The scrcpy client protocol is internal to scrcpy and has no cross-version
  compatibility: the bundled server and the Kotlin client must always ship together at
  the same pinned version (v5.2). Decoding and input injection need a real device test
  matrix; a protocol mistake shows up as a black screen or ignored touches.
