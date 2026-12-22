// Coordinates are row-major. One order per side per turn, including sonar.
export const SIZE = 8;
export const LENGTHS = [4, 3, 3, 2, 2];
export const CELLS = Array.from({length: SIZE ** 2}, (_, i) => i);
export const MODES = ['cadet', 'captain', 'duel', 'patrol'];
export const MISSIONS = [
  {name:'Вход в пролив',sea:'polar',ai:'cadet',sonar:3,salvo:2},
  {name:'Лёд тронулся',sea:'polar',ai:'cadet',sonar:1,salvo:1},
  {name:'Огни маяка',sea:'dawn',ai:'captain',sonar:3,salvo:3},
  {name:'Радиомолчание',sea:'dawn',ai:'captain',sonar:0,salvo:3},
  {name:'Линия льда',sea:'night',ai:'captain',sonar:3,salvo:0},
  {name:'Последний рубеж',sea:'night',ai:'captain',sonar:1,salvo:1}
];
export const coord = i => 'АБВГДЕЖЗ'[i % SIZE] + (1 + Math.floor(i / SIZE));
const valid = i => Number.isInteger(i) && i >= 0 && i < SIZE ** 2;
const dx = (a,b) => Math.abs(a % SIZE - b % SIZE);
const dy = (a,b) => Math.abs((a >> 3) - (b >> 3));
const touches = (a,b) => dx(a,b) <= 1 && dy(a,b) <= 1;
const pick = (arr,rng) => arr[Math.floor(rng() * arr.length)];
const empty = () => CELLS.map(() => false);
const placements = {};
for (const len of new Set(LENGTHS)) {
  placements[len] = CELLS.flatMap(start => [1,SIZE].map(step =>
    Array.from({length:len}, (_,i) => start + i * step)
  )).filter(a => valid(a.at(-1)) && dx(a[0],a.at(-1)) + dy(a[0],a.at(-1)) === len-1);
}

export function generate(rng = Math.random) {
  const fleet = [];
  function place() {
    if (fleet.length === LENGTHS.length) return true;
    const options = placements[LENGTHS[fleet.length]].slice();
    while (options.length) {
      const [ship] = options.splice(Math.floor(rng() * options.length), 1);
      if (ship.some(i => fleet.some(s => s.some(j => touches(i,j))))) continue;
      fleet.push(ship.slice());
      if (place()) return true;
      fleet.pop();
    }
    return false;
  }
  if (!place()) throw Error('Нет места для флота');
  return fleet;
}

export function validFleet(fleet) {
  return Array.isArray(fleet) && fleet.length === LENGTHS.length && fleet.every((s,k) =>
    Array.isArray(s) && s.length === LENGTHS[k] &&
    placements[s.length].some(p => p.every((n,j) => s[j] === n)) &&
    fleet.slice(0,k).every(ship => ship.every(n => s.every(m => !touches(n,m)))));
}

// Try a whole move or rotation. Invalid edits never mutate the draft.
export function reposition(fleet,k,start,vertical) {
  if(!valid(start) || !Number.isInteger(k) || !fleet[k])return null;
  const next=fleet.slice();
  next[k]=fleet[k].map((_,i)=>start+i*(vertical?SIZE:1));
  return validFleet(next)?next:null;
}

export function create(mode='captain',rng=Math.random,level=0) {
  const mission=mode==='patrol'?MISSIONS[level]:null;
  return {
    mode,level:mission?level:0,turn:0, winner:null, orders:[],
    players:[0,1].map(() => ({fleet:generate(rng), fired:empty(), marks:empty(), sonar:mission?.sonar??2, salvo:mission?.salvo??1, scans:[]}))
  };
}

export const sunk = (ship,attacker) => ship.every(i => attacker.fired[i]);
export const alive = (defender,attacker) => defender.fleet.filter(s => !sunk(s,attacker)).length;
export const at = (defender,i) => defender.fleet.find(s => s.includes(i));
export function zone(kind,center,vertical=false) {
  if (!valid(center)) return [];
  if (kind === 'sonar') return CELLS.filter(i => touches(i,center));
  if (kind === 'salvo') {
    const delta = vertical ? SIZE : 1;
    const pos = vertical ? center >> 3 : center % SIZE;
    const mid = pos === 0 ? center+delta : pos === SIZE-1 ? center-delta : center;
    return [mid-delta,mid,mid+delta];
  }
  return [center];
}

export function order(game,kind,center,vertical=false) {
  if (game.winner !== null || !valid(center) || !['fire','sonar','salvo'].includes(kind)) return null;
  const side=game.turn, a=game.players[side], d=game.players[1-side];
  const area=zone(kind,center,vertical).filter(i => !a.fired[i]);
  if (!area.length || (kind !== 'fire' && !a[kind])) return null;
  if(kind==='sonar' && a.scans.some(s=>s.center===center))return null;
  const move={side,kind,center,vertical:kind==='salvo' && !!vertical,area,hits:[],kills:0};
  if (kind !== 'fire') a[kind]--;
  if (kind === 'sonar') {
    move.count = area.filter(i=>at(d,i)).length;
    a.scans.push({center, area, count:move.count});
  } else {
    for (const i of area) {
      a.fired[i]=true;
      a.marks[i]=false;
      const ship=at(d,i);
      if (!ship) continue;
      move.hits.push(i);
      if (sunk(ship,a)) move.kills++;
      for (const scan of a.scans) if (scan.area.includes(i)) scan.count--;
    }
    if (!alive(d,a)) game.winner=side;
  }
  game.orders.push(move);
  if (game.winner===null) game.turn=1-side;
  return move;
}

// An AI receives only a visible chart. All hidden ships give identical input.
export function chart(game) {
  const a=game.players[game.turn], d=game.players[1-game.turn];
  return CELLS.map(i=>{
    if (!a.fired[i]) return '?';
    const ship=at(d,i);
    return !ship ? 'water' : sunk(ship,a) ? 'wreck' : 'hit';
  });
}
export function botMove(view,mode,rng=Math.random) {
  const free=CELLS.filter(i=>view[i]==='?');
  if (!free.length) return null;
  if (mode==='cadet' && rng()<.72) return pick(free,rng);
  const hits=CELLS.filter(i=>view[i]==='hit');
  const wrecks=CELLS.filter(i=>view[i]==='wreck');
  const clean=free.filter(i=> !wrecks.some(j=>touches(i,j)) && !hits.some(j=>dx(i,j)===1 && dy(i,j)===1));
  const adjacent=clean.filter(i=>hits.some(j=>dx(i,j)+dy(i,j)===1));
  const aligned=adjacent.filter(i=>hits.some(j=>hits.some(k=>j!==k && touches(j,k) &&
    ((dx(i,j)===0 && dx(j,k)===0) || (dy(i,j)===0 && dy(j,k)===0)))));
  const hunt=clean.filter(i=>((i%SIZE + (i>>3))%2)===0);
  return pick([aligned,adjacent,hunt,clean,free].find(a=>a.length),rng);
}

export function snapshot(game) {
  return {v:1,mode:game.mode,level:game.level,fleets:game.players.map(p=>p.fleet.map(s=>s.slice())),
    marks:game.players.map(p=>p.marks.slice()),
    orders:game.orders.map(o=>[o.kind,o.center,o.vertical])};
}
export function restore(s) {
  if (s?.v!==1 || !MODES.includes(s.mode) || !Array.isArray(s.fleets) || s.fleets.length!==2 ||
      !s.fleets.every(validFleet) || !Array.isArray(s.orders) || s.orders.length>132 ||
      !Array.isArray(s.marks) || s.marks.length!==2 || !s.marks.every(a=>Array.isArray(a) &&
        a.length===64 && a.every(v=>typeof v==='boolean'))) return null;
  if(s.mode==='patrol' && (!Number.isInteger(s.level) || !MISSIONS[s.level]))return null;
  const game=create(s.mode,()=>0,s.level);
  for(const side of [0,1]) game.players[side].fleet=s.fleets[side].map(ship=>ship.slice());
  for(const m of s.orders) {
    if (!Array.isArray(m) || m.length!==3 || typeof m[2]!=='boolean' ||
        !order(game,m[0],m[1],m[2])) return null;
  }
  for(const side of [0,1]) {
    const p=game.players[side];
    p.marks=s.marks[side].map((v,i)=>v && !p.fired[i]);
  }
  return game;
}
