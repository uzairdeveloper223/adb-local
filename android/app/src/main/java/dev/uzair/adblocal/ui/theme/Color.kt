package dev.uzair.adblocal.ui.theme

import androidx.compose.ui.graphics.Color

/** Paper and Ink: two colors only. See docs/BRAND.md. */
val Ink = Color(0xFF111110)
val Bone = Color(0xFFF2EFE6)

/** Hairline and muted tints come from the foreground color, never a third hue. */
val InkHairline = Ink.copy(alpha = 0.16f)
val BoneHairline = Bone.copy(alpha = 0.16f)
