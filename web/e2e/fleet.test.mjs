import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {games} from '../static/games/manifest.mjs';
import {MISSIONS,reposition,CELLS,create,generate,validFleet,at,alive,coord,zone,order,chart,botMove,snapshot,restore} from '../static/games/fleet/engine.mjs';

let seed=1977;
const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
test('fleet: five separated straight ships, generation terminates even for constant randomness',()=>{
  for(let i=0;i<250;i++)assert.ok(validFleet(generate(random)));
  const f=generate(()=>0);
  assert.ok(validFleet(f));
  assert.equal(new Set(f.flat()).size,14);
  f[0]=[6,7,8,9];assert.ok(!validFleet(f));
  assert.equal(coord(63),'З8');
});
test('fleet: salvo stays on board at every edge, has no wraparound and costs one charge',()=>{
  for(const i of CELLS)for(const v of [true,false]){
    const arr=zone('salvo',i,v);
    assert.equal(arr.length,3);assert.ok(arr.includes(i));
    for(const j of arr){
      assert.ok(CELLS.includes(j));assert.ok(v?j%8===i%8:(j>>3)===(i>>3));
    }
  }
  const g=create('duel',random);
  order(g,'salvo',0);order(g,'fire',0);
  assert.equal(order(g,'salvo',10),null);
  assert.equal(order(g,'fire',1),null);assert.equal(g.turn,0);
  assert.equal(g.players[0].fired.filter(Boolean).length,3);
});
test('fleet: sonar measures only intact decks and duplicate use does not waste a turn',()=>{
  const g=create('captain',random), a=g.players[0], d=g.players[1];
  const i=d.fleet[0][1];
  const m=order(g,'sonar',i);
  assert.equal(m.count,zone('sonar',i).filter(j=>at(d,j)).length);
  assert.equal(a.sonar,1);assert.equal(zone('sonar',0).length,4);
  order(g,'fire',10);assert.equal(order(g,'sonar',i),null);
  order(g,'fire',i);
  assert.equal(a.scans[0].count,m.count-1);
  assert.deepEqual(restore(snapshot(g)),g);
});
test('fleet: the AI sees no hidden decks and resolves aligned hits',()=>{
  const g=create('captain',random);
  assert.ok(chart(g).every(v=>v==='?'));
  const v=chart(g);v[9]=v[10]='hit';
  for(let i=0;i<50;i++)assert.ok([8,11].includes(botMove(v,'captain',random)));
});
test('fleet: 100 full games, wins for both sides, no repeat fire, terminal saves stay terminal',()=>{
  const winners=new Set();
  for(let i=0;i<100;i++){
    const g=create('captain',random);
    while(g.winner===null){
      const m=order(g,'fire',botMove(chart(g),i%2===g.turn?'captain':'cadet',random));
      assert.ok(m);assert.ok(g.orders.length<=128);
    }
    winners.add(g.winner);
    assert.equal(alive(g.players[1-g.winner],g.players[g.winner]),0);
    assert.equal(order(g,'fire',1),null);
    assert.deepEqual(restore(snapshot(g)),g);
  }
  assert.equal(winners.size,2);
});
test('fleet: corrupt saves rejected, private marks restored independently',()=>{
  const g=create('duel',random);g.players[0].marks[21]=true;
  assert.deepEqual(restore(snapshot(g)),g);
  for(const data of [null,false,{}, {...snapshot(g),marks:[]},{...snapshot(g),orders:[['fire',-1,false]]},
    {...snapshot(g),orders:[['sonar',0,true],['fire',1,false],['sonar',0,true]]}])assert.equal(restore(data),null);
});
test('fleet: offline catalog bytes and digests match every game',async()=>{
  assert.ok(games.some(g=>g.id==='fleet'));
  for(const g of games)for(const f of g.files){
    const buf=await readFile(new URL('../static/games/'+f.path,import.meta.url));
    assert.equal(f.size,buf.length);
    assert.equal(createHash('sha256').update(buf).digest('hex'),f.sha256);
  }
});
test('fleet: rotations and moves are legal, reversible, bounded and cannot overlap',()=>{
  const f=[[0,1,2,3],[5,6,7],[34,35,36],[54,55],[49,50]];
  assert.ok(validFleet(f));
  assert.equal(reposition(f,0,47,false),null);
  assert.equal(reposition(f,0,55,true),null);
  assert.equal(reposition(f,0,5,true),null);
  assert.equal(reposition(f,0,4,true),null);
  const moved=reposition(f,0,0,true);
  assert.deepEqual(moved[0],[0,8,16,24]);
  assert.deepEqual(reposition(moved,0,0,false),f);
  assert.deepEqual(f[0],[0,1,2,3]);
});
test('fleet: each mission preserves its own resources through reload',()=>{
  for(const [n,m] of MISSIONS.entries()){
    const g=create('patrol',random,n);
    assert.equal(g.level,n);
    assert.equal(g.players[0].salvo,m.salvo);
    assert.equal(g.players[0].sonar,m.sonar);
    if(!m.sonar)assert.equal(order(g,'sonar',1),null);
    if(!m.salvo)assert.equal(order(g,'salvo',1),null);
    order(g,'fire',0);
    assert.deepEqual(restore(snapshot(g)),g);
  }
  assert.equal(restore({...snapshot(create('patrol')),level:6}),null);
});
