package dev.uzair.adblocal.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import dev.uzair.adblocal.core.PairStepStatus
import dev.uzair.adblocal.ui.theme.MicroLabelStyle
import dev.uzair.adblocal.ui.theme.MonoStyle

@Composable
fun Hairline(modifier: Modifier = Modifier, strong: Boolean = false) {
  val color =
    if (strong) MaterialTheme.colorScheme.onBackground.copy(alpha = 0.28f)
    else MaterialTheme.colorScheme.outline
  Box(modifier.fillMaxWidth().height(1.dp).background(color))
}

@Composable
fun MicroLabel(text: String, modifier: Modifier = Modifier, color: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
  Text(
    text = text.uppercase(),
    modifier = modifier,
    style = MicroLabelStyle,
    color = color,
    maxLines = 1,
    overflow = TextOverflow.Ellipsis,
  )
}

enum class PillStyle { SOLID, OUTLINE, DASHED }

@Composable
fun StatusPill(text: String, style: PillStyle, modifier: Modifier = Modifier) {
  val fg = if (style == PillStyle.SOLID) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
  val shape = RoundedCornerShape(percent = 50)
  val dashedColor = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.4f)
  val base =
    modifier
      .background(if (style == PillStyle.SOLID) MaterialTheme.colorScheme.primary else Color.Transparent, shape)
      .then(
        when (style) {
          PillStyle.SOLID -> Modifier
          PillStyle.OUTLINE -> Modifier.border(1.dp, MaterialTheme.colorScheme.outline, shape)
          PillStyle.DASHED ->
            Modifier.drawBehind {
              drawRoundRect(
                color = dashedColor,
                style = Stroke(width = 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 4.dp.toPx()))),
                cornerRadius = CornerRadius(size.height / 2f, size.height / 2f),
              )
            }
        },
      )
      .padding(horizontal = 10.dp, vertical = 4.dp)
  Text(text = text, modifier = base, style = MicroLabelStyle, color = fg, maxLines = 1)
}

@Composable
fun ActionButton(
  text: String,
  onClick: () -> Unit,
  modifier: Modifier = Modifier,
  primary: Boolean = false,
  enabled: Boolean = true,
  dense: Boolean = false,
) {
  val shape = RoundedCornerShape(2.dp)
  val bg = if (primary) MaterialTheme.colorScheme.primary else Color.Transparent
  val fg =
    if (primary) MaterialTheme.colorScheme.onPrimary
    else MaterialTheme.colorScheme.onSurface
  val borderColor =
    if (primary) Color.Transparent
    else if (enabled) MaterialTheme.colorScheme.onBackground.copy(alpha = 0.28f)
    else MaterialTheme.colorScheme.outline
  Box(
    modifier =
      modifier
        .alpha(if (enabled) 1f else 0.4f)
        .heightIn(min = if (dense) 28.dp else 36.dp)
        .background(bg, shape)
        .border(1.dp, borderColor, shape)
        .clickable(
          interactionSource = remember { MutableInteractionSource() },
          indication = null,
          enabled = enabled,
          role = Role.Button,
          onClick = onClick,
        )
        .padding(horizontal = if (dense) 8.dp else 12.dp, vertical = if (dense) 4.dp else 8.dp),
    contentAlignment = Alignment.Center,
  ) {
    Text(
      text = text,
      style = MaterialTheme.typography.labelLarge.copy(fontSize = if (dense) 12.sp else 13.sp),
      color = fg,
      maxLines = 1,
    )
  }
}

@Composable
fun InkField(
  value: String,
  onValueChange: (String) -> Unit,
  placeholder: String,
  modifier: Modifier = Modifier,
  mono: Boolean = true,
  enabled: Boolean = true,
  singleLine: Boolean = true,
  keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
  keyboardActions: KeyboardActions = KeyboardActions.Default,
) {
  var focused by remember { mutableStateOf(false) }
  val shape = RoundedCornerShape(2.dp)
  val borderColor =
    when {
      focused -> MaterialTheme.colorScheme.primary
      else -> MaterialTheme.colorScheme.onBackground.copy(alpha = 0.28f)
    }
  val textStyle =
    (if (mono) MonoStyle.copy(fontSize = 13.sp, lineHeight = 18.sp) else MaterialTheme.typography.bodyLarge)
      .copy(color = MaterialTheme.colorScheme.onSurface)
  BasicTextField(
    value = value,
    onValueChange = onValueChange,
    modifier =
      modifier
        .fillMaxWidth()
        .heightIn(min = 40.dp)
        .alpha(if (enabled) 1f else 0.4f)
        .onFocusChanged { focused = it.isFocused }
        .background(Color.Transparent, shape)
        .border(if (focused) 2.dp else 1.dp, borderColor, shape)
        .padding(horizontal = 12.dp, vertical = 10.dp),
    enabled = enabled,
    singleLine = singleLine,
    textStyle = textStyle,
    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
    keyboardOptions = keyboardOptions,
    keyboardActions = keyboardActions,
    decorationBox = { innerTextField ->
      Box(contentAlignment = Alignment.CenterStart) {
        if (value.isEmpty()) {
          Text(
            text = placeholder,
            style = textStyle.copy(color = MaterialTheme.colorScheme.onSurfaceVariant),
            maxLines = if (singleLine) 1 else Int.MAX_VALUE,
            overflow = TextOverflow.Ellipsis,
          )
        }
        innerTextField()
      }
    },
  )
}

@Composable
fun TopBar(
  title: String,
  subtitle: String? = null,
  onBack: (() -> Unit)? = null,
  actions: @Composable RowScope.() -> Unit = {},
) {
  Column(modifier = Modifier.fillMaxWidth()) {
    Row(
      modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      if (onBack != null) {
        ActionButton(text = "Back", onClick = onBack, dense = true)
      }
      Column(modifier = Modifier.weight(1f)) {
        Text(
          text = title,
          style = MaterialTheme.typography.titleMedium,
          color = MaterialTheme.colorScheme.onBackground,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
        if (subtitle != null) {
          MicroLabel(text = subtitle)
        }
      }
      actions()
    }
    Hairline(strong = true)
  }
}

@Composable
fun SectionHeader(title: String, modifier: Modifier = Modifier) {
  Column(modifier = modifier.fillMaxWidth()) {
    Row(
      modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      MicroLabel(text = title, color = MaterialTheme.colorScheme.onSurface)
      Hairline(modifier = Modifier.weight(1f))
    }
  }
}

@Composable
fun KeyValueRow(label: String, value: String?, modifier: Modifier = Modifier) {
  Row(
    modifier = modifier.fillMaxWidth().padding(vertical = 7.dp),
    verticalAlignment = Alignment.Top,
  ) {
    MicroLabel(text = label, modifier = Modifier.width(112.dp))
    Text(
      text = value ?: "Unavailable",
      style = MonoStyle.copy(fontSize = 13.sp, lineHeight = 18.sp),
      color =
        if (value != null) MaterialTheme.colorScheme.onBackground
        else MaterialTheme.colorScheme.onSurfaceVariant,
      modifier = Modifier.weight(1f),
    )
  }
}

@Composable
fun StepRow(
  label: String,
  status: PairStepStatus,
  detail: String?,
  modifier: Modifier = Modifier,
) {
  val (word, style) =
    when (status) {
      PairStepStatus.PENDING -> "waiting" to PillStyle.DASHED
      PairStepStatus.ACTIVE -> "working" to PillStyle.OUTLINE
      PairStepStatus.DONE -> "done" to PillStyle.SOLID
      PairStepStatus.FAILED -> "failed" to PillStyle.OUTLINE
      PairStepStatus.SKIPPED -> "skipped" to PillStyle.DASHED
    }
  Column(modifier = modifier.fillMaxWidth().padding(vertical = 8.dp)) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      Text(
        text = label,
        style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Medium),
        color = MaterialTheme.colorScheme.onBackground,
        modifier = Modifier.weight(1f),
      )
      StatusPill(text = word, style = style)
    }
    if (!detail.isNullOrBlank()) {
      Text(
        text = detail,
        style = MonoStyle.copy(fontSize = 12.sp),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(top = 4.dp),
      )
    }
  }
}

@Composable
fun NoticeBar(text: String?, modifier: Modifier = Modifier, onDismiss: (() -> Unit)? = null) {
  if (text.isNullOrBlank()) return
  Column(modifier = modifier.fillMaxWidth()) {
    Hairline()
    Row(
      modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      Text(
        text = text,
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onBackground,
        modifier = Modifier.weight(1f),
      )
      if (onDismiss != null) {
        ActionButton(text = "Dismiss", onClick = onDismiss, dense = true)
      }
    }
  }
}

@Composable
fun TypedConfirmDialog(
  title: String,
  body: String,
  requiredText: String,
  confirmLabel: String,
  onConfirm: () -> Unit,
  onDismiss: () -> Unit,
) {
  var typed by remember { mutableStateOf("") }
  Dialog(onDismissRequest = onDismiss) {
    Column(
      modifier =
        Modifier
          .fillMaxWidth()
          .background(MaterialTheme.colorScheme.background, RoundedCornerShape(2.dp))
          .border(1.dp, MaterialTheme.colorScheme.onBackground.copy(alpha = 0.28f), RoundedCornerShape(2.dp))
          .padding(20.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      Text(
        text = title,
        style = MaterialTheme.typography.titleMedium,
        color = MaterialTheme.colorScheme.onBackground,
      )
      Text(
        text = body,
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
      MicroLabel(text = "Type $requiredText to confirm")
      InkField(
        value = typed,
        onValueChange = { typed = it },
        placeholder = requiredText,
      )
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
      ) {
        ActionButton(text = "Cancel", onClick = onDismiss)
        ActionButton(
          text = confirmLabel,
          onClick = onConfirm,
          primary = true,
          enabled = typed.trim() == requiredText,
        )
      }
    }
  }
}

@Composable
fun VSpace(height: Int) = Spacer(Modifier.height(height.dp))
