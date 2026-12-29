import { VoiceMeter } from "./voicemeter.js";
import { DocumentHint, MeetingDraft, PeerIdentity } from "./readersafety.js";
import { LivePlayer, liveLabel, liveDoc } from "./live-chat.js";
import {openBotPanel} from "./botpanel.js";
import {emojiSections} from "./emoji-catalog.js";
import { SearchLens } from "./searchlens.js";
import { animateSocial, SocialGlyph } from "./socialmotion.js";
import { fileDrop } from "./file-drop.js";
import { attachmentAccept } from "./attachment-files.js";
import { useChatDraft } from "./chatdraft.js";
import { BusinessPanel, ChatMiniApps, VoiceTranscript } from "./chatworkspace.js";
import { useChatTranslator } from "./chattranslate.js";
import { ImportantMessages } from "./important-messages.js";
import { ReactionBar, useReactions } from "./message-reactions.js";
import { translate as t, useLocale } from "./i18n.js";
import { ChatFileDraft, useChatFiles, MAX_CHAT_FILES } from "./chatfiles.js";
import { ScheduleDraft } from "./chatextensions.js";
import { ChatTools } from "./chattools.js";
import { ChatPhoto } from "./chatphotos.js";
import { ChatDialog, useChatDesign } from "./chatdialog.js";
import { VideoRecorder, PrivateVideo, VideoMessage, ChatGifts, chatServices, ServiceCard } from "./chatmedia.js";
import { AIChatEntry } from "./ai-chat.js";
import { useCloudBox, CloudBoxPicker } from "./cloudbox.js";
import { AIText } from "./ai.js";
import { MessageReport } from "./messagereport.js";
import { messageLinks } from "./message-links.js";
import { MessageForward } from "./message-forward.js";
import { useMessageStars } from "./message-stars.js";
import { CustomStickers } from "./customstickers.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useLayoutEffect, useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, Conversation, Message, Page, UserCard, fetchBlob, fullName, get, post, put, del, upload } from "./api.js";
import { Icon, navIcon } from "./shellparts.js";
import { DocList } from "./posts.js";
import { startCall } from "./calls.js";
import { on, sendTyping } from "./realtime.js";
import { navigate } from "./router.js";
import { me, sectionState } from "./session.js";
import { Avatar, Empty, ErrorLine, Loading, Time, duration, useLoad } from "./ui.js";

// A first message opens a new route. Keep only its identifiers until the chat mounts.
let firstSent:{chat:number;message:number;owner:number;until:number}|null=null;

function MessageReceipt({read}:{read:boolean}){
  const node=useRef<HTMLSpanElement>(null);
  const previous=useRef(read);
  const en=useLocale()==="en";
  const label=read?(en?"Read":"Прочитано"):(en?"Sent":"Отправлено");
  useLayoutEffect(()=>{
    if(read&&!previous.current)animateSocial(node.current,"receipts");
    previous.current=read;
  },[read]);
  return <span class="sn-receipt" ref={node} role="img" aria-label={label} title={label}>
    {read?<SocialGlyph kind="receipts"/>:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg>}
  </span>;
}

const title = (c: Conversation) => (c.kind === "group" ? c.title || "Беседа" : c.peer ? fullName(c.peer) : "Диалог");

function MessageField({ value, onInput }: { value: string; onInput: (e: Event) => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = field.current;
    if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 144)}px`; }
  }, [value]);
  return <textarea ref={field} rows={1} value={value} onInput={onInput} placeholder="Сообщение" aria-label="Сообщение" title="Enter — отправить, Shift+Enter — новая строка" maxLength={4000} onKeyDown={(e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); }
  }} />;
}

type ChatRow=Conversation&{work?:boolean;channel?:boolean;has_draft?:boolean};
const folders=[["","Все"],["personal","Личные"],["work","Работа"],["groups","Группы"],["channels","Каналы"],["drafts","Черновики"]];

async function openCommunitySpaces() {
    const uid = me()?.id;
    const path = "/static/spaces.js";
    try {
        const { openSpaces } = await import(path);
        if (uid && me()?.id === uid)
            await openSpaces({ name: "SocialNet", css: "/static/spaces.css", valid: () => me()?.id === uid,
                request: (body:unknown) => post("/spaces", body), ice: () => get("/calls/config") });
    }
    catch {
        alert("Серверы временно недоступны. Обновите страницу.");
    }
}
export function ConversationsPage() {
  useChatDesign();
  const [folder,changeFolder]=useState(sectionState.folder);
  function setFolder(next:string){sectionState.folder=next;changeFolder(next);}
  return <section>
    <h1>Сообщения</h1>
    <div class="chat-library">
      <ImportantMessages/>
      <a class="chip" href="/collections">Избранные материалы</a>
      <BusinessPanel/>
    </div>
    <button type="button" class="bot-launch" onClick={openCommunitySpaces}>Серверы и запросы</button>
    <AIChatEntry/>
    <button type="button" class="bot-launch" onClick={()=>openBotPanel()}>✦ Чаты с помощниками Mango</button>
    <div role="group" aria-label="Папки чатов" class="chat-folders">
      {folders.map(([value,name])=><button type="button" key={value} aria-pressed={folder===value} onClick={()=>setFolder(value)}>{name}</button>)}
    </div>
    <Folder key={`${me()?.id}:${folder}`} folder={folder}/>
  </section>;
}

function Folder({folder}:{folder:string}) {
  const [rows,setRows]=useState<ChatRow[]>(),[cursor,setCursor]=useState<number|null>(null);
  const [busy,setBusy]=useState(false),[changing,setChanging]=useState<number>(),[error,setError]=useState<unknown>(null);
  const sequence=useRef(0);
  async function load(before?:number){
    const seq=++sequence.current;
    setBusy(true);setError(null);
    try{
      const params=new URLSearchParams({limit:"50"});
      if(folder)params.set("folder",folder);
      if(before)params.set("before",String(before));
      const page=await get<Page<ChatRow>>("/conversations?"+params);
      if(seq!==sequence.current)return;
      setRows(old=>before?[...(old??[]),...page.items]:page.items);
      setCursor(page.next_cursor);
    }catch(e){if(seq===sequence.current)setError(e)}
    finally{if(seq===sequence.current)setBusy(false)}
  }
  useEffect(()=>{
    const update=()=>void load();
    update();
    const off=["message","message_updated","chat_channel","chat_draft","chat_folder","realtime_connected"].map(e=>on(e,update));
    window.addEventListener("focus",update);
    return ()=>{sequence.current++;off.forEach(fn=>fn());window.removeEventListener("focus",update)};
  },[folder]);
  async function work(c:ChatRow){
    setChanging(c.id);
    try{await put(`/conversations/${c.id}/folder`,{folder:c.work?"":"work"});await load()}
    catch(e){setError(e)}
    finally{setChanging(undefined)}
  }
  const empty=folder==="work"?"Нажмите «В работу» рядом с беседой, чтобы добавить её сюда.":folder==="channels"?"Владелец группы может включить режим канала в меню беседы.":folder==="drafts"?"Включите «Облачный черновик» в нужном чате. Здесь появятся беседы с сохранённым текстом.":folder?"В этой папке пока нет бесед.":"Диалогов пока нет. Напишите кому-нибудь из друзей.";
  return <div>
    {error&&<div><ErrorLine error={error}/><button onClick={()=>void load()}>Повторить</button></div>}
    {!rows&&!error&&<Loading/>}
    {rows?.length===0&&<Empty>{empty}</Empty>}
    {!!rows?.length&&<ul class="conv-list">
      {rows.map(c=><li key={c.id} class="chat-folder-row">
        <a href={`/im/${c.id}`} class={c.unread?"conv unread":"conv"}>
          {c.peer?<Avatar user={c.peer}/>:<span class="avatar avatar-letter group" aria-hidden="true">{c.members_count}</span>}
          <span class="conv-main">
            <span class="conv-title">{c.channel&&"Канал · "}{title(c)}</span>
            <span class="muted conv-last">{c.has_draft?<strong>Черновик</strong>:preview(c.last_message)}</span>
          </span>
          <span class="conv-side">
            {c.last_message&&<Time iso={c.last_message.created_at}/>}
            {c.unread>0&&<span class="badge" aria-label={`непрочитанных: ${c.unread}`}>{c.unread}</span>}
          </span>
        </a>
        <button type="button" class="chip" disabled={changing!==undefined} aria-pressed={!!c.work} aria-label={`${c.work?"Убрать из папки «Работа»":"Добавить в папку «Работа»"} · ${title(c)}`} onClick={()=>void work(c)}>{c.work?"В работе ✓":"В работу"}</button>
      </li>)}
    </ul>}
    {cursor&&<button disabled={busy} onClick={()=>void load(cursor)}>Ещё беседы</button>}
  </div>
}
function preview(m?: Message) {
  if (!m) return "";
  if (m.encrypted) return "Зашифрованное сообщение";
  if (m.body) return m.body;
  return m.attachments.map((a) => liveDoc(a)?liveLabel(a.title!):({ video: "Видеосообщение", photo: "Фото", track: "Трек", voice: "Голосовое", document: "Документ" })[a.kind]).join(", ");
}

// /im/u/:id — открыть (или создать) личный диалог с пользователем
export function DirectPage({ userId }: { userId: number }) {
  const sending = useRef(false);
  const [error, setError] = useState<unknown>(null);
  const [text, setText] = useState("");
  const peer = useLoad(() => get<UserCard>(`/users/${userId}`), [userId]);
  async function send(e: Event) {
    e.preventDefault();
    if (sending.current || !text.trim()) return;
    sending.current = true;
    try {
      const m = await post<Message>(`/users/${userId}/messages`, { body: text });
      firstSent={chat:m.conversation_id,message:m.id,owner:m.sender_id,until:Date.now()+8000};
      navigate(`/im/${m.conversation_id}`, true);
    } catch (err) { setError(err); } finally { sending.current = false; }
  }
  return (
    <section class="chat">
      <h1>{peer.data ? fullName(peer.data) : "Новый диалог"}</h1>
      {peer.data && peer.data.id===userId && <PeerIdentity user={peer.data} loaded/>}
      <Empty>Сообщений ещё нет.</Empty>
      <form class="chat-form" onSubmit={send}>
        <MessageField value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
        <button class="primary" disabled={!text.trim()}>Отправить</button>
      </form>
      <ErrorLine error={error} />
    </section>
  );
}

// No message bodies or search strings are stored. Keep a bounded set of offsets.
const readingOffsets=sectionState.chatOffsets;
export function ChatPage({ id }: { id: number }) {
  useChatDesign();
  const [editing,setEditing]=useState<Message|null>(null);
  const [reply,setReply]=useState<Message|null>(null);
  const [menu,setMenu]=useState<number|null>(null);
  const [selected,setSelected]=useState<number[]>([]);
  const [titleOpen,expandTitle]=useState(false);
  const stars=useMessageStars(id);
  const [notice,setNotice]=useState("");
  const [linksToCopy,setLinksToCopy]=useState<string[]|null>(null);
  const [copyManually,setCopyManually]=useState(false);
  const [submitting,setSubmitting]=useState(false);
  const [forward,setForward]=useState<Message|null>(null);
  const currentConversation=useRef(id);
  currentConversation.current=id;
  const [search,setSearch]=useState("");
  const [showSearch,setShowSearch]=useState(false);
  const cloud=useChatDraft(id);
  const [editText,setEditText]=useState("");
  const [miniApps,setMiniApps]=useState(false);
  const cloudBox=useCloudBox();
  const [showCloudBox,setShowCloudBox]=useState(false);
  const [attachMenu,setAttachMenu]=useState(false);
  const files=useChatFiles(id);
  const delivery=useRef<{payload:string;id:string}|null>(null);
  const [track,setTrack]=useState<{id:string;title:string}|null>(null);
  const [video,setVideo]=useState<VideoMessage|null>(null);
  const [videoPicker,setVideoPicker]=useState(false);
  const [giftPicker,setGiftPicker]=useState(false);
  const [servicePicker,setServicePicker]=useState(false);
  const [voice,setVoice]=useState<{id:string;duration_sec:number;url:string}|null>(null);
  const [musicChoices,setMusicChoices]=useState<{id:string;title:string}[]>([]);
  const [emoji,setEmoji]=useState(false);
  const [emojiGroup,setEmojiGroup]=useState<keyof typeof emojiSections>("Лица");
  const [suggestions,setSuggestions]=useState<{id:string;url:string;title:string}[]>([]);
  const photoInput=useRef<HTMLInputElement>(null);
  const recorder=useRef<MediaRecorder|null>(null);
  const recordingTimer=useRef<ReturnType<typeof setTimeout>>();
  const [started,setRecording]=useState<number|null>(null);
  const recording=started!==null;
  const [preparingVoice,setPreparingVoice]=useState(false);
  const voiceBusy=useRef(false),alive=useRef(true);
  function discardRecording(){
    clearTimeout(recordingTimer.current);
    const rec=recorder.current;
    recorder.current=null;
    if(!rec)return;
    rec.onstop=null;rec.ondataavailable=null;rec.onerror=null;
    if(rec.state!=="inactive")rec.stop();
    rec.stream.getTracks().forEach(t=>t.stop());
    if(alive.current)setRecording(null);
  }
  useEffect(()=>{
    void get<{items:{id:string;url:string;title:string}[]}>("/stickers").then(r=>setSuggestions(r.items),()=>{});
    return()=>{alive.current=false;discardRecording();};
  },[]);
  async function recordVoice(){
    if(sending.current||voiceBusy.current)return;
    if(recorder.current){
      if(recorder.current.state!=="inactive")recorder.current.stop();
      return;
    }
    voiceBusy.current=true;setPreparingVoice(true);
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!alive.current){stream.getTracks().forEach(t=>t.stop());return;}
      let rec:MediaRecorder;
      try{rec=new MediaRecorder(stream);}catch(e){stream.getTracks().forEach(t=>t.stop());throw e;}
      recorder.current=rec;const chunks:BlobPart[]=[];
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      rec.onerror=()=>{
        if(recorder.current!==rec)return;
        discardRecording();setError(new Error("Не удалось записать голосовое сообщение"));
      };
      recordingTimer.current=setTimeout(()=>{if(rec.state!=="inactive")rec.stop()},290000);
      rec.onstop=async()=>{
        if(recorder.current!==rec||!alive.current)return;
        discardRecording();
        if(!chunks.length){setError(new Error("Запись пустая. Попробуйте ещё раз."));return;}
        voiceBusy.current=true;setPreparingVoice(true);
        try{const result=await upload<{id:string;duration_sec:number;url:string}>("/voice",new File(chunks,"voice.webm",{type:rec.mimeType}));if(alive.current)setVoice(result);}
        catch(e){if(alive.current)setError(e);}
        finally{voiceBusy.current=false;if(alive.current)setPreparingVoice(false);}
      };
      rec.start();setRecording(performance.now());
    }catch(e){discardRecording();if(alive.current)setError(e);}
    finally{voiceBusy.current=false;if(alive.current)setPreparingVoice(false);}
  }
  async function chooseMusic(){setAttachMenu(false);try{setMusicChoices((await get<{items:{id:string;title:string}[]}>(`/users/${me()?.id}/music?limit=50`)).items);}catch(e){setError(e);}}
  function attachLocation(){setAttachMenu(false);navigator.geolocation.getCurrentPosition(p=>{if(!alive.current||sending.current)return;setText(old=>`${old}\nhttps://www.openstreetmap.org/?mlat=${p.coords.latitude.toFixed(5)}&mlon=${p.coords.longitude.toFixed(5)}`)},e=>setError(new Error(e.message)),{timeout:15000});}
  useEffect(()=>{setForward(null);setEditing(null);setReply(null);setMenu(null);setSelected([]);setVideo(null);setVideoPicker(false);setGiftPicker(false);setServicePicker(false);setShowStickers(false);setShowSearch(false);setSearch("");},[id]);
  useEffect(()=>{const close=(e:Event)=>{if(!(e.target as Element)?.closest?.(".message-actions"))setMenu(null);};const esc=(e:KeyboardEvent)=>{if(e.key==="Escape"){setMenu(null);}};document.addEventListener("pointerdown",close);document.addEventListener("keydown",esc);return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",esc);};},[]);
  function updateMessage(m:Message){
    setMsgs(xs=>xs?.map(x=>{
      if(x.id===m.id)return m;
      if(x.reply?.id!==m.id)return x;
      return {...x,reply:m.deleted_at?{id:m.id,deleted:true}:{...x.reply,deleted:false,author_id:m.sender_id,snippet:Array.from(m.body||"").slice(0,160).join("")}};
    })??null);
    setReply(x=>x?.id===m.id?(m.deleted_at?null:m):x);
    setPinned(x=>x?.id===m.id?m:x);
  }
  const [anchor,setAnchor]=useState<number|null>(null);
  const jumpSeq=useRef(0);
  useEffect(()=>()=>{jumpSeq.current++},[id]);
  async function jump(mid:number){
    const seq=++jumpSeq.current;
    try {
      if(!msgs?.some(m=>m.id===mid&&!m.deleted_at)){
        const page=await get<Page<Message>>(`/conversations/${id}/messages?around=${mid}`);
        if(seq!==jumpSeq.current)return;
        setMsgs(xs=>{
          const merged=new Map(page.items.map(m=>[m.id,m]));
          for(const m of xs??[])merged.set(m.id,m);
          return [...merged.values()].sort((a,b)=>a.id-b.id);
        });
      }
      setShowSearch(false);setAnchor(mid);
    }catch(e){
      if(seq!==jumpSeq.current)return;
      if(e instanceof ApiError&&e.status===404){
        setMsgs(xs=>xs?.map(x=>x.reply?.id===mid?{...x,reply:{id:mid,deleted:true}}:x)??null);
      }else setError(e);
    }
  }
  useEffect(()=>on("message_updated",(m:Message)=>{if(m.conversation_id===id)updateMessage(m);}),[id]);
  function edit(m:Message){if(sending.current)return;setEditText(m.body||"");setEditing(m);setReply(null);setMenu(null);}
  function cancelEdit(){setEditing(null);setEditText("");}
  async function remove(m:Message){setMenu(null);if(!confirm(t("trash.remove")))return;try{updateMessage(await del<Message>(`/conversations/${id}/messages/${m.id}`));if(editing?.id===m.id)cancelEdit();}catch(e){setError(e);}}
  async function star(mid:number){
    const important=!stars.ids.includes(mid);setMenu(null);
    if(await stars.change(mid,important))setNotice(important?t("stars.saved"):t("stars.removed"));
  }
  async function copy(value:string){try{await navigator.clipboard.writeText(value);setNotice("Текст скопирован");setMenu(null);}catch(e){setError(e);}}
  async function copyLink(value:string){setMenu(null);try{await navigator.clipboard.writeText(value);setNotice("Ссылка скопирована");setLinksToCopy(null);setCopyManually(false);}catch{setLinksToCopy([value]);setCopyManually(true);}}
  function chooseLink(body:string){const links=messageLinks(body);setMenu(null);setCopyManually(false);if(links.length===1)void copyLink(links[0]);else if(links.length>1)setLinksToCopy(links);}
  useEffect(()=>{setLinksToCopy(null);setCopyManually(false);},[id]);
  const sending = useRef(false);
  useLocale();
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const reactions=useReactions(id,(msgs??[]).filter(m=>!m.deleted_at&&m.kind==="text").map(m=>m.id));
  const [conv, setConv] = useState<Conversation | null>(null);
  const [sent,setSent]=useState<number|null>(()=>
    firstSent?.chat===id && firstSent.owner===me()?.id && firstSent.until>Date.now()?firstSent.message:null);
  useLayoutEffect(()=>{
    if(!sent || !msgs)return;
    if(firstSent?.message===sent)firstSent=null;
    animateSocial(document.querySelector("#message-"+sent+".mine"),"messages");
    setSent(null);
  },[sent,msgs]);
  const [nativeCall,setNativeCall]=useState(()=>{const value=new URLSearchParams(location.search).get("call");return value==="audio"||value==="video"?value:null;});
  const text=editing?editText:cloud.text;
  const setText=editing?setEditText:cloud.setText;
  const [error, setError] = useState<unknown>(null);
  const [typing, setTyping] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const chatKey = me()?.id + "/" + id;
  const follow = useRef(!readingOffsets.has(chatKey));
  const initial = useRef(true);
  function rememberOffset(){
    const el=log.current;
    if(!el || !msgs || el.clientHeight===0)return;
    follow.current=el.scrollHeight-el.clientHeight-el.scrollTop<=32;
    readingOffsets.delete(chatKey);
    if(!follow.current)readingOffsets.set(chatKey,el.scrollTop);
    if(readingOffsets.size>60)readingOffsets.delete(readingOffsets.keys().next().value!);
  }
  useLayoutEffect(()=>{
    const el=log.current;
    if(!el)return;
    const observer=new ResizeObserver(()=>{if(follow.current)el.scrollTop=el.scrollHeight;});
    observer.observe(el);
    return ()=>observer.disconnect();
  },[id]);
  const lastTyping = useRef(0);
  const docInput = useRef<HTMLInputElement>(null);

  const [sticker,setSticker]=useState<{id:string;url:string;title:string}|null>(null);
  const [showStickers,setShowStickers]=useState(false);
  const [pinned,setPinned]=useState<Message|null>(null);
  async function loadPin(){const r=await get<{items:Message[]}>(`/conversations/${id}/pin`);setPinned(r.items[0]??null)}
  async function pin(message_id:number){try{await put(`/conversations/${id}/pin`,{message_id});await loadPin()}catch(e){setError(e)}}
  useEffect(()=>{setPinned(null);void loadPin().catch(setError);return on("conversation_pin",(d:{conversation_id:number})=>{if(d.conversation_id===id)void loadPin().catch(setError)})},[id]);

  useEffect(() => {
    setMsgs(null);
    get<Page<Message>>(`/conversations/${id}/messages?limit=50`).then((r) => setMsgs(r.items.slice().reverse()), setError);
    // Merge server watermarks monotonically, including a read that races the initial fetch.
    let recent:{user_id:number;up_to:number}|undefined;
    const syncConversation=()=>get<{items:Conversation[]}>(`/conversations?conversation_id=${id}`).then(r=>{
      const next=r.items.find(c=>c.id===id);
      if(!next)return;
      setConv(old=>({...next,peer_read_id:Math.max(next.peer_read_id??0, old?.peer_read_id??0,
        recent && next.peer?.id===recent.user_id?recent.up_to:0)}));
    },()=>{});
    void syncConversation();
    const offReconnect=on("realtime_connected",syncConversation);
    const offRead=on("read",(d:{conversation_id:number;user_id:number;up_to:number})=>{
      if(d.conversation_id!==id || d.user_id===me()?.id || !Number.isSafeInteger(d.up_to))return;
      if(!recent || d.up_to>recent.up_to)recent=d;
      setConv(c=>c?.kind==="direct" && c.peer?.id===d.user_id && (c.peer_read_id??0)<d.up_to?
        {...c,peer_read_id:d.up_to}:c);
    });
    let t: number | undefined;
    const offMsg = on("message", (m: Message) => {
      if (m.conversation_id !== id) return;
      setMsgs((xs) => (xs && !xs.some((x) => x.id === m.id) ? [...xs, m] : xs));
      if (m.sender_id !== me()?.id) { setTyping(false); clearTimeout(t); } // дописал — уже не печатает
    });
    const offTyping = on("typing", (d: { conversation_id: number }) => {
      if (d.conversation_id !== id) return;
      setTyping(true); clearTimeout(t); t = window.setTimeout(() => setTyping(false), 4000);
    });
    return () => { offReconnect(); offRead(); offMsg(); offTyping(); clearTimeout(t); };
  }, [id]);

  useLayoutEffect(()=>{
    const el=log.current;
    if (!el || !msgs)return;
    if (initial.current || follow.current) {
      el.scrollTop=follow.current?el.scrollHeight:(readingOffsets.get(chatKey)??0);
      initial.current=false;
      rememberOffset();
    }
  },[msgs?.length]);
  useEffect(() => {
    const last = msgs?.[msgs.length - 1];
    if (last && last.sender_id !== me()?.id) post(`/conversations/${id}/read`, { up_to: last.id }).catch(() => {});
  }, [msgs?.length]);
  useEffect(()=>{
    if(anchor===null)return;
    const target=document.getElementById("message-"+anchor);
    target?.scrollIntoView({block:"center"});
    target?.focus({preventScroll:true});
    setAnchor(null);
  },[anchor]);

  async function send(e: Event) {
    e.preventDefault();
    if (readonly || sending.current || submitting || recording || voiceBusy.current || videoPicker || files.pending || (!text.trim() && !files.items.length && !sticker && !track && !voice && !video)) return;
    sending.current = true;
    setSubmitting(true);
    setError(null);
    try {
      if(editing){const m=await put<Message>(`/conversations/${id}/messages/${editing.id}`,{body:text});updateMessage(m);cancelEdit();return;}
      const body=text, reply_to_id=reply?.id;
      if(body.length>4000)throw new ApiError(400,"message_too_long","Сообщение превышает 4000 символов.");
      const attachments=[...files.references(),...(sticker?[{kind:"photo",id:sticker.id}]:[]),...(track?[{kind:"track",id:track.id}]:[]),...(voice?[{kind:"voice",id:voice.id}]:[]),...(video?[{kind:"video",id:video.id}]:[])];
      if(attachments.length>MAX_CHAT_FILES)throw new ApiError(400,"attachment_limit",`Можно отправить до ${MAX_CHAT_FILES} вложений в одном сообщении.`);
      const payload=JSON.stringify({id,body,attachments,reply_to_id});
      if(delivery.current?.payload!==payload)delivery.current={payload,id:crypto.randomUUID()};
      const m = await post<Message>(`/conversations/${id}/messages`, { body, attachments, reply_to_id, client_id:delivery.current.id });
      follow.current=true;readingOffsets.delete(chatKey);
      setSent(m.id);
      files.clear();delivery.current=null;setTrack(null);setVoice(null);setVideo(null);
      setReply(null);
      cloud.clearSent(body); setSticker(null);
      setMsgs((xs) => (xs && !xs.some((x) => x.id === m.id) ? [...xs, m] : xs));
    } catch (err) { setError(err); } finally { sending.current = false; setSubmitting(false); }
  }

  function input(e: Event) {
    setText((e.target as HTMLInputElement).value);
    if (Date.now() - lastTyping.current > 3000) { lastTyping.current = Date.now(); sendTyping(id); }
  }

  const legacyStars=(msgs??[]).filter(m=>!m.deleted_at&&m.kind!=="service"&&stars.legacy.includes(m.id)).map(m=>m.id);
  useEffect(()=>{
    const target=Number(new URLSearchParams(location.search).get("message"));
    if(msgs!==null&&Number.isSafeInteger(target)&&target>0)void jump(target);
  },[id,msgs===null]);
  const self = me()?.id;
  const encrypted=cloud.saved?.encrypted||msgs?.some(m=>m.encrypted);
  const translator=useChatTranslator(id,self,!!encrypted);
  const readonly=cloud.saved?.channel&&cloud.saved.role==="member";
  useEffect(()=>{if(readonly&&recording)discardRecording();},[readonly,recording]);
  // The existing document flow preserves GIF frames and chat access checks.
  // Never add a regular document to an encrypted chat on behalf of the user.
  const attachLive=!cloud.saved||encrypted||readonly||editing?undefined:async(file:File)=>{
    if(!alive.current||sending.current||currentConversation.current!==id||self!==me()?.id)return;
    const extra=[sticker,track,voice,video].filter(Boolean).length;
    if(files.items.length+extra>=MAX_CHAT_FILES)throw Error("Удалите одно из вложений и повторите.");
    setShowStickers(false);setGiftPicker(false);
    await files.add([file],"document",extra);
  };
  const canCompose=!editing&&!readonly&&!submitting&&!encrypted;
  const canSchedule=!editing&&!encrypted&&cloud.saved&&text.trim()&&!reply&&!files.items.length&&!files.pending&&!sticker&&!track&&!video&&!voice&&!recording&&!preparingVoice;
  function insertTemplate(value:string){
    if(!canCompose||sending.current)return;
    if((text+value).length+(text?1:0)>4000){setNotice("Не хватает места для шаблона. Сократите сообщение.");return}
    setText(old=>old?old+"\n"+value:value)
  }
  const visibleMessages=(msgs??[]).filter(m=>!showSearch||!search||m.body?.toLocaleLowerCase().includes(search.toLocaleLowerCase()));

  return (
    <section class="chat">
      <header class="chat-top"><a href="/im" aria-label="Все диалоги"><Icon name="close"/></a>{conv?.peer&&<Avatar user={conv.peer}/>}<div class="chat-identity"><h1><button type="button" class="chat-title-toggle" aria-expanded={titleOpen}
        title={conv?title(conv):"Диалог"} onClick={()=>expandTitle(!titleOpen)}>{conv?title(conv):"Диалог"}</button></h1><AccountBadge id={conv?.peer?.id} compact/><AccountSubtitle id={conv?.peer?.id}/>{conv?.peer && <PeerIdentity key={conv.peer.id} user={conv.peer}/>}</div>{conv?.peer&&<button class="icon-btn" aria-label="Позвонить" onClick={()=>startCall(conv.peer!)}><Icon name="phone"/></button>}<button class="icon-btn" aria-label="Поиск по загруженным сообщениям" aria-expanded={showSearch} onClick={()=>setShowSearch(!showSearch)}><Icon name="search"/></button>{conv&&<ChatTools sync={canCompose?cloud.sync:undefined} insertTemplate={canCompose?insertTemplate:undefined} role={cloud.saved?.role} event={!!conv.event_id} encrypted={encrypted} changed={cloud.reload} translation={translator.panel} restore={updateMessage} key={id} id={id} group={conv.kind==="group"}/>}</header>
      {translator.banner}
      {nativeCall&&conv?.peer&&<div class="music-panel"><p>{nativeCall==="video"?"Видеозвонок":"Аудиозвонок"}: {title(conv)}</p><button class="primary" onClick={()=>{const video=nativeCall==="video";setNativeCall(null);history.replaceState(null,"",location.pathname);startCall(conv.peer!,video);}}>Начать звонок</button><button class="ghost" onClick={()=>{setNativeCall(null);history.replaceState(null,"",location.pathname);}}>Отмена</button></div>}
      {showSearch&&<div class="chat-search-box"><input autoFocus type="search" aria-label="Поиск по загруженным сообщениям" placeholder="Поиск по загруженным сообщениям" value={search} onInput={e=>setSearch(e.currentTarget.value)} onKeyDown={e=>{if(e.key==="Escape"&&!search)setShowSearch(false)}}/>
        {!search && <SearchLens messages/>}
        {!!search && msgs && !visibleMessages.length && <p role="status">Среди загруженных сообщений совпадений нет</p>}
      </div>}
      {reactions.failed&&<button class="link" onClick={()=>void reactions.refresh()}>{t("chat.retryReactions")}</button>}
      {stars.error&&<div><ErrorLine error={stars.error}/><button class="link" onClick={()=>void stars.refresh()}>{t("stars.reload")}</button></div>}
      {legacyStars.length>0&&<p>{t("stars.local")}: {legacyStars.length}. <button disabled={!stars.ready||stars.migrating} onClick={()=>void stars.migrate(legacyStars)}>{stars.migrating?t("stars.moving"):t("stars.import")}</button></p>}
      {notice&&<p role="status">{notice} <button class="link" onClick={()=>setNotice("")}>Закрыть</button></p>}
      {linksToCopy&&<ChatDialog title="Ссылки в сообщении" close={()=>setLinksToCopy(null)}>{copyManually?<><p>Браузер не разрешил копирование. Выделите ссылку и скопируйте её вручную.</p><input aria-label="Ссылка для копирования" readOnly value={linksToCopy[0]} onFocus={e=>e.currentTarget.select()}/></>:<div class="chat-choice-list">{linksToCopy.map(link=><button key={link} onClick={()=>void copyLink(link)} aria-label={`Копировать ссылку ${link}`} style="text-align:left;overflow-wrap:anywhere"><span>{link}</span></button>)}</div>}</ChatDialog>}
      {selected.length>0&&<div class="message-selection"><strong>Выбрано: {selected.length}</strong><button class="primary" onClick={()=>copy((msgs||[]).filter(m=>selected.includes(m.id)).map(m=>m.body||"").join("\n"))}>Копировать текст</button>
        {!encrypted&&selected.length===1&&msgs?.some(m=>selected.includes(m.id)&&m.body&&!m.encrypted&&!m.deleted_at)&&<button class="ghost" onClick={()=>openBotPanel(msgs?.find(m=>selected.includes(m.id)&&!m.encrypted&&!m.deleted_at)?.body||"")}>В задачу Mango</button>}
        <button class="ghost" onClick={()=>setSelected([])}>Отменить выбор</button></div>}
      {forward&&<MessageForward key={`${id}:${forward.id}`} message={forward} close={()=>setForward(null)} sent={m=>{
        if(currentConversation.current!==id)return;
        setForward(null);setNotice("Сообщение переслано");
        if(m.conversation_id===id)setMsgs(xs=>xs&&!xs.some(x=>x.id===m.id)?[...xs,m]:xs);
      }}/>}
      {conv?.event_id && <p class="muted">Чат похода: в нём все, кто идёт. <a href={`/events/${conv.event_id}`}>Страница похода</a></p>}
      <ErrorLine error={error} />
      {pinned&&<aside class="music-panel"><strong>Закреплённое сообщение</strong><p>{preview(pinned)}</p>{pinned.attachments.filter(a=>a.kind==="photo").map(a=><img src={a.thumb_url??a.url} alt="" style="max-height:100px"/>)}<button class="link" onClick={()=>document.getElementById(`message-${pinned.id}`)?.scrollIntoView({block:"center"})}>Перейти</button><button class="link" onClick={()=>pin(0)}>Открепить</button></aside>}
      <div ref={log} class="chat-log" tabIndex={0} role="log" aria-label="История сообщений" aria-live="polite" onScroll={rememberOffset}>
        {msgs === null ? <Loading /> : visibleMessages.map((m,index) => (
          m.kind === "service" ? <p key={m.id} class="msg-service">{m.body}</p> : (
            <div tabIndex={-1} id={`message-${m.id}`} key={m.id} class={m.sender_id === self ? "msg mine" : "msg"}>
              {(index===0||new Date(visibleMessages[index-1]?.created_at).toDateString()!==new Date(m.created_at).toDateString())&&<div class="chat-day">{new Date(m.created_at).toLocaleDateString("ru-RU",{day:"numeric",month:"long"})}</div>}
              <div class="message-author">{m.sender_id===self?fullName(me()!):conv?.peer?.id===m.sender_id?fullName(conv.peer):`Участник #${m.sender_id}`}<AccountBadge id={m.sender_id} compact/>{stars.ids.includes(m.id)&&" ★"}</div>
              {(m.sender_id===self?me():conv?.peer?.id===m.sender_id?conv.peer:null)&&<div class="message-avatar"><Avatar user={(m.sender_id===self?me():conv!.peer)!}/></div>}
              {selected.includes(m.id)&&<span class="badge">Выбрано</span>}
              {m.reply&&!m.deleted_at&&(m.reply.deleted?<em>{t("chat.deletedOriginal")}</em>:
                <button class="reply-preview" title={t("chat.jump")} onClick={()=>void jump(m.reply!.id)}>
                  <strong>{m.reply.author||"#"+m.reply.author_id}</strong> {m.reply.snippet||t("chat.attachment")}
                </button>)}
              {m.encrypted ? <em>Зашифрованное сообщение</em> : m.body && <ServiceCard body={m.body}/>}
              {translator.translation(m)}
              {m.attachments.map((a) => (
                a.kind === "photo" ? <ChatPhoto key={a.id} photo={a} photos={m.attachments.filter(item => item.kind === "photo")} message={m} sender={m.sender_id===self?me():conv?.peer?.id===m.sender_id?conv.peer:null} onReply={()=>{if(sending.current)return;setReply(m);if(editing)cancelEdit();}} /> :
                a.kind === "video" ? <PrivateVideo key={a.id} url={a.url}/> :
                a.kind === "track" ? <span key={a.id} class="track">{a.artist} — {a.title} <audio controls preload="none" src={a.url} /></span> :
                !m.deleted_at && !m.encrypted && liveDoc(a) ? <LivePlayer key={a.id} doc={a}/> :
                a.kind === "document" ? <DocList key={a.id} docs={[{ id: a.id, title: a.title ?? "Документ", ext: a.ext ?? "", size: a.size ?? 0, url: a.url }]} /> :
                <div key={a.id}><VoiceNote url={a.url} seconds={a.duration_sec ?? 0} />
                  {a.kind==="voice"&&!m.encrypted&&!m.deleted_at&&!encrypted&&cloud.saved&&<VoiceTranscript voice={a.id} id={id} mid={m.id} own={m.sender_id===self}/>}
                </div>
              ))}
              {!m.deleted_at&&<ReactionBar state={reactions} self={self} mid={m.id}/>}
              <div class="message-meta"><span class="message-time" title={new Date(m.created_at).toLocaleString("ru-RU")}>{new Date(m.created_at).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})}{m.edited_at&&!m.deleted_at&&" · изменено"}</span>
                {m.sender_id===self&&!m.deleted_at&&conv&&<MessageReceipt read={conv.kind==="direct"&&!!conv.peer&&(conv.peer_read_id??0)>=m.id}/>}
                {m.sender_id!==self&&!m.deleted_at&&<MessageReport key={m.id} id={m.id} encrypted={m.encrypted}/>}</div>
              {!m.deleted_at&&m.encrypted&&m.sender_id===self&&<button class="ghost" onClick={()=>void remove(m)}>{t("trash.delete")}</button>}
              {!m.deleted_at&&!m.encrypted&&<div class="message-actions"><button class="icon-btn" aria-label="Действия с сообщением" aria-expanded={menu===m.id} onClick={()=>setMenu(menu===m.id?null:m.id)}>•••</button>{menu===m.id&&<div class="message-menu">
                <button disabled={submitting||readonly} onClick={()=>{setReply(m);setMenu(null);if(editing)cancelEdit();}}>↩ {t("chat.reply")}</button>
                {(m.body||m.attachments.length>0)&&<button onClick={()=>{setMenu(null);setForward(m)}}>↗ Переслать сообщение</button>}
                <button disabled={!stars.ready||stars.pending.includes(m.id)||stars.migrating} onClick={()=>void star(m.id)}>☆ {stars.ids.includes(m.id)?t("stars.remove"):t("stars.add")}</button>
                {m.body&&<button onClick={()=>copy(m.body!)}>Копировать текст</button>}
                {m.body&&messageLinks(m.body).length>0&&<button onClick={()=>chooseLink(m.body!)}>Копировать ссылку{messageLinks(m.body).length>1?"…":""}</button>}
                {m.sender_id===self&&!readonly&&<button onClick={()=>edit(m)}><Icon name="edit"/>Редактировать</button>}
                {m.sender_id===self&&<button class="danger" onClick={()=>remove(m)}><Icon name="trash"/>Удалить</button>}
                <button onClick={()=>{setSelected(xs=>xs.includes(m.id)?xs.filter(x=>x!==m.id):[...xs,m.id]);setMenu(null);}}>Выбрать</button>
                <button onClick={()=>{void pin(m.id);setMenu(null);}}>Закрепить</button>
              </div>}</div>}
            </div>
          )
        ))}
        {typing && <p class="muted typing">печатает…</p>}
      </div>
      {readonly&&<p class="chat-feedback">Это канал. Публиковать могут только администраторы.</p>}
      <fieldset class="chat-composer" hidden={readonly} disabled={submitting||readonly}>
      {!editing&&(cloud.controls||canSchedule)&&<div class="chat-compose-tools">
        {cloud.controls}
        {canSchedule&&
          <ScheduleDraft id={id} body={text} done={(body,date)=>{
            cloud.clearSent(body);
            setNotice("Отправка запланирована на "+date.toLocaleString("ru-RU"));
          }}/>}
      </div>}
      {videoPicker&&<ChatDialog title="Видеосообщение" close={()=>setVideoPicker(false)}><VideoRecorder key={id} close={()=>setVideoPicker(false)} done={v=>{setVideo(v);setVideoPicker(false);}}/></ChatDialog>}
      {giftPicker&&conv?.peer&&<ChatDialog title="Подарок собеседнику" close={()=>setGiftPicker(false)}><ChatGifts key={id} attach={attachLive} recipient={conv.peer.id} close={()=>setGiftPicker(false)}/></ChatDialog>}
      <div class="chat-ai-helper">{!encrypted&&cloud.saved&&<AIText text={text} apply={value=>{if(alive.current&&!sending.current)setText(value)}}/>}</div>{showStickers&&<ChatDialog title="Стикеры" close={()=>setShowStickers(false)}><CustomStickers key={id} attach={attachLive} select={x=>{setSticker(x);setShowStickers(false)}}/></ChatDialog>}
      {!editing&&text.trim().length>1&&suggestions.some(x=>x.title.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase()))&&<div class="chat-sticker-suggestions">{suggestions.filter(x=>x.title.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase())).slice(0,5).map(x=><button title={x.title} onClick={()=>{setSticker(x);setText("");}}><img src={x.url} alt={x.title}/></button>)}</div>}
      <ChatFileDraft files={files} disabled={submitting}/>
      {files.items.some(item=>item.kind==="document") && <DocumentHint/>}
      {track&&<DraftAttachment title={track.title} icon="music" remove={()=>setTrack(null)}/>}
      {video&&<div><PrivateVideo key={video.id} url={video.url}/><button onClick={()=>setVideo(null)}>Убрать видео</button></div>}
      {attachMenu&&<ChatDialog title="Добавить в сообщение" close={()=>setAttachMenu(false)}><div class="chat-attachment-grid">
        <AttachmentOption icon="photo" title="Фото" description="Из галереи устройства" action={()=>{photoInput.current?.click();setAttachMenu(false);}}/>
        <AttachmentOption icon="music" title="Музыка" description="Из вашей медиатеки" action={chooseMusic}/>
        <AttachmentOption icon="file" title="Файл" description="Фото, документ или архив" action={()=>{docInput.current?.click();setAttachMenu(false);}}/>
        {!encrypted&&cloudBox&&<AttachmentOption icon="file" title="CloudBox" description="Ссылка на файл или папку" action={()=>{setShowCloudBox(true);setAttachMenu(false)}}/>}
        <AttachmentOption icon="grid" title="Мини-приложение" description="Из каталога SocialNet" action={()=>{setMiniApps(true);setAttachMenu(false);}}/>
        <AttachmentOption icon="grid" title="Сервис" description="Раздел SocialNet" action={()=>{setServicePicker(true);setAttachMenu(false);}}/>
        {conv?.peer&&<AttachmentOption icon="heart" title="Подарок" description="Для собеседника" action={()=>{setGiftPicker(true);setAttachMenu(false);}}/>}
        <AttachmentOption icon="nearby" title="Геопозиция" description="Добавить точку на карте" action={attachLocation}/>
      </div><DocumentHint/><MeetingDraft draft={text} apply={value=>{setText(value);setAttachMenu(false)}}/><p class="chat-picker-hint">Выбранное появится в черновике. Отправьте сообщение, когда будете готовы.</p></ChatDialog>}
      {showCloudBox&&cloudBox&&canCompose&&<ChatDialog title="CloudBox" close={()=>setShowCloudBox(false)} back={()=>{setShowCloudBox(false);setAttachMenu(true)}}>
        <CloudBoxPicker key={chatKey} chat base={cloudBox} draft={text} limit={4000} disabled={submitting} apply={value=>{setText(value);setShowCloudBox(false)}}/>
      </ChatDialog>}
      {miniApps&&<ChatDialog title="Поделиться мини-приложением" close={()=>setMiniApps(false)} back={()=>{setMiniApps(false);setAttachMenu(true)}}>
        <ChatMiniApps select={value=>{setText(old=>old?old+"\n"+value:value);setMiniApps(false)}}/>
      </ChatDialog>}
      {servicePicker&&<ChatDialog title="Поделиться сервисом" close={()=>setServicePicker(false)} back={()=>{setServicePicker(false);setAttachMenu(true);}}><p class="chat-picker-intro">Что хотите показать собеседнику?</p><div class="chat-service-icons">{chatServices.map(s=><button type="button" class="chat-service-icon" aria-label={s.name} title={s.name} data-label={s.name} onClick={()=>{setText(t=>`${t?t+"\n":""}Сервис socialnet: ${s.name}\n${s.path}`);setServicePicker(false);}}><Icon name={navIcon(s.path)}/></button>)}</div><p class="chat-picker-hint">Ссылка отправится вместе с вашим сообщением.</p></ChatDialog>}
      {voice&&<div class="chat-draft-attachment" role="group" aria-label="Прикреплённое голосовое сообщение"><span class="chat-tool-symbol"><Icon name="message"/></span><div><strong>Голосовое сообщение</strong><small>{duration(voice.duration_sec)} · Готово к отправке</small></div><button type="button" class="icon-btn" aria-label="Удалить голосовое из черновика" onClick={()=>setVoice(null)}><Icon name="trash"/></button><div class="voice-preview"><VoiceNote key={voice.id} url={voice.url} seconds={voice.duration_sec}/></div></div>}
      {musicChoices.length>0&&<ChatDialog title="Прикрепить музыку" close={()=>setMusicChoices([])}><div class="chat-choice-list">{musicChoices.map(t=><button onClick={()=>{setTrack(t);setMusicChoices([]);}}><Icon name="music"/>{t.title}</button>)}</div></ChatDialog>}
      {emoji&&<section class="mango-emoji-panel" aria-label="Эмодзи">
       <div class="emoji-groups">{(Object.keys(emojiSections) as (keyof typeof emojiSections)[]).map(group=>
        <button key={group} type="button" aria-pressed={emojiGroup===group} onClick={()=>setEmojiGroup(group)}>{group}</button>)}</div>
       <div key={emojiGroup} class="mango-emoji-grid">{emojiSections[emojiGroup].split(" ").map(icon=>
        <button type="button" key={icon} onClick={e=>{
          const field=e.currentTarget.closest(".mango-emoji-panel")?.parentElement?.querySelector<HTMLTextAreaElement>(".chat-form textarea");
          const from=field?.selectionStart??text.length,to=field?.selectionEnd??from;
          if(text.length+icon.length-(to-from)>4000){setNotice("Не хватает места для эмодзи");return}
          setText(text.slice(0,from)+icon+text.slice(to));setEmoji(false);
          requestAnimationFrame(()=>{if(field?.isConnected){field.focus();field.setSelectionRange(from+icon.length,from+icon.length)}});
        }}>{icon}</button>)}</div>
      </section>}
      {sticker&&<DraftAttachment title={sticker.title} image={sticker.url} remove={()=>setSticker(null)}/>}
      {started!==null&&recorder.current&&<VoiceMeter started={started} stream={recorder.current.stream}
        stop={recordVoice} cancel={discardRecording}/>}
      <form class="chat-form" hidden={recording} onSubmit={send} {...fileDrop(selected=>{
        if(!sending.current)void files.add(selected,"document",[sticker,track,voice,video].filter(Boolean).length).catch(setError);
      },!!editing||submitting)}>
        {(editing||reply)&&<div class="message-context"><strong>{editing?"Редактируемое сообщение":t("chat.replying")}</strong><p>{(editing||reply)?.body||t("chat.attachment")}</p><button type="button" aria-label="Отменить" onClick={()=>editing?cancelEdit():setReply(null)}><Icon name="close"/></button></div>}
        <input ref={docInput} type="file" accept={attachmentAccept} multiple hidden disabled={submitting} aria-label="Выбрать файлы" onChange={e=>{const selected=Array.from(e.currentTarget.files||[]);e.currentTarget.value="";if(sending.current)return;void files.add(selected,"document",[sticker,track,voice,video].filter(Boolean).length).catch(setError);}}/>
        <input ref={photoInput} type="file" multiple accept="image/png,image/jpeg,image/gif" hidden disabled={submitting} aria-label="Выбрать фотографии" onChange={e=>{const selected=Array.from(e.currentTarget.files||[]);e.currentTarget.value="";if(sending.current)return;void files.add(selected,"photo",[sticker,track,voice,video].filter(Boolean).length).catch(setError);}}/>
        {!editing&&<button type="button" class="icon-btn" aria-label="Прикрепить" aria-haspopup="dialog" aria-expanded={attachMenu} onClick={()=>setAttachMenu(true)}><Icon name="plus"/></button>}
        <button type="button" class="icon-btn" aria-label="Стикеры" title="Стикеры" onClick={()=>setShowStickers(true)}><Icon name="sticker"/></button><MessageField value={text} onInput={input} />
        <button type="button" class="icon-btn" aria-label="Эмодзи" title="Эмодзи" aria-pressed={emoji} onClick={()=>setEmoji(!emoji)}><Icon name="smile"/></button>
        {!editing&&<button type="button" class="icon-btn" disabled={recording} aria-label="Записать видеосообщение" title="Видеосообщение" onClick={()=>setVideoPicker(true)}><Icon name="camera"/></button>}
        {!editing&&<button type="button" class={`icon-btn ${recording?"is-recording":""}`} title={recording?"Закончить запись":"Голосовое сообщение"} aria-pressed={recording} disabled={videoPicker||preparingVoice} aria-label={recording?"Закончить запись":"Записать голосовое сообщение"} onClick={recordVoice}><Icon name={recording?"stop":"microphone"}/></button>}
        <button class="primary chat-send" aria-label={editing?"Сохранить":"Отправить"} title={editing?"Сохранить":"Отправить"} disabled={submitting||recording||preparingVoice||videoPicker||files.pending||(editing?!text.trim():!text.trim() && !files.items.length && !sticker && !track && !voice && !video)}>{editing?"✓":"➤"}</button>
      </form>
      </fieldset>
    </section>
  );
}

function AttachmentOption({icon,title,description,action}:{icon:string;title:string;description:string;action:()=>void}){
 return <button type="button" class="chat-attachment-option" onClick={action}><span class="chat-tool-symbol"><Icon name={icon}/></span><strong>{title}</strong><small>{description}</small></button>;
}
function DraftAttachment({title,image,icon="photo",remove}:{title:string;image?:string;icon?:string;remove:()=>void}){
 return <div class="chat-draft-attachment">{image?<img class="draft-thumbnail" src={image} alt="Предпросмотр вложения"/>:<span class="chat-tool-symbol"><Icon name={icon}/></span>}<div><strong>{title}</strong><small>Готово к отправке</small></div><button type="button" class="icon-btn" aria-label={"Удалить вложение: "+title} onClick={remove}><Icon name="trash"/></button></div>;
}
// Голосовые закрыты токеном — их нельзя дать <audio> по ссылке, грузим через fetch.
function VoiceNote({ url, seconds }: { url: string; seconds: number }) {
  const [src, setSrc] = useState<string | null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  const object=useRef(""),alive=useRef(true);
  useEffect(()=>()=>{alive.current=false;URL.revokeObjectURL(object.current)},[]);
  async function load() {
    if(busy)return;setBusy(true);setError(null);
    try{const blob=await fetchBlob(url);if(alive.current){object.current=URL.createObjectURL(blob);setSrc(object.current)}}catch(e){if(alive.current)setError(e)}finally{if(alive.current)setBusy(false)}
  }
  return <div><ErrorLine error={error}/>{src ? <audio controls autoPlay src={src} /> : <button type="button" class="chip" disabled={busy} onClick={load}>{busy?"Загружаем…":"▶ Прослушать · "+duration(seconds)}</button>}</div>;
}
import { AccountBadge, AccountSubtitle } from "./account-labels.js";
