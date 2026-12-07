import {$,vault,feedback,statistics,initCommon} from './common.mjs';
export function startGame(id,Engine){
  const v=vault(id);let g=Engine.restore(v.data.current?.state)||new Engine(),recorded=!!v.data.current?.recorded,paused=true,selected=-1,flagMode=false,last=0;
  const board=$('board');
  function save(){v.data.current={state:g.snapshot(),recorded};v.save()}
  function finish(){if(g.over&&!recorded){recorded=true;v.finish(g.score,g.won)}save();statistics(v)}
  function render(){
    $('score').textContent=g.score;$('best').textContent=Math.max(v.data.stats.best,g.score);
    $('status').textContent=g.over?(g.won?'Победа! Отличная работа.':'Партия завершена. Попробуем ещё?'):id==='snake'?(paused?'Пауза. Нажмите «Продолжить».':'Собирайте еду и избегайте стен.'):id==='mines'?`Мин: 10 · Флажков: ${g.flags.filter(Boolean).length}`:id==='sudoku'?'Выберите клетку, затем число.':'Соединяйте одинаковые числа.';
    if(id==='snake'){
      const c=board.getContext('2d');c.clearRect(0,0,400,400);c.fillStyle='#161e26';c.fillRect(0,0,400,400);c.strokeStyle='#ffffff08';for(let i=0;i<16;i++){c.beginPath();c.moveTo(i*25,0);c.lineTo(i*25,400);c.moveTo(0,i*25);c.lineTo(400,i*25);c.stroke()}g.body.forEach((p,i)=>{c.fillStyle=i===0?'#efda87':'#91caaa';c.fillRect(p[0]*25+2,p[1]*25+2,21,21)});if(g.food){c.fillStyle='#eea3ad';c.beginPath();c.arc(g.food[0]*25+12.5,g.food[1]*25+12.5,8,0,Math.PI*2);c.fill()}$('pause').textContent=paused?'Продолжить':'Пауза';return;
    }
    const count=id==='merge'?16:81;
    if(board.children.length!==count){board.replaceChildren();for(let i=0;i<count;i++){const b=document.createElement('button');b.type='button';b.onclick=()=>{if(id==='mines'){if(flagMode)g.flag(i);else g.reveal(i);feedback(v.data.settings);finish()}else if(id==='sudoku')selected=i;render()};b.oncontextmenu=e=>{if(id==='mines'){e.preventDefault();g.flag(i);save();render()}};board.append(b)}}
    [...board.children].forEach((b,i)=>{
      b.className='';
      if(id==='merge'){b.textContent=g.board[i]||'';b.setAttribute('aria-label',`Клетка ${i+1}: ${g.board[i]||'пусто'}`);b.dataset.value=g.board[i];b.tabIndex=-1}
      if(id==='mines'){const mine=g.mines.includes(i),open=g.open[i];b.textContent=g.over&&mine?'✦':g.flags[i]?'⚑':open?(g.count(i)||'·'):'';b.className=open?'given':'';b.setAttribute('aria-label',`Клетка ${i+1}: ${g.over&&mine?'мина':g.flags[i]?'флаг':open?g.count(i)+' рядом':'закрыта'}`)}
      if(id==='sudoku'){b.textContent=g.board[i]||'';b.className=[g.given[i]?'given':'',selected===i?'selected':'',g.board[i]&&g.board[i]!==g.solution[i]&&!g.given[i]?'error':''].join(' ');b.setAttribute('aria-label',`Строка ${Math.floor(i/9)+1}, столбец ${i%9+1}: ${g.board[i]||'пусто'}`);b.setAttribute('aria-pressed',String(selected===i))}
    });
  }
  function action(dir){if(id==='snake'){const d={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]}[dir];if(d)g.turn(...d)}if(id==='merge'&&g.move(dir)){feedback(v.data.settings);finish()}render()}
  $('restart').onclick=()=>{if(!g.over&&!confirm('Начать новую игру? Текущая партия будет заменена.'))return;g=new Engine();recorded=false;paused=true;selected=-1;save();render()};
  if($('pause'))$('pause').onclick=()=>{if(g.over)return;paused=!paused;last=performance.now();render()};
  for(const b of document.querySelectorAll('[data-dir]'))b.onclick=()=>action(b.dataset.dir);
  if($('flag'))$('flag').onclick=()=>{flagMode=!flagMode;$('flag').setAttribute('aria-pressed',String(flagMode));$('flag').textContent=flagMode?'⚑ Ставим флаги':'⚑ Режим флажков'};
  if($('numbers'))for(let n=1;n<=10;n++){const b=document.createElement('button');b.textContent=n===10?'⌫':n;b.setAttribute('aria-label',n===10?'Очистить клетку':'Число '+n);b.onclick=()=>{if(selected>=0&&g.set(selected,n===10?0:n)){feedback(v.data.settings);finish();render()}};$('numbers').append(b)}
  document.addEventListener('keydown',e=>{if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;const dir={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'}[e.key];if(dir&&['snake','merge'].includes(id)){e.preventDefault();action(dir)}if(id==='sudoku'&&selected>=0&&/^[1-9]$/.test(e.key)){g.set(selected,Number(e.key));finish();render()}if(id==='sudoku'&&selected>=0&&['Backspace','Delete'].includes(e.key)){e.preventDefault();g.set(selected,0);save();render()}});
  let touch=null;board.addEventListener('pointerdown',e=>{if(!v.data.settings.gestures||!['snake','merge'].includes(id))return;touch=[e.clientX,e.clientY];board.setPointerCapture(e.pointerId)});board.addEventListener('pointercancel',()=>touch=null);board.addEventListener('pointerup',e=>{if(!touch)return;const dx=e.clientX-touch[0],dy=e.clientY-touch[1];touch=null;if(Math.max(Math.abs(dx),Math.abs(dy))<v.data.settings.swipe)return;action(Math.abs(dx)>Math.abs(dy)?dx>0?'right':'left':dy>0?'down':'up')});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){paused=true;save();render()}});window.addEventListener('pagehide',save);
  if(id==='snake'){function tick(now){if(!paused&&!g.over&&now-last>=Math.max(85,220-g.score/5)){last=now;const score=g.score;g.step();if(g.score>score)feedback(v.data.settings,'clear');finish();render()}requestAnimationFrame(tick)}requestAnimationFrame(tick)}
  initCommon(id,v,()=>location.reload());save();render();
}
