// Durable phase policy. Source revisions are hashes; URLs never enter receipts.
globalThis.SocialnetImportQueue = {
 ready(state, revision, now=Date.now()) {
  if (!state || state.revision !== revision) return true;
  if (['done','failed','waiting_source'].includes(state.status)) return false;
  return (state.next || 0) <= now;
 },
 failure(error, previous, revision, now=Date.now()) {
  const code=Number(error.status)||Number(/HTTP\s+(\d{3})/.exec(error.message||'')?.[1])||0;
  const attempts=(previous?.revision===revision ? previous.attempts||0 : 0)+1;
  const transient=!code||[408,425,429,500,502,503,504].includes(code);
  const status=[403,404].includes(code)?'waiting_source':transient&&attempts<5?'retry':'failed';
  const delay=Math.max(10000*Math.pow(2,attempts-1),Number(error.retryAfterMs)||0,code===429?30000:0);
  return {status,revision,attempts,next:now+delay,code,message:String(error.message||'Не удалось завершить этап').replace(/https?:\/\/\S+/g,'[ссылка скрыта]').slice(0,300)};
 }
};
