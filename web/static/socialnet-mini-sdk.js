// socialnet Mini Apps SDK v1. Never sends account tokens to the frame.
export function request(method) {
 if (window.parent === window) return Promise.reject(new Error("Open this app inside socialnet"));
 const id = crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  const receive=e=>{if(e.source!==window.parent||e.data?.channel!=="socialnet-mini-v1"||e.data.id!==id)return;cleanup();e.data.error?reject(new Error(e.data.error)):resolve(e.data.result)};
  const timer=setTimeout(()=>{cleanup();reject(new Error("Host did not respond"))},5000);
  const cleanup=()=>{clearTimeout(timer);window.removeEventListener("message",receive)};
  window.addEventListener("message",receive);
  window.parent.postMessage({channel:"socialnet-mini-v1",id,method},"*");
 });
}
export const ready=()=>request("ready");
export const environment=()=>request("environment");
