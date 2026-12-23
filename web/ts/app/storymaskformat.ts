// socialnet's own preset format. Third-party mask.json packages are not compatible.
import {maskCatalog} from "./mask-art.js";
import {MaskLook,validMaskLook} from "./mask-style.js";
export const maskKinds=maskCatalog.map(([id])=>id);
export type MaskKind=typeof maskKinds[number];
export interface MaskEffect {kind:MaskKind;anchor:'image';x:number;y:number;size:number;rotation:number;look?:MaskLook}
export interface MaskPreset {format:'socialnet.story-mask';version:1;effects:MaskEffect[]}
export function parseMaskPreset(text:string):MaskPreset {
 if(text.length>16384)throw new Error('Файл настроек слишком большой (максимум 16 КБ).');
 let v:unknown;try{v=JSON.parse(text)}catch{throw new Error('Некорректный JSON в файле маски.')}
 const fail=()=>{throw new Error('Нужен формат socialnet.story-mask версии 1: одна маска или пустой список эффектов.')};
 if(!v||typeof v!=='object')return fail();const p=v as Record<string,unknown>;
 if(p.format!=='socialnet.story-mask'||p.version!==1||!Array.isArray(p.effects)||p.effects.length>1)return fail();
 const effects:MaskEffect[]=p.effects.map((raw:unknown)=>{
  if(!raw||typeof raw!=='object')return fail();const e=raw as Record<string,unknown>;
  if(!maskKinds.includes(e.kind as MaskKind)||e.anchor!=='image')return fail();
  for(const [key,min,max] of [['x',0,100],['y',0,100],['size',15,100],['rotation',-180,180]] as const){const n=e[key];if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)throw new Error(`Недопустимый параметр маски: ${key}.`)}
  if(e.look!==undefined&&!validMaskLook(e.look))return fail();
  return {...(e.look===undefined?{}:{look:e.look as MaskLook}),kind:e.kind as MaskKind,anchor:'image',x:e.x as number,y:e.y as number,size:e.size as number,rotation:e.rotation as number};
 });
 return {format:'socialnet.story-mask',version:1,effects};
}
