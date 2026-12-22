package com.socialnet.mobile

import android.graphics.*
import java.io.ByteArrayOutputStream

internal val emojiSections = linkedMapOf(
    "Лица" to "😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤨 🧐 🤓 😎 🤩 🥳 🤗 🤔 🤫 🤭 🫡 😐 😏 🙄 😬 😳 🥺 😢 😭 😡 🤯 🥶 😱 😴 😮 🤠 🥹 🫠 🤤",
    "Жесты" to "👍 👎 👏 🙌 👐 🤲 🙏 🤝 💪 👌 🤌 ✌️ 🤞 🤘 🤟 👋 ✋ 🖐️ 💅 👀 👂 👊 ✊ 🤛 🤜 👇 👆 👉 👈 🤦 🤷 💃 🕺",
    "Любовь" to "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💞 💖 💗 💓 💘 💝 💌 💋 💐 🌹 🌷 🌻 🌸",
    "Природа" to "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐧 🐣 🦄 🦋 🐝 🦉 🐬 🐳 🐙 🐞 🐢 ☀️ 🌙 ⭐ 🌈 ❄️ 🌊 🍀 🌵 🌴",
    "Еда" to "🥭 🍎 🍊 🍋 🍒 🍉 🍓 🥝 🍑 🍍 🍇 🥑 🥕 🍅 🍕 🍟 🍔 🍿 🍣 🍜 🧁 🎂 🍩 🍫 🍦 🍪 ☕ 🧋 🥂",
    "Праздник" to "🎉 🎊 🥇 🏆 🎈 🎁 🎀 🎆 ⚽ 🏀 🎮 🎨 🎤 🎧 🎵 🎶 🎸 🎬 🎭 🎯 🎲 🎪 📸 🚀 🚗 ✈️ 🚲 🏠 🗺️ 🌍 👑 🕶️",
    "Знаки" to "🔥 ✨ 💫 💥 💯 ✅ ❌ ❓ ❗ 💡 💬 📢 📍 📌 📅 ⏰ 🔔 🔑 💎 ⚡ 🎓 💻 📱 📎 🔍 📚 📝 ✉️ 🛡️ 🚩 🆗 🆕 🆒 ♻️"
)
internal val faceEmoji = "😎 🤩 😂 😍 🥳 🥰 😇 😜 🥹 🤠 🤓 🥸 🤡 👽 🤖 👻 💩 😈 🐱 🐶 🦊 🐼 🐸 🦁 🐯 🐻 🐵 🦄 🥭 🌞 ❤️ ⭐ 🔥 🌈 🌸 🦋".split(" ")
internal val stampLabels = linkedMapOf(
    "🥭" to "Привет!",
    "😎" to "Круто!",
    "❤️" to "Обнимаю",
    "👏" to "Браво!",
    "😂" to "Не могу!",
    "🔥" to "Огонь!",
    "🚀" to "Погнали!",
    "🐱" to "Мур!",
    "🎉" to "Ура!",
    "🤝" to "Идёт!",
    "🙏" to "Спасибо!",
    "😴" to "Спокойной!"
)

internal fun stampPng(icon: String):ByteArray {
    val label=stampLabels.getValue(icon)
    val bitmap=Bitmap.createBitmap(512,512,Bitmap.Config.ARGB_8888)
    try {
        val c=Canvas(bitmap)
        val p=Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign=Paint.Align.CENTER }
        p.color=Color.WHITE
        c.drawCircle(256f,213f,205f,p)
        p.color=0xffffe19b.toInt()
        c.drawCircle(256f,213f,193f,p)
        p.textSize=275f
        c.drawText(icon,256f,213f-(p.ascent()+p.descent())/2f,p)
        c.rotate(-5f,256f,408f)
        p.color=Color.WHITE
        c.drawRoundRect(21f,337f,491f,479f,60f,60f,p)
        p.color=0xff185748.toInt()
        c.drawRoundRect(31f,347f,481f,469f,52f,52f,p)
        p.color=Color.WHITE
        p.typeface=Typeface.DEFAULT_BOLD
        p.textSize=74f
        if(p.measureText(label)>400f)p.textSize*=400f/p.measureText(label)
        c.drawText(label,256f,408f-(p.ascent()+p.descent())/2f,p)
        return ByteArrayOutputStream().use {
            check(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))
            it.toByteArray()
        }
    } finally { bitmap.recycle() }
}
