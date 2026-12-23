package com.socialnet.mobile

internal data class AssistantTurn(val role: String, val content: String, val sensitive: Boolean = false)

/** Only this assistant's completed pairs; never the user's private chat history. */
internal fun assistantContext(turns: List<AssistantTurn>): List<AssistantTurn> {
    val result = mutableListOf<AssistantTurn>()
    var count = 0
    for (index in turns.size - 2 downTo 0 step 2) {
        val pair = turns.subList(index, index + 2)
        // Both the health summary and the answer derived from it require fresh consent.
        // Stop at this boundary instead of creating a misleading, discontinuous history.
        if (pair.any { it.sensitive }) break
        if (pair[0].role != "user" || pair[1].role != "assistant") break
        val sizes = pair.map { it.content.codePointCount(0, it.content.length) }
        val size = sizes.sum()
        if (result.size >= 20 || count + size > 24000 || sizes.any { it > 12000 } || pair.any { it.content.isBlank() }) break
        result.addAll(0, pair)
        count += size
    }
    return result
}

internal val assistantSuggestions = listOf(
    "Публикация" to "Помоги подготовить публикацию для SocialNet. Сначала уточни тему и аудиторию, затем предложи черновик без выдуманных фактов.",
    "Подпись к фото или клипу" to "Помоги написать подпись к фото или клипу. Сначала попроси меня описать содержание: само изображение или видео тебе не передаётся.",
    "Анкета и заявка" to "Помоги составить короткую анкету или форму заявки. Сначала уточни её цель и аудиторию, затем предложи вопросы и отметь, какие необязательны. Не запрашивай лишние персональные данные.",
    "Вопросы подписчикам" to "Предложи пять доброжелательных вопросов подписчикам для обсуждения. Сначала уточни тему сообщества. Не проси раскрывать личные данные.",
    "Эмодзи-статус" to "Помоги придумать короткий статус с одним эмодзи. Сначала уточни настроение или тему. Предложи пять вариантов, ничего не публикуй.",
    "Общие интересы" to "Помоги придумать темы для общения по интересам, которые я сам перечислю. Сначала попроси список интересов. Не делай выводов о людях и не утверждай, что изучил их профили.",
    "Исправить текст" to "Исправь орфографию и стиль, сохрани смысл и тон. Перечисли важные изменения. Мой текст\n",
    "Перевод" to "Переведи на выбранный мной язык. Сохрани имена и числа. Язык и текст\n",
    "Краткий пересказ" to "Выдели главное из текста, отдели факты от предположений. Если контекста мало, объясни, чего не хватает. Текст\n",
    "Сравнение и таблицы" to "Сравни приведённые данные по одинаковым критериям. Укажи пропуски и обоснуй выводы конкретными строками. Данные\n",
    "План" to "Разбей задачу на шаги, укажи зависимости и предложи сроки. Если нужно, уточни ограничения. Задача\n",
    "Разобрать код" to "Объясни назначение этого фрагмента, предложи упрощения и примеры проверок. Код\n",
)
