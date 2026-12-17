// A retry after a lost response must refer to the same checkout, including
// after a reload of this tab. Never persist the payment URL or receipt.
interface Attempt { key:string; order?:string }
const memory = new Map<string,Attempt>();
const slot=(user:number,pack:string)=>`sn-checkout:${user}:${pack}`;

function read(name:string):Attempt|undefined {
  if (memory.has(name)) return memory.get(name);
  try {
    const record = JSON.parse(sessionStorage.getItem(name) || "null");
    if (typeof record?.key==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(record.key)) return record;
  } catch { /* Keep the in-memory attempt when browser storage is disabled. */ }
  return undefined;
}

function write(name:string,attempt?:Attempt) {
  if (attempt) memory.set(name,attempt); else memory.delete(name);
  try {
    if (attempt) sessionStorage.setItem(name,JSON.stringify(attempt));
    else sessionStorage.removeItem(name);
  } catch { /* storage unavailable */ }
}

export function startPurchase(user:number,pack:string):string {
  const name=slot(user,pack);
  const attempt=read(name) ?? {key:crypto.randomUUID()};
  write(name,attempt);
  return attempt.key;
}

export function trackPurchase(user:number,pack:string,key:string,order:string,status:string) {
  const name=slot(user,pack);
  if (read(name)?.key!==key) return;
  if (status==="pending" || status==="created") write(name,{key,order});
  else write(name);
}

export function finishPurchase(user:number,pack:string,order:string,status:string) {
  const name=slot(user,pack);
  if (status!=="created" && status!=="pending" && read(name)?.order===order) write(name);
}
