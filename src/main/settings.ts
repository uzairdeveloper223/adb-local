import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { DEFAULT_ADB_PORT } from '@shared/constants'
import { settingsPatchSchema } from '@shared/ipc'
import type { AppSettings, Snippet } from '@shared/types'
import { app } from 'electron'

export const BUILTIN_SNIPPETS: Snippet[] = [
  { id: 'builtin:model', name: 'Device model', command: 'getprop ro.product.model', builtin: true },
  {
    id: 'builtin:battery',
    name: 'Battery status',
    command: 'dumpsys battery | grep -E "level|status|temperature"',
    builtin: true,
  },
  { id: 'builtin:storage', name: 'Storage /data', command: 'df -h /data', builtin: true },
  {
    id: 'builtin:packages',
    name: 'Third-party packages',
    command: 'pm list packages -3',
    builtin: true,
  },
  { id: 'builtin:display', name: 'Display size', command: 'wm size', builtin: true },
  {
    id: 'builtin:top',
    name: 'Foreground activity',
    command: 'dumpsys activity activities | grep -E "ResumedActivity"',
    builtin: true,
  },
  {
    id: 'builtin:wifi',
    name: 'Wi-Fi address',
    command: 'ip -f inet addr show wlan0',
    builtin: true,
  },
  { id: 'builtin:uptime', name: 'Uptime', command: 'uptime', builtin: true },
]

/** Create the folder if needed and verify that the current user can write to it. */
export function ensureWritableDirectory(dir: string): void {
  const target = dir.trim()
  if (!target) throw new Error('The folder path is empty.')
  mkdirSync(target, { recursive: true })
  if (!statSync(target).isDirectory()) throw new Error('The path is not a directory.')
  accessSync(target, constants.W_OK)
}

export class SettingsStore {
  private readonly file: string
  private settings: AppSettings

  constructor(file?: string) {
    this.file = file ?? join(app.getPath('userData'), 'settings.json')
    this.settings = this.load()
  }

  defaults(): AppSettings {
    return {
      theme: 'system',
      downloadDir: app.getPath('downloads'),
      adbPort: DEFAULT_ADB_PORT,
      profiles: [],
      snippets: BUILTIN_SNIPPETS,
    }
  }

  private load(): AppSettings {
    const fallback = this.defaults()
    if (!existsSync(this.file)) {
      this.settings = fallback
      this.persist()
      return fallback
    }
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as unknown
      const parsed = settingsPatchSchema.safeParse(raw)
      if (!parsed.success) throw new Error('settings file does not match the schema')
      const merged: AppSettings = {
        ...fallback,
        ...parsed.data,
        profiles: parsed.data.profiles ?? fallback.profiles,
        snippets: [
          ...BUILTIN_SNIPPETS,
          ...(parsed.data.snippets ?? []).filter((snippet) => !snippet.builtin),
        ],
      }
      return merged
    } catch {
      try {
        renameSync(this.file, `${this.file}.corrupt-${Date.now()}`)
      } catch {
        // Keep going with defaults even if the corrupt file cannot be moved.
      }
      this.settings = fallback
      this.persist()
      return fallback
    }
  }

  private persist(): void {
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, `${JSON.stringify(this.settings, null, 2)}\n`, 'utf8')
    renameSync(tmp, this.file)
  }

  get(): AppSettings {
    return {
      ...this.settings,
      profiles: [...this.settings.profiles],
      snippets: [...this.settings.snippets],
    }
  }

  /** Validate and merge a partial update. Throws on invalid input. */
  update(patch: unknown): AppSettings {
    const parsed = settingsPatchSchema.parse(patch)
    const next: AppSettings = {
      ...this.settings,
      ...parsed,
      profiles: parsed.profiles ?? this.settings.profiles,
      snippets: [
        ...BUILTIN_SNIPPETS,
        ...(parsed.snippets ?? this.settings.snippets).filter((snippet) => !snippet.builtin),
      ],
    }
    this.settings = next
    this.persist()
    return this.get()
  }

  /** Download directory, recreated if missing. Falls back to the system Downloads folder. */
  downloadDir(): string {
    const candidates = [this.settings.downloadDir, app.getPath('downloads')]
    for (const dir of candidates) {
      try {
        mkdirSync(dir, { recursive: true })
        return dir
      } catch {
        // try next candidate
      }
    }
    return app.getPath('temp')
  }
}
