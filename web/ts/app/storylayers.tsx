import {h} from "../vendor/preact/index.js";
import {useRef,useState} from "../vendor/preact/hooks.js";
import type {Decoration,paintLayers} from "../vendor/creator/art.js";
import {artModule} from "./creator-modules.js";
import {MotionList} from "./creator-surfaces.js";

type Layers={items:Decoration[];selected:number|null;paint?:typeof paintLayers};
export function useStoryLayers(reset:()=>void){
  const [state,set]=useState<Layers>({items:[],selected:null});
  const {items,selected,paint}=state;
  const current=items.find(item=>item.id===selected);
  function change(next:Layers){reset();set(next)}
  function edit(patch:Partial<Decoration>){
    change({...state,items:items.map(item=>item===current?{...item,...patch}:item)});
  }
  return {items,paint,current,change,edit,select:(id:number|null)=>set({...state,selected:id})};
}

const stickers=["🍊","💚","⭐","🌸","✨","🔥"];
const limit=8;
const maxSide=2048;
const stickerSizeError="Стикер должен быть не больше 2048 × 2048.";

// Read dimensions before handing a compressed sticker to the image decoder.
// This is a size preflight, not a substitute for decoding the actual image.
function stickerSize(data:DataView,mime:string){
  const end=data.byteLength;
  if(mime==="image/png"){
    if(end<33||data.getUint32(0)!==0x89504e47||data.getUint32(4)!==0x0d0a1a0a||
       data.getUint32(8)!==13||data.getUint32(12)!==0x49484452)return;
    return {width:data.getUint32(16),height:data.getUint32(20)};
  }
  if(mime!=="image/jpeg"||end<4||data.getUint16(0)!==0xffd8)return;
  // Skip JPEG metadata using segment lengths, stopping at the first frame.
  let pos=2;
  while(pos<end){
    if(data.getUint8(pos++)!==0xff)return;
    while(pos<end&&data.getUint8(pos)===0xff)pos++;
    if(pos+3>end)return;
    const marker=data.getUint8(pos++);
    if(marker===0xda||marker===0xd9)return;
    const length=data.getUint16(pos);
    if(length<2||pos+length>end)return;
    if(marker>=0xc0&&marker<=0xcf&&marker!==0xc4&&marker!==0xc8&&marker!==0xcc){
      if(length<8)return;
      return {width:data.getUint16(pos+5),height:data.getUint16(pos+3)};
    }
    pos+=length;
  }
  return;
}

export function StoryLayers({model}:{model:ReturnType<typeof useStoryLayers>}){
  const {items,current,edit,change,select,paint}=model;
  const next=useRef(1);
  const [draft,write]=useState(""),[busy,wait]=useState(false),[error,fail]=useState("");
  async function add(label:string,file?:File) {
    if(busy||!label.trim()||items.length>=limit)return;
    fail("");wait(true);
    try{
      let image:HTMLImageElement|undefined;
      if(file){
        if(!["image/png","image/jpeg"].includes(file.type)||!file.size||file.size>2*1024*1024){
          fail("Выберите PNG или JPEG до 2 МБ.");return;
        }
        const size=stickerSize(new DataView(await file.arrayBuffer()),file.type);
        if(!size?.width||!size.height){fail("Проверьте формат файла. Нужен PNG или JPEG.");return}
        if(size.width>maxSide||size.height>maxSide){fail(stickerSizeError);return}
        const url=URL.createObjectURL(file);
        try{
          image=new Image();image.src=url;await image.decode();
          if(image.naturalWidth>maxSide||image.naturalHeight>maxSide){fail(stickerSizeError);return}
        }finally{URL.revokeObjectURL(url)}
      }
      const draw=paint??(await artModule()).paintLayers;
      const id=next.current++;
      const item={id,label:label.trim(),image,x:50,y:35+(items.length%4)*12,
        size:image?32:stickers.includes(label)?20:9,color:"#ffffff",angle:0};
      change({items:[...items,item],selected:id,paint:draw});
      if(!file&&label===draft)write("");
    }catch{fail("Не удалось добавить слой. Проверьте файл и подключение.")}
    finally{wait(false)}
  }
  return <details class="story-layers" onToggle={e=>{if(!e.currentTarget.open)select(null)}}>
    <summary>Текст и стикеры{items.length?` · ${items.length}`:""}</summary>
    <fieldset disabled={busy}>
      <div class="creator-line">
        <input aria-label="Новая надпись" placeholder="Ваша надпись" value={draft} maxLength={64}
          onInput={e=>write(e.currentTarget.value)}
          onKeyDown={e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();void add(draft)}}}/>
        <button type="button" disabled={items.length>=limit||!draft.trim()} onClick={()=>void add(draft)}>Добавить текст</button>
      </div>
      <div class="creator-line">{stickers.map(emoji=><button class="layer-emoji" type="button" key={emoji}
        aria-label={"Стикер "+emoji} disabled={items.length>=limit} onClick={()=>void add(emoji)}>{emoji}</button>)}</div>
      <label>Свой стикер · PNG или JPEG до 2 МБ
        <input aria-label="Свой стикер" type="file" accept="image/png,image/jpeg" disabled={items.length>=limit}
          onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void add("Стикер "+next.current,file)}}/>
      </label>
      {items.length>=limit&&<small>На фото можно разместить до {limit} слоёв.</small>}
      {busy&&<small role="status">Готовим слой…</small>}
      {error&&<p role="alert">{error}</p>}
      {items.length>0&&<MotionList as="div" class="creator-line">{items.map(item=>
        <button type="button" key={item.id} aria-pressed={item===current}
          onClick={()=>select(item===current?null:item.id)}>{item.label}</button>)}</MotionList>}
      {current&&<div class="layer-tools">
        <small>Перетащите слой на фото или настройте ползунками. Нажмите на выбранный слой ещё раз, чтобы двигать маску.</small>
        {!current.image&&<div class="creator-line">
          <input aria-label="Текст слоя" maxLength={64} value={current.label} onInput={e=>edit({label:e.currentTarget.value})}/>
          <input aria-label="Цвет текста" type="color" value={current.color} onInput={e=>edit({color:e.currentTarget.value})}/>
        </div>}
        <div class="layer-sliders">
          {([["size","Размер слоя",3,75],["angle","Поворот слоя",-180,180],["x","Слой по горизонтали",0,100],["y","Слой по вертикали",0,100]] as const)
            .map(([key,title,min,max])=><label key={key}>{title}<input type="range" min={min} max={max} value={current[key]} onInput={e=>edit({[key]:+e.currentTarget.value})}/></label>)}
        </div>
        <div class="creator-line">
          <button type="button" disabled={items.at(-1)===current} onClick={()=>change({items:[...items.filter(item=>item!==current),current],paint,selected:current.id})}>На передний план</button>
          <button type="button" onClick={()=>change({items:items.filter(item=>item!==current),paint,selected:null})}>Удалить слой</button>
        </div>
      </div>}
    </fieldset>
  </details>;
}
