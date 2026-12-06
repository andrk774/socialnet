export const shapes = [[], [[1,1,1,1]], [[2,2],[2,2]], [[0,3,0],[3,3,3]], [[0,4,4],[4,4,0]], [[5,5,0],[0,5,5]], [[6,0,0],[6,6,6]], [[0,0,7],[7,7,7]]];
export class Game {
  constructor(random = Math.floor(Math.random()*4294967295)+1, mode='classic') { this.rngState=typeof random==='number'?random>>>0||1:0; this.random=typeof random==='function'?random:()=>{let x=this.rngState;x^=x<<13;x^=x>>>17;x^=x<<5;this.rngState=x>>>0;return this.rngState/4294967296};this.mode=mode; this.board=Array.from({length:20},()=>Array(10).fill(0)); this.bag=[]; this.score=0; this.lines=0; this.over=false; this.won=false; this.held=0; this.canHold=true; this.ticks=0; this.fall=0; this.queue=Array.from({length:5},()=>this.pick()); this.spawn(); }
  get level(){return this.mode==='practice'?1:1+Math.floor(this.lines/10)}
  get next(){return this.queue[0]}
  pick(){if(!this.bag.length){this.bag=[1,2,3,4,5,6,7];for(let i=6;i>0;i--){const j=Math.floor(this.random()*(i+1));[this.bag[i],this.bag[j]]=[this.bag[j],this.bag[i]]}}return this.bag.pop()}
  position(id){this.id=id;this.piece=shapes[this.id].map(r=>r.slice());this.x=Math.floor((10-this.piece[0].length)/2);this.y=0;if(!this.fits(this.x,this.y,this.piece))this.over=true}
  spawn(){this.position(this.queue.shift());this.queue.push(this.pick())}
  hold(){if(this.over||!this.canHold)return false;const old=this.id;if(this.held)this.position(this.held);else this.spawn();this.held=old;this.canHold=false;this.fall=0;return true}
  fits(x,y,p=this.piece){return p.every((row,j)=>row.every((v,i)=>!v||(x+i>=0&&x+i<10&&y+j>=0&&y+j<20&&!this.board[y+j][x+i])))}
  move(dx){if(!this.over&&this.fits(this.x+dx,this.y)){this.x+=dx;return true}return false}
  rotate(){if(this.over)return;const p=this.piece[0].map((_,i)=>this.piece.map(r=>r[i]).reverse());for(const dx of [0,-1,1,-2,2])if(this.fits(this.x+dx,this.y,p)){this.piece=p;this.x+=dx;return}}
  down(manual=false){if(this.over)return false;if(this.fits(this.x,this.y+1)){this.y++;if(manual)this.score++;return true}this.lock();return false}
  drop(){if(this.over)return;while(this.fits(this.x,this.y+1)){this.y++;this.score+=2}this.lock();this.fall=0}
  ghost(){let y=this.y;while(this.fits(this.x,y+1))y++;return y}
  lock(){if(this.over)return;this.piece.forEach((r,j)=>r.forEach((v,i)=>{if(v)this.board[this.y+j][this.x+i]=v}));const rows=this.board.filter(r=>r.some(v=>!v));const n=20-rows.length;this.score+=([0,100,300,500,800][n]||0)*this.level;this.lines+=n;while(rows.length<20)rows.unshift(Array(10).fill(0));this.board=rows;this.canHold=true;if(this.mode==='sprint'&&this.lines>=40){this.over=true;this.won=true;return}this.spawn()}
  step(){if(this.over)return;this.ticks++;if(this.ticks>=36000&&this.mode!=='practice'){this.over=true;return}if(this.mode!=='practice'&&++this.fall>=Math.ceil(Math.max(90,850-(this.level-1)*65)/100)){this.fall=0;this.down()}}
  act(a){if(a==='left')this.move(-1);else if(a==='right')this.move(1);else if(a==='rotate')this.rotate();else if(a==='down')this.down(true);else if(a==='drop')this.drop();else if(a==='hold')this.hold()}
  snapshot(){const {board,bag,score,lines,over,next,id,piece,x,y,queue,held,canHold,ticks,mode,won,rngState,fall}=this;return {v:2,board,bag,score,lines,over,next,id,piece,x,y,queue,held,canHold,ticks,mode,won,rngState,fall}}
  static restore(s){
    const cell=v=>Number.isInteger(v)&&v>=0&&v<=7, num=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000000;
    if(!s||![1,2].includes(s.v)||!Array.isArray(s.board)||s.board.length!==20||!s.board.every(r=>Array.isArray(r)&&r.length===10&&r.every(cell))||!Array.isArray(s.bag)||s.bag.length>7||!s.bag.every(v=>cell(v)&&v>0)||!num(s.score)||!num(s.lines)||typeof s.over!=='boolean'||![s.next,s.id].every(v=>cell(v)&&v>0)||!Number.isInteger(s.x)||s.x< -4||s.x>10||!Number.isInteger(s.y)||s.y<0||s.y>20||!Array.isArray(s.piece)||s.piece.length<1||s.piece.length>4||!s.piece.every(r=>Array.isArray(r)&&r.length===s.piece[0].length&&r.length>0&&r.length<=4&&r.every(cell))||s.piece.flat().filter(Boolean).length!==4)return null;
    if(s.v===2&&(!Array.isArray(s.queue)||s.queue.length!==5||!s.queue.every(v=>cell(v)&&v>0)||!cell(s.held)||typeof s.canHold!=='boolean'||!num(s.ticks)||!['classic','sprint','practice'].includes(s.mode)))return null;
    if(s.v===2&&(s.rngState!==undefined&&(!Number.isInteger(s.rngState)||s.rngState<0||s.rngState>4294967295)||s.fall!==undefined&&!num(s.fall)))return null;
    const g=new Game(1);for(const k of Object.keys(g.snapshot()))if(!['v','next'].includes(k)&&s[k]!==undefined)g[k]=structuredClone(s[k]);if(s.v===1)g.queue=[s.next,...Array.from({length:4},()=>g.pick())];if(!g.over&&!g.fits(g.x,g.y))return null;return g;
  }
}
