import { GalleryImage } from "./gallerymotion.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Attachment, Message, UserCard, fullName } from "./api.js";
import { Avatar, Time } from "./ui.js";

interface PhotoContext {
  photos: Attachment[];
  message: Message;
  sender?: UserCard | null;
  onReply: () => void;
}

export function ChatPhoto({ photo, ...context }: PhotoContext & { photo: Attachment }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" class="chat-photo" aria-label="Открыть фотографию" aria-haspopup="dialog" onClick={() => setOpen(true)}>
    <img src={photo.thumb_url || photo.url} alt="Фотография в сообщении" loading="lazy" />
  </button>{open && <ChatPhotoViewer {...context} initialIndex={Math.max(0, context.photos.indexOf(photo))} close={() => setOpen(false)} />}</>;
}

function ChatPhotoViewer({ photos, message, sender, onReply, initialIndex, close }: PhotoContext & { initialIndex: number; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const move = (step: number) => { setIndex(i => (i + step + photos.length) % photos.length); setZoom(false); setFailed(false); };
  useEffect(() => {
    const el = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => { el.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialog} class="library-viewer detailed-viewer chat-photo-viewer" aria-label="Просмотр фотографии" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }} onKeyDown={e => {
    if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
  }}>
    <button type="button" class="photo-view-close" aria-label="Закрыть просмотр" onClick={close} autoFocus>×</button>
    <div class="photo-view-media">
      <div class={`photo-view-image${zoom ? " is-zoomed" : ""}`}>
        {failed ? <div class="chat-photo-error" role="alert"><p>Не удалось загрузить фотографию.</p><button type="button" onClick={() => { setAttempt(n => n + 1); setFailed(false); }}>Повторить загрузку</button></div> : <GalleryImage step={move} key={attempt} photos={photos} index={index} zoom={zoom} label={`Фотография ${index + 1} из ${photos.length}`} failed={()=>setFailed(true)}/>}
        {photos.length > 1 && <><button type="button" class="photo-view-prev" aria-label="Предыдущая фотография" onClick={() => move(-1)}>‹</button><button type="button" class="photo-view-next" aria-label="Следующая фотография" onClick={() => move(1)}>›</button></>}
      </div>
      <footer class="photo-view-footer"><span aria-live="polite">Фото из переписки · {index + 1} из {photos.length}</span>
        <button type="button" aria-pressed={zoom} onClick={() => setZoom(!zoom)} disabled={failed}>{zoom ? "Вписать в экран" : "Увеличить"}</button>
        <a href={photos[index].url} target="_blank" rel="noopener noreferrer" data-external>Открыть оригинал ↗</a>
      </footer>
    </div>
    <aside class="photo-view-details">
      <header>{sender && <Avatar user={sender} size={48} />}<div>{sender ? <a href={`/u/${sender.username}`}>{fullName(sender)}</a> : <strong>Участник #{message.sender_id}</strong>}<br/><Time iso={message.created_at} /></div></header>
      {message.body && <p class="chat-photo-caption">{message.body}</p>}
      <div class="chat-photo-context"><strong>Фотография из сообщения</strong><p>Ответ появится в этой переписке.</p></div>
      <div class="chat-photo-reply"><button type="button" onClick={() => { close(); onReply(); }}>Ответить на сообщение</button></div>
    </aside>
  </dialog>;
}
