const hubOrigin = "https://mangoecosystem.ru";
export const botDirectory = [
    { id: "assistant", name: "Поручения", about: "Задачи и напоминания" },
    { id: "calendar", name: "Календарь", about: "Планы на день" },
    { id: "support", name: "Поддержка", about: "Ответы по справке Mango" },
    { id: "music", name: "Музыка", about: "Управление плеером SocialNet" }
];
export function openBotPanel(draft = "", target) {
    if (target && !botDirectory.some(bot => bot.id === target))
        return;
    const suffix = draft ? "#assistant" : target ? "#" + target : "";
    if (draft && !confirm("Передать первые 180 символов выбранного сообщения в черновик задачи Mango? Сохранение потребует подтверждения."))
        return;
    const dialog = document.createElement("dialog"), frame = document.createElement("iframe"), bar = document.createElement("div");
    dialog.className = "mango-bot-panel";
    dialog.setAttribute("aria-label", "Помощники Mango");
    frame.title = "Чаты с помощниками";
    frame.src = hubOrigin + "/bots/panel" + suffix;
    frame.referrerPolicy = "no-referrer";
    frame.allow = "microphone 'none'; camera 'none'";
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Закрыть";
    close.onclick = () => dialog.close();
    const link = document.createElement("a");
    link.target = "_blank";
    link.href = hubOrigin + "/bots/chat" + suffix;
    link.rel = "noopener";
    link.textContent = "Открыть отдельно";
    bar.append(link, close);
    dialog.append(bar, frame);
    document.body.append(dialog);
    const receive = (e) => {
        if (e.origin !== hubOrigin || !frame.contentWindow || e.source !== frame.contentWindow)
            return;
        if (e.data?.type === "mango.ready") {
            frame.contentWindow.postMessage({ type: "mango.host", draft: draft.slice(0, 180) }, hubOrigin);
            draft = "";
        }
        if (e.data?.type === "mango.player" && ["toggle", "next", "previous"].includes(e.data.op)) {
            let label = "Сначала включите трек в SocialNet.";
            const detail = { op: String(e.data.op), report: (name) => { label = name; } };
            window.dispatchEvent(new CustomEvent("mango-player-command", { detail }));
            frame.contentWindow.postMessage({ type: "mango.track", label }, hubOrigin);
        }
    };
    window.addEventListener("message", receive);
    dialog.onclose = () => { window.removeEventListener("message", receive); dialog.remove(); };
    dialog.showModal();
}
