const SAFE_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/

/** Quote a single argument for display in a POSIX shell. Never used to spawn processes. */
export function shellQuote(arg: string): string {
  if (arg.length === 0) return "''"
  if (SAFE_WORD.test(arg)) return arg
  return `'${arg.replaceAll("'", "'\\''")}'`
}

/** Render a copyable shell command line from a binary name and argument array. */
export function formatCommand(bin: string, args: readonly string[]): string {
  return [bin, ...args].map(shellQuote).join(' ')
}

/** Split a command line into arguments, honoring single/double quotes and backslash escapes. */
export function splitCommandLine(input: string): string[] {
  const args: string[] = []
  let current = ''
  let token = false
  let quote: '"' | "'" | null = null

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i] as string
    if (quote) {
      if (ch === quote) {
        quote = null
      } else if (ch === '\\' && quote === '"' && i + 1 < input.length) {
        i += 1
        current += input[i]
      } else {
        current += ch
      }
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      token = true
    } else if (ch === '\\' && i + 1 < input.length) {
      i += 1
      current += input[i]
      token = true
    } else if (/\s/.test(ch)) {
      if (token) {
        args.push(current)
        current = ''
        token = false
      }
    } else {
      current += ch
      token = true
    }
  }
  if (quote) {
    throw new Error('Unterminated quote in command')
  }
  if (token) args.push(current)
  return args
}
