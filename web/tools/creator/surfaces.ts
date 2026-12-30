import {autoUpdate, computePosition, flip, offset, shift, size} from "@floating-ui/dom";
import autoAnimate from "@formkit/auto-animate";

// Only observe the active menu. A manual popover preserves details/summary's
// native keyboard controls while allowing the panel to escape clipping parents.
export function actionMenu(details:HTMLDetailsElement):()=>void {
  const trigger=details.querySelector("summary")!;
  const panel=details.querySelector<HTMLElement>(":scope > div")!;
  const canFloat=typeof panel.showPopover==="function";
  let cleanup:(()=>void)|undefined, generation=0;
  function close(event:Event) {
    if(event instanceof KeyboardEvent) {
      if(event.key!=="Escape")return;
      trigger.focus({preventScroll:true});
    } else if(details.contains(event.target as Node))return;
    details.open=false;
  }
  function hide() {
    generation++;
    cleanup?.();cleanup=undefined;
    document.removeEventListener("pointerdown",close);
    document.removeEventListener("keydown",close);
    if(canFloat&&panel.matches(":popover-open"))panel.hidePopover();
  }
  function toggle() {
    hide();
    if(!details.open||!details.isConnected)return;
    document.addEventListener("pointerdown",close);
    document.addEventListener("keydown",close);
    if(!canFloat)return;
    panel.setAttribute("popover","manual");
    Object.assign(panel.style,{position:"fixed",inset:"auto",margin:"0",overflowY:"auto",boxSizing:"border-box"});
    panel.showPopover();
    cleanup=autoUpdate(trigger,panel,()=>{
      const current=++generation;
      void computePosition(trigger,panel,{strategy:"fixed",placement:"bottom-end",
        middleware:[offset(6),flip({padding:8}),shift({padding:8}),size({padding:8,apply({availableWidth,availableHeight}){
          if(current!==generation)return;
          panel.style.maxWidth=Math.max(0,availableWidth)+"px";
          panel.style.maxHeight=Math.max(0,availableHeight)+"px";
        }})]
      }).then(({x,y,placement})=>{
        if(current!==generation)return;
        Object.assign(panel.style,{left:Math.round(x)+"px",top:Math.round(y)+"px"});
        panel.dataset.placement=placement;
      });
    });
  }
  details.addEventListener("toggle",toggle);
  if(details.open)toggle();
  return ()=>{details.removeEventListener("toggle",toggle);hide()};
}

export function animateList(node:HTMLElement,level:()=>string):()=>void {
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  let controller:ReturnType<typeof autoAnimate>|undefined;
  const update=()=>{
    controller?.destroy?.();controller=undefined;
    const motion=level();
    if(reduce.matches||motion==="off"||!node.animate)return;
    controller=autoAnimate(node,{duration:motion==="soft"?105:175,easing:"ease-out"});
  };
  update();
  reduce.addEventListener("change",update);
  window.addEventListener("mango:motion-change",update);
  return ()=>{
    reduce.removeEventListener("change",update);
    window.removeEventListener("mango:motion-change",update);
    controller?.destroy?.();
  };
}
