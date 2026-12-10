package com.socialnet.mobile.theme

import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color

// SocialNet Android: white surfaces, navy text and a blue accent.
val SocialLightColors = lightColorScheme(
 primary=Color(0xFF1769D2), onPrimary=Color.White,
 primaryContainer=Color(0xFFEAF2FF), onPrimaryContainer=Color(0xFF17477F),
 secondary=Color(0xFF1769D2), onSecondary=Color.White,
 secondaryContainer=Color(0xFFEAF2FF), onSecondaryContainer=Color(0xFF17477F),
 tertiary=Color(0xFF3F826D), onTertiary=Color.White,
 background=Color.White,onBackground=Color(0xFF152033),
 surface=Color.White,onSurface=Color(0xFF152033),
 surfaceVariant=Color(0xFFF1F4F8),onSurfaceVariant=Color(0xFF59677B),
 surfaceTint=Color.Transparent,
 surfaceContainerLowest=Color.White,surfaceContainerLow=Color(0xFFF7F8FA),
 surfaceContainer=Color(0xFFF2F3F5),surfaceContainerHigh=Color(0xFFEBEDF0),surfaceContainerHighest=Color(0xFFE1E3E6),
 outline=Color(0xFF818C99),outlineVariant=Color(0xFFE1E3E6),
 error=Color(0xFFC93040),onError=Color.White
)
// Neutral graphite surfaces and the same blue accent as the light theme.
val SocialDarkColors = darkColorScheme(
    primary=Color(0xFF80B6F4), onPrimary=Color(0xFF082D59),
    primaryContainer=Color(0xFF233E60), onPrimaryContainer=Color(0xFFD5E8FF),
    inversePrimary=Color(0xFF1769D2),
    secondary=Color(0xFF80B6F4), onSecondary=Color(0xFF082D59),
    secondaryContainer=Color(0xFF233E60), onSecondaryContainer=Color(0xFFD5E8FF),
    tertiary=Color(0xFFBBC3CD), onTertiary=Color(0xFF242A32),
    tertiaryContainer=Color(0xFF343941), onTertiaryContainer=Color(0xFFE3E8EF),
    background=Color(0xFF101114), onBackground=Color(0xFFF3F4F7),
    surface=Color(0xFF17191E), onSurface=Color(0xFFF3F4F7),
    surfaceVariant=Color(0xFF2B2F37), onSurfaceVariant=Color(0xFFBFC5D0),
    surfaceTint=Color.Transparent,
    surfaceDim=Color(0xFF101114), surfaceBright=Color(0xFF393E47),
    surfaceContainerLowest=Color(0xFF0B0C0F), surfaceContainerLow=Color(0xFF1B1E24),
    surfaceContainer=Color(0xFF22262D), surfaceContainerHigh=Color(0xFF2B3038),
    surfaceContainerHighest=Color(0xFF353B45),
    outline=Color(0xFF8993A2), outlineVariant=Color(0xFF464E5B),
    error=Color(0xFFFFB4AB), onError=Color(0xFF690005),
    errorContainer=Color(0xFF93000A), onErrorContainer=Color(0xFFFFDAD6),
    inverseSurface=Color(0xFFE5E7EC), inverseOnSurface=Color(0xFF25282F), scrim=Color.Black,
)
