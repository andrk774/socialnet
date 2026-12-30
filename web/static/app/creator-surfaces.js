import { h } from "../vendor/preact/index.js";
import { useEffect, useRef } from "../vendor/preact/hooks.js";
import { actionMenu, animateList } from "../vendor/creator/surfaces.js";
export function ActionMenu(props) {
    const own = useRef(null), menu = props.menuRef ?? own;
    useEffect(() => actionMenu(menu.current), [menu]);
    return h("details", { ref: menu, class: props.class }, props.children);
}
export function MotionList(props) {
    const root = useRef(null);
    useEffect(() => {
        const node = root.current;
        return animateList(node, () => {
            const prefs = window.mangoMotion;
            if (node.closest('[data-motion="off"]') || prefs && !prefs.enabled("lists"))
                return "off";
            return prefs?.level ?? "full";
        });
    }, [props.as]);
    return h(props.as, { class: props.class, ref: root }, props.children);
}
