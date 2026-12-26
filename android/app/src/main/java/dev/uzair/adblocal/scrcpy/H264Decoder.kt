package dev.uzair.adblocal.scrcpy

import android.media.MediaCodec
import android.media.MediaFormat
import android.os.SystemClock
import android.view.Surface
import java.io.ByteArrayOutputStream

/**
 * Decodes the H.264 stream from scrcpy-server straight into a Surface.
 *
 * The server sends an Annex-B SPS/PPS packet before frames; that packet
 * becomes MediaFormat csd-0/csd-1, which is the most widely supported way to
 * configure Android decoders. A new session packet (rotation/resize) drops the
 * decoder and waits for the next config packet to rebuild it at the new size.
 * All methods are called from the video reader thread only, except [release].
 */
class H264Decoder(private val surface: Surface) {
  private var codec: MediaCodec? = null
  private var width = 0
  private var height = 0
  private val bufferInfo = MediaCodec.BufferInfo()

  @Synchronized
  fun setDimensions(newWidth: Int, newHeight: Int) {
    if (width == newWidth && height == newHeight) return
    releaseCodec()
    width = newWidth
    height = newHeight
  }

  @Synchronized
  fun submit(data: ByteArray, ptsUs: Long, config: Boolean) {
    if (config) {
      startWithConfig(data)
    } else {
      queueFrame(data, ptsUs)
    }
  }

  private fun startWithConfig(data: ByteArray) {
    if (width <= 0 || height <= 0) {
      throw IllegalStateException("Received a codec config before the video size was known.")
    }
    releaseCodec()
    val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height)
    val csd = splitAnnexB(data)
    format.setByteBuffer("csd-0", csd.sps ?: java.nio.ByteBuffer.wrap(data))
    if (csd.pps != null) {
      format.setByteBuffer("csd-1", csd.pps)
    }
    val newCodec = MediaCodec.createDecoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
    try {
      newCodec.configure(format, surface, null, 0)
      newCodec.start()
    } catch (e: Exception) {
      runCatching { newCodec.release() }
      throw IllegalStateException("Could not start the H.264 decoder: ${e.message ?: "unknown error"}", e)
    }
    codec = newCodec
  }

  private fun queueFrame(data: ByteArray, ptsUs: Long) {
    val c = codec ?: return
    var index = -1
    val deadline = SystemClock.uptimeMillis() + 1_000
    while (index < 0) {
      drain(c)
      index = c.dequeueInputBuffer(10_000)
      if (index < 0 && SystemClock.uptimeMillis() > deadline) return
    }
    val buffer = c.getInputBuffer(index) ?: return
    if (data.size > buffer.remaining()) return
    buffer.clear()
    buffer.put(data)
    c.queueInputBuffer(index, 0, data.size, ptsUs, 0)
    drain(c)
  }

  private fun drain(c: MediaCodec) {
    while (true) {
      val outIndex =
        try {
          c.dequeueOutputBuffer(bufferInfo, 0)
        } catch (_: IllegalStateException) {
          return
        }
      when {
        outIndex == MediaCodec.INFO_TRY_AGAIN_LATER -> return
        outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> continue
        outIndex >= 0 -> {
          val render = bufferInfo.size > 0 && (bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0
          c.releaseOutputBuffer(outIndex, render)
        }
      }
    }
  }

  @Synchronized
  fun release() {
    releaseCodec()
    width = 0
    height = 0
  }

  private fun releaseCodec() {
    val c = codec ?: return
    codec = null
    runCatching { c.stop() }
    runCatching { c.release() }
  }

  private class CsdBuffers(val sps: java.nio.ByteBuffer?, val pps: java.nio.ByteBuffer?)

  /** Splits an Annex-B config packet into SPS (type 7) and PPS (type 8) buffers. */
  private fun splitAnnexB(data: ByteArray): CsdBuffers {
    val units = mutableListOf<ByteArray>()
    var index = 0
    var currentStart = -1
    while (index < data.size - 2) {
      val three = data[index].toInt() == 0 && data[index + 1].toInt() == 0 && data[index + 2].toInt() == 1
      val four =
        index < data.size - 3 &&
          data[index].toInt() == 0 &&
          data[index + 1].toInt() == 0 &&
          data[index + 2].toInt() == 0 &&
          data[index + 3].toInt() == 1
      if (three || four) {
        if (currentStart >= 0) {
          units += data.copyOfRange(currentStart, index)
        }
        index += if (four) 4 else 3
        currentStart = index
        continue
      }
      index += 1
    }
    if (currentStart >= 0 && currentStart < data.size) {
      units += data.copyOfRange(currentStart, data.size)
    }
    if (units.isEmpty()) return CsdBuffers(null, null)
    val sps = ByteArrayOutputStream()
    val pps = ByteArrayOutputStream()
    var sawSps = false
    var sawPps = false
    for (unit in units) {
      if (unit.isEmpty()) continue
      val type = unit[0].toInt() and 0x1F
      if (type == 7) {
        sps.write(START_CODE)
        sps.write(unit)
        sawSps = true
      } else if (type == 8) {
        pps.write(START_CODE)
        pps.write(unit)
        sawPps = true
      }
    }
    return CsdBuffers(
      sps = if (sawSps) java.nio.ByteBuffer.wrap(sps.toByteArray()) else null,
      pps = if (sawPps) java.nio.ByteBuffer.wrap(pps.toByteArray()) else null,
    )
  }

  companion object {
    private val START_CODE = byteArrayOf(0, 0, 0, 1)
  }
}
