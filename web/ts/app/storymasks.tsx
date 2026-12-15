import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {MaskKind,MaskPreset,parseMaskPreset} from "./storymaskformat.js";

export const storyMasks=[['none','Без маски'],['glasses','Очки'],['cat','Кошачьи ушки'],['crown','Корона'],['hearts','Сердечки']];

// The same canvas is previewed and exported, so the published mask cannot drift.
function drawMask(c:CanvasRenderingContext2D,kind:string){
 c.lineWidth=0.035;c.lineJoin='round';c.lineCap='round';
 if(kind==='glasses'){
  c.fillStyle='#15243b';c.strokeStyle='#ffd36a';
  for(const x of [-.48,.07]){c.beginPath();c.roundRect(x,-.13,.41,.27,.07);c.fill();c.stroke()}
  c.beginPath();c.moveTo(-.07,-.03);c.quadraticCurveTo(0,-.09,.07,-.03);c.moveTo(-.48,-.08);c.lineTo(-.6,-.15);c.moveTo(.48,-.08);c.lineTo(.6,-.15);c.stroke();
  c.strokeStyle='#ffffff70';for(const x of [-.38,.17]){c.beginPath();c.moveTo(x,-.06);c.lineTo(x+.13,.04);c.stroke()}
 }else if(kind==='cat'){
  for(const s of [-1,1]){c.save();c.scale(s,1);c.fillStyle='#342d43';c.strokeStyle='#fff';c.beginPath();c.moveTo(.12,.12);c.lineTo(.29,-.43);c.quadraticCurveTo(.5,-.28,.52,.16);c.closePath();c.fill();c.stroke();c.fillStyle='#f5a5bd';c.beginPath();c.moveTo(.23,.05);c.lineTo(.31,-.26);c.lineTo(.43,.08);c.fill();c.restore()}
 }else if(kind==='crown'){
  c.fillStyle='#ffd45b';c.strokeStyle='#9d5e16';c.beginPath();c.moveTo(-.5,-.23);c.lineTo(-.26,-.05);c.lineTo(0,-.39);c.lineTo(.26,-.05);c.lineTo(.5,-.23);c.lineTo(.39,.22);c.lineTo(-.39,.22);c.closePath();c.fill();c.stroke();
  c.fillStyle='#dd4779';for(const x of [-.23,0,.23]){c.beginPath();c.ellipse(x,.08,.035,.05,0,0,Math.PI*2);c.fill()}
 }else if(kind==='hearts'){
  for(const [x,y,s] of [[-.38,-.1,.27],[0,-.26,.32],[.38,-.1,.27]]){c.save();c.translate(x,y);c.scale(s,s);c.fillStyle='#f05285';c.strokeStyle='#fff';c.lineWidth=.06;c.beginPath();c.moveTo(0,.4);c.bezierCurveTo(-1,-.2,-.5,-.85,0,-.4);c.bezierCurveTo(.5,-.85,1,-.2,0,.4);c.fill();c.stroke();c.restore()}
 }
}

export function StoryMaskEditor({file,onReady}:{file:File;onReady:(file:File|null)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),dragging=useRef<number|null>(null);
 const [photo,setPhoto]=useState<HTMLImageElement|null>(null),[error,setError]=useState('');
 const [revision,setRevision]=useState(0),[loadingPreset,setLoadingPreset]=useState(false);
 const presetRequest=useRef(0);
 useEffect(()=>()=>{presetRequest.current++},[]);
 const [template,setTemplate]=useState('original'),[title,setTitle]=useState('');
 const [mask,setMask]=useState('none'),[x,setX]=useState(50),[y,setY]=useState(35),[size,setSize]=useState(45),[angle,setAngle]=useState(0);
 useEffect(()=>{let live=true;const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{if(live)setPhoto(img)};img.onerror=()=>{if(live)setError('Не удалось открыть фото. Выберите JPEG, PNG или GIF.')};img.src=url;return()=>{live=false;URL.revokeObjectURL(url)}},[file]);
 useEffect(()=>{
  onReady(null);if(!photo||!canvas.current||loadingPreset)return;
  let live=true;const el=canvas.current,c=el.getContext('2d');if(!c){setError('Редактор фото недоступен в этом браузере.');return}
  const ratio=Math.min(1,1600/Math.max(photo.naturalWidth,photo.naturalHeight));el.width=Math.max(1,Math.round(photo.naturalWidth*ratio));el.height=Math.max(1,Math.round(photo.naturalHeight*ratio));
  c.fillStyle='#fff';c.fillRect(0,0,el.width,el.height);c.drawImage(photo,0,0,el.width,el.height);
  if(template!=='original'){
   const w=el.width,h=el.height,unit=Math.min(w,h);
   const sunset=template==='sunset',instant=template==='print';
   const tint=c.createLinearGradient(0,0,0,h);
   tint.addColorStop(0,sunset?'#f75f333f':'#003b6540');tint.addColorStop(.48,'#00000000');tint.addColorStop(1,sunset?'#521128e0':'#091932e0');
   c.fillStyle=instant?'#fff9ef':tint;
   if(instant){c.fillRect(0,0,w,h);c.drawImage(photo,unit*.035,unit*.035,w-unit*.07,h-unit*.21)}
   else c.fillRect(0,0,w,h);
   c.fillStyle=instant?'#172e4c':'#fff';c.textAlign='center';c.textBaseline='middle';
   c.font='bold '+Math.max(1,Math.round(unit*.058))+'px system-ui';
   c.fillText(title.trim()||(instant?'Мой день':sunset?'Золотой час':'На связи'),w/2,h-unit*.09,w*.88);
  }
  if(mask==='none'&&template==='original'){onReady(file);return}
  c.save();c.translate(el.width*x/100,el.height*y/100);c.rotate(angle*Math.PI/180);const scale=el.width*size/100;c.scale(scale,scale);drawMask(c,mask);c.restore();
  el.toBlob(blob=>{if(!live)return;if(blob)onReady(new File([blob],'story-mask.jpg',{type:'image/jpeg'}));else setError('Не удалось подготовить фото. Попробуйте выбрать его заново.')},'image/jpeg',.92);
  return()=>{live=false};
 },[photo,mask,x,y,size,angle,file,revision,loadingPreset,template,title]);
 function invalidate(){onReady(null);setRevision(v=>v+1)}
 function move(e:PointerEvent){const r=canvas.current!.getBoundingClientRect();invalidate();setX(Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100)));setY(Math.max(0,Math.min(100,(e.clientY-r.top)/r.height*100)))}
 function adjust(set:(n:number)=>void,value:string){invalidate();set(Number(value))}
 function savePreset(){
  const preset:MaskPreset={format:'socialnet.story-mask',version:1,effects:mask==='none'?[]:[{kind:mask as MaskKind,anchor:'image',x,y,size,rotation:angle}]};
  const url=URL.createObjectURL(new Blob([JSON.stringify(preset,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='socialnet-mask.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function loadPreset(file:File){const request=++presetRequest.current;onReady(null);setLoadingPreset(true);try{if(file.size>16384)throw new Error("Файл настроек слишком большой (максимум 16 КБ).");const text=await file.text();if(request!==presetRequest.current)return;const preset=parseMaskPreset(text),e=preset.effects[0];invalidate();setMask(e?.kind??"none");setX(e?.x??50);setY(e?.y??35);setSize(e?.size??45);setAngle(e?.rotation??0);setError("")}catch(e){if(request===presetRequest.current)setError(e instanceof Error?e.message:"Не удалось открыть настройки маски.")}finally{if(request===presetRequest.current)setLoadingPreset(false)}}
 return <section class="story-mask-editor" aria-label="Маски для истории">
  <div class="story-mask-preview"><canvas ref={canvas} aria-label="Предпросмотр фотографии с маской" style={{touchAction:mask==='none'?'auto':'none'}} onPointerDown={e=>{if(mask==='none')return;dragging.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);move(e)}} onPointerMove={e=>{if(dragging.current===e.pointerId)move(e)}} onPointerUp={()=>{dragging.current=null}} onPointerCancel={()=>{dragging.current=null}}/>{!photo&&!error&&<p role="status">Открываем фото…</p>}</div>
  <h3>Шаблоны</h3><div class="story-template-options" style={{display:"flex",flexWrap:"wrap",gap:"6px"}}>{[["original","Оригинал"],["print","Фотокарточка"],["sunset","Закат"],["night","Ночь"]].map(([id,label])=><button type="button" aria-pressed={template===id} onClick={()=>{invalidate();setTemplate(id)}}>{label}</button>)}</div>
  {template!=="original"&&<label>Текст на фото<input type="text" maxLength={64} value={title} onInput={e=>{invalidate();setTitle(e.currentTarget.value)}}/>{file.type==="image/gif"&&<small>Шаблон сохраняет один кадр GIF.</small>}</label>}
  <h3>Маски</h3><div class="story-mask-options">{storyMasks.map(([id,label])=><button key={id} type="button" aria-pressed={mask===id} onClick={()=>{invalidate();setMask(id)}}>{label}</button>)}</div>
  {mask!=='none'&&<><p class="hint">Перетащите маску на лицо или настройте положение ползунками.</p><div class="story-mask-controls">
   <label>Размер маски<input type="range" min="15" max="100" value={size} onInput={e=>adjust(setSize,e.currentTarget.value)}/></label>
   <label>Поворот маски<input type="range" min="-180" max="180" value={angle} onInput={e=>adjust(setAngle,e.currentTarget.value)}/></label>
   <label>По горизонтали<input type="range" min="0" max="100" value={x} onInput={e=>adjust(setX,e.currentTarget.value)}/></label>
   <label>По вертикали<input type="range" min="0" max="100" value={y} onInput={e=>adjust(setY,e.currentTarget.value)}/></label>
  </div><button type="button" class="ghost" onClick={()=>{invalidate();setX(50);setY(35);setSize(45);setAngle(0)}}>Сбросить положение</button><p class="hint">Маска сохранится на фото.{file.type==='image/gif'?' GIF будет опубликован как неподвижное изображение.':''}</p></>}
  <details class="story-mask-presets"><summary>Настройки маски</summary><p class="hint">Сохраните положение маски и примените его к другой фотографии. Фото в файл настроек не входит.</p><button type="button" class="ghost" onClick={savePreset}>Скачать настройки маски</button><label>Загрузить настройки маски<input type="file" accept="application/json,.json" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void loadPreset(f)}}/></label></details>
  {error&&<p role="alert">{error}</p>}
 </section>;
}
