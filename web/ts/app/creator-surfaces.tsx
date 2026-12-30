import {h,ComponentChildren,RefObject} from "../vendor/preact/index.js";
import {useEffect,useRef} from "../vendor/preact/hooks.js";
import {actionMenu,animateList} from "../vendor/creator/surfaces.js";

type Box={children:ComponentChildren;class?:string};
export function ActionMenu(props:Box&{menuRef?:RefObject<HTMLDetailsElement>}) {
  const own=useRef<HTMLDetailsElement>(null),menu=props.menuRef??own;
  useEffect(()=>actionMenu(menu.current!),[menu]);
  return <details ref={menu} class={props.class}>{props.children}</details>;
}

export function MotionList(props:Box&{as:"ul"|"ol"|"div"}) {
  const root=useRef<HTMLElement>(null);
  useEffect(()=>{
    const node=root.current!;
    return animateList(node,()=>{
      const prefs=window.mangoMotion;
      if(node.closest('[data-motion="off"]')||prefs&&!prefs.enabled("lists"))return "off";
      return prefs?.level??"full";
    });
  },[props.as]);
  return h(props.as,{class:props.class,ref:root},props.children);
}
