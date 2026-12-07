import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseMusicPackage,musicIdentity,packageFiles} from '../static/app/musicpackage.js';
const track={file:'song.mp3',title:'Песня',artist:'Артист',cover:'song.jpg',playlists:['Любимое']};
test('legacy array and versioned package',()=>{assert.deepEqual(parseMusicPackage([track]),[track]);assert.deepEqual(parseMusicPackage({format:'socialnet.music-package',version:1,tracks:[track]}),[track]);});
test('reject invalid paths, duplicated names, types and versions',()=>{for(const t of [{...track,file:'../song.mp3'},{...track,cover:'C:\\x.jpg'},{...track,playlists:['']},{...track,title:''},{...track,file:123}])assert.throws(()=>parseMusicPackage([t]));for(const v of [null,{},[],[track,track],{format:'other',version:1,tracks:[track]}])assert.throws(()=>parseMusicPackage(v));});
test('identity and ambiguous matching',()=>{assert.equal(musicIdentity(track),musicIdentity({...track,title:' ПЕСНЯ ',artist:'АРТИСТ'}));const f=new File(['test'],'song.mp3');assert.equal(packageFiles(track,[f]).audio,f);assert.equal(packageFiles(track,[f,f]).audio,undefined);assert.equal(packageFiles(track,[f]).cover,undefined);});
