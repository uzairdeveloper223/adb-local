package dev.uzair.adblocal.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import dev.uzair.adblocal.R

/** Instrument Sans Variable, bundled under SIL OFL 1.1 (see res/raw). */
val InstrumentSans =
  FontFamily(
    Font(R.font.instrument_sans_variable, weight = FontWeight.Normal),
    Font(R.font.instrument_sans_variable, weight = FontWeight.Medium),
    Font(R.font.instrument_sans_variable, weight = FontWeight.SemiBold),
    Font(R.font.instrument_sans_variable, weight = FontWeight.Bold),
  )

/** JetBrains Mono Variable, bundled under SIL OFL 1.1 (see res/raw). */
val JetBrainsMono =
  FontFamily(
    Font(R.font.jetbrains_mono_variable, weight = FontWeight.Normal),
    Font(R.font.jetbrains_mono_variable, weight = FontWeight.Medium),
    Font(R.font.jetbrains_mono_variable, weight = FontWeight.SemiBold),
  )

/** Type roles from docs/BRAND.md. */
val AdbLocalTypography = Typography(
  headlineMedium = TextStyle(
    fontFamily = InstrumentSans,
    fontWeight = FontWeight.SemiBold,
    fontSize = 28.sp,
    lineHeight = 34.sp,
    letterSpacing = (-0.56).sp,
  ),
  titleMedium = TextStyle(
    fontFamily = InstrumentSans,
    fontWeight = FontWeight.SemiBold,
    fontSize = 18.sp,
    lineHeight = 24.sp,
    letterSpacing = (-0.36).sp,
  ),
  titleSmall = TextStyle(
    fontFamily = InstrumentSans,
    fontWeight = FontWeight.SemiBold,
    fontSize = 15.sp,
    lineHeight = 20.sp,
    letterSpacing = (-0.3).sp,
  ),
  bodyLarge = TextStyle(
    fontFamily = InstrumentSans,
    fontWeight = FontWeight.Normal,
    fontSize = 13.sp,
    lineHeight = 20.sp,
  ),
  bodyMedium = TextStyle(
    fontFamily = InstrumentSans,
    fontWeight = FontWeight.Normal,
    fontSize = 13.sp,
    lineHeight = 18.sp,
  ),
  bodySmall = TextStyle(
    fontFamily = InstrumentSans,
    fontWeight = FontWeight.Normal,
    fontSize = 12.sp,
    lineHeight = 16.sp,
  ),
  labelLarge = TextStyle(
    fontFamily = InstrumentSans,
    fontWeight = FontWeight.SemiBold,
    fontSize = 13.sp,
    lineHeight = 18.sp,
    letterSpacing = (-0.13).sp,
  ),
  labelMedium = TextStyle(
    fontFamily = JetBrainsMono,
    fontWeight = FontWeight.Medium,
    fontSize = 12.sp,
    lineHeight = 16.sp,
  ),
  labelSmall = TextStyle(
    fontFamily = JetBrainsMono,
    fontWeight = FontWeight.Medium,
    fontSize = 11.sp,
    lineHeight = 16.sp,
    letterSpacing = 0.66.sp,
  ),
)

/** Mono text for commands, serials and output. */
val MonoStyle = TextStyle(
  fontFamily = JetBrainsMono,
  fontWeight = FontWeight.Normal,
  fontSize = 12.sp,
  lineHeight = 18.sp,
)

/** Uppercase micro label: mono, 11sp, tracked. */
val MicroLabelStyle = TextStyle(
  fontFamily = JetBrainsMono,
  fontWeight = FontWeight.Medium,
  fontSize = 11.sp,
  lineHeight = 16.sp,
  letterSpacing = 0.66.sp,
)
