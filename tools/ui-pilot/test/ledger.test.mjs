import test from 'node:test';
import assert from 'node:assert/strict';
import {settle,report} from '../src/ledger.js';
const people = ['Маша','Лёня','Дина'].map((name,id)=>({id,name}));
test('несколько плательщиков, разные доли и участник, который только платит',()=>{
  const result = settle(people, [
    {amount:'3000',payer:0,for:[0,1,2]},
    {amount:'800',payer:1,for:[0,2]},
    {amount:'99,99',payer:2,for:[1]}
  ]);
  assert.equal(result.total,389999);
  assert.deepEqual(result.rows.map(p=>p.balance),[160000,-29999,-130001]);
  assert.deepEqual(result.transfers,[{from:2,to:0,cents:130001},{from:1,to:0,cents:29999}]);
  assert.match(report(result),/Дина → Маша/);
});
test('треть копейки не теряется, остаток идёт в порядке выбранных участников',()=>{
  const result=settle(people,[{amount:'0,02',payer:0,for:[2,1,0]}]);
  assert.deepEqual(result.rows.map(p=>p.share),[0,1,1]);
  assert.equal(settle(people,[]).transfers.length,0);
});
test('нельзя записать долг отсутствующему или дважды одному участнику',()=>{
  for (const ids of [[],[1,1],[8]]) assert.throws(()=>settle(people,[{amount:1,payer:0,for:ids}]));
  assert.throws(()=>settle([...people,{id:3,name:' маША '}],[]));
  for(const amount of ['-1','0',Infinity,'3.413'])assert.throws(()=>settle(people,[{amount,payer:2,for:[1]}]));
});
test('итоговые переводы обнуляют баланс каждого участника для 2–20 человек',()=>{
  for(let n=2;n<=20;n++){
    const group=Array.from({length:n},(_,id)=>({id,name:String(id)}));
    const bills=Array.from({length:100},(_,i)=>({
      amount:String(9999999-i)+'.97',payer:i%n,
      for:group.filter(p=>(p.id+i)%3!==0).map(p=>p.id)
    }));
    const {rows,transfers,total}=settle(group,bills);
    assert.equal(rows.reduce((s,p)=>s+p.share,0),total);
    assert.ok(transfers.length<n);
    for(const {from,to,cents} of transfers){
      assert.ok(Number.isSafeInteger(cents)&&cents>0);
      rows[from].balance+=cents;
      rows[to].balance-=cents;
    }
    assert.ok(rows.every(p=>p.balance===0));
  }
});
