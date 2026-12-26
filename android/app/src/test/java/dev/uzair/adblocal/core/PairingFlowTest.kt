package dev.uzair.adblocal.core

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PairingFlowTest {
  private val pairingService =
    MdnsService("adb-PHONE-abc", "_adb-tls-pairing._tcp", MdnsKind.PAIRING, "192.168.1.44", 37000)
  private val connectService =
    MdnsService("adb-PHONE-def", "_adb-tls-connect._tcp", MdnsKind.CONNECT, "192.168.1.44", 37001)

  private fun workflow(
    mdns: suspend () -> List<MdnsService>,
    pair: suspend (String, String) -> AdbOpResult,
    connect: suspend (String) -> AdbOpResult,
    devices: suspend () -> List<AdbDevice> = { emptyList() },
    now: () -> Long = { 0L },
    sleep: suspend (Long) -> Unit = {},
  ) = PairingWorkflow(
    mdns = mdns,
    pair = pair,
    connect = connect,
    devices = devices,
    sleep = { sleep(it) },
    clock = now,
    pollMs = 10,
    resolveTimeoutMs = 100,
    connectTimeoutMs = 100,
  )

  @Test
  fun resolvesQrServicePairsAndConnects() = runBlocking {
    var now = 0L
    val progress = mutableListOf<PairingProgress>()
    val captured = mutableListOf<String>()
    val flow =
      workflow(
        mdns = { listOf(pairingService, connectService) },
        pair = { address, code ->
          captured += "pair $address $code"
          AdbOpResult(true, "Paired", "Successfully paired to $address [guid=adb-PHONE-abc]")
        },
        connect = { address ->
          captured += "connect $address"
          AdbOpResult(true, "connected")
        },
        devices = { listOf(AdbDevice("192.168.1.44:37001", DeviceState.READY, "device", Transport.TCP)) },
        now = { now },
        sleep = { now += it },
      )

    val outcome = flow.run(PairingInput(code = "123456", serviceName = "adb-PHONE-abc")) { progress += it }

    assertTrue(outcome.paired)
    assertTrue(outcome.connected)
    assertEquals("192.168.1.44:37001", outcome.serial)
    assertEquals(listOf("pair 192.168.1.44:37000 123456", "connect 192.168.1.44:37001"), captured)
    assertEquals(PairingPhase.CONNECTED, progress.last().phase)
    assertEquals(PairStepStatus.DONE, progress.last().pairStatus)
    assertEquals(PairStepStatus.DONE, progress.last().connectStatus)
  }

  @Test
  fun reportsWrongPairingCode() = runBlocking {
    val progress = mutableListOf<PairingProgress>()
    val flow =
      workflow(
        mdns = { emptyList() },
        pair = { _, _ -> AdbOpResult(false, "Failed: Wrong password or connection was dropped.") },
        connect = { AdbOpResult(false, "unused") },
      )
    val outcome = flow.run(PairingInput(code = "000000", hostPort = "192.168.1.44:37000")) { progress += it }
    assertFalse(outcome.paired)
    assertFalse(outcome.connected)
    assertTrue(outcome.message.contains("Wrong password"))
    assertEquals(PairingPhase.FAILED, progress.last().phase)
    assertEquals(PairStepStatus.FAILED, progress.last().pairStatus)
    assertEquals(PairStepStatus.SKIPPED, progress.last().resolveStatus)
  }

  @Test
  fun localModeUsesLoopbackConnectTarget() = runBlocking {
    var connectTarget: String? = null
    val flow =
      workflow(
        mdns = { listOf(connectService) },
        pair = { _, _ -> AdbOpResult(true, "paired", "Successfully paired to 127.0.0.1:40000") },
        connect = { address ->
          connectTarget = address
          AdbOpResult(true, "connected")
        },
        devices = { listOf(AdbDevice("127.0.0.1:37001", DeviceState.READY, "device", Transport.TCP)) },
      )
    val outcome =
      flow.run(PairingInput(code = "123456", hostPort = "127.0.0.1:40000", loopback = true)) {}
    assertTrue(outcome.connected)
    assertEquals("127.0.0.1:37001", connectTarget)
    assertEquals("127.0.0.1:37001", outcome.serial)
  }

  @Test
  fun localModePairsWithOwnServiceOverLoopback() = runBlocking {
    val captured = mutableListOf<String>()
    val flow =
      workflow(
        mdns = { listOf(pairingService, connectService) },
        pair = { address, code ->
          captured += "pair $address $code"
          AdbOpResult(true, "paired", "Successfully paired to $address [guid=adb-PHONE-abc]")
        },
        connect = { address ->
          captured += "connect $address"
          AdbOpResult(true, "connected")
        },
        devices = { listOf(AdbDevice("127.0.0.1:37001", DeviceState.READY, "device", Transport.TCP)) },
      )
    val outcome = flow.run(PairingInput(code = "123456", serviceName = "adb-PHONE-abc", loopback = true)) {}
    assertTrue(outcome.connected)
    assertEquals(
      listOf("pair 127.0.0.1:37000 123456", "connect 127.0.0.1:37001"),
      captured,
    )
  }

  @Test
  fun pairedWithoutConnectServiceIsNotAFailure() = runBlocking {
    var now = 0L
    val flow =
      workflow(
        mdns = { emptyList() },
        pair = { _, _ -> AdbOpResult(true, "paired") },
        connect = { AdbOpResult(false, "unused") },
        now = { now },
        sleep = { now += it },
      )
    val outcome = flow.run(PairingInput(code = "123456", hostPort = "127.0.0.1:40000", loopback = true)) {}
    assertTrue(outcome.paired)
    assertFalse(outcome.connected)
    assertNotNull(outcome.message)
  }

  @Test
  fun validatesInputBeforeCallingAdb() = runBlocking {
    var called = false
    val flow =
      workflow(
        mdns = { called = true; emptyList() },
        pair = { _, _ -> called = true; AdbOpResult(true, "x") },
        connect = { called = true; AdbOpResult(true, "x") },
      )
    assertFalse(flow.run(PairingInput(code = "", hostPort = "192.168.1.44:37000")) {}.paired)
    assertFalse(flow.run(PairingInput(code = "123456", hostPort = "not-an-address")) {}.paired)
    assertFalse(flow.run(PairingInput(code = "123456")) {}.paired)
    assertFalse(called)
  }
}
