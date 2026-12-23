import { activeAnimations } from "./api.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import type { LoaderStyle, TransferNotice } from "./api.js";
import { useLocale } from "./i18n.js";
import { useMe } from "./session.js";

export function Loader({style="ring",percent=null}:{style?:LoaderStyle;percent?:number|null}) {
  if(style==="off")return null;
  const known=percent!==null;
  return <span aria-hidden="true" class={`sn-load${known?" is-measured":""}`} data-style={style}
    style={known?{"--loaded":percent+"%"}:undefined}>
    <i/><i/><i/><i/><i/>
  </span>;
}

export function TransferMeter({percent,style}:{percent:number|null;style?:LoaderStyle}) {
  const en=useLocale()==="en";
  return <span class="sn-transfer-meter" role="progressbar" aria-label={en?"Download":"Скачивание"}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent??undefined}>
    <Loader style={style} percent={percent}/>
    <span>{percent===null?(en?"Downloading…":"Скачивание…"):percent+"%"}</span>
  </span>;
}

export function MediaTransfer({percent}:{percent:number|null}) {
  const style=activeAnimations(useMe()).download;
  return <div class="mango-transfer"><TransferMeter percent={percent} style={style}/></div>;
}

// A download can outlive the originating page. Keep it in the signed-in shell
// and ignore updates from downloads started by a previous account.
export function DownloadTray({style}:{style?:LoaderStyle}) {
  const [rows,setRows]=useState<TransferNotice[]>([]);
  const en=useLocale()==="en";
  useEffect(()=>{
    const timers=new Set<number>();
    function receive(e:Event) {
      const item=(e as CustomEvent<TransferNotice>).detail;
      setRows(rows=>item.state==="start" ? [...rows,item] : rows.map(row=>row.id===item.id ? item : row));
      if(item.state==="sent"||item.state==="error") {
        const timer=window.setTimeout(()=>{
          setRows(rows=>rows.filter(row=>row.id!==item.id));
          timers.delete(timer);
        },item.state==="error"?4200:2300);
        timers.add(timer);
      }
    }
    window.addEventListener("sn-file-transfer",receive);
    return ()=>{
      window.removeEventListener("sn-file-transfer",receive);
      timers.forEach(t=>clearTimeout(t));
    };
  },[]);
  if (!rows.length) return null;
  return <aside class="sn-transfer-tray" data-style={style} aria-label={en?"Downloads":"Скачивания"}>
    {rows.slice(-3).map(item=><div key={item.id} class="sn-transfer-item" data-state={item.state}>
      <span class="sn-transfer-name" title={item.name}>{item.name}</span>
      {item.state==="sent"||item.state==="error"
        ? <span role="status">{item.state==="sent"?(en?"✓ Sent to browser":"✓ Передано браузеру"):(en?"Download failed":"Не удалось скачать")}</span>
        : <TransferMeter style={style} percent={item.percent}/>}
    </div>)}
  </aside>;
}
