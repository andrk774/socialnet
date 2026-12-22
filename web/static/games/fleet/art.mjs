// Procedural polar seascape, generated once. Effects have no game state.
function random(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}
const tau=Math.PI*2;
function poly(c,color,...points){
  c.fillStyle=color;
  c.beginPath();
  points.forEach(([x,y])=>c.lineTo(x,y));
  c.closePath();
  c.fill();
}
function gradient(c,y,h,colors) {
  const g=c.createLinearGradient(0,y,0,y+h);
  colors.forEach(([pos,color])=>g.addColorStop(pos,color));
  return g;
}
export function landscape(canvas) {
  const w=canvas.width=1800,h=canvas.height=1060, horizon=425;
  const c=canvas.getContext('2d'), rng=random(314159);
  c.fillStyle=gradient(c,0,horizon,[[0,'#020f22'],[.42,'#082443'],[.86,'#205371'],[1,'#598ca4']]);
  c.fillRect(0,0,w,horizon);
  for(let i=0;i<1300;i++){
    c.fillStyle='rgba(189,236,255,'+(rng()*.8)+')';
    const s=rng()**3*1.9+.3;
    c.fillRect(rng()*w,rng()*350,s,s);
  }
  c.globalCompositeOperation='screen';
  for(let k=0;k<3;k++){
    for(let x=0;x<w;x++){
      const m=x/240+k*.68;
      const edge=175+45*k+Math.sin(m*2)*42+Math.sin(m*5)*14+Math.sin(m*.85)*40;
      const intensity=(.05+rng()*.045)*(1+Math.cos(m*2.8))*(.7+Math.sin(m*12)*.15);
      const g=c.createLinearGradient(x,edge,x+60,edge-195-rng()*60);
      g.addColorStop(0,'rgba(20,225,197,0)');
      g.addColorStop(.2,'rgba(35,248,189,'+intensity+')');
      g.addColorStop(.46,'rgba(15,196,211,'+intensity*.76+')');
      g.addColorStop(1,'rgba(85,108,241,0)');
      poly(c,g,[x,edge],[x+1,edge],[x+85,edge-300],[x+84,edge-300]);
    }
  }
  c.globalCompositeOperation='source-over';
  // Jagged ridges with cold highlights on the sunward faces.
  for(let layer=0; layer<3; layer++){
    let x=-200;
    while(x<w){
      const width=140+200*rng(), height=60+(100+Math.abs(x-w*.5)*.1)*rng()-layer*18;
      const top=x+width*(.3+.35*rng()),y=horizon-height;
      const left=[x,horizon],right=[x+width,horizon],peak=[top,y];
      const edge=[],edge2=[];
      for(let i=0;i<45;i++){
        const u=i/45;
        edge.push([x+(top-x)*u,horizon-height*u+rng()*11]);
        edge2.push([top+(x+width-top)*u,y+height*u+rng()*13]);
      }
      poly(c,['#38607c','#234360','#112e4a'][layer],left,...edge,peak,...edge2,right);
      for(let n=0;n<30;n++){
        const i=Math.floor(rng()*20);
        const p=edge2[i],q=edge2[i+1];
        poly(c,['#85b4c7','#6393ae','#365f80'][layer],p,q,[p[0]+rng()*20-34,p[1]+rng()*(height*.48)]);
      }
      poly(c,['#305472','#1b3956','#09233e'][layer],left,...edge,peak,[top+width*.05,horizon]);
      for(let i=26;i<45;i++) {
        const p=edge[i];
        poly(c,'#91cae340',p,[p[0]+7,p[1]+4],[p[0]-rng()*36,p[1]+rng()*27]);
      }
      x+=width*.61;
    }
  }
  c.fillStyle=gradient(c,horizon,h-horizon,[[0,'#326382'],[.11,'#134263'],[.5,'#07243e'],[1,'#020e20']]);
  c.fillRect(0,horizon,w,h-horizon);
  for(let n=0;n<12000;n++){
    const z=rng()**2,x=rng()*w,y=horizon+z*(h-horizon);
    c.fillStyle=n%2?'#051b383d':'#78cddd25';
    c.fillRect(x,y,(.5+z*4)*rng()*12,1+z*1.5);
  }
  for(let n=0;n<170;n++){
    const z=rng()**2,x=rng()*w,y=horizon+z*570,b=(z+.08)*rng()*130+6;
    poly(c,'#326783',[x-b,y],[x+b*.8,y],[x+b*.45,y+b*.15],[x-b*.6,y+b*.1]);
    poly(c,'#89c6d7',[x-b,y],[x-b*.4,y-b*.05],[x+b*.35,y-b*.07],[x+b*.8,y],[x-b*.3,y+b*.044]);
  }
  c.fillStyle=gradient(c,0,h,[[0,'#010d1d66'],[.33,'#01142e26'],[.5,'#01122a40'],[1,'#010e21de']]);
  c.fillRect(0,0,w,h);
}

export function sea(canvas,seed) {
  const c=canvas.getContext('2d'),w=canvas.width=canvas.height=640,rng=random(seed);
  c.fillStyle=gradient(c,0,w,[[0,'#104968'],[.6,'#0a3859'],[1,'#0c4363']]);
  c.fillRect(0,0,w,w);
  // Blend noise at multiple scales to suggest wind and water depth.
  const tile=document.createElement('canvas'), ctx=tile.getContext('2d');
  for(let side=5;side<800;side*=2){
    tile.width=side;tile.height=side*2;
    const map=ctx.createImageData(side,side*2);
    for(let i=0;i<map.data.length;i+=4){
      const light=rng();
      map.data.set(light>.55?[15,171,195,(light-.55)*95]:[0,11,38,(.55-light)*118],i);
    }
    ctx.putImageData(map,0,0);
    c.drawImage(tile,0,0,w,w);
  }
  const g=c.createRadialGradient(320,310,30,320,320,415);
  g.addColorStop(0,'#3798ae1c');g.addColorStop(1,'#001a334d');
  c.fillStyle=g;c.fillRect(0,0,w,w);
}

// Top-down models in ship-local coordinates. Bow always points right.
function ship(c,parts,enemy) {
  const len=parts*100-10, width=parts*3+18, stripe=enemy?'#ff8169':'#29f0df';
  const hull=[[4,-width*.57],[12,-width*.83],[len*.73,-width*.83],[len*.89,-width*.52],[len-1,0],
    [len*.89,width*.52],[len*.73,width*.83],[12,width*.83],[4,width*.57]];
  c.save();
  c.shadowColor='#000b18';c.shadowBlur=12;c.shadowOffsetY=8;
  poly(c,'#081c35',...hull);
  c.restore();
  for (let i=0;i<2;i++){
    c.save();
    if(i) c.scale(1,-1);
    poly(c,'#a3ebf166',[0,-width*.88],[len*.69,-width*.89],[len*.92,-width*.4],[len*.68,-width*.98],[6,-width*1.07]);
    for(let j=0;j<parts*12;j++){
      c.fillStyle='#bcffff69';
      c.fillRect((j*57)%(len*.74),-width-2-4*Math.sin(j*6.5),j%6+1,1.7);
    }
    c.restore();
  }
  poly(c,gradient(c,-width,width*2,[[0,'#e1ffff'],[.48,'#709db5'],[.6,'#477791'],[1,'#8dbacb']]),...hull);
  c.strokeStyle='#071a2b';c.lineWidth=3;c.stroke();
  c.save();c.clip();
  for(let i=16;i<len;i+=9){c.fillStyle='#243f572b';c.fillRect(i,-width,1,width*2)}
  for(const x of [15,len*.72,len*.76]){
    c.fillStyle=stripe;c.fillRect(x,-width,6,width*2);
  }
  c.fillStyle='#162941';c.fillRect(9,-width*.6,len*.63,width*1.2);
  c.fillStyle='#436c85';c.fillRect(11,-width*.54,len*.62,width*1.08);
  for(const y of [-width*.73,width*.65]){
    c.fillStyle='#f3ffff';c.fillRect(13,y,len*.65,1.7);
    for(let x=23;x<len*.65;x+=14){c.fillStyle='#0b2134';c.fillRect(x,y,6,2.5)}
  }
  c.restore();
  const box=(x,y,w,h,color)=>{
    c.fillStyle='#09223a';c.fillRect(x-2,y-2,w+4,h+6);
    c.fillStyle=color;c.fillRect(x,y,w,h);
    c.fillStyle='#e5ffff';c.fillRect(x,y,w,2);
    c.fillStyle='#25465c';c.fillRect(x,y+h-3,w,3);
  };
  const circle=(x,y,r,color)=>{
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
  };
  function cannon(x,dir) {
    circle(x,0,16,'#10283f');circle(x,0,13,'#608096');
    for(const y of [-5,1]) {c.fillStyle='#132c40'; c.fillRect(x,y,dir*27,5);c.fillStyle='#c5e0ea';c.fillRect(x,y,dir*26,2)}
    box(x-8,-9,16,18,'#a8c6d2');
  }
  const bridge=len*.56;
  if(parts===4){
    box(14,-17,58,34,'#345970');c.strokeStyle='#f5feff';c.lineWidth=1.4;
    c.beginPath();c.arc(42,0,13,0,tau);c.stroke();
    c.fillStyle='#fff';c.font='bold 15px sans-serif';c.fillText('H',36,5);
    cannon(112,-1);
  }else cannon(46,-1);
  if(parts>2){
    box(bridge-68,-13,38,26,'#7296ac');
    for(let i=0;i<4;i++){c.fillStyle='#18344d';c.fillRect(bridge-64+8*i,-9,4,18)}
  }
  box(bridge-22,-width*.57,39,width*1.14,'#c0d8df');
  box(bridge-11,-10,17,20,'#557a94');
  c.fillStyle='#103b54';c.fillRect(bridge+10,-width*.41,5,width*.82);
  c.fillStyle=stripe;c.fillRect(bridge+11,-width*.37,2,width*.74);
  circle(bridge-5,0,8,'#17344d');circle(bridge-5,0,5,'#c2f1fa');
  cannon(len*.8,1);
  if(parts===4) cannon(len*.67,1);
}
export function fleetArt(canvas,fleet,enemy) {
  const c=canvas.getContext('2d');
  canvas.width=canvas.height=960;
  c.scale(1.2,1.2);
  for(const s of fleet){
    c.save();
    c.translate((s[0]%8)*100+50,(s[0]>>3)*100+50);
    if(s[1]-s[0]===8)c.rotate(Math.PI/2);
    c.translate(-45,0);
    ship(c,s.length,enemy);
    c.restore();
  }
}
