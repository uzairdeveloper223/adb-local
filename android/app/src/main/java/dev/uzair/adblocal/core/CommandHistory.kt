package dev.uzair.adblocal.core

import android.content.Context
import org.json.JSONArray

/** Recent shell commands, newest first, stored in app-private SharedPreferences. */
class CommandHistory(context: Context, private val limit: Int = 50) {
  private val prefs = context.applicationContext.getSharedPreferences("shell-history", Context.MODE_PRIVATE)

  fun recent(): List<String> {
    val raw = prefs.getString(KEY, "[]") ?: "[]"
    return try {
      val array = JSONArray(raw)
      (0 until array.length()).mapNotNull { index ->
        array.optString(index).takeIf { it.isNotBlank() }
      }
    } catch (_: Exception) {
      emptyList()
    }
  }

  fun record(command: String) {
    val trimmed = command.trim()
    if (trimmed.isEmpty()) return
    val next = (listOf(trimmed) + recent().filterNot { it == trimmed }).take(limit)
    save(next)
  }

  fun clear() {
    save(emptyList())
  }

  private fun save(commands: List<String>) {
    val array = JSONArray()
    for (command in commands) array.put(command)
    prefs.edit().putString(KEY, array.toString()).apply()
  }

  companion object {
    private const val KEY = "recent"
  }
}
