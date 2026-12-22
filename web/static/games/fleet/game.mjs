import { $, vault } from '../common.mjs';
import { gameOffline } from '../offline.mjs';
import { enableSound, silence, play, combatSound } from './sound.mjs';
import { MISSIONS, reposition, CELLS, create, generate, coord, order, botMove, chart, alive, sunk, at, zone, snapshot, restore } from './engine.mjs';
import { landscape, sea, fleetArt } from './art.mjs';

const icons={
  edit:'M4 16 16 4l4 4L8 20H4zM13 7l4 4',
  back:'M20 12H4m7-7-7 7 7 7',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8Q12 12 12 14m0 3v.1',
  plus:'M12 4v16M4 12h16',
  close:'M6 6l12 12M18 6 6 18',
  mute:'M11 4 5 9H2v6h3l6 5zM16 9l6 6m0-6-6 6',
  sound:'M11 4 5 9H2v6h3l6 5zM15 8q4 4 0 8m3-11q7 7 0 14',
  shield:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM12 7v9M8 11h8',
  target:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M2 12h5m10 0h5M12 2v5m0 10v5m0-10v.1',
  shuffle:'M3 6h3q2 0 4 3m4 6q2 3 4 3h3M3 18h3q2 0 6-6t6-6h3m-3-3 3 3-3 3m0 6 3 3-3 3',
  aim:'M3 9V5q0-2 2-2h4m6 0h4q2 0 2 2v4m0 6v4q0 2-2 2h-4m-6 0H5q-2 0-2-2v-4m13-3a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 6v3m0 6v3M6 12h3m6 0h3',
  radar:'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 8-8M9 18v.1',
  salvo:'M2 14l3-5 3 5v7H2zM9 7l3-5 3 5v14H9zM16 14l3-5 3 5v7h-6zM3 17h4m3-4h4m3 4h4',
  rotate:'M3 11a9 9 0 1 1 3 8M3 4v7h7',
  flag:'M5 21V4c6-6 8 5 15 0v10c-7 5-9-6-15 0',
  log:'M5 3h14a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5zM3 7h4m-4 5h4m-4 5h4m4-10h5m-5 5h5m-5 5h3',
  ship:'M3 13h18l-4 5H6zM6 13V9h9l2 4M9 9V6h4v3M11 6V3M2 21h20',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5'
};
function icon(key){
  const ns='http://www.w3.org/2000/svg';
  const s=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,
    'stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':'true'}))s.setAttribute(k,v);
  path.setAttribute('d',icons[key]);s.append(path);return s;
}
function node(tag,cls,text){
  const e=document.createElement(tag); e.className=cls;
  if(text!==undefined)e.textContent=text;
  return e;
}
for(const el of document.querySelectorAll('[data-icon]'))el.prepend(icon(el.dataset.icon));
for(const el of document.querySelectorAll('[data-close]'))el.onclick=()=>el.closest('dialog').close();
$('journal').setAttribute('aria-label','Журнал боя');
const store=vault('fleet'), settings=store.data.settings;
const modes={cadet:'Кадет',captain:'Капитан',duel:'Дуэль'};
const tools=[...document.querySelectorAll('[data-kind]')];
let completed=Number.isInteger(store.data.completed) && store.data.completed>=0 && store.data.completed<=MISSIONS.length ? store.data.completed : 0;
const mission=()=>game.mode==='patrol'?MISSIONS[game.level]:null;
let game=restore(store.data.current) || create(), side=0, waiting=false, locked=false;
let kind='fire', vertical=false, timer, pointer=null, focus=0;
const duel=()=>game.mode==='duel';
const finished=()=>game.winner!==null;
const canAct=()=> !locked && !waiting && !finished() && side===game.turn;
function save(){
  store.data.current=snapshot(game);
  store.save();
}
function show(page){
  $('boards').classList.toggle('show-own',page==='own');
  for(const id of ['target','own'])$('show-'+id).setAttribute('aria-pressed',String(page===id));
}
function sound(){
  $('sound').replaceChildren(icon(settings.sound?'sound':'mute'));
  $('sound').setAttribute('aria-pressed',String(settings.sound));
  $('sound').title=settings.sound?'Выключить звук':'Включить звук';
}
function unlock(){if(settings.sound)enableSound(true)}
document.addEventListener('pointerdown',unlock);
document.addEventListener('keydown',unlock);
$('sound').onclick=()=>{
  settings.sound=!settings.sound;
  sound();store.save();
  if(settings.sound){unlock();play('ready')}else silence();
};
sound();
landscape($('landscape'));
function makeBoard(id){
  const own=id==='own', base=$(id);
  for(const axis of ['x','y']){
    const labels=node('div','axis '+axis);
    labels.setAttribute('aria-hidden','true');
    for(const ch of axis==='x'?'АБВГДЕЖЗ':'12345678')labels.append(node('span','',ch));
    base.append(labels);
  }
  const water=node('canvas','water'), ships=node('canvas','ships'),grid=node('div','grid');
  const effects=node('div','effect');
  sea(water,own?11:43);
  base.append(water);
  if(!own)base.append(node('div','radar'));
  base.append(ships,grid,effects);
  const cells=CELLS.map(i=>{
    const cell=node(own?'span':'button','cell');
    if(own)cell.setAttribute('role','img');
    else {
      cell.onclick=()=>act(i);
      cell.onpointerenter=e=>{if(e.pointerType!=='touch')aim(i)};
      cell.onfocus=()=>{focus=i;if(cell.matches(':focus-visible'))aim(i)};
      cell.onkeydown=e=>{
        const delta={ArrowUp:-8,ArrowDown:8,ArrowLeft:-1,ArrowRight:1}[e.key];
        if(!delta)return;
        e.preventDefault();
        const j=i+delta;
        if(j<0||j>63||Math.abs(delta)===1&&(j>>3)!==(i>>3))return;
        cell.tabIndex=-1;cells[j].tabIndex=0;cells[j].focus();aim(j);
      };
    }
    grid.append(cell);
    return cell;
  });
  grid.onpointerleave=()=>aim(null);
  grid.onfocusout=()=>aim(null);
  return {id,cells,ships,effects,shape:null};
}
const ownBoard=makeBoard('own'),enemyBoard=makeBoard('target');
function aim(i) {
  pointer=i;
  const indices=i===null||!canAct()?[]:zone(kind,i,vertical);
  for(const j of CELLS){
    const cell=enemyBoard.cells[j];
    cell.classList.toggle('markedArea',indices.includes(j));
    cell.classList.toggle('aiming',indices.length>0 && i===j);
  }
}
function paint(board,owner){
  const own=owner===side, d=game.players[owner], a=game.players[1-owner];
  const visible=d.fleet.filter(s=>own || finished() || sunk(s,a));
  const shape=JSON.stringify(visible);
  if(board.shape!==shape){
    fleetArt(board.ships,visible,!own);
    board.shape=shape;
  }
  const count=alive(d,a)+'/5';
  $(board.id+'-count').replaceChildren(icon('ship'),count);
  $('show-'+board.id).querySelector('span').textContent=count;
  for(const i of CELLS){
    const cell=board.cells[i], ship=at(d,i), shot=a.fired[i];
    let label=coord(i)+' · ';
    cell.replaceChildren();cell.className='cell';
    if(shot){
      const state=!ship?'miss':sunk(ship,a)?'wreck':'hit';
      cell.classList.add(state);
      label+=({miss:'Промах',wreck:'Потоплен',hit:'Попадание'})[state];
    }else{
      label+=own || finished()?ship?'Корабль':'Вода':'Неизвестно';
      if(!own && a.marks[i]){
        cell.classList.add('flag');cell.append(icon('flag'));label+=' · Метка';
      }
    }
    if(!own){
      cell.tabIndex=i===focus?0:-1;
      cell.disabled=!canAct();
      const scans=a.scans.filter(s=>s.area.includes(i));
      if(scans.length && !shot)cell.classList.add('scanned');
      const scan=a.scans.find(s=>s.center===i);
      if(scan){
        cell.append(node('span','ping',scan.count));
        label+=' · Сонар, целых палуб в зоне '+scan.count;
      }
    }
    cell.setAttribute('aria-label',label);
  }
}
function ripple(board,m){
  board.effects.replaceChildren();
  for(const i of m.area){
    const e=node('i',m.hits.includes(i)?'blast':'');
    e.style.setProperty('--x',i%8);e.style.setProperty('--y',i>>3);
    board.effects.append(e);
  }
}
function outcome(m) {
  if(m.kind==='sonar')return m.side===side?'Сонар '+coord(m.center)+' · найдено палуб — '+m.count:'Использован сонар';
  const loc=m.kind==='fire'?coord(m.center):'Залп '+m.area.map(coord).join(', ');
  return loc+' — '+(m.kills?'потоплено '+m.kills:!m.hits.length?'мимо':m.hits.length===1?'попадание':'попаданий '+m.hits.length);
}
function player(i) {return duel()?'Игрок '+(1+i):i===0?'Вы':'Противник'}
function describe(m){return player(m.side)+' · '+outcome(m)}
function hint(){
  if(finished())return 'Все корабли одного флота потоплены';
  if(waiting)return 'Завершите ход и передайте устройство';
  if(!canAct())return 'Противник выбирает цель';
  return {fire:'Выберите клетку на поле противника',mark:'Установите или снимите флажок без расхода хода',
    salvo:vertical?'Залп по вертикали · выберите цель':'Залп по горизонтали · выберите цель',
    sonar:'Укажите центр зоны 3 × 3. Сканирование займёт ход'}[kind];
}
function victory(){return duel()?'Игрок '+(game.winner+1)+' победил':game.winner===0?'Победа!':'Поражение'}
function render(){
  if(locked)return;
  $('number').textContent='Ход '+String(1+Math.floor(Math.max(0,game.orders.length-(finished()||waiting?1:0))/2)).padStart(2,'0');
  const task=mission();
  document.body.dataset.sea=task?.sea||'polar';
  $('mode').textContent=task?'Миссия '+(game.level+1):modes[game.mode];
  $('turn').textContent=finished()?victory():waiting?'Ход сделан':duel()?player(side):canAct()?'Ваш ход':'Ход соперника';
  $('hint').textContent=hint();
  $('weapons').hidden=waiting || finished();
  $('again').hidden=!finished();
  $('rematch').textContent=$('again').textContent=task && game.winner===0?
    (game.level+1===MISSIONS.length?'Начать маршрут заново':'Следующая миссия'):task?'Повторить миссию':'Сыграть ещё';
  $('pass').hidden=!waiting;
  $('edit').hidden=$('shuffle').hidden=duel() || finished() || !canAct() || game.orders.length>0;
  if (task && canAct() && kind==='fire')$('hint').textContent=(game.level+1)+' / '+MISSIONS.length+' · '+task.name+' · '+modes[task.ai];
  $('rotate').hidden=kind!=='salvo' || !canAct();
  for(const k of ['sonar','salvo'])$(k).textContent=game.players[side][k];
  for(const button of tools){
    const k=button.dataset.kind;
    button.disabled=!canAct() || game.players[side][k]===0;
    button.setAttribute('aria-pressed',String(kind===k));
  }
  paint(ownBoard,side);paint(enemyBoard,1-side);
  aim(pointer);
  const moves=game.orders.slice(-2);
  $('status').textContent=moves.length ? moves.map(describe).join('     ·     ') : 'Потопите все пять кораблей противника';
  const stats=store.data.stats;
  $('record').textContent='Побед над компьютером — '+stats.wins+' из '+stats.games;
}
function select(k){
  if(!canAct())return;
  kind=k;show('target');render();
}
function resolve(move){
  if(!move)return;
  kind='fire';pointer=null;
  ripple(move.side===side?enemyBoard:ownBoard,move);
  if(settings.sound)combatSound(move,finished()?(game.winner===side?'won':'lost'):null);
  if(finished()) {
    const turns=game.orders.filter(o=>o.side===game.winner).length;
    store.data.current=snapshot(game);
    if(!duel())store.finish(game.winner===0?100-turns:0,game.winner===0);
    const advance=mission() && game.winner===0;
    if(advance)store.data.completed=completed=Math.max(completed,game.level+1);
    $('result-title').textContent=advance && game.level+1===MISSIONS.length?'Маршрут пройден!':victory();
    $('summary').textContent='Флот уничтожен за '+turns+' ходов. На плаву у победителя — '+alive(game.players[game.winner],game.players[1-game.winner])+' из 5.';
    if(!document.querySelector('dialog[open]'))$('result').showModal();
  }else if(duel())waiting=true;
  render();save();schedule();
}
function schedule(){
  clearTimeout(timer);
  if(duel() || game.turn===0 || finished())return;
  timer=setTimeout(()=>{
    const i=botMove(chart(game),mission()?.ai || game.mode);
    resolve(order(game,'fire',i));
  },840);
}
function act(i){
  if(!canAct())return;
  const current=game.players[side];
  if(kind==='mark'){
    if(current.fired[i])return;
    if(settings.sound)play('mark');
    current.marks[i]=!current.marks[i];render();save();return;
  }
  if(kind==='sonar' && current.scans.some(s=>s.center===i)) { $('status').textContent='Этот сектор уже просканирован.'; return }
  const m=order(game,kind,i,vertical);
  if(!m){$('status').textContent='Здесь уже всё проверено. Выберите другую цель.';return}
  resolve(m);
}
function handover(){
  document.body.classList.add('private');
  locked=true;waiting=false;side=game.turn;
  for(const b of [ownBoard,enemyBoard])b.effects.replaceChildren();
  vertical=false;focus=0;
  $('handover-title').textContent='Ходит '+player(side).toLowerCase();
  $('curtain').showModal();
}
$('curtain').oncancel=e=>e.preventDefault();
$('ready').onclick=()=>{
  $('curtain').close();locked=false;
  document.body.classList.remove('private');
  show('target');render();
};
$('pass').onclick=handover;
function begin(mode,level=completed%MISSIONS.length){
  if(settings.sound){silence();unlock();play('ready')}
  clearTimeout(timer);
  if(mode==='patrol' && level===0 && completed===MISSIONS.length)store.data.completed=completed=0;
  game=create(mode,Math.random,level);side=0;focus=0;kind='fire';vertical=false;waiting=false;pointer=null;
  for(const b of [ownBoard,enemyBoard])b.effects.replaceChildren();
  show('target');render();save();
  if(duel())handover();
}
$('start').onsubmit=e=>{
  e.preventDefault();
  const mode=new FormData(e.currentTarget).get('mode');
  $('options').close();begin(mode);
};
$('new').onclick=()=>{
  $('start').elements.mode.value=game.mode;
  const level=completed%MISSIONS.length;
  $('progress').textContent=(completed===MISSIONS.length?'Пройдено! Начать заново':'Миссия '+(level+1)+' из '+MISSIONS.length+' · '+MISSIONS[level].name);
  $('warning').textContent=finished()?'':game.orders.length?'Новая игра заменит незавершённую партию.':'Флоты будут расставлены случайно.';
  $('options').showModal();
};
function rematch(){
  if($('result').open)$('result').close();
  begin(game.mode,(game.level+(game.winner===0?1:0))%MISSIONS.length);
}
$('rematch').onclick=$('again').onclick=rematch;
$('shuffle').onclick=()=>{
  if($('shuffle').hidden)return;
  game.players[side].fleet=generate();
  render();save();if(settings.sound)play('shuffle');
};
$('journal').onclick=()=>{
  const list=$('events');
  list.replaceChildren(...game.orders.map(m=>node('li','',describe(m))));
  if(!game.orders.length)list.append(node('li','','Пока не было ходов.'));
  $('history').showModal();
  $('history').scrollTop=$('history').scrollHeight;
};
$('help').onclick=()=>$('rules').showModal();
$('rotate').onclick=()=>{vertical=!vertical;render()};
for(const button of tools)button.onclick=()=>select(button.dataset.kind);
$('show-target').onclick=()=>show('target');
$('show-own').onclick=()=>show('own');
// Placement edits use a separate draft. Escape always leaves the saved fleet intact.
let draft,selected=0;
const dock=makeBoard('draft');
function drawDraft(){
  fleetArt(dock.ships,draft,false);
  dock.cells.forEach((button,i)=>{
    const ship=at({fleet:draft},i);
    button.className='cell'+(ship===draft[selected]?' selected':'');
    button.setAttribute('aria-label',coord(i)+(ship?' · Корабль '+(draft.indexOf(ship)+1):' · Вода'));
    button.setAttribute('aria-pressed',String(ship===draft[selected]));
  });
}
function changeShip(start,v){
  const next=reposition(draft,selected,start,v);
  if(!next){
    $('edit-tip').textContent='Не хватает места. Между кораблями нужна хотя бы одна свободная клетка.';
    return;
  }
  draft=next;drawDraft();
  $('edit-tip').textContent='Корабль перемещён. Можно выбрать другой или сохранить расстановку.';
  if(settings.sound)play('mark');
}
dock.cells.forEach((button,i)=>{
  button.onpointerenter=button.onfocus=button.onkeydown=null;
  button.onclick=()=>{
    const index=draft.findIndex(s=>s.includes(i));
    if(index!==-1){
      selected=index;drawDraft();
      $('edit-tip').textContent='Выберите свободную клетку для кормы или нажмите «Повернуть».';
    }else changeShip(i,draft[selected][1]-draft[selected][0]===8);
  };
});
$('turn-ship').onclick=()=>{
  const ship=draft[selected];
  changeShip(ship[0],ship[1]-ship[0]!==8);
};
$('mix').onclick=()=>{draft=generate();drawDraft();$('edit-tip').textContent='Новая расстановка готова.'};
$('edit').onclick=()=>{
  if($('edit').hidden)return;
  draft=game.players[0].fleet.map(s=>s.slice());selected=0;
  $('edit-tip').textContent='Выберите корабль, затем клетку для его кормы.';
  drawDraft();$('dock').showModal();
};
$('accept').onclick=()=>{
  game.players[0].fleet=draft;
  $('dock').close();render();save();show('target');
};
if(duel() && !finished())handover();
else {render();schedule()}
save();
gameOffline('fleet',$('download'),$('offline'));

