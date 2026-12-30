// Account-specific choices on this device. The host switch and reduced motion
// suspend effects without changing the user's individual selections.
export {};
type Intensity = "full" | "soft" | "off";
declare global {
  interface Window {
    mangoMotion: {
      enabled(name:string):boolean;
      readonly level:Intensity;
      sync(owner?:string|number, active?:boolean):void;
      master(active:boolean):void;
    };
  }
}
(() => {
  const features:string[][] = [["likes", "Искры при лайке", "Like particles"], ["carousel", "Объёмная карусель", "3D carousel"], ["stack", "Стопка карточек", "Card stack"], ["nav", "Нижняя навигация", "Bottom navigation"], ["parallax", "Параллакс фотографий", "Photo parallax"], ["grid", "Появление снимков", "Photo entrance"], ["lists", "Движение элементов списка", "List transitions"]];
  const heading = ["Реакции и фотографии", "Reactions and photos"];
  const levels:Intensity[] = ["full", "soft", "off"];
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let key = "", allowed = true, intensity:Intensity = "full";
  let skipped = new Set<string>();
  let temporary = false;
  function read() {
    intensity = "full";
    skipped.clear();
    temporary = false;
    try {
      const stored = key && JSON.parse(localStorage.getItem(key) || "null");
      if (stored && levels.includes(stored.intensity)) intensity = stored.intensity;
      if (Array.isArray(stored?.off)) {
        for (const [name] of features) if (stored.off.includes(name)) skipped.add(name);
      }
    } catch { temporary = true; }
  }
  function level():Intensity {
    return !allowed || reduced.matches ? "off" : intensity;
  }
  const enabled = (name:string) => level() !== "off" && !skipped.has(name);
  function apply() {
    root.dataset.motionLevel = level();
    root.dataset.motionOff = features.filter(([name])=>!enabled(name)).map(([name])=>name).join(" ");
    window.dispatchEvent(new Event("mango:motion-change"));
  }
  function save() {
    temporary = !key;
    try {
      if (key) localStorage.setItem(key, JSON.stringify({intensity, off:[...skipped]}));
    } catch { temporary = true; }
    apply();
  }
  window.mangoMotion = {
    enabled,
    get level() { return level(); },
    sync(owner, active = allowed) {
      const next = owner == null ? "" : "mango.ui.social.v1." + owner;
      if (key === next && allowed === active) return;
      if (key !== next) { key = next; read(); }
      allowed = active;
      apply();
    },
    master(active) {
      if (allowed !== active) { allowed = active; apply(); }
    }
  };
  window.addEventListener("storage", event => {
    if (key && (event.key === key || event.key === null)) { read(); apply(); }
  });
  reduced.addEventListener("change", apply);
  apply();

  function el<K extends keyof HTMLElementTagNameMap>(tag:K, label = "") {
    const node = document.createElement(tag);
    node.textContent = label;
    return node;
  }
  class MotionOptions extends HTMLElement {
    private refresh = () => {};
    connectedCallback() {
      const en = this.lang === "en";
      const text = (ru:string, english:string) => en ? english : ru;
      const box = el("details");
      box.open = this.hasAttribute("open");
      const summary = el("summary");
      const current = el("small");
      summary.append(el("strong", heading[en ? 1 : 0]), current);
      const modes = el("div");
      modes.className = "mx-modes";
      modes.setAttribute("role", "group");
      modes.setAttribute("aria-label", text("Движение","Motion"));
      const buttons = levels.map((value,i)=>{
        const b = el("button", [text("Полное","Full"),text("Плавное","Subtle"),text("Выкл.","Off")][i]);
        b.type = "button";
        b.onclick = () => {
          intensity = value;
          save();
          if (level() !== "off" && typeof b.animate === "function") {
            const soft = level() === "soft";
            b.animate([{opacity:.72,transform:soft?"none":"scale(.93)"},{opacity:1,transform:"none"}],
              {duration:soft ? 130 : 300, easing:"cubic-bezier(.2,.8,.25,1)"});
          }
        };
        modes.append(b);
        return b;
      });
      const list = el("div");
      list.className = "mx-choices";
      const switches = features.map(([name,ru,english])=>{
        const label = el("label");
        const toggle = el("input");
        toggle.type = "checkbox";
        toggle.setAttribute("role","switch");
        toggle.dataset.effect = name;
        toggle.onchange = () => {
          if (toggle.checked) skipped.delete(name);
          else skipped.add(name);
          save();
        };
        label.append(el("span",text(ru,english)),toggle);
        list.append(label);
        return toggle;
      });
      const hint = el("small");
      hint.setAttribute("role","status");
      box.append(summary,modes,list,hint);
      this.replaceChildren(box);
      this.refresh = () => {
        buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(levels[i] === intensity)));
        switches.forEach((s,i)=>{s.checked=!skipped.has(features[i][0]);});
        current.textContent = level() === "off" ? text("Выкл.","Off") : (features.length-skipped.size)+" / "+features.length;
        const warning = reduced.matches ? text("В системе включено уменьшение движения. ","Reduced motion is on. ")
          : !allowed ? text("Общая анимация отключена. ","Animations are paused. ") : "";
        hint.textContent = warning + (temporary ? text("Выбор действует до закрытия страницы.","Settings apply to this tab only.")
          : text("Выбор сохраняется в этом браузере для вашего профиля.","Saved for your profile in this browser."));
      };
      window.addEventListener("mango:motion-change",this.refresh);
      this.refresh();
    }
    disconnectedCallback() {
      window.removeEventListener("mango:motion-change",this.refresh);
    }
  }
  if (!customElements.get("mango-motion-options")) customElements.define("mango-motion-options",MotionOptions);
})();
