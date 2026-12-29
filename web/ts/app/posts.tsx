import { CommentNotice, PostStatistics, useHiddenCounts } from "./readersafety.js";
import { AudienceHint, ShareNotice } from "./postprivacy.js";
import { useCommentMotion } from "./socialmotion.js";
import { GalleryImage } from "./gallerymotion.js";
import { ActionMark } from "./actionmarks.js";
export { ActionMark };
import { fileDrop } from "./file-drop.js";
import { attachmentAccept, isPhotoFile, uploadAttachment } from "./attachment-files.js";
import {VideoFailure} from "./mango-ui.js";
import { useLayoutEffect } from "../vendor/preact/hooks.js";
import { StudioPreview } from "./studiovideo.js";
import { usePostDraft } from "./postdraft.js";
import { useCloudBox, CloudBoxPicker } from "./cloudbox.js";
import { ChatDialog } from "./chatdialog.js";
import { AIText } from "./ai.js";
import { Credit } from "./studio.js";
import {TopicMix} from "./topicmix.js";
import { FeedPreferences, reasonText } from "./feedprefs.js";
import { translate as wallText, useLocale as useWallLocale } from "./i18n.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { LocationPicker, LocationLink } from "./geopicker.js";
import { ContentLocation } from "./api.js";
import { VideoControls } from "./videocontrols.js";
import { VideoSummary } from "./videosummary.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, Audience, Comment, Doc, Page, Photo, Poll, Post, PostDocument, PostVideo, Reaction, Route, Scheduled, UserCard, api, del, fileSize, fullName, get, patch, post, put, saveFile, upload } from "./api.js";
import { me } from "./session.js";
import { RouteCard, km } from "./routes.js";
import { Avatar, Empty, ErrorLine, showActionError, Loading, RichText, Time, UserLink, duration, useLoad } from "./ui.js";
import { ReportButton } from "./report.js";
import { Icon } from "./shellparts.js";
import {VideoDiscussion,VideoText,useDiscussionOrder} from "./videodiscussion.js";
import { CommentExtras, CommentMedia, emptyDraft } from "./commenttools.js";
import { LivePostCard, LivePostPicker, livePostId } from "./livepost.js";

const reactions: [Reaction, string, string][] = [
  ["like", "❤️", "Нравится"], ["love", "😍", "Люблю"], ["haha", "😂", "Смешно"],
  ["wow", "😮", "Ого"], ["sad", "😢", "Грустно"], ["angry", "😠", "Возмутительно"],
];

// Свои эмодзи сообществ: загружаются один раз на сообщество.
export interface Emoji { id: number; community_id: number; shortcode: string; url: string; reaction: string }
const emojiCache = new Map<number, Promise<Emoji[]>>();
export function communityEmoji(id: number, fresh = false): Promise<Emoji[]> {
  if (fresh || !emojiCache.has(id)) {
    emojiCache.set(id, get<{ items: Emoji[] }>(`/communities/${id}/emoji`).then((r) => r.items).catch(() => { emojiCache.delete(id); return []; }));
  }
  return emojiCache.get(id)!;
}

function ReactionIcon({ r, custom }: { r: string; custom: Emoji[] }) {
  if (r === "like") return <ActionMark item="summary" kind="heart" active />;
  const std = reactions.find(([k]) => k === r);
  if (std) return <>{std[1]}</>;
  const e = custom.find((x) => x.reaction === r);
  return e ? <img class="emoji" src={e.url} alt={`:${e.shortcode}:`} title={`:${e.shortcode}:`} width={20} height={20} /> : <>👍</>;
}

function ActionIcon({kind}:{kind:"comment"|"share"}) {
  const path = kind === "comment" ? "M3 6.7C3 4.4 4.6 3 7 3H17C19.4 3 21 4.6 21 7V14C21 16.4 19.4 18 17 18H8.6L4.5 21.4C3.9 21.9 3 21.5 3 20.7Z" : "M12 3.5C12 2.5 13 2.1 13.8 2.8L22 10.4Q23 11.4 22 12.4L13.8 21.1C13 21.9 12 21.4 12 20.5V16.2C7.6 15.8 5.1 16.3 2.5 18.7C2 19.1 1.4 18.9 1.5 18.2C2.4 12.1 6 8.8 12 8Z";
  return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linejoin="round" stroke-linecap="round"><path d={path}/></svg>;
}

function postCounter(n: number) {
  if (n >= 1e9) return Math.floor(n / 1e9) + "B";
  if (n >= 1e6) return Math.floor(n / 1e6) + "M";
  return n >= 10000 ? Math.floor(n / 1000) + "K" : String(n);
}

function PostDate({post}: {post:Post}) {
  const locale=useWallLocale();
  const date=new Date(post.created_at);
  if (isNaN(date.getTime())) return null;
  const stamp=date.toLocaleDateString(locale,{day:"numeric",month:"short"}).replace(/\.$/,"");
  return <a class="post-footer-time" href={`/p/${post.id}`} title={date.toLocaleString(locale)}><time dateTime={post.created_at}>{stamp}</time></a>;
}

const audienceLabel: Record<Audience, string> = { everyone: "Все", friends: "Друзья", only_me: "Только я", list: "Выбранные друзья" };

interface PollDraft { question: string; options: string[]; multiple: boolean; anonymous: boolean }

// localInput: значение для <input type="datetime-local"> в часовом поясе браузера.
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

type ComposerProps = { studio?: boolean; communityId?: number; onPosted: (p: Post) => void; compact?: boolean };
export function Composer(props:ComposerProps) {
  return <PostEditor key={`${me()?.id}:${props.communityId??"personal"}`} {...props}/>;
}
function PostEditor({ communityId, onPosted, compact = false, studio = false }: ComposerProps) {
  const [studioDraft, setStudioDraft] = useState(false);
  const useStudio = studio || studioDraft;
  const cloudBox=useCloudBox();
  const [showCloudBox,setShowCloudBox]=useState(false);
  const [editorVersion,setEditorVersion]=useState(0);
  const [place,setPlace] = useState<ContentLocation|null>(null);
  const [placePicker,setPlacePicker] = useState(false);
  const [advanced, setAdvanced] = useState(!compact);
  const [videos, setVideos] = useState<PostVideo[]>([]);
  const [videoPicker, setVideoPicker] = useState(false);
  const [livePicker, setLivePicker] = useState(false);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  // Pending files are browser-local. Drafts and posts only ever contain saved photos.
  type PendingPhoto = { file: File; url: string; controller: AbortController };
  const pending = useRef<PendingPhoto[]>([]);
  const [previews, setPreviews] = useState<PendingPhoto[]>([]);
  const sendingPhotos = useRef(false);
  useLayoutEffect(() => () => {
    for (const p of pending.current) { p.controller.abort(); URL.revokeObjectURL(p.url); }
    pending.current = [];
  }, []);
  function removePreview(p: PendingPhoto) {
    if (!pending.current.includes(p)) return;
    p.controller.abort();
    URL.revokeObjectURL(p.url);
    pending.current = pending.current.filter(x => x !== p);
    setPreviews(pending.current);
  }
  const [docs, setDocs] = useState<Doc[]>([]);
  const [uploadingDocs, setUploadingDocs] = useState(false);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [hideEnds, setHideEnds] = useState("200");
  const [poll, setPoll] = useState<PollDraft | null>(null);
  const [audience, setAudience] = useState<Audience>("everyone");
  const [picked, setPicked] = useState<number[]>([]);
  const [trial,setTrial]=useState(false);
  const [when, setWhen] = useState<string | null>(null);
  const [series,setSeries]=useState(0);
  useEffect(()=>setSeries(0),[communityId,when===null,!!poll]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [note, setNote] = useState("");
  const draftPath = `/post-drafts/${communityId ? `community-${communityId}` : "personal"}`;
  const fields={text,photos,docs,videos,routes,poll,audience,picked,when,place,trial,hideEnds,studio_video_guard:useStudio&&videos.length>0};
  type Draft = typeof fields;
  const encode=(v:Draft)=>v.text||v.photos.length||v.docs.length||v.videos.length||v.routes.length||
    v.poll||v.place||v.when||v.audience!=="everyone"||v.picked.length||v.trial?JSON.stringify(v):"{}";
  const draft=usePostDraft<Draft>(draftPath,encode(fields),data=>{
    const value:Draft={
      text:data.text??"", photos:data.photos??[], docs:data.docs??[], videos:data.videos??[], routes:data.routes??[],
      poll:data.poll??null, audience:data.audience??"everyone", picked:data.picked??[], when:data.when??null,
      place:data.place??null, trial:data.trial??false, hideEnds:data.hideEnds??"200",
      studio_video_guard:data.studio_video_guard===true || (studio&&!!data.videos?.length),
    };
    setText(value.text); setPhotos(value.photos); setDocs(value.docs); setVideos(value.videos); setRoutes(value.routes);
    setPoll(value.poll); setAudience(value.audience); setPicked(value.picked); setWhen(value.when); setPlace(value.place);
    setTrial(value.trial); setHideEnds(value.hideEnds); setStudioDraft(value.studio_video_guard);
    if(value.when||value.poll||value.audience!=="everyone")setAdvanced(true);
    return encode(value);
  });
  const file = useRef<HTMLInputElement>(null);
  const docFile = useRef<HTMLInputElement>(null);
  const gpxFile = useRef<HTMLInputElement>(null);
  const friends = useLoad(() => (audience === "list" ? get<Page<UserCard>>(`/users/${me()!.id}/friends?limit=50`) : Promise.resolve(null)), [audience]);

  async function addPhotos(files: FileList | File[] | null) {
    if (!files || busy) return;
    const room = Math.max(0, 10 - photos.length - pending.current.length);
    const next = Array.from(files).slice(0, room).map(file => ({
      file, url: URL.createObjectURL(file), controller: new AbortController()
    }));
    if (file.current) file.current.value = "";
    if (!next.length) return;
    setError(null);
    pending.current = [...pending.current, ...next];
    setPreviews(pending.current);
    if (sendingPhotos.current) return;
    sendingPhotos.current = true;
    try {
      while (pending.current.length) {
        const item = pending.current[0];
        const signal = item.controller.signal;
        try {
          const saved = await uploadAttachment<Photo>("photo", item.file, { signal });
          if (!signal.aborted) setPhotos(xs => [...xs, saved]);
        } catch (e) {
          if (!signal.aborted) showActionError(e, setError, "Не удалось загрузить фото");
        } finally { removePreview(item); }
      }
    } finally { sendingPhotos.current = false; }
  }

  async function addFiles(files: File[]) {
    if (!files.length || busy || uploadingDocs) return;
    setError(null);
    const images = files.filter(isPhotoFile);
    const documents = files.filter(f => !isPhotoFile(f));
    const photoRoom = Math.max(0, 10 - photos.length - pending.current.length);
    const docRoom = Math.max(0, 10 - docs.length);
    if (images.length) void addPhotos(images);
    if (images.length > photoRoom || documents.length > docRoom)
      showActionError(new ApiError(400, "attachment_limit", wallText("upload.limit")), setError);
    if (!documents.length || !docRoom) return;
    setUploadingDocs(true);
    try {
      for (const f of documents.slice(0, docRoom)) {
        try {
          const d = await uploadAttachment<Doc>("document", f);
          setDocs(xs => [...xs, d]);
        } catch (e) { showActionError(e, setError, "Не удалось загрузить файл"); }
      }
    } finally { setUploadingDocs(false); }
  }

  async function addRoute(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setError(null);
    try { setRoutes([...routes, await upload<Route>("/routes", f, { hidden_ends_m: hideEnds })]); } catch (e) { setError(e); }
    if (gpxFile.current) gpxFile.current.value = "";
  }

  async function submit(e: Event) {
    e.preventDefault();
    if (busy || uploadingDocs || pending.current.length) return;
    setBusy(true); setError(null); setNote("");
    const body: Record<string, unknown> = { text, location:place, photo_ids: photos.map((x) => x.id), video_ids: videos.map((x) => x.id), document_ids: docs.map((x) => x.id), route_ids: routes.map((x) => x.id) };
    if(trial&&videos.length===1&&!when&&!communityId&&audience==="everyone")body.trial=true;
    if(fields.studio_video_guard)body.studio_video_guard=true;
    if (communityId) body.community_id = communityId;
    else { body.audience = audience; if (audience === "list") body.audience_ids = picked; }
    if (poll) body.poll = { ...poll, options: poll.options.filter((o) => o.trim()) };
    if (when) body.publish_at = new Date(when).toISOString();
    if (when && communityId && !poll && series) body.repeat_days=series;
    try {
      if(!await draft.pause())return;
      const r = await post<Post | Scheduled>("/posts", body);
      setEditorVersion(v=>v+1);
      setStudioDraft(false); setPlace(null); setText(""); setPhotos([]); setDocs([]); setVideos([]); setTrial(false); setRoutes([]); setPoll(null); setWhen(null);
      setAudience("everyone"); setPicked([]); setHideEnds("200");
      await draft.clear();
      if(body.repeat_days) setNote("Запланировано 4 публикации. Любую можно изменить или отменить в разделе «Отложенные».");
      else if (when) setNote(`Запись выйдет ${new Date((r as Scheduled).publish_at).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}. Её можно перенести в разделе «Отложенные».`);
      else onPosted(r as Post);
    } catch (err) { showActionError(err, setError); } finally { draft.resume(); setBusy(false); }
  }

  const setOpt = (i: number, v: string) => setPoll(poll && { ...poll, options: poll.options.map((o, j) => (j === i ? v : o)) });
  const empty = !text.trim() && photos.length === 0 && docs.length === 0 && videos.length === 0 && routes.length === 0 && !poll;
  const liveId = livePostId(text, location.origin);
  const idle = compact && empty && !advanced && !busy && !uploadingDocs && !previews.length &&
    !place && !placePicker && !videoPicker && !livePicker && !showCloudBox && !when && !error && !note &&
    !draft.needsLoad && audience === "everyone";
  return (
    <form {...fileDrop(addFiles, busy || uploadingDocs)} class={`composer${compact ? " composer-compact" : ""}${advanced ? " composer-expanded" : ""}${idle ? " composer-idle" : ""}`} onSubmit={submit}>
      <div class="composer-input-row">{compact && me() && <Avatar user={me()!} size={40} />}
      <label class="sr-only" for="composer-text">Текст записи</label>
      <textarea id="composer-text" disabled={busy} placeholder={compact && me()?.first_name ? `Что нового, ${me()!.first_name}?` : "Что у вас нового?"} value={text} maxLength={10000}
        onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} rows={text.split("\n").length > 2 ? 5 : compact && !text ? 1 : 2} />
      {compact && <button type="button" class="composer-more icon-btn" aria-expanded={advanced}
        title={advanced ? "Свернуть инструменты" : "Вложения и настройки записи"}
        aria-label="Ещё инструменты записи" onClick={() => setAdvanced(!advanced)}><Icon name="plus" /></button>}
      </div>
      <AIText key={editorVersion} text={text} apply={setText} publication disabled={busy}/>
      {videos.length > 0 && <ul class="doc-list">{videos.map(v=><li key={v.id} class="doc"><Icon name="video"/><span class="doc-name">{v.title}</span><button type="button" class="icon-btn" aria-label={`Убрать видео ${v.title}`} onClick={()=>setVideos(videos.filter(x=>x.id!==v.id))}>×</button></li>)}</ul>}
      {videos.length===1&&!when&&!communityId&&audience==="everyone"&&<label><input type="checkbox" checked={trial} onChange={e=>setTrial(e.currentTarget.checked)}/> Пробный показ на 24 часа. В ленте клип увидит новая аудитория. По прямой ссылке доступен всем. Затем появится у подписчиков. Нужен свой открытый клип до 3 минут.</label>}
      {videoPicker && <PostVideoPicker selected={videos} close={()=>setVideoPicker(false)} choose={v=>{setVideos([...videos,v]);setVideoPicker(false);}}/>}
      {(photos.length > 0 || previews.length > 0) && (
        <ul class="composer-photos">
          {photos.map((p) => (
            <li key={p.id}>
              <img src={p.thumb_url} alt="" />
              <button type="button" class="icon-btn" aria-label="Убрать фото" onClick={() => setPhotos(xs => xs.filter(x => x !== p))}>×</button>
            </li>
          ))}
          {previews.map(p => <li key={p.url} class="sn-photo-pending">
            <img src={p.url} alt={p.file.name} />
            <span role="status">Загрузка…</span>
            <button type="button" class="icon-btn" aria-label="Отменить загрузку фото" onClick={() => removePreview(p)}>×</button>
          </li>)}
        </ul>
      )}
      {docs.length > 0 && (
        <ul class="doc-list">
          {docs.map((d) => (
            <li key={d.id} class="doc">
              <span class="doc-ext" aria-hidden="true">{d.ext}</span>
              <span class="doc-name">{d.title}<span class="muted"> · {fileSize(d.size)}</span></span>
              <button type="button" class="icon-btn" aria-label={`Убрать документ ${d.title}`} onClick={() => setDocs(docs.filter((x) => x !== d))}>×</button>
            </li>
          ))}
        </ul>
      )}
      {routes.length > 0 && (
        <ul class="doc-list">
          {routes.map((r) => (
            <li key={r.id} class="doc">
              <span class="doc-ext" aria-hidden="true">gpx</span>
              <span class="doc-name">{r.title}<span class="muted"> · {km(r.distance_m)}{r.max_ele !== null ? ` · ↑ ${r.gain_m} м` : ""}</span></span>
              <button type="button" class="icon-btn" aria-label={`Убрать трек ${r.title}`} onClick={() => setRoutes(routes.filter((x) => x !== r))}>×</button>
            </li>
          ))}
        </ul>
      )}
      {poll && (
        <fieldset class="poll-edit">
          <legend>Опрос</legend>
          <label class="sr-only" for="poll-q">Вопрос</label>
          <input id="poll-q" placeholder="Вопрос" maxLength={255} value={poll.question} onInput={(e) => setPoll({ ...poll, question: (e.target as HTMLInputElement).value })} />
          {poll.options.map((o, i) => (
            <div class="row tight" key={i}>
              <label class="sr-only" for={`poll-o${i}`}>Вариант {i + 1}</label>
              <input id={`poll-o${i}`} placeholder={`Вариант ${i + 1}`} maxLength={100} value={o} onInput={(e) => setOpt(i, (e.target as HTMLInputElement).value)} />
              {poll.options.length > 2 && <button type="button" class="icon-btn" aria-label={`Убрать вариант ${i + 1}`} onClick={() => setPoll({ ...poll, options: poll.options.filter((_, j) => j !== i) })}>×</button>}
            </div>
          ))}
          <div class="row tight">
            {poll.options.length < 10 && <button type="button" class="link" onClick={() => setPoll({ ...poll, options: [...poll.options, ""] })}>Добавить вариант</button>}
            <label><input type="checkbox" checked={poll.multiple} onChange={(e) => setPoll({ ...poll, multiple: (e.target as HTMLInputElement).checked })} /> Несколько ответов</label>
            <label><input type="checkbox" checked={poll.anonymous} onChange={(e) => setPoll({ ...poll, anonymous: (e.target as HTMLInputElement).checked })} /> Анонимный</label>
            <button type="button" class="link" onClick={() => setPoll(null)}>Убрать опрос</button>
          </div>
        </fieldset>
      )}
      {audience === "list" && !communityId && (
        <fieldset class="audience-pick">
          <legend>Кому показать</legend>
          {!friends.data ? <Loading /> : friends.data.items.length === 0 ? <p class="muted">Друзей пока нет.</p> :
            friends.data.items.map((f) => (
              <label key={f.id}><input type="checkbox" checked={picked.includes(f.id)}
                onChange={(e) => setPicked((e.target as HTMLInputElement).checked ? [...picked, f.id] : picked.filter((x) => x !== f.id))} /> {fullName(f)}</label>
            ))}
        </fieldset>
      )}
      {when !== null && (
        <div class="row tight">
          <label for="publish-at">Опубликовать</label>
          <input id="publish-at" type="datetime-local" value={when} min={localInput(new Date())} onInput={(e) => setWhen((e.target as HTMLInputElement).value)} />
          {communityId&&!poll&&<label>Повтор <select value={series} onChange={e=>setSeries(+e.currentTarget.value)}>
            <option value={0}>Один раз</option><option value={1}>4 дня подряд</option><option value={7}>4 недели подряд</option>
          </select></label>}
          <button type="button" class="link" onClick={() => setWhen(null)}>Сейчас</button>
        </div>
      )}
      <ErrorLine error={error} />
      {note && <p class="note" role="status">{note}</p>}
      {draft.status&&<p class="post-draft-hint" role="status">{draft.status}
        {draft.needsLoad&&<button type="button" class="link" disabled={busy || uploadingDocs || previews.length > 0} onClick={draft.reload}>Загрузить версию из аккаунта</button>}
      </p>}
      {livePicker && <LivePostPicker close={()=>setLivePicker(false)} choose={id=>{setText(value=>`${value.trim()}${value.trim()?"\n":""}${location.origin}/live/${id}`);setLivePicker(false);}}/>}
      {liveId!==null && <LivePostCard key={liveId} id={liveId} poster={photos[0]?.url}/>}
      {useStudio && !empty && <StudioPreview
        audience={communityId?"По правилам сообщества":audienceLabel[audience]+(audience==="list"?" · "+picked.length:"")}
        text={text} photos={photos} docs={docs} routes={routes} videos={videos} poll={poll} when={when}/>}
      <div class="row composer-advanced" hidden={!advanced}>
        <button type="button" class="ghost" disabled={busy || uploadingDocs || previews.length > 0 || draft.needsLoad} onClick={draft.save}>Сохранить черновик</button>
        <button type="button" class="ghost" disabled={busy || uploadingDocs || previews.length > 0} onClick={draft.reload}>Загрузить черновик</button>
      </div>
      {place && <div class="geo-attached"><LocationLink place={place}/><button type="button" class="link" onClick={()=>setPlace(null)}>Убрать место</button></div>}
      {placePicker && <LocationPicker initial={place} hint="Место увидят те же люди, которым доступна запись." onClose={()=>setPlacePicker(false)} onSave={async value=>{setPlace(value);setPlacePicker(false);}}/>}
      {showCloudBox&&cloudBox&&<ChatDialog title="CloudBox" close={()=>setShowCloudBox(false)}>
        <CloudBoxPicker onPhoto={image=>{
          if(busy || photos.length + pending.current.length >= 10) return false;
          void addPhotos([image]);setShowCloudBox(false);return true;
        }} base={cloudBox} draft={text} limit={10000} disabled={busy} apply={value=>{setText(value);setShowCloudBox(false)}}/>
      </ChatDialog>}
      {(!empty || advanced) && <AudienceHint audience={audience} community={!!communityId}/>}
      <div class="composer-bar">
        <div class="composer-tools">
          <button type="button" class="ghost composer-attachment" title="Прикрепить трансляцию" aria-label="Прикрепить трансляцию" aria-expanded={livePicker} disabled={liveId!==null} onClick={()=>setLivePicker(!livePicker)}><Icon name="video"/><span>Эфир</span></button>
          <button type="button" class="ghost composer-attachment" title="Указать место" aria-label="Указать место" onClick={()=>setPlacePicker(true)}><Icon name="map"/></button>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/gif" multiple hidden onChange={(e) => addPhotos((e.target as HTMLInputElement).files)} />
          <input ref={docFile} type="file" multiple hidden accept={attachmentAccept} onChange={e => { const files = Array.from(e.currentTarget.files || []); e.currentTarget.value = ""; void addFiles(files); }} />
          <input ref={gpxFile} type="file" accept=".gpx,application/gpx+xml" hidden data-kind="gpx" onChange={(e) => addRoute((e.target as HTMLInputElement).files)} />
          <button title="Фото" aria-label="Фото" type="button" class="ghost composer-attachment" onClick={() => file.current?.click()} disabled={busy || photos.length + previews.length >= 10}><Icon name="photo"/>{compact && <span>Фото</span>}</button>
          {(compact||useStudio) && <button type="button" class="ghost composer-attachment" disabled={videos.length>=5} onClick={()=>setVideoPicker(true)}><Icon name="video"/><span>Видео</span></button>}
          <button title={wallText("upload.hint")} aria-label="Документ" type="button" class="ghost composer-attachment" onClick={() => docFile.current?.click()} disabled={busy || uploadingDocs || (docs.length >= 10 && photos.length + previews.length >= 10)}><Icon name="file"/>{compact && <span>Файл</span>}</button>
          <span class="track-pick composer-advanced" hidden={!advanced}>
            <button title="Трек GPX" aria-label="Трек GPX" type="button" class="ghost" onClick={() => gpxFile.current?.click()} disabled={routes.length >= 3}><Icon name="map"/></button>
            <span class="composer-select" title="Приватность трека"><Icon name="shield"/><select aria-label="Скрыть начало и конец трека" title="Скрыть начало и конец трека, чтобы по нему нельзя было найти ваш дом"
              value={hideEnds} onChange={(e) => setHideEnds((e.target as HTMLSelectElement).value)}>
              <option value="0">концы видны</option><option value="200">скрыть 200 м</option>
              <option value="500">скрыть 500 м</option><option value="1000">скрыть 1 км</option>
            </select></span>
          </span>
          {advanced&&cloudBox&&<button type="button" class="ghost composer-attachment" style="width:auto" aria-haspopup="dialog" disabled={busy} onClick={()=>setShowCloudBox(true)}>CloudBox</button>}
          {advanced && <button title="Опрос" aria-label="Опрос" type="button" class="ghost" aria-pressed={!!poll} onClick={() => setPoll(poll ? null : { question: "", options: ["", ""], multiple: false, anonymous: false })}><Icon name="poll"/></button>}
          {advanced && <button title="Отложить" aria-label="Отложить" type="button" class="ghost" aria-pressed={when !== null} onClick={() => setWhen(when === null ? localInput(new Date(Date.now() + 3600_000)) : null)}><Icon name="calendar"/></button>}
          {!communityId && (
            <span class="composer-select composer-audience" title={audienceLabel[audience]}><Icon name="people"/>{compact && <span aria-hidden="true">{audienceLabel[audience]}</span>}<select aria-label="Кто увидит запись" value={audience} onChange={(e) => setAudience((e.target as HTMLSelectElement).value as Audience)}>
              {(Object.keys(audienceLabel) as Audience[]).map((a) => <option key={a} value={a}>{audienceLabel[a]}</option>)}
            </select></span>
          )}
        </div>
        <button type="submit" class="primary" disabled={busy || uploadingDocs || previews.length > 0 || empty || (audience === "list" && picked.length === 0 && !communityId)}>
          {busy ? "Публикуем…" : when ? "Запланировать" : "Опубликовать"}
        </button>
      </div>
    </form>
  );
}

function PostVideoPicker({selected, choose, close}: {selected: PostVideo[]; choose: (v: PostVideo)=>void; close: ()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const list=useLoad(()=>get<Page<PostVideo & {status?:string}>>(`/users/${me()!.id}/videos?limit=50`),[]);
  useEffect(()=>{const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>previous?.focus();},[]);
  return <dialog ref={dialog} class="post-video-picker" aria-label="Видео к записи" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}><header><h2>Видео к записи</h2><button type="button" class="icon-btn" aria-label="Закрыть выбор видео" onClick={close}>×</button></header><p class="muted">Выберите обработанное видео из своей библиотеки.</p><ErrorLine error={list.error}/>{!list.data&&!list.error&&<Loading/>}<div class="post-video-choices">{list.data?.items.filter(v=>!v.status||v.status==="ready").map(v=><button type="button" key={v.id} disabled={selected.some(x=>x.id===v.id)} onClick={()=>choose(v)}>{v.poster_url&&<img src={v.poster_url} alt=""/>}<span>{v.title}</span></button>)}</div>{list.data&&!list.data.items.some(v=>!v.status||v.status==="ready")&&<p>Готовых видео пока нет.</p>}<div class="row"><a href="/videos" target="_blank" rel="noopener">Загрузить видео в новой вкладке</a><button type="button" class="ghost" onClick={list.reload}>Обновить</button></div></dialog>;
}

export function DocList({ docs }: { docs: PostDocument[] }) {
  const [error, setError] = useState<unknown>(null);
  return (
    <Fragment>
      <ul class="doc-list">
        {docs.map((d) => (
          <li key={d.id} class="doc">
            <span class="doc-ext" aria-hidden="true">{d.ext}</span>
            <button class="link doc-name" onClick={() => saveFile(d.url, `${d.title}.${d.ext}`).catch(setError)}>{d.title}.{d.ext}</button>
            <span class="muted">{fileSize(d.size)}</span>
          </li>
        ))}
      </ul>
      <ErrorLine error={error} />
    </Fragment>
  );
}

function PollView({ postId, initial }: { postId: number; initial: Poll }) {
  const [poll, setPoll] = useState(initial);
  const [chosen, setChosen] = useState<number[]>([]);
  const [error, setError] = useState<unknown>(null);
  const voted = poll.my_votes.length > 0;
  const canVote = !poll.closed && !voted;

  async function vote(ids: number[]) {
    setError(null);
    try { setPoll(await post<Poll>(`/posts/${postId}/poll/votes`, { option_ids: ids })); setChosen([]); } catch (e) { setError(e); }
  }
  async function retract() {
    setError(null);
    try { setPoll(await del<Poll>(`/posts/${postId}/poll/votes`)); } catch (e) { setError(e); }
  }

  const total = poll.voters_count;
  return (
    <fieldset class="poll">
      <legend>{poll.question}</legend>
      <p class="muted">
        {poll.anonymous ? "Анонимный опрос" : "Публичный опрос"}{poll.multiple && " · несколько ответов"}
        {poll.closed ? " · завершён" : poll.closes_at ? ` · до ${new Date(poll.closes_at).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}` : ""}
      </p>
      <ul class="poll-options">
        {poll.options.map((o) => {
          const pct = o.votes !== null && total > 0 ? Math.round((o.votes / total) * 100) : 0;
          const mine = poll.my_votes.includes(o.id);
          return (
            <li key={o.id}>
              {canVote ? (
                poll.multiple ? (
                  <label class="poll-choice"><input type="checkbox" checked={chosen.includes(o.id)}
                    onChange={(e) => setChosen((e.target as HTMLInputElement).checked ? [...chosen, o.id] : chosen.filter((x) => x !== o.id))} /> {o.text}</label>
                ) : <button class="poll-choice" onClick={() => vote([o.id])}>{o.text}</button>
              ) : (
                <div class={mine ? "poll-result mine" : "poll-result"}>
                  <span class="poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
                  <span class="poll-text">{o.text}{mine && <span class="sr-only"> (ваш выбор)</span>}{mine && " ✓"}</span>
                  {o.votes !== null && <span class="poll-pct">{pct}%</span>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div class="row tight">
        <span class="muted">{total === 0 ? "Пока никто не голосовал" : `Проголосовали: ${total}`}</span>
        {canVote && poll.multiple && <button class="primary" disabled={chosen.length === 0} onClick={() => vote(chosen)}>Голосовать</button>}
        {voted && !poll.closed && <button class="link" onClick={retract}>Отменить голос</button>}
      </div>
      <ErrorLine error={error} />
    </fieldset>
  );
}

export function PostView({ initial, onDelete, onHide, onTune, profileTools }: { initial: Post; profileTools?:h.JSX.Element|null; onTune?:(p:Post)=>void; onDelete?: () => void; onHide?: (p: Post) => Promise<void> }) {
  const exposure=useRef<HTMLElement>(null);
  useEffect(()=>{const el=exposure.current;if(!el||!window.IntersectionObserver)return;const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();void post(`/posts/${initial.id}/view`).catch(()=>{})}},{threshold:0.25});observer.observe(el);return()=>observer.disconnect()},[initial.id]);
  const [p, setP] = useState(initial);
  const [placePicker,setPlacePicker] = useState(false);
  const [open, setOpen] = useState(false);
  const en = useWallLocale() === "en";
  const [audienceChanged, changed] = useState(false);
  const [picking, setPicking] = useState<"head"|"foot"|null>(null);
  const [extras, setExtras] = useState(false);
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const mine = me()?.id === p.author.id;

  const [error, setError] = useState<unknown>(null);
  // Состояние записи меняется только после ответа сервера.
  const act = async (fn: () => Promise<void>) => {
    setError(null);
    try { await fn(); } catch (e) { showActionError(e, setError); }
  };

  const [custom, setCustom] = useState<Emoji[]>([]);
  useEffect(() => { if (p.community) communityEmoji(p.community.id).then(setCustom); }, [p.community?.id]);

  const react = (r: Reaction | string | null) => act(async () => {
    setPicking(null);
    const removing = r === null || r === p.my_reaction;
    const res = removing
      ? await api<{ likes_count: number }>("DELETE", `/posts/${p.id}/reactions`)
      : await post<{ likes_count: number }>(`/posts/${p.id}/reactions`, { reaction: r });
    setP(prev => ({...prev, my_reaction: removing ? null : r, likes_count: res.likes_count}));
    const updated = await get<Post>(`/posts/${p.id}`).catch(() => null);
    if (updated) setP(prev => ({...prev, reactions: updated.reactions}));
  });

  const remove = () => act(async () => {
    if (!confirm("Удалить запись?")) return;
    await del(`/posts/${p.id}`);
    onDelete?.();
  });

  const bookmark = () => act(async () => {
    if (p.bookmarked) await del(`/bookmarks/post/${p.id}`);
    else await put(`/bookmarks/post/${p.id}`);
    setP(prev => ({ ...prev, bookmarked: !p.bookmarked }));
  });

  const changeAudience = (a: Audience, select: HTMLSelectElement) => act(async () => {
    select.value = p.audience; // пока сервер не подтвердил, показываем сохранённое значение
    if (a === "list") { setError(new ApiError(400,"audience_edit","Выбрать отдельных друзей можно при создании записи.")); return; }
    setP(await patch<Post>(`/posts/${p.id}`, { audience: a }));
    changed(true);
  });

  const top = (Object.entries(p.reactions) as [string, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const mineR = reactions.find(([r]) => r === p.my_reaction);
  const mineCustom = custom.find((e) => e.reaction === p.my_reaction);
  const picker = <div class="react-picker" role="menu">
              {reactions.map(([r, emoji, label]) => <button role="menuitem" key={r} title={label} aria-label={label} onClick={() => react(r)}>{emoji}</button>)}
              {custom.map((e) => <button role="menuitem" key={e.id} title={`:${e.shortcode}:`} aria-label={e.shortcode} onClick={() => react(e.reaction)}><img class="emoji" src={e.url} alt="" width={22} height={22} /></button>)}
              <div class="reaction-picker-footer">{top.length>1 && <span class="react-top">{top.map(([r])=><ReactionIcon key={r} r={r} custom={custom}/>)}</span>}<ReactionUsers postId={p.id} count={p.likes_count} custom={custom} panel /></div>
            </div>;
  const liveId = livePostId(p.text, location.origin);
  return (
    <article ref={exposure} class="post" onKeyDown={e=>{if(e.key==="Escape"){setExtras(false);setPicking(null);}}} aria-labelledby={`post-${p.id}-author`}>
      <header class="post-head">
        <Avatar user={p.author} />
        <div>
          <div id={`post-${p.id}-author`}>
            {p.community ? <a class="user-link" href={`/c/${p.community.slug}`}>{p.community.name}</a> : <UserLink user={p.author} />}
          </div>
          <a class="muted" href={`/p/${p.id}`}><Time iso={p.created_at} /></a>
          {!p.community && p.audience !== "everyone" && <span class="muted"> · видят: {audienceLabel[p.audience].toLowerCase()}</span>}
        </div>
        <div class="post-tools">
          <button class="icon-btn" aria-label={wallText("chat.react")} aria-expanded={picking==="head"} onClick={()=>{setExtras(false);setPicking(picking==="head" ? null : "head");}}><Icon name="smile"/></button>
          <button class="icon-btn post-bookmark" aria-label={wallText(p.bookmarked?"post.unsave":"post.save")} aria-pressed={p.bookmarked} onClick={bookmark}><ActionMark kind="bookmark" item={p.id} active={!!p.bookmarked}/></button>
          <button class="icon-btn post-options-toggle" aria-label={wallText("post.actions")} aria-expanded={extras} onClick={()=>{setPicking(null);setExtras(!extras);}}><Icon name="more"/></button>
        </div>
      </header>
      {picking==="head" && <div class="post-palette">{picker}</div>}
      {extras && <div class="post-extras post-options">
        {profileTools}
        {profileTools!==undefined && mine && !p.location && <button type="button" class="chip" onClick={()=>{setExtras(false);setPlacePicker(true)}}>Указать место</button>}
        {mine && !p.community && (
          <select class="chip-select" aria-label={wallText("post.audience")} value={p.audience} onChange={(e) => changeAudience(e.currentTarget.value as Audience,e.currentTarget)}>
            {(Object.keys(audienceLabel) as Audience[]).filter((a) => a !== "list" || p.audience === "list").map((a) => <option key={a} value={a}>{audienceLabel[a]}</option>)}
          </select>
        )}
        {mine ? <button class="chip" onClick={remove}>{wallText("post.remove")}</button> : <ReportButton target={{ type: "post", id: p.id }} cls="chip" />}
        <PostCollection p={p}/>
        {!mine && p.my_reaction && <button type="button" class="chip" onClick={()=>react(null)}>{wallText("post.unlike")} · {en ? "also remove this signal from recommendations" : "также исключить её из рекомендаций"}</button>}
        <PostStatistics key={p.id} post={p}/>
        <span class="muted">{wallText("post.views")} · {p.views??0}</span>
      </div>}
      {mine && !p.community && audienceChanged && <AudienceHint audience={p.audience} community={false}/>}
      {(p.location || (mine && profileTools===undefined)) && <div class="geo-attached">{p.location && <LocationLink place={p.location}/>} {mine && <button type="button" class="link" onClick={()=>setPlacePicker(true)}>{p.location?"Изменить место":"Указать место"}</button>}</div>}
      {placePicker && <LocationPicker initial={p.location} hint="Место увидят те же люди, которым доступна запись." onClose={()=>setPlacePicker(false)} onSave={async value=>{await put(`/posts/${p.id}/location`,{location:value});setP({...p,location:value});setPlacePicker(false);}}/>}
      {(p.recommendation_reason || (onHide && !mine)) && <p class="muted post-text">{p.recommendation_reason && <span>{reasonText(p.recommendation_reason)}</span>} {onHide && !mine && <button class="link" onClick={() => act(() => onHide(p))}>{wallText("post.hide")}</button>} {onTune&&<button class="link" onClick={()=>onTune(p)}>{wallText("feed.why")}</button>}</p>}
      <Credit item={p} key={p.id}/>
      {p.text && <p class="post-text"><RichText text={p.text} /></p>}
      {liveId!==null && <LivePostCard key={liveId} id={liveId} poster={p.photos[0]?.url}/>}
      {p.photos.length > 0 && (
        <div class={`post-photos n${Math.min(p.photos.length, 5)}`}>
          {p.photos.slice(0, 5).map((ph, index) => (
            <a key={ph.id} href={ph.url} aria-haspopup="dialog" aria-label={`Открыть фотографию ${index + 1} из ${p.photos.length}`}
              onClick={(e) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                setPhotoIndex(index);
              }}>
              <img src={p.photos.length > 1 && ph.thumb_url || ph.url} alt="" loading="lazy" decoding="async" />
              {index === 4 && p.photos.length > 5 && <span class="photo-overflow" aria-hidden="true">+{p.photos.length - 5}</span>}
            </a>
          ))}
        </div>
      )}
      {p.tracks.map((t) => (
        <div class="track" key={t.id}><span>{t.artist} — {t.title}</span><span class="muted">{duration(t.duration_sec)}</span><audio controls preload="none" src={t.url} /></div>
      ))}
      {p.videos.map((v) => <Video key={v.id} src={v.hls_url} mp4={v.mp4_url} poster={v.poster_url} title={v.title} />)}
      {p.routes?.map((r) => <RouteCard key={r.id} route={r} />)}
      {p.documents.length > 0 && <DocList docs={p.documents} />}
      {p.poll && <PollView postId={p.id} initial={p.poll} />}
      <footer class="post-actions">
        <div class="react-wrap">
          <button class={p.my_reaction ? "chip active" : "chip"} aria-pressed={!!p.my_reaction}
            title={wallText(p.my_reaction ? "post.unlike" : "post.like")}
            onClick={() => (p.my_reaction ? react(null) : react("like"))}
            onContextMenu={(e) => { e.preventDefault(); setPicking(picking==="foot"?null:"foot"); }}>
            {p.my_reaction && p.my_reaction !== "like" ? <ReactionIcon r={p.my_reaction} custom={custom} />
              : <ActionMark kind="heart" item={p.id} active={p.my_reaction === "like"}/>}
            <span class="sr-only">{mineR ? `Ваша реакция: ${mineR[2]}. Убрать` : mineCustom ? `Ваша реакция: ${mineCustom.shortcode}. Убрать` : wallText("post.like")}</span>
          </button>
          {picking==="foot" && picker}
          <ReactionUsers postId={p.id} count={p.likes_count} custom={custom} />
        </div>
        <button class="chip post-comment-action" aria-label={wallText("post.comments")+" "+p.comments_count} aria-expanded={open} onClick={() => setOpen(!open)}>
          <ActionIcon kind="comment"/><span>{postCounter(p.comments_count)}</span>
        </button>
        <SharePost postId={p.id} count={p.shares_count??0} onCount={count=>setP(prev=>({...prev,shares_count:count}))}/>
        <PostDate post={p}/>
      </footer>
      <ErrorLine error={error} />
      {open && photoIndex === null && <Comments post={p} onCount={(n) => setP(prev => ({ ...prev, comments_count: n }))} />}
      {photoIndex !== null && <PhotoViewer p={p} initialIndex={photoIndex} close={() => setPhotoIndex(null)} react={() => react(p.my_reaction ? null : "like")} bookmark={bookmark} onCount={(n) => setP((current) => ({ ...current, comments_count: n }))} error={error} />}
    </article>
  );
}

function PostCollection({p}:{p:Post}) {
  const list=useLoad(()=>get<{items:{id:number;title:string;visibility:string}[]}>("/collections"),[]);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<unknown>(null);
  async function save(id:number) {
    if (!id || busy) return;
    setBusy(true); setError(null); setNotice("");
    try {
      await post(`/collections/${id}/items`,{kind:"post",target:String(p.id)});
      setNotice("Запись в коллекции «"+list.data?.items.find(c=>c.id===id)?.title+"».");
    } catch(e) { setError(e); } finally { setBusy(false); }
  }
  return <>
      {list.data?.items.length ? <select disabled={busy} aria-label="В коллекцию" onChange={e=>{void save(Number(e.currentTarget.value));e.currentTarget.value=""}}>
        <option value="">В коллекцию…</option>
        {list.data.items.map(c=><option key={c.id} value={c.id}>{c.title} · {c.visibility==="private"?"личная":"публичная"}</option>)}
      </select> : <a href="/collections">Мои коллекции</a>}
    {!!notice && <p role="status">{notice}</p>}
    <ErrorLine error={error??list.error}/>
  </>;
}

export function ReactionUsers({ postId, count, custom = [], panel = false, comment = false }: { postId: number; count: number; custom?: Emoji[]; panel?: boolean; comment?: boolean }) {
  const hidden = useHiddenCounts();
  const endpoint=`/${comment?"comments":"posts"}/${postId}/reactions`;
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<{ user: UserCard; reaction: string }[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [preview,setPreview] = useState<UserCard[]>([]);
  const requested = useRef(false);
  useEffect(()=>{requested.current=false;setPreview([]);},[postId,count]);
  const previewUsers=()=>{if(requested.current||!count)return;requested.current=true;get<Page<{user:UserCard}>>(`${endpoint}?limit=3`).then(r=>setPreview(r.items.map(x=>x.user)),()=>{requested.current=false;});};
  useEffect(()=>{if(panel && !hidden)previewUsers();},[panel,postId,count,hidden]);
  const openList=()=>{setItems([]);setCursor(null);dialog.current?.showModal();void load();};
  const load = async (after = 0) => {
    setBusy(true); setError(null);
    try {
      const result = await get<Page<{ user: UserCard; reaction: string }>>(`${endpoint}?limit=50&after=${after}`);
      setItems((old) => after ? [...old, ...result.items] : result.items);
      setCursor(result.next_cursor);
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return <>{hidden ? <button type="button" class="chip" aria-label="Посмотреть реакции" onClick={openList}>…</button> : <span class={panel?"reaction-summary reaction-summary-panel":"reaction-summary"} onMouseEnter={previewUsers} onFocus={previewUsers}>{!panel&&<button class="chip reaction-count" title="Посмотреть реакции" aria-label={wallText("post.likes",{count})} onClick={openList}>{comment?count:postCounter(count)}</button>}<span class="reaction-preview"><span class="reaction-preview-avatars">{preview.map(user=><Avatar key={user.id} user={user} size={30}/>)}</span><button class="link" onClick={openList}>{count===0?"Пока нет реакций":`Реакции: ${count}`}</button></span></span>}
    <dialog class="reaction-dialog" ref={dialog} aria-label={comment?"Реакции на комментарий":"Реакции на публикацию"} onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }} onKeyDown={(e) => e.stopPropagation()}>
      <header><h2>{comment?"Оценили комментарий":"Оценили публикацию"}</h2><button class="icon-btn" aria-label="Закрыть список" onClick={() => dialog.current?.close()}>×</button></header>
      <ul>{items.map((item) => <li key={item.user.id}><Avatar user={item.user} /><UserLink user={item.user} /><ReactionIcon r={item.reaction} custom={custom} /></li>)}</ul>
      {!busy && !error && items.length === 0 && <p class="muted">Пока нет реакций</p>}
      <ErrorLine error={error} />
      {busy ? <Loading /> : error ? <button class="chip" onClick={() => load(cursor ?? 0)}>Повторить</button> : cursor !== null && <button class="chip" onClick={() => load(cursor)}>Показать ещё</button>}
    </dialog></>;
}

function SharePost({postId,count,onCount}:{postId:number;count:number;onCount:(count:number)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const hidden = useHiddenCounts();
  const [copied,setCopied]=useState(false);
  const [manual,setManual]=useState(false);
  const url=new URL(`/p/${postId}`, location.origin).href;
  async function copy() {
    setManual(false);
    setCopied(false);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      input.current?.focus();
      input.current?.select();
      setManual(true);
      return;
    }
    setCopied(true);
    // A successful clipboard operation is independent of the optional counter.
    try {
      const result=await put<{shares_count:number}>(`/posts/${postId}/share`);
      onCount(result.shares_count);
    } catch { /* Keep the previous count until the next post refresh. */ }
  }
  return <>
    <button class="chip post-share-action" title={hidden ? wallText("post.share") : wallText("post.shared",{count})} aria-label={wallText("post.share")}
      onClick={()=>{setCopied(false);setManual(false);dialog.current?.showModal();}}>
      <ActionIcon kind="share"/>{!hidden && <span>{postCounter(count)}</span>}
    </button>
    <dialog class="music-dialog share-post-dialog" ref={dialog} aria-label={wallText("post.shareTitle")}>
      <h2>{wallText("post.shareTitle")}</h2>
      <p>{wallText("post.shareHint")}</p>
      <ShareNotice/>
      <label>{wallText("post.link")}<input ref={input} readOnly value={url} onFocus={e=>e.currentTarget.select()}/></label>
      <p role="status">{copied?wallText("post.copied"):manual?wallText("post.manual"):""}</p>
      <div class="library-actions">
        <button class="primary" onClick={copy}>{wallText("post.copy")}</button>
        <button class="ghost" onClick={()=>dialog.current?.close()}>{wallText("workflow.close")}</button>
      </div>
    </dialog>
  </>;
}

function PhotoViewer({ p, initialIndex, close, react, bookmark, onCount, error }: {
  p: Post; initialIndex: number; close: () => void; react: () => void;
  bookmark: () => void; onCount: (n: number) => void; error: unknown;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(initialIndex);
  const [focusMode, setFocusMode] = useState(false);
  const move = (step: number) => setIndex((i) => (i + step + p.photos.length) % p.photos.length);
  useEffect(() => {
    const el = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => { el.close(); document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  return <dialog ref={dialog} class={focusMode ? "photo-viewer photo-focus" : "photo-viewer"} aria-label="Просмотр фотографий" onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }} onKeyDown={(e) => {
    if (p.photos.length < 2 || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
        (e.target as HTMLElement).closest("input, textarea, select, [contenteditable], .photo-details")) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
    if (e.key === "Home") { e.preventDefault(); setIndex(0); }
    if (e.key === "End") { e.preventDefault(); setIndex(p.photos.length - 1); }
  }}>
    <div class="photo-viewer-layout">
      <button type="button" class="photo-close sn-view-close" aria-label="Закрыть просмотр" onClick={close} autoFocus>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5L19 19M5 19L19 5"/></svg>
      </button>
      <button type="button" class="photo-expand" aria-label="На весь экран" aria-pressed={focusMode}
        title={focusMode ? "Показать описание и комментарии" : "На весь экран"} onClick={() => setFocusMode(!focusMode)}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d={focusMode ? "M8 3v5H3m13-5v5h5M8 21v-5H3m13 5v-5h5" : "M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5"} />
        </svg>
      </button>
      <div class="photo-stage">
        <div class="photo-image-wrap">
          <GalleryImage step={step=>{if ((window.visualViewport?.scale ?? 1) <= 1) move(step)}} photos={p.photos} index={index} label={`Фотография ${index + 1} из ${p.photos.length}`}/>
          {p.photos.length > 1 && <><button class="photo-prev" aria-label="Предыдущая фотография" onClick={() => move(-1)}>‹</button><button class="photo-next" aria-label="Следующая фотография" onClick={() => move(1)}>›</button></>}
        </div>
        <footer class="photo-toolbar"><span role="status" aria-atomic="true">{index + 1} / {p.photos.length}</span><a href={p.photos[index].url} target="_blank" rel="noopener" data-external>Открыть оригинал</a><a href={`/p/${p.id}`}>К публикации</a></footer>
      </div>
      <aside class="photo-details">
        <header class="photo-author"><Avatar user={p.author} /><div>{p.community ? <a href={`/c/${p.community.slug}`}>{p.community.name}</a> : <UserLink user={p.author} />}<div class="muted"><Time iso={p.created_at} /></div></div></header>
        <div class="photo-description"><div class="photo-actions"><button class="chip" aria-pressed={!!p.my_reaction} onClick={react} aria-label="Нравится"><ActionMark kind="heart" item={p.id} active={!!p.my_reaction}/></button><ReactionUsers postId={p.id} count={p.likes_count} /><button class="chip" aria-pressed={p.bookmarked} onClick={bookmark}><ActionMark kind="bookmark" item={p.id} active={!!p.bookmarked}/>{p.bookmarked ? "В закладках" : "В закладки"}</button></div>{p.text && <p class="post-text"><RichText text={p.text} /></p>}<ErrorLine error={error} /></div>
        <Comments post={p} onCount={onCount} />
      </aside>
    </div>
  </dialog>;
}

type VideoExperience = {caption_retry?:boolean;caption_status?:string;position:number;captions:string;can_edit:boolean;video:{qualities:string[];audience:string;mp4_url?:string;mp4_sources?:Record<string,string>}};

export function Video({ src, mp4, poster, title, onPlay }: { src: string; mp4?: string; poster: string; title?: string; onPlay?: () => void }) {
  const ref=useRef<HTMLVideoElement>(null);
  const switching=useRef<{position:number;playing:boolean}|null>(null);
  const id=(src||mp4||poster)?.match(/\/video\/([0-9a-f-]{36})\//)?.[1];
  const [experience,setExperience]=useState<VideoExperience|null>(null);
  const [captions,setCaptions]=useState("");const [captionURL,setCaptionURL]=useState("");const [quality,setQuality]=useState("");const [speed,setSpeed]=useState(1);
  const [clipStart,setClipStart]=useState("0");const [clipEnd,setClipEnd]=useState("10");const [editBusy,setEditBusy]=useState(false);const [editNote,setEditNote]=useState("");
  async function editMedia(action:string){setEditBusy(true);setError(null);try{await post(`/videos/${id}/edit-media`,{action,start:action==="cover"?(ref.current?.currentTime??0):Number(clipStart),end:Number(clipEnd)});setEditNote(action==="cover"?"Обложка обновлена. Обновите страницу для просмотра.":"Фрагмент создан в видеотеке и обрабатывается.")}catch(e){setError(e)}finally{setEditBusy(false)}}
  const [error,setError]=useState<unknown>(null);const lastSave=useRef(0);const watched=useRef(0);const tick=useRef(0);
  useEffect(()=>{let active=true;setExperience(null);setQuality("");switching.current=null;lastSave.current=0;watched.current=0;tick.current=0;
    if(id)void get<VideoExperience>(`/videos/${id}/experience`).then(d=>{if(active){setExperience(d);setCaptions(d.captions)}},e=>{if(active)setError(e)});
    return()=>{active=false};},[id]);
  useEffect(()=>{if(!id||!["queued","processing"].includes(experience?.caption_status??""))return;let alive=true;let timer:number;const poll=()=>{timer=window.setTimeout(async()=>{try{const data=await get<VideoExperience>(`/videos/${id}/experience`);if(alive){setExperience(data);if(data.caption_status==="ready")setCaptions(data.captions)}}catch{}if(alive)poll()},5000)};poll();return()=>{alive=false;clearTimeout(timer)}},[id,experience?.caption_status]);
  async function retryCaptions(){if(editBusy||!experience)return;setEditBusy(true);setError(null);try{await post(`/videos/${id}/captions/retry`,{});setExperience({...experience,caption_status:"queued",caption_retry:false})}catch(e){setError(e)}finally{setEditBusy(false)}}
  useEffect(()=>{if(!experience?.captions){setCaptionURL("");return;}const url=URL.createObjectURL(new Blob([experience.captions],{type:"text/vtt"}));setCaptionURL(url);return()=>URL.revokeObjectURL(url);},[experience?.captions]);
  const [mp4Only,setMp4Only]=useState(false);
  const attempted=useRef(new Set<string>());
  const waiting=useRef(0);
  const stopWaiting=()=>window.clearTimeout(waiting.current);
  useEffect(()=>{
    attempted.current.clear(); setMp4Only(false); setError(null);
    return stopWaiting;
  },[id]);
  function watchBuffer() {
    const el=ref.current;
    if(!el||el.paused||el.ended)return;
    stopWaiting();
    const start=el.currentTime;
    waiting.current=window.setTimeout(()=>{
      if(!el.paused && !el.ended && el.readyState<3 && el.currentTime===start) recover();
    },12000);
  }
  // Source errors do not bubble. Let the browser try the next <source>
  // before taking over, and try each actual URL at most once.
  function recover() {
    const el=ref.current;
    if(!el)return;
    stopWaiting();
    const failed=el.currentSrc || el.querySelectorAll("source")[el.querySelectorAll("source").length-1]?.src;
    if(!failed || attempted.current.has(failed))return;
    attempted.current.add(failed);
    const sources=experience?.video.mp4_sources??{};
    const choices=[quality,"360p",...Object.keys(sources),""];
    const alternative=choices.find(q=>{
      const url=q?sources[q]:mp4Default;
      return url && !attempted.current.has(new URL(url,location.href).href);
    });
    switching.current??={position:el.currentTime||0,playing:!el.paused||el.error!==null};
    if(alternative!==undefined) {
      setMp4Only(true);setQuality(alternative);setError(null);
      return;
    }
    const resume=switching.current;
    switching.current=null;
    setError(new VideoFailure(()=>{
      attempted.current.clear();setError(null);
      switching.current=resume;
      if(mp4Only||quality){setMp4Only(false);setQuality("");}
      else {el.preload="metadata";el.load();}
    }));
  }
  useEffect(()=>{if(switching.current&&ref.current){ref.current.preload="metadata";ref.current.load();}},[quality,mp4Only]);
  function changeQuality(next:string){
    const el=ref.current;if(next===quality||!el)return;
    switching.current??={position:Number.isFinite(el.currentTime)?el.currentTime:0,playing:!el.paused&&!el.ended};
    stopWaiting();attempted.current.clear();setMp4Only(false);setError(null);setQuality(next);
  }
  function loaded(){
    const el=ref.current;if(!el)return;el.playbackRate=speed;
    const previous=switching.current;if(!previous)return;switching.current=null;
    el.currentTime=Math.min(previous.position,Number.isFinite(el.duration)?Math.max(0,el.duration-0.05):previous.position);
    if(previous.playing)void el.play().catch(setError);
  }
  function progress(force=false){const el=ref.current;if(!id||!el||!Number.isFinite(el.currentTime))return;const now=performance.now();if(!el.paused&&tick.current)watched.current+=Math.min((now-tick.current)/1000,2);tick.current=now;
    if(!force&&now-lastSave.current<15000)return;lastSave.current=now;const seconds=Math.min(watched.current,30);watched.current=0;
    void put(`/videos/${id}/progress`,{position:el.currentTime,watched:seconds}).catch(setError);
  }
  // Браузер берёт первый источник, который умеет играть: HLS (Safari, iOS,
  // Android — с подстройкой качества под сеть) или MP4 (остальные).
  const hls = !mp4Only && !!src && document.createElement("video").canPlayType("application/vnd.apple.mpegurl") !== "";
  const mp4Default=mp4||experience?.video.mp4_url;
  const mp4Source=quality?(experience?.video.mp4_sources?.[quality]||mp4Default):mp4Default;
  const availableQualities=hls?(experience?.video.qualities??[]):Object.keys(experience?.video.mp4_sources??{}).sort((a,b)=>parseInt(a)-parseInt(b));
  return (
    <figure class="video"><div class="video-stage">
      {hls || mp4Source ? (
        <video ref={ref} onPlay={()=>{tick.current=performance.now();onPlay?.()}} onTimeUpdate={()=>progress()} onPause={()=>{if(!switching.current)progress(true)}} onEnded={()=>progress(true)} onLoadedMetadata={loaded} onError={recover} onWaiting={watchBuffer} onPlaying={stopWaiting} preload="none" poster={poster} playsInline>
          {hls && <source src={quality&&id?`/video/${id}/${quality}.m3u8`:src} type="application/vnd.apple.mpegurl" onError={mp4Source?undefined:recover} />}
          {mp4Source && <source src={mp4Source} type="video/mp4" onError={recover} />}
          {captionURL&&<track key={captionURL} kind="subtitles" label="Субтитры" src={captionURL} onLoad={e=>{const track=e.currentTarget.track;for(const cue of Array.from(track.cues??[]))if(cue instanceof VTTCue&&cue.line==="auto")cue.line=-4}} default/>}
        </video>
      ) : (
        <div class="video-fallback" style={{ backgroundImage: `url("${poster}")` }}>
          <p>Видео ещё готовится для этого браузера. Откройте его на телефоне или в Safari.</p>
        </div>
      )}
      {(hls||mp4Source)&&<VideoControls video={ref} qualities={availableQualities} quality={quality} onQuality={changeQuality} speed={speed} onSpeed={rate=>{setSpeed(rate);if(ref.current)ref.current.playbackRate=rate}} hasCaptions={!!captionURL}/>}
      </div>{title&&<figcaption>{title}</figcaption>}
      {id&&<VideoSummary key={id} id={id}/>}
      {experience?.caption_status&&<p class="muted video-caption-status">{({queued:"Субтитры в очереди",processing:"Распознаём речь…",no_speech:"В видео не обнаружена речь",failed:"Не удалось создать субтитры автоматически. Автор может добавить их вручную.",ready:"Субтитры созданы автоматически — возможны ошибки.",author:"Субтитры добавлены автором"} as Record<string,string>)[experience.caption_status]}</p>}
      {experience?.caption_retry&&<button type="button" class="ghost" disabled={editBusy} onClick={()=>void retryCaptions()}>Повторить распознавание (расходует квоту ИИ)</button>}
      {!!experience?.position&&<button class="video-resume" type="button" onClick={()=>{if(ref.current){ref.current.currentTime=experience.position;void ref.current.play().catch(setError)}}}>Продолжить с {Math.floor(experience.position)} с</button>}
      <ErrorLine error={error}/>
      {experience?.can_edit&&<label>Кому доступно видео<select value={experience.video.audience} onChange={async e=>{const audience=e.currentTarget.value;try{await put(`/videos/${id}/audience`,{audience});setExperience({...experience,video:{...experience.video,audience}})}catch(e){setError(e)}}}><option value="everyone">Все</option><option value="friends">Друзья</option><option value="only_me">Только я</option></select></label>}
      {experience?.can_edit&&<details class="video-editor"><summary>Редактировать субтитры</summary><textarea aria-label="Субтитры WebVTT" rows={6} value={captions} onInput={e=>setCaptions(e.currentTarget.value)}/><button class="primary" type="button" onClick={async()=>{try{await put(`/videos/${id}/captions`,{content:captions});setExperience({...experience,captions,caption_status:"author",caption_retry:false});setError(null)}catch(e){setError(e)}}}>Сохранить субтитры</button></details>}
      {experience?.can_edit&&<details class="video-editor"><summary>Обрезка и обложка</summary><p>Обрезка создаёт отдельное видео. Исходник сохраняется.</p><label>Начало, секунды<input type="number" min="0" step="0.1" value={clipStart} onInput={e=>setClipStart(e.currentTarget.value)}/></label><label>Конец, секунды<input type="number" min="0" step="0.1" value={clipEnd} onInput={e=>setClipEnd(e.currentTarget.value)}/></label><button class="primary" type="button" disabled={editBusy} onClick={()=>editMedia("trim")}>Создать фрагмент</button><button class="primary" type="button" disabled={editBusy} onClick={()=>editMedia("cover")}>Текущий кадр как обложка</button><p role="status">{editNote}</p></details>}
    </figure>
  );
}

export function Comments({ post: p, onCount, onReport }: { post: Post & {discussion?:VideoDiscussion}; onCount: (n: number) => void; onReport?: (c: Comment) => void }) {
  const motion=useCommentMotion(p.id);
  const order=useDiscussionOrder(me()?.id,p.id,!!p.discussion);
  const roots=useLoad(order.load,[p.id]);
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const commentInput = useRef<HTMLInputElement>(null);
  const [pendingReview,setPendingReview]=useState(false);
  const [text, setText] = useState("");
  const [draft,setDraft]=useState(emptyDraft);
  const [attaching,setAttaching]=useState(false);
  async function attachComment(selected:File[]) {
    if (attaching || sending) return;
    const left=10-draft.photos.length-draft.documents.length-draft.videos.length-draft.tracks.length-Number(!!draft.personal);
    if(selected.length>left){setError(new ApiError(400,"attachment_limit",wallText("upload.limit")));return;}
    setAttaching(true);setError(null);
    try {
      for(const f of selected) {
        if(isPhotoFile(f)){
          const photo=await uploadAttachment<Photo>("photo",f);
          setDraft(d=>({...d,photos:[...d.photos,photo]}));
        } else {
          const doc=await uploadAttachment<Doc>("document",f);
          setDraft(d=>({...d,documents:[...d.documents,doc]}));
        }
      }
    }catch(e){showActionError(e,setError,"Не удалось загрузить вложение");}
    finally{setAttaching(false);}
  }
  const [sending,setSending]=useState(false);
  const [error, setError] = useState<unknown>(null);
  const [expanded, setExpanded] = useState<Record<number, Comment[]>>({});

  async function loadReplies(c: Comment) {
    const r = await get<Page<Comment>>(`/comments/${c.id}/replies?limit=50`);
    setExpanded((x) => ({ ...x, [c.id]: r.items }));
  }

  async function send(e: Event) {
    e.preventDefault();
    if(sending||attaching)return;
    setSending(true);
    setError(null);
    try {
      const created=await post<{id:number;pending_review?:boolean}>(`/posts/${p.id}/comments`, { text, photo_ids:[...draft.photos,...(draft.personal?[draft.personal]:[])].map(x=>x.id),track_ids:draft.tracks.map(x=>x.id),video_ids:draft.videos.map(x=>x.id),document_ids:draft.documents.map(x=>x.id),sticker:draft.sticker, ...(replyTo ? { reply_to_id: replyTo.id } : {}) });
      setText("");
      setDraft(emptyDraft());
      const root = replyTo ? (replyTo.parent_id ?? replyTo.id) : null;
      setReplyTo(null);
      setPendingReview(!!created.pending_review);
      if (created.pending_review) return;
      motion.sent(created.id);
      onCount(p.comments_count + 1);
      if (root) { const c = roots.data?.items.find((x) => x.id === root); if (c) await loadReplies(c); }
      roots.reload();
    } catch (err) { setError(err); } finally {setSending(false);}
  }

  async function remove(c: Comment) {
    try{await del(`/comments/${c.id}`)}catch(e){setError(e);return}
    if(c.id===order.pin)order.toggle(c.id);
    onCount(Math.max(0,p.comments_count-1));
    roots.reload();
    if (c.parent_id) setExpanded((x) => ({ ...x, [c.parent_id!]: (x[c.parent_id!] ?? []).filter((r) => r.id !== c.id) }));
  }

  const reactComment=async(c:Comment,r:string)=>{try{if(r===c.my_reaction)await del(`/comments/${c.id}/reactions`);else await post(`/comments/${c.id}/reactions`,{reaction:r});roots.reload();if(c.parent_id){const root=roots.data?.items.find(x=>x.id===c.parent_id);if(root)await loadReplies(root)}}catch(e){setError(e)}};
  const one = (c: Comment) => (
    <li key={c.id} class="comment" ref={el=>motion.row(c.id,el)} id={`comment-${c.id}`}>
      <Avatar user={c.author} size={28} />
      <div>
        <UserLink user={c.author} />{c.author.id === p.author.id && !p.community && <span class="comment-author-label">Автор</span>}
        {c.reply_to && <span class="muted"> ответ {c.reply_to.first_name}</span>}
        {order.pin===c.id&&<small class="video-pin-note">Закреплено у меня</small>}
        <p><VideoText text={c.text} video={p.discussion}/></p>
        <CommentMedia c={c}/>
        <div class="comment-meta">
          <Time iso={c.created_at} />
          {p.discussion&&!c.parent_id&&<button class="link" aria-pressed={order.pin===c.id} onClick={()=>order.toggle(c.id)}>{order.pin===c.id?"Открепить":"Закрепить у меня"}</button>}
          <button class="link" onClick={() => {
            setReplyTo(c);
            commentInput.current?.focus();
          }}>Ответить</button>
          <button class="link" title="Скопировать ссылку на публикацию" onClick={()=>navigator.clipboard.writeText(`${location.origin}/p/${p.id}`).catch(setError)}>Поделиться</button>
          <button class="chip" aria-label="Нравится комментарий" aria-pressed={!!c.my_reaction} onClick={()=>reactComment(c,c.my_reaction||"like")}>{c.my_reaction && c.my_reaction!=="like"?<ReactionIcon r={c.my_reaction} custom={[]}/>:<ActionMark kind="heart" item={c.id} active={c.my_reaction==="like"}/>}</button>
          <details class="comment-reaction-menu"><summary aria-label="Выбрать реакцию на комментарий">…</summary><div>{reactions.map(([id,emoji,label])=><button title={label} aria-label={label} onClick={e=>{void reactComment(c,id);e.currentTarget.closest("details")?.removeAttribute("open");}}>{emoji}</button>)}</div></details>
          <ReactionUsers postId={c.id} count={c.likes_count} comment/>
          {me()?.id === c.author.id && <button class="link" onClick={() => remove(c)}>Удалить</button>}
        </div>
        {me()?.id!==c.author.id&&(onReport?<button class="link clip-comment-report" aria-label="Пожаловаться на комментарий" onClick={()=>onReport(c)}>Пожаловаться</button>:<ReportButton target={{type:"comment",id:c.id}}/>)}
        {!c.parent_id && c.replies_count > 0 && !expanded[c.id] && (
          <button class="link" onClick={() => loadReplies(c)}>Показать ответы: {c.replies_count}</button>
        )}
        {expanded[c.id] && <ul class="replies">{expanded[c.id].map(one)}</ul>}
      </div>
    </li>
  );

  return (
    <section class="comments" aria-label="Комментарии">
      {p.discussion&&!!roots.data?.items.length&&order.controls(!!roots.data.next_cursor)}
      {p.discussion&&roots.data&&!roots.data.items.length&&!roots.error&&<p class="muted">Пока нет комментариев. Напишите первым.</p>}
      {roots.error ? <ErrorLine error={roots.error} /> : !roots.data ? <Loading /> : <ul ref={motion.list}>{order.sorted(roots.data.items).map(one)}</ul>}
      {roots.data?.next_cursor&&<button class="link" onClick={async()=>{try{const old=roots.data!;const page=await get<Page<Comment>>(`/posts/${p.id}/comments?limit=50&after=${old.next_cursor}`);roots.set({...page,items:[...old.items,...page.items.filter(c=>!old.items.some(x=>x.id===c.id))]});}catch(e){setError(e)}}}>Показать следующие комментарии</button>}
      <CommentExtras value={draft} onChange={setDraft} disabled={sending||attaching}/>
      {attaching&&<small role="status">Загружаем вложения…</small>}
      {pendingReview && <p role="status">Комментарий отправлен на проверку модератору.</p>}
      <CommentNotice post={p}/>
      <form class="comment-form" onSubmit={send} {...fileDrop(attachComment, sending||attaching)}>
        {replyTo && <p class="muted" role="status">В ответ на комментарий пользователя {fullName(replyTo.author)} <button type="button" class="link" onClick={() => setReplyTo(null)}>Отменить</button></p>}
        <label class="sr-only" for={`c-${p.id}`}>Комментарий</label>
        <input ref={commentInput} id={`c-${p.id}`} value={text} maxLength={2000} placeholder="Написать комментарий" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
        <button class="primary" disabled={sending||attaching||(!text.trim()&&!draft.sticker&&!draft.personal&&!draft.photos.length&&!draft.tracks.length&&!draft.videos.length&&!draft.documents.length)}>{sending?"Отправляем…":"Отправить"}</button>
      </form>
      <ErrorLine error={error} />
    </section>
  );
}

// Лента с подгрузкой по курсору.
export function PostList({ path, empty, header, appendRef, profileWall, revision = 0 }: { revision?: number; profileWall?:boolean; appendRef?:{current:((p:Post)=>void)|undefined}; path: string; empty: string; header?: (add: (p: Post) => void, isEmpty:boolean) => h.JSX.Element | null }) {
  useWallLocale();
  const [tuning,setTuning]=useState<Post|null>(null);
  const [pinned,setPinned]=useState<Post|null>(null);
  const [canPin,setCanPin]=useState(false);
  async function pinPost(id:number) {
    if(busy)return;
    const scope = generation.current;
    setBusy(true);setError(null);
    try {
      if(pinned?.id===id)await del(path+"/pin");
      else await put(path+"/pin",{post_id:id});
      if (scope === generation.current) await load();
    } catch(e) {
      if (scope === generation.current) setError(e);
    } finally {
      if (scope === generation.current && !request.current) setBusy(false);
    }
  }
  const [items, setItems] = useState<Post[] | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const added = useRef<Post[]>([]);
  const [hidden, setHidden] = useState<Post | null>(null);
  const generation = useRef(0);
  const feedbackBusy = useRef(false);
  const recommendations = path.startsWith("/feed?") && new URLSearchParams(path.split("?")[1]).get("mode") === "recommendations";
  async function hide(p: Post) {
    if (feedbackBusy.current) return;
    const scope = generation.current;
    feedbackBusy.current = true;
    try { await put(`/posts/${p.id}/recommendation-hide`); if (scope !== generation.current) return; setItems(xs => xs?.filter(x => x.id !== p.id) ?? []); setHidden(p); }
    finally { feedbackBusy.current = false; }
  }
  async function undoHide() {
    if (!hidden || feedbackBusy.current) return;
    const scope = generation.current;
    feedbackBusy.current = true;
    try { await del(`/posts/${hidden.id}/recommendation-hide`); if (scope !== generation.current) return; setItems(xs => [hidden, ...(xs ?? []).filter(x => x.id !== hidden.id)]); setHidden(null); setError(null); }
    catch(e) { if (scope === generation.current) setError(e); } finally { feedbackBusy.current = false; }
  }

  async function load(before?: number | null) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      const sep = path.includes("?") ? "&" : "?";
      const r = await get<Page<Post> & {pinned_post?:Post;can_pin?:boolean}>(path + (before ? `${sep}before=${before}` : ""), controller.signal);
      if (controller.signal.aborted) return;
      if (!before) { setPinned(r.pinned_post??null); setCanPin(!!r.can_pin); }
      const fresh = added.current;
      added.current = [];
      setItems(xs => {
        const prefix = before && xs ? xs : fresh;
        const seen = new Set(prefix.map(p=>p.id));
        return [...prefix, ...r.items.filter(p=>!seen.has(p.id))];
      });
      setCursor(r.next_cursor);
    } catch (e) { if (!controller.signal.aborted) setError(e); }
    finally {
      if (!controller.signal.aborted) { request.current = null; setBusy(false); }
    }
  }

  useLayoutEffect(() => {
    setItems(null); setCursor(null); setPinned(null); setCanPin(false);
    setHidden(null); setTuning(null); added.current = [];
    void load();
    return () => { generation.current++; request.current?.abort(); };
  }, [path, revision]);

  const ordered=items&&pinned?[pinned,...items.filter(x=>x.id!==pinned.id)]:items;
  const pinControl=(p:Post)=><button disabled={busy} class={profileWall?"chip":"link"} onClick={()=>void pinPost(p.id)}>{wallText(pinned?.id===p.id?"wall.remove":"wall.pin")}</button>;
  const renderPost=(p:Post)=><PostView key={p.id} initial={p} profileTools={profileWall?(canPin?pinControl(p):null):undefined} onTune={recommendations?setTuning:undefined} onHide={recommendations?hide:undefined} onDelete={()=>{
    if(pinned?.id===p.id)setPinned(null);
    setItems(xs=>xs?.filter(x=>x.id!==p.id)??[]);
  }}/>;
  const add = (p: Post) => {
    if (request.current) added.current.unshift(p);
    setItems(xs => [p, ...(xs ?? []).filter(x=>x.id!==p.id)]);
  };
  useLayoutEffect(()=>{
    if(!appendRef)return;
    appendRef.current=add;
    return ()=>{appendRef.current=undefined};
  },[appendRef]);
  return (
    <div class="post-list">
      {header?.(add,ordered?.length===0&&!error)}
      {tuning&&<PreferenceDialog source={tuning} close={()=>setTuning(null)} saved={()=>{
        setTuning(null);window.dispatchEvent(new Event("feed-preferences-updated"));void load();
      }}/>}
      {recommendations&&items&&!error&&<TopicMix items={items}/>}
      {hidden && <div class="feed-top-card" role="status">Запись скрыта из рекомендаций. <button class="link" onClick={undoHide}>Отменить</button></div>}
      <ErrorLine error={error} />
      {ordered===null?(error?<button class="ghost" onClick={()=>void load()}>Повторить загрузку</button>:<Loading/>):ordered.length===0?<Empty>{empty}</Empty>:
        ordered.map(p=>canPin||pinned?.id===p.id?<section key={p.id}>
          {pinned?.id===p.id&&<strong>📌 {wallText("wall.pinned")}</strong>}
          {canPin&&!profileWall&&pinControl(p)}
          {renderPost(p)}
        </section>:renderPost(p))}
      {cursor && <button class="ghost more" disabled={busy} onClick={() => load(cursor)}>Показать ещё</button>}
    </div>
  );
}

function PreferenceDialog({source,close,saved}:{source:Post;close:()=>void;saved:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const modal=ref.current;modal?.showModal();return()=>modal?.close();},[]);
  return <dialog class="music-dialog" ref={ref} aria-label={wallText("feed.why")} onCancel={close}>
    <button class="ghost" onClick={close}>{wallText("feed.close")}</button>
    <FeedPreferences source={source} onSaved={saved}/>
  </dialog>;
}
