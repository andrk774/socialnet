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
