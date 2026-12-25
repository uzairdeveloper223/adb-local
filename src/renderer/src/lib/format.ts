export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'unknown'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${units[unit]}`
}

export function formatStorage(totalKb?: string, freeKb?: string): string | undefined {
  const total = Number(totalKb)
  const free = Number(freeKb)
  if (!Number.isFinite(total) || total <= 0) return undefined
  if (!Number.isFinite(free)) return formatBytes(total * 1024)
  return `${formatBytes(free * 1024)} free of ${formatBytes(total * 1024)}`
}

export function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Parse "host" and "port" from address inputs. Returns null when invalid. */
export function parseHostPort(
  hostInput: string,
  portInput: string,
): { host: string; port: number } | null {
  let host = hostInput.trim()
  let port = Number.parseInt(portInput.trim(), 10)
  if (!host) return null
  // Accept "host:port" pasted into the host field.
  const bracketed = /^\[([^\]]+)\]:(\d+)$/.exec(host)
  const plain = /^([^:\s]+):(\d+)$/.exec(host)
  if (bracketed) {
    host = bracketed[1] as string
    port = Number.parseInt(bracketed[2] as string, 10)
  } else if (plain) {
    host = plain[1] as string
    port = Number.parseInt(plain[2] as string, 10)
  } else if (!Number.isInteger(port)) {
    port = 5555
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  return { host, port }
}
