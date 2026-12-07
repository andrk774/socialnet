import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Attachment } from "./api.js";

export function ChatPhoto({ photo, photos }: { photo: Attachment; photos: Attachment[] }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" class="chat-photo" aria-label="Открыть фотографию" aria-haspopup="dialog" onClick={() => setOpen(true)}>
    <img src={photo.thumb_url || photo.url} alt="Фотография в сообщении" loading="lazy" />
  </button>{open && <ChatPhotoViewer photos={photos} initialIndex={Math.max(0, photos.indexOf(photo))} close={() => setOpen(false)} />}</>;
}

function ChatPhotoViewer({ photos, initialIndex, close }: { photos: Attachment[]; initialIndex: number; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(false);
  const [failed, setFailed] = useState(false);
  const move = (step: number) => { setIndex(i => (i + step + photos.length) % photos.length); setZoom(false); setFailed(false); };
  useEffect(() => {
    const el = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => { el.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialog} class="chat-photo-viewer" aria-label="Просмотр фотографии" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }} onKeyDown={e => {
    if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
  }}>
    <header><span aria-live="polite">Фото {index + 1} из {photos.length}</span><button type="button" aria-label="Закрыть просмотр" onClick={close} autoFocus>×</button></header>
    <div class={`chat-photo-stage${zoom ? " is-zoomed" : ""}`}>
      {failed ? <p role="alert">Не удалось загрузить фотографию. Попробуйте открыть оригинал.</p> : <img key={photos[index].id} src={photos[index].url} alt={`Фотография ${index + 1} из ${photos.length}`} onError={() => setFailed(true)} />}
    </div>
    <footer>{photos.length > 1 && <><button type="button" aria-label="Предыдущая фотография" onClick={() => move(-1)}>‹</button><button type="button" aria-label="Следующая фотография" onClick={() => move(1)}>›</button></>}
      <button type="button" aria-pressed={zoom} onClick={() => setZoom(!zoom)} disabled={failed}>{zoom ? "Вписать в экран" : "Увеличить"}</button>
      <a href={photos[index].url} target="_blank" rel="noopener noreferrer" data-external>Открыть оригинал ↗</a>
    </footer>
  </dialog>;
}
