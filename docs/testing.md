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
- [ ] PC QR: `adb pair --qr` output appears for an Android 17 device and the
      phone can scan it. Mark this as unverified if no Android 17 device is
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
- [ ] List apps, displays and cameras fill the right fields.
- [ ] Saved profiles apply and delete correctly.
- [ ] Stop ends the scrcpy window and marks the session stopped.
- [ ] Closing the scrcpy window updates the session list.

## Shell

- [ ] Interactive tab accepts typing and shows output with PTY mode.
- [ ] Resizing the window resizes the terminal; `stty size` follows.
- [ ] Multiple tabs open against the same device.
- [ ] One-shot command shows exit code and output.
- [ ] Built-in snippets run; custom snippets save and delete.
- [ ] Closing a tab ends its shell process.

## Logcat

- [ ] Start streams new entries within one second.
- [ ] Level, tag and text filters narrow the view.
- [ ] Pause keeps the buffer but stops the view from moving.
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
- [ ] Download folder change persists after restart.
- [ ] ADB port change moves the private server and persists after restart.
- [ ] Restart server works and updates the status bar.
- [ ] Update check reaches GitHub, or shows the "no release" message.
- [ ] udev helper command copies to the clipboard.
- [ ] Packaged AppImage starts on Wayland and on X11.
- [ ] AppImage can read bundled tools from `resources/bin`.
- [ ] Quit stops the private adb server and all child processes.

## Android app (when implemented)

- [ ] Local mode pairs to the phone's own Wireless debugging and opens a
      shell with shell-UID access.
- [ ] Remote mode pairs with another phone and runs shell commands.
- [ ] Remote scrcpy mirroring shows video and accepts touch input.
- [ ] Native binaries load on a 16 KB page-size device.
