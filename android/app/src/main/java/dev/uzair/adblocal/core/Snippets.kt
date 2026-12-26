package dev.uzair.adblocal.core

import android.content.Context
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

data class Snippet(
  val id: String,
  val name: String,
  val command: String,
  val builtIn: Boolean = false,
)

object BuiltInSnippets {
  val all: List<Snippet> =
    listOf(
      Snippet("builtin:model", "Device model", "getprop ro.product.model", builtIn = true),
      Snippet(
        "builtin:battery",
        "Battery status",
        """dumpsys battery | grep -E "level|status|temperature"""",
        builtIn = true,
      ),
      Snippet("builtin:storage", "Storage /data", "df -h /data", builtIn = true),
      Snippet("builtin:packages", "Third-party packages", "pm list packages -3", builtIn = true),
      Snippet("builtin:display", "Display size", "wm size", builtIn = true),
      Snippet(
        "builtin:activity",
        "Foreground activity",
        """dumpsys activity activities | grep -E "ResumedActivity"""",
        builtIn = true,
      ),
      Snippet("builtin:wifi", "Wi-Fi address", "ip -f inet addr show wlan0", builtIn = true),
      Snippet("builtin:uptime", "Uptime", "uptime", builtIn = true),
    )
}

/** Custom snippets live in app-private SharedPreferences as a small JSON array. */
class SnippetStore(context: Context) {
  private val prefs = context.applicationContext.getSharedPreferences("snippets", Context.MODE_PRIVATE)

  fun custom(): List<Snippet> {
    val raw = prefs.getString(KEY, "[]") ?: "[]"
    return try {
      val array = JSONArray(raw)
      (0 until array.length()).mapNotNull { index ->
        val item = array.optJSONObject(index) ?: return@mapNotNull null
        val id = item.optString("id")
        val name = item.optString("name")
        val command = item.optString("command")
        if (id.isEmpty() || name.isEmpty() || command.isEmpty()) null
        else Snippet(id = id, name = name, command = command, builtIn = false)
      }
    } catch (_: Exception) {
      emptyList()
    }
  }

  fun all(): List<Snippet> = BuiltInSnippets.all + custom()

  fun add(name: String, command: String): Snippet? {
    val trimmedName = name.trim()
    val trimmedCommand = command.trim()
    if (trimmedName.isEmpty() || trimmedCommand.isEmpty()) return null
    val snippet = Snippet(UUID.randomUUID().toString(), trimmedName, trimmedCommand)
    save(custom() + snippet)
    return snippet
  }

  fun remove(id: String) {
    save(custom().filterNot { it.id == id })
  }

  private fun save(snippets: List<Snippet>) {
    val array = JSONArray()
    for (snippet in snippets) {
      array.put(
        JSONObject()
          .put("id", snippet.id)
          .put("name", snippet.name)
          .put("command", snippet.command),
      )
    }
    prefs.edit().putString(KEY, array.toString()).apply()
  }

  companion object {
    private const val KEY = "custom"
  }
}
