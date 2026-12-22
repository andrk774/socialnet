// Keep fixed chrome inside the visible area when a software keyboard pans the page.
// Do not resize the interface when the user pinch-zooms or force a window scroll.
(() => {
  const view = window.visualViewport;
  if (!view) return;
  const root = document.documentElement;
  let frame = 0;
  function update() {
    frame = 0;
    if (Math.abs(view.scale - 1) > .01) {
      for (const name of ['--mu-height','--mu-top','--mu-obscured']) root.style.removeProperty(name);
      return;
    }
    if (!view.height) return;
    const top = Math.max(0, Math.round(view.offsetTop));
    const height = Math.round(view.height);
    const bottom = Math.max(0, window.innerHeight - height - top);
    root.style.setProperty('--mu-height',height+'px');
    root.style.setProperty('--mu-top',top+'px');
    root.style.setProperty('--mu-obscured',bottom+'px');
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update); }
  for (const event of ['resize','scroll']) view.addEventListener(event,schedule,{passive:true});
  window.addEventListener('resize',schedule);
  window.addEventListener('pageshow',schedule);
  update();
})();
