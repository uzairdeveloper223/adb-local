import type { Device } from '@shared/types'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/main/adb', () => ({
  listAdbDevices: vi.fn(),
  serverStatus: vi.fn(),
}))
vi.mock('../../src/main/binaries', () => ({
  getBinaryPaths: vi.fn(() => ({
    adb: '/fake/adb',
    fastboot: '/fake/fastboot',
    scrcpy: '/fake/scrcpy',
    scrcpyServer: '/fake/scrcpy-server',
  })),
  getRuntimeStatus: vi.fn(async () => ({
    binaries: [],
    binDir: '/fake',
    binSource: 'env',
    adbPort: 5038,
  })),
  isExecutable: vi.fn(() => true),
}))
vi.mock('../../src/main/fastboot', () => ({
  listFastbootDevices: vi.fn(async () => []),
}))

import { listAdbDevices, serverStatus } from '../../src/main/adb'
import { SnapshotService } from '../../src/main/snapshot'

const device = (serial: string): Device => ({
  serial,
  state: 'device',
  rawState: 'device',
  transport: 'usb',
})

const mockedList = vi.mocked(listAdbDevices)
const mockedServer = vi.mocked(serverStatus)

describe('SnapshotService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedServer.mockResolvedValue({ running: true, port: 5038, mdnsAvailable: true })
  })

  it('resolves queued refreshes with the follow-up snapshot, not the stale one', async () => {
    let releaseFirst: (devices: Device[]) => void = () => undefined
    mockedList
      .mockImplementationOnce(
        () =>
          new Promise<Device[]>((resolve) => {
            releaseFirst = resolve
          }),
      )
      .mockResolvedValueOnce([device('SECOND')])

    const service = new SnapshotService(() => 5038)
    const first = service.refresh()
    const second = service.refresh()

    let secondDone = false
    void second.then(() => {
      secondDone = true
    })
    await Promise.resolve()
    expect(secondDone).toBe(false)

    releaseFirst([device('FIRST')])
    const [firstSnapshot, secondSnapshot] = await Promise.all([first, second])

    expect(firstSnapshot.adb.map((d) => d.serial)).toEqual(['SECOND'])
    expect(secondSnapshot.adb.map((d) => d.serial)).toEqual(['SECOND'])
  })
})
