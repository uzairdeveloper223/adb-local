package dev.uzair.adblocal.scrcpy

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The scrcpy 5.2 wire protocol, implemented from upstream doc/develop.md and
 * the server sources at tag v5.2. It is an internal protocol: this client and
 * the bundled scrcpy-server asset must always be updated together.
 */
object ScrcpyProtocol {
  const val VERSION = "5.2"
  const val DEVICE_NAME_FIELD_LENGTH = 64
  const val HEADER_LENGTH = 12

  const val PACKET_FLAG_SESSION = 1L shl 63
  const val PACKET_FLAG_CONFIG = 1L shl 62
  const val PACKET_FLAG_KEY_FRAME = 1L shl 61
  const val PTS_MASK = (1L shl 61) - 1

  /** Four ASCII bytes "h264". */
  const val CODEC_H264 = 0x68323634

  /** Upper bound for one encoded packet; anything larger is treated as a corrupt stream. */
  const val MAX_PACKET_SIZE = 64 * 1024 * 1024

  sealed interface VideoHeader {
    data class Session(val width: Int, val height: Int, val clientResized: Boolean) : VideoHeader

    data class Media(
      val pts: Long,
      val config: Boolean,
      val keyFrame: Boolean,
      val size: Int,
    ) : VideoHeader
  }

  class ProtocolException(message: String) : Exception(message)

  /** Decode the 4-byte codec id at the start of the video stream. */
  fun parseCodecId(header: ByteArray): String {
    if (header.size < 4) throw ProtocolException("Codec header is shorter than 4 bytes.")
    return String(header, 0, 4, Charsets.US_ASCII)
  }

  /** Decode the 64-byte zero-padded device name sent at the start of the first socket. */
  fun parseDeviceName(header: ByteArray): String {
    if (header.size < DEVICE_NAME_FIELD_LENGTH) {
      throw ProtocolException("Device name field must be $DEVICE_NAME_FIELD_LENGTH bytes, got ${header.size}.")
    }
    val end = header.indexOfFirst { it == 0.toByte() }.let { if (it < 0) DEVICE_NAME_FIELD_LENGTH else it }
    return String(header, 0, end, Charsets.UTF_8)
  }

  /**
   * Parse the 12-byte header that precedes every video session or media
   * packet. The most significant bit of byte 0 distinguishes them.
   */
  fun parseVideoHeader(header: ByteArray): VideoHeader {
    if (header.size != HEADER_LENGTH) {
      throw ProtocolException("Video header must be 12 bytes, got ${header.size}.")
    }
    val buffer = ByteBuffer.wrap(header).order(ByteOrder.BIG_ENDIAN)
    val firstByte = header[0].toInt() and 0xFF
    if (firstByte and 0x80 != 0) {
      val flags = buffer.int
      val width = buffer.int
      val height = buffer.int
      if (width <= 0 || height <= 0) {
        throw ProtocolException("Session packet has invalid size ${width}x$height.")
      }
      return VideoHeader.Session(width = width, height = height, clientResized = (flags and 1) != 0)
    }
    val ptsAndFlags = buffer.long
    val size = buffer.int
    if (size <= 0 || size > MAX_PACKET_SIZE) {
      throw ProtocolException("Media packet has invalid size $size.")
    }
    val config = (ptsAndFlags and PACKET_FLAG_CONFIG) != 0L
    val keyFrame = (ptsAndFlags and PACKET_FLAG_KEY_FRAME) != 0L
    val pts = if (config) 0L else ptsAndFlags and PTS_MASK
    return VideoHeader.Media(pts = pts, config = config, keyFrame = keyFrame, size = size)
  }

  /**
   * Map a touch position on a SurfaceView to the video frame coordinate
   * space. The frame is scaled to fit inside the view (letterboxed) and the
   * result is clamped to the frame edges, matching scrcpy's own touch mapping.
   */
  fun mapTouchToFrame(
    viewX: Float,
    viewY: Float,
    viewWidth: Int,
    viewHeight: Int,
    frameWidth: Int,
    frameHeight: Int,
  ): Pair<Int, Int>? {
    if (viewWidth <= 0 || viewHeight <= 0 || frameWidth <= 0 || frameHeight <= 0) return null
    val scale = min(viewWidth.toFloat() / frameWidth, viewHeight.toFloat() / frameHeight)
    val renderedWidth = frameWidth * scale
    val renderedHeight = frameHeight * scale
    val offsetX = (viewWidth - renderedWidth) / 2f
    val offsetY = (viewHeight - renderedHeight) / 2f
    val x = ((viewX - offsetX) / scale).roundToInt().coerceIn(0, frameWidth - 1)
    val y = ((viewY - offsetY) / scale).roundToInt().coerceIn(0, frameHeight - 1)
    return x to y
  }
}

/**
 * Client-to-device control messages. Offsets and widths follow
 * scrcpy's ControlMessageReader at tag v5.2. All integers are big-endian.
 */
object ScrcpyControls {
  const val TYPE_INJECT_KEYCODE = 0
  const val TYPE_INJECT_TEXT = 1
  const val TYPE_INJECT_TOUCH_EVENT = 2
  const val TYPE_INJECT_SCROLL_EVENT = 3
  const val TYPE_BACK_OR_SCREEN_ON = 4
  const val TYPE_EXPAND_NOTIFICATION_PANEL = 5
  const val TYPE_EXPAND_SETTINGS_PANEL = 6
  const val TYPE_COLLAPSE_PANELS = 7
  const val TYPE_SET_DISPLAY_POWER = 10
  const val TYPE_ROTATE_DEVICE = 11

  /** Android MotionEvent actions used by touch injection. */
  const val ACTION_DOWN = 0
  const val ACTION_UP = 1
  const val ACTION_MOVE = 2
  const val ACTION_CANCEL = 3
  const val ACTION_POINTER_DOWN = 5
  const val ACTION_POINTER_UP = 6

  /** Android KeyEvent actions. */
  const val KEY_ACTION_DOWN = 0
  const val KEY_ACTION_UP = 1

  const val INJECT_TEXT_MAX_LENGTH = 300

  /** [type:u8][action:u8][keycode:i32][repeat:i32][metaState:i32] */
  fun keycode(action: Int, keycode: Int, repeat: Int = 0, metaState: Int = 0): ByteArray {
    val buffer = ByteBuffer.allocate(14).order(ByteOrder.BIG_ENDIAN)
    buffer.put(TYPE_INJECT_KEYCODE.toByte())
    buffer.put((action and 0xFF).toByte())
    buffer.putInt(keycode)
    buffer.putInt(repeat)
    buffer.putInt(metaState)
    return buffer.array()
  }

  /** [type:u8][length:u32][utf8 bytes], truncated to 300 bytes without splitting a code point. */
  fun text(value: String): ByteArray {
    val bytes = truncateUtf8(value, INJECT_TEXT_MAX_LENGTH)
    val buffer = ByteBuffer.allocate(5 + bytes.size).order(ByteOrder.BIG_ENDIAN)
    buffer.put(TYPE_INJECT_TEXT.toByte())
    buffer.putInt(bytes.size)
    buffer.put(bytes)
    return buffer.array()
  }

  /**
   * 32 bytes: [type:u8][action:u8][pointerId:i64][x:i32][y:i32]
   * [screenWidth:u16][screenHeight:u16][pressure:u16 fixed point]
   * [actionButton:i32][buttons:i32]. Coordinates are in video frame pixels.
   */
  fun touch(
    action: Int,
    pointerId: Long,
    x: Int,
    y: Int,
    screenWidth: Int,
    screenHeight: Int,
    pressure: Float,
    actionButton: Int = 0,
    buttons: Int = 0,
  ): ByteArray {
    val buffer = ByteBuffer.allocate(32).order(ByteOrder.BIG_ENDIAN)
    buffer.put(TYPE_INJECT_TOUCH_EVENT.toByte())
    buffer.put((action and 0xFF).toByte())
    buffer.putLong(pointerId)
    buffer.putInt(x)
    buffer.putInt(y)
    buffer.putShort(screenWidth.coerceIn(0, 0xFFFF).toShort())
    buffer.putShort(screenHeight.coerceIn(0, 0xFFFF).toShort())
    buffer.putShort(floatToU16Fixed(pressure).toShort())
    buffer.putInt(actionButton)
    buffer.putInt(buttons)
    return buffer.array()
  }

  /**
   * 21 bytes: [type:u8][x:i32][y:i32][screenWidth:u16][screenHeight:u16]
   * [hScroll:i16 fixed point][vScroll:i16 fixed point][buttons:i32].
   * Scroll values are in [-1, 1] (positive scrolls down / right).
   */
  fun scroll(
    x: Int,
    y: Int,
    screenWidth: Int,
    screenHeight: Int,
    hScroll: Float,
    vScroll: Float,
    buttons: Int = 0,
  ): ByteArray {
    val buffer = ByteBuffer.allocate(21).order(ByteOrder.BIG_ENDIAN)
    buffer.put(TYPE_INJECT_SCROLL_EVENT.toByte())
    buffer.putInt(x)
    buffer.putInt(y)
    buffer.putShort(screenWidth.coerceIn(0, 0xFFFF).toShort())
    buffer.putShort(screenHeight.coerceIn(0, 0xFFFF).toShort())
    buffer.putShort(floatToI16Fixed(hScroll).toShort())
    buffer.putShort(floatToI16Fixed(vScroll).toShort())
    buffer.putInt(buttons)
    return buffer.array()
  }

  fun backOrScreenOn(action: Int): ByteArray = byteArrayOf(TYPE_BACK_OR_SCREEN_ON.toByte(), (action and 0xFF).toByte())

  fun setDisplayPower(on: Boolean): ByteArray =
    byteArrayOf(TYPE_SET_DISPLAY_POWER.toByte(), if (on) 1 else 0)

  fun expandNotificationPanel(): ByteArray = byteArrayOf(TYPE_EXPAND_NOTIFICATION_PANEL.toByte())

  fun expandSettingsPanel(): ByteArray = byteArrayOf(TYPE_EXPAND_SETTINGS_PANEL.toByte())

  fun collapsePanels(): ByteArray = byteArrayOf(TYPE_COLLAPSE_PANELS.toByte())

  fun rotateDevice(): ByteArray = byteArrayOf(TYPE_ROTATE_DEVICE.toByte())

  internal fun floatToU16Fixed(value: Float): Int =
    when {
      value <= 0f -> 0
      value >= 1f -> 0xFFFF
      else -> (value * 65536f).toInt().coerceIn(0, 0xFFFF)
    }

  internal fun floatToI16Fixed(value: Float): Int =
    when {
      value <= -1f -> -32768
      value >= 1f -> 32767
      else -> (value * 32768f).toInt()
    }

  /** UTF-8 encodes [value] and drops code points that would exceed [maxBytes]. */
  fun truncateUtf8(value: String, maxBytes: Int): ByteArray {
    val out = ByteArrayOutputStream()
    var index = 0
    while (index < value.length) {
      val codePoint = value.codePointAt(index)
      val piece = String(Character.toChars(codePoint)).toByteArray(Charsets.UTF_8)
      if (out.size() + piece.size > maxBytes) break
      out.write(piece)
      index += Character.charCount(codePoint)
    }
    return out.toByteArray()
  }
}
