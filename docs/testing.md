# Manual device test matrix

Automated tests use fake `adb`, `fastboot` and `scrcpy` scripts, so they do
not prove real device behaviour. Run this checklist on real hardware before
a release.

Record the date, device model, Android version, distribution, desktop
session (Wayland or X11) and bundled tool versions for each run.

## Setup

- [ ] `pnpm install && pnpm fetch:binaries` completes with matching checksums.
- [ ] `pnpm dev` opens the window; the status bar shows adb, fastboot and
      scrcpy versions and the private adb server on the configured port.
- [ ] Settings shows all four tools as ready.
- [ ] Your own adb server is not disturbed: the app uses port 5038 by default.

## Device list and overview

- [ ] USB device with debugging authorised appears as ready within 2 seconds.
- [ ] Unauthorised device shows the "unauthorized" state and the overview
      tells the user to accept the prompt on the phone.
- [ ] Offline, recovery, sideload and bootloader states show the right label.
- [ ] Model, Android version, SDK, ABI, SoC, battery, storage and resolution
      match `adb shell` output.
- [ ] Reboot menu: system, bootloader and recovery each restart the device
      into the right mode.
- [ ] Screenshot saves a valid PNG to the download folder.
- [ ] Install APK succeeds for a debug APK and reports errors for a bad file.

## Wireless pairing

- [ ] Phone QR: scan the pairing QR from a phone screen with the camera.
- [ ] Phone QR fallback: upload a screenshot with "Decode image".
- [ ] Pairing code: enter IP, port and six-digit code from the phone.
- [ ] PC QR: `adb pair --qr` output renders as white-on-black QR blocks (no
      literal escape codes) and the phone can scan the whole code for an
      Android 17 device. Mark this as unverified if no Android 17 device is
      available.
- [ ] mDNS list shows pairing and connect services while Wireless debugging
      is open.
- [ ] Manual `adb connect ip:port` connects after pairing.
- [ ] USB to TCP/IP switches a USB device to wireless mode.
- [ ] Disconnect all removes wireless devices.
- [ ] Guest Wi-Fi or client isolation explains the mDNS fallback path.
- [ ] Phone-side "Forget" step is needed to unpair; the app explains this.

## Mirror (scrcpy 5.2)

- [ ] "Mirror and control" opens a scrcpy window and input works.
- [ ] "Mirror only" opens with control disabled.
- [ ] "Low bandwidth" uses 1024 px, 2 Mbps and 30 fps.
- [ ] "Virtual display" creates a new display on the device.
- [ ] "Camera" mirrors the back camera on Android 12+.
- [ ] "OTG" works over USB only.
- [ ] "Record only" saves `recording.mp4` in the download folder.
- [ ] "Audio only" plays phone audio on the computer.
- [ ] List apps, displays, cameras, camera sizes and encoders fill the right fields.
- [ ] Saved profiles apply and delete correctly.
- [ ] Stop ends the scrcpy window and marks the session stopped.
- [ ] Closing the scrcpy window updates the session list.

## Shell

- [ ] Interactive tab accepts typing and shows output with PTY mode.
- [ ] Resizing the window resizes the terminal; `stty size` follows.
- [ ] Multiple tabs open against the same device.
- [ ] One-shot command shows exit code and output; Cancel stops a running command.
- [ ] Built-in snippets run; custom snippets save and delete.
- [ ] Closing a tab ends its shell process.

## Logcat

- [ ] Start streams new entries within one second.
- [ ] Level, tag and text filters narrow the view.
- [ ] Pause keeps the buffer but stops the view from moving.
- [ ] Auto-scroll follows new entries while enabled.
- [ ] Clear empties the buffer.
- [ ] Export writes a text file to the download folder.
- [ ] The buffer stays capped at 5000 entries.

## Fastboot

- [ ] Device in bootloader mode appears in the Fastboot rail section.
- [ ] `getvar all` fills product, slot and unlock state.
- [ ] Reboot to system and bootloader work.
- [ ] Set active slot switches slots on an A/B device.
- [ ] Flash boot image with typed serial succeeds; wrong serial is refused.
- [ ] Changing the image file after selection is rejected by the hash check.
- [ ] Temporary boot sends the image.
- [ ] Unlock and lock show the typed confirmation and send the request.
- [ ] Wipe data requires typed confirmation.
- [ ] No firmware is downloaded by the app.

## Settings and AppImage

- [ ] Light, dark and system themes switch and follow the desktop.
- [ ] Download folder change persists after restart; an unwritable path is refused.
- [ ] Diagnostics reports tools, ADB server, mDNS, udev and the download folder, and copies as text.
- [ ] ADB port change moves the private server and persists after restart.
- [ ] Restart server works and updates the status bar.
- [ ] Update check reaches GitHub, or shows the "no release" message.
- [ ] udev helper command copies to the clipboard.
- [ ] Packaged AppImage starts on Wayland and on X11.
- [ ] AppImage can read bundled tools from `resources/bin`.
- [ ] Quit stops the private adb server and all child processes.

## Android app

Record the phone model, Android version, ABI and whether the device uses
16 KB memory pages. Test Local and Remote on separate runs if needed.

### Build and launch

- [ ] `pnpm fetch:android` verifies the pinned Termux `.deb` archives and the
      scrcpy tarball, prints "all native libraries are 16 KB aligned", and
      writes `jniLibs/arm64-v8a/libadb.so` plus `assets/scrcpy-server`.
- [ ] `cd android && ./gradlew :app:testDebugUnitTest :app:assembleDebug`
      passes unit tests and produces `app-debug.apk`.
- [ ] The debug APK installs on an arm64 phone running Android 11 or newer.
- [ ] Home shows the bundled adb status as ready with version and private
      server port.
- [ ] On Android 13+ the notification permission prompt appears when a
      session starts and the foreground notification stays visible while
      backgrounded.

### Local mode

- [ ] Home explains Local mode and does not offer mirroring for this phone.
- [ ] "Open developer options" reaches the system developer settings screen.
- [ ] With Wireless debugging enabled, the pairing dialog code plus the
      pairing port from that dialog pairs over `127.0.0.1` and connects to
      the loopback connect service.
- [ ] mDNS has no usable loopback service; manual `port` or `IP:port` entry
      works for connecting after pairing.
- [ ] The workspace Info tab shows model, Android version, ABI, SoC, display,
      battery and storage matching `adb shell` output.
- [ ] Shell runs with the shell UID: `id` reports `uid=2000(shell)`.
- [ ] A privileged shell-UID command such as `pm list packages -3` or
      `dumpsys battery` succeeds.
- [ ] Turning Wireless debugging off or rotating the connect port produces a
      clear device-state message rather than a crash.
- [ ] Leaving the session stops the private adb server and removes the
      notification.
- [ ] The caveats about OEM Wireless debugging and Shizuku conflicts are
      visible in the app copy.

### Remote mode — pairing and devices

- [ ] Pairing QR scan asks for camera permission, decodes the other phone's
      QR code, fills the address and code, and starts pairing.
- [ ] Manual entry of pairing `IP:port` and six-digit code pairs.
- [ ] Tampered or unrelated QR codes show an explanatory error and can be
      retried.
- [ ] mDNS lists pairing and connect services while the other phone has
      Wireless debugging open; "Use" fills the form or connect field.
- [ ] Manual connect with bare `IP:port` works when mDNS is blocked by guest
      Wi-Fi or client isolation.
- [ ] The device list updates within a few seconds after pairing, and
      "Open" enters the workspace.
- [ ] A `pair`-only state (paired but not connected) explains that the
      connect port changes when Wireless debugging restarts.

### Remote mode — workspace

- [ ] Info facts load and "Refresh facts" updates them.
- [ ] Screenshot saves a valid PNG to `Pictures/ADB Local/` and shows a
      preview; dismissing the preview frees it.
- [ ] Install APK picks a file via the system document picker and installs a
      debug APK; a bad file reports the adb error.
- [ ] Reboot asks for the exact device serial; a wrong serial is refused and
      the correct serial reboots the device.
- [ ] Shell transcript scrolls with output, selection copies text, Stop ends
      a long-running command and Clear empties the transcript.
- [ ] Built-in snippets run, custom snippets save and remove, and recent
      commands persist across an app restart.
- [ ] Logcat streams, level and text filters narrow the view, auto-scroll
      follows while streaming, Stop halts the stream and the buffer stays
      capped at 1500 entries.
- [ ] Leaving the workspace disconnects the session and stops streaming.

### Remote mode — mirroring

- [ ] "Mirror" opens the mirror screen, pushes `scrcpy-server`, starts the
      server, and shows the first frame without a black screen.
- [ ] Video keeps the device aspect ratio and follows rotation.
- [ ] Tap, drag and two-finger touch reach the device at the right
      coordinates.
- [ ] Scroll mode maps vertical drags to scrolling in the expected
      direction; note the verified sign here.
- [ ] Back, Home, Recents, Power, volume and Rotate buttons act on the
      device.
- [ ] Notification panel and text entry reach the device; Enter sends.
- [ ] Failure paths (device asleep, reverse tunnel blocked) show a message and
      Retry or Back to device works.
- [ ] Stopping mirroring or leaving the screen kills `app_process`, removes
      the reverse/forward tunnel and frees the decoder.

### Platform checks

- [ ] On a 16 KB page-size device or emulator the bundled adb and its shared
      libraries load from `nativeLibraryDir` without a linker error.
- [ ] A 4 KB page-size arm64 device also runs adb correctly.
- [ ] No Google Play Services dependency is required on either device.
