package dev.uzair.adblocal.scrcpy

import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScrcpyProtocolTest {
  @Test
  fun parsesCodecIdAndDeviceName() {
    assertEquals("h264", ScrcpyProtocol.parseCodecId("h264".toByteArray()))
    val name = ByteArray(64)
    "Pixel 5".toByteArray().copyInto(name)
    assertEquals("Pixel 5", ScrcpyProtocol.parseDeviceName(name))
    val full = ByteArray(64) { 'A'.code.toByte() }
    assertEquals("A".repeat(64), ScrcpyProtocol.parseDeviceName(full))
  }

  @Test
  fun parsesSessionAndMediaHeaders() {
    val session =
      ByteBuffer.allocate(12)
        .order(ByteOrder.BIG_ENDIAN)
        .putInt(0x80000001.toInt())
        .putInt(1080)
        .putInt(2400)
        .array()
    val parsedSession = ScrcpyProtocol.parseVideoHeader(session) as ScrcpyProtocol.VideoHeader.Session
    assertEquals(1080, parsedSession.width)
    assertEquals(2400, parsedSession.height)
    assertTrue(parsedSession.clientResized)

    val media =
      ByteBuffer.allocate(12)
        .order(ByteOrder.BIG_ENDIAN)
        .putLong(123_456L or ScrcpyProtocol.PACKET_FLAG_KEY_FRAME)
        .putInt(4096)
        .array()
    val parsedMedia = ScrcpyProtocol.parseVideoHeader(media) as ScrcpyProtocol.VideoHeader.Media
    assertEquals(123_456L, parsedMedia.pts)
    assertTrue(parsedMedia.keyFrame)
    assertFalse(parsedMedia.config)
    assertEquals(4096, parsedMedia.size)

    val config =
      ByteBuffer.allocate(12)
        .order(ByteOrder.BIG_ENDIAN)
        .putLong(ScrcpyProtocol.PACKET_FLAG_CONFIG)
        .putInt(48)
        .array()
    val parsedConfig = ScrcpyProtocol.parseVideoHeader(config) as ScrcpyProtocol.VideoHeader.Media
    assertTrue(parsedConfig.config)
    assertEquals(0L, parsedConfig.pts)
    assertEquals(48, parsedConfig.size)
  }

  @Test(expected = ScrcpyProtocol.ProtocolException::class)
  fun rejectsOversizedMediaPacket() {
    val header =
      ByteBuffer.allocate(12)
        .order(ByteOrder.BIG_ENDIAN)
        .putLong(0)
        .putInt(ScrcpyProtocol.MAX_PACKET_SIZE + 1)
        .array()
    ScrcpyProtocol.parseVideoHeader(header)
  }

  @Test
  fun mapsTouchCoordinatesWithLetterboxing() {
    // 9:16 frame inside a taller 900x2000 view: scale = 900/1080 = 0.8333,
    // rendered height 1600, offsetY 200.
    assertEquals(0 to 0, ScrcpyProtocol.mapTouchToFrame(0f, 200f, 900, 2000, 1080, 1920))
    assertEquals(540 to 960, ScrcpyProtocol.mapTouchToFrame(450f, 1000f, 900, 2000, 1080, 1920))
    assertEquals(1079 to 1919, ScrcpyProtocol.mapTouchToFrame(1000f, 1900f, 900, 2000, 1080, 1920))
    assertNull(ScrcpyProtocol.mapTouchToFrame(0f, 0f, 0, 0, 1080, 1920))
  }

  @Test
  fun serializesKeycodeAndText() {
    val key = ScrcpyControls.keycode(ScrcpyControls.KEY_ACTION_DOWN, 66, repeat = 2, metaState = 1)
    assertEquals(14, key.size)
    assertArrayEquals(
      byteArrayOf(0, 0, 0, 0, 0, 66, 0, 0, 0, 2, 0, 0, 0, 1),
      key,
    )

    val text = ScrcpyControls.text("hi")
    assertArrayEquals(byteArrayOf(1, 0, 0, 0, 2, 'h'.code.toByte(), 'i'.code.toByte()), text)
    val long = ScrcpyControls.text("a".repeat(400))
    assertEquals(5 + 300, long.size)
    // Multi-byte code points are never split.
    val emoji = ScrcpyControls.text("x".repeat(299) + "\uD83D\uDE00")
    assertEquals(5 + 299, emoji.size)
  }

  @Test
  fun serializesTouchAndScrollMessages() {
    val touch =
      ScrcpyControls.touch(
        action = ScrcpyControls.ACTION_DOWN,
        pointerId = 7,
        x = 500,
        y = 1200,
        screenWidth = 1080,
        screenHeight = 2400,
        pressure = 1f,
        actionButton = 0,
        buttons = 0,
      )
    assertEquals(32, touch.size)
    val touchBuffer = ByteBuffer.wrap(touch).order(ByteOrder.BIG_ENDIAN)
    assertEquals(2, touchBuffer.get().toInt())
    assertEquals(0, touchBuffer.get().toInt())
    assertEquals(7L, touchBuffer.long)
    assertEquals(500, touchBuffer.int)
    assertEquals(1200, touchBuffer.int)
    assertEquals(1080, touchBuffer.short.toInt() and 0xFFFF)
    assertEquals(2400, touchBuffer.short.toInt() and 0xFFFF)
    assertEquals(0xFFFF, touchBuffer.short.toInt() and 0xFFFF)
    assertEquals(0, touchBuffer.int)
    assertEquals(0, touchBuffer.int)

    val scroll = ScrcpyControls.scroll(540, 960, 1080, 2400, hScroll = 0f, vScroll = 0.5f)
    assertEquals(21, scroll.size)
    val scrollBuffer = ByteBuffer.wrap(scroll).order(ByteOrder.BIG_ENDIAN)
    assertEquals(3, scrollBuffer.get().toInt())
    assertEquals(540, scrollBuffer.int)
    assertEquals(960, scrollBuffer.int)
    assertEquals(1080, scrollBuffer.short.toInt() and 0xFFFF)
    assertEquals(2400, scrollBuffer.short.toInt() and 0xFFFF)
    assertEquals(0, scrollBuffer.short.toInt())
    assertEquals(16384, scrollBuffer.short.toInt())
    assertEquals(0, scrollBuffer.int)
  }

  @Test
  fun serializesEmptyControlMessages() {
    assertArrayEquals(byteArrayOf(4, 1), ScrcpyControls.backOrScreenOn(1))
    assertArrayEquals(byteArrayOf(10, 1), ScrcpyControls.setDisplayPower(true))
    assertArrayEquals(byteArrayOf(5), ScrcpyControls.expandNotificationPanel())
    assertArrayEquals(byteArrayOf(6), ScrcpyControls.expandSettingsPanel())
    assertArrayEquals(byteArrayOf(7), ScrcpyControls.collapsePanels())
    assertArrayEquals(byteArrayOf(11), ScrcpyControls.rotateDevice())
  }
}
