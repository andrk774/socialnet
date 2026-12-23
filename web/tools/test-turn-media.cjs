// Disposable loopback TURN, two relay-only Chromium peers, synthetic tracks.
if (!process.env.TURNSERVER) { console.log("SKIP set TURNSERVER to a local coturn binary"); process.exit(0); }
const transport = process.env.TURN_TEST_TRANSPORT || "udp";
if (!["tcp","udp"].includes(transport)) throw Error("Expected tcp or udp");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { spawn } = require("node:child_process");
const { randomBytes, randomInt } = require("node:crypto");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");
const fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const root = path.resolve(__dirname, "../static");
const server = http.createServer((req,res)=>{
  if(req.url==="/")return res.writeHead(200,{"Content-Type":"text/html"}).end("<title>Local media</title>");
  if(!/^\/(app|vendor)\/[a-z0-9_./-]+\.js$/i.test(req.url))return res.writeHead(404).end();
  const file=path.resolve(root,"."+req.url);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return res.writeHead(404).end();
  res.setHeader("Content-Type","text/javascript");
  if(req.url==="/app/conference.js")return res.end("export const CallRoomsCard=()=>null;");
  res.end(fs.readFileSync(file));
});
(async()=>{
  const dir=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"relay-"));
  const credential=randomBytes(24).toString("hex"),port=randomInt(20100,29800);
  let processError,browser;
  const turn=spawn(process.env.TURNSERVER||"turnserver",["-n","--listening-ip=127.0.0.1","--relay-ip=127.0.0.1",
    "--listening-port="+port,"--min-port=49160","--max-port=49200",...(transport==="udp"?["--no-tcp"]:[]),"--no-tcp-relay",
    "--no-tls","--no-dtls","--no-cli","--no-multicast-peers","--allow-loopback-peers",
    "--lt-cred-mech","--user=demo:"+credential,"--realm=drill.test","--relay-threads=1",
    "--no-software-attribute","--log-file=stdout","--pidfile="+path.join(dir,"turn.pid")],{cwd:dir,stdio:"ignore"});
  turn.on("error",e=>{processError=e.code});
  try{
    server.listen(0,"127.0.0.1");await once(server,"listening");
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,
      args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
    if(processError||turn.exitCode!==null)throw Error("Local coturn startup failed "+(processError||turn.exitCode));
    const page=await browser.newPage();page.on("console",m=>{if(m.text().startsWith("ICE "))console.log(m.text())});
    await page.goto("http://127.0.0.1:"+server.address().port+"/");
    const result=await page.evaluate(async ({port,credential,transport})=>{
      const {gather}=await import("/app/calls.js");
      const settings={iceTransportPolicy:"relay",iceServers:[{urls:"turn:127.0.0.1:"+port+"?transport="+transport,username:"demo",credential}]};
      const peers=[new RTCPeerConnection(settings),new RTCPeerConnection(settings)];
      const [a,b]=peers, tracks=[];
      try{
        for(const peer of peers){
          peer.onicecandidateerror=e=>console.log("ICE "+e.errorCode+" "+e.errorText);
          const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:{width:320,height:240}});
          for(const track of stream.getTracks()){tracks.push(track);peer.addTrack(track,stream)}
        }
        await a.setLocalDescription(await a.createOffer());await gather(a);
        await b.setRemoteDescription(a.localDescription);
        await b.setLocalDescription(await b.createAnswer());await gather(b);
        await a.setRemoteDescription(b.localDescription);
        async function stats(pc){
          const all=await pc.getStats(), rows=[...all.values()];
          const pair=all.get(rows.find(r=>r.type==="transport")?.selectedCandidatePairId);
          const local=all.get(pair?.localCandidateId),remote=all.get(pair?.remoteCandidateId);
          const inbound=kind=>rows.find(r=>r.type==="inbound-rtp"&&r.kind===kind);
          return {relay:pair?.state==="succeeded"&&local?.candidateType==="relay"&&remote?.candidateType==="relay"
            &&local?.relayProtocol===transport&&local?.protocol==="udp",
            audioBytes:inbound("audio")?.bytesReceived||0,videoFrames:inbound("video")?.framesDecoded||0};
        }
        for(let i=0;i<70;i++){
          const report=await Promise.all(peers.map(stats));
          if(report.every(s=>s.relay&&s.audioBytes>0&&s.videoFrames>=5))return report;
          await new Promise(r=>setTimeout(r,200));
        }
        throw Error("No bidirectional TURN relay with decoded media");
      }finally{peers.forEach(pc=>pc.close());tracks.forEach(t=>t.stop())}
    },{port,credential,transport});
    console.log("PASS local TURN",transport,JSON.stringify(result));
  }finally{
    if(turn.pid&&turn.exitCode===null){
      const stopped=once(turn,"exit");
      turn.kill();await Promise.race([stopped,sleep(1200)]);
      if(turn.exitCode===null&&!turn.signalCode)turn.kill("SIGKILL");
    }
    server.close();await browser?.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e.message);process.exitCode=1});
