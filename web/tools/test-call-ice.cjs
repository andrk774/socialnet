// Run on loopback only. No real camera, microphone, signalling service or TURN account.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '../static');
const server = http.createServer((req,res) => {
  if(req.url === '/') { res.setHeader('Content-Type','text/html'); return res.end('<!doctype html><title>ICE</title>'); }
  const file = path.resolve(root, '.' + new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.setHeader('Content-Type','text/javascript');
  if(req.url==='/app/conference.js') return res.end('export const CallRoomsCard=()=>null;');
  res.end(fs.readFileSync(file));
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH});
    const page=await browser.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    const outcomes=await page.evaluate(async()=>{
      const {gather}=await import('/app/calls.js');
      const original=window.setTimeout;
      const test=async(type, event, closed=false)=>{
        const peer=Object.assign(new EventTarget(),{
          iceGatheringState:'gathering',signalingState:'stable',
          localDescription:{sdp:'v=0\r\n'+(type?'a=candidate:1 1 udp 123 127.0.0.1 4000 typ '+type+'\r\n':'')}
        });
        const op=gather(peer);
        if(closed) peer.signalingState='closed';
        if(event==='icegatheringstatechange')peer.iceGatheringState='complete';
        if(event)peer.dispatchEvent(event==='icecandidate'?new RTCPeerConnectionIceEvent(event):new Event(event));
        return op.then(()=>true,()=>false);
      };
      let simulated;
      try{
        window.setTimeout=(fn,ms)=>original(fn,ms===15000?60:10);
        simulated=await Promise.all([test('host'),test('srflx'),test('relay'),test('',null),
          test('host','signalingstatechange',true),test('host','icecandidate'),test('','icegatheringstatechange')]);
      }finally{window.setTimeout=original;}
      return simulated;
    });
    assert.deepEqual(outcomes,[true,true,true,false,false,true,false]);
    console.log('PASS 7 ICE outcomes in Chromium');
  }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
