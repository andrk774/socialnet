import { useEffect } from "../vendor/preact/hooks.js";
const lifetime = 330;
// A small, bounded trail. No animation loop or canvas while the mouse is idle.
function attachTrail() {
    const canvas = document.createElement("canvas");
    canvas.className = "sn-cursor-trail";
    canvas.setAttribute("aria-hidden", "true");
    const context = canvas.getContext("2d");
    if (!context)
        return () => { };
    const ctx = context;
    let frame = 0;
    let left = 0, top = 0, right = 0, bottom = 0;
    const points = [];
    function stop() {
        cancelAnimationFrame(frame);
        frame = 0;
        points.length = 0;
        if (canvas.isConnected) {
            canvas.remove();
            canvas.width = canvas.height = 0;
        }
    }
    function render(now) {
        while (points.length && now - points[0].time >= lifetime)
            points.shift();
        if (!points.length) {
            stop();
            return;
        }
        ctx.clearRect(left, top, right - left, bottom - top);
        left = innerWidth;
        top = innerHeight;
        right = bottom = 0;
        // The core is narrow and bright at the tip. Older particles drift apart.
        for (let i = 0; i < points.length; ++i) {
            const p = points[i], prev = points[i - 1];
            left = Math.min(left, p.x - 24);
            top = Math.min(top, p.y - 24);
            right = Math.max(right, p.x + 24);
            bottom = Math.max(bottom, p.y + 24);
            const age = Math.max(0, (now - p.time) / lifetime);
            const light = (1 - age) ** 1.6;
            const hue = 184 + 100 * age;
            if (prev && Math.hypot(prev.x - p.x, prev.y - p.y) < 160) {
                ctx.beginPath();
                ctx.moveTo(prev.x, prev.y);
                ctx.lineTo(p.x, p.y);
                ctx.strokeStyle = `hsl(${hue} 98% 56%)`;
                for (const w of [13, 7, 2]) {
                    ctx.globalAlpha = light * (w === 2 ? .95 : w === 7 ? .18 : .07);
                    ctx.lineWidth = w * (.35 + light * .65);
                    ctx.stroke();
                }
            }
            ctx.globalAlpha = light;
            ctx.fillStyle = `hsl(${hue + 14} 95% 66%)`;
            ctx.beginPath();
            ctx.arc(p.x + Math.sin(p.drift) * age * 13, p.y + p.drift * age, 1.7 * (1 - age), 0, Math.PI * 2);
            ctx.fill();
        }
        frame = requestAnimationFrame(render);
    }
    function move(event) {
        if (event.pointerType !== "mouse" || event.buttons || document.hidden) {
            stop();
            return;
        }
        if (!frame) {
            const scale = Math.min(devicePixelRatio, 1.5, Math.sqrt(4500000 / (innerWidth * innerHeight)));
            canvas.width = Math.ceil(innerWidth * scale);
            canvas.height = Math.ceil(innerHeight * scale);
            ctx.setTransform(scale, 0, 0, scale, 0, 0);
            ctx.lineCap = "round";
            document.body.appendChild(canvas);
            frame = requestAnimationFrame(render);
        }
        if (points.length === 40)
            points.shift();
        points.push({ x: event.clientX, y: event.clientY, time: performance.now(), drift: (Math.random() - .5) * 38 });
    }
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("resize", stop);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("resize", stop);
        window.removeEventListener("blur", stop);
        document.removeEventListener("visibilitychange", stop);
        stop();
    };
}
export function useCursorTrail(enabled) {
    useEffect(() => {
        if (!enabled)
            return;
        const available = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
        let remove;
        function sync() {
            remove?.();
            remove = available.matches ? attachTrail() : undefined;
        }
        sync();
        available.addEventListener("change", sync);
        return () => { available.removeEventListener("change", sync); remove?.(); };
    }, [enabled]);
}
