import { h } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import * as L from "../vendor/leaflet/leaflet-src.esm.js";
import { ContentLocation } from "./api.js";
import { loadMapConfig } from "./routes.js";
import { ErrorLine } from "./ui.js";
import { Icon } from "./shellparts.js";

export function LocationLink({place}:{place:ContentLocation}) {
  return <a class="geo-location-link" href={`/search/geo?lat=${place.lat}&lon=${place.lon}`}><Icon name="map"/>{place.name || `${place.lat.toFixed(4)}, ${place.lon.toFixed(4)}`}</a>;
}
export function GeoMap({point,radius=0,markers=[],onPick}:{point:ContentLocation|null;radius?:number;markers?:ContentLocation[];onPick:(p:ContentLocation)=>void}) {
  const box=useRef<HTMLDivElement>(null),map=useRef<L.LeafletMap|null>(null),layers=useRef<L.LayerGroup|null>(null);
  const callback=useRef(onPick);callback.current=onPick;
  const [ready,setReady]=useState(false),[error,setError]=useState<unknown>(null),[disabled,setDisabled]=useState(false);
  useEffect(()=>{
    let active=true;let instance:L.LeafletMap|null=null;let observer:ResizeObserver|undefined;
    void loadMapConfig().then(cfg=>{
      if(!active||!box.current)return;
      if(!cfg.enabled){setDisabled(true);return;}
      instance=L.map(box.current,{scrollWheelZoom:false,maxZoom:cfg.max_zoom});map.current=instance;
      instance.attributionControl.setPrefix(false);
      const two=!!cfg.twogis_tiles&&(cfg.default_provider==="2gis"||cfg.osm_enabled===false);
      const attribution=two?"© 2ГИС":cfg.attribution;
      L.tileLayer(two?cfg.twogis_tiles!:cfg.tiles,{maxZoom:cfg.max_zoom,attribution:attribution.replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`)}).addTo(instance);
      layers.current=L.layerGroup().addTo(instance);instance.setView([55,40],4);
      instance.on("click",e=>callback.current({lat:+e.latlng.lat.toFixed(6),lon:+(((e.latlng.lng+180)%360+360)%360-180).toFixed(6),name:""}));
      observer=new ResizeObserver(()=>instance?.invalidateSize());observer.observe(box.current);setReady(true);
    }).catch(e=>{if(active)setError(e)});
    return()=>{active=false;observer?.disconnect();instance?.remove();map.current=null;layers.current=null;};
  },[]);
  useEffect(()=>{
    if(!ready||!map.current||!point)return;
    map.current.setView([point.lat,point.lon],radius?Math.max(4,Math.min(16,Math.floor(Math.log2(20000000/radius)))):13);
  },[ready,point?.lat,point?.lon,radius]);
  useEffect(()=>{
    const group=layers.current;if(!ready||!group)return;group.clearLayers();
    if(point){
      if(radius)L.circle([point.lat,point.lon],{radius,color:"#2878dc",weight:1,fillOpacity:.09,interactive:false}).addTo(group);
      L.circleMarker([point.lat,point.lon],{radius:8,color:"#fff",weight:3,fillColor:"#2878dc",fillOpacity:1,interactive:false}).addTo(group);
    }
    markers.forEach((p,i)=>{const label=document.createElement("span");label.textContent=`${i+1}. ${p.name||"Найденный материал"}`;
      L.circleMarker([p.lat,p.lon],{radius:6,color:"#fff",weight:2,fillColor:"#168979",fillOpacity:1}).addTo(group).bindTooltip(label);
    });
  },[ready,point,radius,markers]);
  return <div class="geo-map-wrap"><div class="geo-map" ref={box} aria-label="Карта выбора места"/><ErrorLine error={error}/><span class="geo-map-hint">{disabled?"Карта отключена. Место можно задать координатами.":"Нажмите на карту, чтобы выбрать точку"}</span></div>;
}

export function CoordinateFields({point,onChange}:{point:ContentLocation|null;onChange:(p:ContentLocation)=>void}) {
  const [lat,setLat]=useState(point?String(point.lat):""),[lon,setLon]=useState(point?String(point.lon):"");
  const emitted=useRef<ContentLocation|null>(null);
  useLayoutEffect(()=>{
    if(point&&emitted.current?.lat===point.lat&&emitted.current?.lon===point.lon)return;
    setLat(point?String(point.lat):"");setLon(point?String(point.lon):"");
  },[point?.lat,point?.lon]);
  function apply(a:string,b:string){
    const x=Number(a),y=Number(b);
    if(a.trim()&&b.trim()&&Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=90&&Math.abs(y)<=180){
      const value={lat:x,lon:y,name:point?.name??""};emitted.current=value;onChange(value);
    }
  }
  return <div class="geo-coordinates"><label>Широта<input type="number" step="any" min="-90" max="90" value={lat} placeholder="55.7558" onInput={e=>setLat(e.currentTarget.value)} onBlur={()=>apply(lat,lon)}/></label><label>Долгота<input type="number" step="any" min="-180" max="180" value={lon} placeholder="37.6173" onInput={e=>setLon(e.currentTarget.value)} onBlur={()=>apply(lat,lon)}/></label></div>;
}
export function LocateButton({onLocate}:{onLocate:(p:ContentLocation)=>void}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);const mounted=useRef(true);
  useEffect(()=>()=>{mounted.current=false},[]);
  return <div><button type="button" class="ghost geo-locate" disabled={busy} onClick={()=>{
    setError(null);if(!navigator.geolocation){setError("Геолокация недоступна. Выберите точку на карте.");return}
    setBusy(true);navigator.geolocation.getCurrentPosition(p=>{if(mounted.current){setBusy(false);onLocate({lat:+p.coords.latitude.toFixed(6),lon:+p.coords.longitude.toFixed(6),name:""})}},()=>{if(mounted.current){setBusy(false);setError("Не удалось определить место. Выберите его на карте или введите координаты.")}},{timeout:10000,maximumAge:60000});
  }}><Icon name="map"/>{busy?"Определяем место…":"Моё местоположение"}</button>{error&&<p class="error" role="alert">{error}</p>}</div>;
}
export function LocationPicker({initial,hint,onClose,onSave}:{initial?:ContentLocation|null;hint:string;onClose:()=>void;onSave:(p:ContentLocation|null)=>Promise<void>}) {
  const dialog=useRef<HTMLDialogElement>(null),[point,setPoint]=useState(initial??null),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  useEffect(()=>{const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>previous?.focus()},[]);
  async function save(value:ContentLocation|null){setBusy(true);setError(null);try{await onSave(value)}catch(e){setError(e)}finally{setBusy(false)}}
  return <dialog class="geo-picker" ref={dialog} aria-label="Место на карте" onClose={onClose} onCancel={e=>{if(busy)e.preventDefault()}} onKeyDown={e=>e.stopPropagation()}>
    <header><div><small>МЕСТО НА КАРТЕ</small><h2>Где это было?</h2></div><button type="button" class="icon-btn" disabled={busy} aria-label="Закрыть выбор места" onClick={onClose}>×</button></header>
    <GeoMap point={point} onPick={setPoint}/><div class="geo-picker-fields"><LocateButton onLocate={setPoint}/><CoordinateFields point={point} onChange={setPoint}/>
    <label>Название места<input maxLength={160} disabled={!point} value={point?.name??""} placeholder="Например, парк у озера" onInput={e=>point&&setPoint({...point,name:e.currentTarget.value})}/></label><p class="muted">{hint}</p><ErrorLine error={error}/></div>
    <footer>{initial&&<button type="button" class="ghost" disabled={busy} onClick={()=>void save(null)}>Убрать место</button>}<button type="button" class="primary" disabled={!point||busy} onClick={()=>{const invalid=dialog.current?.querySelector<HTMLInputElement>('input:invalid');if(invalid){invalid.reportValidity();return}void save(point)}}>{busy?"Сохраняем…":"Сохранить место"}</button></footer>
  </dialog>;
}
