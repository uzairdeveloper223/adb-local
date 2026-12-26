package dev.uzair.adblocal.core

/** Result of one finished child process. [error] is set when the process could not start at all. */
data class CommandResult(
  val stdout: String = "",
  val stderr: String = "",
  val exitCode: Int = -1,
  val timedOut: Boolean = false,
  val error: String? = null,
) {
  val ok: Boolean
    get() = error == null && !timedOut && exitCode == 0

  /** stdout followed by stderr, without empty blocks or trailing blank lines. */
  val combined: String
    get() =
      listOf(stdout.trim(), stderr.trim())
        .filter { it.isNotEmpty() }
        .joinToString("\n")

  val firstLine: String
    get() =
      combined.lineSequence().map { it.trim() }.firstOrNull { it.isNotEmpty() } ?: ""

  /** One-line reason for a failed process, suitable for an error note. */
  fun failureText(): String = when {
    error != null -> error
    timedOut -> "The command timed out."
    else -> firstLine.ifEmpty { "Command failed with exit code $exitCode." }
  }

  companion object {
    fun failed(message: String): CommandResult = CommandResult(error = message)
  }
}
