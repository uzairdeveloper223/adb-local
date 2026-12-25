import type { AdbLocalBridge } from '@shared/ipc'

declare global {
  interface Window {
    adbLocal: AdbLocalBridge
  }
}
