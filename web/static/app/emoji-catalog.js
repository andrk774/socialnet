export const reactionIcons = ["❤️", "🔥", "😂", "👍", "💩", "⁉️", "😭", "😡", "👎", "👌", "😁", "🤔", "🙏", "😘", "😍", "🎉", "🤡", "🤝", "😮", "😢", "😎", "😇", "🐺", "😈", "😴", "😜", "🙄", "💔", "😌", "👋", "😩", "😥", "😳", "👀", "🌚", "💯", "💃", "😯", "✅", "🏆", "🤣", "🥳", "🥰", "🤗", "😅", "😬", "🤯", "😱", "💪", "👏", "✨", "🌟", "🥹", "💖", "🫶", "💋", "😋", "😏", "😑", "🤦", "😊", "🚀", "⭐", "🫡", "😄", "🥭", "🌈", "🎁", "💡", "🐱", "🦋", "🍀"];
export const emojiSections = { "Лица": "😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤨 🧐 🤓 😎 🤩 🥳 🤗 🤔 🤫 🤭 🫡 😐 😏 🙄 😬 😳 🥺 😢 😭 😡 🤯 🥶 😱 😴 😮 🤠 🥹 🫠 🤤", "Жесты": "👍 👎 👏 🙌 👐 🤲 🙏 🤝 💪 👌 🤌 ✌️ 🤞 🤘 🤟 👋 ✋ 🖐️ 💅 👀 👂 👊 ✊ 🤛 🤜 👇 👆 👉 👈 🤦 🤷 💃 🕺", "Любовь": "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💞 💖 💗 💓 💘 💝 💌 💋 💐 🌹 🌷 🌻 🌸", "Природа": "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐧 🐣 🦄 🦋 🐝 🦉 🐬 🐳 🐙 🐞 🐢 ☀️ 🌙 ⭐ 🌈 ❄️ 🌊 🍀 🌵 🌴", "Еда": "🥭 🍎 🍊 🍋 🍒 🍉 🍓 🥝 🍑 🍍 🍇 🥑 🥕 🍅 🍕 🍟 🍔 🍿 🍣 🍜 🧁 🎂 🍩 🍫 🍦 🍪 ☕ 🧋 🥂", "Праздник": "🎉 🎊 🥇 🏆 🎈 🎁 🎀 🎆 ⚽ 🏀 🎮 🎨 🎤 🎧 🎵 🎶 🎸 🎬 🎭 🎯 🎲 🎪 📸 🚀 🚗 ✈️ 🚲 🏠 🗺️ 🌍 👑 🕶️", "Знаки": "🔥 ✨ 💫 💥 💯 ✅ ❌ ❓ ❗ 💡 💬 📢 📍 📌 📅 ⏰ 🔔 🔑 💎 ⚡ 🎓 💻 📱 📎 🔍 📚 📝 ✉️ 🛡️ 🚩 🆗 🆕 🆒 ♻️" };
export const stampLabels = { "🥭": "Привет!", "😎": "Круто!", "❤️": "Обнимаю", "👏": "Браво!", "😂": "Не могу!", "🔥": "Огонь!", "🚀": "Погнали!", "🐱": "Мур!", "🎉": "Ура!", "🤝": "Идёт!", "🙏": "Спасибо!", "😴": "Спокойной!" };
export async function stampFile(icon, label) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const c = canvas.getContext("2d");
    if (!c)
        throw Error("Не удалось создать стикер");
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (const [r, color] of [[205, "white"], [193, "#ffe19b"]]) {
        c.fillStyle = color;
        c.beginPath();
        c.arc(256, 213, r, 0, Math.PI * 2);
        c.fill();
    }
    c.fillStyle = "#1b2431";
    c.font = '275px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    c.fillText(icon, 256, 220, 350);
    c.translate(256, 408);
    c.rotate(-.087);
    for (const [w, h, color] of [[470, 142, "white"], [450, 122, "#185748"]]) {
        c.fillStyle = color;
        c.beginPath();
        c.roundRect(-w / 2, -h / 2, w, h, 50);
        c.fill();
    }
    c.fillStyle = "white";
    c.font = "bold 74px system-ui";
    c.fillText(label, 0, -3, 400);
    const blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error("Не удалось сохранить стикер")), "image/png"));
    return new File([blob], "mango-stamp.png", { type: "image/png" });
}
