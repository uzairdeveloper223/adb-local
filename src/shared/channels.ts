/** IPC channel names shared by main, preload and tests. No runtime dependencies. */
export const IPC = {
  snapshotGet: 'snapshot:get',
  snapshotRefresh: 'snapshot:refresh',
  snapshotChanged: 'snapshot:changed',

  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',

  mdnsServices: 'adb:mdns-services',
  adbRestart: 'adb:restart',
  adbConnect: 'adb:connect',
  adbDisconnect: 'adb:disconnect',
  adbTcpip: 'adb:tcpip',
  adbUsb: 'adb:usb',
  adbReboot: 'adb:reboot',
  adbProps: 'adb:props',
  adbPackages: 'adb:packages',
  adbScreenshot: 'adb:screenshot',
  adbPickApk: 'adb:pick-apk',
  adbInstallApk: 'adb:install-apk',

  pairingStart: 'pairing:start',
  pairingCancel: 'pairing:cancel',
  pairingProgress: 'pairing:progress',
  pairQrStart: 'pairing:qr-start',
  pairQrCancel: 'pairing:qr-cancel',
  pairQrOutput: 'pairing:qr-output',
  pairQrExit: 'pairing:qr-exit',

  scrcpyLaunch: 'scrcpy:launch',
  scrcpyStop: 'scrcpy:stop',
  scrcpySessionsGet: 'scrcpy:sessions-get',
  scrcpySessionsChanged: 'scrcpy:sessions-changed',
  scrcpyList: 'scrcpy:list',

  terminalOpen: 'terminal:open',
  terminalWrite: 'terminal:write',
  terminalResize: 'terminal:resize',
  terminalClose: 'terminal:close',
  terminalData: 'terminal:data',
  terminalExit: 'terminal:exit',
  shellRun: 'shell:run',
  shellRunCancel: 'shell:run-cancel',

  logcatStart: 'logcat:start',
  logcatStop: 'logcat:stop',
  logcatExport: 'logcat:export',
  logcatEntries: 'logcat:entries',
  logcatEnded: 'logcat:ended',

  fastbootInfo: 'fastboot:info',
  fastbootReboot: 'fastboot:reboot',
  fastbootSetActive: 'fastboot:set-active',
  fastbootPickImage: 'fastboot:pick-image',
  fastbootFlash: 'fastboot:flash',
  fastbootBoot: 'fastboot:boot',
  fastbootWipe: 'fastboot:wipe',
  fastbootUnlock: 'fastboot:unlock',
  fastbootLock: 'fastboot:lock',

  diagnosticsRun: 'diagnostics:run',

  updateCheck: 'update:check',
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]
