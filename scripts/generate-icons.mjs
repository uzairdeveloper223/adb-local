#!/usr/bin/env node
// Renders the app icon SVG into the PNG sizes electron-builder expects.
// Requires Inkscape (`inkscape`) on PATH. Icons are committed to build/icons.

import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'resources/brand/app-icon.svg')
const outDir = join(root, 'build/icons')
const sizes = [16, 32, 48, 64, 128, 256, 512, 1024]

mkdirSync(outDir, { recursive: true })

function render(size, target) {
  execFileSync(
    'inkscape',
    [
      source,
      '--export-type=png',
      `--export-filename=${target}`,
      '-w',
      String(size),
      '-h',
      String(size),
    ],
    { stdio: 'ignore' },
  )
}

for (const size of sizes) {
  const target = size === 512 ? join(root, 'build/icon.png') : join(outDir, `${size}x${size}.png`)
  render(size, target)
  console.log(`rendered ${target}`)
}
// electron-builder wants icon.png at 512 and icons/512x512.png
render(512, join(outDir, '512x512.png'))
