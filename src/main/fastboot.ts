import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { confirmationMatches, describeDestructiveAction } from '@shared/confirm'
import { parseFastbootDevices, parseFastbootVars } from '@shared/parsers'
import { formatCommand } from '@shared/shell-quote'
import {
  type CommandResult,
  err,
  type FastbootDevice,
  type FastbootInfo,
  type FastbootOutcome,
  ok,
  type Result,
} from '@shared/types'
import { getBinaryPaths, isExecutable } from './binaries'
import { failureText, runCommand } from './process'

async function execFastboot(args: string[], timeoutMs = 60_000) {
  const paths = getBinaryPaths()
  if (!isExecutable(paths.fastboot)) {
    return {
      missing: true as const,
      result: {
        ok: false,
        code: null,
        stdout: '',
        stderr: '',
        durationMs: 0,
        error: 'The bundled fastboot binary is missing.',
      },
    }
  }
  return { missing: false as const, result: await runCommand(paths.fastboot, args, { timeoutMs }) }
}

export async function listFastbootDevices(): Promise<FastbootDevice[]> {
  const exec = await execFastboot(['devices', '-l'], 8000)
  if (exec.missing) return []
  return exec.result.ok || exec.result.stdout ? parseFastbootDevices(exec.result.stdout) : []
}

/** SHA-256 plus size of a local image file. */
export async function hashFile(path: string): Promise<{ sha256: string; size: number }> {
  const info = await stat(path)
  if (!info.isFile()) throw new Error('Not a regular file.')
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve({ sha256: hash.digest('hex'), size: info.size }))
  })
}

function outcome(
  serial: string,
  args: string[],
  result: CommandResult,
  message: string,
): Result<FastbootOutcome> {
  const command = formatCommand('fastboot', ['-s', serial, ...args])
  const output = `${result.stdout}${result.stderr}`.trim()
  if (!result.ok) {
    return err('PROCESS_FAILED', failureText(result), `${command}\n${output}`)
  }
  return ok({ message, output, command })
}

export async function getFastbootInfo(serial: string): Promise<Result<FastbootInfo>> {
  const args = ['-s', serial, 'getvar', 'all']
  const exec = await execFastboot(args, 20_000)
  if (exec.missing) return err('BINARY_MISSING', 'The bundled fastboot binary is missing.')
  const output = `${exec.result.stdout}\n${exec.result.stderr}`
  const vars = parseFastbootVars(output)
  if (Object.keys(vars).length === 0) {
    return err('PROCESS_FAILED', failureText(exec.result), output)
  }
  const info: FastbootInfo = { serial, vars }
  if (vars['current-slot']) info.slot = vars['current-slot']
  if (vars.unlocked) info.unlockState = vars.unlocked
  if (vars.product) info.product = vars.product
  return ok(info)
}

export async function fastbootReboot(
  serial: string,
  target: 'system' | 'bootloader' | 'recovery',
): Promise<Result<FastbootOutcome>> {
  const args = target === 'system' ? ['reboot'] : ['reboot', target]
  const exec = await execFastboot(['-s', serial, ...args], 20_000)
  if (exec.missing) return err('BINARY_MISSING', 'The bundled fastboot binary is missing.')
  return outcome(serial, args, exec.result, `Reboot requested (${target}).`)
}

export async function fastbootSetActive(
  serial: string,
  slot: 'a' | 'b',
  confirmSerial: string,
): Promise<Result<FastbootOutcome>> {
  const confirmed = requireTypedSerial('fastboot:set-active', serial, confirmSerial)
  if (!confirmed.ok) return confirmed
  const args = ['set_active', slot]
  const exec = await execFastboot(['-s', serial, ...args], 20_000)
  if (exec.missing) return err('BINARY_MISSING', 'The bundled fastboot binary is missing.')
  return outcome(serial, args, exec.result, `Active slot set to ${slot}.`)
}

function requireTypedSerial(action: string, serial: string, confirmSerial: string): Result<null> {
  const info = describeDestructiveAction(action)
  if (info.requiresTypedSerial && !confirmationMatches(confirmSerial, serial)) {
    return err('CONFIRMATION_REQUIRED', 'Type the device serial exactly to confirm this action.')
  }
  return ok(null)
}

export interface FlashInput {
  serial: string
  partition: string
  imagePath: string
  sha256: string
  confirmSerial: string
  slot?: 'a' | 'b' | 'other'
}

export async function fastbootFlash(input: FlashInput): Promise<Result<FastbootOutcome>> {
  const confirmed = requireTypedSerial('fastboot:flash', input.serial, input.confirmSerial)
  if (!confirmed.ok) return confirmed
  if (!/^[a-zA-Z0-9_]+$/.test(input.partition)) {
    return err('INVALID_INPUT', 'Partition names may only contain letters, digits and underscores.')
  }

  let actual: { sha256: string; size: number }
  try {
    actual = await hashFile(input.imagePath)
  } catch (error) {
    return err(
      'NOT_FOUND',
      'The selected image file cannot be read.',
      error instanceof Error ? error.message : String(error),
    )
  }
  if (actual.sha256 !== input.sha256) {
    return err(
      'CONFLICT',
      'The image file changed after it was selected. Pick the file again and re-check the hash.',
    )
  }

  const slotArgs = input.slot ? [`--slot=${input.slot}`] : []
  const args = [...slotArgs, 'flash', input.partition, input.imagePath]
  const exec = await execFastboot(['-s', input.serial, ...args], 600_000)
  if (exec.missing) return err('BINARY_MISSING', 'The bundled fastboot binary is missing.')
  const slotNote = input.slot ? ` to slot ${input.slot}` : ''
  return outcome(input.serial, args, exec.result, `Flashed ${input.partition}${slotNote}.`)
}

export async function fastbootBoot(
  serial: string,
  imagePath: string,
  sha256: string,
  confirmSerial: string,
): Promise<Result<FastbootOutcome>> {
  const confirmed = requireTypedSerial('fastboot:boot', serial, confirmSerial)
  if (!confirmed.ok) return confirmed
  let actual: { sha256: string; size: number }
  try {
    actual = await hashFile(imagePath)
  } catch (error) {
    return err(
      'NOT_FOUND',
      'The selected image file cannot be read.',
      error instanceof Error ? error.message : String(error),
    )
  }
  if (actual.sha256 !== sha256) {
    return err('CONFLICT', 'The image file changed after it was selected. Pick the file again.')
  }
  const args = ['boot', imagePath]
  const exec = await execFastboot(['-s', serial, ...args], 120_000)
  if (exec.missing) return err('BINARY_MISSING', 'The bundled fastboot binary is missing.')
  return outcome(
    serial,
    args,
    exec.result,
    'Boot image sent. The device restarts if the image is accepted.',
  )
}

export async function fastbootWipe(
  serial: string,
  confirmSerial: string,
): Promise<Result<FastbootOutcome>> {
  const confirmed = requireTypedSerial('fastboot:wipe', serial, confirmSerial)
  if (!confirmed.ok) return confirmed
  const args = ['-w']
  const exec = await execFastboot(['-s', serial, ...args], 600_000)
  if (exec.missing) return err('BINARY_MISSING', 'The bundled fastboot binary is missing.')
  return outcome(serial, args, exec.result, 'User data wipe finished.')
}

export async function fastbootLocking(
  mode: 'unlock' | 'lock',
  serial: string,
  confirmSerial: string,
): Promise<Result<FastbootOutcome>> {
  const confirmed = requireTypedSerial(`fastboot:${mode}`, serial, confirmSerial)
  if (!confirmed.ok) return confirmed
  const args = ['flashing', mode]
  const exec = await execFastboot(['-s', serial, ...args], 180_000)
  if (exec.missing) return err('BINARY_MISSING', 'The bundled fastboot binary is missing.')
  return outcome(
    serial,
    args,
    exec.result,
    mode === 'unlock'
      ? 'Unlock request sent. Confirm on the device screen if asked.'
      : 'Lock request sent. Confirm on the device screen if asked.',
  )
}
