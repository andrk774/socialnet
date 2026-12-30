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
        if(!["image/png","image/jpeg"].includes(file.type)||file.size>2*1024*1024){
          fail("Выберите PNG или JPEG до 2 МБ.");return;
        }
        const url=URL.createObjectURL(file);
        try{
          image=new Image();image.src=url;await image.decode();
          if(image.naturalWidth>2048||image.naturalHeight>2048){fail("Стикер должен быть не больше 2048 × 2048.");return}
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
