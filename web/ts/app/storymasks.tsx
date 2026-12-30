import {StoryLayers,useStoryLayers} from "./storylayers.js";
import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {MaskKind,MaskPreset,parseMaskPreset} from "./storymaskformat.js";

import {photoAnchor,hasPhotoDetector,PhotoAnchor} from "./mask-anchor.js";
import {drawMask,maskOffset} from "./mask-renderer.js";
import {MaskPicker} from "./mask-picker.js";
import {maskCatalog} from "./mask-art.js";

import {getMaskLook,setMaskLook,maskLookEvent} from "./mask-style.js";

export const storyMasks=[["none","Без маски"],...maskCatalog.map(([id,label])=>[id,label])];

export function StoryMaskEditor({file,onReady}:{file:File;onReady:(file:File|null)=>void}){
 const layers=useStoryLayers(invalidate);
 const canvas=useRef<HTMLCanvasElement>(null),dragging=useRef<number|null>(null);
 const [photo,setPhoto]=useState<HTMLImageElement|null>(null),[error,setError]=useState('');
 const [revision,setRevision]=useState(0),[loadingPreset,setLoadingPreset]=useState(false);
 useEffect(()=>{const changed=()=>{onReady(null);setRevision(n=>n+1)};window.addEventListener(maskLookEvent,changed);return()=>window.removeEventListener(maskLookEvent,changed)},[onReady]);
 const presetRequest=useRef(0);
 useEffect(()=>()=>{presetRequest.current++},[]);
 const [template,setTemplate]=useState('original'),[title,setTitle]=useState('');
 const [brightness,light]=useState(100),[saturation,color]=useState(100),[mirror,flip]=useState(false),[square,crop]=useState(false);
 const [mask,setMask]=useState('none'),[x,setX]=useState(50),[y,setY]=useState(35),[size,setSize]=useState(45),[angle,setAngle]=useState(0);
 useEffect(()=>{let live=true;const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{if(live)setPhoto(img)};img.onerror=()=>{if(live)setError('Не удалось открыть фото. Выберите JPEG, PNG или GIF.')};img.src=url;return()=>{live=false;URL.revokeObjectURL(url)}},[file]);
 useEffect(()=>{
  onReady(null);if(!photo||!canvas.current||loadingPreset)return;
  let live=true;const el=canvas.current,c=el.getContext('2d');if(!c){setError('Редактор фото недоступен в этом браузере.');return}
  const ratio=Math.min(1,1600/Math.max(photo.naturalWidth,photo.naturalHeight));el.width=Math.max(1,Math.round(photo.naturalWidth*ratio));el.height=Math.max(1,Math.round(photo.naturalHeight*ratio));
  if(square)el.width=el.height=Math.min(el.width,el.height);
  const sw=square?Math.min(photo.naturalWidth,photo.naturalHeight):photo.naturalWidth,sh=square?sw:photo.naturalHeight;
  function paint(ctx:CanvasRenderingContext2D,w:number,h:number){
   if(!photo)return;
   ctx.save();ctx.filter='brightness('+brightness+'%) saturate('+saturation+'%)';
   if(mirror){ctx.translate(w,0);ctx.scale(-1,1)}
   ctx.drawImage(photo,(photo.naturalWidth-sw)/2,(photo.naturalHeight-sh)/2,sw,sh,0,0,w,h);ctx.restore();
  }
  c.fillStyle='#fff';c.fillRect(0,0,el.width,el.height);paint(c,el.width,el.height);
  if(template!=='original'){
   const w=el.width,h=el.height,unit=Math.min(w,h);
   const sunset=template==='sunset',instant=template==='print';
   const tint=c.createLinearGradient(0,0,0,h);
   tint.addColorStop(0,sunset?'#f75f333f':'#003b6540');tint.addColorStop(.48,'#00000000');tint.addColorStop(1,sunset?'#521128e0':'#091932e0');
   c.fillStyle=instant?'#fff9ef':tint;
   if(instant){c.fillRect(0,0,w,h);c.save();c.translate(unit*.035,unit*.035);paint(c,w-unit*.07,h-unit*.21);c.restore()}
   else c.fillRect(0,0,w,h);
   c.fillStyle=instant?'#172e4c':'#fff';c.textAlign='center';c.textBaseline='middle';
   c.font='bold '+Math.max(1,Math.round(unit*.058))+'px system-ui';
   c.fillText(title.trim()||(instant?'Мой день':sunset?'Золотой час':'На связи'),w/2,h-unit*.09,w*.88);
  }
  if(!layers.items.length&&mask==='none'&&template==='original'&&!mirror&&!square&&brightness===100&&saturation===100){onReady(file);return}
  c.save();c.translate(el.width*x/100,el.height*y/100);c.rotate(angle*Math.PI/180);const scale=el.width*size/100;c.scale(scale,scale);drawMask(c,mask);c.restore();
  if(layers.items.length)layers.paint?.(c,layers.items);
  el.toBlob(blob=>{if(!live)return;if(blob)onReady(new File([blob],'story-mask.jpg',{type:'image/jpeg'}));else setError('Не удалось подготовить фото. Попробуйте выбрать его заново.')},'image/jpeg',.92);
  return()=>{live=false};
 },[photo,mask,x,y,size,angle,file,revision,loadingPreset,template,title,brightness,saturation,mirror,square,layers.items]);
 function invalidate(){onReady(null);setRevision(v=>v+1)}
 function move(e:PointerEvent){
  const r=canvas.current!.getBoundingClientRect();
  const limit=(value:number)=>Math.max(0,Math.min(100,Math.round(value*100)));
  const x=limit((e.clientX-r.left)/r.width),y=limit((e.clientY-r.top)/r.height);
  if(layers.current){layers.edit({x,y});return}
  detachAnchor();invalidate();setX(x);setY(y);
 }
 function adjust(set:(n:number)=>void,value:string){detachAnchor();invalidate();set(Number(value))}
 const [locating,locate]=useState(false),[hint,explain]=useState("");
 const detector=useRef<AbortController|null>(null);
 const anchor=useRef<{image:HTMLImageElement;point:PhotoAnchor}|null>(null);
 useEffect(()=>{
  locate(false);explain("");
  return()=>{detector.current?.abort();detector.current=null}
 },[photo,mirror,square,mask,template]);
 const aligned=useRef(false);
 function detachAnchor(){
  aligned.current=false;
  detector.current?.abort();
  detector.current=null;
  locate(false);explain("");
 }
 function align(photo:HTMLImageElement,point:PhotoAnchor,kind:string){
   const w=photo.naturalWidth,h=photo.naturalHeight,sw=square?Math.min(w,h):w,sh=square?sw:h;
   const offset=maskOffset(kind);
   const px=(point.x*w-Math.sin(point.angle)*offset*point.w*w-(w-sw)/2)/sw;
   const py=(point.y*h+Math.cos(point.angle)*offset*point.w*w-(h-sh)/2)/sh;
   const frame=template==="print",unit=Math.min(sw,sh);
   const sx=frame ? 0.035*unit:0,sy=frame ? 0.035*unit:0;
   const clamp=(n:number)=>Math.max(0,Math.min(100,Math.round(n)));
   invalidate();setX(clamp(100*(sx+(mirror?1-px:px)*(sw-2*sx))/sw));
   setY(clamp(100*(sy+py*(sh-(frame ? 0.21*unit:0)))/sh));
   setSize(Math.max(15,clamp(100*point.w*w/sw*(1-2*sx/sw))));
   setAngle(Math.round((mirror?-1:1)*point.angle*180/Math.PI));
 }
 function selectMask(id:string){
  layers.select(null);
  if(aligned.current&&photo&&anchor.current?.image===photo&&id!=="none")align(photo,anchor.current.point,id);
  else invalidate();
  setMask(id);
 }
 async function positionOnFace(){
  if(!photo||locating)return;
  const request=new AbortController();
  detector.current=request;
  locate(true);explain("");
  try{
   const point=anchor.current?.image===photo?anchor.current.point:await photoAnchor(photo,request.signal);
   if(request.signal.aborted)return;
   if(!point){explain("Лицо не найдено. Перетащите маску вручную.");return}
   anchor.current={image:photo,point};
   aligned.current=true;
   align(photo,point,mask);
   explain("Маска установлена. Положение можно поправить.");
  }catch{if(!request.signal.aborted)explain("Автоподбор недоступен. Перетащите маску вручную.")}
  finally{if(detector.current===request){detector.current=null;locate(false)}}
 }
 function savePreset(){
  const preset:MaskPreset={format:'socialnet.story-mask',version:1,effects:mask==='none'?[]:[{kind:mask as MaskKind,anchor:'image',x,y,size,rotation:angle,look:getMaskLook()}]};
  const url=URL.createObjectURL(new Blob([JSON.stringify(preset,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='socialnet-mask.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function loadPreset(file:File){detachAnchor();const request=++presetRequest.current;onReady(null);setLoadingPreset(true);try{if(file.size>16384)throw new Error("Файл настроек слишком большой (максимум 16 КБ).");const text=await file.text();if(request!==presetRequest.current)return;const preset=parseMaskPreset(text),e=preset.effects[0];invalidate();setMaskLook(e?.look??"volume");setMask(e?.kind??"none");setX(e?.x??50);setY(e?.y??35);setSize(e?.size??45);setAngle(e?.rotation??0);setError("")}catch(e){if(request===presetRequest.current)setError(e instanceof Error?e.message:"Не удалось открыть настройки маски.")}finally{if(request===presetRequest.current)setLoadingPreset(false)}}
 return <section class="story-mask-editor" aria-label="Маски для истории">
  <div class="story-mask-preview"><canvas ref={canvas} aria-label="Предпросмотр фотографии с маской" style={{touchAction:!layers.current&&mask==='none'?'auto':'none'}} onPointerDown={e=>{if(!layers.current&&mask==='none')return;dragging.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);move(e)}} onPointerMove={e=>{if(dragging.current===e.pointerId)move(e)}} onPointerUp={()=>{dragging.current=null}} onPointerCancel={()=>{dragging.current=null}}/>{!photo&&!error&&<p role="status">Открываем фото…</p>}</div>
  <StoryLayers model={layers}/>
  <MaskPicker value={mask} mode="photo" select={selectMask}/>
  {mask!=='none'&&<><p class="hint">Перетащите маску на лицо или настройте положение ползунками.</p>
   {hasPhotoDetector()&&<button class="mask-locate" type="button" disabled={locating||!photo} onClick={()=>void positionOnFace()}>{locating?"Ищем лицо…":"На лицо · на этом устройстве"}</button>}
   {hint&&<p role="status">{hint}</p>}<div class="story-mask-controls">
   <label>Размер маски<input type="range" min="15" max="100" value={size} onInput={e=>adjust(setSize,e.currentTarget.value)}/></label>
   <label>Поворот маски<input type="range" min="-180" max="180" value={angle} onInput={e=>adjust(setAngle,e.currentTarget.value)}/></label>
   <label>По горизонтали<input type="range" min="0" max="100" value={x} onInput={e=>adjust(setX,e.currentTarget.value)}/></label>
   <label>По вертикали<input type="range" min="0" max="100" value={y} onInput={e=>adjust(setY,e.currentTarget.value)}/></label>
  </div><button type="button" class="ghost" onClick={()=>{detachAnchor();invalidate();setX(50);setY(35);setSize(45);setAngle(0)}}>Сбросить положение</button><p class="hint">Маска сохранится на фото.{file.type==='image/gif'?' GIF будет опубликован как неподвижное изображение.':''}</p></>}
  <details><summary>Свет, цвет и кадрирование</summary><div class="story-mask-controls">
   {photo&&canvas.current&&"filter" in (canvas.current.getContext("2d")??{})&&<>
    <label>Яркость · {brightness}%<input type="range" min="50" max="160" value={brightness} onInput={e=>adjust(light,e.currentTarget.value)}/></label>
    <label>Насыщенность · {saturation}%<input type="range" min="0" max="200" value={saturation} onInput={e=>adjust(color,e.currentTarget.value)}/></label>
   </>}
   <label><input type="checkbox" checked={square} onChange={()=>{invalidate();crop(!square)}}/> Квадрат по центру</label>
   <label><input type="checkbox" checked={mirror} onChange={()=>{invalidate();flip(!mirror)}}/> Отразить по горизонтали</label>
   <button type="button" class="ghost" onClick={()=>{invalidate();light(100);color(100);flip(false);crop(false)}}>Сбросить коррекцию</button>
  </div></details>
  <h3>Шаблоны</h3><div class="story-template-options" style={{display:"flex",flexWrap:"wrap",gap:"6px"}}>{[["original","Оригинал"],["print","Фотокарточка"],["sunset","Закат"],["night","Ночь"]].map(([id,label])=><button type="button" aria-pressed={template===id} onClick={()=>{invalidate();setTemplate(id)}}>{label}</button>)}</div>
  {template!=="original"&&<label>Текст на фото<input type="text" maxLength={64} value={title} onInput={e=>{invalidate();setTitle(e.currentTarget.value)}}/>{file.type==="image/gif"&&<small>Шаблон сохраняет один кадр GIF.</small>}</label>}
  <details class="story-mask-presets"><summary>Настройки маски</summary><p class="hint">Сохраните положение маски и примените его к другой фотографии. Фото в файл настроек не входит.</p><button type="button" class="ghost" onClick={savePreset}>Скачать настройки маски</button><label>Загрузить настройки маски<input type="file" accept="application/json,.json" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void loadPreset(f)}}/></label></details>
  {error&&<p role="alert">{error}</p>}
 </section>;
}
