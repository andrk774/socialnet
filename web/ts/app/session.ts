// Текущий пользователь — общий для всех экранов.
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { ActionAnimations, Self, get, withSessionDeadline } from "./api.js";

let current: Self | null = null;
let revision = 0;
const subs = new Set<() => void>();

export const me = () => current;
export const can = (permission:string) => current?.permissions?.includes(permission) === true;
export const isStaff = () => !!current?.permissions?.length;
export function applyAnimations(id: number, animations: ActionAnimations) {
  if (!current || current.id !== id || !animations || animations.revision <= (current.animations?.revision ?? -1)) return;
  current = {...current, animations};
  subs.forEach(f => f());
}
export function setMe(u: Self | null) {
  // Some profile updates return only the basic Self fields.
  if (u && current?.id === u.id && current.animations && current.animations.revision > (u.animations?.revision ?? -1)) {
    u = {...u, animations: current.animations};
  }
  ++revision; current = u;
  if(u)try{localStorage.setItem("sn-offline-owner",String(u.id))}catch{}
  subs.forEach((f) => f()); }
export async function loadMe() { const before = revision; const user = await withSessionDeadline(signal => get<Self>("/users/me", signal)); if (before === revision) setMe(user); }

export function useMe(): Self | null {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return current;
}
