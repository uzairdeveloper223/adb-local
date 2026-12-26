package dev.uzair.adblocal.ui

import android.view.KeyEvent
import android.view.Surface
import android.view.SurfaceHolder
import android.view.SurfaceView
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.uzair.adblocal.scrcpy.ScrcpyControls
import dev.uzair.adblocal.scrcpy.ScrcpyPhase
import dev.uzair.adblocal.scrcpy.ScrcpyProtocol
import dev.uzair.adblocal.ui.components.ActionButton
import dev.uzair.adblocal.ui.components.Hairline
import dev.uzair.adblocal.ui.components.InkField
import dev.uzair.adblocal.ui.components.MicroLabel
import dev.uzair.adblocal.ui.components.PillStyle
import dev.uzair.adblocal.ui.components.StatusPill
import dev.uzair.adblocal.ui.components.TopBar
import dev.uzair.adblocal.ui.theme.MonoStyle
import kotlin.math.abs

@Composable
fun MirrorScreen(vm: AppViewModel) {
  val session = remember { vm.mirrorSession() }
  val state by session.state.collectAsStateWithLifecycle()
  var currentSurface by remember { mutableStateOf<Surface?>(null) }
  var scrollMode by remember { mutableStateOf(false) }
  var textInput by remember { mutableStateOf("") }

  DisposableEffect(Unit) { onDispose { session.stop() } }

  val active = state.phase == ScrcpyPhase.MIRRORING
  val (pillText, pillStyle) =
    when (state.phase) {
      ScrcpyPhase.IDLE -> "idle" to PillStyle.DASHED
      ScrcpyPhase.STARTING -> "starting" to PillStyle.OUTLINE
      ScrcpyPhase.MIRRORING -> "mirroring" to PillStyle.SOLID
      ScrcpyPhase.STOPPED -> "stopped" to PillStyle.DASHED
      ScrcpyPhase.FAILED -> "failed" to PillStyle.DASHED
    }

  Column(modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
    TopBar(
      title = state.deviceName ?: vm.selectedSerial ?: "Mirror",
      subtitle = state.status,
      onBack = vm::closeMirror,
      actions = { StatusPill(text = pillText, style = pillStyle) },
    )
    if (!active) {
      Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
      ) {
        Text(
          text = state.error ?: state.status,
          style = MaterialTheme.typography.bodyMedium,
          color = MaterialTheme.colorScheme.onBackground,
        )
        if (state.phase == ScrcpyPhase.STARTING) {
          MicroLabel(text = "scrcpy-server ${ScrcpyProtocol.VERSION} / h264 / first frame pending")
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          if (state.phase == ScrcpyPhase.FAILED || state.phase == ScrcpyPhase.STOPPED) {
            ActionButton(
              text = "Retry mirroring",
              onClick = {
                currentSurface?.let { surface ->
                  session.stop()
                  session.start(surface)
                }
              },
              primary = true,
              dense = true,
              enabled = currentSurface != null,
            )
          }
          ActionButton(
            text = "Back to device",
            onClick = vm::closeMirror,
            dense = true,
          )
        }
      }
      Hairline()
    }

    BoxWithConstraints(
      modifier = Modifier.fillMaxWidth().weight(1f).background(Color.Black),
      contentAlignment = Alignment.Center,
    ) {
      val frameW = state.frameWidth
      val frameH = state.frameHeight
      val containerW = constraints.maxWidth
      val containerH = constraints.maxHeight
      val ratio = if (frameW > 0 && frameH > 0) frameW.toFloat() / frameH.toFloat() else 9f / 16f
      var viewW = containerW
      var viewH = (viewW / ratio).toInt()
      if (viewH > containerH) {
        viewH = containerH
        viewW = (viewH * ratio).toInt()
      }
      viewW = viewW.coerceAtLeast(1)
      viewH = viewH.coerceAtLeast(1)
      val density = LocalDensity.current
      val thresholdPx = with(density) { 36.dp.toPx() }

      // The SurfaceView is mounted before the frame size is known: scrcpy only
      // starts sending once the surface exists, and the surface is measured at
      // 9:16 until the first session header reports the real dimensions.
      val touchModifier =
        if (active && frameW > 0 && frameH > 0) {
          Modifier.pointerInput(scrollMode, frameW, frameH, viewW, viewH) {
            if (scrollMode) {
              var dragStart = Offset.Zero
              var accumulated = 0f
              detectDragGestures(
                onDragStart = { offset ->
                  dragStart = offset
                  accumulated = 0f
                },
                onDrag = { change, dragAmount ->
                  change.consume()
                  accumulated += dragAmount.y
                  if (abs(accumulated) >= thresholdPx) {
                    val mapped =
                      ScrcpyProtocol.mapTouchToFrame(dragStart.x, dragStart.y, viewW, viewH, frameW, frameH)
                    if (mapped != null) {
                      val vScroll = (-accumulated / thresholdPx).coerceIn(-1f, 1f)
                      session.injectScroll(mapped.first, mapped.second, 0f, vScroll)
                    }
                    accumulated = 0f
                  }
                },
              )
            } else {
              awaitPointerEventScope {
                while (true) {
                  val event = awaitPointerEvent()
                  for (change in event.changes) {
                    val position = change.position
                    val mapped =
                      ScrcpyProtocol.mapTouchToFrame(
                        position.x,
                        position.y,
                        viewW,
                        viewH,
                        frameW,
                        frameH,
                      ) ?: continue
                    when {
                      change.pressed && !change.previousPressed ->
                        session.injectTouch(
                          ScrcpyControls.ACTION_DOWN,
                          change.id.value,
                          mapped.first,
                          mapped.second,
                          1f,
                        )
                      !change.pressed && change.previousPressed ->
                        session.injectTouch(
                          ScrcpyControls.ACTION_UP,
                          change.id.value,
                          mapped.first,
                          mapped.second,
                          0f,
                        )
                      change.pressed && position != change.previousPosition ->
                        session.injectTouch(
                          ScrcpyControls.ACTION_MOVE,
                          change.id.value,
                          mapped.first,
                          mapped.second,
                          1f,
                        )
                    }
                    change.consume()
                  }
                }
              }
            }
          }
        } else {
          Modifier
        }

      Box(
        modifier =
          Modifier
            .size(
              width = with(density) { viewW.toDp() },
              height = with(density) { viewH.toDp() },
            )
            .then(touchModifier),
        contentAlignment = Alignment.Center,
      ) {
        AndroidView(
          modifier = Modifier.fillMaxSize(),
          factory = { ctx ->
            SurfaceView(ctx).apply {
              holder.addCallback(
                object : SurfaceHolder.Callback {
                  override fun surfaceCreated(holder: SurfaceHolder) {
                    val surface = holder.surface
                    currentSurface = surface
                    val phase = session.state.value.phase
                    if (phase == ScrcpyPhase.MIRRORING || phase == ScrcpyPhase.STARTING) {
                      session.stop()
                    }
                    session.start(surface)
                  }

                  override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = Unit

                  override fun surfaceDestroyed(holder: SurfaceHolder) {
                    currentSurface = null
                    session.stop()
                  }
                },
              )
            }
          },
        )
      }
    }

    Hairline(strong = true)
    Column(
      modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
      verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
      Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        ActionButton("Back", { session.injectKey(KeyEvent.KEYCODE_BACK) }, enabled = active, dense = true)
        ActionButton("Home", { session.injectKey(KeyEvent.KEYCODE_HOME) }, enabled = active, dense = true)
        ActionButton("Recents", { session.injectKey(KeyEvent.KEYCODE_APP_SWITCH) }, enabled = active, dense = true)
        ActionButton("Power", { session.injectKey(KeyEvent.KEYCODE_POWER) }, enabled = active, dense = true)
        ActionButton("Vol -", { session.injectKey(KeyEvent.KEYCODE_VOLUME_DOWN) }, enabled = active, dense = true)
        ActionButton("Vol +", { session.injectKey(KeyEvent.KEYCODE_VOLUME_UP) }, enabled = active, dense = true)
        ActionButton("Rotate", { session.rotateDevice() }, enabled = active, dense = true)
        ActionButton("Notifications", { session.expandNotificationPanel() }, enabled = active, dense = true)
        ActionButton(
          text = if (scrollMode) "Scroll mode: on" else "Scroll mode: off",
          onClick = { scrollMode = !scrollMode },
          primary = scrollMode,
          enabled = active,
          dense = true,
        )
        ActionButton("Stop", { vm.closeMirror() }, dense = true)
      }
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
      ) {
        InkField(
          value = textInput,
          onValueChange = { textInput = it },
          placeholder = if (scrollMode) "Scroll mode: drag to scroll the device" else "Text to type on the device",
          modifier = Modifier.weight(1f),
          enabled = active,
          keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
          keyboardActions =
            KeyboardActions(
              onSend = {
                if (active && textInput.isNotEmpty()) {
                  session.typeText(textInput)
                  textInput = ""
                }
              },
            ),
        )
        ActionButton(
          text = "Type",
          onClick = {
            if (active && textInput.isNotEmpty()) {
              session.typeText(textInput)
              textInput = ""
            }
          },
          primary = true,
          enabled = active && textInput.isNotEmpty(),
          dense = true,
        )
      }
      Text(
        text =
          if (scrollMode) {
            "Drag on the video to scroll. Turn scroll mode off to touch, tap and pinch as usual."
          } else {
            "Tap and drag the video to control the device, or use two fingers to pinch. Keys and text go to the device."
          },
        style = MonoStyle.copy(fontSize = 11.sp, lineHeight = 15.sp),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }
  }
}
