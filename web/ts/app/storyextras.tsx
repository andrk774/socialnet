import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine } from "./ui.js";

type Song = { id: string; title: string; artist: string };
export type Ballot = { choice: number; tallies: number[] };
export interface ExtraFields extends Partial<Ballot> {
  music?: Song & { url: string };
  options?: string[];
}

export function StorySoundPicker({ value, change }: { value: string; change: (id:string)=>void }) {
  const [items, setItems] = useState<Song[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function load() {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await get<{items: Song[]}>("/music/catalog");
      setItems(result.items || []);
    } catch (e) { setError(e); }
    finally { setBusy(false); }
  }
  if (!items?.length) return <div>
    <button type="button" class="ghost" disabled={busy} onClick={load}>
      {busy ? "Загружаем музыку…" : items ? "Обновить список треков" : "Добавить музыку"}
    </button>
    {items && <small>В каталоге пока нет треков</small>}
    <ErrorLine error={error}/>
  </div>;
  return <label>Музыка к фото
    <select value={value} onChange={e=>change(e.currentTarget.value)}>
      <option value="">Без музыки</option>
      {items.map(track=><option key={track.id} value={track.id}>{track.artist} — {track.title}</option>)}
    </select>
  </label>;
}

type Props = {
  story: ExtraFields & {id:number; caption:string};
  mine: boolean;
  pause: ()=>void;
  saved: (b:Ballot)=>void;
};
export function StoryExtras({ story, mine, pause, saved }: Props) {
  const { music, options, choice, tallies } = story;
  const player = useRef<HTMLAudioElement>(null);
  const [busy,setBusy] = useState(false);
  const [unavailable, setUnavailable]=useState(false);
  const [error,setError] = useState<unknown>();
  useEffect(()=>{
    const audio = player.current;
    if (!audio) return;
    const hide = ()=>{ if (document.hidden) audio.pause(); };
    document.addEventListener("visibilitychange", hide);
    return ()=>{ document.removeEventListener("visibilitychange", hide); audio.pause(); };
  },[music?.url]);
  if (!music && !options?.length) return null;
  async function vote(next:number) {
    if (mine || busy || next === choice) return;
    pause();
    setBusy(true);
    setError(undefined);
    try { saved(await put<Ballot>(`/stories/${story.id}/vote`,{choice:next})); }
    catch (e) { setError(e); }
    finally { setBusy(false); }
  }
  const total = tallies?.reduce((sum,n)=>sum+n,0) || 0;
  return <section class="story-extras" onFocusIn={pause} onPointerDown={pause}>
    {music && <div>
      <strong>{music.artist} — {music.title}</strong>
      <audio controls ref={player} preload="none" src={music.url} aria-label={music.title}
        onPlay={pause} onError={()=>setUnavailable(true)}/>
      {unavailable && <small role="alert">Трек недоступен</small>}
    </div>}
    {!!options?.length && <div role="group" aria-label={story.caption}>
      <strong>{story.caption}</strong>
      {options.map((option,i)=><button key={i} type="button" aria-pressed={choice===i+1}
        disabled={mine || busy} onClick={()=>vote(i+1)}>
        <span>{option}</span><b>{tallies?.[i] || 0}</b>
      </button>)}
      <small role="status">Голосов · {total}{choice ? " · Выбор можно изменить" : ""}</small>
    </div>}
    <ErrorLine error={error}/>
  </section>;
}
