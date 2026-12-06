import {h} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {post} from "./api.js";
import {ErrorLine} from "./ui.js";
export function VideoSummary({id}:{id:string}) {
 const [busy,setBusy]=useState(false),[text,setText]=useState("");
 const [error,setError]=useState<unknown>(null);
 const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[]);
 async function summarize(){if(busy)return;setBusy(true);setError(null);try{const result=await post<{text:string}>(`/videos/${id}/summary`,{});if(active.current)setText(result.text)}catch(e){if(active.current)setError(e)}finally{if(active.current)setBusy(false)}}
 return <section class="video-summary"><button type="button" class="ghost" disabled={busy} onClick={summarize}>{busy?"Готовим пересказ…":"AI-пересказ"}</button><p class="muted">По субтитрам видео. При нажатии текст отправляется настроенному AI-провайдеру; детали без речи не анализируются.</p><ErrorLine error={error}/>{text&&<div role="status" style="white-space:pre-wrap"><h3>Краткий пересказ</h3>{text}<p class="muted">AI может ошибаться — сверяйте важные детали с видео.</p></div>}</section>;
}
