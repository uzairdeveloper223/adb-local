package dev.uzair.adblocal.remote

import android.content.Context
import android.net.wifi.WifiManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Handler
import android.os.Looper
import dev.uzair.adblocal.core.MdnsKind
import dev.uzair.adblocal.core.MdnsService
import java.util.ArrayDeque
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Discovers Android Wireless debugging services with NsdManager. `adb mdns
 * services` is the primary source in the app; this browser is the fallback
 * when adb's mDNS stack cannot see the network (common on phones).
 */
class NsdDiscovery(context: Context) {
  private val appContext = context.applicationContext
  private val nsd = appContext.getSystemService(Context.NSD_SERVICE) as NsdManager
  private val mainHandler = Handler(Looper.getMainLooper())

  private val _services = MutableStateFlow<List<MdnsService>>(emptyList())
  val services: StateFlow<List<MdnsService>> = _services.asStateFlow()

  private val found = mutableMapOf<String, MdnsService>()
  private val listeners = mutableListOf<NsdManager.DiscoveryListener>()
  private val resolveQueue = ArrayDeque<Pair<NsdServiceInfo, MdnsKind>>()
  private var resolveBusy = false
  private var started = false
  private var multicastLock: WifiManager.MulticastLock? = null

  fun start() {
    if (started) return
    started = true
    acquireMulticastLock()
    listen(PAIRING_TYPE, MdnsKind.PAIRING)
    listen(CONNECT_TYPE, MdnsKind.CONNECT)
  }

  fun stop() {
    if (!started) return
    started = false
    for (listener in listeners) {
      runCatching { nsd.stopServiceDiscovery(listener) }
    }
    listeners.clear()
    resolveQueue.clear()
    resolveBusy = false
    found.clear()
    _services.value = emptyList()
    releaseMulticastLock()
  }

  private fun acquireMulticastLock() {
    runCatching {
      val wifi = appContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
      val lock = wifi.createMulticastLock("adb-local-mdns").apply { setReferenceCounted(false) }
      lock.acquire()
      multicastLock = lock
    }
  }

  private fun releaseMulticastLock() {
    runCatching { multicastLock?.release() }
    multicastLock = null
  }

  private fun listen(serviceType: String, kind: MdnsKind) {
    val listener =
      object : NsdManager.DiscoveryListener {
        override fun onDiscoveryStarted(regType: String) = Unit

        override fun onServiceFound(serviceInfo: NsdServiceInfo) {
          mainHandler.post {
            if (!started) return@post
            resolveQueue.addLast(serviceInfo to kind)
            resolveNext()
          }
        }

        override fun onServiceLost(serviceInfo: NsdServiceInfo) {
          mainHandler.post {
            val key = serviceInfo.serviceName
            if (found.keys.any { it == key || it.startsWith("$key|") }) {
              found.entries.removeAll { it.key == key || it.key.startsWith("$key|") }
              publish()
            }
          }
        }

        override fun onDiscoveryStopped(serviceType: String) = Unit

        override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
          runCatching { nsd.stopServiceDiscovery(this) }
        }

        override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) = Unit
      }
    listeners += listener
    runCatching { nsd.discoverServices(serviceType, NsdManager.PROTOCOL_DNS_SD, listener) }
  }

  private fun resolveNext() {
    if (!started) return
    if (resolveBusy) return
    val next = resolveQueue.pollFirst() ?: return
    val (info, kind) = next
    resolveBusy = true
    @Suppress("DEPRECATION")
    try {
      nsd.resolveService(
        info,
        object : NsdManager.ResolveListener {
          override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
            mainHandler.post {
              resolveBusy = false
              resolveNext()
            }
          }

          override fun onServiceResolved(serviceInfo: NsdServiceInfo) {
            val host = serviceInfo.host?.hostAddress?.substringBefore('%')?.takeIf { it.isNotBlank() }
            val port = serviceInfo.port
            mainHandler.post {
              if (started && host != null && port in 1..65535) {
                val serviceType =
                  if (kind == MdnsKind.PAIRING) PAIRING_TYPE else CONNECT_TYPE
                val service =
                  MdnsService(
                    instance = serviceInfo.serviceName,
                    serviceType = serviceType,
                    kind = kind,
                    host = host,
                    port = port,
                  )
                found["${service.instance}|${service.address}|$kind"] = service
                publish()
              }
              resolveBusy = false
              resolveNext()
            }
          }
        },
      )
    } catch (_: IllegalArgumentException) {
      // Another resolve is still active in the framework; retry shortly.
      resolveBusy = false
      mainHandler.postDelayed({
        if (started) {
          resolveQueue.addFirst(next)
          resolveNext()
        }
      }, 400)
    } catch (_: RuntimeException) {
      resolveBusy = false
    }
  }

  private fun publish() {
    _services.value = found.values.sortedWith(compareBy({ it.kind.ordinal }, { it.instance }))
  }

  companion object {
    const val PAIRING_TYPE = "_adb-tls-pairing._tcp"
    const val CONNECT_TYPE = "_adb-tls-connect._tcp"
  }
}
