import { useEffect } from "../vendor/preact/hooks.js";
// The settings preview and the pointer use the same geometry and falloff.
function paint(ctx, points, now, style) {
    const duration = style === "glow" ? 330 : 510;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < points.length; ++i) {
        const p = points[i], prev = points[i - 1];
        const age = Math.min(1, Math.max(0, (now - p.time) / duration));
        const light = (1 - age) ** 1.6;
        const hue = 184 + 100 * age;
        if (style === "bubbles") {
            const x = p.x + Math.sin(p.drift) * age * 14, y = p.y - age * 34;
            const r = (2 + Math.abs(p.drift) * .18) * (.6 + age);
            ctx.globalAlpha = 1 - age;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.lineWidth = 1.25;
            ctx.strokeStyle = `hsl(${hue} 90% 63%)`;
            ctx.fillStyle = "rgba(53,202,255,.17)";
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x - r * .3, y - r * .4, .85, 0, Math.PI * 2);
            ctx.fillStyle = "white";
            ctx.fill();
        }
        else if (style === "spark") {
            const x = p.x + Math.sin(p.drift) * age * 23, y = p.y + age * (p.drift * 1.6 + age * 10);
            const r = (1 + Math.abs(p.drift) * .25) * (1 - age);
            ctx.globalAlpha = 1 - age;
            ctx.beginPath();
            for (let j = 0; j < 8; j++) {
                const a = j * Math.PI / 4 + age * 1.4;
                const radius = j % 2 ? r * .3 : r;
                ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
            }
            ctx.closePath();
            ctx.fillStyle = `hsl(${322 + Math.abs(p.drift) * 4} 100% 68%)`;
            ctx.shadowColor = "#ff438b";
            ctx.shadowBlur = 4;
            ctx.fill();
        }
        else {
            if (prev && Math.hypot(prev.x - p.x, prev.y - p.y) < 160) {
                if (style === "ribbons") {
                    for (let j = 0; j < 3; j++) {
                        const offset = (t) => Math.sin((now - t) * .024 + j * 2.094) * Math.min(10, (now - t) * .07);
                        ctx.beginPath();
                        ctx.moveTo(prev.x, prev.y + offset(prev.time));
                        ctx.lineTo(p.x, p.y + offset(p.time));
                        ctx.strokeStyle = ["#00d8da", "#9373ff", "#ff609c"][j];
                        ctx.globalAlpha = 1 - age;
                        ctx.lineWidth = 1 + light * 1.7;
                        ctx.stroke();
                    }
                }
                else {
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
            }
            if (style === "glow" || i === points.length - 1) {
                ctx.globalAlpha = light;
                ctx.fillStyle = `hsl(${hue + 14} 95% 66%)`;
                ctx.beginPath();
                ctx.arc(p.x + Math.sin(p.drift) * age * 13, p.y + p.drift * age, 1.7 * (1 - age), 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
    ctx.restore();
}
export function previewTrail(canvas, style, animate) {
    const context = canvas.getContext("2d");
    if (!context)
        return;
    const ctx = context;
    const duration = style === "glow" ? 330 : 510;
    const start = performance.now();
    let frame = 0;
    function draw(now) {
        const t = animate ? Math.min(1, (now - start) / 950) : 1;
        const points = [];
        for (let i = 0; i < 32; i++) {
            const x = 12 + 248 * i / 31;
            const y = 39 + Math.sin((i / 31) * Math.PI * 2.8 + t * Math.PI * 2) * 13;
            points.push({ x, y, time: now - duration * (31 - i) / 39, drift: Math.sin(i * 73) * 18 });
        }
        ctx.setTransform(2, 0, 0, 2, 0, 0);
        ctx.clearRect(0, 0, 284, 74);
        paint(ctx, points, now, style);
        const { x, y } = points[31];
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 6, y + 16);
        ctx.lineTo(x + 9, y + 9);
        ctx.lineTo(x + 16, y + 6);
        ctx.closePath();
        ctx.fillStyle = "white";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#131d3c";
        ctx.stroke();
        if (t < 1)
            frame = requestAnimationFrame(draw);
    }
    draw(start);
    return () => cancelAnimationFrame(frame);
}
// A small, bounded trail. No animation loop or canvas while the mouse is idle.
function attachTrail(style) {
    const lifetime = style === "glow" ? 330 : 510;
    const canvas = document.createElement("canvas");
    canvas.className = "sn-cursor-trail";
    canvas.dataset.style = style;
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
        for (const p of points) {
            left = Math.min(left, p.x - 56);
            top = Math.min(top, p.y - 56);
            right = Math.max(right, p.x + 56);
            bottom = Math.max(bottom, p.y + 56);
        }
        paint(ctx, points, now, style);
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
        const prev = points[points.length - 1];
        if (style === "bubbles" && prev && Math.hypot(event.clientX - prev.x, event.clientY - prev.y) < 9)
            return;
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
export function useCursorTrail(enabled, style = "glow") {
    useEffect(() => {
        if (!enabled)
            return;
        const available = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
        let remove;
        function sync() {
            remove?.();
            remove = available.matches ? attachTrail(style) : undefined;
        }
        sync();
        available.addEventListener("change", sync);
        return () => { available.removeEventListener("change", sync); remove?.(); };
    }, [enabled, style]);
}
