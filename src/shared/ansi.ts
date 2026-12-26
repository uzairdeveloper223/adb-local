/**
 * Minimal ANSI SGR parser for streamed command output (notably `adb pair --qr`,
 * which paints the QR modules white on black). Non-SGR escape sequences such
 * as cursor movement are dropped. Unknown or incomplete sequences never leak
 * into the rendered text.
 */

export interface AnsiStyle {
  fg?: string
  bg?: string
  bold?: boolean
}

export interface AnsiSegment {
  text: string
  style: AnsiStyle | null
}

const COLORS = [
  '#000000',
  '#cd3131',
  '#0dbc79',
  '#e5e510',
  '#2472c8',
  '#bc3fbc',
  '#11a8cd',
  '#e5e5e5',
  '#666666',
  '#f14c4c',
  '#23d18b',
  '#f5f543',
  '#3b8eea',
  '#d670d6',
  '#29b8db',
  '#ffffff',
]

function colorFor(code: number, background: boolean): string | undefined {
  const base = background ? 40 : 30
  if (code >= base && code <= base + 7) return COLORS[code - base]
  const bright = background ? 100 : 90
  if (code >= bright && code <= bright + 7) return COLORS[8 + code - bright]
  return undefined
}

function applySgr(style: AnsiStyle, params: number[]): AnsiStyle {
  const next: AnsiStyle = { ...style }
  const codes = params.length === 0 ? [0] : params
  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i] ?? 0
    if (code === 0) {
      delete next.fg
      delete next.bg
      delete next.bold
    } else if (code === 1) {
      next.bold = true
    } else if (code === 22) {
      delete next.bold
    } else if (code === 39) {
      delete next.fg
    } else if (code === 49) {
      delete next.bg
    } else if (code === 38 || code === 48) {
      const background = code === 48
      const mode = codes[i + 1]
      if (mode === 5) {
        i += 2
      } else if (mode === 2) {
        const r = codes[i + 2]
        const g = codes[i + 3]
        const b = codes[i + 4]
        if (r !== undefined && g !== undefined && b !== undefined) {
          const hex = `#${[r, g, b]
            .map((part) => Math.max(0, Math.min(255, part)).toString(16).padStart(2, '0'))
            .join('')}`
          if (background) next.bg = hex
          else next.fg = hex
        }
        i += 4
      }
    } else {
      const fg = colorFor(code, false)
      const bg = colorFor(code, true)
      if (fg) next.fg = fg
      if (bg) next.bg = bg
    }
  }
  return next
}

function styleKey(style: AnsiStyle | null): string {
  if (!style) return ''
  return `${style.fg ?? ''}|${style.bg ?? ''}|${style.bold ? '1' : ''}`
}

export function parseAnsi(input: string): AnsiSegment[] {
  const segments: AnsiSegment[] = []
  let style: AnsiStyle = {}
  let buffer = ''

  const flush = () => {
    if (!buffer) return
    const current = style.fg || style.bg || style.bold ? { ...style } : null
    const last = segments[segments.length - 1]
    if (last && styleKey(last.style) === styleKey(current)) {
      last.text += buffer
    } else {
      segments.push({ text: buffer, style: current })
    }
    buffer = ''
  }

  let index = 0
  while (index < input.length) {
    const ch = input[index]
    if (ch === '\u001b') {
      const next = input[index + 1]
      if (next === '[') {
        let end = index + 2
        while (end < input.length) {
          const code = input.charCodeAt(end)
          if (code >= 0x40 && code <= 0x7e) break
          end += 1
        }
        if (end >= input.length) break // Incomplete CSI; wait for the next chunk.
        const final = input[end]
        const body = input.slice(index + 2, end)
        if (final === 'm') {
          const params = body
            .split(';')
            .map((part) => (part === '' ? 0 : Number.parseInt(part, 10)))
            .map((part) => (Number.isFinite(part) ? part : 0))
          flush()
          style = applySgr(style, params)
        }
        index = end + 1
        continue
      }
      if (next === ']') {
        const bel = input.indexOf('\u0007', index + 2)
        const st = input.indexOf('\u001b\\', index + 2)
        const end = st >= 0 && (bel < 0 || st < bel) ? st + 2 : bel >= 0 ? bel + 1 : -1
        if (end < 0) break // Incomplete OSC.
        index = end
        continue
      }
      if (next === undefined) break
      index += 2
      continue
    }
    if (ch === '\r') {
      index += 1
      continue
    }
    buffer += ch
    index += 1
  }
  flush()
  return segments
}

export function stripAnsi(input: string): string {
  return parseAnsi(input)
    .map((segment) => segment.text)
    .join('')
}
