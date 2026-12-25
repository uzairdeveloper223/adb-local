import type { AppSettings } from '@shared/types'

export type ResolvedTheme = 'light' | 'dark'

export function resolveTheme(theme: AppSettings['theme'], prefersDark: boolean): ResolvedTheme {
  if (theme === 'dark') return 'dark'
  if (theme === 'light') return 'light'
  return prefersDark ? 'dark' : 'light'
}

export function applyTheme(theme: AppSettings['theme']): ResolvedTheme {
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  const resolved = resolveTheme(theme, prefersDark)
  document.documentElement.dataset.theme = resolved
  return resolved
}

/** Follow OS theme changes while the setting is "system". */
export function watchSystemTheme(getTheme: () => AppSettings['theme']): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  const listener = () => {
    if (getTheme() === 'system') applyTheme('system')
  }
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
