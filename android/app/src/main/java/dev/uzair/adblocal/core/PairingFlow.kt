package dev.uzair.adblocal.core

import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive

enum class PairStepStatus {
  PENDING,
  ACTIVE,
  DONE,
  FAILED,
  SKIPPED,
}

enum class PairingPhase {
  IDLE,
  RESOLVING,
  PAIRING,
  CONNECTING,
  CONNECTED,
  FAILED,
}

data class PairingProgress(
  val active: Boolean = false,
  val phase: PairingPhase = PairingPhase.IDLE,
  val resolveStatus: PairStepStatus = PairStepStatus.PENDING,
  val resolveDetail: String? = null,
  val pairStatus: PairStepStatus = PairStepStatus.PENDING,
  val pairDetail: String? = null,
  val connectStatus: PairStepStatus = PairStepStatus.PENDING,
  val connectDetail: String? = null,
  val message: String = "No pairing in progress.",
  val error: String? = null,
)

data class PairingInput(
  val code: String,
  val serviceName: String? = null,
  val hostPort: String? = null,
  /** Local mode connects through 127.0.0.1 instead of the LAN address mDNS advertises. */
  val loopback: Boolean = false,
)

data class PairingOutcome(
  val paired: Boolean,
  val connected: Boolean,
  val serial: String? = null,
  val message: String,
)

/**
 * Orchestrates Android wireless pairing, mirroring `src/main/pairing.ts`:
 *   1. resolve the phone's pairing service (QR service name -> mDNS host:port)
 *   2. `adb pair host:port code`
 *   3. find the connect service, `adb connect`, confirm the device appears
 * The network calls are injected so the state machine can be unit-tested without
 * a device or a real clock.
 */
class PairingWorkflow(
  private val mdns: suspend () -> List<MdnsService>,
  private val pair: suspend (hostPort: String, code: String) -> AdbOpResult,
  private val connect: suspend (hostPort: String) -> AdbOpResult,
  private val devices: suspend () -> List<AdbDevice>,
  private val sleep: suspend (ms: Long) -> Unit = { delay(it) },
  private val clock: () -> Long = { System.currentTimeMillis() },
  private val pollMs: Long = 700,
  private val resolveTimeoutMs: Long = 10_000,
  private val connectTimeoutMs: Long = 10_000,
) {
  suspend fun run(input: PairingInput, onProgress: (PairingProgress) -> Unit): PairingOutcome {
    val code = input.code.trim()
    if (code.isEmpty()) {
      return fail(PairingProgress(), onProgress, null, "Enter the pairing code shown on the phone.")
    }
    val serviceName = input.serviceName?.trim()?.takeIf { it.isNotEmpty() }
    val directHostPort = input.hostPort?.trim()?.takeIf { it.isNotEmpty() }
    if (serviceName == null && directHostPort == null) {
      return fail(
        PairingProgress(),
        onProgress,
        null,
        "Enter the phone's IP address and port, or scan its pairing QR code.",
      )
    }
    if (directHostPort != null && AdbParsers.parseHostPort(directHostPort) == null) {
      return fail(
        PairingProgress(),
        onProgress,
        null,
        "Enter the address as IP:port, for example 192.168.1.44:37000.",
      )
    }

    var progress =
      PairingProgress(
        active = true,
        phase = PairingPhase.RESOLVING,
        message =
          if (serviceName != null) "Looking for the pairing service on the local network."
          else "Pairing with $directHostPort.",
      )
    onProgress(progress)

    var address: String
    var instance: String? = null

    if (serviceName != null) {
      progress = progress.copy(resolveStatus = PairStepStatus.ACTIVE)
      onProgress(progress)
      val deadline = clock() + resolveTimeoutMs
      var pairingService: MdnsService? = null
      while (clock() < deadline) {
        currentCoroutineContext().ensureActive()
        pairingService =
          mdns().firstOrNull {
            it.kind == MdnsKind.PAIRING && it.instance.equals(serviceName, ignoreCase = true)
          }
        if (pairingService != null) break
        sleep(pollMs)
      }
      currentCoroutineContext().ensureActive()
      if (pairingService == null) {
        return fail(
          progress,
          onProgress,
          "resolve",
          "No pairing service named \"$serviceName\" was advertised. Keep the Wireless debugging pairing screen open, confirm both phones are on the same network, then try again.",
          detail = "Not advertised",
        )
      }
      address = if (input.loopback) "127.0.0.1:${pairingService.port}" else pairingService.address
      instance = pairingService.instance
      progress =
        progress.copy(
          resolveStatus = PairStepStatus.DONE,
          resolveDetail = address,
          message = "Found the pairing service at $address.",
        )
      onProgress(progress)
    } else {
      address = directHostPort as String
      progress =
        progress.copy(
          resolveStatus = PairStepStatus.SKIPPED,
          resolveDetail = "Address entered directly.",
        )
      onProgress(progress)
    }

    progress = progress.copy(phase = PairingPhase.PAIRING, pairStatus = PairStepStatus.ACTIVE, pairDetail = address, message = "Pairing with $address...")
    onProgress(progress)
    val pairResult = pair(address, code)
    currentCoroutineContext().ensureActive()
    if (!pairResult.ok) {
      return fail(
        progress,
        onProgress,
        "pair",
        pairResult.message,
        detail = "Check that the code is the six-digit code on the phone and that the pairing dialog is still open.",
      )
    }
    progress =
      progress.copy(
        pairStatus = PairStepStatus.DONE,
        pairDetail = address,
        message = "Paired. Looking for the connect service.",
      )
    onProgress(progress)
    Regex("""\[guid=([^\]]+)]""").find(pairResult.raw)?.groupValues?.get(1)?.let { guid ->
      if (instance == null) instance = guid
    }

    progress = progress.copy(phase = PairingPhase.CONNECTING, connectStatus = PairStepStatus.ACTIVE)
    onProgress(progress)
    val deadline = clock() + connectTimeoutMs
    val family = instance?.let { instanceFamily(it) }
    var lastAttemptFailed = false
    while (clock() < deadline) {
      currentCoroutineContext().ensureActive()
      val services = mdns()
      val connectServices = services.filter { it.kind == MdnsKind.CONNECT }
      val preferred =
        (if (family != null) connectServices.firstOrNull { instanceFamily(it.instance) == family } else null)
          ?: connectServices.firstOrNull { it.host == address.substringBeforeLast(':', "") }
          ?: connectServices.singleOrNull()
      if (preferred != null) {
        val target = if (input.loopback) "127.0.0.1:${preferred.port}" else preferred.address
        val connectResult = connect(target)
        currentCoroutineContext().ensureActive()
        if (connectResult.ok) {
          var device: AdbDevice? = null
          repeat(5) {
            val listed = devices()
            device = listed.firstOrNull { it.serial == target || it.serial == preferred.address }
            if (device == null) sleep(300)
          }
          val serial = device?.serial ?: target
          val done =
            progress.copy(
              active = false,
              phase = PairingPhase.CONNECTED,
              connectStatus = PairStepStatus.DONE,
              connectDetail = serial,
              message = "Connected to $serial.",
            )
          onProgress(done)
          return PairingOutcome(paired = true, connected = true, serial = serial, message = "Connected to $serial.")
        }
        lastAttemptFailed = true
      }
      sleep(pollMs)
    }
    currentCoroutineContext().ensureActive()

    if (lastAttemptFailed) {
      return fail(
        progress,
        onProgress,
        "connect",
        "The phone paired, but connecting failed. Enter the IP address and port shown on the Wireless debugging screen to connect manually.",
      )
    }
    val message =
      "Paired, but no wireless debugging connect service was found. Open the Wireless debugging screen and connect with the IP address and port it shows."
    val failedProgress =
      progress.copy(
        active = false,
        phase = PairingPhase.FAILED,
        connectStatus = PairStepStatus.FAILED,
        connectDetail = "No connect service advertised",
        message = message,
        error = message,
      )
    onProgress(failedProgress)
    return PairingOutcome(paired = true, connected = false, serial = null, message = message)
  }

  private fun instanceFamily(instance: String): String =
    instance.split('-').take(2).joinToString("-")

  private fun fail(
    progress: PairingProgress,
    onProgress: (PairingProgress) -> Unit,
    stepName: String?,
    message: String,
    detail: String? = null,
  ): PairingOutcome {
    val failed =
      when (stepName) {
        "resolve" -> progress.copy(resolveStatus = PairStepStatus.FAILED, resolveDetail = detail)
        "pair" -> progress.copy(pairStatus = PairStepStatus.FAILED, pairDetail = detail)
        "connect" -> progress.copy(connectStatus = PairStepStatus.FAILED, connectDetail = detail)
        else -> progress
      }
    val emitted = failed.copy(active = false, phase = PairingPhase.FAILED, message = message, error = message)
    onProgress(emitted)
    return PairingOutcome(paired = false, connected = false, message = message)
  }
}
