import { purchaseReceipt } from "./wallet-guard.js";
import { h } from "../vendor/preact/index.js";
import { me } from "./session.js";
import { Time } from "./ui.js";

const plural = new Intl.PluralRules("ru");
const rub = new Intl.NumberFormat("ru-RU", {style:"currency", currency:"RUB"});
export const rubles = (kopecks:number) => rub.format(kopecks / 100);
export function coins(n:number) {
  const form = plural.select(n);
  return n.toLocaleString("ru-RU")+" "+(form==="one"?"монета":form==="few"?"монеты":"монет");
}
export interface Purchase {
  id:string; created_at:string; coins:number; amount_kopecks:number; refunded_kopecks:number; status:string;
}
const states:Record<string,string> = {
  created:"Заказ создан", pending:"Ожидаем подтверждения оплаты", succeeded:"Оплата подтверждена",
  canceled:"Платёж отменён", error:"Ошибка оплаты", refunded:"Полный возврат", partially_refunded:"Частичный возврат",
};
export function paymentLabel(p:Purchase) {
  return (states[p.status]??"Статус уточняется")+(p.refunded_kopecks>0?" · возвращено "+rubles(p.refunded_kopecks):"");
}
export function PurchaseHistory({items,enabled,reload}:{items:Purchase[];enabled:boolean;reload:()=>void}) {
  return <details class="purchase-history">
    <summary>Покупки за рубли</summary>
    <p class="muted">Здесь видны последние 50 заказов на пополнение, даже если вы очистили историю операций. Пока платёж обрабатывается, не оплачивайте его повторно.</p>
    {items.length===0 && <p>Покупок пока нет.</p>}
    {items.map(p=><article key={p.id}>
      <strong>{coins(p.coins)} · {rubles(p.amount_kopecks)}</strong>
      <span>{paymentLabel(p)}</span>
      <small><Time iso={p.created_at}/> · Заказ {p.id}</small>
      <button class="link sw-receipt" type="button" onClick={()=>purchaseReceipt(p.id,p.created_at,rubles(p.amount_kopecks),coins(p.coins),paymentLabel(p))}>Квитанция</button>
      {enabled && p.status==="pending" && <a href={`/wallet?payment=${encodeURIComponent(p.id)}`} onClick={()=>{if(new URLSearchParams(location.search).get("payment")===p.id)reload()}}>Проверить оплату</a>}
    </article>)}
    <button type="button" class="ghost" onClick={reload}>Обновить список</button>
  </details>;
}

export function CoinGuide() {
  return <section class="library-panel info-page coin-guide">
    <header class="wallet-overview">
      <h1>Монеты SocialNet</h1>
      <p>Монетами можно оплачивать подарки, покупки и «Плюс», поддерживать сообщества и переводить монеты другим пользователям.</p>
      <a href={me()&&!me()?.consent_required?"/wallet":"/"}>{me()?.consent_required?"К форме согласия":me()?"Открыть кошелёк":"Войти в SocialNet"} →</a>
    </header>
    <h2>Как пополнить баланс</h2>
    <p>Подтвердите почту. В кошельке можно забрать 5 бонусных монет один раз за календарный день по UTC. Новый день начинается в 03:00 по Москве.</p>
    <p>Если покупки доступны, у каждого пакета в кошельке указана полная цена в рублях. Проверьте сумму на странице ЮKassa. Монеты зачисляются после подтверждения платежа. Вывод и обмен на деньги не предусмотрены.</p>
    <h2>Перед списанием</h2>
    <p>Сверьте имя получателя и количество монет. В маркете монеты резервируются до завершения или отмены заказа. Если у «Плюса» включено автопродление, стоимость следующего периода списывается с баланса. Управлять продлением можно в разделе «Плюс».</p>
    <h2>Если оплата задержалась</h2>
    <p>Откройте «Кошелёк» → «Покупки за рубли» и проверьте статус. Пока нет подтверждения, не платите второй раз. Для обращения сохраните номер заказа, дату и сумму.</p>
    <h2>Как запросить возврат</h2>
    <p>Напишите на почту из раздела 10 <a href="/legal/terms" data-external>пользовательского соглашения</a>. Укажите сведения о заказе и причину. Не отправляйте реквизиты карты, пароли и коды из сообщений.</p>
    <p>При полном или частичном возврате с баланса списываются соответствующие монеты. Если вы уже их потратили, недостающая часть отобразится как долг. Сначала новые поступления пойдут на его погашение, затем снова можно будет тратить монеты.</p>
    <p><a href="/legal/privacy" data-external>Как хранятся сведения о платежах</a> · <a href="/legal/community" data-external>Правила сообщества</a></p>
  </section>;
}
