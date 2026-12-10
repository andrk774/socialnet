package com.socialnet.mobile

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.Locale
import java.time.Duration

internal fun assistantHealthAggregateRequest(
    source: AssistantHealthSource,
    range: AssistantHealthRange,
    selected: Set<AssistantHealthMetric>,
    granted: Set<String>
): AggregateRequest {
    require(!range.allTime || HEALTH_HISTORY_PERMISSION in granted) { "Для периода «Всё время» разрешите чтение истории Health Connect." }
    val allowed = selected.filter { it.permission in granted }
    require(allowed.isNotEmpty()) { "Разрешите чтение хотя бы одного выбранного показателя." }
    val metrics = buildSet {
        allowed.forEach { when (it) {
            AssistantHealthMetric.STEPS -> add(StepsRecord.COUNT_TOTAL)
            AssistantHealthMetric.DISTANCE -> add(DistanceRecord.DISTANCE_TOTAL)
            AssistantHealthMetric.EXERCISE -> add(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL)
            AssistantHealthMetric.SLEEP -> add(SleepSessionRecord.SLEEP_DURATION_TOTAL)
            AssistantHealthMetric.HEART_RATE -> { add(HeartRateRecord.BPM_AVG); add(HeartRateRecord.BPM_MIN); add(HeartRateRecord.BPM_MAX) }
        } }
    }
    return AggregateRequest(metrics, if (range.allTime) TimeRangeFilter.before(range.end) else TimeRangeFilter.between(range.start, range.end),
        dataOriginFilter = setOf(DataOrigin(source.packageName)))
}

internal class HealthConnectAccess(context: Context) : AssistantHealthAccess {
    private val context = context.applicationContext
    private val client by lazy { HealthConnectClient.getOrCreate(context) }

    override fun availability() = when (HealthConnectClient.getSdkStatus(context)) {
        HealthConnectClient.SDK_AVAILABLE -> AssistantHealthAvailability.AVAILABLE
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> AssistantHealthAvailability.UPDATE_REQUIRED
        else -> AssistantHealthAvailability.UNAVAILABLE
    }

    override suspend fun grantedPermissions(): Set<String> =
        if (availability() == AssistantHealthAvailability.AVAILABLE) client.permissionController.getGrantedPermissions() else emptySet()

    override suspend fun disconnect() { client.permissionController.revokeAllPermissions() }

    override fun historyAvailable(): Boolean = availability() == AssistantHealthAvailability.AVAILABLE &&
        client.features.getFeatureStatus(HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_HISTORY) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE

    private suspend fun sleepDuration(source: AssistantHealthSource, range: AssistantHealthRange): String? {
        val sessions = mutableListOf<AssistantSleepSession>()
        var page: String? = null
        // Read the previous night as well: an aggregate starting at midnight cuts it.
        val filter = TimeRangeFilter.between(range.start.minus(Duration.ofDays(2)), range.end)
        repeat(20) {
            val response = client.readRecords(ReadRecordsRequest(
                recordType = SleepSessionRecord::class, timeRangeFilter = filter,
                dataOriginFilter = setOf(DataOrigin(source.packageName)), pageSize = 200, pageToken = page))
            sessions.addAll(response.records.map { AssistantSleepSession(it.startTime, it.endTime) })
            page = response.pageToken
            if (page == null) return assistantSleepDuration(sessions, range)?.let(::assistantSleepDurationText)
        }
        error("Слишком много записей сна. Выберите меньший период.")
    }

    override suspend fun read(source: AssistantHealthSource, range: AssistantHealthRange, selected: Set<AssistantHealthMetric>) = withContext(Dispatchers.IO) {
        require(selected.isNotEmpty()) { "Выберите показатели." }
        check(availability() == AssistantHealthAvailability.AVAILABLE) { "Health Connect недоступен." }
        check(!range.allTime || historyAvailable()) { "Обновите Health Connect для чтения всей истории." }
        val granted = grantedPermissions()
        val allowed = selected.filter { it.permission in granted }
        require(allowed.isNotEmpty()) { "Разрешите чтение выбранных показателей." }
        val separateSleep = !range.allTime && AssistantHealthMetric.SLEEP in allowed
        val aggregateSelected = if (separateSleep) allowed.toSet() - AssistantHealthMetric.SLEEP else allowed.toSet()
        val result = if (aggregateSelected.isNotEmpty()) client.aggregate(assistantHealthAggregateRequest(source, range, aggregateSelected, granted)) else null
        val sleep = if (separateSleep) sleepDuration(source, range) else null
        val values = allowed.associateWith { when (it) {
            AssistantHealthMetric.STEPS -> result?.get(StepsRecord.COUNT_TOTAL)?.toString()
            AssistantHealthMetric.DISTANCE -> result?.get(DistanceRecord.DISTANCE_TOTAL)?.inKilometers?.let { km -> String.format(Locale.ROOT, "%.2f км", km) }
            AssistantHealthMetric.EXERCISE -> result?.get(ExerciseSessionRecord.EXERCISE_DURATION_TOTAL)?.let { duration -> "${duration.toMinutes()} мин" }
            AssistantHealthMetric.SLEEP -> if (separateSleep) sleep else result?.get(SleepSessionRecord.SLEEP_DURATION_TOTAL)?.let(::assistantSleepDurationText)
            AssistantHealthMetric.HEART_RATE -> listOf(
                result?.get(HeartRateRecord.BPM_AVG)?.let { bpm -> "средний $bpm" },
                result?.get(HeartRateRecord.BPM_MIN)?.let { bpm -> "минимум $bpm" },
                result?.get(HeartRateRecord.BPM_MAX)?.let { bpm -> "максимум $bpm" }
            ).filterNotNull().takeIf { parts -> parts.isNotEmpty() }?.joinToString(", ")?.plus(" уд/мин")
        } }
        val summary = AssistantHealthSummary(source, range, selected.toSet(), granted, values)
        check(summary.permissionsStillGranted(grantedPermissions())) { "Разрешения изменились. Получите сводку заново." }
        summary
    }
}
