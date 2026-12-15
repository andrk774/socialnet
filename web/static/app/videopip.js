import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
let closeFloating;
// A preload="none" video has no video track until metadata arrives.
function prepare(v) {
    if (v.readyState >= 1)
        return Promise.resolve();
    return new Promise((resolve, reject) => {
        const finish = () => {
            clearTimeout(timeout);
            v.removeEventListener("loadedmetadata", finish);
            v.removeEventListener("error", finish);
            if (v.readyState >= 1)
                resolve();
            else
                reject();
        };
        const timeout = window.setTimeout(finish, 4500);
        v.addEventListener("loadedmetadata", finish);
        v.addEventListener("error", finish);
        v.preload = "metadata";
        void v.play().catch(() => { if (v.error)
            finish(); });
    });
}
export function useVideoPip(video) {
    const [floating, setFloating] = useState(false), [native, setNative] = useState(false);
    const busy = useRef(false);
    useEffect(() => {
        const v = video.current;
        if (!v)
            return;
        const sync = () => {
            const active = document.pictureInPictureElement === v || v.webkitPresentationMode === "picture-in-picture";
            setNative(active);
            if (active)
                closeFloating?.();
        };
        const events = ["enterpictureinpicture", "leavepictureinpicture", "webkitpresentationmodechanged"];
        events.forEach(e => v.addEventListener(e, sync));
        sync();
        return () => events.forEach(e => v.removeEventListener(e, sync));
    }, [video]);
    useLayoutEffect(() => {
        if (!floating)
            return;
        const stage = video.current?.closest(".video-stage");
        if (!stage)
            return;
        closeFloating?.();
        const restore = () => setFloating(false);
        closeFloating = restore;
        const placeholder = document.createElement("div");
        placeholder.style.height = stage.offsetHeight + "px";
        placeholder.className = "sn-mini-placeholder";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sn-back";
        button.textContent = "Видео в мини-плеере · Вернуть";
        button.onclick = restore;
        placeholder.append(button);
        stage.before(placeholder);
        stage.classList.add("sn-mini-player");
        // The top layer escapes clipped cards without reparenting the playing video.
        if (stage.showPopover && !document.fullscreenElement) {
            try {
                stage.setAttribute("popover", "manual");
                stage.showPopover();
            }
            catch {
                stage.removeAttribute("popover");
            }
        }
        return () => {
            if (closeFloating === restore)
                closeFloating = undefined;
            if (stage.hasAttribute("popover")) {
                try {
                    stage.hidePopover();
                }
                catch { }
                stage.removeAttribute("popover");
            }
            stage.classList.remove("sn-mini-player");
            placeholder.remove();
        };
    }, [floating, video]);
    async function pip() {
        const v = video.current;
        if (!v || busy.current)
            return;
        if (floating) {
            setFloating(false);
            return;
        }
        busy.current = true;
        try {
            if (document.pictureInPictureElement === v) {
                await document.exitPictureInPicture();
                return;
            }
            if (v.webkitPresentationMode === "picture-in-picture") {
                v.webkitSetPresentationMode?.("inline");
                return;
            }
            await prepare(v);
            if (video.current !== v || !v.isConnected)
                return;
            if (document.pictureInPictureEnabled && !v.disablePictureInPicture && typeof v.requestPictureInPicture === "function") {
                try {
                    await v.requestPictureInPicture();
                    return;
                }
                catch { /* Try Safari or the same-page player. */ }
            }
            if (v.webkitSetPresentationMode && v.webkitSupportsPresentationMode?.("picture-in-picture")) {
                v.webkitSetPresentationMode("picture-in-picture");
                return;
            }
        }
        catch {
            if (native)
                return;
        }
        finally {
            busy.current = false;
        }
        if (video.current !== v || !v.isConnected)
            return;
        if (document.fullscreenElement === v.closest(".video-stage") && document.fullscreenElement) {
            await document.exitFullscreen().catch(() => { });
        }
        if (video.current === v && v.isConnected)
            setFloating(true);
    }
    return { pip, floating, native, restore: () => setFloating(false) };
}
