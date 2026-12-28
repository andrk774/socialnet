import { liveFile, LivePlayer, liveLabel } from "./live-chat.js";
import { isPhotoFile, uploadAttachment } from "./attachment-files.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError } from "./api.js";
import { Icon } from "./shellparts.js";

type DraftFile = { key: string; file: File; kind: "photo" | "document"; preview?: string; id?: string; error?: string; uploading: boolean };
export const MAX_CHAT_FILES = 20;

/** Uploads remain a draft until Send. A failed item can be retried or removed. */
export function useChatFiles(conversation: number) {
 const [items, setItems] = useState<DraftFile[]>([]);
 const current = useRef<DraftFile[]>([]), generation = useRef(0);
 function update(next: DraftFile[]) { current.current=next; setItems(next); }
 function clear() { generation.current++; current.current.forEach(x=>{if(x.preview)URL.revokeObjectURL(x.preview);}); update([]); }
 // Reset before the new conversation can receive input; a deferred mount effect
 // could otherwise discard files selected immediately after opening the chat.
 useLayoutEffect(()=>{clear();return()=>{generation.current++;current.current.forEach(x=>{if(x.preview)URL.revokeObjectURL(x.preview);});current.current=[];};},[conversation]);
 async function transfer(item: DraftFile, epoch: number) {
  if(epoch!==generation.current||!current.current.some(x=>x.key===item.key))return;
  const patch=(values: Partial<DraftFile>)=>{if(epoch===generation.current)update(current.current.map(x=>x.key===item.key?{...x,...values}:x));};
  patch({uploading:true,error:undefined});
  try {
   const result=await uploadAttachment<{id:string}>(item.kind,item.file,{message:true});
   patch({id:result.id,uploading:false});
  } catch(e) { patch({uploading:false,error:e instanceof Error?e.message:"Не удалось загрузить файл"}); }
 }
 async function add(files: File[], kind: DraftFile["kind"], otherCount: number) {
  if(!files.length)return;
  if(current.current.length+files.length+otherCount>MAX_CHAT_FILES)throw new ApiError(400,"attachment_limit",`Можно прикрепить до ${MAX_CHAT_FILES} вложений. Выберите меньше файлов.`);
  const added=files.map((file):DraftFile=>{
   const type=kind==="photo"||isPhotoFile(file)?"photo":"document";
   return {key:crypto.randomUUID(),file,kind:type,uploading:true,preview:type==="photo"?URL.createObjectURL(file):undefined};
  });
  const epoch=generation.current;update([...current.current,...added]);
  for(const item of added)await transfer(item,epoch);
 }
 function remove(key:string) { const item=current.current.find(x=>x.key===key);if(item?.preview)URL.revokeObjectURL(item.preview);update(current.current.filter(x=>x.key!==key)); }
 function retry(key:string) { const item=current.current.find(x=>x.key===key);if(item&&!item.uploading)void transfer(item,generation.current); }
 return {items,add,remove,retry,clear,pending:items.some(x=>x.uploading||!x.id),
  references:()=>current.current.map(x=>{if(!x.id||x.uploading)throw new ApiError(400,"attachment_pending","Дождитесь загрузки файлов или удалите вложения с ошибкой.");return {kind:x.kind,id:x.id};})};
}

export function ChatFileDraft({files,disabled}:{files:ReturnType<typeof useChatFiles>;disabled:boolean}) {
 if(!files.items.length)return null;
 return <section class="chat-file-draft" aria-label="Выбранные файлы">
  <header><strong>Вложения · {files.items.length} / {MAX_CHAT_FILES}</strong><small>Отправятся вместе с сообщением</small></header>
  <div class="chat-file-list">{files.items.map(item=><div class="chat-file-card" key={item.key} aria-busy={item.uploading}>
   {item.kind==="document"&&liveFile(item.file)?<LivePlayer file={item.file}/>:item.preview?<img src={item.preview} alt="Предпросмотр вложения"/>:<span class="chat-tool-symbol"><Icon name="file"/></span>}
   <div class="chat-file-info"><strong title={item.file.name}>{item.kind==="document"&&liveFile(item.file)?liveLabel(item.file.name):item.file.name}</strong><small>{Math.ceil(item.file.size/1024)} КБ · {item.uploading?"Загрузка…":item.error?"Ошибка загрузки":"Готово"}</small>
    {item.error&&<><span class="chat-file-error" role="alert">{item.error}</span><button type="button" disabled={disabled} onClick={()=>files.retry(item.key)}>Повторить загрузку</button></>}
   </div>
   <button type="button" class="icon-btn" disabled={disabled} aria-label={`Удалить вложение: ${item.file.name}`} onClick={()=>files.remove(item.key)}><Icon name="close"/></button>
  </div>)}</div>
 </section>;
}
