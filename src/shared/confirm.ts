import type { FastbootAction } from './types'

export interface DestructiveActionInfo {
  action: FastbootAction | string
  title: string
  consequence: string
  requiresTypedSerial: boolean
}

const ACTIONS: Record<string, Omit<DestructiveActionInfo, 'action'>> = {
  'fastboot:flash': {
    title: 'Flash partition',
    consequence:
      'Writes the selected image to the partition. A wrong or incompatible image can leave the device unable to boot.',
    requiresTypedSerial: true,
  },
  'fastboot:wipe': {
    title: 'Wipe user data',
    consequence:
      'Erases user data, settings and internal storage on the device. This cannot be undone.',
    requiresTypedSerial: true,
  },
  'fastboot:unlock': {
    title: 'Unlock bootloader',
    consequence:
      'Erases all user data and weakens verified boot. The device may also need an unlock confirmation on screen.',
    requiresTypedSerial: true,
  },
  'fastboot:lock': {
    title: 'Lock bootloader',
    consequence:
      'Erases all user data. Locking with a non-stock image can brick the device.',
    requiresTypedSerial: true,
  },
  'fastboot:boot': {
    title: 'Boot image temporarily',
    consequence: 'Boots the selected image once without flashing it. The device restarts.',
    requiresTypedSerial: false,
  },
  'fastboot:set-active': {
    title: 'Change active slot',
    consequence: 'Switches the slot the bootloader boots from on the next start.',
    requiresTypedSerial: false,
  },
  'fastboot:reboot': {
    title: 'Reboot device',
    consequence: 'Restarts the device into the selected mode.',
    requiresTypedSerial: false,
  },
  'fastboot:reboot-bootloader': {
    title: 'Reboot to bootloader',
    consequence: 'Restarts the device and keeps it in fastboot mode.',
    requiresTypedSerial: false,
  },
}

export function describeDestructiveAction(action: string): DestructiveActionInfo {
  const known = ACTIONS[action]
  if (known) return { action, ...known }
  return {
    action,
    title: 'Device operation',
    consequence: 'This operation changes device state.',
    requiresTypedSerial: false,
  }
}

/** The typed confirmation must match the device serial exactly (trimmed). */
export function confirmationMatches(input: string, serial: string): boolean {
  return input.trim() === serial
}
