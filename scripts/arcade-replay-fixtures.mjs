import {Game} from '../web/static/games/tetris/engine.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
const fixtures=[];
for(const seed of [1,42,987654321,4294967295])for(const strategy of ['drop','mixed','gravity']){
 const g=new Game(seed),events=[];
 const act=a=>{if(g.over)return;events.push({t:g.ticks,a});g.act(a);if(!g.over)g.step()};
 let i=0;
 while(!g.over&&g.ticks<36000){if(strategy==='gravity'){g.step();continue}if(strategy==='mixed'){if(i%3===0)act('hold');for(let j=0;j<i%4;j++)act('rotate');for(let j=0;j<i%5;j++)act(i%2?'right':'left');if(i%2)act('down')}act('drop');i++}
 fixtures.push({seed,mode:'classic',events,ticks:g.ticks,score:g.score,lines:g.lines,won:g.won});
}
await mkdir(new URL('../internal/arcade/testdata/',import.meta.url),{recursive:true});
await writeFile(new URL('../internal/arcade/testdata/replays.json',import.meta.url),JSON.stringify(fixtures,null,2)+'\n');
console.log('Wrote '+fixtures.length+' browser-engine replay fixtures');
