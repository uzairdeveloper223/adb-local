import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  type ElectronApplication,
  _electron as electron,
  expect,
  type Page,
  test,
} from '@playwright/test'

const root = process.cwd()
const appMain = resolve(root, 'out/main/index.js')
const fakeBin = resolve(root, 'tests/e2e/fixtures/fake-bin')
const qrFixture = resolve(root, 'tests/e2e/fixtures/pair-qr.png')
const bootImageFixture = resolve(root, 'tests/e2e/fixtures/boot.img')
const SERIAL = 'FAKE12345678'
const ADB_SERIAL = 'R58M12ABCDE'

test.describe.configure({ mode: 'serial' })

let app: ElectronApplication
let page: Page
let home: string
let captures: string

async function openView(label: string) {
  await page.locator('nav[aria-label="Workspace"] button', { hasText: label }).click()
}

async function footerContains(text: string | RegExp) {
  await expect(page.locator('footer')).toContainText(text)
}

test.beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), 'adb-local-e2e-'))
  captures = join(home, 'captures')
  if (!existsSync(appMain)) {
    throw new Error('out/main/index.js is missing. Run `pnpm build` before the e2e tests.')
  }
  app = await electron.launch({
    args: [appMain, '--no-sandbox'],
    env: {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: join(home, '.config'),
      ADB_LOCAL_BIN_DIR: fakeBin,
    },
  })
  page = await app.firstWindow()
  await page.waitForSelector('aside', { timeout: 15_000 })
})

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  if (home) rmSync(home, { recursive: true, force: true })
})

test('lists fake devices and shows the device overview', async () => {
  await expect(page.locator('aside')).toContainText('Pixel_8')
  await expect(page.locator('aside')).toContainText('192.168.1.42:5555')
  await expect(page.locator('aside')).toContainText('FAKE12345678')

  await page.locator('aside button', { hasText: 'Pixel_8' }).click()
  await expect(page.locator('main h1')).toHaveText('Pixel 8')
  const main = page.locator('main')
  await expect(main).toContainText('15 (API 35)')
  await expect(main).toContainText('78%, Charging')
  await expect(main).toContainText('66.6 GB free of 112.8 GB')
  await expect(main).toContainText('1080x2400')
  await expect(main).toContainText('Google Tensor G3')

  await page.getByRole('button', { name: 'Enable TCP/IP mode' }).click()
  await footerContains('TCP/IP mode enabled on port 5555.')

  await page.getByRole('button', { name: /^Reboot device$/ }).click()
  await footerContains('Reboot requested.')
})

test('decodes a pairing QR image and pairs the phone', async () => {
  await page.locator('aside button', { hasText: 'Connect device' }).click()
  await page.getByRole('tab', { name: 'Phone QR' }).click()
  await page.locator('input[type="file"]').setInputFiles(qrFixture)

  await expect(page.locator('main')).toContainText(/pairing progress/i)
  await expect(page.locator('main')).toContainText('Connected to 192.168.1.42:37421.')
  await footerContains('Connected to 192.168.1.42:37421.')
})

test('streams the PC pairing QR and cancels it', async () => {
  await page.getByRole('tab', { name: 'QR from computer' }).click()
  await page.getByRole('button', { name: 'Show pairing QR' }).click()
  const qrOutput = page.locator('section[aria-label="adb pair --qr output"]')
  await expect(qrOutput).toContainText('Fake pairing QR')
  await expect(qrOutput).toContainText('██████')
  // ANSI colours are applied as styles, not shown as literal escape text.
  await expect(qrOutput).not.toContainText('[97;40m')
  await expect(qrOutput.locator('span[style*="background-color"]').first()).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Show pairing QR' })).toBeEnabled()
})

test('finds mDNS services, connects manually and toggles TCP/IP', async () => {
  await page.getByRole('tab', { name: 'Address and mDNS' }).click()
  await expect(page.locator('main')).toContainText('adb-R58M12ABCDE-AbCdEf')
  await expect(page.locator('main')).toContainText('adb-R58M12ABCDE-PairXy')
  await expect(page.locator('main')).toContainText('LIBADBMDNS')
  await expect(page.locator('main')).toContainText('Troubleshooting')
  await expect(page.locator('main')).toContainText('running on port 5038')
  await expect(page.locator('main')).toContainText('adb cannot unpair a phone')

  await page.getByLabel('IP address').fill('192.168.1.50')
  await page.getByRole('button', { name: 'Connect', exact: true }).first().click()
  await footerContains('connected to 192.168.1.50:5555')

  await page.getByRole('button', { name: 'Enable TCP/IP' }).click()
  await footerContains('TCP/IP mode enabled on port 5555.')

  await page.getByRole('button', { name: 'Disconnect all' }).click()
  await footerContains('disconnected everything')
})

test('streams, filters, pauses and clears logcat', async () => {
  await openView('Logcat')
  await page.getByRole('button', { name: 'Start logcat' }).click()
  await expect(page.locator('main')).toContainText(/streaming/i)

  const log = page.locator('[role="log"]')
  await expect(log.locator('li').first()).toContainText('ActivityTaskManager')

  await page.getByLabel('Minimum level').selectOption('E')
  await expect(log).toContainText('FATAL EXCEPTION: main')
  await expect(log).not.toContainText('ActivityTaskManager')

  await page.getByLabel('Tag contains').fill('AndroidRuntime')
  await expect(log).toContainText('FATAL EXCEPTION: main')
  await page.getByLabel('Tag contains').fill('')
  await page.getByLabel('Minimum level').selectOption('V')

  await page.getByRole('button', { name: 'Pause view' }).click()
  await expect(page.locator('main')).toContainText('paused view')
  await page.getByRole('button', { name: 'Resume view' }).click()
  await expect(page.locator('main')).toContainText(/streaming/i)

  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Start logcat' })).toBeVisible()
  await page.getByRole('button', { name: 'Stop', exact: true }).waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(page.locator('main')).toContainText('0 matching, 0 buffered.')
})

test('opens an interactive shell, runs one-shot commands and manages snippets', async () => {
  await openView('Shell')
  await expect(page.locator('main')).toContainText(/connected/i)
  await expect(page.locator('main')).toContainText(/transport (pty|pipe)/i)

  const terminal = page.locator(`section[aria-label="adb shell for ${ADB_SERIAL}"]`)
  await terminal.click()
  await page.keyboard.type('echo hello-from-shell')
  await page.keyboard.press('Enter')
  await expect(terminal.locator('.xterm-rows')).toContainText('hello-from-shell')

  await page.getByRole('button', { name: 'New terminal tab' }).click()
  await expect(page.getByRole('tab', { name: 'Shell 2' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: 'Close terminal 2' }).click()
  await expect(page.getByRole('tab', { name: 'Shell 2' })).toHaveCount(0)

  await page.getByRole('tab', { name: 'One-shot and snippets' }).click()
  await page.locator('#oneshot-command').fill('wm size')
  await page.getByRole('button', { name: 'Run command' }).click()
  await expect(page.locator('main')).toContainText('exit 0')
  await expect(page.locator('main')).toContainText('Physical size: 1080x2400')

  await page.locator('#oneshot-command').fill('sleep 20')
  await page.getByRole('button', { name: 'Run command' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('main')).toContainText('cancelled')

  const modelSnippet = page.locator('main li', { hasText: 'Device model' })
  await modelSnippet.getByRole('button', { name: 'Run' }).click()
  await expect(page.locator('main')).toContainText('exit 0')
  await expect(page.locator('main')).toContainText('getprop ro.product.model')

  await page.locator('#snippet-name').fill('E2E snippet')
  await page.locator('#snippet-command').fill('echo snippet-ran')
  await page.getByRole('button', { name: 'Save snippet' }).click()
  await footerContains('Snippet "E2E snippet" saved.')
  await expect(page.locator('main')).toContainText('echo snippet-ran')

  await page.getByRole('button', { name: 'Delete snippet E2E snippet' }).click()
  await footerContains('Snippet deleted.')
  await expect(page.locator('main')).not.toContainText('echo snippet-ran')
})

test('builds scrcpy commands, uses list actions, saves a profile and stops a session', async () => {
  await openView('Mirror')
  const preview = page.locator('section[aria-label="scrcpy command preview"]')
  await expect(preview).toContainText(`scrcpy -s ${ADB_SERIAL}`)

  await page.getByRole('button', { name: 'Low bandwidth' }).click()
  await expect(preview).toContainText('--video-bit-rate=2M')
  await expect(preview).toContainText('--max-size=1024')
  await expect(preview).toContainText('--max-fps=30')

  await page.getByRole('button', { name: 'List apps' }).click()
  const apps = page.locator('main li', { hasText: 'com.example.notes' })
  await expect(apps).toHaveCount(1)
  await apps.getByRole('button', { name: 'Use' }).click()
  await expect(preview).toContainText('--start-app=com.example.notes')

  await page.getByRole('button', { name: 'List cameras' }).click()
  const camera = page.locator('main li', { hasText: '0' }).first()
  await camera.getByRole('button', { name: 'Use' }).click()
  await expect(preview).toContainText('--camera-id=0')
  await expect(preview).toContainText('--video-source=camera')

  await page.getByRole('button', { name: 'List camera sizes' }).click()
  const cameraSize = page.locator('main li', { hasText: '4080x3072' })
  await cameraSize.getByRole('button', { name: 'Use' }).click()
  await expect(preview).toContainText('--camera-size=4080x3072')

  await page.getByRole('button', { name: 'List encoders' }).click()
  const encoder = page.locator('main li', { hasText: 'c2.qti.avc.encoder' })
  await encoder.getByRole('button', { name: 'Use' }).click()
  await expect(preview).toContainText('--video-encoder=c2.qti.avc.encoder')

  await page.locator('#profile-name').fill('Smoke profile')
  await page.getByRole('button', { name: 'Save profile' }).click()
  await footerContains('Profile "Smoke profile" saved.')
  const profiles = page.locator('main li', { hasText: 'Smoke profile' })
  await expect(profiles).toHaveCount(1)
  await profiles.getByRole('button', { name: 'Apply' }).click()
  await expect(preview).toContainText('--start-app=com.example.notes')
  await page.getByRole('button', { name: 'Delete profile Smoke profile' }).click()
  await footerContains('Profile deleted.')
  await expect(page.locator('main')).not.toContainText('Smoke profile')

  await page.getByRole('button', { name: 'Launch scrcpy' }).click()
  await footerContains(`scrcpy launch requested for ${ADB_SERIAL}.`)
  await expect(page.locator('main')).toContainText('scrcpy fake session')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.locator('main')).toContainText('stopped')
})

test('manages fastboot variables and flashes with typed-serial confirmation', async () => {
  await openView('Fastboot')
  await expect(page.locator('main h1')).toHaveText('shiba bootloader')
  const main = page.locator('main')
  await expect(main).toContainText('shiba')
  await expect(main).toContainText('yes')

  // Typed confirmation stays disabled until the exact serial is entered.
  await page.getByRole('button', { name: 'Unlock bootloader' }).click()
  const unlockDialog = page.getByRole('dialog')
  await expect(unlockDialog).toContainText('Unlock bootloader')
  const unlockConfirm = unlockDialog.getByRole('button', { name: 'Unlock bootloader' })
  await expect(unlockConfirm).toBeDisabled()
  await unlockDialog.locator('input').fill('wrong-serial')
  await expect(unlockConfirm).toBeDisabled()
  await unlockDialog.locator('input').fill(SERIAL)
  await expect(unlockConfirm).toBeEnabled()
  await unlockConfirm.click()
  await footerContains('Unlock request sent. Confirm on the device screen if asked.')
  await expect(main).toContainText(`fastboot -s ${SERIAL} flashing unlock`)

  // Stub the native open dialog so "Choose image" picks the fixture.
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [filePath],
    })) as typeof dialog.showOpenDialog
  }, bootImageFixture)

  await page.getByRole('button', { name: 'Choose image' }).click()
  await expect(main).toContainText('boot.img')
  await expect(main).toContainText('SHA-256')
  await page.getByRole('button', { name: 'Review and flash' }).click()

  const flashDialog = page.getByRole('dialog')
  await expect(flashDialog).toContainText('Flash partition')
  await expect(flashDialog).toContainText('boot.img')
  const flashConfirm = flashDialog.getByRole('button', { name: 'Flash partition' })
  await expect(flashConfirm).toBeDisabled()
  await flashDialog.locator('input').fill(SERIAL)
  await expect(flashConfirm).toBeEnabled()
  await flashConfirm.click()
  await footerContains('Flashed boot.')
  await expect(main).toContainText("Writing 'boot' OKAY")
  await expect(main).toContainText(`fastboot -s ${SERIAL} flash boot`)

  await page.getByRole('button', { name: 'Set slot a active' }).click()
  const slotDialog = page.getByRole('dialog')
  const slotConfirm = slotDialog.getByRole('button', { name: 'Set slot a active' })
  await expect(slotConfirm).toBeDisabled()
  await slotDialog.locator('input').fill(SERIAL)
  await slotConfirm.click()
  await footerContains('Active slot set to a.')

  await page.getByRole('button', { name: 'Choose boot image' }).click()
  await page.getByRole('button', { name: 'Boot image once' }).click()
  const bootDialog = page.getByRole('dialog')
  const bootConfirm = bootDialog.getByRole('button', { name: 'Boot image once' })
  await expect(bootConfirm).toBeDisabled()
  await bootDialog.locator('input').fill(SERIAL)
  await bootConfirm.click()
  await footerContains('Boot image sent.')
})

test('saves settings, takes a screenshot, moves the adb port and restarts the server', async () => {
  await openView('Settings')
  const html = page.locator('html')
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Light', exact: true }).click()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'System', exact: true }).click()
  await expect(html).toHaveAttribute('data-theme', /light|dark/)

  const main = page.locator('main')
  await expect(main).toContainText('37.0.4-17106620')
  const scrcpyRow = main.locator('li', { hasText: 'scrcpy' }).first()
  await expect(scrcpyRow).toContainText('5.2')
  await expect(scrcpyRow).not.toContainText('github.com')

  await page.locator('#download-dir').fill(captures)
  await page.getByRole('button', { name: 'Save folder' }).click()
  await footerContains('Download folder saved.')

  await page.locator('#download-dir').fill('/dev/null/not-a-folder')
  await page.getByRole('button', { name: 'Save folder' }).click()
  await footerContains('The download folder cannot be created or written.')
  await page.locator('#download-dir').fill(captures)
  await page.getByRole('button', { name: 'Save folder' }).click()
  await footerContains('Download folder saved.')

  await page.getByRole('button', { name: 'Run diagnostics' }).click()
  const diagnostics = page.locator('ul[aria-label="Diagnostics results"]')
  await expect(diagnostics).toContainText('All 4 tools are ready')
  await expect(diagnostics).toContainText('Running on private port 5038')
  await expect(diagnostics).toContainText('mdns daemon version')
  await expect(diagnostics).toContainText('USB udev rules')
  await expect(diagnostics).toContainText('Download folder')
  await expect(diagnostics).toContainText(captures)

  await page.locator(`aside button:has-text("${ADB_SERIAL}")`).click()
  await expect(page.locator('main h1')).toHaveText('Pixel 8')
  await page.getByRole('button', { name: 'Screenshot', exact: true }).click()
  await footerContains(`Screenshot saved to ${captures}/adb-local-screenshot-${ADB_SERIAL}-`)
  const saved = readdirSync(captures).filter(
    (name) => name.startsWith(`adb-local-screenshot-${ADB_SERIAL}-`) && name.endsWith('.png'),
  )
  expect(saved.length).toBeGreaterThan(0)

  await app.evaluate(
    ({ dialog }, filePath) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [filePath],
      })) as typeof dialog.showOpenDialog
    },
    resolve(root, 'tests/e2e/fixtures/boot.img'),
  )
  await page.getByRole('button', { name: 'Install APK' }).click()
  await footerContains('APK installed.')

  await openView('Settings')
  await page.locator('#adb-port').fill('5099')
  await page.getByRole('button', { name: 'Save port' }).click()
  await footerContains('ADB server moved to port 5099.')
  await footerContains('adb running :5099')

  await page.getByRole('button', { name: 'Restart server' }).click()
  await footerContains('ADB server restarted.')

  await page.locator('#adb-port').fill('5038')
  await page.getByRole('button', { name: 'Save port' }).click()
  await footerContains('ADB server moved to port 5038.')
  await footerContains('adb running :5038')

  // Settings persisted to disk in the isolated HOME.
  const userData = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'))
  const savedSettings = JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8')) as {
    adbPort: number
    downloadDir: string
  }
  expect(savedSettings.adbPort).toBe(5038)
  expect(savedSettings.downloadDir).toBe(captures)
})
