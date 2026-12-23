import { h, ComponentChildren } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { PostVideo, UserCard, fullName, get, post, upload } from "./api.js";
import { Avatar, ErrorLine, ErrorNotice, useLoad } from "./ui.js";
import { useMe } from "./session.js";
import { StoryViewer } from "./storyviewer.js";
import {RecordingPreview,prepareRecording} from "./storyvideo.js";
import {StoryCamera} from "./story-camera.js";
import { StoryMaskEditor } from "./storymasks.js";
import { Icon } from "./shellparts.js";

interface Story { id: number; caption: string; photo?: { url: string }; video?: PostVideo }
interface Group { author: UserCard; stories: Story[]; all_seen: boolean }
function StoryDialog({ children, title, close, busy }: { busy?:boolean; children: ComponentChildren; title: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog class="story-dialog" ref={ref} aria-label={title} onCancel={e=>{if(busy)e.preventDefault()}} onClose={close} onClick={(e) => { if (e.target === ref.current) close(); }}><div class="story-dialog-inner"><button class="story-close" aria-label="Закрыть историю" onClick={close}>×</button>{children}</div></dialog>;
}
import {StorySoundPicker} from "./storyextras.js";
import {noActivity,StoryActivity,makeCaption,pollChoices,StoryInputError} from "./story-activity.js";
type StoryProps = { composerOnly?: boolean; onClose?: () => void };
export function Stories(props: StoryProps = {}) {
  const me = useMe();
  // Dispose the draft, object URLs and camera whenever the account changes.
  return <AccountStories key={me?.id ?? "guest"} {...props} me={me} />;
}
function AccountStories({ composerOnly = false, onClose, me }: StoryProps & { me: ReturnType<typeof useMe> }) {
  const feed = useLoad(() => get<{ items: Group[] }>("/stories/feed"), []);
  const [selected, setSelected] = useState<{ group: Group; index: number } | null>(null);
  const [creating, setCreating] = useState(composerOnly);
  const [file, setFile] = useState<File | null>(null);
  const video=file?.type.startsWith("video/")??false;
  const pending=useRef("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>{request.current?.abort();pending.current=""},[me?.id]);
  const [preparedFile, setPreparedFile] = useState<File | null>(null);
  const [fileVersion,setFileVersion] = useState(0);
  const [music,setMusic]=useState("");
  const [activity,setActivity]=useState(noActivity);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const story = selected?.group.stories[selected.index];
  useEffect(() => { if (story) post(`/stories/${story.id}/view`).catch(setError); }, [story?.id]);
  const close = () => { setSelected(null); feed.reload(); };
  async function create() {
    if (!preparedFile || busy || request.current) return;
    const controller=new AbortController();
    request.current=controller;
    setBusy(true); setError(null);
    try {
      const text=makeCaption(caption,activity);
      const options=pollChoices(activity);
      if(video){
        const id=await prepareRecording(preparedFile,pending.current,value=>pending.current=value,controller.signal);
        controller.signal.throwIfAborted();
        await post("/stories",{video_id:id,caption:text,options});
      }else{
        const photo=await upload<{id:string}>("/media",preparedFile,{},controller.signal);
        controller.signal.throwIfAborted();
        await post("/stories",{photo_id:photo.id,caption:text,options,music_id:music||undefined});
      }
      pending.current="";
      setMusic(""); setActivity(noActivity); setCreating(false); setFile(null);
      setPreparedFile(null); setCaption(""); feed.reload(); onClose?.();
    }
    catch (e) { setError(e); } finally { request.current=null;setBusy(false); }
  }
  return <div class="stories-block">
    {!composerOnly && <div class="stories-strip" aria-label="Истории">
      <button class="story-card story-create" onClick={() => { setError(null); setCreating(true); }}>{me && <Avatar user={me} size={48} />}<span class="story-plus"><Icon name="plus" /></span><strong>Моя история</strong></button>
      {feed.data?.items.filter((g) => g.stories.length > 0).map((g) => <button key={g.author.id} class={`story-card ${g.all_seen ? "story-seen" : ""}`} aria-label={`Истории: ${fullName(g.author)}`} onClick={() => { setError(null); setSelected({ group: g, index: 0 }); }}>
        {(g.stories[0].photo?.url || g.stories[0].video?.poster_url) && <img class="story-cover" src={g.stories[0].photo?.url ?? g.stories[0].video?.poster_url} alt="" />}
        <span class="story-author"><Avatar user={g.author} size={36} /><strong>{fullName(g.author)}</strong></span>
      </button>)}
      {feed.data && !feed.data.items.length && <div class="stories-empty"><strong>Поделитесь моментом</strong><span>Фото и видео доступны 24 часа.<br />Здесь появятся истории ваших друзей.</span></div>}
    </div>}
    {feed.error && <ErrorLine error={feed.error} />}
    {creating && <StoryDialog busy={busy} title="Новая история" close={() => { if (!busy) { pending.current="";setError(null);setMusic(""); setCaption(""); setActivity(noActivity); setCreating(false); setFile(null); setPreparedFile(null); onClose?.(); } }}><h2>Новая история</h2><p class="muted">История будет доступна 24 часа.</p>
     <form onSubmit={(e) => { e.preventDefault(); void create(); }}>
      {!busy&&!file&&<StoryCamera onShot={shot=>{
       pending.current="";setError(null);
       if(shot.type.startsWith("video/"))setMusic("");
       setPreparedFile(shot.type.startsWith("video/")?shot:null);
       setFile(shot);setFileVersion(n=>n+1);
      }}/>}
      {!video&&<label>Фото для истории<input type="file" key={fileVersion} accept="image/jpeg,image/png,image/gif" required={!file} disabled={busy} onChange={(e) => {
       pending.current="";setError(null);setPreparedFile(null);
       setFile((e.target as HTMLInputElement).files?.[0] ?? null);setFileVersion(v=>v+1);
      }} /></label>}
      {file&&<fieldset class="story-mask-fieldset" disabled={busy}>
       <button type="button" class="ghost" onClick={()=>{pending.current="";setError(null);setFile(null);setPreparedFile(null);setFileVersion(n=>n+1)}}>Выбрать заново</button>
       {video?<RecordingPreview file={file}/>:<StoryMaskEditor key={fileVersion} file={file} onReady={setPreparedFile}/>}
      </fieldset>}
      <fieldset disabled={busy}>{!video&&<StorySoundPicker value={music} change={setMusic}/>}<StoryActivity value={activity} change={setActivity}/></fieldset>
      <label>{activity.kind==="Опрос"?"Вопрос":"Подпись"}<input value={caption} maxLength={200} disabled={busy} onInput={(e) => setCaption((e.target as HTMLInputElement).value)} /></label>{error instanceof StoryInputError ? <ErrorNotice message={error.message}/> : <ErrorLine error={error} />}<button class="primary" disabled={!preparedFile || busy}>{busy ? (video?"Подготовка видео…":"Публикуем…") : "Опубликовать историю"}</button></form></StoryDialog>}
    {selected && story && <StoryViewer groups={feed.data?.items.filter(g=>g.stories.length>0)??[]} group={selected.group} index={selected.index} choose={(group,index)=>setSelected({group,index})} close={close}/>}
  </div>;
}
