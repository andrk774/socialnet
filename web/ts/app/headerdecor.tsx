import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { useLocale } from "./i18n.js";

const designs = [
  ["plain", "Без украшений", "No decorations"],
  ["lights", "Новый год", "New Year"],
  ["spooky", "Хэллоуин", "Halloween"],
  ["stars", "Звёздная ночь", "Starry night"],
  ["bloom", "Сакура", "Cherry blossom"],
] as const;
type Design = typeof designs[number][0];
const change = "sn-header-decoration";

function useDesign(user: number) {
  const key = "sn-header-decoration:" + user;
  function read(): Design {
    try {
      const saved = localStorage.getItem(key);
      return designs.find(([id]) => id === saved)?.[0] ?? "plain";
    } catch { return "plain"; }
  }
  const [value, setValue] = useState(read);
  useEffect(() => {
    function refresh(e: StorageEvent) {
      if (e.key === key || e.key === null) setValue(read());
    }
    function sync(e: Event) {
      const detail = (e as CustomEvent).detail;
      if (detail?.key === key) setValue(detail.value);
    }
    window.addEventListener("storage", refresh);
    window.addEventListener(change, sync);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(change, sync);
    };
  }, [key]);
  function select(next: Design) {
    try { localStorage.setItem(key, next); } catch { /* current tab only */ }
    setValue(next);
    window.dispatchEvent(new CustomEvent(change, { detail: { key, value: next } }));
  }
  return { value, select };
}

function motif(style: Design, i: number) {
  if (style === "spooky") return i % 2 ?
    <path fill="#845ac3" d="M-9 -3Q-5 -5 -2 -1L-1 -3L0 -2L2 -3L2 -1Q5 -5 9 -3Q6 -2 6 2Q3 1 0 5Q-3 1 -6 2Q-6 -2 -9 -3"/> :
    <g><path stroke="#5e843d" stroke-width="1.6" d="M0 -3l1 -3"/>
      <ellipse rx="6" ry="4.6" fill="#ff841c"/>
      <path fill="#422344" d="M-4 0l2 -2 1 2M1 0l1 -2 2 2M-3 1Q0 5 3 1Z"/></g>;
  if (style === "stars") return <path fill={i%2?"#a083ee":"#e9ae28"} d="M0 -5Q1 -1 5 0Q1 1 0 5Q-1 1 -5 0Q-1 -1 0 -5"/>;
  if (style === "bloom") return <g fill={i%2?"#fa96bb":"#ea5688"}>
    {[0,72,144,216,288].map(a=><ellipse key={a} transform={"rotate("+a+")"} cy="-2.8" rx="1.9" ry="2.5"/>)}
    <circle r="1.4" fill="#ffe599"/></g>;
  const color = ["#138dff","#f05ce6","#0ccd96","#ffc40b","#a552fc","#ff586b"][i];
  return <g transform={"rotate("+(i%2?18:-18)+")"}>
    <path stroke="#516884" stroke-width="3" d="M0 -5v3"/>
    <circle r="7" fill={color} opacity=".16"/>
    <ellipse rx="3.8" ry="4.6" fill={color}/>
    <ellipse cx="-1" cy="-1" rx=".85" ry="1.5" fill="white" opacity=".62"/>
  </g>;
}

function Trim({style, sample=false}:{style:Design;sample?:boolean}) {
  if (style==="plain") return null;
  const id = "sn-trim-"+(sample?"preview-":"live-")+style;
  return <svg aria-hidden="true" focusable="false" class="sn-trim" width="100%" height="15">
    <defs><pattern id={id} width="360" height="15" patternUnits="userSpaceOnUse">
      {style==="lights" && <path d="M0 0Q90 5 180 0Q270 5 360 0" stroke="#8797ac" stroke-width="1" fill="none"/>}
      {[0,1,2,3,4,5].map(i=><g key={i} transform={"translate("+(28+60*i)+" "+(i%3===1?7:5)+")"}>
        {motif(style,i)}
      </g>)}
    </pattern></defs>
    <rect width="100%" height="15" fill={"url(#"+id+")"}/>
  </svg>;
}

export function HeaderDecor({user}:{user:number}) {
  return <Trim style={useDesign(user).value}/>;
}

export function HeaderDesignPicker({user}:{user:number}) {
  const {value,select}=useDesign(user);
  const en=useLocale()==="en";
  return <div class="sn-designs" role="group" aria-labelledby="sn-design-title">
    <strong id="sn-design-title">{en?"Top bar":"Верхняя панель"}</strong>
    <div class="sn-design-grid">
      {designs.map(([id,ru,label])=><button key={id} type="button" aria-pressed={id===value} onClick={()=>select(id)}>
        <span class="sn-sample" aria-hidden="true"><Trim style={id} sample/><i/><i/><i/></span>
        <span>{en?label:ru}</span>
      </button>)}
    </div>
    <small>{en?"Saved for your account in this browser.":"Для вашего аккаунта в этом браузере."}</small>
  </div>;
}
