package dev.uzair.adblocal.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable

private val LightColors = lightColorScheme(
  primary = Ink,
  onPrimary = Bone,
  secondary = Ink,
  onSecondary = Bone,
  background = Bone,
  onBackground = Ink,
  surface = Bone,
  onSurface = Ink,
  onSurfaceVariant = Ink.copy(alpha = 0.65f),
  outline = InkHairline,
  outlineVariant = InkHairline,
  surfaceVariant = Bone,
)

private val DarkColors = darkColorScheme(
  primary = Bone,
  onPrimary = Ink,
  secondary = Bone,
  onSecondary = Ink,
  background = Ink,
  onBackground = Bone,
  surface = Ink,
  onSurface = Bone,
  onSurfaceVariant = Bone.copy(alpha = 0.65f),
  outline = BoneHairline,
  outlineVariant = BoneHairline,
  surfaceVariant = Ink,
)

/** Light theme is Ink on Bone; dark theme is the exact inversion. */
@Composable
fun AdbLocalTheme(
  darkTheme: Boolean = isSystemInDarkTheme(),
  content: @Composable () -> Unit,
) {
  MaterialTheme(
    colorScheme = if (darkTheme) DarkColors else LightColors,
    typography = AdbLocalTypography,
    content = content,
  )
}
