import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useMemo, useRef, useState } from "../vendor/preact/hooks.js";
export { VideoTranscript } from "./videotranscript.js";
import { api, ApiError } from "./api.js";
import { ErrorLine } from "./ui.js";
import { transcript, VideoSheet } from "./videopanel.js";

type Props = {
  id: string;
  captions?: string;
  description?: string;
  title?: string;
  status?: string;
  open?: boolean;
  close?: () => void;
  seek?: (time: number) => void;
};
type Result = { text: string; mode?: "summary" | "extract" | "metadata"; sources?: string[] };

function clock(seconds: number) {
  return Math.floor(seconds/60) + ":" + String(Math.floor(seconds%60)).padStart(2, "0");
}
function excerpt(text: string) {
  const chars = Array.from(text.trim());
  return chars.length > 265 ? chars.slice(0,264).join("") + "…" : chars.join("");
}

// Immediate preview of what the viewer has already received. No inference,
// provider request or charge on opening the panel or on caption refresh.
function moments(captions: string) {
  const seen = new Set<string>();
  const cues = transcript(captions).filter(cue => {
    const key = cue.text.toLowerCase().replace(/\s+/g," ").trim();
    if (seen.has(key) || !/\p{L}/u.test(key) ||
        /^[[(♪♫ ]*(музыка|тишина|аплодисменты|смех|неразборчиво|music|applause|silence|blank_audio|laughter)[\])♪♫ .!]*$/u.test(key)) return false;
    seen.add(key);
    return true;
  });
  if (cues.length <= 3) return cues;
  return [0,1,2].map(part => {
    const group = cues.slice(Math.floor(part*cues.length/3), Math.floor((part+1)*cues.length/3));
    return group.reduce((best,c) => Math.min(c.text.length,180) > Math.min(best.text.length,180) ? c : best);
  });
}

export function VideoSummary({id, captions="", description="", title="", status="", open, close, seek}: Props) {
  const [localOpen, setLocalOpen] = useState(false);
  const [result,setResult] = useState<Result|null>(null);
  const [error,setError] = useState<unknown>(null);
  const [busy,setBusy] = useState(false);
  const active = useRef<AbortController|null>(null);
  const visible = open ?? localOpen;
  const waiting = !captions && (status==="processing" || status==="queued");
  const preview = useMemo(() => visible && !result ? moments(captions) : [], [visible,captions,result]);
  useEffect(() => {
    setResult(null);
    setError(null);
    setBusy(false);
    return () => { active.current?.abort(); active.current=null; };
  }, [id,captions,description,title]);
  const dismiss = close ?? (() => setLocalOpen(false));

  async function summarize() {
    if (active.current || waiting) return;
    const controller = new AbortController();
    active.current=controller;
    setBusy(true);
    setError(null);
    const timer = window.setTimeout(() => controller.abort(), 165000);
    try {
      const reply = await api<Result>("POST", "/videos/"+id+"/summary", {include_media:true}, true, controller.signal);
      if (controller !== active.current) return;
      if (!reply?.text?.trim() || /недостаточно (информации|данных)|текст носит риторический характер|^нет_данных$/i.test(reply.text)) {
        setError("ИИ не выделил новых деталей. Показаны доступные материалы.");
        return;
      }
      setResult(reply);
    } catch (e) {
      if (controller === active.current) setError(e instanceof ApiError ? e : "Ответ не получен. Повторите попытку позже.");
    } finally {
      clearTimeout(timer);
      if (controller === active.current) { active.current=null; setBusy(false); }
    }
  }

  if (!visible) return open===undefined ? <button type="button" class="ghost" onClick={()=>setLocalOpen(true)}>Пересказ</button> : null;
  return <VideoSheet title="Краткий пересказ" close={dismiss}>
    {result ? <>
      {result.mode==="extract" && <strong>Выдержки из материалов</strong>}
      {result.mode==="metadata" && <strong>О видео</strong>}
      <div class="sn-summary-result" role="status">{result.text}</div>
      {result.mode!=="extract" && result.sources?.length ? <p class="sn-caption-hint">{result.sources.join(" · ")}</p> : null}
      {result.mode!=="metadata" && <p class="sn-caption-hint">Сверяйте важные детали с видео. В распознавании и пересказе возможны ошибки.</p>}
    </> : <>
      {preview.length > 0 && <>
        <strong>Фрагменты речи</strong>
        <div class="sn-transcript">{preview.map(c => <button key={c.from} type="button" class="sn-line" disabled={!seek}
          onClick={()=>{dismiss();seek?.(c.from)}}><time>{clock(c.from)}</time><span>{excerpt(c.text)}</span></button>)}</div>
      </>}
      {preview.length<2 && description.trim() && <><strong>Описание автора</strong>
        <div class="sn-summary-result">{excerpt(description)}</div></>}
      {!preview.length && !description.trim() && <div class="sn-summary-result">{title || "Видео без описания"}</div>}
      {waiting ? <p class="sn-caption-hint" role="status">Идёт распознавание речи. Фрагменты появятся здесь автоматически.</p> : <>
        <p class="sn-caption-hint">Если субтитров мало, SocialNet проверит надписи на кадрах и доступную речь. ИИ получит только текст, включая описание. Запрос учитывается в лимите ИИ.</p>
        <button type="button" class="sn-primary" disabled={busy} onClick={summarize}>{busy ? "Готовим пересказ…" : "Создать пересказ"}</button>
      </>}
      {typeof error==="string" ? <p role="status" class="sn-caption-hint">{error}</p> : <ErrorLine error={error}/>}
    </>}
  </VideoSheet>;
}
