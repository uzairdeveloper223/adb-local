package dev.uzair.adblocal.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import dev.uzair.adblocal.MainActivity
import dev.uzair.adblocal.R
import dev.uzair.adblocal.core.AdbClient
import dev.uzair.adblocal.core.AdbEnvironment
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Keeps the app process alive, and with it the private adb server, while a
 * Local or Remote session is connected. Android 14+ requires the specialUse
 * foreground service type declared in the manifest.
 */
class AdbSessionService : Service() {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    val manager = getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL_ID) == null) {
      val channel =
        NotificationChannel(CHANNEL_ID, "Connected session", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Keeps the local ADB session running while the app is in the background."
          setShowBadge(false)
        }
      manager.createNotificationChannel(channel)
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_DISCONNECT -> {
        SessionBus.requestDisconnect()
        scope.launch {
          runCatching { AdbClient(AdbEnvironment(applicationContext)).killServer() }
          stopForeground(STOP_FOREGROUND_REMOVE)
          stopSelf()
        }
        return START_NOT_STICKY
      }
      else -> {
        val serial = intent?.getStringExtra(EXTRA_SERIAL)?.takeIf { it.isNotBlank() }
        val notification = buildNotification(serial)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
          startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
          startForeground(NOTIFICATION_ID, notification)
        }
      }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    scope.cancel()
    super.onDestroy()
  }

  private fun buildNotification(serial: String?): Notification {
    val openIntent =
      PendingIntent.getActivity(
        this,
        0,
        Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    val disconnectIntent =
      PendingIntent.getService(
        this,
        1,
        Intent(this, AdbSessionService::class.java).setAction(ACTION_DISCONNECT),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_stat_mark)
      .setContentTitle(if (serial != null) "ADB session active" else "ADB Local is running")
      .setContentText(serial ?: "The private ADB server is running on port ${AdbEnvironment.DEFAULT_SERVER_PORT}.")
      .setContentIntent(openIntent)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .addAction(0, "Disconnect", disconnectIntent)
      .build()
  }

  companion object {
    private const val CHANNEL_ID = "adb-session"
    private const val NOTIFICATION_ID = 4101
    private const val EXTRA_SERIAL = "serial"
    const val ACTION_DISCONNECT = "dev.uzair.adblocal.action.DISCONNECT_SESSION"

    fun start(context: Context, serial: String?) {
      val intent =
        Intent(context, AdbSessionService::class.java)
          .putExtra(EXTRA_SERIAL, serial)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, AdbSessionService::class.java))
    }
  }
}
