package dev.uzair.adblocal.service

import kotlinx.coroutines.flow.MutableStateFlow

/**
 * Tiny in-process signal used when the notification's Disconnect action stops
 * the session from outside the activity.
 */
object SessionBus {
  val disconnectRequests = MutableStateFlow(0)

  fun requestDisconnect() {
    disconnectRequests.value += 1
  }
}
