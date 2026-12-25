# ADR 0001 — Electron for the Linux desktop app

Status: accepted (2026-12-25)

## Context

The Linux app needs a polished, dense UI, camera access for QR pairing, PTY-backed
device shell, reliable AppImage packaging, and fast iteration. Alternatives
considered: Tauri 2, Qt 6, Flutter Linux, Kotlin/Compose Desktop.

## Decision

Use Electron 45 with electron-vite, React 19, TypeScript and Tailwind CSS 4, built
with electron-builder 26 and its static AppImage runtime toolset (`1.0.3`).

## Consequences

- Good: consistent Chromium renderer across distros, first-class camera and canvas
  APIs for QR scanning (`getUserMedia` + `zxing-wasm`), `node-pty` for a real shell,
  mature AppImage pipeline without FUSE2.
- Good: Electron 38+ runs natively on Wayland under Wayland sessions.
- Cost: AppImage is roughly 110-140 MB. Accepted.
- Cost: we must harden the renderer (sandbox, CSP, validated IPC, no remote content)
  because Chromium is a large attack surface. On hosts that block unprivileged user
  namespaces the generated `AppRun` falls back to `--no-sandbox`; the hardening above
  is what makes that acceptable.
- Rejected Tauri: WebKitGTK varies by distro and its AppImage/X11 behaviour has been
  fragile; terminal integration is less mature.
- Rejected Qt/Flutter/Compose Desktop: slower UI iteration or weaker camera/terminal
  stories for the same product scope.
- Embedding the scrcpy window inside our window is rejected: scrcpy renders in its own
  SDL3 window, and reparenting is brittle on Wayland/XWayland. We supervise the process
  and expose every option instead.
