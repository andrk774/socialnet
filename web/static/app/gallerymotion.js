export { GalleryImage } from "./photo-motion.js";
export function enterPhoto(element, style, direction) {
    if (!element.animate || style === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches)
        return;
    const from = style === "coverflow"
        ? `perspective(750px) translateX(${direction * 36}%) rotateY(${direction * -49}deg) scale(.77)`
        : style === "slide" ? `translateX(${direction * 23}%)` : "none";
    element.animate([{ transform: from, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: style === "coverflow" ? 440 : 280, easing: "cubic-bezier(.18,.76,.21,1)" });
}
export function animateCart(source, target, style) {
    if (style === "off" || !source.isConnected || !source.animate || matchMedia("(prefers-reduced-motion: reduce)").matches)
        return;
    const pulse = [{ transform: "scale(1)" }, { transform: "scale(.91)", offset: .22 },
        { transform: "scale(1.075)", offset: .58, boxShadow: "0 0 20px #00c7d499" }, { transform: "scale(1)" }];
    const to = target?.getBoundingClientRect();
    const demo = !!source.closest(".motion-demo");
    const visible = demo || (to && to.top > 36 && to.bottom < innerHeight && to.left >= 0 && to.right <= innerWidth);
    if (style === "pulse" || !to || !target) {
        source.animate(pulse, { duration: 485, easing: "ease-out" });
        return;
    }
    const from = source.getBoundingClientRect();
    const x = from.left + from.width / 2, y = from.top + from.height / 2;
    const dx = (visible ? to.left + to.width / 2 : Math.min(innerWidth - 28, x + 70)) - x;
    const dy = (visible ? to.top + to.height / 2 : Math.max(30, y - 138)) - y;
    const token = document.createElement("span");
    token.className = "sn-cart-token";
    token.setAttribute("aria-hidden", "true");
    token.style.left = x - 17 + "px";
    token.style.top = y - 17 + "px";
    const symbol = target.querySelector("svg");
    if (symbol)
        token.append(symbol.cloneNode(true));
    else
        token.textContent = "+1";
    document.body.append(token);
    const flight = token.animate([
        { transform: "scale(.52)", opacity: 0 },
        { transform: `translate(${dx * .32}px,${dy * .48 - (demo ? 15 : 38)}px) scale(1.14) rotate(-12deg)`, opacity: 1, offset: .39 },
        { transform: `translate(${dx}px,${dy}px) scale(.42)`, opacity: 0 }
    ], { duration: 600, easing: "cubic-bezier(.25,.64,.54,1)" });
    flight.finished.then(() => {
        if (target.isConnected && visible && !matchMedia("(prefers-reduced-motion: reduce)").matches)
            target.animate(pulse, { duration: 320, easing: "ease-out" });
    }, () => { }).finally(() => token.remove());
}
