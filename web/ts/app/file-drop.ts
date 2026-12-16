// Only intercept files. Normal text paste, links and component drag gestures stay native.
export function fileDrop(add: (files: File[]) => void, disabled = false) {
  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files");
  const insideDialog = (event: Event) => {
    const dialog = (event.target as Element)?.closest("dialog");
    return dialog && (event.currentTarget as HTMLElement).contains(dialog);
  };
  const clear = (event: Event) => (event.currentTarget as HTMLElement).removeAttribute("data-sn-drop");
  return {
    onPaste(event: ClipboardEvent) {
      const files = Array.from(event.clipboardData?.files ?? []);
      if (event.defaultPrevented || !files.length || insideDialog(event)) return;
      event.preventDefault();
      if (!disabled) add(files);
    },
    onDragOver(event: DragEvent) {
      if (event.defaultPrevented || !hasFiles(event)) return;
      event.preventDefault();
      const allowed = !disabled && !insideDialog(event);
      event.dataTransfer!.dropEffect = allowed ? "copy" : "none";
      if (allowed) (event.currentTarget as HTMLElement).setAttribute("data-sn-drop", "");
    },
    onDragLeave(event: DragEvent) {
      if (!(event.currentTarget as Element).contains(event.relatedTarget as Node | null)) clear(event);
    },
    onDrop(event: DragEvent) {
      clear(event);
      if (event.defaultPrevented || !hasFiles(event)) return;
      event.preventDefault();
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (!disabled && files.length && !insideDialog(event)) add(files);
    }
  };
}
