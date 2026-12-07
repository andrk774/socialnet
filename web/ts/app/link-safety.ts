import { linkCheckEnabled } from "./link-preferences.js";
// Local URL checks only. No requests, DNS, reputation claims or URL telemetry.
export interface LinkCheck { url: string; host: string; blocked: boolean; reasons: string[] }
const shorteners = new Set(["bit.ly", "t.co", "tinyurl.com", "goo.gl", "clck.ru", "vk.cc", "is.gd"]);
export function checkLink(raw: string): LinkCheck {
  const bad = (reason: string): LinkCheck => ({url: "", host: "", blocked: true, reasons: [reason]});
  if (!raw || raw.length > 8192 || /[\s\\\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(raw)) return bad("Адрес содержит недопустимые или скрытые символы.");
  let u: URL;
  try { u = new URL(raw); } catch { return bad("Не удалось распознать адрес сайта."); }
  if (!/^https?:$/.test(u.protocol)) return bad("Разрешены только ссылки на сайты HTTP и HTTPS.");
  if (u.username || u.password) return bad("В адресе скрыты данные входа. Такая ссылка может вводить в заблуждение.");
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  const ip = host.split(".").map(Number);
  const ipv4 = /^\d+\.\d+\.\d+\.\d+$/.test(host);
  const local4 = ipv4 && (ip[0] === 0 || ip[0] === 10 || ip[0] === 127 || ip[0] >= 224 || (ip[0] === 169 && ip[1] === 254) || (ip[0] === 172 && ip[1] >= 16 && ip[1] <= 31) || (ip[0] === 192 && ip[1] === 168) || (ip[0] === 100 && ip[1] >= 64 && ip[1] <= 127));
  // IPv6 literals are conservatively blocked; there is no need to resolve names.
  if (!host.includes(".") || host.includes(":") || local4 || /(^|\.)(localhost|local|internal|lan|home|test|invalid)$/.test(host)) return bad("Ссылка ведёт на локальный или служебный адрес. Переход из SocialNet заблокирован.");
  const reasons: string[] = [];
  if (u.protocol === "http:") reasons.push("Сайт использует HTTP: соединение не защищено HTTPS.");
  if (host.split(".").some(s => s.startsWith("xn--"))) reasons.push("В имени сайта есть международные символы. Проверьте домен: похожие буквы могут использоваться для подмены.");
  if (ipv4) reasons.push("Вместо имени сайта указан IP-адрес.");
  if (u.port) reasons.push("В ссылке указан нестандартный порт.");
  if (shorteners.has(host) || /(?:\/away\.php|\/redirect)\b/i.test(u.pathname)) reasons.push("Ссылка может перенаправить на другой сайт. Конечный адрес пока неизвестен.");
  return {url: u.href, host, blocked: false, reasons};
}

// A fragment keeps the destination (and possible private query token) out of server logs.
export function guardedHref(raw: string, origin = location.origin): string {
  try { const u = new URL(raw, origin); if (u.origin === origin && /^https?:$/.test(u.protocol)) return u.href; } catch { /* show the invalid-address screen */ }
  const result=checkLink(raw);
  if (!linkCheckEnabled() && !result.blocked) return result.url;
  return "/away#" + encodeURIComponent(raw);
}

export function installLinkGuard() {
  const guard = (event: MouseEvent) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const a = event.target.closest("a[href]") as HTMLAnchorElement | null;
    if (!a || a.dataset.linkApproved === "true" || a.hasAttribute("download")) return;
    const raw = a.getAttribute("href") || "";
    if (/^(mailto|tel):/i.test(raw) || a.origin === location.origin) return;
    a.href = guardedHref(raw);
    a.rel = "noopener noreferrer nofollow";
  };
  // Rewrite before SPA routing/default navigation, also for middle click/context menu.
  for (const type of ["click", "auxclick", "contextmenu"]) document.addEventListener(type, guard as EventListener, true);
}
