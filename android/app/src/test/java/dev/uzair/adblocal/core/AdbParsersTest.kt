package dev.uzair.adblocal.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AdbParsersTest {
  @Test
  fun parsesDevicesWithPropertiesAndTransports() {
    val output =
      """
      List of devices attached
      R58M12ABCDE            device usb:1-1 product:beyond1lte model:SM_G973F device:beyond1 transport_id:1
      192.168.1.44:5555      device product:redfin model:Pixel_5 device:redfin transport_id:2
      emulator-5554          offline transport_id:3
      ABC123                 unauthorized usb:1-1 transport_id:4
      XYZ                    no permissions (user in plugdev group); see [http://developer.android.com/tools/device.html] usb:1-2
      """.trimIndent()

    val devices = AdbParsers.parseDevices(output)

    assertEquals(5, devices.size)
    assertEquals("R58M12ABCDE", devices[0].serial)
    assertEquals(DeviceState.READY, devices[0].state)
    assertEquals(Transport.USB, devices[0].transport)
    assertEquals("SM_G973F", devices[0].model)
    assertEquals("SM G973F", devices[0].displayName)
    assertEquals(Transport.TCP, devices[1].transport)
    assertEquals(Transport.EMULATOR, devices[2].transport)
    assertEquals(DeviceState.OFFLINE, devices[2].state)
    assertEquals(DeviceState.UNAUTHORIZED, devices[3].state)
    assertEquals(Transport.USB, devices[3].transport)
    assertEquals(DeviceState.NO_PERMISSIONS, devices[4].state)
    assertEquals("XYZ", devices[4].serial)
  }

  @Test
  fun parsesMdnsServices() {
    val output =
      """
      List of discovered mdns services
      adb-R58M12ABCDE-abc    _adb-tls-connect._tcp    192.168.1.44:37001
      adb-R58M12ABCDE-abc    _adb-tls-pairing._tcp    192.168.1.44:37000
      """.trimIndent()

    val services = AdbParsers.parseMdnsServices(output)

    assertEquals(2, services.size)
    assertEquals(MdnsKind.CONNECT, services[0].kind)
    assertEquals("192.168.1.44:37001", services[0].address)
    assertEquals(MdnsKind.PAIRING, services[1].kind)
    assertEquals(37000, services[1].port)
  }

  @Test
  fun parsesHostPortForms() {
    assertEquals("192.168.1.44" to 5555, AdbParsers.parseHostPort("192.168.1.44:5555"))
    assertEquals("fe80::1" to 37001, AdbParsers.parseHostPort("[fe80::1]:37001"))
    assertEquals("localhost" to 5038, AdbParsers.parseHostPort("localhost:5038"))
    assertEquals("192.168.1.5" to 37000, AdbParsers.parseHostPort("adb://192.168.1.5:37000/"))
    assertNull(AdbParsers.parseHostPort("192.168.1.44"))
    assertNull(AdbParsers.parseHostPort("192.168.1.44:0"))
    assertNull(AdbParsers.parseHostPort("192.168.1.44:99999"))
    assertNull(AdbParsers.parseHostPort("not a host:5555"))
  }

  @Test
  fun parsesGetpropBatteryDfAndWmSize() {
    val props =
      AdbParsers.parseGetprop(
        """
        [ro.product.model]: [Pixel 5]
        [ro.product.manufacturer]: [Google]
        [ro.build.version.release]: [14]
        [ro.build.version.sdk]: [34]
        [ro.product.cpu.abi]: [arm64-v8a]
        [ro.soc.manufacturer]: [Qualcomm]
        [ro.soc.model]: [SM7250]
        [persist.sys.timezone]: [Europe/London]
        """.trimIndent(),
      )
    val battery =
      AdbParsers.parseBattery(
        """
        Current Battery Service state:
          AC powered: false
          status: 3
          level: 87
          temperature: 305
        """.trimIndent(),
      )
    val df =
      AdbParsers.parseDf(
        """
        Filesystem     1K-blocks     Used Available Use% Mounted on
        /dev/block/dm-6  114562304 51234560  63327744  45% /data
        tmpfs             2000000      100   1999900   1% /dev
        """.trimIndent(),
      )
    val facts =
      AdbParsers.toDeviceFacts(
        props = props,
        batteryOutput =
          """
          Current Battery Service state:
            status: 3
            level: 87
            temperature: 305
          """.trimIndent(),
        dfOutput =
          """
          Filesystem     1K-blocks     Used Available Use% Mounted on
          /dev/block/dm-6  114562304 51234560  63327744  45% /data
          """.trimIndent(),
        wmOutput =
          """
          Physical size: 1080x2340
          Override size: 720x1560
          """.trimIndent(),
      )

    assertEquals("Pixel 5", facts.model)
    assertEquals("Google", facts.manufacturer)
    assertEquals("14 (API 34)", facts.androidLabel)
    assertEquals("Qualcomm SM7250", facts.soc)
    assertEquals("87", battery.level)
    assertEquals("Discharging", battery.status)
    assertEquals("30.5", battery.temperatureC)
    assertEquals(114562304L, df.totalKb)
    assertEquals(63327744L, df.freeKb)
    assertEquals("720x1560", facts.resolution)
  }

  @Test
  fun parsesPairConnectLogcatAndPackages() {
    val paired = AdbParsers.parsePairOutput("Successfully paired to 192.168.1.44:37000 [guid=adb-xyz]")
    assertTrue(paired.ok)
    assertTrue(paired.message.contains("192.168.1.44:37000"))

    val pairFailed = AdbParsers.parsePairOutput("Failed: Wrong password or connection was dropped.")
    assertFalse(pairFailed.ok)
    assertEquals("Wrong password or connection was dropped.", pairFailed.message)

    assertTrue(AdbParsers.parseConnectOutput("already connected to 192.168.1.44:37001").ok)
    assertTrue(AdbParsers.parseConnectOutput("connected to 192.168.1.44:37001").ok)
    val connectFailed = AdbParsers.parseConnectOutput("failed to connect to '192.168.1.44:37001': Connection refused")
    assertFalse(connectFailed.ok)
    assertTrue(connectFailed.message.startsWith("failed to connect"))

    val entry =
      AdbParsers.parseLogcatLine("12-26 09:15:03.123  1234  5678 I ActivityManager: Start proc 4321:u0a12")
    assertNotNull(entry)
    assertEquals("12-26 09:15:03.123", entry!!.time)
    assertEquals('I', entry.level)
    assertEquals("ActivityManager", entry.tag)
    assertEquals("Start proc 4321:u0a12", entry.message)
    assertNull(AdbParsers.parseLogcatLine(""))

    assertEquals(
      listOf("com.example.one", "org.other.app"),
      AdbParsers.parsePackageList(
        """
        package:com.example.one
        package:org.other.app
        """.trimIndent(),
      ),
    )
  }
}
