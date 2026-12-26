package dev.uzair.adblocal.core

import android.content.Context
import java.io.File

/**
 * Paths and environment for the bundled adb binary. adb is shipped as
 * jniLibs/arm64-v8a/libadb.so, so Android extracts it into the app's
 * executable nativeLibraryDir. HOME and TMPDIR point at app-private storage,
 * which keeps the generated adb keys under app control.
 */
class AdbEnvironment(context: Context, val serverPort: Int = DEFAULT_SERVER_PORT) {
  private val appContext = context.applicationContext

  val nativeLibDir: File = File(appContext.applicationInfo.nativeLibraryDir)
  val adbBinary: File = File(nativeLibDir, "libadb.so")
  val homeDir: File = File(appContext.filesDir, "adb-home")
  val tmpDir: File = File(appContext.cacheDir, "adb-tmp")
  val scrcpyServerAsset: String = "scrcpy-server"

  val binaryPresent: Boolean
    get() = adbBinary.isFile

  fun ensureDirectories() {
    homeDir.mkdirs()
    tmpDir.mkdirs()
  }

  fun environment(extra: Map<String, String> = emptyMap()): Map<String, String> =
    buildMap {
      put("HOME", homeDir.absolutePath)
      put("TMPDIR", tmpDir.absolutePath)
      put("ANDROID_ADB_SERVER_PORT", serverPort.toString())
      put("LD_LIBRARY_PATH", nativeLibDir.absolutePath)
      put("PATH", "${nativeLibDir.absolutePath}:/system/bin:/system/xbin")
      putAll(extra)
    }

  /** Removes the adb key pair; the next server start generates a fresh one. */
  fun resetKeys() {
    homeDir.deleteRecursively()
    tmpDir.deleteRecursively()
    ensureDirectories()
  }

  companion object {
    /** A private port keeps the app's adb server away from any other adb on the device. */
    const val DEFAULT_SERVER_PORT = 5038
  }
}
