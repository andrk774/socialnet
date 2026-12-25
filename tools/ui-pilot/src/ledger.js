import {money, splitExpense} from './calculate.js';

export const MEMBERS = 20;
export const BILLS = 100;
export const keyOf = s => s.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('ru');

// Balances are signed integer kopecks. A payer need not be a beneficiary.
export function settle(people, bills) {
  const ids = new Set(people.map(p => p.id));
  if (ids.size !== people.length || ids.size > MEMBERS ||
      new Set(people.map(p => keyOf(p.name))).size !== ids.size ||
      people.some(p => !keyOf(p.name) || p.name.length > 32))
    throw Error('Проверьте список участников');
  if (bills.length > BILLS) throw Error('Слишком много расходов');
  const rows = people.map(p => ({...p, paid:0, share:0, balance:0}));
  const byId = new Map(rows.map(p => [p.id,p]));
  let total = 0;
  for (const b of bills) {
    if (!ids.has(b.payer) || !b.for.length || new Set(b.for).size !== b.for.length ||
        !b.for.every(id => ids.has(id))) throw Error('Проверьте участников расхода');
    const cut = splitExpense(b.amount, b.for.length);
    if (cut.error) throw Error(cut.error);
    total += cut.cents;
    byId.get(b.payer).paid += cut.cents;
    b.for.forEach((id,i) => { byId.get(id).share += cut.base + Number(i < cut.extra); });
  }
  for (const row of rows) row.balance = row.paid - row.share;

  // Every step settles at least one person. Keep the original balances for the UI.
  const queue = sign => rows.filter(p => sign*p.balance > 0)
    .map(p => ({id:p.id, left:sign*p.balance}));
  const debt = queue(-1), credit = queue(1), transfers = [];
  const largest = list => list.sort((a,b) => b.left - a.left)[0];
  while (debt.length && credit.length) {
    const from = largest(debt), to = largest(credit);
    const cents = Math.min(from.left, to.left);
    transfers.push({from:from.id, to:to.id, cents});
    if (!(from.left -= cents)) debt.shift();
    if (!(to.left -= cents)) credit.shift();
  }
  return {total, rows, transfers};
}

export function report({total,rows,transfers}) {
  const name = id => rows.find(p => p.id === id).name;
  return ['Общие расходы · '+money(total),
    ...rows.map(p => p.name+' · оплачено '+money(p.paid)+' · доля '+money(p.share)),
    '', transfers.length ? 'Кто кому переводит' : 'Все в расчёте',
    ...transfers.map(t => name(t.from)+' → '+name(t.to)+' · '+money(t.cents))].join('\n');
}
