package com.socialnet.mobile.theme

import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color

// Reference: VK 8.205 resources, im_light_theme_blue and editor_gray40.
// Original Compose theme for socialnet; no VK code or branded assets included.
val SocialLightColors = lightColorScheme(
 primary=Color(0xFF2688EB), onPrimary=Color.White,
 primaryContainer=Color(0xFFE8F2FC), onPrimaryContainer=Color(0xFF1764AB),
 secondary=Color(0xFF2688EB), onSecondary=Color.White,
 secondaryContainer=Color(0xFFE8F2FC), onSecondaryContainer=Color(0xFF1764AB),
 tertiary=Color(0xFF3F826D), onTertiary=Color.White,
 background=Color.White,onBackground=Color(0xFF19191A),
 surface=Color.White,onSurface=Color(0xFF19191A),
 surfaceVariant=Color(0xFFF2F3F5),onSurfaceVariant=Color(0xFF6D7885),
 surfaceTint=Color.Transparent,
 surfaceContainerLowest=Color.White,surfaceContainerLow=Color(0xFFF7F8FA),
 surfaceContainer=Color(0xFFF2F3F5),surfaceContainerHigh=Color(0xFFEBEDF0),surfaceContainerHighest=Color(0xFFE1E3E6),
 outline=Color(0xFF818C99),outlineVariant=Color(0xFFE1E3E6),
 error=Color(0xFFC93040),onError=Color.White
)
// Graphite, warm yellow and faceted diamond silver.
val SocialDarkColors = darkColorScheme(
    primary=Color(0xFFFFD85A), onPrimary=Color(0xFF272109),
    primaryContainer=Color(0xFF484024), onPrimaryContainer=Color(0xFFFFEDAA),
    inversePrimary=Color(0xFF705D00),
    secondary=Color(0xFFDCE7F3), onSecondary=Color(0xFF202831),
    secondaryContainer=Color(0xFF343D48), onSecondaryContainer=Color(0xFFEAF2FC),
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
