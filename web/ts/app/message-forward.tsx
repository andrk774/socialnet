import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Conversation, Message, fullName, get, post } from "./api.js";
import { ChatDialog } from "./chatdialog.js";
import { ErrorLine, Loading } from "./ui.js";

export function MessageForward({ message, close, sent }: { message: Message; close: () => void; sent: (message: Message) => void }) {
  const [targets, setTargets] = useState<Conversation[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const alive = useRef(true);
  // Keep each destination's key after an ambiguous failure, even when the user
  // tries a different destination before retrying the original one.
  const deliveries = useRef(new Map<number, string>());

  useEffect(() => {
    alive.current = true;
    void get<{ items: Conversation[] }>("/conversations").then(
      result => { if (alive.current) setTargets(result.items); },
      err => { if (alive.current) setError(err); },
    );
    return () => { alive.current = false; };
  }, []);

  async function forwardTo(target: number) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      let clientID = deliveries.current.get(target);
      if (!clientID) { clientID = crypto.randomUUID(); deliveries.current.set(target, clientID); }
      const result = await post<Message>(`/conversations/${target}/messages`, {
        forward_message_id: message.id, client_id: clientID,
      });
      if (alive.current) sent(result);
    } catch (err) {
      if (alive.current) setError(err);
    } finally {
      sending.current = false;
      if (alive.current) setBusy(false);
    }
  }

  return <ChatDialog title="Переслать сообщение" close={() => { if (!sending.current) close(); }}>
    <p class="muted">Выберите беседу. Текст и вложения будут пересланы вместе.</p>
    {message.body && <p style="overflow-wrap:anywhere">{message.body.length > 200 ? message.body.slice(0, 200) + "…" : message.body}</p>}
    {message.attachments.length > 0 && <p>Вложений: {message.attachments.length}</p>}
    <ErrorLine error={error} />
    {busy && <p role="status">Пересылаем сообщение…</p>}
    {targets === null ? (!error && <Loading />) : targets.length === 0 ? <p>Нет доступных бесед.</p> :
      <div class="chat-choice-list">{targets.map(c => <button key={c.id} disabled={busy} onClick={() => void forwardTo(c.id)}>
        <span>{c.kind === "group" ? c.title || "Беседа" : c.peer ? fullName(c.peer) : "Диалог"}</span>
      </button>)}</div>}
  </ChatDialog>;
}
