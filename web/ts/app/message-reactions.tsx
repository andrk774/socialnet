import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put, del } from "./api.js";
import { on } from "./realtime.js";
import { translate as t, useLocale } from "./i18n.js";
import { ChatDialog } from "./chatdialog.js";

const choices = ["👍","❤️","😂","😮","😢","🔥","💩"];
type Reaction = {message_id:number; user_id:number; name:string; emoji:string};

export function useReactions(cid:number, ids:number[]) {
  const [items, setItems] = useState<Reaction[]>([]);
  const [failed, setFailed] = useState(false);
  const revision = useRef(0);
  const key = ids.join(",");
  async function refresh() {
    const request = ++revision.current;
    try {
      const result:Reaction[] = [];
      for (let i=0; i<ids.length; i+=100) {
        const page = await get<{items:Reaction[]}>(`/conversations/${cid}/reactions?ids=${ids.slice(i,i+100).join(",")}`);
        if (request !== revision.current) return;
        result.push(...page.items);
      }
      setItems(result); setFailed(false);
    } catch { if (request === revision.current) setFailed(true); }
  }
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(()=>{
    void refresh();
    const reload = () => void refresh();
    const off = on("message_reaction", e=>{
      if (e.conversation_id===cid && ids.includes(e.message_id)) reload();
    });
    const connected = on("realtime_connected",reload);
    window.addEventListener("focus",reload);
    return ()=>{ revision.current++; off(); connected(); window.removeEventListener("focus",reload); };
  },[cid,key]);
  async function change(mid:number, emoji:string) {
    const path = `/conversations/${cid}/messages/${mid}/reaction`;
    if (emoji) await put(path,{emoji}); else await del(path);
    await latest.current();
  }
  return {items,change,failed,refresh};
}

export function ReactionBar({mid,self,state}:{mid:number;self:number|undefined;state:ReturnType<typeof useReactions>}) {
  useLocale();
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const people = state.items.filter(item=>item.message_id===mid);
  const mine = people.find(item=>item.user_id===self)?.emoji;
  async function choose(emoji:string) {
    setBusy(true); setError(false);
    try { await state.change(mid,mine===emoji?"":emoji); setOpen(false); }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  return <div class="reaction-bar">
    <button class="chip" aria-label={t("chat.react")} onClick={()=>setOpen(true)}>☺ +</button>
    {choices.map(emoji=>{
      const count=people.filter(item=>item.emoji===emoji).length;
      return count>0 && <button key={emoji} class="chip" aria-pressed={mine===emoji} onClick={()=>setOpen(true)}>{emoji} {count}</button>;
    })}
    {open && <ChatDialog title={t("chat.reactions")} close={()=>setOpen(false)}>
      <div class="reaction-bar">{choices.map(emoji=><button key={emoji} class="chip" disabled={busy} aria-pressed={mine===emoji} onClick={()=>void choose(emoji)}>{emoji}</button>)}</div>
      {mine && <button class="link" disabled={busy} onClick={()=>void choose(mine)}>{t("chat.unreact")}</button>}
      {error && <p role="alert">{t("chat.reactionError")}</p>}
      <ul>{people.map(p=><li key={p.user_id}>{p.emoji} {p.name} (#{p.user_id})</li>)}</ul>
    </ChatDialog>}
  </div>;
}
