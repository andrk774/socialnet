import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watchCorrection} from '../static/app/watch-sync.js';
test('party catches up without an abrupt seek or a rate change after pause',()=>{
 assert.deepEqual(watchCorrection(0,10,true,2000,3000),{position:11,rate:1});
 assert.deepEqual(watchCorrection(10.6,10,true,2000,3000),{position:null,rate:1.05});
 assert.deepEqual(watchCorrection(11.7,10,true,2000,3000),{position:null,rate:0.95});
 assert.deepEqual(watchCorrection(11,10,false,2000,3000),{position:10,rate:1});
 assert.deepEqual(watchCorrection(10,10,true,4000,3000),{position:null,rate:1});
});
