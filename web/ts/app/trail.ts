import { startActivity, activityExport } from "./activity-center.js";
import { startPersonal, personalExport } from "./personal-center.js";
import { films } from "./cinema.js";
import { downloadTrail } from "./trail-exports.js";

let current: number|null = null;
export function startTrail(owner:number|null, get:(path:string,signal?:AbortSignal)=>Promise<unknown>,
                           put:(path:string,body:unknown)=>Promise<unknown>) {
  current = owner;
  startActivity(owner,undefined,get);
  startPersonal(owner,get,films,put);
}

// Only already-authorized admin results. Do not send identifiers to a third party,
// derive a per-user score, or trigger any automatic moderation.
type Registration = {id:number; created_at:string; deleted?:boolean; is_bot:boolean; email_verified:boolean};
export function registrationSignal(rows:Registration[]):string|null {
  const seen=new Set<number>();
  const times:number[]=[];
  for(const row of rows) {
    if (seen.has(row.id)||row.deleted||row.is_bot||row.email_verified) continue;
    const time=Date.parse(row.created_at);
    if (!Number.isFinite(time)) continue;
    seen.add(row.id);
    times.push(time);
  }
  times.sort((a,b)=>a-b);
  let peak=0, start=0, when=0;
  for (let i=0;i<times.length;i++) {
    while (times[i]-times[start]>300000) start++;
    if (i-start+1>peak) { peak=i-start+1; when=times[start]; }
  }
  if (peak<8) return null;
  const date=new Date(when).toLocaleString("ru-RU",{dateStyle:"short",timeStyle:"short"});
  return "Возможная массовая регистрация · "+date+". В загруженном списке за пять минут появилось аккаунтов без подтверждённой почты — "+peak+". Проверьте источник регистраций. Совпадение по времени само по себе не доказывает автоматизацию.";
}

class LocalDownloads extends HTMLElement {
  connectedCallback() {
    const title=document.createElement("h2");
    title.textContent="Копия моих данных";
    const info=document.createElement("p");
    info.textContent="Локальный журнал SocialNet и настройки подборок из этого браузера. ZIP содержит JSON и CSV. Храните файлы в безопасном месте.";
    const actions=document.createElement("div");
    const status=document.createElement("p");
    status.setAttribute("role","status");
    for (const format of ["json","csv","zip"] as const) {
      const button=document.createElement("button");
      button.className="sn-trail-save";
      button.type="button";
      button.textContent=format.toUpperCase();
      button.addEventListener("click",()=>{
        status.textContent="";
        const id=current;
        if (!id) return;
        try {
          if (!activityExport()?.enabled && !personalExport()) {
            status.textContent="Пока нет данных для скачивания. Включите историю или подборки.";
            return;
          }
          if (!confirm("Скачать личные данные SocialNet без пароля на это устройство?") || id!==current || !this.isConnected) return;
          downloadTrail({activity:activityExport(),personal:personalExport()},format,"socialnet-footprint");
        } catch { status.textContent="Не удалось подготовить файл. Повторите попытку."; }
      });
      actions.append(button);
    }
    const link=document.createElement("a");
    link.href="https://mangoecosystem.ru/footprint";
    link.rel="noreferrer";
    link.textContent="Входы, устройства и безопасность в Mango ID ↗";
    this.replaceChildren(title,info,actions,status,link);
  }
}
if (!customElements.get("sn-trail-downloads")) customElements.define("sn-trail-downloads", LocalDownloads);
