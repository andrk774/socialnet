import { useEffect, useState } from '../vendor/preact/hooks.js';
import type { Track } from './music.js';
export interface Playback {id:string;paused:boolean;elapsed:number;length:number}
let state:Playback|null=null;
const listeners=new Set<()=>void>();
let controls:{toggle:(tracks:Track[],index:number)=>void;seek:(time:number)=>void;mix:(t:Track)=>Promise<boolean>;next:(t:Track)=>void;playlistChanged:()=>void;libraryRemoved:(id:string)=>void}|null=null;
export function connectPlayback(value:typeof controls){controls=value;}
export function publishPlayback(value:Playback|null){state=value;listeners.forEach(fn=>fn());}
export function togglePlayback(tracks:Track[],index:number){controls?.toggle(tracks,index);}
export function seekPlayback(time:number){controls?.seek(time);}
export function usePlayback(){const [value,setValue]=useState(state);useEffect(()=>{const update=()=>setValue(state);listeners.add(update);update();return()=>{listeners.delete(update);};},[]);return value;}

export function startProfileMix(track:Track){return controls?.mix(track)??Promise.resolve(false);}
export function queueNext(track:Track){controls?.next(track);}
export function notifyPlaylistChange(){controls?.playlistChanged();}
export function notifyLibraryRemoval(id:string){controls?.libraryRemoved(id);}
