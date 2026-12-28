import { LikeBurst } from "./photo-motion.js";
import { activeAnimations } from "./api.js";
import { h } from "../vendor/preact/index.js";
import { useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import type { MarkEffect } from "./api.js";
import { me } from "./session.js";

export type MarkKind = "heart" | "bookmark";
type MarkProps = {kind: MarkKind; item: string | number; active: boolean};

// Only a change on the same item should animate. Don't subscribe every
// mark in a long feed to session updates or replay it when a preference changes.
export function ActionMark({kind, item, active}: MarkProps) {
  const previous = useRef({item, active, kind});
  const [effect, play] = useState<MarkEffect>("off");
  useLayoutEffect(() => {
    const last = previous.current;
    const entered = last.kind === kind && last.item === item && !last.active && active;
    play(entered && !matchMedia("(prefers-reduced-motion: reduce)").matches
      ? activeAnimations(me())[kind] ?? "classic" : "off");
    previous.current = {item, active, kind};
  }, [item, active, kind]);
  return <MarkIcon kind={kind} active={active} effect={active ? effect : "off"} done={() => play("off")}/>;
}

const bubbles = [[2,8,1.6], [5,3,1], [10,1,1.8], [15,3,1.3], [22,7,1.5], [4,17,1.2], [20,16,1.8]];
export function MarkIcon({kind, active, effect, done}: {
  kind: MarkKind; active: boolean; effect: MarkEffect; done?: () => void;
}) {
  const path = kind === "heart"
    ? "M12 21.5C9.4 19.9 1.7 14.5 1.7 8.2C1.7 2.7 8.2 0.6 12 5.5C15.8 0.6 22.3 2.7 22.3 8.2C22.3 14.5 14.6 19.9 12 21.5Z"
    : "M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4.5L5 21Z";
  return <svg class={`action-mark ${kind}-icon${active ? " mark-on" : ""}${effect !== "off" ? " mark-enter" : ""}`}
    width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" data-effect={effect}
    onAnimationEnd={done && (e => { if (e.target === e.currentTarget) done(); })}
    fill={active ? "currentColor" : "none"} stroke="currentColor" stroke-width="2" stroke-linejoin="round">
    {kind==="heart" && active && effect!=="off" && <LikeBurst/>}
    <path d={path}/>
    {effect === "spark" && <g class="mark-sparks" stroke-width="1.55" stroke-linecap="round">
      <path d="M12 0v-3M12 24v3M0 12h-3M24 12h3M3.5 3.5 1 1M20.5 3.5 23 1M3.5 20.5 1 23M20.5 20.5 23 23"/>
    </g>}
    {effect === "bubbles" && bubbles.map(([x,y,r],i) =>
      <circle class="mark-bubble" cx={x} cy={y} r={r} stroke-width=".85" fill={i%2 ? "currentColor" : "none"}
        style={{animationDelay: (i%3)*55+"ms"}}/>)}
  </svg>;
}
