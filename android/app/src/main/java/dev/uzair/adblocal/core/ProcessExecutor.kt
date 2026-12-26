package dev.uzair.adblocal.core

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** A child process that stays alive while the app reads its streams. */
interface RunningProcess {
  val stdout: InputStream
  val stderr: InputStream
  val stdin: OutputStream

  fun isAlive(): Boolean

  fun waitFor(): Int

  fun destroy()
}

/** Runs executables with an explicit argument vector and environment. Never uses a shell. */
interface ProcessExecutor {
  /** Runs to completion, capturing stdout and stderr, and kills the process after [timeoutMs]. */
  fun run(
    command: List<String>,
    environment: Map<String, String>,
    timeoutMs: Long,
  ): CommandResult

  /** Starts a process and returns immediately. The caller owns its streams and must destroy it. */
  fun start(command: List<String>, environment: Map<String, String>): RunningProcess
}

class AndroidProcessExecutor : ProcessExecutor {
  override fun run(
    command: List<String>,
    environment: Map<String, String>,
    timeoutMs: Long,
  ): CommandResult {
    val process =
      try {
        startProcess(command, environment)
      } catch (e: IOException) {
        return CommandResult.failed("Could not run ${File(command.first()).name}: ${e.message ?: "unknown error"}")
      } catch (e: SecurityException) {
        return CommandResult.failed("Not allowed to run ${File(command.first()).name}: ${e.message ?: "permission denied"}")
      }

    val out = CappedBuffer()
    val err = CappedBuffer()
    val outThread = pump(process.inputStream, out)
    val errThread = pump(process.errorStream, err)

    var timedOut = false
    val finished =
      try {
        process.waitFor(timeoutMs, TimeUnit.MILLISECONDS)
      } catch (e: InterruptedException) {
        Thread.currentThread().interrupt()
        true
      }
    if (!finished) {
      timedOut = true
      process.destroyForcibly()
      try {
        process.waitFor(2, TimeUnit.SECONDS)
      } catch (_: InterruptedException) {
        Thread.currentThread().interrupt()
      }
    }
    joinQuietly(outThread)
    joinQuietly(errThread)

    val exitCode =
      if (timedOut || process.isAlive) {
        -1
      } else {
        try {
          process.exitValue()
        } catch (_: IllegalThreadStateException) {
          -1
        }
      }

    val stdout = out.text(process.inputStream, outThread)
    val stderr = err.text(process.errorStream, errThread)
    val suffix = if (out.truncated || err.truncated) "\n[output truncated]" else ""
    return CommandResult(
      stdout = stdout + if (out.truncated) suffix else "",
      stderr = stderr + if (err.truncated) suffix else "",
      exitCode = exitCode,
      timedOut = timedOut,
    )
  }

  override fun start(command: List<String>, environment: Map<String, String>): RunningProcess {
    val process = startProcess(command, environment)
    return object : RunningProcess {
      override val stdout: InputStream = process.inputStream
      override val stderr: InputStream = process.errorStream
      override val stdin: OutputStream = process.outputStream

      override fun isAlive(): Boolean = process.isAlive

      override fun waitFor(): Int = process.waitFor()

      override fun destroy() {
        process.destroy()
        if (process.isAlive) {
          process.destroyForcibly()
        }
      }
    }
  }

  private fun startProcess(command: List<String>, environment: Map<String, String>): Process {
    val builder = ProcessBuilder(command)
    builder.environment().putAll(environment)
    return builder.start()
  }
}

private class CappedBuffer {
  private val bytes = ByteArrayOutputStream()
  var truncated: Boolean = false
    private set

  @Synchronized
  fun write(buffer: ByteArray, offset: Int, length: Int) {
    val room = LIMIT - bytes.size()
    if (room <= 0) {
      truncated = true
      return
    }
    val count = minOf(room, length)
    bytes.write(buffer, offset, count)
    if (count < length) truncated = true
  }

  @Synchronized
  fun text(): String = bytes.toString(Charsets.UTF_8.name())
}

private fun pump(stream: InputStream, buffer: CappedBuffer): Thread =
  thread(isDaemon = true, name = "adb-local-reader") {
    try {
      stream.use {
        val chunk = ByteArray(8192)
        while (true) {
          val read = it.read(chunk)
          if (read < 0) break
          buffer.write(chunk, 0, read)
        }
      }
    } catch (_: IOException) {
      // The process was killed or closed the stream; whatever arrived is kept.
    }
  }

private fun joinQuietly(thread: Thread) {
  try {
    thread.join(1500)
  } catch (_: InterruptedException) {
    Thread.currentThread().interrupt()
  }
}

private fun CappedBuffer.text(stream: InputStream, reader: Thread): String {
  if (reader.isAlive) {
    try {
      stream.close()
    } catch (_: IOException) {
      // Closing the pipe only encourages a blocked reader to stop.
    }
    joinQuietly(reader)
  }
  return text()
}

private const val LIMIT = 2 * 1024 * 1024
