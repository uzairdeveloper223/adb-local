package dev.uzair.adblocal.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import dev.uzair.adblocal.BuildConfig
import dev.uzair.adblocal.ui.components.ActionButton
import dev.uzair.adblocal.ui.components.Hairline
import dev.uzair.adblocal.ui.components.MicroLabel
import dev.uzair.adblocal.ui.components.PillStyle
import dev.uzair.adblocal.ui.components.StatusPill
import dev.uzair.adblocal.ui.theme.MonoStyle

/** Brand mark: two brackets facing each other with a square between them. */
@Composable
fun BrandMark(size: Int = 28, color: Color = MaterialTheme.colorScheme.onBackground) {
  Canvas(modifier = Modifier.size(size.dp)) {
    val scale = this.size.minDimension / 64f
    val stroke = 6f * scale
    val left =
      Path().apply {
        moveTo(25f * scale, 12f * scale)
        lineTo(10f * scale, 12f * scale)
        lineTo(10f * scale, 52f * scale)
        lineTo(25f * scale, 52f * scale)
      }
    val right =
      Path().apply {
        moveTo(39f * scale, 12f * scale)
        lineTo(54f * scale, 12f * scale)
        lineTo(54f * scale, 52f * scale)
        lineTo(39f * scale, 52f * scale)
      }
    val style = Stroke(width = stroke, cap = StrokeCap.Butt, join = StrokeJoin.Miter)
    drawPath(left, color, style = style)
    drawPath(right, color, style = style)
    drawRect(color = color, topLeft = Offset(28f * scale, 28f * scale), size = androidx.compose.ui.geometry.Size(8f * scale, 8f * scale))
  }
}

@Composable
fun HomeScreen(vm: AppViewModel) {
  Column(
    modifier =
      Modifier
        .fillMaxSize()
        .safeDrawingPadding()
        .verticalScroll(rememberScrollState())
        .padding(horizontal = 20.dp, vertical = 24.dp),
    verticalArrangement = Arrangement.spacedBy(20.dp),
  ) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
      BrandMark(size = 34)
      Column {
        Text(
          text = "ADB Local",
          style = MaterialTheme.typography.headlineMedium,
          color = MaterialTheme.colorScheme.onBackground,
        )
        MicroLabel(text = "v${BuildConfig.VERSION_NAME} / local only / GPL-2.0-or-later")
      }
    }

    Hairline(strong = true)

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
      MicroLabel(text = "Android Debug Bridge, on the phone")
      Text(
        text =
          "Two ways to use Android's own adb. Pair with this phone for a shell on your own device, " +
            "or drive another Android phone over Wi-Fi and mirror it in the app.",
        style = MaterialTheme.typography.bodyLarge,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }

    ModePanel(
      title = "Local",
      tag = "THIS PHONE",
      summary =
        "Connect to this phone's own Wireless debugging over loopback and run shell commands " +
          "with the shell UID. No root and no second device.",
      bullets = listOf("Keep Wireless debugging and the pairing dialog open", "Does not mirror this phone onto itself", "Expect friction on OEM builds; Shizuku overlaps this mode"),
      actionLabel = "Open Local",
      onAction = vm::openLocal,
    )

    ModePanel(
      title = "Remote (beta)",
      tag = "OTHER DEVICE",
      summary =
        "Use this phone as an ADB host for another Android device on the same Wi-Fi. " +
          "Scan the pairing QR code, connect, run a shell, read logcat, install APKs and mirror with scrcpy.",
      bullets = listOf("USB OTG and fastboot are not supported on Android", "scrcpy sends video and touch over the adb tunnel", "Audio forwarding is not included"),
      actionLabel = "Open Remote",
      onAction = vm::openRemote,
    )

    Hairline()

    Column(
      modifier = Modifier.fillMaxWidth(),
      verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      MicroLabel(text = "BUNDLED ADB")
      Text(
        text = vm.binaryStatus.message,
        style = MonoStyle,
        color = MaterialTheme.colorScheme.onBackground,
      )
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val pill =
          when {
            vm.binaryStatus.loading -> "checking" to PillStyle.DASHED
            vm.binaryStatus.ready -> "ready" to PillStyle.SOLID
            else -> "unavailable" to PillStyle.DASHED
          }
        StatusPill(text = pill.first, style = pill.second)
        MicroLabel(text = "private server port ${vm.env.serverPort}")
      }
    }
  }
}

@Composable
private fun ModePanel(
  title: String,
  tag: String,
  summary: String,
  bullets: List<String>,
  actionLabel: String,
  onAction: () -> Unit,
) {
  Column(
    modifier =
      Modifier
        .fillMaxWidth()
        .background(Color.Transparent, RoundedCornerShape(2.dp))
        .padding(vertical = 4.dp),
    verticalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      Text(
        text = title,
        style = MaterialTheme.typography.titleMedium,
        color = MaterialTheme.colorScheme.onBackground,
        modifier = Modifier.weight(1f),
      )
      StatusPill(text = tag, style = PillStyle.OUTLINE)
    }
    Text(
      text = summary,
      style = MaterialTheme.typography.bodyLarge,
      color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
      for (bullet in bullets) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          Text(
            text = "-",
            style = MonoStyle,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.width(10.dp),
          )
          Text(
            text = bullet,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
        }
      }
    }
    Box(modifier = Modifier.padding(top = 2.dp)) {
      ActionButton(text = actionLabel, onClick = onAction, primary = true)
    }
  }
}
