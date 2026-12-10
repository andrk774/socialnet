package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MusicEqualizerControls(session: MusicSession) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("Режим", style = MaterialTheme.typography.titleMedium)
            Text(
                MusicEqualizer.preset(session.eqMode)?.title ?: "Свой режим",
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        Switch(checked = session.eqRequested, onCheckedChange = session::equalize,
            modifier = Modifier.semantics { contentDescription = "Эквалайзер" })
    }
    Text("Выберите звучание", style = MaterialTheme.typography.titleSmall)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MusicEqualizer.presets.forEach { preset ->
            FilterChip(
                selected = session.eqMode == preset.id,
                onClick = { session.selectEqualizer(preset.id) },
                label = { Text(preset.title) },
            )
        }
        FilterChip(
            selected = session.eqMode == MusicEqualizer.CUSTOM,
            onClick = { session.selectEqualizer(MusicEqualizer.CUSTOM) },
            label = { Text("Свой режим") },
        )
    }
    Spacer(Modifier.height(8.dp))
    Text(
        MusicEqualizer.preset(session.eqMode)?.description ?: "Настройте частоты по своему вкусу.",
        style = MaterialTheme.typography.bodyMedium,
    )
    if (session.eqStatus.isNotBlank()) {
        Text(session.eqStatus, Modifier.padding(vertical = 12.dp), style = MaterialTheme.typography.bodySmall)
    } else if (session.bands.isEmpty()) {
        Text("Режим сохранён. Начните воспроизведение, чтобы настроить частоты.",
            Modifier.padding(vertical = 12.dp), style = MaterialTheme.typography.bodySmall)
    }
    session.bands.forEachIndexed { index, band ->
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("${band.first} Гц", style = MaterialTheme.typography.bodyMedium)
            Text("${band.second / 100f} дБ", style = MaterialTheme.typography.bodyMedium)
        }
        Slider(
            modifier = Modifier.semantics { contentDescription = "Частота ${band.first} Гц" },
            value = band.second.toFloat(),
            onValueChange = { session.band(index, it.toInt()) },
            onValueChangeFinished = session::saveEqualizerCustom,
            valueRange = session.eqMinimum.toFloat()..session.eqMaximum.toFloat(),
            enabled = session.eqEnabled && session.eqMinimum < session.eqMaximum,
        )
    }
    TextButton(onClick = { session.selectEqualizer("flat") }) { Text("Вернуть ровный звук") }
}
