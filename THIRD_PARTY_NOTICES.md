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

## Bundled fonts

Both fonts are bundled through `@fontsource-variable/*` packages; no runtime
font downloads happen.

| Font                     | License                   | Source                                            |
| ------------------------ | ------------------------- | ------------------------------------------------- |
| Instrument Sans Variable | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Instrument+Sans |
| JetBrains Mono Variable  | SIL Open Font License 1.1 | https://www.jetbrains.com/lp/mono/                |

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

Development tools (Vite, electron-vite, electron-builder, TypeScript, Vitest,
Playwright, Biome) are not distributed with the app.
