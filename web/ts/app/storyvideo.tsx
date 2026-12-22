import {h} from "../vendor/preact/index.js";
import {useEffect,useState} from "../vendor/preact/hooks.js";
import {get,upload} from "./api.js";

export function RecordingPreview({file}:{file:File}){
 const [url,show]=useState("");
 useEffect(()=>{
  const local=URL.createObjectURL(file);
  show(local);
  return()=>URL.revokeObjectURL(local);
 },[file]);
 return <div class="story-recording">
  {url&&<video controls playsInline muted src={url} aria-label="Предпросмотр видеоистории"/>}
  <a href={url||undefined} download={file.name}>Сохранить видео на устройство</a>
  <small>Запись без звука. Доступ к истории зависит от настроек профиля и историй.</small>
 </div>;
}

type Recording={id:string;status:string};
export async function prepareRecording(file:File,pending:string,keep:(id:string)=>void,signal:AbortSignal){
 const media=pending?await get<Recording>("/videos/"+pending,signal):
  await upload<Recording>("/stories/video",file,{title:"Видеоистория",auto_captions:"false"},signal);
 if(!media?.id||!media?.status)throw Error("Сервер не поддерживает видеоистории.");
 keep(media.id);
 let state=media.status;
 for(let n=0;n<40&&state==="processing";n++){
  await new Promise<void>((resolve,reject)=>{
   signal.throwIfAborted();
   const abort=()=>{clearTimeout(id);reject(signal.reason)};
   const id=window.setTimeout(()=>{signal.removeEventListener("abort",abort);resolve()},n<5?1000:2500);
   signal.addEventListener("abort",abort,{once:true});
  });
  state=(await get<Recording>("/videos/"+media.id,signal)).status;
 }
 if(state==="processing")throw Error("Обработка продолжается. Повторите публикацию позже, видео уже загружено.");
 if(state!=="ready"){keep("");throw Error("Ошибка обработки. Сохраните запись или снимите видео заново.")}
 return media.id;
}
