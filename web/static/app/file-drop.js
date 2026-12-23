// Only intercept files. Normal text paste, links and component drag gestures stay native.
export function fileDrop(add, disabled = false) {
    const hasFiles = (event) => event.dataTransfer?.types.includes("Files");
    const insideDialog = (event) => {
        const dialog = event.target?.closest("dialog");
        return dialog && event.currentTarget.contains(dialog);
    };
    const clear = (event) => event.currentTarget.removeAttribute("data-sn-drop");
    return {
        onPaste(event) {
            const files = Array.from(event.clipboardData?.files ?? []);
            if (event.defaultPrevented || !files.length || insideDialog(event))
                return;
            event.preventDefault();
            if (!disabled)
                add(files);
        },
        onDragOver(event) {
            if (event.defaultPrevented || !hasFiles(event))
                return;
            event.preventDefault();
            const allowed = !disabled && !insideDialog(event);
            event.dataTransfer.dropEffect = allowed ? "copy" : "none";
            if (allowed)
                event.currentTarget.setAttribute("data-sn-drop", "");
        },
        onDragLeave(event) {
            if (!event.currentTarget.contains(event.relatedTarget))
                clear(event);
        },
        onDrop(event) {
            clear(event);
            if (event.defaultPrevented || !hasFiles(event))
                return;
            event.preventDefault();
            const files = Array.from(event.dataTransfer?.files ?? []);
            if (!disabled && files.length && !insideDialog(event))
                add(files);
        }
    };
}
