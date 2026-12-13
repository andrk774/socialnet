const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const api=import('data:text/javascript;base64,'+fs.readFileSync(__dirname+'/../../web/static/app/api.js').toString('base64'));
async function withResponse(response,fn){const previous=global.fetch;global.fetch=async()=>response;try{await fn(await api);}finally{global.fetch=previous;}}
test('real API client preserves 429 and Retry-After even with an empty JSON error',async()=>{
 await withResponse(new Response('',{status:429,headers:{'content-type':'application/json','retry-after':'60'}}),async({post,ApiError})=>{
  await assert.rejects(post('/tracks',{}),e=>e instanceof ApiError&&e.status===429&&e.retryAfterMs===60000);
 });
});
test('real API client accepts a Retry-After date on a temporary error',async()=>{
 await withResponse(new Response('Unavailable',{status:503,headers:{'retry-after':new Date(Date.now()+60000).toUTCString()}}),async({post,ApiError})=>{
  await assert.rejects(post('/tracks',{}),e=>e instanceof ApiError&&e.status===503&&e.retryAfterMs>57000&&e.retryAfterMs<=60000);
 });
});
test('unreadable successful upload remains ambiguous for receipt reconciliation',async()=>{
 await withResponse(new Response('',{status:201,headers:{'content-type':'application/json'}}),async({post,ApiError})=>{
  await assert.rejects(post('/tracks',{}),e=>!(e instanceof ApiError));
 });
});
