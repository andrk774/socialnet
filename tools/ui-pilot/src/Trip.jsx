import React,{useRef,useState} from 'react';
import {Button,Input,FormItem,Checkbox,NativeSelect} from '@vkontakte/vkui';
import {
  Icon24AddOutline, Icon24CheckCircleOutline, Icon24CopyOutline, Icon24DeleteOutline,
  Icon24ArrowRightOutline, Icon24ReceiptOutline, Icon24UsersOutline, Icon24WalletOutline
} from '@vkontakte/icons';
import {splitExpense,money} from './calculate.js';
import {BILLS,MEMBERS,settle,keyOf,report} from './ledger.js';
import './trip.css';

const initial = {
  people:['Аня','Борис','Вера','Денис'].map((name,id)=>({id:id+1,name})),
  bills:[
    {id:5,title:'Дом у озера',amount:'8400',payer:1,for:[1,2,3,4]},
    {id:6,title:'Продукты',amount:'2360',payer:3,for:[1,2,3,4]},
    {id:7,title:'Аренда лодки',amount:'1200',payer:2,for:[1,2,4]}
  ]
};
function Person({person}) {
  return <span className="person"><span aria-hidden className={'head tone'+(person.id%5)}>
    {Array.from(person.name)[0].toLocaleUpperCase('ru')}</span>{person.name}</span>;
}

export default function Trip(){
  const [people,setPeople]=useState([]),[bills,setBills]=useState([]);
  const [name,setName]=useState(''), [issue,setIssue]=useState(''), [notice,setNotice]=useState('');
  const [draft,setDraft]=useState(null),[confirm,setConfirm]=useState(false);
  const [share,setShare]=useState(false),[copied,setCopied]=useState(false);
  const next=useRef(10), text=useRef(null);
  const find=id=>people.find(p=>p.id===id);
  const result=settle(people,bills);
  function reset(message){
    setShare(false);setCopied(false);setConfirm(false);
    setIssue('');setNotice(message);setDraft(null);
  }
  function showDemo(){
    reset('Добавлен пример поездки. Его можно изменить или очистить.');
    setName('');setPeople(initial.people);setBills(initial.bills);
  }
  function addPerson(event){
    event.preventDefault();
    const clean=name.trim().replace(/\s+/gu,' ');
    if(!clean || people.some(p=>keyOf(p.name)===keyOf(clean))){
      setIssue('Укажите новое имя или добавьте фамилию.');return;
    }
    if(people.length>=MEMBERS){setIssue('В группе может быть до 20 участников.');return}
    setPeople([...people,{id:next.current++,name:clean}]);
    setName('');reset('Участник добавлен.');
  }
  function open(bill){
    reset('');
    setDraft(bill || {title:'',amount:'',payer:people[0].id,for:people.map(p=>p.id)});
  }
  function update(values){setDraft({...draft,...values});setIssue('')}
  function save(event){
    event.preventDefault();
    const split=splitExpense(draft.amount,draft.for.length);
    if(!draft.title.trim())return setIssue('Укажите название расхода.');
    if(!draft.for.length)return setIssue('Выберите хотя бы одного участника.');
    if(split.error)return setIssue(split.error);
    const bill={...draft,title:draft.title.trim(),id:draft.id||next.current++};
    setBills(draft.id?bills.map(b=>b.id===bill.id?bill:b):[...bills,bill]);
    reset('Суммы пересчитаны.');
  }
  async function copy(){
    try{await navigator.clipboard.writeText(report(result));setCopied(true)}
    catch{ text.current?.select();setNotice('Текст выделен. Скопируйте его через меню устройства.'); }
  }
  return <div className="trip">
    <div className="trip-main">
      <section className="sheet">
        <div className="row"><h2><Icon24UsersOutline/>Участники</h2>
          {!people.length&&<button type="button" className="link" onClick={showDemo}>Пример поездки</button>}
          {!!people.length&&!draft&&!confirm&&<button type="button" className="link" onClick={()=>setConfirm(true)}>Очистить</button>}
        </div>
        {confirm&&<div className="confirm"><strong>Удалить все имена и расходы?</strong>
          <Button mode="secondary" onClick={()=>setConfirm(false)}>Отмена</Button>
          <Button appearance="negative" onClick={()=>{setBills([]);setPeople([]);setName('');reset('Расчёт очищен.')}}>Очистить всё</Button>
        </div>}
        <div className="chips">{people.map(p=>{
          const used=bills.some(b=>b.payer===p.id||b.for.includes(p.id));
          return <div className="chip" key={p.id}><Person person={p}/>
            {!used&&!draft&&<button type="button" aria-label={'Убрать '+p.name} onClick={()=>{
              setPeople(people.filter(a=>a.id!==p.id));reset('Участник убран.');
            }}>×</button>}
          </div>;
        })}</div>
        {!draft&&<form onSubmit={addPerson} className="new-person">
          <label className="person-entry"><span className="sr-name">Имя участника</span><Input placeholder="Имя участника" value={name} maxLength={32}
            onChange={e=>{setName(e.target.value);setIssue('')}}/></label>
          <Button type="submit" size="l" mode="secondary" before={<Icon24AddOutline/>}>Добавить</Button>
        </form>}
        {!draft&&issue&&<p className="expense-error" role="alert">{issue}</p>}
        <p className="hint">{people.length<2?'Добавьте хотя бы двух человек.':'Новые участники не попадают в прошлые расходы автоматически.'}</p>
      </section>
      <section className="sheet">
        <div className="row"><h2><Icon24ReceiptOutline/>Расходы</h2>
          {!draft&&<Button size="m" disabled={people.length<2||bills.length>=BILLS}
            before={<Icon24AddOutline/>} onClick={()=>open()}>Расход</Button>}
        </div>
        {draft?<form className="bill-form" onSubmit={save}>
          <FormItem top="Название" htmlFor="title"><Input autoFocus id="title" placeholder="Например, такси"
            maxLength={60} value={draft.title} onChange={e=>update({title:e.target.value})}/></FormItem>
          <div className="two">
            <FormItem top="Сумма, ₽" htmlFor="sum"><Input id="sum" inputMode="decimal" placeholder="0,00" maxLength={12}
              value={draft.amount} onChange={e=>update({amount:e.target.value})}/></FormItem>
            <FormItem top="Кто заплатил" htmlFor="payer"><NativeSelect id="payer" value={draft.payer}
              onChange={e=>update({payer:Number(e.target.value)})}>
              {people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect></FormItem>
          </div>
          <fieldset><legend>На кого делим</legend><div className="two">
            {people.map(p=><Checkbox key={p.id} checked={draft.for.includes(p.id)} onChange={e=>{
              const active=new Set(draft.for);
              if(e.target.checked)active.add(p.id);else active.delete(p.id);
              update({for:people.filter(a=>active.has(a.id)).map(a=>a.id)});
            }}>{p.name}</Checkbox>)}
          </div></fieldset>
          {issue&&<p className="expense-error" role="alert">{issue}</p>}
          <div className="end"><Button type="button" mode="tertiary" onClick={()=>reset('')}>Отмена</Button>
            <Button size="l" type="submit">Сохранить расход</Button></div>
        </form>:<>
          {!bills.length&&<p className="hint">Укажите, кто платил и на кого разделить сумму.</p>}
          {bills.map(b=><div className="bill" key={b.id}>
            <button className="details" onClick={()=>open(b)} aria-label={'Изменить '+b.title}>
              <span><strong>{b.title}</strong><small>{find(b.payer).name} · {b.for.length===people.length?'На всех':b.for.map(id=>find(id).name).join(', ')}</small></span>
              <b>{money(splitExpense(b.amount,1).cents)}</b>
            </button>
            <button aria-label={'Удалить '+b.title} className="trash" onClick={()=>{
              setBills(bills.filter(item=>item.id!==b.id));reset('Расход удалён.');
            }}><Icon24DeleteOutline/></button>
          </div>)}
          {!!bills.length&&<p className="hint">Нажмите на расход, чтобы изменить его.</p>}
        </>}
      </section>
    </div>
    <aside className="trip-side">
      <section className="sheet totals">
        <div className="total-banner">
          <div><span>Общие расходы</span><strong>{money(result.total)}</strong></div>
          <div className="stack" aria-hidden="true"><i></i><i></i><i>₽</i></div>
        </div>
        <h2><Icon24WalletOutline/>Кто кому переводит</h2>
        {result.transfers.map(t=><div className="transfer" key={t.from+'-'+t.to}>
          <span><Person person={find(t.from)}/><Icon24ArrowRightOutline title="переводит"/><Person person={find(t.to)}/></span>
          <b>{money(t.cents)}</b></div>)}
        {!result.transfers.length&&<p className="hint">{bills.length?'Все в расчёте.':'Здесь появится список переводов.'}</p>}
        {!!bills.length&&<>
          <Button mode="secondary" size="l" stretched before={<Icon24CopyOutline/>}
            onClick={()=>{setShare(!share);setCopied(false)}}>{share?'Скрыть итог':'Итог для чата'}</Button>
          {share&&<div className="share"><textarea ref={text} readOnly aria-label="Итог для чата" value={report(result)} onFocus={e=>e.target.select()}/>
            <Button before={copied?<Icon24CheckCircleOutline/>:null} onClick={copy}>{copied?'Скопировано':'Копировать текст'}</Button></div>}
        </>}
      </section>
      {!!bills.length&&<section className="sheet">
        <h2>Баланс участников</h2>
        <div className="person-row legend"><span>Имя</span><span>Оплачено</span><span>Доля</span></div>
        {result.rows.map(p=><div className="person-row" key={p.id}><span>{p.name}</span><span>{money(p.paid)}</span><span>{money(p.share)}</span></div>)}
        <p className="hint">Остаток делится по копейке в порядке списка участников каждого расхода.</p>
      </section>}
    </aside>
    <span role="status" className="trip-feedback">{notice}</span>
  </div>;
}
