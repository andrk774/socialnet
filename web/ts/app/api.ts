import {entrySource} from "./entry-source.js";
import type { AreaNotice } from "./notices.js";
// Клиент API. Access-токен живёт только в памяти вкладки (не в localStorage —
// его не украдёт XSS из хранилища), refresh-токен — в HttpOnly-cookie.

export interface UserCard { id: number; username: string; first_name: string; last_name: string; avatar_url: string | null }
export type MarkEffect = "classic" | "spark" | "glow" | "bubbles" | "off";
export type CarouselStyle = "slide" | "coverflow" | "fade" | "off";
export type CartStyle = "fly" | "pulse" | "off";
export type CursorStyle = "glow" | "spark" | "bubbles" | "ribbons";
export type LoaderStyle = "ring" | "bar" | "wave" | "dots" | "off";
export const socialOptions = {
  messages: ["lift", "pop", "fade", "off"],
  receipts: ["draw", "glow", "pop", "off"],
  notifications: ["swing", "pop", "glow", "off"],
  friends: ["pop", "lift", "glow", "off"],
  subscriptions: ["glow", "pop", "lift", "off"],
  stories: ["zoom", "slide", "fade", "off"],
  music: ["slide", "spin", "fade", "off"],
  comments: ["lift", "fade", "pop", "off"],
  navigation: ["glow", "slide", "pop", "off"],
  gifts: ["swing", "lift", "pop", "off"],
  search: ["scan", "zoom", "swing", "off"],
  coins: ["spin", "pop", "glow", "off"],
} as const;
export type SocialAction = keyof typeof socialOptions;
export type SocialStyle = typeof socialOptions[SocialAction][number];
type SocialPreferences = {[K in SocialAction]: typeof socialOptions[K][number]};
export interface ActionAnimations extends SocialPreferences {
  enabled:boolean;
  heart: MarkEffect; bookmark: MarkEffect; cursor_trail: boolean; cursor_style: CursorStyle;
  page_loader: LoaderStyle; download: LoaderStyle; carousel: CarouselStyle; cart: CartStyle; revision: number;
}
export const defaultAnimations: ActionAnimations = {
  heart:"classic", bookmark:"classic", cursor_trail:false, cursor_style:"glow", page_loader:"ring", download:"ring", carousel:"slide", cart:"fly", revision:0,
  enabled:true, messages:"lift", receipts:"draw", notifications:"swing", friends:"pop", subscriptions:"glow", stories:"zoom", music:"slide", comments:"lift", navigation:"glow", gifts:"swing", coins:"spin", search:"scan"
};
const pausedAnimations:ActionAnimations = {
  ...defaultAnimations,enabled:false,heart:"off",bookmark:"off",download:"off",page_loader:"off",carousel:"off",cart:"off",
  messages:"off", receipts:"off", notifications:"off", friends:"off", subscriptions:"off", stories:"off", music:"off", comments:"off", navigation:"off", gifts:"off", coins:"off", search:"off"
};
export function activeAnimations(user:Self|null|undefined):ActionAnimations {
  return user?.animations?.enabled===false ? pausedAnimations : user?.animations ?? defaultAnimations;
}
export interface Self extends UserCard {
  animations?: ActionAnimations;
	permissions?: string[];
  search_history_enabled?: boolean;
  email: string; email_verified: boolean; status_text: string; city: string; about: string;
  role: "user" | "moderator" | "admin"; two_factor_enabled: boolean; consent_required: boolean; plus: boolean;
}
export interface Photo { id: string; url: string; thumb_url: string }
export interface PostTrack { id: string; title: string; artist: string; duration_sec: number; url: string }
export interface PostVideo { views?: number; id: string; title: string; duration_sec: number; poster_url: string; hls_url: string; mp4_url?: string }
export type Reaction = "like" | "love" | "haha" | "wow" | "sad" | "angry";
export type Audience = "everyone" | "friends" | "only_me" | "list";
export interface PostDocument { id: string; title: string; ext: string; size: number; url: string }
export interface Doc extends PostDocument { owner_id: number; created_at: string }
export interface PollOption { id: number; text: string; votes: number | null }
export interface Poll {
  id: number; question: string; multiple: boolean; anonymous: boolean; closes_at: string | null; closed: boolean;
  voters_count: number; results_hidden: boolean; my_votes: number[]; options: PollOption[];
}
export interface Route {
  id: string; owner_id: number; title: string; distance_m: number; gain_m: number; loss_m: number;
  min_ele: number | null; max_ele: number | null; duration_sec: number; moving_sec: number; points: number;
  hidden_ends_m: number; bbox: [number, number, number, number]; preview: [number, number][];
  profile: { d: number; e: number }[]; gpx_url: string; public: boolean; public_note: string; created_at: string;
  detail?: [number, number][][]; waypoints?: { lat: number; lon: number; ele?: number; name: string }[]; marks?: Mark[];
  notices?: AreaNotice[];
}
export type MarkKind = "spring" | "camp" | "ford" | "danger" | "view" | "other";
export interface Mark {
  id: number; route_id: string; author: UserCard; kind: MarkKind; lat: number; lon: number; title: string; note: string;
  photo_url: string | null; thumb_url: string | null; verified_on: string; checks: number; my_check: boolean; created_at: string;
}
export interface FeedPreferencesData {
  topics: string[];
  reduced_topics?: string[]; // Absent on servers predating the four-level preference control.
  hidden_topics: string[];
  hidden_words: string[];
  hidden_authors: number[];
  onboarding_done?: boolean;
}
export interface ContentLocation { lat:number; lon:number; name:string }
export interface Post { studio?:{trial?:string;partners?:string[];product?:{id:number;title:string;price:number;stock:number}}; views?: number; shares_count?: number;
 recommendation_reason?: string;
 recommendation_factors?: string[];
 location?: ContentLocation | null;
  id: number; author: UserCard; community?: { id: number; slug: string; name: string }; text: string;
  photos: Photo[]; tracks: PostTrack[]; videos: PostVideo[]; documents: PostDocument[]; routes: Route[]; poll: Poll | null;
  audience: Audience; bookmarked: boolean; likes_count: number; comments_count: number;
  my_reaction: Reaction | string | null; reactions: Record<string, number>; created_at: string;
}
export interface Scheduled {
  id: number; author_id: number; community_id?: number; publish_at: string; status: "pending" | "published" | "failed" | "canceled";
  error?: string; payload: { text?: string; poll?: { question: string }; photo_ids?: string[]; document_ids?: string[] }; created_at: string;
}
export interface Comment {
  photos: Photo[]; tracks: PostTrack[]; videos: PostVideo[]; documents: PostDocument[]; sticker: string; likes_count: number; my_reaction: string;
  id: number; post_id: number; parent_id?: number; reply_to?: UserCard; replies_count: number;
  author: UserCard; text: string; created_at: string;
}
export interface Attachment {
  kind: "photo" | "track" | "voice" | "document" | "video"; id: string; url: string; thumb_url?: string; title?: string;
  artist?: string; duration_sec?: number; ext?: string; size?: number;
}
export interface Message { reply?:{id:number; author_id?:number; author?:string; snippet?:string; deleted:boolean}; id: number; conversation_id: number; sender_id: number; kind: "text" | "service"; body?: string; encrypted: boolean; attachments: Attachment[]; created_at: string; edited_at?:string; deleted_at?:string }
export interface Conversation { peer_read_id?:number; id: number; kind: "direct" | "group"; title?: string; members_count?: number; event_id?: number; peer?: UserCard; last_message: Message; unread: number }
export interface Page<T> { items: T[]; next_cursor: number | null }
export interface ApiErrorBody { error: { code: string; message: string; fields?: Record<string, string> } }

export class ApiError extends Error {
  retryAfterMs?: number;
  constructor(public status: number, public code: string, message: string, public fields: Record<string, string> = {}) {
    super(message);
  }
}

let token: string | null = null;
let authRevision = 0;
let localSignOut = false;
const signOutKey = "sn-session-signed-out";
function explicitlySignedOut() { try { return localSignOut || localStorage.getItem(signOutKey) === "1"; } catch { return localSignOut; } }
function rememberSignOut(value: boolean) { localSignOut = value; try { if (value) localStorage.setItem(signOutKey, "1"); else localStorage.removeItem(signOutKey); } catch { /* storage may be unavailable */ } }
const accountKey="sn-account-changed";
function readAccountVersion(){try{return localStorage.getItem(accountKey)}catch{return null}}
let accountVersion=readAccountVersion();
function accountChanged(){
  try{
    localStorage.removeItem("sn-offline-owner");
    localStorage.setItem(accountKey,String(Date.now())+"-"+Math.random());
    accountVersion=readAccountVersion();
  }catch{/* Browser storage can be disabled. */}
}
function acceptLogin(t: string) { rememberSignOut(false); accountChanged(); setToken(t); }
// Called only by the completion document emitted after a verified OIDC login.
// It enables normal HttpOnly-cookie restoration; it does not grant a session.
export function completeProviderLogin() { rememberSignOut(false); accountChanged(); }
function syncAccount(){
  if(accountVersion!==readAccountVersion()){
    setToken(null);
    window.location.replace("/");
  }
}
if(typeof window!=="undefined"){
  window.addEventListener("storage",e=>{if(e.key===accountKey)syncAccount()});
  window.addEventListener("pageshow",e=>{if(e.persisted)syncAccount()});
}
if (typeof window !== "undefined") window.addEventListener("storage", e => { if (e.key === signOutKey && e.newValue === "1") setToken(null); });
let refreshing: Promise<boolean> | null = null;
const listeners = new Set<(signedIn: boolean) => void>();

export const onAuthChange = (fn: (signedIn: boolean) => void) => { listeners.add(fn); return () => listeners.delete(fn); };
export const signedIn = () => token !== null;

function setToken(t: string | null) {
  ++authRevision;
  const was = token !== null;
  token = t;
  if (was !== (t !== null)) listeners.forEach((fn) => fn(t !== null));
}

async function parse(res: Response): Promise<unknown> {
  // тело читаем всегда, даже пустое: иначе Chromium считает запрос незавершённым
  // и обрывает его при переходе на другую страницу
  if (res.status === 204) { await res.arrayBuffer().catch(() => null); return null; }
  const type = res.headers.get("Content-Type") ?? "";
  return type.includes("application/json") ? res.json() : res.text();
}

// refresh — один на все параллельные запросы, иначе ротация токена
// сочтёт второй запрос повторным использованием и завершит сеанс.
export async function withSessionDeadline<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try { return await operation(controller.signal); }
  finally { clearTimeout(timer); }
}

export function refresh(): Promise<boolean> {
  const rotate = async (signal: AbortSignal) => {
      if(accountVersion!==readAccountVersion()){syncAccount();return false}
      if (explicitlySignedOut()) { setToken(null); return false; }
      const revision = authRevision;
      const res = await fetch("/api/v1/auth/refresh", { method: "POST", credentials: "same-origin", signal });
      if (revision !== authRevision || explicitlySignedOut()) return signedIn() && !explicitlySignedOut();
      if (res.status === 401) { setToken(null); return false; }
      if (!res.ok) throw new ApiError(res.status, "refresh_unavailable", "Не удалось восстановить сеанс. Попробуйте ещё раз.");
      const body = (await res.json()) as { access_token: string };
      if (revision !== authRevision || explicitlySignedOut()) return signedIn() && !explicitlySignedOut();
      if (typeof body.access_token !== "string" || !body.access_token) throw new Error("Сервер вернул некорректный сеанс");
      setToken(body.access_token);
      return true;
  };
  // Cookies are shared by tabs. Serialize rotation across tabs where Web Locks
  // are available, so simultaneous startup cannot reuse an old refresh token.
  refreshing ??= withSessionDeadline(async (signal): Promise<boolean> => {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return await navigator.locks.request("socialnet-refresh", { signal }, () => rotate(signal));
    }
    return await rotate(signal);
  }).finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T = unknown>(method: string, path: string, body?: unknown, retry = true, signal?: AbortSignal): Promise<T> {
  const accountAtStart=accountVersion;
  // Only a narrow set of successful mutations can enter the local journal.
  // Never forward headers, request/response bodies, or search parameters.
  const done = typeof window !== "undefined" && method !== "GET" &&
    /^(?:\/posts|\/bookmarks\/post|\/users\/me)(?:\/|$)/.test(path)
    ? window.snActivityAction?.(method, path.split("?")[0]) : undefined;
  const headers: Record<string, string> = {};
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch("/api/v1" + path, { method, headers, body: payload, credentials: "same-origin", signal });
  let data: unknown;
  try { data = await parse(res); }
  catch (error) {
    // A proxy can return an empty/malformed error body. Preserve HTTP status
    // and Retry-After; a successful but unreadable upload remains ambiguous.
    if (res.ok) throw error;
    data = null;
  }
  // Consume the rejected response before retrying. Leaving its body unread
  // keeps the original request alive even after the retry succeeds.
  if (res.status === 401 && retry && !path.startsWith("/auth/")) {
    if (accountAtStart===accountVersion && await refresh() && accountAtStart===accountVersion && accountAtStart===readAccountVersion()) return api<T>(method, path, body, false, signal);
  }
  if (!res.ok) {
    const e = (data as ApiErrorBody | null)?.error;
    const error = new ApiError(res.status, e?.code ?? "http_" + res.status, e?.message ?? res.statusText, e?.fields ?? {});
    const after = res.headers.get("Retry-After");
    if (after) { const seconds = Number(after); const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(after) - Date.now(); if (Number.isFinite(delay)) error.retryAfterMs = Math.max(0, delay); }
    throw error;
  }
  const created = path === "/posts" ? data as {id?:number; status?:string} | null : null;
  done?.(created?.status ? undefined : created?.id);
  return data as T;
}

export const get = <T>(path: string, signal?: AbortSignal) => api<T>("GET", path, undefined, true, signal);
export const post = <T = unknown>(path: string, body?: unknown) => api<T>("POST", path, body);
export const del = <T = unknown>(path: string) => api<T>("DELETE", path);
export const patch = <T = unknown>(path: string, body?: unknown) => api<T>("PATCH", path, body);
export const put = <T = unknown>(path: string, body?: unknown) => api<T>("PUT", path, body);

export async function login(email: string, password: string, remember = true): Promise<{ mfa_token?: string }> {
  const r = await api<{ access_token?: string; mfa_required?: boolean; mfa_token?: string }>("POST", remember ? "/auth/login" : "/auth/login?session=browser", { email, password });
  if (r.mfa_required) return { mfa_token: r.mfa_token };
  acceptLogin(r.access_token!);
  return {};
}

export async function verify2FA(mfa_token: string, code: string, remember = true) {
  const backup = code.includes("-") || code.length > 8;
  const r = await api<{ access_token: string }>("POST", remember ? "/auth/2fa/verify" : "/auth/2fa/verify?session=browser", backup ? { mfa_token, backup_code: code } : { mfa_token, code });
  acceptLogin(r.access_token);
}

export async function register(fields: { email: string; username: string; password: string; first_name: string; last_name: string; age_confirmed: boolean; accept_terms: boolean; pd_consent: boolean }) {
  const r = await api<{ access_token: string }>("POST", "/auth/register", {...fields, source:entrySource()});
  acceptLogin(r.access_token);
}

// Вход по QR-коду: новое устройство показывает код и ждёт подтверждения с телефона.
export interface QRLoginStart { id: string; poll_token: string; url: string; expires_at: string; qr_svg: string }
export const qrLoginStart = () => api<QRLoginStart>("POST", "/auth/qr/start");
export async function qrLoginPoll(id: string, poll_token: string): Promise<boolean> {
  const r = await api<{ status?: string; access_token?: string }>("POST", "/auth/qr/poll", { id, poll_token });
  if (!r.access_token) return false;
  acceptLogin(r.access_token);
  return true;
}

export async function logout() {
  rememberSignOut(true);
  try{localStorage.removeItem("sn-offline-owner")}catch{}
  let redirect = "";
  try { try { const result = await api<{url:string}>("POST", "/auth/oidc/logout"); redirect=result.url; } catch { await api("POST", "/auth/logout"); } } finally {
    setToken(null);
    // маршруты, сохранённые для офлайна, не остаются на чужом устройстве
    if (typeof caches !== "undefined") { for(const name of await caches.keys()) if((name.startsWith("sn-offline-music-")||name.startsWith("sn-offline-video-")||name.startsWith("sn-motion-"))) await caches.delete(name); await caches.delete("sn-offline-routes").catch(() => false); await caches.delete("sn-offline-tiles").catch(() => false); }
    if(redirect) window.location.assign(redirect);
  }
}

export async function upload<T>(path: string, file: File, fields: Record<string, string> = {}, signal?: AbortSignal): Promise<T> {
  const fd = new FormData();
  if (path === "/media" && !fields.purpose) fd.append("purpose", "photo");
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append("file", file);
  return api<T>("POST", path, fd, true, signal);
}

export const fullName = (u: UserCard) => [u.first_name, u.last_name].filter(Boolean).join(" ") || u.username;

// fetchBlob — бинарный ответ с авторизацией (голосовые сообщения).
export async function fetchBlob(path: string, retry = true, progress?: (percent:number|null)=>void): Promise<Blob> {
  const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: "same-origin" });
  if (res.status === 401 && retry && (await refresh())) return fetchBlob(path, false, progress);
  if (!res.ok) throw new ApiError(res.status, "http_" + res.status, res.statusText);
  if(!progress || !res.body) return res.blob();
  // A compressed body is decoded by fetch before the reader sees it.
  const length=res.headers.has("Content-Encoding") ? 0 : Number(res.headers.get("Content-Length"));
  const reader=res.body.getReader();
  const chunks:BlobPart[]=[];
  let size=0;
  try {
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      chunks.push(new Uint8Array(value));
      progress(length>0?Math.min(99,Math.floor(100*size/length)):null);
    }
  } finally { reader.releaseLock(); }
  if(length>0 && !res.headers.has("content-encoding") && size!==length)throw new Error("Файл загрузился не полностью.");
  return new Blob(chunks,{type:res.headers.get("Content-Type")||""});
}

let nextTransfer=0;
export type TransferNotice = {id:number; name:string; state:"start"|"progress"|"sent"|"error"; percent:number|null};

// saveFile — скачать документ: он закрыт токеном, поэтому не простой ссылкой.
export async function saveFile(path: string, name: string) {
  const id=++nextTransfer;
  let last:number|null=null;
  function notify(state:TransferNotice["state"],percent:number|null=null) {
    window.dispatchEvent(new CustomEvent<TransferNotice>("sn-file-transfer",{detail:{id,name,state,percent}}));
  }
  notify("start");
  try {
    const blob=await fetchBlob(path,true,percent=>{
      if (percent!==last) { last=percent; notify("progress",percent); }
    });
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url; a.download=name;
    try { document.body.appendChild(a); a.click(); }
    finally {
      setTimeout(()=>a.remove(),0);
      setTimeout(()=>URL.revokeObjectURL(url),60_000);
    }
    notify("sent");
  } catch (error) {
    notify("error");
    throw error;
  }
}

export function fileSize(n: number): string {
  if (n < 1024) return `${n} Б`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} КБ`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} МБ`;
}
