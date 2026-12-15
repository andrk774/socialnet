import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const source=await readFile(new URL('../static/app/musicrecommendations.js',import.meta.url),'utf8');
const {recommend}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const tracks=[{id:'a',artist:'A',in_my_music:true},{id:'b',artist:'A',in_my_music:false},{id:'c',artist:'B',in_my_music:false}];
test('affinity promotes related artist and discoveries exclude known tracks',()=>{
 const result=recommend(tracks,[tracks[0]],[tracks[0]],'user:day');
 assert.equal(result.forYou[0].id,'b');
 assert.deepEqual(result.discover.map(t=>t.id).sort(),['b','c']);
});
test('daily selection is stable, deduplicated and empty catalog is supported',()=>{
 const a=recommend([...tracks,...tracks],[],[],'day');
 assert.equal(a.daily.length,3);
 assert.deepEqual(a.daily,recommend(tracks,[],[],'day').daily);
 assert.deepEqual(recommend([],[],[],'day'),{forYou:[],discover:[],daily:[]});
});
const {waveBatch,compatibility,moods}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('wave respects exclusions and advances without repeating the last track',()=>{
 const w={catalog:[...tracks,tracks[0]],genres:{},subscriptions:['A'],hidden:['c'],mode:'discover',seed:'test'};
 const first=waveBatch(w,[tracks[0]],[],[],0);
 assert.deepEqual(first.map(t=>t.id),['b','a']);
 assert.deepEqual(waveBatch(w,[],[],first,1).map(t=>t.id),['b']);
 assert.deepEqual(waveBatch({...w,hidden:['a','b','c']},[],[],[],0),[]);
});
test('compatibility uses a distinct, case-insensitive artist union',()=>{
 assert.equal(compatibility([],tracks),null);
 assert.deepEqual(compatibility([{artist:' a '}],tracks),{percent:50,common:['a']});
 assert.ok(moods.some(m=>m.pattern.test('Танцевальный ремикс')));
});
const fragmentSource=await readFile(new URL('../static/app/musicfragment.js',import.meta.url),'utf8');
const {musicFragment}=await import('data:text/javascript;base64,'+Buffer.from(fragmentSource).toString('base64'));
test('fragment links require a single bounded pair of playback offsets',()=>{
 const fragment=q=>musicFragment(new URLSearchParams(q),120);
 assert.deepEqual(fragment('start=30&end=120'),{start:30,end:120});
 for(const q of ['start=30&end=121','start=1&end=92','start=1&end=1','start=-1&end=3','start=2&start=4&end=6','end=30','start=1.5&end=5'])
  assert.equal(fragment(q),null);
});
const engineSource=await readFile(new URL('../static/app/musicengine.js',import.meta.url),'utf8');
const {musicLevel,fadeLevels}=await import('data:text/javascript;base64,'+Buffer.from(engineSource).toString('base64'));
test('normalization gates silence and limits gain in both directions',()=>{
 assert.equal(musicLevel(0),null);
 assert.equal(musicLevel(Number.NaN),null);
 assert.equal(musicLevel(.01),2);
 assert.equal(musicLevel(.125),1);
 assert.equal(musicLevel(.25),.5);
 assert.equal(musicLevel(1),.25);
});
test('crossfade maintains equal power through the transition',()=>{
 for(const p of [-1,0,.1,.5,.9,1,2]){
  const [a,b]=fadeLevels(p);
  assert.ok(a>=0&&a<=1&&b>=0&&b<=1);
  assert.ok(Math.abs(1-a*a-b*b)<1e-8);
 }
});
test('description selects genres and artist matches, with a bounded collection',async()=>{
 const {byDescription}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const library=[{id:"1",artist:"Мария",title:"Ночь"},{id:"2",artist:"Трио",title:"Утро"}];
 assert.deepEqual(byDescription(library,{"1":"Рок","2":"Джаз"},"спокойная музыка для отдыха"),[library[1]]);
 assert.deepEqual(byDescription(library,{},"МАРИЯ"),[library[0]]);
 assert.deepEqual(byDescription(library,{},"  "),[]);
 assert.equal(byDescription(Array.from({length:60},(_,i)=>({...library[0],id:String(i)})),{},"ночь").length,30);
});
test('daily and personal mixes respect subscriptions and hidden tracks even in a small catalog',()=>{
 const prefs={genres:{},subscriptions:[' b '],hidden:['a']};
 const result=recommend(tracks,[tracks[0]],[tracks[0]],'day',prefs);
 for(const list of Object.values(result))assert.deepEqual(list.map(t=>t.id),['c','b']);
});
test('personal mixes use genre preferences and exclude library additions from discoveries',()=>{
 const mine={id:'added',artist:'another',in_my_music:false};
 const prefs={genres:{added:'Джаз',c:'Джаз'},subscriptions:[],hidden:[]};
 const result=recommend([...tracks,mine],[mine],[],'day',prefs);
 assert.deepEqual(result.discover.map(t=>t.id),['c','b']);
});
