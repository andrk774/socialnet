import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { ErrorLine, Loading } from "./ui.js";

interface Terms {
  demo: boolean;
  version: string;
  starts_at: string;
  ends_at: string;
  restriction: string;
  amount?: number;
}

const validNow = (t: Terms) => t.demo && !!t.version && !!t.restriction &&
  Date.parse(t.starts_at) <= Date.now() && Date.now() < Date.parse(t.ends_at);
const utc = (s: string) => new Date(s).toLocaleString("ru-RU", {
  day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC"
});
function Summary({terms}: {terms: Terms}) {
  return <div class="promo-terms" data-version={terms.version}>
    {terms.amount != null && Number.isSafeInteger(terms.amount) && terms.amount > 0
      ? <h2>Пример начисления · {terms.amount.toLocaleString("ru-RU")} монет</h2>
      : <p>Сумма не определена. Для расчёта нужна подтверждённая почта.</p>}
    <p>С {utc(terms.starts_at)} до {utc(terms.ends_at)} UTC. Время окончания в период не входит.</p>
    <p>{terms.restriction}</p>
    <small>Версия условий · {terms.version}</small>
  </div>;
}

export function CoinPromotion() {
  const [terms, setTerms] = useState<Terms|null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"offer"|"review"|"done">("offer");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active=true;
    get<Terms>("/coin-promotion").then(t=>{
      if (!active) return;
      if (validNow(t)) setTerms(t);
      else setError(new Error("Условия устарели. Обновите страницу акции."));
    },e=>{ if (active) setError(e); });
    return ()=>{ active=false; };
  },[reload]);
  useEffect(()=>{
    if (!terms) return;
    const check=()=>{ if (!validNow(terms)) { setTerms(null); setError(new Error("Период закончился. Обновите условия.")); } };
    const timer=window.setTimeout(check,Math.max(1,Date.parse(terms.ends_at)-Date.now()+1));
    document.addEventListener("visibilitychange",check);
    return ()=>{ clearTimeout(timer); document.removeEventListener("visibilitychange",check); };
  },[terms]);
  async function verify() {
    if (!terms || busy) return;
    setBusy(true);
    try {
      const fresh=await post<Terms>("/coin-promotion/preview",{version:terms.version});
      if (!validNow(fresh) || fresh.version!==terms.version || fresh.amount!==terms.amount ||
          fresh.starts_at!==terms.starts_at || fresh.ends_at!==terms.ends_at || fresh.restriction!==terms.restriction)
        throw new Error("Условия изменились. Проверьте их перед подтверждением.");
      setTerms(fresh);
      setStep(step==="offer"?"review":"done");
    } catch(e) {
      setTerms(null);
      setError(e);
    } finally {setBusy(false);}
  }
  return <article class="discover-detail" aria-label="Демонстрационная акция">
    <span class="discover-pill">Демо · без списаний и начислений</span>
    <h2>{step==="offer"?"Условия для вашего профиля":step==="review"?"Подтверждение условий":"Демонстрация завершена"}</h2>
    <p>Это учебный пример. Вы не участвуете в реальной акции. Баланс кошелька и бонусные баллы остаются прежними.</p>
    <ErrorLine error={error}/>
    {!terms&&!error&&<Loading/>}
    {terms&&validNow(terms)&&<Summary terms={terms}/>}
    <div class="discover-actions">
      {terms && validNow(terms) && Number.isSafeInteger(terms.amount) && (terms.amount??0)>0 && step!=="done" &&
        <button class="primary" disabled={busy} onClick={verify}>{busy?"Проверяем условия…":step==="offer"?"К подтверждению":"Подтвердить демо"}</button>}
      {step==="review" && terms && <button disabled={busy} onClick={()=>setStep("offer")}>Назад</button>}
      {(!terms&&!!error || terms?.amount==null&&!!terms || step==="done") &&
        <button disabled={busy} onClick={()=>{setTerms(null);setError(null);setStep("offer");setReload(v=>v+1)}}>Обновить условия</button>}
    </div>
    <a href="/loyalty">Вернуться к бонусам</a>
  </article>;
}
