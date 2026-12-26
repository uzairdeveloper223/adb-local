package dev.uzair.adblocal.ui

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.uzair.adblocal.core.AdbDevice
import dev.uzair.adblocal.core.MdnsKind
import dev.uzair.adblocal.core.MdnsService
import dev.uzair.adblocal.core.PairStepStatus
import dev.uzair.adblocal.core.PairingPhase
import dev.uzair.adblocal.core.PairingProgress
import dev.uzair.adblocal.ui.components.ActionButton
import dev.uzair.adblocal.ui.components.Hairline
import dev.uzair.adblocal.ui.components.InkField
import dev.uzair.adblocal.ui.components.MicroLabel
import dev.uzair.adblocal.ui.components.NoticeBar
import dev.uzair.adblocal.ui.components.PillStyle
import dev.uzair.adblocal.ui.components.SectionHeader
import dev.uzair.adblocal.ui.components.StatusPill
import dev.uzair.adblocal.ui.components.StepRow
import dev.uzair.adblocal.ui.components.TopBar
import dev.uzair.adblocal.ui.theme.MonoStyle

@Composable
fun PairingScreen(vm: AppViewModel) {
  val local = vm.activeMode == AppMode.LOCAL
  val context = LocalContext.current
  val discovered by vm.discoveredServices.collectAsStateWithLifecycle()
  val pairing = vm.pairing
  val progress = pairing.progress

  Column(modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
    TopBar(
      title = if (local) "Local" else "Remote (beta)",
      subtitle = if (local) "This phone over loopback" else "Another device over Wi-Fi",
      onBack = vm::goHome,
    )
    NoticeBar(vm.notice, onDismiss = vm::clearNotice)
    Column(
      modifier = Modifier.fillMaxWidth().weight(1f).verticalScroll(rememberScrollState()).padding(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      if (!vm.binaryStatus.ready && !vm.binaryStatus.loading) {
        Text(
          text = vm.binaryStatus.message,
          style = MaterialTheme.typography.bodyMedium,
          color = MaterialTheme.colorScheme.onBackground,
        )
      }

      if (local) {
        Text(
          text =
            "Pair this app with your phone's own Wireless debugging. Commands run as the shell UID " +
              "on this device. Keep the Wireless debugging screen and its pairing dialog open.",
          style = MaterialTheme.typography.bodyLarge,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          ActionButton(
            text = "Open developer options",
            onClick = {
              runCatching {
                context.startActivity(
                  Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                )
              }
            },
            dense = true,
          )
        }
      } else {
        Text(
          text =
            "Enable Wireless debugging on the other phone, then scan its pairing QR code or enter the " +
              "pairing address and six-digit code. Keep both phones on the same Wi-Fi.",
          style = MaterialTheme.typography.bodyLarge,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (pairing.progress?.phase != PairingPhase.CONNECTED) {
          ActionButton(
            text = "Scan pairing QR code",
            onClick = vm::openScanner,
            primary = true,
          )
        }
      }

      SectionHeader("Pairing")
      if (local) {
        MicroLabel(text = "Pairing code (6 digits)")
        InkField(
          value = pairing.code,
          onValueChange = vm::updatePairingCode,
          placeholder = "123456",
          enabled = !pairing.running,
          keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
        )
        MicroLabel(text = "Pairing port or IP:port")
        InkField(
          value = pairing.address,
          onValueChange = vm::updatePairingAddress,
          placeholder = "37000 (port from the pairing dialog)",
          enabled = !pairing.running,
        )
      } else {
        MicroLabel(text = "Pairing code (6 digits)")
        InkField(
          value = pairing.code,
          onValueChange = vm::updatePairingCode,
          placeholder = "123456",
          enabled = !pairing.running,
          keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
        )
        MicroLabel(text = "Pairing address (IP:port)")
        InkField(
          value = pairing.address,
          onValueChange = vm::updatePairingAddress,
          placeholder = "192.168.1.44:37000",
          enabled = !pairing.running,
        )
      }
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        ActionButton(
          text = if (pairing.running) "Pairing..." else "Pair and connect",
          onClick = { vm.startPairing() },
          primary = true,
          enabled = !pairing.running && pairing.code.isNotEmpty(),
        )
        if (pairing.running) {
          ActionButton(text = "Cancel", onClick = vm::cancelPairing)
        }
      }

      if (progress != null) {
        PairingProgressPanel(progress)
      } else if (pairing.running) {
        PairingProgressPanel(
          PairingProgress(active = true, phase = PairingPhase.RESOLVING, message = "Starting pairing..."),
        )
      }

      if (pairing.pairedWithoutConnect) {
        Text(
          text =
            "The phone is paired. Wireless debugging changes its connect port when it restarts or when " +
              "you toggle it; enter the IP:port shown now on the Wireless debugging screen below.",
          style = MaterialTheme.typography.bodyMedium,
          color = MaterialTheme.colorScheme.onBackground,
        )
      }

      SectionHeader("Connect directly")
      MicroLabel(text = if (local) "Connect port or IP:port" else "Device IP:port")
      InkField(
        value = pairing.manualConnect,
        onValueChange = vm::updateManualConnect,
        placeholder = if (local) "37001" else "192.168.1.44:37001",
        enabled = vm.actionBusy != "connect",
      )
      ActionButton(
        text = if (vm.actionBusy == "connect") "Connecting..." else "Connect",
        onClick = vm::connectManual,
        enabled = vm.actionBusy == null,
      )

      SectionHeader("Discovered on Wi-Fi")
      if (discovered.isEmpty()) {
        Text(
          text = if (local) {
            "No mDNS services yet. Open Wireless debugging, then wait a moment or refresh."
          } else {
            "No mDNS services yet. Keep the other phone's Wireless debugging screen open, or enter its address manually."
          },
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      } else {
        for (service in discovered) {
          DiscoveredServiceRow(service = service, local = local, onUse = { vm.selectDiscoveredService(service) })
          Hairline()
        }
      }

      SectionHeader("Devices")
      if (vm.devices.isEmpty()) {
        Text(
          text = "adb reports no devices yet.",
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      } else {
        for (device in vm.devices) {
          DeviceRow(device = device, onOpen = { vm.openDevice(device) })
          Hairline()
        }
      }
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        ActionButton(text = "Refresh devices", onClick = vm::refreshDevices, dense = true)
      }
    }
  }
}

@Composable
private fun PairingProgressPanel(progress: PairingProgress) {
  Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
    StepRow(
      label = "1. Find the pairing service",
      status = progress.resolveStatus,
      detail = progress.resolveDetail,
    )
    Hairline()
    StepRow(
      label = "2. Pair with the device",
      status = progress.pairStatus,
      detail = progress.pairDetail,
    )
    Hairline()
    StepRow(
      label = "3. Connect over Wi-Fi",
      status = progress.connectStatus,
      detail = progress.connectDetail,
    )
    Hairline()
    Text(
      text = progress.message,
      style = MaterialTheme.typography.bodyMedium,
      color = if (progress.error != null) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
      modifier = Modifier.padding(top = 8.dp),
    )
    if (progress.error != null) {
      StatusPill(text = "failed", style = PillStyle.DASHED, modifier = Modifier.padding(top = 4.dp))
    }
  }
}

@Composable
private fun DiscoveredServiceRow(service: MdnsService, local: Boolean, onUse: () -> Unit) {
  Row(
    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(
        text = service.instance,
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onBackground,
      )
      Text(
        text = service.address,
        style = MonoStyle.copy(fontSize = 12.sp),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
      MicroLabel(
        text =
          when (service.kind) {
            MdnsKind.PAIRING -> "pairing service"
            MdnsKind.CONNECT -> "connect service"
            MdnsKind.OTHER -> service.serviceType
          },
      )
    }
    StatusPill(
      text = if (service.kind == MdnsKind.PAIRING) "pairing" else "connect",
      style = if (service.kind == MdnsKind.PAIRING) PillStyle.OUTLINE else PillStyle.SOLID,
    )
    ActionButton(text = "Use", onClick = onUse, dense = true, enabled = service.kind != MdnsKind.OTHER)
  }
}

@Composable
private fun DeviceRow(device: AdbDevice, onOpen: () -> Unit) {
  Row(
    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(
        text = device.displayName,
        style = MaterialTheme.typography.bodyLarge,
        color = MaterialTheme.colorScheme.onBackground,
      )
      Text(
        text = device.serial,
        style = MonoStyle.copy(fontSize = 12.sp),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }
    StatusPill(
      text = device.rawState,
      style = if (device.usable) PillStyle.SOLID else PillStyle.OUTLINE,
    )
    ActionButton(text = "Open", onClick = onOpen, dense = true, enabled = device.usable)
  }
}
