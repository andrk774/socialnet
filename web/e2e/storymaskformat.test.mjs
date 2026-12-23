import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseMaskPreset} from '../static/app/storymaskformat.js';
const valid={format:'socialnet.story-mask',version:1,effects:[{kind:'glasses',anchor:'image',x:50,y:35,size:45,rotation:0}]};
test('roundtrip and empty preset',()=>{assert.deepEqual(parseMaskPreset(JSON.stringify(valid)),valid);assert.deepEqual(parseMaskPreset(JSON.stringify({...valid,effects:[]})).effects,[])});
test('reject malformed, oversized and foreign formats',()=>{for(const s of ['null','[]','{',' '.repeat(16385),JSON.stringify({...valid,version:2}),JSON.stringify({icon:'vk.png',effects:[]})])assert.throws(()=>parseMaskPreset(s))});
test('reject unsupported effects and invalid transforms',()=>{for(const change of [{kind:'javascript'},{anchor:'nose'},{x:-1},{x:101},{y:'35'},{size:0},{size:101},{rotation:181},{rotation:null}])assert.throws(()=>parseMaskPreset(JSON.stringify({...valid,effects:[{...valid.effects[0],...change}]})));assert.throws(()=>parseMaskPreset(JSON.stringify({...valid,effects:[...valid.effects,...valid.effects]})))});
test('discard unknown properties instead of interpreting code or URLs',()=>{assert.deepEqual(parseMaskPreset(JSON.stringify({...valid,script:'alert(1)',effects:[{...valid.effects[0],texture:'https://example.com/private'}]})),valid)});

test('preserve the selected material and reject unknown looks',()=>{
 for(const look of ['volume','cartoon','natural']){
  const preset={...valid,effects:[{...valid.effects[0],look}]};
  assert.deepEqual(parseMaskPreset(JSON.stringify(preset)),preset);
 }
 for(const look of ['3d',null,{},5])assert.throws(()=>parseMaskPreset(JSON.stringify({...valid,effects:[{...valid.effects[0],look}]})));
});
