import React,{useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {ConfigProvider,AdaptivityProvider,AppRoot,Group,Header,FormItem,Input,Button,Div,Title,Text} from '@vkontakte/vkui';
import '@vkontakte/vkui/dist/vkui.css';
import './mango-ui.css';
import './style.css';
import './mango-viewport.js';
import Trip from './Trip.jsx';
import {Icon24UsersOutline,Icon24ReceiptOutline} from '@vkontakte/icons';
import {splitExpense,money} from './calculate.js';
function App(){
 const [amount,setAmount]=useState('2500'),[people,setPeople]=useState('3'),[result,setResult]=useState(null),[dark,setDark]=useState(false);
 const [group,setGroup]=useState(location.hash==='#group');
 const [notice,setNotice]=useState('');
 useEffect(()=>{
  if(!result||result.error){setNotice('');return;}
  setNotice('Счёт разделён. Результат под формой.');
  const timer=setTimeout(()=>setNotice(''),3500);
  return ()=>clearTimeout(timer);
 },[result]);
 return <ConfigProvider colorScheme={dark?'dark':'light'}><AdaptivityProvider><AppRoot><main className="workspace mango-ui" data-theme={dark?'dark':'light'}>
  <div className="layout">
  <header className="heading">
   <div className="product"><span className="app-mark"><Icon24ReceiptOutline/></span>SocialNet</div>
   <Button mode="secondary" onClick={()=>setDark(!dark)}>{dark?'Светлая тема':'Тёмная тема'}</Button>
  </header>
  <div className="tabs-title">
    <Title level="1">Расходы вместе</Title>
    <div className="tab-switch" role="group" aria-label="Режим расчёта">
     <button aria-pressed={!group} onClick={()=>setGroup(false)}><Icon24ReceiptOutline/>Один счёт</button>
     <button aria-pressed={group} onClick={()=>setGroup(true)}><Icon24UsersOutline/>В группе</button>
    </div>
  </div>
  <div hidden={!group}><Trip/></div>
  <div className="single-bill" hidden={group}>
  <Text className="intro">Разделите общий счёт поровну. Каждая копейка будет учтена.</Text>
  <Group className="sheet" header={<Header>Общий счёт</Header>}><div role="form" aria-label="Общий счёт" onKeyDown={e=>{if(e.key==='Enter' && !e.nativeEvent.isComposing && e.target.tagName==='INPUT'){e.preventDefault();setResult(splitExpense(amount,people));}}}>
   <FormItem top="Сумма, ₽" htmlFor="amount"><Input id="amount" inputMode="decimal" value={amount} onChange={e=>{setAmount(e.target.value);setResult(null);}}/></FormItem>
   <FormItem top="Участники" htmlFor="people"><Input id="people" inputMode="numeric" value={people} onChange={e=>{setPeople(e.target.value);setResult(null);}}/></FormItem>
   <Div><Button size="l" stretched type="button" onClick={()=>setResult(splitExpense(amount,people))}>Разделить счёт</Button></Div>
  </div></Group>
  <div className="expense-notice" role="status" aria-atomic="true">{notice}</div>
  <div>{result?.error?<Group><Div><Text role="alert" className="expense-error">{result.error}</Text></Div></Group>:result&&<Group className="sheet" header={<Header>Кто сколько платит</Header>}><Div>
   <Title className="amount" level="2">{money(result.base)}{result.extra?' — '+money(result.base+1):''}</Title><Text>на человека · всего {money(result.cents)}</Text>
   <ul>{Array.from({length:result.count},(_,i)=><li key={i}><span>Участник {i+1}</span><b>{money(result.base+(i<result.extra?1:0))}</b></li>)}</ul>
   {result.extra>0&&<Text>{result.extra===1?"Первый участник платит на копейку больше.":`Первые ${result.extra} платят на копейку больше.`}</Text>}
  </Div></Group>}</div>
  </div>
  <footer>Расчёт выполняется на устройстве. Данные никуда не отправляются и сбрасываются при закрытии.</footer></div>
 </main></AppRoot></AdaptivityProvider></ConfigProvider>;
}
createRoot(document.getElementById('root')).render(<App/>);
