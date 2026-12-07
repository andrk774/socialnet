export function mergeRow(row){const a=row.filter(Boolean),out=[];let score=0;for(let i=0;i<a.length;i++){if(a[i]===a[i+1]){out.push(a[i]*2);score+=a[i]*2;i++}else out.push(a[i])}while(out.length<4)out.push(0);return {row:out,score}}
export class Merge{
  constructor(random=Math.random){this.random=random;this.board=Array(16).fill(0);this.score=0;this.over=false;this.won=false;this.add();this.add()}
  add(){const free=this.board.map((v,i)=>v?null:i).filter(v=>v!==null);if(free.length)this.board[free[Math.floor(this.random()*free.length)]]=this.random()<.9?2:4}
  move(dir){if(this.over||!['left','right','up','down'].includes(dir))return false;const before=this.board.slice();for(let i=0;i<4;i++){let indices=Array.from({length:4},(_,j)=>dir==='left'||dir==='right'?i*4+j:j*4+i);if(dir==='right'||dir==='down')indices.reverse();const r=mergeRow(indices.map(k=>this.board[k]));indices.forEach((k,j)=>this.board[k]=r.row[j]);this.score+=r.score}if(before.every((v,i)=>v===this.board[i]))return false;this.add();this.won=this.board.some(v=>v>=2048);this.over=!this.board.some((v,i)=>!v||i%4<3&&v===this.board[i+1]||i<12&&v===this.board[i+4]);return true}
  snapshot(){return {board:this.board,score:this.score,over:this.over,won:this.won}}
  static restore(s){if(!s||!Array.isArray(s.board)||s.board.length!==16||!s.board.every(n=>Number.isInteger(n)&&n>=0&&n<=131072&&(n===0||(n&(n-1))===0))||!Number.isSafeInteger(s.score)||s.score<0||typeof s.over!=='boolean')return null;const g=new Merge();for(const k of ['board', 'score', 'over', 'won'])g[k]=structuredClone(s[k]);return g}
}
