package dev.uzair.adblocal.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PairingQrTest {
  @Test
  fun parsesWirelessDebuggingQr() {
    val result = PairingQr.parse("WIFI:T:ADB;S:ADB-R58M12ABCDE-xyz;P:123456;;")
    assertTrue(result is QrParseResult.Ok)
    val payload = (result as QrParseResult.Ok).value
    assertEquals("ADB-R58M12ABCDE-xyz", payload.serviceName)
    assertEquals("123456", payload.code)
  }

  @Test
  fun handlesEscapesAndCase() {
    val result = PairingQr.parse("WIFI:T:adb;S:server\\;name;P:654321;;")
    val payload = (result as QrParseResult.Ok).value
    assertEquals("server;name", payload.serviceName)
    assertEquals("654321", payload.code)
  }

  @Test
  fun rejectsOtherPayloads() {
    assertTrue(PairingQr.parse("WIFI:T:WPA;S:home;P:secret;;") is QrParseResult.Error)
    assertTrue(PairingQr.parse("WIFI:T:ADB;P:123456;;") is QrParseResult.Error)
    assertTrue(PairingQr.parse("WIFI:T:ADB;S:name;;") is QrParseResult.Error)
    assertTrue(PairingQr.parse("https://example.com") is QrParseResult.Error)
    assertTrue(PairingQr.parse("   ") is QrParseResult.Error)
  }
}
