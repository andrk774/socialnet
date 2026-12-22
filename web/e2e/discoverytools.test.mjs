import {autoChapters,spreadSources} from '../static/app/discoverytools.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('chapter extracts skip noise, short clips and repeats',()=>{
 const cues=['[Слышна музыка]','Первая часть','Вторая часть','Вторая часть'].map((text,i)=>({from:i*40,to:i*40+5,text}));
 assert.deepEqual(autoChapters(cues,150),[[40,'Первая часть'],[80,'Вторая часть']]);
 assert.deepEqual(autoChapters(cues,43),[]);
 assert.deepEqual(autoChapters(cues.slice(2),150),[]);
});
test('recommendations interleave without dropping an item or changing the source order',()=>{
 const before=['a1','a2','b1','b2','b3'];
 assert.deepEqual(spreadSources(before,v=>v[0]),['a1','b1','a2','b2','b3']);
 assert.deepEqual(before,['a1','a2','b1','b2','b3']);
 assert.deepEqual(spreadSources([],String),[]);
});
