// Integer kopecks: no floating point money loss, no eval or financial advice.
export function splitExpense(amount,people){
 const text=String(amount).trim().replace(',','.');
 if(!/^\d{1,7}(\.\d{1,2})?$/.test(text))return {error:'Введите сумму до 9 999 999,99 ₽, максимум два знака после запятой.'};
 const count=Number(people);if(!/^\d+$/.test(String(people))||!Number.isInteger(count)||count<1||count>100)return {error:'Укажите от 1 до 100 участников.'};
 const [rub,kop='']=text.split('.');const cents=Number(rub)*100+Number(kop.padEnd(2,'0'));
 if(cents<=0)return {error:'Сумма должна быть больше нуля.'};
 return {cents,count,base:Math.floor(cents/count),extra:cents%count};
}
export const money=cents=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(cents/100);
