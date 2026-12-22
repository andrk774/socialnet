package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class RoutinesTest {
    @Test fun wakeOnlyAtStartAndBounded() {
        assertEquals("пауза", mangoWake("Окей, Манго, пауза"))
        assertEquals("Маршрут до Парка", mangoWake("okay Mango Маршрут до Парка"))
        assertEquals("", mangoWake("Окей Манго!"))
        assertNull(mangoWake("Я сказал Окей Манго, пауза"))
        assertNull(mangoWake("Окей манговый сок"))
        assertNull(mangoWake("Окей Манго " + "a".repeat(300)))
        assertEquals(RoutineAction.TORCH_ON, parseRoutineStep("включи фонарик")?.action)
        assertEquals(RoutineAction.PLAY, parseRoutineStep("включи музыку")?.action)
        assertEquals(RoutineAction.ON, parseRoutineStep("Включи Свет в спальне")?.action)
        assertEquals("Свет в спальне", parseRoutineStep("Выключи Свет в спальне")?.value)
        assertNull(parseRoutineStep("включи"))
        assertNull(parseRoutineStep("Выключи телефон!"))
        assertNull(parseRoutineStep("выключи экран телефона"))
    }
    @Test fun selectionAndConnectionBoundaries() {
        assertArrayEquals(byteArrayOf(1,2), boundedSelection(byteArrayOf(1,2).inputStream(),2))
        assertThrows(IllegalArgumentException::class.java) { boundedSelection(ByteArray(3).inputStream(),2) }
        assertEquals("iot.example",homeOrigin("https://iot.example:8443/").host)
        listOf("http://iot.example","https://user@iot.example","https://iot.example/path",
            "https://iot.example/?test","https://iot.example/#test").forEach {
            assertThrows(IllegalArgumentException::class.java) { homeOrigin(it) }
        }
    }
    @Test fun startersAndAliases() {
        starterRoutines.forEach { assertNull(routineError(it, starterRoutines - it)) }
        assertEquals(listOf(RoutineAction.PLAY, RoutineAction.ROUTE),
            planRoutine(" ИДУ   На Работу! ", starterRoutines)!!.map { it.action })
        assertEquals(RoutineAction.DRIVE, parseRoutineStep("за рулем")?.action)
        assertEquals(RoutineAction.PAUSE, parseRoutineStep("поставь на паузу")?.action)
        assertEquals("Центрального парка", parseRoutineStep("Маршрут до Центрального парка")?.value)
    }
    @Test fun explicitBoundaries() {
        assertEquals("07:30", parseRoutineStep("Будильник на 7:30")?.value)
        assertEquals("5", parseRoutineStep("таймер на 5 минут")?.value)
        assertEquals("+71234567890", parseRoutineStep("Позвони +7 (123) 456-78-90")?.value)
        listOf("позвони *123#", "позвони +1;1234", "будильник 24:55", "таймер 0", "таймер 9999",
            "таймер 100 секунд", "пауза\nфото", "запусти file:///tmp", "выключи телефон",
            "Музыка потом сообщения", "нет").forEach { assertNull(it, planRoutine(it, starterRoutines)) }
    }
    @Test fun noScriptOrRecursiveInput() {
        val own = UserRoutine("Моя лента", listOf("Главная"))
        assertNull(routineError(own, starterRoutines))
        assertNotNull(routineError(own, listOf(own.copy(phrase = "моя   ЛЕНТА."))))
        assertNotNull(routineError(own.copy(phrase = "Пауза"), emptyList()))
        assertNotNull(routineError(own.copy(steps = listOf("Чаты", "Продолжить")), emptyList()))
        assertNotNull(routineError(own.copy(steps = List(9) { "Пауза" }), emptyList()))
        assertNull(planRoutine(own.phrase, listOf(own.copy(steps = listOf(own.phrase)))))
        assertEquals(RoutineAction.FEED, planRoutine(own.phrase, listOf(own))!!.single().action)
    }
    @Test fun boundedTextPreview() {
        assertTrue(readAssistantExcerpt("Проверка".byteInputStream()).endsWith("Проверка"))
        val text = readAssistantExcerpt(("а".repeat(3599)+"🙂test").byteInputStream())
        assertTrue(text.length < 4000 && text.contains("начало файла") && text.none { it.isSurrogate() })
        assertThrows(IllegalArgumentException::class.java) { readAssistantExcerpt("abc\u0000".byteInputStream()) }
    }
}
