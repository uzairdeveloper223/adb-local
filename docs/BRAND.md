# ADB Local — brand and design system

Status: adopted 2026-12-25. Palette chosen: Paper and Ink.

## Identity

ADB Local is a bench instrument, not a dashboard. It is calm, dense and precise,
with the restraint of printed technical documentation. It is for developers who
plug in a phone many times a day and want the tool to get out of the way.

Personality: exact, quiet, mechanical, dependable. Never playful, never chatty.

## Logo

The mark is two square brackets facing each other with a small square between them:
a device docked locally.

- Drawn on a 64 x 64 grid with 6-unit strokes and butt caps.
- Left bracket: `M25 12 H10 V52 H25`. Right bracket mirrors it. Center square 8 x 8 at
  (28, 28).
- Works in a single color. Never add gradients, shadows, outlines or a second stroke
  weight.
- App icon: 1024 x 1024 Ink field with the Bone mark inset to roughly 56 percent.
- Do not use an Android robot, cable or plug clip-art, lightning bolt, terminal prompt
  or rounded mascot.

Files: `resources/brand/mark.svg`, `resources/brand/lockup.svg`,
`resources/brand/app-icon.svg`. Generated PNGs live in `build/icons/` and
`build/icon.png`.

## Color

Two colors only.

| Token | Hex       | Role                                       |
| ----- | --------- | ------------------------------------------ |
| Ink   | `#111110` | Text and inverted surfaces in light theme  |
| Bone  | `#F2EFE6` | Surface in light theme, text in dark theme |

- Light theme: Bone background, Ink foreground.
- Dark theme: Ink background, Bone foreground. Pure inversion; no separate palette.
- Muted text: current foreground at 65% or more, never lower for readable copy.
- Hairlines: current foreground at 16% (strong hairlines 28%).
- 40% alpha is reserved for disabled controls and decorative rules.
- Selected state is an inverted block (Ink fill, Bone text in light theme).
- Destructive actions are not red. They use inversion, an explicit label and a typed
  confirmation.
- Status is encoded with shape and text: solid inverted pill for ready/connected,
  outline pill for in-between states, dashed outline for unavailable. Color is never
  the only signal.

Never introduce a third hue, gradients, glows, glass blur, drop shadows or colored
status dots.

## Typography

| Role                             | Family                          | Notes                                                              |
| -------------------------------- | ------------------------------- | ------------------------------------------------------------------ |
| UI, headings, wordmark           | Instrument Sans (variable, OFL) | SemiBold for wordmark and headings, tracking -0.02em               |
| Data, commands, terminal, labels | JetBrains Mono (variable, OFL)  | Serials, IPs, file paths, command previews, uppercase micro labels |

Both fonts are bundled through `@fontsource-variable/*`; no runtime font downloads.

Scale:

| Token   | Size / line-height                  | Use                          |
| ------- | ----------------------------------- | ---------------------------- |
| display | 28 / 34                             | Page titles                  |
| title   | 18 / 24                             | Section titles, device name  |
| body    | 13 / 20                             | Default UI copy              |
| small   | 12 / 16                             | Secondary copy               |
| label   | 11 / 16, uppercase, 0.06em tracking | Mono field labels and status |

## Shape and spacing

- Grid: 8 px. Component padding steps: 8, 12, 16, 24, 32.
- Corner radius: 0 on layout regions and panels, 2 px on inputs and buttons, full pill
  only on status labels.
- Borders: 1 px hairlines. No cards floating on shadows; regions are divided by rules.
- Control heights: 32 px default, 28 px in dense toolbars, 36 px for primary actions.

## Iconography

Custom inline SVG set on a 24 x 24 grid, 1.5 px strokes, butt/square joins that echo
the bracket mark. No emoji anywhere in the product, repository or release notes.

## Motion

Functional only: 120-180 ms ease-out fades and shifts of at most 4 px. No bounce,
parallax or looping decoration. All motion respects `prefers-reduced-motion`.

## Voice

Short, factual, imperative. Say what failed and what to do next.

- Good: "Device unauthorized. Accept the USB debugging prompt on the phone, then refresh."
- Bad: "Oops! Something went wrong."
- No exclamation marks, no emojis, no anthropomorphizing.

## Layout

- Window: native frame, default 1240 x 800, minimum 980 x 640.
- Left rail 248 px: wordmark and version, Connect action, grouped device list,
  secondary destinations (Fastboot, Settings), theme toggle.
- Main area: page header with context, content regions separated by hairlines.
- Bottom status bar: adb server state, tool versions, last command result.
- Empty states carry instructions, not illustrations.

## Accessibility

- Focus is always visible: 2 px inverted outline with 2 px offset.
- Full keyboard operation, logical focus order, Esc closes dialogs, focus is trapped
  in modals and restored on close.
- AA contrast minimum. Ink on Bone is about 17:1.
- Status changes and command results are announced through live regions.
- Reduced motion preference is honored.

## Touchpoints

- App UI and tray/window icon.
- GitHub README header and screenshots (real UI, fixture data only).
- Release pages: plain text notes, checksums, no banner art.
- Android app: Compose theme fed from the same Ink, Bone, type roles and shape rules.

## Assets checklist

- [x] `resources/brand/mark.svg`
- [x] `resources/brand/lockup.svg`
- [x] `resources/brand/app-icon.svg`
- [x] `build/icons/*.png`, `build/icon.png`
- [ ] README screenshots (after M3)
- [ ] Android adaptive icon foreground/background (A0)
