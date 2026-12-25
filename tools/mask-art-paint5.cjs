// SocialNet · Paint5. Author in face-width units (100 = one face).
// The light is above the eyes. Keep silhouette, inset colour and glints separate
// so that the web and Android renderers can shade each material in all looks.
const profiles = require('./paint5-materials.json');
const art = {};
module.exports = art;
const white='#fff8e6', ice='#affff7', gold='#ffcd56', pink='#ff679b', aqua='#26e8e3';
const round = n => Math.round(n * 10) / 10;
function mix(a,b,t) {
  const channel = (s,i) => parseInt(s.slice(i,i+2),16);
  return '#'+[1,3,5].map(i=>Math.round(channel(a,i)*(1-t)+channel(b,i)*t).toString(16).padStart(2,'0')).join('');
}
function transform(d,x,y,s=1,degrees=0) {
  const a=degrees*Math.PI/180, c=s*Math.cos(a), b=s*Math.sin(a);
  return d.replace(/(-?[\d.]+) (-?[\d.]+)/g,(_,u,v)=>round(x+u*c-v*b)+' '+round(y+u*b+v*c));
}
function poly(points) {return 'M'+points.map(p=>p.map(round).join(' ')).join('L')+'Z'}
function oval(x,y,r,h=r) {
  const a=r*.5523,b=h*.5523;
  const p=(u,v)=>round(x+u)+' '+round(y+v);
  return 'M'+p(0,-h)+'C'+p(a,-h)+' '+p(r,-b)+' '+p(r,0)+'C'+p(r,b)+' '+p(a,h)+' '+p(0,h)+
    'C'+p(-a,h)+' '+p(-r,b)+' '+p(-r,0)+'C'+p(-r,-b)+' '+p(-a,-h)+' '+p(0,-h)+'Z';
}
function star(x,y,r,n=4,tilt=0,inner=.37) {
  return poly(Array.from({length:n*2},(_,i)=>{
    const a=Math.PI*(i/n+tilt/180), b=i%2?r*inner:r;
    return [x+b*Math.sin(a),y-b*Math.cos(a)];
  }));
}
const heart=(x,y,r,a=0)=>transform('M0 10C-3 7 -14 0 -9 -7Q-5 -12 0 -6Q5 -12 9 -7C14 0 3 7 0 10Z',x,y,r/10,a);
const leaf=(x,y,r,a)=>transform('M0 0Q-10 -10 0 -20Q10 -9 0 0Z',x,y,r/20,a);
const drop=(x,y,r,a=0)=>transform('M0 -11C0 -9 -7 -2 -7 2C-7 12 7 12 7 2C7 -2 0 -9 0 -11Z',x,y,r/10,a);
let layers,offset,ink,base,rim,shine,gloss;
function begin(id,source) {
  const p=profiles[source];
  ink=mix(p.shade,'#271635',.49);
  base=p.enamel;
  rim=mix(p.rim,white,.33);
  shine=white+Math.round(226-p.rough*.45+p.metal*.32).toString(16);
  gloss=round(.8+p.rough/185);
  layers=art[id]=[];
  offset=['cat','crown','hearts'].includes(id)?41:id==='aurora'?-9:0;
}
function put(color,d,stroke=0,both=false){
  layers.push([color,offset?transform(d,0,offset):d,stroke,both]);
}
const pair=(color,d,w=0)=>put(color,d,w,true);
function badge(color,d,both=false,border=ink,w=3.6){
  put(border,d,w,both);put(color,d,0,both);
}
const glint=(d,both=false)=>put(shine,d,gloss,both);
const spark=(x,y,r,both=false)=>put(white,star(x,y,r,4,0,.28),0,both);
function gem(x,y,r,color,both=false){
  badge(color,poly([[x,y-r],[x+.72*r,y],[x,y+r],[x-.72*r,y]]),both,rim,2.7);
  put('#ffffff98',poly([[x,y-r],[x,y+.2*r],[x-.72*r,y]]),0,both);
}
function blossom(x,y,r,color,both=false){
  const shape=Array.from({length:5},(_,i)=>leaf(x,y,r,i*72+15)).join('');
  badge(color,shape,both,white,1.6);
  put(gold,oval(x,y,r*.32),0,both);
}
function ears(outside,inside,coat,lining){
  badge(coat,outside,true);
  pair(lining,inside);
}
function muzzle(nose=ink,fur=white){
  pair(fur,oval(6.6,21,8.2,5.5));
  pair(ink,'M8 19L8.1 19M11 22L11.1 22M6 23L6.1 23',1.5);
  put(nose,'M-6 16C-7 12 7 12 6 16Q0 25 -6 16Z');
  glint('M-3 15Q-2 14 0 15');
}
function whiskers(color){
  pair(color,'M17 19Q31 15 48 16M18 22Q33 22 43 27M17 25L32 32',1.7);
}
const tuft='M16 -34Q19 -55 41 -69Q53 -73 51 -22L40 -26L45 -29Q29 -35 16 -34Z';
const tuftIn='M24 -37Q29 -48 42 -60L46 -34L39 -39L40 -35Q32 -38 24 -37Z';
const patches='M4 -2C9 -22 39 -22 41 -1C42 14 21 21 9 11Q4 6 4 -2Z'+oval(21,0,13.7,8.7);

// Animals — folded edges, ear tufts, jewellery and whisker pads.
begin('cat','Robot');
ears(tuft,tuftIn,'#352949','#ff87af');
pair('#ffcbdb','M31 -40L41 -53L39 -40L36 -44Z');
glint('M21 -40Q28 -57 42 -65',true);
put(gold,'M38 -26C34 -17 49 -13 47 -25',3);
spark(44,-17,5);
pair('#ff80a589',oval(29,16,11,5));
whiskers(ink);
put(pink,heart(0,17,5));
pair(ink,'M0 21Q4 26 9 22',1.5);

begin('fox','Titan');
ears('M8 -28Q17 -50 50 -66Q56 -43 45 -9Z','M19 -33L45 -57Q49 -36 42 -22Z',ink,base);
pair(white,'M26 -29L41 -46L42 -31L39 -34L38 -24Z');
badge('#f46824','M0 -31Q26 -32 51 -18L43 -10L52 -7L36 13L12 14L0 22L-12 14L-36 13L-52 -7L-43 -10L-51 -18Q-26 -32 0 -31Z'+oval(21,0,16,10)+oval(-21,0,16,10));
pair(white,'M2 18Q22 6 31 9L50 -4L43 6L51 4Q36 25 2 21Z');
pair(ink,'M7 -6Q21 -18 42 -13L35 -7Q18 -13 7 -6Z');
put(white,'M-4 -25L0 -28L4 -25L0 -10Z');
gem(0,-19,5,'#d83e37');
muzzle();

begin('puppy','Titan');
ears('M17 -34C36 -67 65 -44 62 -16C61 3 56 14 45 7Q37 2 43 -27Z','M45 -32C59 -26 60 7 49 4Q44 2 45 -32Z','#a45334','#683639');
glint('M25 -38Q48 -54 58 -28',true);
put('#b86735bc','M5 -2C1 -29 39 -26 39 -3C40 23 11 16 5 -2Z'+oval(21,0,13,8));
badge('#ff7890','M-6 23L7 23Q9 39 1 38Q-6 38 -6 23Z',false,ink,2);
put('#bd3958','M1 27L1 33',1.6);
muzzle(ink,'#ffe4b9');

begin('panda','Palace');
ears(oval(34,-41,18),oval(34,-40,11),'#202038','#62537a');
pair('#ffe2d7','M27 -36Q33 -49 43 -40Q32 -40 27 -36Z');
pair(ink,patches);
glint('M10 -10Q19 -18 31 -13',true);
pair('#ff92a7',oval(31,13,7,3));
muzzle(ink,white);
put(base,leaf(-22,-38,22,-76)+leaf(-22,-38,19,-6));
put('#99e590','M-22 -38L-37 -42M-22 -38L-23 -50',1.6);

begin('bunny','Palace');
ears('M12 -39C9 -60 9 -97 26 -95C45 -92 36 -55 29 -35Z','M18 -42Q14 -90 26 -87Q36 -86 25 -40Z',white,'#ff90b6');
pair('#ffdce6','M22 -50Q19 -77 26 -82',2.5);
badge('#fa5185','M30 -38Q9 -52 18 -33Q12 -17 30 -29Q51 -16 46 -34Q51 -52 30 -38Z');
put(gold,oval(31,-33,5));
pair('#ff8daf9c',heart(28,16,8,-12));
muzzle('#f07291');
whiskers(white);

begin('tiger','Crane');
ears('M17 -37C21 -67 60 -54 47 -19Z','M26 -39Q36 -55 42 -32Z',ink,rim);
badge('#ff9830','M-47 -20Q0 -54 47 -20L41 -9L10 -12L0 13L-10 -12L-41 -9Z');
put(ink,'M-6 -35L0 -15L6 -35Z');
pair(ink,'M9 -33L14 -20L21 -31ZM23 -29L28 -19L35 -25Z');
pair('#ff9b29','M19 13L42 -3L48 14L32 26Z');
pair(ink,'M44 0L28 12L45 8ZM47 12L31 17L41 19Z');
pair(white,'M7 -8Q14 -20 37 -15Q24 -16 7 -8Z');
muzzle();

begin('panther','Hunter');
ears('M11 -34Q28 -63 49 -60L46 -18Z','M23 -39L43 -53L41 -29Z','#191935',base);
pair('#6af3fe','M27 -39L40 -48L32 -38Z');
pair(ink,'M5 0Q16 -24 52 -23L43 -10L49 -9L33 19L12 8Q34 11 37 -6Q20 -13 5 0Z');
pair(aqua,'M8 -6Q24 -20 45 -19L35 -14',2.2);
gem(0,-17,8,'#13cdec');
pair(rim,'M36 12L25 18M32 19L22 23',2.4);
whiskers('#6ee6f7');
put(ink,heart(0,17,6));

begin('koala','Hunter');
ears('M29 -29C21 -56 65 -60 66 -29L62 -31L66 -21L61 -22Q59 -4 38 -10Z',oval(47,-29,12,14),'#8b9bb4','#ffd1c6');
pair(white,'M34 -36L29 -25L36 -29L34 -18L42 -22Z');
badge(ink,'M-8 20Q-7 6 0 6Q8 6 8 20C8 28 -9 28 -8 20Z');
glint('M-4 16Q-4 10 0 10');
pair('#e7778366',oval(28,17,10,5));
put('#4ab192',leaf(34,-38,21,21)+leaf(34,-38,20,75));
blossom(34,-38,9,'#ff889b');

// Woodland collection.
begin('raccoon','Hunter');
ears('M11 -35Q23 -57 43 -57Q56 -45 44 -20Z','M20 -35Q32 -53 42 -49L43 -26Z','#8e9db9',ink);
badge('#7885a2','M-51 -13L-33 -27L0 -20L33 -27L51 -13L46 2L51 5L33 20L0 17L-33 20L-51 5L-46 2Z'+oval(21,0,15,9)+oval(-21,0,15,9));
pair(ink,'M3 10L12 -12L47 -17L42 0L47 3L25 15Z'+oval(21,0,14,8));
pair(white,'M2 -13L8 -21L46 -20L16 -16ZM18 15L43 9L35 17L20 20Z');
muzzle();

begin('deer','Titan');
const antlers='M17 -26Q29 -47 20 -76M24 -54Q39 -61 37 -72M24 -43L43 -52';
pair(ink,antlers,7);
pair(base,antlers,4);
glint('M24 -61L22 -73M29 -57L35 -63',true);
ears('M29 -25Q35 -46 61 -43Q55 -21 33 -19Z','M36 -25L54 -39Q51 -29 36 -25Z','#c17b42','#ffbcaa');
pair('#b35d3b8a',oval(30,15,13,7));
pair(white,oval(23,13,2.2)+oval(32,17,2.5)+oval(37,11,1.9)+oval(14,18,1.5));
badge('#e64843',oval(0,17,7,5.2));
glint('M-4 16L-2 15');
blossom(18,-33,10,white);

begin('owl','Titan');
pair(ink,'M1 -9L13 -26L33 -23L53 -38L48 -14L44 4L25 21L6 12Z'+oval(21,0,14,10));
pair(base,oval(21,0,20,17)+oval(21,0,15,11));
pair(white,oval(21,0,15.5,11.5),2);
pair('#bd522b','M0 -10Q23 -29 50 -32L41 -22L47 -23L36 -15L21 -18Z');
pair(gold,'M7 -14Q31 -26 44 -28',2);
badge(gold,'M-6 5L0 -3L6 5L0 18Z',false,ink,2);
pair(white,'M27 21L30 25L35 19M36 16L39 19L44 13',2.4);

begin('bear','Titan');
ears(oval(35,-37,17),oval(35,-37,10),'#984a2d','#ffc693');
pair('#793d30','M21 -36Q31 -28 45 -25L31 -21Z');
pair('#ff9069a0',oval(29,17,10,6));
badge('#ffe2b0',oval(0,19,18,12),false,ink,2.2);
put(ink,'M-8 15C-7 8 7 8 8 15Q0 27 -8 15Z');
pair(ink,'M0 19Q0 27 8 23',1.8);
glint('M-4 13L-1 12');
put('#ef4f54','M-24 -39L-17 -54L-4 -51L-8 -36Z');
put(gold,'M-19 -47L-9 -44',2.8);

begin('mouse','Robot');
ears(oval(42,-39,23),oval(42,-38,16),'#a09db8','#ff92a9');
glint('M31 -45Q39 -56 51 -48',true);
pair('#ff73839f',oval(25,15,10,6));
badge('#fb7796',oval(0,16,6.5,5));
glint('M-3 15L-1 14');
whiskers(white);
pair(white,'M1 24L7 24L6 32L1 31Z');
put(gold,'M-53 -20Q-61 -12 -53 -9Q-45 -7 -47 -19',2.6);

begin('bat','Robot');
const wing='M6 -19L16 -49L21 -30Q36 -50 62 -44L53 -26L67 -22Q45 -17 44 0Q39 -16 24 -11Z';
badge('#56329e',wing,true);
pair('#b977fb','M13 -22L17 -38L21 -24L45 -38L38 -27L56 -40L49 -24L59 -22Q42 -21 43 -11L30 -17Z');
pair(ink,'M23 -14L35 -29M31 -14L47 -24',2.3);
pair(ink,'M8 -5Q26 -16 47 -12Q43 8 23 12Q32 6 34 -3Q22 -8 8 -5Z');
gem(0,-16,8,'#c970ff');
pair(white,'M7 30L11 29L10 36Z');
spark(53,-36,5,true);

begin('frog','Palace');
badge('#4bbe70','M-46 -21C-54 -51 -27 -66 -14 -44Q0 -39 14 -44C27 -66 54 -51 46 -21Q0 -29 -46 -21Z');
pair('#edffbb',oval(30,-38,12));
pair(ink,oval(28,-39,6.7,8));
pair(white,oval(25,-42,2.7));
put(base,'M-16 -32Q0 -22 16 -32Q0 -17 -16 -32Z');
pair(base,oval(27,15,10,6));
pair('#fc9c97',oval(27,15,7,3.5));
pair('#e3ff70',oval(38,9,3)+oval(40,17,1.8));
badge(gold,'M-7 -40L-11 -54L-4 -49L0 -59L4 -49L11 -54L7 -40Z',false,ink,2);

begin('wolf','Hunter');
ears('M8 -28L19 -40L17 -45L47 -71L49 -32L54 -22L42 -12Z','M23 -38L42 -60L43 -29Z',base,ink);
pair(rim,'M26 -35L38 -50L37 -39L41 -35L36 -36L37 -29Z');
pair(base,'M1 -16L14 -30L44 -22L52 -5L44 -8L48 8L38 3L37 -7L14 -10L4 6Z');
pair(white,'M14 16L43 5L40 13L49 11L38 23L43 24L20 27L27 24L10 22Z');
pair(ice,'M8 -12L20 -19L38 -16L22 -15Z');
put(ink,'M-7 -22L0 -30L7 -22L0 -7Z');
muzzle();

// Lenses use a translucent wash. Keep all opaque reflections off the pupils.
function frames(d,frame,lens,thickness=3,bridge='M0 -4Q3 -4 6 -1M40 -5L50 -7'){
  pair(ink,bridge,thickness+2);
  pair(frame,bridge,thickness);
  pair(lens,d);
  pair(ink,d,thickness+2);
  pair(frame,d,thickness);
}
function reflection(){
  pair('#ffffff80','M12 -8L19 -9L10 3L10 -3ZM28 7L36 -4L36 1L31 7Z');
  glint('M27 -8L31 -8',true);
}
begin('glasses','Titan');
frames('M5 -10Q22 -15 45 -11L41 7Q40 14 29 14L18 14Q8 13 7 6Z',ink,'#14234178',4);
pair(base,'M5 -10Q22 -15 44 -11L49 -9',2.3);
pair(rim,oval(41,-9,1.8));
reflection();

begin('neon','Robot');
frames('M5 -4L12 -14L37 -14L46 -5L39 11L14 14L6 8Z',aqua,'#6e24fb3a',2.3,'M0 -5L6 -5M45 -6L53 -10');
pair('#ff47ec','M7 8L14 14L39 11L44 0',3.4);
pair(ice,'M9 -8L13 -12L26 -12',1.8);
pair('#ff5af3','M44 -14L51 -17M47 2L54 -1',2);
spark(37,-14,5,true);

begin('round','Crane');
frames(oval(22,0,16.5),base,'#ffb66920',2.2);
pair(white,'M8 -5Q10 -12 17 -14',2.4);
pair(rim,oval(40,-4,2.5));
put(base,'M39 -4Q49 8 43 15L46 25',1.4);
gem(46,27,5,'#0dc793');
spark(-31,-13,6);

begin('reef','Palace');
frames('M5 -10Q12 -12 23 -12L48 -19L42 4Q39 15 20 15Q6 14 5 -10Z',base,'#00b5be45',3.8);
pair(ice,'M8 -10Q22 -9 44 -16L42 -11',2.1);
reflection();
badge('#f16e50',star(42,-12,8,5,26,.49),true,white,1.5);
pair(white,oval(36,-9,1.6)+oval(40,-4,1.8)+oval(45,-21,2.2));

begin('heartlens','Palace');
frames(heart(23,0,18,-6),'#ff377c','#ff557a42',3.5,'M0 -4Q3 -6 6 -2M39 -6L51 -10');
pair('#ffb7d6','M9 -9Q12 -16 19 -11',2.5);
pair(white,'M29 -13Q37 -16 38 -7',2.3);
pair(gold,heart(44,-19,6,13));
spark(37,4,5,true);

begin('aviator','Crane');
frames('M5 -6Q7 -13 23 -13Q44 -14 43 -6L40 8C36 25 17 15 10 8Q4 2 5 -6Z',rim,'#27507565',2.4);
pair(base,'M0 -13L23 -13L40 -12',3.7);
pair(ink,'M0 -10L5 -10',1.3);
pair(ice,'M13 7L37 2L33 9L23 11Z');
reflection();

begin('pixel','Hunter');
frames('M5 -12L43 -12L43 4L38 4L38 10L32 10L32 14L14 14L14 10L9 10L9 5L5 5Z',ink,'#19133367',3.8,'M0 -8L51 -8');
pair(aqua,'M5 -12L43 -12L43 -3',2.1);
pair('#9c78ff','M14 10L14 14L32 14L32 10L38 10',2);
pair(white,'M9 -8L13 -8L13 -4L9 -4ZM13 -4L16 -4L16 -1L13 -1ZM27 -8L32 -8L32 -4L27 -4Z');

begin('starframes','Crane');
frames(star(23,0,22,5,12,.62),'#ffbb2b','#fa6bc23d',3.5,'M0 -3L7 -3M42 -4L50 -4');
pair('#ff5e87','M8 11L20 13L31 18L32 7',2.7);
pair(white,'M17 -7L26 -19L29 -9',2.4);
spark(42,-6,6,true);
pair(pink,star(46,11,5,5)+star(37,-20,4,5));

// Fantasy. Both apertures are drawn into the silhouette using even-odd fill.
const openings=oval(-21,0,14.5,8.5)+oval(21,0,14.5,8.5);
begin('hero','Crane');
badge('#de2344','M-54 -27L-15 -17L0 -10L15 -17L54 -27L39 8L19 16L9 13L0 20L-9 13L-19 16L-39 8Z'+openings);
pair(base,'M0 -10L50 -23L36 -14L43 -15L32 -10L12 -10L0 -3Z');
pair('#821230','M11 10L34 7L46 -6L38 8L21 14Z');
pair(white,'M4 0Q13 -15 36 -6',1.8);
badge(gold,'M-8 -16L2 -29L1 -18L8 -18L-2 -4L0 -15Z',false,ink,2);

begin('butterfly','Hunter');
badge('#522a9a','M0 -5C15 -30 64 -51 58 -23Q56 -6 39 3C59 15 33 42 12 19L1 5Z'+oval(21,0,14,8.5),true);
pair(base,'M10 -10C37 -39 72 -45 46 -7L39 -1Q33 -13 10 -10Z');
pair(aqua,'M16 -13Q34 -29 52 -30Q39 -15 16 -13ZM39 -9L52 -23Q50 -10 43 -6Z');
pair('#fa5dae','M13 11Q28 11 37 6C48 24 25 28 13 11Z');
pair(gold,oval(32,15,4)+oval(45,-26,2.8));
pair(white,oval(50,-15,2)+oval(46,-9,1.4)+oval(25,14,1.5)+oval(38,10,1.3));
pair(ink,'M0 -4Q1 -24 13 -28',1.6);
pair(pink,oval(13,-28,3));
gem(0,-2,8,pink);

begin('carnival','Palace');
badge(base,'M-52 -23L-10 -16L0 -25L10 -16L52 -23Q47 22 15 17L0 23L-15 17Q-47 22 -52 -23Z'+openings,false,ink,4);
pair(gold,'M0 20L12 14Q38 20 49 -18L21 -15L7 -9',2.7);
pair(rim,oval(21,0,15,9),1.7);
badge('#6e42ba','M36 -11Q28 -41 61 -55L57 -38L51 -35L56 -35L47 -18Z',true);
pair(aqua,'M39 -17Q36 -39 57 -50Q56 -31 39 -17Z');
pair(gold,'M32 -6L53 -43',1.9);
pair(white,oval(40,-4,2)+oval(36,4,2)+oval(31,10,2));
gem(0,-9,11,'#f84178');
gem(34,19,6,'#0dcabb',true);

begin('pirate','Titan');
badge('#ce3247','M-52 -19Q-26 -74 31 -50Q47 -42 50 -24Q-4 -32 -52 -19Z');
put('#91182d','M-50 -19Q-20 -37 50 -30L50 -20Q0 -30 -50 -15Z');
badge('#fa5252','M-46 -22Q-75 -30 -66 -7L-51 -13Q-66 6 -49 15L-41 -17Z');
put(white,'M-11 -44L6 -33M5 -45L-11 -33',3);
put(white,oval(-3,-40,6));
put(ink,oval(-5,-40,1.6)+oval(0,-40,1.6));
put(ink,'M-41 -20L6 -3M37 -5L47 -21',3.5);
badge('#32273a','M4 -7L40 -13Q41 11 26 14Q6 18 4 -7Z');
put(base,'M8 -5L36 -9Q36 10 23 11Q12 12 8 -5Z',1.6);
put(gold,star(22,0,7,5));
put(gold,oval(-47,17,5,8),2.8);

begin('dragon','Palace');
badge(base,'M18 -18Q35 -43 68 -34L57 -26L68 -25L50 -11L47 3L34 -11Z',true);
pair('#55e4b4','M30 -20L59 -31L43 -17L59 -22L47 -12Z');
badge(rim,'M15 -21Q38 -45 26 -67Q52 -53 34 -19Z',true);
pair(base,'M29 -51L38 -48M27 -41L38 -38M22 -32L36 -29',2.5);
pair('#165c61','M0 -16L13 -30L39 -19L50 -5L39 10L34 -7L14 -10L0 2Z');
pair('#bafb8c','M9 -12L20 -21L43 -12L23 -15Z');
pair(base,'M45 3L32 14L43 11L29 24L38 10Z');
gem(0,-14,13,'#f65f31');
pair(rim,'M10 28L15 26L12 36Z');

begin('unicorn','Robot');
ears('M18 -35Q24 -57 49 -57L43 -25Z','M29 -38L44 -51L40 -33Z',white,'#fe86ba');
pair('#ab72ee','M6 -37Q38 -52 51 -16L37 -24L43 -13Q28 -27 10 -24Z');
pair(ice,'M8 -36Q25 -46 42 -27Q21 -37 16 -20Z');
badge('#ffd688','M-11 -39L0 -86L11 -39Q0 -33 -11 -39Z');
put('#e67d54','M-8 -50L8 -44M-5 -61L5 -57M-3 -71L3 -69',3);
glint('M-6 -43L0 -79');
blossom(14,-35,10,pink,true);
gem(0,-30,12,'#cb62f4');
pair(pink,star(31,14,6,5,18)+star(21,19,3.6,5));
spark(40,10,4,true);

begin('mermaid','Palace');
badge(base,'M-52 -24Q-31 -50 0 -30Q31 -50 52 -24L42 -15L0 -21L-42 -15Z');
pair(aqua,'M12 -27Q32 -43 49 -24L33 -29L41 -21Z');
pair(white,oval(20,-24,4)+oval(29,-23,3.4)+oval(37,-21,3)+oval(44,-18,2.6));
badge('#ff8ca9','M0 -16L-17 -32Q-22 -42 -11 -42Q-10 -50 -4 -46Q0 -54 5 -46Q12 -50 12 -42Q23 -42 17 -32Z');
pair(rim,'M0 -19L12 -41M0 -19L4 -45',2);
badge(white,oval(0,-20,6),false,gold,2);
pair(base,'M17 13Q21 20 26 12Q32 18 36 10Q41 15 45 8M23 20Q29 26 32 17Q38 22 41 15',2.5);
pair(ice,oval(41,20,3)+oval(17,21,1.5));

begin('elf','Palace');
ears('M42 -6L73 -29Q67 11 47 18L42 12Z','M48 8L65 -18L56 6Z','#ffcd9f','#dd7c62');
pair(base,'M0 -18Q32 -26 53 -43M49 11L56 8',3);
pair(base,leaf(14,-22,23,14)+leaf(25,-27,24,26)+leaf(35,-32,23,43)+leaf(25,-27,24,106));
pair(rim,'M0 -15Q31 -24 53 -40L48 -31',2.2);
gem(0,-17,9,'#0cb783');
pair(gold,oval(50,17,4,6),2);
gem(50,26,5,base,true);
pair(white,oval(36,11,1.9)+oval(29,15,1.4)+oval(22,17,1.2));

// Headwear. Bands curve around the brow, above the tracking area.
const band='M-48 -37Q0 -49 48 -37L45 -22Q0 -32 -45 -22Z';
begin('crown','Crane');
badge(base,'M-44 -27L-54 -62L-28 -45L-22 -68L-10 -46L0 -77L10 -46L22 -68L28 -45L54 -62L44 -27Z');
pair('#ffd961','M0 -37L0 -69L13 -40L24 -55L24 -40L48 -56L41 -32Z');
badge(gold,band);
pair('#aa5b24','M9 -33Q26 -33 41 -29',2.3);
pair(white,oval(26,-31,3)+oval(37,-29,2.3)+oval(52,-62,3.8));
gem(0,-35,14,'#dd285e');
gem(16,-33,5,'#12bdbe',true);
spark(2,-70,7);
glint('M-38 -38Q-24 -41 -12 -40');

begin('party','Robot');
badge('#9a5de9','M-34 -30L-10 -84L31 -38Q1 -25 -34 -30Z');
put('#ff6880','M-25 -50L12 -60L21 -50L-31 -38ZM-15 -73L-2 -76L6 -67L-20 -61Z');
put(aqua,'M-31 -34Q-5 -36 28 -41L32 -34Q3 -24 -34 -27Z');
put(gold,star(-10,-84,12,8,20,.73));
pair(pink,'M37 -59Q57 -75 50 -58Q44 -50 59 -50M53 -6Q61 -18 64 -9',3);
pair(rim,'M39 -30L44 -36M59 -30L64 -25M28 -73L33 -77',3);
pair(aqua,star(50,-40,6,4)+star(62,-64,4,4));
glint('M-9 -75L-25 -37');

begin('flower','Palace');
pair(base,'M0 -39Q42 -44 54 -10',5);
pair(base,leaf(9,-38,26,36)+leaf(23,-36,24,60)+leaf(37,-26,26,66)+leaf(44,-18,23,124));
blossom(43,-23,11,'#ffb83e',true);
blossom(29,-36,14,'#f46593',true);
blossom(14,-33,10,'#a794fb',true);
blossom(0,-42,16,'#fff2da');
pair(white,oval(46,-10,2.5)+oval(50,-4,1.7)+oval(12,-51,2.2));

begin('beret','Titan');
put(ink,'M-6 -57L-2 -68',6);
badge('#c62951','M-49 -28Q-59 -44 -33 -55C11 -75 67 -61 54 -34L43 -22L13 -30Q-23 -30 -49 -28Z');
put('#86183f','M-46 -31Q33 -28 51 -47Q57 -21 39 -22Q13 -37 -46 -27Z');
badge('#642339','M-47 -33Q-6 -41 45 -31L40 -20Q4 -30 -44 -23Z');
glint('M-41 -43Q-31 -54 2 -57');
put(base,'M-39 -27Q-16 -33 16 -28',1.8);
badge(gold,star(29,-32,10,5,10,.57),false,ink,2);
put('#b03151',oval(29,-32,3));

begin('cowboy','Titan');
badge('#a8552e','M-42 -29L-34 -60Q-31 -73 -9 -65Q0 -60 11 -65Q34 -75 36 -53L43 -26Z');
put(base,'M-31 -40Q-30 -70 -14 -61L-5 -55Q-26 -58 -31 -40Z');
put(ink,'M-40 -47Q0 -42 40 -47L42 -33L-42 -33Z');
badge(base,'M-69 -45Q-43 -31 0 -36Q38 -30 69 -45Q58 -13 0 -24Q-58 -13 -69 -45Z');
put('#733522','M-63 -38Q0 -20 63 -38Q48 -19 0 -25Q-45 -19 -63 -38Z');
glint('M-51 -34Q-30 -29 34 -32');
badge('#79401d',oval(0,-38,11,9),false,rim,3);
put(gold,star(0,-38,8,5));

begin('wizard','Hunter');
badge('#433684','M-46 -34Q-23 -98 0 -85L40 -67L15 -65L39 -31Z');
put('#8556da','M-38 -40Q-19 -88 0 -81L21 -71L1 -74L-14 -42Z');
put(base,'M-39 -52L30 -48L39 -34L-43 -39Z');
badge('#503c94','M-70 -25Q-17 -55 69 -28Q64 -18 3 -24Q-41 -28 -70 -19Z');
put(rim,'M-62 -25Q-11 -41 61 -28',2);
gem(0,-41,11,'#f3a343');
put(gold,star(-10,-66,7,5,20)+star(11,-55,4,4)+star(-26,-54,4));
put(gold,'M39 -67L44 -52',1.5);
put(gold,star(44,-48,7,5));
spark(-9,-68,4);

begin('captain','Hunter');
badge(white,'M-44 -29Q-67 -55 -42 -57Q0 -77 42 -57Q67 -55 44 -29Z');
put('#b8cbd9','M-52 -48Q-33 -59 -17 -57L-32 -45L-17 -38L-41 -35ZM31 -51L43 -37L20 -36Z');
badge(base,band);
badge(ink,'M-44 -27Q0 -39 44 -27Q36 -14 0 -19Q-35 -14 -44 -27Z');
pair(gold,'M0 -25Q24 -25 41 -31',2.4);
pair(gold,oval(38,-33,3));
badge(ink,oval(0,-42,13),false,gold,2.8);
put(gold,oval(0,-48,2.4)+'M0 -46L0 -34M-5 -43L5 -43M-8 -39Q0 -29 8 -39',2.2);

begin('beanie','Robot');
badge(base,'M-47 -29Q-47 -69 -4 -70Q42 -71 47 -29Z');
pair('#77d7e8','M7 -65Q11 -53 9 -38M16 -64Q25 -48 23 -39M25 -60Q37 -49 36 -36',2);
badge('#144059',band);
pair(aqua,'M0 -39Q25 -39 44 -34M0 -31Q19 -32 42 -26',1.8);
badge('#ff8653','M-10 -45L10 -45L10 -24L-10 -24Z',false,ink,2.6);
put(white,'M-8 -29L-2 -40L1 -35L4 -38L8 -29Z');
badge('#ef7054',star(-3,-75,13,11,6,.83));
glint('M-11 -77Q-5 -85 3 -81');

// Celestial ornaments.
begin('halo','Crane');
const ring=oval(0,-69,46,11);
put('#ffe26b39',ring,11);
put(base,ring,6);
put('#ffcf27',ring,4.6);
put('#fff9be',ring,2);
pair(rim,'M28 -57L28 -46M36 -60L36 -53',1.2);
pair(gold,star(28,-45,5)+oval(36,-52,2));
spark(-37,-75,10);
spark(19,-59,7);
spark(51,-52,4,true);

begin('stars','Hunter');
pair(rim,'M0 -41L23 -36L42 -41L51 -25L47 -7',1.8);
pair(aqua,oval(42,-41,3)+oval(51,-25,2.4));
badge('#ffd754',star(0,-41,15,5,8,.5));
badge('#86ebff',star(23,-36,10,5,25,.5),true);
pair('#ff7dba',star(47,-7,6,5));
pair(white,star(33,-53,6)+star(13,-60,4)+star(53,-42,5));
spark(-4,-45,5);

begin('orbit','Robot');
const ellipse=transform(oval(0,0,65,15),0,-46,1,-15);
put('#14cbd35a',ellipse,6);
put(ice,ellipse,1.8);
badge('#8a5bed',oval(20,-56,21));
put('#fe7588','M0 -60Q17 -55 38 -68Q26 -53 0 -56ZM4 -45Q19 -40 40 -56L38 -49Q20 -37 9 -40Z');
glint('M3 -64Q6 -73 18 -74');
put('#ffcd75','M0 -58C-32 -39 42 -44 51 -60Q53 -67 39 -66',3.6);
badge(base,oval(-48,-30,7));
spark(50,-71,6);
spark(-20,-65,7);
put(gold,oval(-32,-48,3)+oval(61,-41,2));

begin('crystal','Robot');
pair('#5c37c7','M7 -28L19 -63L30 -49L42 -56L45 -23Z');
pair('#4de9e6','M12 -30L19 -61L23 -37L41 -54L34 -29Z');
pair(ice,'M19 -58L27 -46L22 -33ZM41 -53L43 -29L37 -36Z');
badge('#8439cf','M-14 -45L0 -78L14 -45L0 -23Z');
put('#dca6ff','M-12 -45L0 -74L4 -41L0 -28Z');
put(white,'M-12 -45L0 -74L-4 -46Z');
pair(base,'M0 -18L12 -31L29 -34L45 -24L19 -26Z');
pair(rim,oval(21,-27,2)+oval(30,-28,2)+oval(39,-26,2));
gem(0,-24,7,aqua);
spark(-11,-48,6);
spark(43,-52,7,true);

begin('aurora','Palace');
put('#3a2586ba','M-58 -26C-45 -74 -22 -29 4 -59Q28 -86 56 -30Q26 -45 3 -28Q-22 -15 -58 -26Z');
put(base+'ca','M-59 -33C-46 -92 -22 -39 6 -70Q33 -89 59 -38C12 -81 -6 -14 -59 -33Z');
put('#54fce3cc','M-60 -28C-29 -82 -11 -14 14 -56Q39 -86 55 -44Q34 -63 21 -48C-11 -5 -26 -62 -60 -28Z');
put('#ffa3fe','M-46 -28C-4 -44 -6 -14 21 -39Q34 -50 53 -30',2.4);
put(ice,'M-37 -47L-31 -65M-27 -43L-23 -56M-15 -42L-10 -61M16 -58L22 -76M29 -61L35 -70',1.6);
put(white,star(-33,-44,7)+star(7,-48,4)+star(32,-57,6)+star(41,-23,4));

begin('moon','Hunter');
const moon='M-7 -69C-59 -71 -58 -10 -12 -22Q3 -26 6 -38C-31 -18 -39 -62 -7 -69Z';
badge('#ffd780',moon);
put('#e99956','M-40 -40Q-26 -18 4 -36Q-22 -9 -40 -40Z');
glint('M-38 -51Q-35 -62 -23 -65');
put(rim,'M-1 -42L14 -57L37 -47L43 -22',1.4);
put(white,star(14,-57,9,5,12)+star(37,-47,5)+star(-8,-47,5));
put(gold,star(43,-21,8)+oval(25,-30,3)+oval(-46,-18,2.4));
badge(base,drop(-30,-10,7),false,rim,2);

begin('sun','Crane');
badge(gold,star(0,-49,41,14,0,.59));
put('#f59130',oval(0,-49,25));
put('#ffdf63',oval(0,-49,21));
glint('M-15 -54Q-12 -64 -3 -65');
pair(ink,'M5 -47Q10 -43 15 -48',2.1);
put(ink,'M-5 -40Q0 -36 5 -40',1.8);
pair('#ff8658',oval(13,-42,4,2.5));
pair(gold,star(43,-26,6)+star(48,-52,4)+oval(38,-74,2.3));

begin('comet','Titan');
put('#d7547b','M38 -39Q-4 -101 -64 -37Q-6 -70 22 -28Z');
put('#ff9739','M35 -34Q-12 -86 -65 -31Q-6 -61 22 -25Z');
put('#ffdf55','M35 -31Q-14 -72 -57 -27Q-8 -50 25 -21Z');
put('#56eedf','M33 -28Q-9 -59 -49 -22Q-9 -40 24 -17Z');
badge('#ffcc41',star(31,-31,22,5,16,.52));
put(white,star(31,-31,12,5,16,.52));
put(rim,star(-44,-55,6)+star(-14,-71,5)+star(45,-57,6)+oval(52,-13,2.7));
spark(21,-40,7);

// Cheek decals with open space for the smile.
begin('hearts','Titan');
badge('#fe437a',heart(30,16,10,-15),true,ink,2.5);
pair('#ffa3b6',heart(42,7,5,20)+heart(17,22,4,5));
glint('M24 15Q24 11 27 12',true);
pair(gold,star(42,20,4)+star(20,9,3));
put('#ff5588',heart(-15,-48,8,-14)+heart(1,-60,12,11)+heart(18,-46,6,20));
glint('M-6 -63Q-4 -68 -1 -64');

begin('blush','Titan');
pair('#ff517638',oval(28,16,15,8));
pair('#f3567552',oval(28,17,11,6));
pair('#d67051','M19 18L22 14M25 19L28 14M31 18L34 14',1.7);
pair('#873e2ad4',oval(5,12,1.3)+oval(11,15,1.5)+oval(17,11,1.4)+oval(25,12,1.4)+oval(31,9,1.4)+oval(35,17,1.6)+oval(41,13,1.2));
pair(rim,oval(13,9,1.5)+oval(19,21,1.4)+oval(29,21,1.1)+oval(39,8,1.5));
pair(white,star(36,12,4)+star(16,15,3));

begin('clouds','Hunter');
const cloud='M15 21C7 16 13 11 18 13C18 5 30 4 32 11Q43 7 42 17Q48 23 37 23Z';
badge('#bfe6ff',cloud,true,ink,2.3);
pair(white,'M13 17Q14 12 20 15Q23 3 31 14Q41 10 40 17Q34 14 31 18L23 15Z');
pair(base,drop(21,28,4,15)+drop(35,29,5,14));
pair(aqua,drop(28,26,3,12));
pair(gold,star(42,7,5,5));
put(gold,star(-23,-39,14,12,0,.68));
put(white,transform(cloud,-31,-48,.85));

begin('waves','Hunter');
badge(base,'M13 19Q19 20 24 12Q33 2 43 11Q31 8 34 15Q40 19 48 13Q39 31 13 19Z',true,ink,2.4);
pair(aqua,'M16 19Q24 19 28 11Q28 23 43 18Q35 26 16 19Z');
pair(white,'M20 15Q29 2 42 10Q31 9 34 15',2.4);
pair(ice,oval(44,6,2.2)+oval(19,10,1.6)+oval(31,26,1.6));
pair('#0dcce7','M22 24Q32 30 41 24',2);
spark(36,17,4,true);

begin('cherry','Palace');
pair(base,'M19 20Q23 11 32 8Q30 15 35 23',2.6);
pair('#5ac265',leaf(30,9,15,70));
pair(white,'M35 8L41 6',1.2);
badge('#da1f49',oval(19,20,6.4)+oval(34,22,7.4),true,ink,2.6);
pair('#ff6270','M14 20Q18 28 24 20Q18 29 14 20ZM28 22Q34 31 40 21Q35 33 28 22Z');
glint('M16 19L18 17M30 21L33 19',true);
spark(42,13,4,true);

begin('drops','Robot');
badge('#139ddd',drop(31,19,11,-15),true,base,2.4);
pair('#71f8ff',drop(17,14,6,18)+drop(43,12,5,-27));
pair(ice,'M27 21Q31 29 37 20Q34 32 27 21Z');
glint('M29 20L30 16M16 15L17 13',true);
pair(white,star(39,23,4)+oval(22,25,1.7)+oval(39,5,1.6));

begin('petals','Palace');
pair(base,'M13 22Q28 20 45 8',1.9);
pair(base,leaf(27,19,12,140)+leaf(37,14,11,73));
blossom(31,15,10,'#ff779c',true);
blossom(17,20,5.4,'#f7c0ec',true);
pair(pink,leaf(37,6,10,5)+leaf(38,24,9,120));
pair(gold,oval(21,12,2)+oval(44,7,1.9));
blossom(-33,-32,14,'#fe759e');
blossom(-14,-41,9,'#fff4d3');

begin('lightning','Crane');
badge(gold,'M33 7L45 6L33 15L41 15L18 31L26 19L18 19Z',true,ink,2.4);
pair(white,'M33 10L25 17L33 16L27 23',1.7);
pair('#fea237','M39 24L46 20M17 14L22 10',2);
pair(rim,star(43,0,4)+star(15,23,3));
pair(gold,'M39 -13L45 -22L47 -18L55 -28',2.5);

// Tech. Thin HUD lines and tinted glass instead of a solid rectangle.
const visor='M-48 -11L-36 -18L36 -18L48 -11L44 7L32 15L12 15L0 8L-12 15L-32 15L-44 7Z';
begin('robot','Robot');
badge(base,'M39 -13L52 -8L49 6L39 10Z',true);
put('#06244450',visor);
put(ink,visor,5);
put(rim,visor,2.6);
pair(aqua,'M4 -14L33 -14L40 -9M14 11L30 11L41 4',2.3);
pair(base,'M4 -7L9 -3L9 3L4 6M35 -3L42 -3M36 1L41 1',2);
put(ink,'M-9 -18L-4 -11L4 -11L9 -18Z');
put('#ff7343','M-3 -15L3 -15',2);
pair(ice,'M13 -8L20 -8M29 7L31 6M45 -5L44 0',1.5);

begin('circuit','Robot');
const circuit='M49 -24L37 -12L37 5L24 17L13 17M49 -14L43 -8L43 8L33 18L33 25M48 11L42 17L42 21M23 -16L31 -16L42 -28';
pair(ink,circuit,4.4);
pair(aqua,circuit,1.9);
badge(base,'M30 -6L44 -6L44 6L30 6Z',true,ink,2);
pair('#a8ffff','M34 -2L40 -2L40 2L34 2Z');
pair(ink,oval(13,17,3.8)+oval(33,25,3.7)+oval(23,-16,3.6));
pair('#ffd54d',oval(13,17,2.4)+oval(33,25,2.3)+oval(23,-16,2.1));
pair(white,'M39 -14L43 -18M21 13L27 8',1.5);

begin('radar','Hunter');
put('#0fca8c41',oval(21,0,20));
put(ink,oval(21,0,20),4);
put('#39ff98',oval(21,0,20)+oval(21,0,11),1.6);
put('#36fa8d84','M25 -2L35 -13Q40 -8 40 -1Z');
put(ice,'M25 -4L35 -14M21 -24L21 -15M-3 0L6 0M21 16L21 24M36 0L46 0',1.9);
put(aqua,'M37 14L46 23L55 23M6 -15L-6 -23L-27 -23',2);
put(base,'M37 17L44 25L53 25M-11 -26L-27 -26',2);
put('#ff5c4f',oval(14,-9,2.6)+oval(30,6,2.3)+oval(55,23,3.2));

begin('hologram','Robot');
const brackets='M24 -18L39 -18L47 -10L47 -5M47 6L47 12L41 18L30 18M8 -3L8 5M23 18L18 18';
pair('#5338ed99',brackets,5);
pair(ice,brackets,2.4);
pair('#44f7ff55','M12 -12L39 -12L44 -7L13 -7ZM13 7L44 7L38 13L12 13Z');
pair('#fb75f4','M29 -23L40 -23M31 23L36 23M41 23L46 23',2);
pair(aqua,'M14 -11L36 -11M19 10L39 10M33 -3L42 -3M33 2L39 2',1.4);
gem(0,-23,8,'#835ded');
pair(ice,star(48,16,4)+star(11,-12,3));

begin('headphones','Robot');
const arch='M-51 0C-56 -83 56 -83 51 0';
put(ink,arch,10);
put(base,arch,6);
put(aqua,arch,2);
badge('#353054','M-24 -56Q0 -68 24 -56L21 -48Q0 -56 -21 -48Z');
put(rim,'M-13 -56Q0 -60 13 -56',2);
badge('#222441','M41 -11Q56 -22 63 -7L63 15Q59 27 44 22Q38 17 41 -11Z',true);
pair(base,'M46 -8L56 -12L61 -6L61 16L54 21L46 17Z');
pair(pink,oval(53,4,7,11),2.3);
pair(ice,'M50 3L50 6M53 -1L53 9M56 1L56 6',1.5);
put(ink,'M-52 20Q-51 36 -23 36',3);
badge(aqua,'M-28 33L-17 33L-17 38L-28 38Z');

begin('pilot','Titan');
badge('#ad532f','M-51 5L-51 -22C-51 -75 51 -75 51 -22L51 5L42 8L32 -21L-32 -21L-42 8Z');
pair(base,'M9 -53Q30 -43 31 -23L39 -17L37 -39Z');
pair(rim,'M7 -52L7 -31M45 -23L45 -8',2.2);
badge('#ffdd77',star(0,-38,10,5),false,ink,2);
frames('M5 -10Q23 -22 42 -10L39 6Q22 21 10 9Z',rim,'#0d667a5e',4.1);
reflection();
pair(ink,'M46 -10L46 4',5);
pair(gold,oval(46,-5,2.1));

begin('vr','Hunter');
const headset='M-53 -16Q0 -24 53 -16L50 13L13 15L0 9L-13 15L-50 13Z';
badge('#ece8ee',headset+openings,false,ink,4);
put(ink,'M-44 -11Q0 -17 44 -11L41 8L12 11L0 5L-12 11L-41 8Z'+openings);
pair(base,oval(21,0,14.5,8.5),2);
pair('#7759ff3a',oval(21,0,13.5,7.5));
pair(aqua,'M3 -9L9 -9M37 4L39 -7',2.1);
pair(ink,'M53 -8L60 -8L59 5L52 5Z');
pair('#7856fa','M56 -5L56 1',2.2);
put(rim,'M-11 -17L11 -17',2);

begin('laser','Robot');
badge(ink,'M32 -10L48 -16L54 -11L51 7L41 13L32 8L36 4L36 -5Z',true);
pair(base,'M41 -9L50 -12L47 4L39 9Z');
pair('#ff18484f','M26 -1L77 -3',10);
pair('#ff164a','M26 -1L77 -3',3.5);
pair('#fff0cc','M27 -1L76 -3',1.3);
pair('#ff4160',star(41,-2,12,4,12,.3));
spark(41,-2,7,true);
pair('#f95151','M33 13L43 17L50 13M33 -16L43 -21',2.2);
