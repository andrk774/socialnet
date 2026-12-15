import {tr} from "./i18n.js";
// Согласия: три отдельные отметки при регистрации и при новой редакции
// документов; удаление аккаунта (отзыв согласия на обработку ПДн).
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { api, get, logout, post } from "./api.js";
import { loadMe } from "./session.js";
import { ErrorLine, useLoad } from "./ui.js";

export interface Consents { legal_revision?: number; age_confirmed: boolean; accept_terms: boolean; pd_consent: boolean }
export const noConsents: Consents = { age_confirmed: false, accept_terms: false, pd_consent: false };

const doc = (key: string, text: string) => <a href={`/legal/${key}`} target="_blank" rel="noopener">{text}</a>;

export function DemoNotice({details}:{details?:string}) {
  return <aside class="demo-operator"><strong>Тестовые реквизиты</strong><br/>Название оператора, ИНН и адрес приведены для примера. Они не подтверждают личность оператора.{details&&<p>{details}</p>}</aside>;
}

export function ConsentChecks({ value, onChange }: { value: Consents; onChange: (v: Consents) => void }) {
  const info = useLoad(() => get<{test_operator:boolean;demo_details:string;revision:number;operator_name:string}>("/legal"), []);
  const box = (k: Exclude<keyof Consents,"legal_revision">) => ({
    type: "checkbox", required: true, disabled: !info.data, checked: value[k],
    onChange: (e: Event) => onChange({ ...value, legal_revision:info.data?.revision, [k]: (e.target as HTMLInputElement).checked }),
  });
  return (
    <fieldset class="consents">
      <legend class="sr-only">{tr("Согласия")}</legend>
      {info.error ? <button type="button" class="link" onClick={info.reload}>Повторить загрузку документов</button> : !info.data ? <span role="status">Загружаем документы…</span> : info.data.test_operator ? <DemoNotice details={info.data.demo_details}/> : info.data.operator_name ? <p>Оператор — {info.data.operator_name}. Редакция №{info.data.revision}.</p> : null}
      <label class="check"><input {...box("age_confirmed")} /> <span>{tr("Мне исполнилось 18 лет")}</span></label>
      <label class="check"><input {...box("accept_terms")} /> <span>{tr("Принимаю")}{" "}{doc("terms", tr("пользовательское соглашение"))}, {doc("privacy", tr("политику обработки персональных данных"))}, {doc("community", tr("правила сообщества"))} {" "}{tr("и")}{" "}{doc("moderation", tr("порядок модерации и обжалования"))}</span></label>
      <label class="check"><input {...box("pd_consent")} /> <span>{tr("Даю")}{" "}{doc("consent", tr("согласие на обработку персональных данных"))}</span></label>
    </fieldset>
  );
}

// ConsentGate: документы обновились — до принятия сайт только для чтения.
export function ConsentGate() {
  const [c, setC] = useState(noConsents);
  const [error, setError] = useState<unknown>(null);
  async function submit(e: Event) {
    e.preventDefault();
    setError(null);
    try { await post("/users/me/consents", c); await loadMe(); } catch (err) { setError(err); }
  }
  return (
    <main class="auth consent-gate">
      <h1>{tr("Мы обновили документы")}</h1>
      <p>{tr("Чтобы продолжить, прочитайте новую редакцию и подтвердите согласие. Если не согласны, можно выйти или удалить аккаунт в разделе «Безопасность».")}</p>
      <p>Проверьте реквизиты оператора и правила использования сервиса, включая покупки и возвраты. <a href="/coins">О монетах</a></p>
      <form class="auth-form" onSubmit={submit}>
        <ConsentChecks value={c} onChange={setC} />
        <ErrorLine error={error} />
        <button class="primary wide" disabled={!c.accept_terms||!c.age_confirmed||!c.pd_consent}>{tr("Продолжить")}</button>
      </form>
      <p class="auth-switch"><button class="link" onClick={() => void logout().catch(() => {})}>{tr("Выйти")}</button> · <a href="/settings">{tr("Удалить аккаунт")}</a></p>
    </main>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [reason,setReason] = useState("");
  const [sure, setSure] = useState("");
  const [error, setError] = useState<unknown>(null);
  async function submit(e: Event) {
    e.preventDefault();
    setError(null);
    try {
      await api("DELETE", "/users/me", { password,reason });
      await logout().catch(() => {});
      location.assign("/");
    } catch (err) { setError(err); }
  }
  return (
    <section class="danger-zone">
      <h2>Удаление аккаунта</h2>
      <p class="muted">Удаляются записи, комментарии, фото, видео, документы, маршруты, походы и объявления, имя и почта стираются — это отзыв согласия на обработку персональных данных. Сообщения, уже отправленные другим, останутся у них от «удалённого аккаунта». Монеты на счёте сгорят. Сообщества перейдут к старшим участникам. Отменить удаление нельзя.</p>
      {!open ? <button class="ghost danger" onClick={() => setOpen(true)}>Удалить аккаунт…</button> : (
        <form class="stack" onSubmit={submit}>
          <label>Пароль<input type="password" autoComplete="current-password" required value={password} onInput={(e) => setPassword((e.target as HTMLInputElement).value)} /></label>
          <label>Почему вы уходите? Ответ по желанию
            <select value={reason} onChange={e=>setReason(e.currentTarget.value)}>
              <option value="">Не хочу отвечать</option>
              <option value="unused">Больше не пользуюсь</option><option value="privacy">Беспокоит приватность</option>
              <option value="quality">Приложение работает нестабильно</option><option value="time">Отнимает много времени</option>
              <option value="content">Не подходит контент</option><option value="other">Другая причина</option>
            </select>
          </label>
          <small>После удаления сохраним только общий счётчик ответов за день.</small>
          <label>Напишите «удалить»<input value={sure} required onInput={(e) => setSure((e.target as HTMLInputElement).value)} /></label>
          <ErrorLine error={error} />
          <div class="row">
            <button class="ghost danger" disabled={sure.trim().toLowerCase() !== "удалить"}>Удалить навсегда</button>
            <button type="button" class="ghost" onClick={() => setOpen(false)}>Отмена</button>
          </div>
        </form>
      )}
    </section>
  );
}
