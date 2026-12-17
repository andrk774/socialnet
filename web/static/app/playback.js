import { useEffect, useState } from '../vendor/preact/hooks.js';
let state = null;
const listeners = new Set();
let controls = null;
export function connectPlayback(value) { controls = value; }
export function publishPlayback(value) { state = value; listeners.forEach(fn => fn()); }
export function togglePlayback(tracks, index) { controls?.toggle(tracks, index); }
export function seekPlayback(time) { controls?.seek(time); }
export function usePlayback() { const [value, setValue] = useState(state); useEffect(() => { const update = () => setValue(state); listeners.add(update); update(); return () => { listeners.delete(update); }; }, []); return value; }
export function startProfileMix(track) { return controls?.mix(track) ?? Promise.resolve(false); }
export function queueNext(track) { controls?.next(track); }
export function notifyPlaylistChange() { controls?.playlistChanged(); }
export function notifyLibraryRemoval(id) { controls?.libraryRemoved(id); }
