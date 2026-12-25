import { contextBridge } from 'electron'

const bridge = {
  platform: process.platform,
}

contextBridge.exposeInMainWorld('adbLocal', bridge)

export type AdbLocalBridge = typeof bridge
