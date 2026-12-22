// SocialNet face art. Coordinates in hundredths of the face width, origin between eyes.
// Generate both offline catalogs with node tools/generate-masks.cjs [--check].
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const groups={
 "Звери":{cat:"Кошачьи ушки",fox:"Лиса",puppy:"Щенок",panda:"Панда",bunny:"Зайка",tiger:"Тигр",panther:"Кошка",koala:"Коала"},
 "Природа":{raccoon:"Енот",deer:"Оленёнок",owl:"Сова",bear:"Мишка",mouse:"Мышка",bat:"Летучая мышь",frog:"Лягушка",wolf:"Волк"},
 "Очки":{glasses:"Очки",neon:"Неон",round:"Ретро",reef:"Риф",heartlens:"Любовь",aviator:"Авиатор",pixel:"Пиксели",starframes:"Суперстар"},
 "Сказки":{hero:"Герой",butterfly:"Бабочка",carnival:"Карнавал",pirate:"Пират",dragon:"Дракон",unicorn:"Единорог",mermaid:"Русалка",elf:"Эльф"},
 "Шляпы":{crown:"Корона",party:"Праздник",flower:"Венок",beret:"Берет",cowboy:"Ковбой",wizard:"Волшебник",captain:"Капитан",beanie:"Шапочка"},
 "Космос":{halo:"Нимб",stars:"Звёзды",orbit:"Орбита",crystal:"Кристаллы",aurora:"Сияние",moon:"Полумесяц",sun:"Солнце",comet:"Комета"},
 "Узоры":{hearts:"Сердечки",blush:"Веснушки",clouds:"Облака",waves:"Волны",cherry:"Вишенки",drops:"Капли",petals:"Лепестки",lightning:"Молния"},
 "Техно":{robot:"Визор",circuit:"Микросхема",radar:"Радар",hologram:"Голограмма",headphones:"Наушники",pilot:"Пилот",vr:"Виртуальность",laser:"Лазер"}
};
const oldAndroid="panther hero fox glasses butterfly panda carnival cat puppy neon crown stars hearts blush round bunny tiger halo robot party flower pirate reef orbit crystal".split(" ");
const oldPhoto="glasses cat crown hearts neon fox aurora".split(" ");
const ink="#251e3c",white="#fff9ed",pink="#ff759c",rose="#db2353",gold="#ffcf51",sky="#67e5ff",mint="#56ffcd",plum="#843fb9",blue="#3754c6",tan="#af603b",peach="#ffd69e",sea="#047886";
const masks={};
let shapes;
function mask(id){assert(!masks[id]);shapes=masks[id]=[]}
function layer(color,d,width=0,pair=false){shapes.push([color,d,width,pair])}
function both(color,d,width=0){layer(color,d,width,true)}
function oval(x,y,w,h=w){
 const a=w*.5523,b=h*.5523;
 return ('M '+[x+w,y]+' C '+[x+w,y+b,x+a,y+h,x,y+h,x-a,y+h,x-w,y+b,x-w,y,x-w,y-b,x-a,y-h,x,y-h,x+a,y-h,x+w,y-b,x+w,y]+' Z')
 .replace(/,/g,' ').replace(/-?[0-9]+\.[0-9]+/g,n=>String(+Number(n).toFixed(1)));
}
function dot(c,x,y,r,h=r){layer(c,oval(x,y,r,h))}
function dots(c,x,y,r,h=r){both(c,oval(x,y,r,h))}
function star(x,y,r,n=4,inner=.38){
 return Array.from({length:n*2},(_,i)=>{
  const t=i*Math.PI/n,u=i%2?r*inner:r;
  return (i?'L':'M')+Math.round(x+u*Math.sin(t))+' '+Math.round(y-u*Math.cos(t));
 }).join('')+'Z';
}
function heart(x,y,r){
 return 'M'+x+' '+(y+r)+' C'+[x-2*r,y-r*.4,x-r*.6,y-1.5*r,x,y-.6*r,x+.6*r,y-r*1.5,x+2*r,y-r*.4,x,y+r].map(Math.round).join(' ')+'Z';
}
function nose(c=ink){
 layer(c,"M-7 17Q-7 13 0 14Q9 13 7 18Q0 28 -7 17Z");dot(white,-2,16,1.8,1);
}
function whiskers(c){both(c,"M14 20L45 14M15 24L49 25M14 28L43 35",1.6)}
function ears(c,inset){both(c,"M11 -32Q24 -56 46 -67L49 -24Z");both(inset,"M23 -35L41 -56L42 -30Z")}
function circles(c,inset,x=37,y=-40,r=16){dots(c,x,y,r);dots(inset,x,y,r*.62)}
function blush(){dots("#ff779989",31,17,11,5)}
function rim(c){both(c,"M0 -2L6 -1M39 -4L50 -9",3)}
function shine(){both("#ffffffcc","M20 -9L12 -1M26 -9L13 4",2)}
function band(c){layer(c,"M-47 -27Q-12 -40 47 -27L45 -17Q2 -25 -45 -17Z")}
function sparkle(c){both(c,star(34,15,6)+star(23,21,3)+star(42,8,3))}

// Animal details, cheek marks and ears
mask("panther");ears(ink,pink);whiskers(ink);nose(pink);
mask("puppy");both(tan,"M24 -35Q47 -60 56 -35Q72 11 53 20Q31 23 39 -8Z");both(peach,"M44 -28Q56 0 50 9",4);dots("#ffdeabcb",7,24,9);nose();
mask("panda");circles(ink,"#645775");dots("#201730b3",21,0,16,14);both(white,star(30,-9,4));nose();
mask("bunny");both(white,"M14 -29C-7 -100 29 -119 35 -76L35 -29Z");both(pink,"M23 -36Q9 -101 25 -83Q34 -69 29 -36Z");blush();whiskers(white);nose(pink);
mask("tiger");circles("#ff912f",ink);both(ink,"M46 2L24 8L46 9ZM46 13L28 18L44 21ZM42 26L31 27L39 32Z");nose();
mask("koala");circles("#a7a9c4",white,43,-35,21);dots(pink,43,-35,9);dot(ink,0,15,9,13);dot("#79748d",-3,9,3,4);blush();
mask("raccoon");ears("#666682",ink);both("#28223ee6","M0 -4Q14 -22 50 -10L37 14L12 11Z"+oval(21,0,11,6));both(white,"M6 -9Q24 -25 43 -14",3);dots(white,7,22,9,7);nose();
mask("deer");both(tan,"M19 -33Q38 -52 26 -76M32 -52L48 -65M31 -62L39 -76M24 -42L15 -63",5);both(peach,"M27 -33Q47 -52 61 -38Q54 -17 27 -33Z");dots(white,23,14,2.5);dots(white,35,12,3);dots(white,31,20,2);nose(tan);
mask("owl");dots(tan,21,0,21);both("#ffedc2",oval(21,0,18)+oval(21,0,13));both(ink,"M1 -10Q28 -12 49 -31Q41 -1 1 -10Z");layer(gold,"M-7 11L0 25L7 11L0 5Z");both(gold,star(37,14,5));
mask("bear");circles("#a05931",peach,32,-40,17);dot(peach,0,23,14,11);nose();layer(ink,"M0 21L0 26Q-4 31 -8 27M0 26Q4 31 8 27",1.6);
mask("mouse");circles("#87728f","#ffafc9",39,-42,23);whiskers(ink);dot(pink,0,18,6);dot(white,-2,16,2);
mask("bat");both(ink,"M4 -10Q32 -39 60 -36Q44 -26 57 -14Q42 -18 43 -5Q21 -19 4 -10Z");both(plum,"M20 -17Q34 -28 48 -31M36 -22L40 -14",2);dots(white,11,33,2,6);
mask("frog");circles("#49b168",white,24,-39,16);dots(ink,24,-38,6);dots(white,22,-40,2);band("#7bde63");dots(pink,32,15,8,5);dots("#226f55",4,18,1.6);
mask("wolf");ears("#607394",white);both("#485b79","M0 13L7 -28L28 -18L51 -23L40 13L46 12L20 26L35 -3Q18 -20 7 -2Z");both(white,"M1 14L16 9L9 20L0 23Z");nose();

// Lenses
mask("round");rim(gold);dots("#41295969",22,0,17);both(gold,oval(22,0,17),3);shine();
mask("reef");both("#054973ac","M1 -12Q34 -22 48 -12L44 10Q32 23 10 14L1 3Z");both(mint,"M0 -12Q34 -22 48 -12L44 10Q32 23 10 14L1 3",3);shine();layer(sky,"M44 0L54 0L54 -47",6);layer(rose,"M54 -41L54 -51",8);
mask("heartlens");rim(rose);both("#d218568a",heart(22,0,20));both(pink,heart(22,0,20),3);shine();
mask("aviator");rim(gold);layer(gold,"M-18 -13L18 -13",2);both("#163b5dbf","M5 -8Q35 -20 42 -7C46 23 16 22 5 1Z");both(gold,"M5 -8Q35 -20 42 -7C46 23 16 22 5 1Z",2);shine();
mask("pixel");both("#121221","M0 -8H49V-2H43V7H38V12H10V7H6V-2H0Z");both(white,"M32 -4H37V1H32ZM27 1H32V6H27ZM22 -4H27V1H22Z");
mask("starframes");rim(plum);both("#6f3392b0",star(22,0,22,5,.58));both(gold,star(22,0,22,5,.58),3);shine();

// Masquerade
mask("hero");both("#294fbaea","M0 -7L48 -22L42 10L20 15L0 11Z"+oval(21,0,12,6));both(sky,"M0 -6L48 -22L42 10L20 15",2);layer(gold,star(0,-9,9));
mask("butterfly");both("#8e3fb8ed","M0 -7C30 -49 81 -49 42 2C61 23 28 40 8 13L0 16Z"+oval(21,0,11,6));both(pink,"M18 -13Q59 -52 44 -19Z");dots(white,32,16,5);both(ink,"M0 12Q-1 -14 11 -25",2);dots(gold,11,-25,3);
mask("carnival");both("#105f6aee","M0 -7C18 -29 38 -11 56 -29Q50 27 0 13Z"+oval(21,0,12,6));both(gold,"M0 -7C18 -29 38 -11 56 -29Q50 27 0 13",2);both(gold,star(40,-7,6));layer(gold,star(0,1,7));
mask("pirate");layer(ink,"M-50 -23L48 7",4);dot(ink,-22,0,15,14);layer(white,"M-29 -6L-16 7M-29 7L-16 -6",3);band(rose);layer(rose,"M40 -24L62 -34L56 -23L65 -12L43 -17Z");dots(white,22,-26,2.5);
mask("dragon");both(gold,"M20 -33Q43 -52 34 -76Q58 -53 36 -27Z");both(sea,"M1 -6L14 -43L31 -23L51 -29L42 -13L55 -18L41 3L28 -9Z");both(mint,"M4 -12L15 -31L22 -21L30 -16",2);both(sea,"M44 7L24 15L38 14L30 24L46 14Z");layer(mint,star(0,-20,11));
mask("unicorn");ears(white,pink);layer(gold,"M-11 -29L0 -93L11 -29Z");layer(white,"M-8 -44L9 -37M-6 -58L6 -52M-3 -73L4 -69",3);dots(plum,15,-36,10);dots(sky,29,-32,8);dot(pink,0,-34,12);sparkle(white);
mask("mermaid");both(sea,"M35 -6Q41 -34 60 -34L54 -15L64 -10L44 6Z");both(mint,"M40 -4L56 -29M43 -2L57 -10",2);both(white,oval(32,12,3)+oval(26,17,2));both(mint,"M0 -20Q20 -10 45 -32",2);layer(white,star(0,-17,10));dots("#75ddf9",18,-19,4);
mask("elf");both(peach,"M39 1L69 -22Q61 15 42 19Z");both(tan,"M45 6L60 -9L52 8",2);dots(gold,49,17,5);both(gold,"M0 -12Q15 -26 46 -23M0 -14L29 -33",2);layer("#0ba774","M0 -26L7 -17L0 -5L-7 -17Z");

// Hats
mask("party");layer(plum,"M-45 -28L-17 -88L12 -35Z");layer(gold,"M-35 -49L2 -51M-28 -64L-8 -66",6);dot(pink,-17,-86,8);sparkle(pink);
mask("flower");band("#458454");for(const [x,y,c] of [[35,-27,white],[20,-37,pink],[6,-33,white]]){
 both(c,star(x,y,12,7,.68));dots(gold,x,y,4);
}
mask("beret");layer(rose,"M-42 -22C-59 -41 -22 -66 19 -56Q59 -50 38 -30L-4 -23Z");layer(ink,"M-43 -24L40 -34L39 -26L-39 -16Z");layer(rose,"M-6 -52L-12 -65",6);layer(gold,star(21,-42,7,5));
mask("cowboy");layer(tan,"M-37 -36L-30 -70Q-10 -60 0 -64Q31 -79 33 -63L39 -32Z");band(ink);layer("#e7954a","M-65 -47Q-24 -24 0 -27Q49 -27 65 -48Q60 -9 0 -17Q-55 -10 -65 -47Z");layer(gold,star(0,-34,11,5,.52));
mask("wizard");layer("#4e328a","M-42 -29L-14 -80L26 -96L14 -72L41 -26Z");dot(plum,0,-26,62,10);band("#c466db");layer(gold,star(0,-60,10)+star(18,-45,6)+star(-16,-42,5));dot(gold,0,-27,6);
mask("captain");layer(white,"M-42 -29Q-70 -50 0 -67Q70 -50 42 -29Z");layer(ink,"M-45 -33Q0 -45 45 -33Q38 -13 0 -15Q-38 -13 -45 -33Z");layer(gold,"M-43 -31Q0 -23 43 -31M0 -51V-36M-10 -43Q0 -30 10 -43",3);layer(gold,oval(0,-54,4),2);
mask("beanie");layer(blue,"M-46 -23C-44 -89 44 -89 46 -23Z");for(let i=1;i<5;i++)both("#6878ea","M"+i*3+" -66Q"+i*9+" -53 "+i*9+" -34",2);dot(white,0,-74,10);layer("#5fd9fb","M-48 -38Q0 -49 48 -38V-18Q0 -30 -48 -18Z");layer(white,"M16 -40H34V-24H16Z");layer(blue,star(25,-32,6));

// Sky
mask("halo");layer("#ffde54",oval(0,-58,45,10),4);
mask("stars");both(gold,star(20,0,17,5,.55));both(white,star(35,-15,6));rim(gold);
mask("orbit");layer(sky,"M-50 11C-91 -23 80 -92 61 -41C55 -16 -20 17 -50 11Z",2);dot(gold,34,-18,8);dot(pink,-39,-22,6);dot(white,56,-55,3);
mask("crystal");both("#88edff","M4 -21L16 -55L29 -22L18 -12Z M25 -21L46 -44L40 -16Z");both(blue,"M16 -55L17 -14L29 -22Z M46 -44L27 -21L40 -16Z");layer(white,star(0,-24,10));sparkle(sky);
mask("aurora");for(let i=0;i<9;i++){const a=i*Math.PI/4.5;layer([gold,white,mint][i%3],star(55*Math.sin(a),6-55*Math.cos(a),6))}
mask("moon");layer("#fff3ac","M15 -78C-49 -85 -43 -10 13 -27Q32 -35 30 -52C3 -16 -35 -66 15 -78Z");layer(white,star(9,-57,8)+star(24,-68,5)+star(27,-38,4));sparkle(gold);
mask("sun");layer("#ff9633",star(0,-48,34,13,.72));dot(gold,0,-48,22);layer(white,"M-15 -49Q-12 -64 4 -63",3);both(gold,"M21 -13L32 -23M29 -9L43 -17M34 -5L47 -7",2);
mask("comet");layer("#fda764","M-57 10Q-27 -30 46 -56L46 -41Q-4 -36 -57 10Z");layer(white,"M-46 17Q-9 -22 32 -29",2);layer(sky,star(40,-49,19,5,.55));layer(white,star(40,-49,9));layer(gold,star(-30,-15,5)+star(-47,-5,4));

// Face paint
mask("blush");blush();for(let n=0;n<7;n++)dots("#964129",10+4*n,14+(n*7)%9,1.6);
mask("clouds");both(white,"M18 21Q8 10 21 11C24 -2 36 6 35 11Q47 7 43 20Z");both(sky,"M21 26L19 31M31 26L29 31M41 25L39 30",2);
mask("waves");for(let i=0;i<3;i++)both([blue,sky,white][i],"M16 "+(13+i*6)+"q6 -6 14 0t15 -2",3);
mask("cherry");both("#177e57","M22 23L27 9L38 19",2);both("#51b875","M26 10Q28 1 42 8Q37 15 26 10Z");dots(rose,21,23,6);dots(rose,37,20,6);dots(white,19,21,1.6);dots(white,35,18,1.6);
mask("drops");both("#31b8e4","M23 10C24 17 39 25 25 30C10 29 21 15 23 10Z M39 6Q49 20 39 18Q31 18 39 6Z");both(white,"M19 22L20 25",2);
mask("petals");for(const [x,y] of [[23,10],[35,10],[39,19],[29,25],[20,20]])dots(pink,x,y,6);dots(white,29,17,6);dots(gold,29,17,3);
mask("lightning");both(gold,"M45 -1L21 14L30 15L15 34L44 12L34 11Z");both(white,"M37 6L27 12M41 22L32 30",2);

// Technology
mask("robot");layer("#171c44d4","M-49 -14H49V6L35 16H12L0 6L-12 16H-35L-49 6Z");layer(mint,"M-46 0H46",4);both(sky,"M49 -8V5L36 16H27",2);
mask("circuit");both(mint,"M43 -20V-7L34 2V17L24 27H13 M44 4V20L35 29 M19 14H28V8",2);dots(white,13,27,3);dots(mint,35,29,3);dots(white,19,14,2);both(ink,"M35 -22H46V-13H35Z");
mask("radar");dot("#39e9bc42",22,0,20);layer(mint,oval(22,0,20)+oval(22,0,12)+"M22 -24V24M-2 0H47",1.3);layer("#58fec38f","M22 0L22 -19Q35 -19 41 -7Z");dot(white,14,8,2.5);layer(mint,"M40 12L46 19H54",2);
mask("hologram");both(sky,"M11 -28H41L51 -18V-9M51 7V18L42 27H31",3);for(let i=-3;i<=3;i++)layer("#8ff8ff95","M-42 "+i*5+"H42",1.3);layer(white,"M-8 22H10M-5 26H6",2);
mask("headphones");layer(ink,"M-51 0C-65 -93 65 -93 51 0",9);layer(plum,"M-51 0C-65 -93 65 -93 51 0",4);dots(ink,50,5,12,24);dots(plum,54,4,9,20);both(pink,"M55 -7V14",3);
mask("pilot");layer(ink,"M-51 -2Q-64 -72 0 -72Q64 -72 51 -2L39 -18Q0 -33 -39 -18Z");both(rose,"M6 -69L12 -27",6);layer(white,"M0 -68V-27",4);rim(ink);both(sky,oval(21,0,17,13),4);shine();
mask("vr");layer("#e1edff","M-54 -19Q0 -29 54 -19V11Q43 30 0 15Q-43 30 -54 11Z");layer(ink,"M-48 -15Q0 -23 48 -15V9Q41 21 0 9Q-41 21 -48 9Z");both(sky,"M34 -8L28 4M25 -8L19 4",3);
mask("laser");both("#ff135777","M17 -5L74 -1V4L17 6Z");both("#ff284c","M16 0H74",4);both(white,"M18 0H73",1.4);both(white,star(21,0,8));

const catalog=Object.entries(groups).flatMap(([group,items])=>Object.entries(items).map(([id,label])=>[id,label,group]));
assert.equal(catalog.length,64);
for(const col of [0,1])assert.equal(new Set(catalog.map(item=>item[col])).size,64);
const ids=catalog.map(([id])=>id);
assert.deepEqual(Object.keys(masks).sort(),ids.filter(id=>!oldPhoto.includes(id)||id==="aurora").sort());
for(const id of oldAndroid.concat(oldPhoto))assert(ids.includes(id));
Object.assign(masks,require('./mask-art-polish.cjs'));
assert.deepEqual(Object.keys(masks).sort(),ids.slice().sort());
const header='// Generated by tools/generate-masks.cjs. Edit the source artwork there.\n';
function emit(file,content){
 const dest=path.join(__dirname,'..',file);
 if(process.argv.includes('--check'))assert(fs.readFileSync(dest,'utf8')===header+content,'Stale mask catalog in '+file);
 else fs.writeFileSync(dest,header+content);
}
const json=JSON.stringify;
emit('web/ts/app/mask-art.ts',
 'export const maskCatalog=[\n'+catalog.map(item=>' '+json(item)).join(',\n')+'\n] as const;\n'+
 'export type MaskLayer = [color:string,path:string,stroke:number,mirror:boolean];\n'+
 'export const maskPaths:Partial<Record<string,MaskLayer[]>>={\n'+
 Object.entries(masks).map(([id,layers])=>' '+id+':'+json(layers)).join(',\n')+'\n};\n');
const labels=Object.fromEntries(catalog.map(([id,label])=>[id,id==="cat"?"Ушки":label]));
const androidOrder=[...oldAndroid,...ids.filter(id=>!oldAndroid.includes(id))];
function argb(hex){return '0x'+(hex.slice(7)||'ff')+hex.slice(1,7)+'.toInt()'}
const generated=Object.entries(masks).map(([id,layers])=>{
 const parts=layers.map(([color,d,stroke,mirror])=>'        MaskShape('+[argb(color),json(d),stroke+'f',mirror].join(', ')+')');
 return '    "'+id+'" -> listOf(\n'+parts.join(',\n')+'\n    )';
});
emit('android-native/app/src/main/kotlin/com/socialnet/mobile/MaskArt.kt',
 'package com.socialnet.mobile\n\ninternal val effectNames = listOf(\n    "none" to "Без маски",\n'+
 androidOrder.map(id=>'    "'+id+'" to '+json(labels[id])).join(',\n')+'\n)\n\n'+
 'internal val maskGroups = linkedMapOf(\n'+Object.entries(groups).map(([name,items])=>'    '+json(name)+' to listOf('+Object.keys(items).map(id=>json(id)).join(', ')+')').join(',\n')+'\n)\n\n'+
 'internal fun maskArt(id: String): List<MaskShape> = when (id) {\n'+generated.join('\n')+'\n    else -> emptyList()\n}\n');
