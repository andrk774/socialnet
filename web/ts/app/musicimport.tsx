import {fileReceipt,importPlaylist,resume} from "./musicreceipt.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError,get, post, upload } from "./api.js";
import { me } from "./session.js";
import { ErrorLine } from "./ui.js";
import { PackageTrack, parseMusicPackage, packageFiles, musicIdentity } from "./musicpackage.js";
export function MusicImport({done}:{done:()=>void}) {
 const [entries,setEntries]=useState<PackageTrack[]>([]),[files,setFiles]=useState<File[]>([]),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[results,setResults]=useState<string[]>([]),[known,setKnown]=useState<Set<string>>(new Set()),[reviewed,setReviewed]=useState(false),[skip,setSkip]=useState(true);
 const controller=useRef<AbortController|null>(null);const [paused,setPaused]=useState(false);
 const reviewedUser=useRef<number|null>(null);
 const running=useRef(false),stopped=useRef(false),mounted=useRef(true),uploaded=useRef(new Map<string,string>());
 useEffect(()=>()=>{mounted.current=false;stopped.current=true;controller.current?.abort();},[]);
 async function read(file?:File){if(!file)return;setReviewed(false);setEntries([]);setSelected([]);try{if(file.size>2e6)throw Error('Список больше 2 МБ.');const parsed=parseMusicPackage(JSON.parse(await file.text()));setEntries(parsed);setSelected(parsed.map(t=>t.file));setError(null);setResults([]);}catch(e){setError(e);}}
 async function review(){if(running.current)return;running.current=true;setBusy(true);setError(null);setReviewed(false);try{const user=me()?.id;if(!user)throw Error('Войдите в аккаунт.');const identities=new Set<string>(),cursors=new Set<number>();let before:number|undefined;
 do{const p=await get<{items:{title:string;artist:string}[];next_cursor?:number}>(`/users/${user}/music?limit=50${before?`&before=${before}`:''}`);if(me()?.id!==user||!mounted.current)throw Error('Аккаунт изменился.');p.items.forEach(t=>identities.add(musicIdentity(t)));before=p.next_cursor;if(before&&cursors.has(before))throw Error('Не удалось прочитать всю библиотеку.');if(before)cursors.add(before);}while(before);
 reviewedUser.current=user;setKnown(identities);setReviewed(true);
 }catch(e){if(mounted.current)setError(e);}finally{running.current=false;if(mounted.current)setBusy(false);}}
 async function run(){if(running.current||!reviewed)return;const user=me()?.id;if(!user)return;if(reviewedUser.current!==user){setReviewed(false);setError(Error("Аккаунт изменился. Повторите проверку списка."));return;}running.current=true;stopped.current=false;setBusy(true);setError(null);const lines:string[]=[],seen=new Set(known),playlists=new Map<string,number>();const check=()=>{if(stopped.current||!mounted.current||me()?.id!==user)throw Error('Импорт остановлен.');};
 const signal=(controller.current=new AbortController()).signal;
 const retry=<T,>(fn:()=>Promise<T>)=>resume(fn,check,setPaused,signal);
 try{for(const t of entries.filter(t=>selected.includes(t.file))){check();const label=`${t.artist} — ${t.title}`;const {audio,cover}=packageFiles(t,files);let tid='';try{if(!audio||audio.size>50*1024*1024)throw Error('Аудиофайл отсутствует, неоднозначен или больше 50 МБ.');if(t.cover&&(!cover||cover.size>5*1024*1024))throw Error('Обложка отсутствует, неоднозначна или больше 5 МБ.');const receipt=await fileReceipt(audio,t.artist,t.title);check();
 const key=user+":"+receipt;tid=uploaded.current.get(key)||'';if(!tid&&skip&&seen.has(musicIdentity(t))){
 try{tid=(await retry(()=>get<{id:string}>("/music/imports/tracks/"+receipt))).id;}
 catch(e){if(!(e instanceof ApiError&&e.status===404))throw e;}
 if(!tid){lines.push(label+': пропущено совпадение названия и исполнителя');continue;}}
 if(!tid){check();try{const track=await retry(()=>upload<{id:string}>('/tracks',audio,{title:t.title,artist:t.artist,import_key:receipt}));tid=track.id;uploaded.current.set(key,tid);seen.add(musicIdentity(t));}catch(e){stopped.current=true;throw Error('Загрузка не подтверждена. Проверьте библиотеку перед повтором: '+(e instanceof Error?e.message:'ошибка сети'));}}
 check();if(cover)await retry(()=>upload(`/tracks/${tid}/cover`,cover));
 for(const name of new Set(t.playlists)){check();let id=playlists.get(name);if(!id){id=await retry(()=>importPlaylist('package',name,check));playlists.set(name,id);}check();await retry(()=>post(`/playlists/${id}/tracks`,{track_id:tid}));}lines.push(label+': импортирован'+(cover?' с обложкой':''));
 }catch(e){lines.push(label+': '+(tid?'трек сохранён, последующие действия не завершены; ':'')+(e instanceof Error?e.message:'ошибка'));}finally{if(mounted.current)setResults([...lines]);}if(stopped.current)break;}
 }catch(e){if(mounted.current)setError(e);}finally{running.current=false;if(mounted.current){setBusy(false);setReviewed(false);setKnown(seen);if(me()?.id===user)done();}}}
 function report(){const url=URL.createObjectURL(new Blob([JSON.stringify({date:new Date().toISOString(),results},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='music-import-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const nextHint=!entries.length?'Выберите metadata.json со списком треков.':!files.length?'Добавьте аудиофайлы и обложки из распакованной папки.':!reviewed?'Проверьте файлы и совпадения перед переносом.':!selected.length?'Отметьте хотя бы один трек для переноса.':'Всё готово. Перенесите выбранные треки в свою музыку.';
 return <details class="music-panel music-file-import"><summary><span>Импорт музыки и обложек из файлов</span><span class="import-chevron" aria-hidden="true">⌄</span></summary>
  <div class="import-content">
   <p class="import-intro">Перенесите аудио, обложки и плейлисты в свою медиатеку. Сначала распакуйте ZIP с музыкой.</p>
   <section class="import-step"><h3><span class="import-step-number">1</span>Выберите файлы</h3>
    <div class="import-file-grid">
     <label class="import-file-field">Список JSON<input disabled={busy} type="file" accept=".json,application/json" onChange={e=>void read(e.currentTarget.files?.[0])}/><small>Файл metadata.json с названиями песен и исполнителями</small></label>
     <label class="import-file-field">Аудиофайлы и обложки<input disabled={busy} type="file" multiple accept=".mp3,.ogg,.flac,.wav,.m4a,.aac,.jpg,.jpeg,.png,.gif" onChange={e=>{setFiles(Array.from(e.currentTarget.files||[]));setReviewed(false);}}/><small>Выберите аудио и изображения из той же папки</small></label>
    </div>
    <div class="import-stats" aria-live="polite"><span>Треков <b>{entries.length}</b></span><span>Файлов <b>{files.length}</b></span><span>Выбрано <b>{selected.length}</b></span></div>
   </section>
   <section class="import-step"><h3><span class="import-step-number">2</span>Проверьте список</h3>
    <label class="import-checkbox"><input type="checkbox" disabled={busy} checked={skip} onChange={e=>setSkip(e.currentTarget.checked)}/><span>Пропускать совпадения названия и исполнителя</span></label>
    <p class="import-note">Совпадение может быть другой версией песни. До подтверждения файлы не отправляются.</p>
    <div class="import-actions"><button class="import-button import-secondary" disabled={busy||!entries.length||!files.length} onClick={review}>Проверить файлы и совпадения</button>{reviewed&&<span class="import-reviewed" role="status">Список проверен</span>}</div>
    {entries.length>0&&<div class="import-selection"><span>Выберите треки для переноса</span><div class="import-actions"><button class="import-button import-quiet" disabled={busy||selected.length===entries.length} onClick={()=>setSelected(entries.map(t=>t.file))}>Выбрать все</button><button class="import-button import-quiet" disabled={busy||!selected.length} onClick={()=>setSelected([])}>Снять выбор</button></div></div>}
    <ul class="import-track-list">{entries.map(t=>{const {audio,cover}=packageFiles(t,files);return <li key={t.file}><label class="import-checkbox"><input disabled={busy} type="checkbox" checked={selected.includes(t.file)} onChange={e=>{const checked=e.currentTarget.checked;setSelected(old=>checked?[...old,t.file]:old.filter(f=>f!==t.file));}}/><span>{t.artist} — {t.title}</span></label><small>{audio?`Аудио: ${(audio.size/1048576).toFixed(1)} МБ`:'Нет однозначного аудиофайла'} · {t.cover?(cover?'Обложка найдена':'Обложка отсутствует или имя неоднозначно'):'Без отдельной обложки'}{reviewed&&known.has(musicIdentity(t))?' · Возможно, уже есть в библиотеке':''}</small></li>;})}</ul>
   </section>
   <section class="import-step import-finish"><h3><span class="import-step-number">3</span>Перенесите в SocialNet</h3>
    <p class="import-note" id="music-import-next" role="status">{busy?'Выполняется операция. Дождитесь результата или остановите перенос.':nextHint}</p>
    <div class="import-actions"><button class="import-button import-primary" aria-describedby="music-import-next" disabled={busy||!reviewed||!selected.length} onClick={run}>{paused?'Ожидаем подключения…':busy?'Выполняется…':'Импортировать выбранные'}</button>{busy&&<button class="import-button import-secondary" onClick={()=>{stopped.current=true;controller.current?.abort();}}>Остановить после текущего запроса</button>}</div>
    <small>Обложки прикрепляются к трекам. Повтор продолжает импорт в тот же плейлист.</small>
   </section>
   <ErrorLine error={error}/>
   {results.length>0&&<section class="import-results"><h3>Результат переноса</h3><ul>{results.map((line,i)=><li key={i}>{line}</li>)}</ul><button class="import-button import-secondary" onClick={report}>Скачать отчёт</button></section>}
  </div>
 </details>;

}
