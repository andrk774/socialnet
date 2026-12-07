export class Mines{
  constructor(random=Math.random){this.random=random;this.mines=[];this.open=Array(81).fill(false);this.flags=Array(81).fill(false);this.over=false;this.won=false;this.score=0}
  neighbors(i){const n=[];for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){const a=i%9+x,b=Math.floor(i/9)+y;if((x||y)&&a>=0&&a<9&&b>=0&&b<9)n.push(b*9+a)}return n}
  count(i){return this.neighbors(i).filter(n=>this.mines.includes(n)).length}
  seed(first){const safe=[first,...this.neighbors(first)],a=Array.from({length:81},(_,i)=>i).filter(i=>!safe.includes(i));for(let i=a.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}this.mines=a.slice(0,10)}
  flag(i){if(!this.over&&!this.open[i])this.flags[i]=!this.flags[i]}
  reveal(i){if(this.over||i<0||i>=81||this.flags[i]||this.open[i])return;if(!this.mines.length)this.seed(i);if(this.mines.includes(i)){this.open[i]=true;this.over=true;return}const q=[i];while(q.length){const n=q.pop();if(this.open[n]||this.flags[n])continue;this.open[n]=true;if(!this.count(n))for(const p of this.neighbors(n))if(!this.open[p]&&!this.mines.includes(p))q.push(p)}this.score=this.open.filter(Boolean).length;this.won=this.score===71;this.over=this.won}
  snapshot(){return {mines:this.mines,open:this.open,flags:this.flags,over:this.over,won:this.won,score:this.score}}
  static restore(s){if(!s||!Array.isArray(s.mines)||![0,10].includes(s.mines.length)||!s.mines.every(i=>Number.isInteger(i)&&i>=0&&i<81)||new Set(s.mines).size!==s.mines.length||!['open','flags'].every(k=>Array.isArray(s[k])&&s[k].length===81&&s[k].every(v=>typeof v==='boolean'))||typeof s.over!=='boolean')return null;const g=new Mines();for(const k of ['mines', 'open', 'flags', 'over', 'won', 'score'])g[k]=structuredClone(s[k]);return g}
}
