#!/usr/bin/env node

// Populates the Android app's bundled native tools:
//   android/app/src/main/jniLibs/arm64-v8a/libadb.so  (plus its shared libraries)
//   android/app/src/main/assets/scrcpy-server          (scrcpy 5.2, Apache-2.0)
//
// The adb binary and libraries come from pinned Termux packages. Every
// downloaded archive is verified by SHA-256 before anything is installed.
// Termux builds android-tools 37.0.1 from nmeum/android-tools (AOSP
// platform-tools) for Android arm64 with 16 KB ELF segment alignment, which
// Android 15+ 16 KB page-size devices require.
//
// Usage: node scripts/fetch-android-binaries.mjs [--force]
//
// Requires `ar`, `tar`, `xz`, `readelf` (binutils) and `patchelf` on PATH.
// The output directories are gitignored.

import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const jniDir = join(root, 'android/app/src/main/jniLibs/arm64-v8a')
const assetsDir = join(root, 'android/app/src/main/assets')
const assets = ['scrcpy-server', 'LICENSE.scrcpy']
const force = process.argv.includes('--force')
const TERMUX = 'https://packages.termux.dev/apt/termux-main/pool/main'

// Termux mirror paths and SHA-256 checksums, recorded 2026-12-26.
export const ANDROID_SOURCES = [
  {
    name: 'android-tools',
    version: '37.0.1',
    url: `${TERMUX}/a/android-tools/android-tools_37.0.1_aarch64.deb`,
    sha256: '5009adf703150c4a4ae3398f1acf040aaa933c8ecd3aca44a7a7d35f1a097122',
  },
  {
    name: 'abseil-cpp',
    version: '20260817.0',
    url: `${TERMUX}/a/abseil-cpp/abseil-cpp_20260817.0_aarch64.deb`,
    sha256: 'b698963bb7096494ad928ce89cd869a53e6adf0b05f5f407b40fda9c85c6e2b0',
  },
  {
    name: 'brotli',
    version: '1.2.1',
    url: `${TERMUX}/b/brotli/brotli_1.2.1_aarch64.deb`,
    sha256: '4fba29438b2b44f8470d52173b4548e938542dc2fc632f8699be5a284cbb9485',
  },
  {
    name: 'fmt',
    version: '12.2.1',
    url: `${TERMUX}/f/fmt/fmt_1%3A12.2.1_aarch64.deb`,
    sha256: '562111c110ef5b8ebdfd0688c8d63c890aa255e0091567d2fabbe86f49a0b537',
  },
  {
    name: 'libc++',
    version: '30',
    url: `${TERMUX}/libc/libc++/libc++_30_aarch64.deb`,
    sha256: '53d0b84a7ba7459024257cb94d5b136fe13ef858567f65a8064b35950799f2ca',
  },
  {
    name: 'liblz4',
    version: '1.12.0',
    url: `${TERMUX}/libl/liblz4/liblz4_1.12.0_aarch64.deb`,
    sha256: 'b7798db45541b223480d2552dd7ab4b7408788d12b82322c572e129ef5a3928b',
  },
  {
    name: 'libprotobuf',
    version: '36.2',
    url: `${TERMUX}/libp/libprotobuf/libprotobuf_2%3A36.2-1_aarch64.deb`,
    sha256: 'daa3b9169e094644ba95c35d40a5cc283473144decc7dae8396c49cc51440815',
  },
  {
    name: 'zlib',
    version: '1.4',
    url: `${TERMUX}/z/zlib/zlib_1.4_aarch64.deb`,
    sha256: 'e3027565ae50bcd8ba5113c988b589754ae192c9cc3e6afbe3e4ed7c06b2598e',
  },
  {
    name: 'zstd',
    version: '1.6.0',
    url: `${TERMUX}/z/zstd/zstd_1.6.0_aarch64.deb`,
    sha256: 'c487af7d68664585cc5187330acc7a7a054614cb742fcbb1d8a62e214bb3368a',
  },
]

export const SCRCPY_SOURCE = {
  name: 'scrcpy',
  version: '5.2',
  url: 'https://github.com/Genymobile/scrcpy/releases/download/v5.2/scrcpy-linux-x86_64-v5.2.tar.gz',
  sha256: 'b5a13b73dd82d39dd2816b68e28c2f1ef8944d116b29b21b7f0ffd4cda174a9d',
}

// Libraries provided by Android itself; everything else must be bundled.
const SYSTEM_LIBS = new Set(['libc.so', 'libdl.so', 'liblog.so', 'libm.so'])

// Android's APK packager only ships native libraries whose name ends in
// ".so", so versioned sonames are renamed and every DT_NEEDED entry that
// points at them is rewritten. The loader resolves LD_LIBRARY_PATH names
// verbatim; the SONAME inside each library is informational.
const RENAMED_LIBS = new Map([
  ['libz.so.1', 'libz.so'],
  ['libzstd.so.1', 'libzstd.so'],
])

function log(message) {
  process.stdout.write(`${message}\n`)
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

async function download(url, target) {
  log(`fetch ${url}`)
  const response = await fetch(url)
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (${response.status} ${response.statusText}): ${url}`)
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target))
}

async function fetchVerified(source, workDir) {
  const file = join(
    workDir,
    `${source.name}-${source.version.replace(/[^0-9A-Za-z.]/g, '_')}.archive`,
  )
  await download(source.url, file)
  const actual = sha256File(file)
  if (actual !== source.sha256) {
    throw new Error(
      `Checksum mismatch for ${source.name} ${source.version}.\n  expected ${source.sha256}\n  actual   ${actual}\nRefusing to install.`,
    )
  }
  log(`verify ${source.name} ${source.version} sha256 ${actual}`)
  return file
}

function extractDeb(debPath, targetDir) {
  mkdirSync(targetDir, { recursive: true })
  const result = spawnSync('ar', ['p', debPath, 'data.tar.xz'], {
    maxBuffer: 256 * 1024 * 1024,
  })
  if (result.status !== 0) {
    throw new Error(
      `ar failed for ${debPath}: ${result.error?.message ?? result.stderr?.toString() ?? ''}`,
    )
  }
  const tarFile = join(targetDir, 'data.tar.xz')
  writeFileSync(tarFile, result.stdout)
  execFileSync('tar', ['-xJf', tarFile, '-C', targetDir])
  rmSync(tarFile)
}

function elfNeeded(path) {
  const result = spawnSync('readelf', ['-dW', path], { encoding: 'utf8' })
  if (result.status !== 0) {
    return null
  }
  return [...result.stdout.matchAll(/\(NEEDED\)\s+Shared library: \[([^\]]+)\]/g)].map((m) => m[1])
}

function elfLoadAlignments(path) {
  const result = spawnSync('readelf', ['-lW', path], { encoding: 'utf8' })
  if (result.status !== 0) return []
  return result.stdout
    .split('\n')
    .filter((line) => line.trim().startsWith('LOAD'))
    .map((line) => line.trim().split(/\s+/).pop())
}

function collectLibraryClosure(adbPath, libPool) {
  const needed = new Set()
  const missing = new Set()
  const queue = [...(elfNeeded(adbPath) ?? [])]
  while (queue.length > 0) {
    const name = queue.pop()
    if (!name || needed.has(name)) continue
    if (libPool.has(name)) {
      needed.add(name)
      queue.push(...(elfNeeded(libPool.get(name)) ?? []))
    } else if (!SYSTEM_LIBS.has(name)) {
      missing.add(name)
    }
  }
  if (missing.size > 0) {
    throw new Error(`Unresolved adb library dependencies: ${[...missing].sort().join(', ')}`)
  }
  return [...needed].sort()
}

function checkAlignment(path) {
  const alignments = elfLoadAlignments(path)
  if (alignments.length === 0) {
    throw new Error(`Could not read ELF program headers from ${path}`)
  }
  const ok = alignments.every((value) => Number.parseInt(value, 16) >= 0x4000)
  if (!ok) {
    throw new Error(
      `${basename(path)} is not aligned for 16 KB page-size devices (${alignments.join(', ')})`,
    )
  }
}

function patchelf(args) {
  const result = spawnSync('patchelf', ['--page-size', '16384', ...args], { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(
      `patchelf ${args.join(' ')} failed: ${result.error?.message ?? result.stderr ?? ''}`,
    )
  }
}

function prepareNativeLibraries(dir) {
  for (const [from, to] of RENAMED_LIBS) {
    const source = join(dir, from)
    if (!existsSync(source)) continue
    const target = join(dir, to)
    rmSync(target, { force: true })
    renameSync(source, target)
    patchelf(['--set-soname', to, target])
  }
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    for (const [from, to] of RENAMED_LIBS) {
      if ((elfNeeded(path) ?? []).includes(from)) {
        patchelf(['--replace-needed', from, to, path])
      }
    }
    // The APK extracts every library into nativeLibraryDir next to libadb.so.
    // Android does not honour LD_LIBRARY_PATH for app processes, so each ELF
    // resolves its neighbours through $ORIGIN instead of Termux's prefix.
    patchelf(['--set-rpath', '$ORIGIN', path])
    for (const from of RENAMED_LIBS.keys()) {
      if ((elfNeeded(path) ?? []).includes(from)) {
        throw new Error(`Failed to rewrite ${from} in ${entry}`)
      }
    }
  }
}

function alreadyInstalled() {
  if (!existsSync(join(jniDir, 'libadb.so'))) return false
  return assets.every((name) => existsSync(join(assetsDir, name)))
}

async function main() {
  if (!force && alreadyInstalled()) {
    log('Android binaries are already populated. Use --force to re-download.')
    return
  }
  const workDir = mkdtempSync(join(tmpdir(), 'adb-local-android-fetch-'))
  try {
    const libPool = new Map()
    let adbPath = null
    for (const source of ANDROID_SOURCES) {
      const archive = await fetchVerified(source, workDir)
      const extractDir = join(workDir, source.name)
      extractDeb(archive, extractDir)
      const prefix = join(extractDir, 'data/data/com.termux/files/usr')
      const binDir = join(prefix, 'bin')
      const libDir = join(prefix, 'lib')
      if (existsSync(join(binDir, 'adb'))) {
        adbPath = join(binDir, 'adb')
      }
      if (existsSync(libDir)) {
        for (const entry of readdirSync(libDir)) {
          if (entry.includes('.so')) {
            libPool.set(entry, join(libDir, entry))
          }
        }
      }
    }
    if (!adbPath) throw new Error('android-tools package did not contain bin/adb')

    const needed = collectLibraryClosure(adbPath, libPool)
    rmSync(jniDir, { recursive: true, force: true })
    mkdirSync(jniDir, { recursive: true })
    checkAlignment(adbPath)
    copyFileSync(adbPath, join(jniDir, 'libadb.so'))
    chmodSync(join(jniDir, 'libadb.so'), 0o755)
    log(`install libadb.so (${statSync(join(jniDir, 'libadb.so')).size} bytes)`)
    let total = statSync(join(jniDir, 'libadb.so')).size
    for (const name of needed) {
      const source = libPool.get(name)
      checkAlignment(source)
      copyFileSync(source, join(jniDir, name))
      chmodSync(join(jniDir, name), 0o644)
      total += statSync(join(jniDir, name)).size
    }
    log(`install ${needed.length} shared libraries (${total} bytes total)`)
    prepareNativeLibraries(jniDir)
    for (const entry of readdirSync(jniDir)) {
      checkAlignment(join(jniDir, entry))
    }
    log('all native libraries are 16 KB aligned')

    // scrcpy-server and its license come from the official scrcpy tarball.
    const scrcpyArchive = await fetchVerified(SCRCPY_SOURCE, workDir)
    const scrcpyDir = join(workDir, 'scrcpy')
    mkdirSync(scrcpyDir, { recursive: true })
    execFileSync('tar', ['-xzf', scrcpyArchive, '-C', scrcpyDir])
    const payload = join(scrcpyDir, 'scrcpy-linux-x86_64-v5.2')
    mkdirSync(assetsDir, { recursive: true })
    copyFileSync(join(payload, 'scrcpy-server'), join(assetsDir, 'scrcpy-server'))
    chmodSync(join(assetsDir, 'scrcpy-server'), 0o644)
    copyFileSync(join(payload, 'LICENSE'), join(assetsDir, 'LICENSE.scrcpy'))
    log(`install scrcpy-server (${statSync(join(assetsDir, 'scrcpy-server')).size} bytes)`)
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exit(1)
  })
}
