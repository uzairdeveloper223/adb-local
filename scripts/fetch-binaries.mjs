#!/usr/bin/env node

// Downloads the unmodified upstream tools ADB Local bundles, verifies them
// against pinned checksums and installs the files into resources/bin.
//
// Usage: node scripts/fetch-binaries.mjs [--force]
//
// Pinned releases (Linux x86_64):
//   scrcpy 5.2          https://github.com/Genymobile/scrcpy/releases/tag/v5.2
//   platform-tools 37.0.4  https://dl.google.com/android/repository/repository2-3.xml
//
// Requires `tar` and `unzip` on PATH. The output directory is gitignored.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'resources/bin')
const force = process.argv.includes('--force')

export const SOURCES = [
  {
    name: 'scrcpy',
    release: 'v5.2',
    version: '5.2',
    url: 'https://github.com/Genymobile/scrcpy/releases/download/v5.2/scrcpy-linux-x86_64-v5.2.tar.gz',
    sha256: 'b5a13b73dd82d39dd2816b68e28c2f1ef8944d116b29b21b7f0ffd4cda174a9d',
    archive: 'scrcpy-linux-x86_64-v5.2.tar.gz',
    kind: 'tar.gz',
    install: (extractDir) => {
      const dir = join(extractDir, 'scrcpy-linux-x86_64-v5.2')
      return [
        { from: join(dir, 'scrcpy'), to: 'scrcpy', mode: 0o755 },
        { from: join(dir, 'scrcpy-server'), to: 'scrcpy-server', mode: 0o644 },
        { from: join(dir, 'LICENSE'), to: 'LICENSE.scrcpy', mode: 0o644 },
      ]
    },
  },
  {
    name: 'platform-tools',
    release: '37.0.4',
    version: '37.0.4',
    url: 'https://dl.google.com/android/repository/platform-tools_r37.0.4-linux.zip',
    sha256: 'dc3b78d8707b2163a510bc6a4715315e7735df71282d5112544fceeb96ad9ec8',
    archive: 'platform-tools_r37.0.4-linux.zip',
    kind: 'zip',
    install: (extractDir) => {
      const dir = join(extractDir, 'platform-tools')
      return [
        { from: join(dir, 'adb'), to: 'adb', mode: 0o755 },
        { from: join(dir, 'fastboot'), to: 'fastboot', mode: 0o755 },
        { from: join(dir, 'NOTICE.txt'), to: 'NOTICE.platform-tools', mode: 0o644 },
      ]
    },
  },
]

function log(message) {
  process.stdout.write(`${message}\n`)
}

async function sha256File(path) {
  const hash = createHash('sha256')
  hash.update(readFileSync(path))
  return hash.digest('hex')
}

async function download(url, target) {
  log(`fetch ${url}`)
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (${response.status} ${response.statusText}): ${url}`)
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target))
}

function extract(archivePath, kind, targetDir) {
  if (kind === 'tar.gz') {
    execFileSync('tar', ['-xzf', archivePath, '-C', targetDir], { stdio: 'inherit' })
  } else if (kind === 'zip') {
    execFileSync('unzip', ['-q', '-o', archivePath, '-d', targetDir], { stdio: 'inherit' })
  } else {
    throw new Error(`Unknown archive kind: ${kind}`)
  }
}

async function installSource(source, workDir) {
  const archivePath = join(workDir, source.archive)
  const extractDir = join(workDir, `${source.name}-extract`)
  mkdirSync(extractDir, { recursive: true })
  await download(source.url, archivePath)
  const actual = await sha256File(archivePath)
  if (actual !== source.sha256) {
    throw new Error(
      `Checksum mismatch for ${source.name} ${source.version}.\n  expected ${source.sha256}\n  actual   ${actual}\nRefusing to install.`,
    )
  }
  log(`verify ${source.name} ${source.version} sha256 ${actual}`)
  extract(archivePath, source.kind, extractDir)
  for (const file of source.install(extractDir)) {
    if (!existsSync(file.from)) {
      throw new Error(`Archive ${source.archive} did not contain ${file.from}`)
    }
    const target = join(outDir, file.to)
    copyFileSync(file.from, target)
    chmodSync(target, file.mode)
    log(`install ${file.to} (${statSync(target).size} bytes)`)
  }
}

function alreadyInstalled() {
  const needed = [
    'scrcpy',
    'scrcpy-server',
    'adb',
    'fastboot',
    'LICENSE.scrcpy',
    'NOTICE.platform-tools',
  ]
  return needed.every((file) => existsSync(join(outDir, file)))
}

async function main() {
  if (!force && alreadyInstalled()) {
    log(`resources/bin is already populated (${outDir}). Use --force to re-download.`)
    return
  }
  mkdirSync(outDir, { recursive: true })
  const workDir = mkdtempSync(join(tmpdir(), 'adb-local-fetch-'))
  try {
    for (const source of SOURCES) {
      await installSource(source, workDir)
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
  log(`done. Bundled tools are in ${outDir}`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exit(1)
  })
}
