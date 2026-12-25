import type { AdbLocalBridge } from './index'

declare global {
  interface Window {
    adbLocal: AdbLocalBridge
  }
}

export {}
