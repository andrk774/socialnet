import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { ActionAnimations, MarkEffect, Self, patch } from "./api.js";
import { MarkIcon, MarkKind } from "./actionmarks.js";
import { useLocale } from "./i18n.js";
import { applyAnimations } from "./session.js";

const themes = [
  ["system","Как в системе","System","M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM12 17v4m-4 0h8"],
  ["light","Светлая","Light","M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 0-10 0 5 5 0 0 0 10 0Z"],
  ["dark","Тёмная","Dark","M21 14A9.3 9.3 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z"],
];

export function ThemePicker({value,onChange}:{value:string;onChange:(value:string)=>void}) {
  const en = useLocale()==="en";
  return <div class="settings-row appearance-theme">
    <span id="theme-label">{en ? "Theme" : "Тема"}</span>
    <div class="theme-track" role="group" aria-labelledby="theme-label" data-mode={value}>
      {themes.map(([id,ru,label,path]) => <button type="button" key={id} aria-pressed={value===id} onClick={()=>onChange(id)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={path}/></svg>
        {en ? label : ru}
      </button>)}
    </div>
  </div>;
}

const effects: MarkEffect[] = ["classic","spark","glow","bubbles","off"];
type Choices = Partial<Omit<ActionAnimations,"revision">>;
function EffectPicker({kind,value,choose,busy}:{
  kind: MarkKind; value: MarkEffect; choose:(value: MarkEffect)=>void; busy:boolean;
}) {
  const en = useLocale()==="en";
  const heart = kind==="heart";
  const title = heart ? (en ? "Likes" : "Лайки") : (en ? "Bookmarks" : "Закладки");
  const labels = en
    ? {classic:heart?"Heartbeat":"Bounce",spark:"Sparks",glow:"Glow",bubbles:"Bubbles",off:"No animation"}
    : {classic:heart?"Пульс":"Прыжок",spark:"Искры",glow:"Свечение",bubbles:"Пузырьки",off:"Без анимации"};
  const [replay,play] = useState(0);
  const [playing,setPlaying] = useState<MarkEffect>("off");
  function preview(effect:MarkEffect) {
    setPlaying(matchMedia("(prefers-reduced-motion: reduce)").matches ? "off" : effect);
    play(n=>n+1);
  }
  return <div class={`effect-card for-${kind}`} data-kind={kind} role="group" aria-label={title}>
    <div class="effect-heading">
      <strong>{title}</strong>
      <button type="button" class="effect-preview" disabled={value==="off"}
        aria-label={`${title} · ${en ? "Preview" : "Посмотреть"} · ${labels[value]}`}
        onClick={()=>preview(value)}>
        <MarkIcon key={replay} kind={kind} active effect={value===playing ? playing : "off"} done={()=>setPlaying("off")}/>
      </button>
    </div>
    <div class="effect-options">
      {effects.map(id=><button type="button" key={id} data-choice={id} aria-pressed={value===id} disabled={busy}
        onClick={()=>{choose(id);preview(id);}}>
        <span class="effect-dot" aria-hidden="true"/>{labels[id]}
      </button>)}
    </div>
  </div>;
}

export function AnimationSettings({user}:{user:Self}) {
  const en = useLocale()==="en";
  const [draft, edit] = useState<Choices>({});
  const [status,setStatus] = useState<"idle"|"busy"|"saved"|"error">("idle");
  const saved = user.animations ?? {heart:"classic",bookmark:"classic",cursor_trail:false,revision:0};
  const kinds:MarkKind[] = ["heart","bookmark"];
  const changes:Choices = {};
  for (const kind of kinds) {
    if (draft[kind] && draft[kind]!==saved[kind]) changes[kind]=draft[kind];
  }
  const trail = draft.cursor_trail ?? saved.cursor_trail;
  if (trail!==saved.cursor_trail) changes.cursor_trail=trail;
  // When another device saves our draft value, stop treating it as a local edit.
  // Later updates to that same field must still apply.
  useEffect(()=>{
    edit(current=>{
      const next={...current};
      if (next.heart===saved.heart) delete next.heart;
      if (next.bookmark===saved.bookmark) delete next.bookmark;
      if (next.cursor_trail===saved.cursor_trail) delete next.cursor_trail;
      return Object.keys(next).length===Object.keys(current).length ? current : next;
    });
  },[saved.revision]);
  const dirty=Object.keys(changes).length>0;
  const busy=status==="busy";
  function choose(kind:MarkKind,effect:MarkEffect) {
    setStatus("idle");
    edit({...changes,[kind]:effect===saved[kind] ? undefined : effect});
  }
  function toggleTrail() {
    setStatus("idle");
    edit({...changes, cursor_trail: trail===saved.cursor_trail ? !trail : undefined});
  }
  async function save() {
    if (!dirty || busy) return;
    setStatus("busy");
    try {
      const result=await patch<ActionAnimations>("/users/me/animations",changes);
      applyAnimations(user.id,result);
      edit({});
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }

  return <div class="animation-settings" aria-labelledby="effects-title" role="region">
    <h2 id="effects-title">{en?"Animations":"Анимации"}</h2>
    <p class="motion-hint">{en?"Tap an effect to preview it. Tap the icon to play it again.":"Нажмите на эффект, чтобы увидеть его. Для повтора нажмите на значок."}</p>
    <p class="motion-reduced">{en?"Your device has reduced motion enabled. You can still save effects.":"На устройстве включено уменьшение движения. Эффекты можно выбрать и сохранить."}</p>
    <div class="effect-grid">
      {kinds.map(kind => <EffectPicker key={kind} kind={kind} value={changes[kind]??saved[kind]} busy={busy}
        choose={value=>choose(kind,value)}/>)}
    </div>
    <div class="trail-setting" data-on={String(trail)}>
      <svg viewBox="0 0 58 42" width="54" height="42" aria-hidden="true" fill="none" stroke-linecap="round">
        <defs><linearGradient id="trail-colors"><stop stop-color="#b787ff"/><stop offset="1" stop-color="#00cce9"/></linearGradient></defs>
        <path class="trail-sample" d="M3 29C13 31 18 11 27 22S42 22 45 13" stroke="url(#trail-colors)" stroke-width="3"/>
        <path d="M40 6l16 8-7 2-3 7Z" fill="var(--ink)" stroke="var(--surface)" stroke-width="1.6" stroke-linejoin="round"/>
      </svg>
      <div>
        <strong id="trail-label">{en?"Glowing cursor trail":"Светящийся след курсора"}</strong>
        <span id="trail-note">{en?"On computers with a mouse or trackpad":"На компьютере с мышью или трекпадом"}</span>
      </div>
      <button type="button" role="switch" aria-checked={trail} aria-labelledby="trail-label" aria-describedby="trail-note"
        disabled={busy} onClick={toggleTrail}>
        <span aria-hidden="true"/>
      </button>
    </div>
    <div class="effect-footer">
      <span role="status">{status==="saved" ? (en?"Saved to your account":"Сохранено в аккаунте")
        : (en?"Applies on all your devices":"Для всех ваших устройств")}</span>
      <button type="button" class="effect-save" onClick={save} disabled={busy||!dirty}>
        {busy?(en?"Saving…":"Сохраняем…"):(en?"Save":"Сохранить")}
      </button>
    </div>
    {status==="error" && <p role="alert">{en?"Couldn’t save. Try again.":"Не удалось сохранить. Попробуйте ещё раз."}</p>}
  </div>;
}
