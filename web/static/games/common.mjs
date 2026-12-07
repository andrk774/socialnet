import {gameOffline} from './offline.mjs';
export const $=id=>document.getElementById(id);
export function vault(id){
  const key='sn-arcade-save-'+id;let data={v:1,current:null,stats:{games:0,wins:0,best:0,lines:0},settings:{sound:false,vibration:false,gestures:true,swipe:24,repeat:110},updatedAt:null};
  try{const s=JSON.parse(localStorage.getItem(key)||'null');if(s?.v===1&&s.stats&&s.settings)data={...data,...s,stats:{...data.stats,...s.stats},settings:{...data.settings,...s.settings}}}catch{}
  function normalize(){for(const k of ['games','wins','best','lines'])if(!Number.isSafeInteger(data.stats[k])||data.stats[k]<0)data.stats[k]=0;for(const k of ['sound','vibration','gestures'])data.settings[k]=data.settings[k]===true;data.settings.swipe=Math.max(12,Math.min(80,Number(data.settings.swipe)||24));data.settings.repeat=Math.max(60,Math.min(240,Number(data.settings.repeat)||110))}
  normalize();
  function save(){normalize();data.updatedAt=new Date().toISOString();try{localStorage.setItem(key,JSON.stringify(data))}catch{const e=$('status')||$('storage');if(e)e.textContent='Не удалось сохранить партию: проверьте свободное место и настройки браузера.'}}
  return {get data(){return data},save,replace(s){if(!s||s.v!==1||!s.stats||!s.settings)throw Error('Сохранение несовместимо.');data=s;save()},finish(score,win=false){data.stats.games++;if(win)data.stats.wins++;data.stats.best=Math.max(data.stats.best,score);save()}};
}
let audio;
export function feedback(settings,type='move'){
  if(settings.vibration&&navigator.vibrate)navigator.vibrate(type==='clear'?[18,30,18]:12);
  if(!settings.sound)return;
  try{audio??=new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=type==='clear'?660:type==='drop'?180:420;g.gain.setValueAtTime(.045,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.1);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.11)}catch{}
}
export function settingsUI(v,onchange=()=>{}){
  for(const id of ['sound','vibration','gestures'])if($(id)){$(id).checked=!!v.data.settings[id];$(id).onchange=()=>{v.data.settings[id]=$(id).checked;v.save();onchange()}}
  for(const id of ['swipe','repeat'])if($(id)){$(id).value=v.data.settings[id];$(id).oninput=()=>{v.data.settings[id]=Number($(id).value);if($(id+'-value'))$(id+'-value').textContent=$(id).value;v.save();onchange()};if($(id+'-value'))$(id+'-value').textContent=$(id).value}
}
export function statistics(v,extra=[]){const s=v.data.stats;if($('stats'))$('stats').textContent=`Завершено партий: ${s.games} · Победы: ${s.wins} · Рекорд: ${s.best}${s.lines?' · Линии: '+s.lines:''}`;
  if($('achievements')){const list=[...(s.games>=1?['Первая партия']:[]),...(s.games>=10?['Десять партий']:[]),...(s.wins>=1?['Первая победа']:[]),...extra];$('achievements').replaceChildren(...list.map(t=>{const e=document.createElement('span');e.className='achievement';e.textContent='◆ '+t;return e}))}
}
export function initCommon(id,v,reload){
  gameOffline(id,$('download'),$('offline'));settingsUI(v);statistics(v);
  if($('cloud-save'))syncUI(id,v,reload);
}
export async function arcadeAPI(path,options={}){try{const client=await import('/static/app/api.js');return await client.api(options.method||'GET','/arcade/'+path,options.body?JSON.parse(options.body):undefined)}catch(error){const status=error.status;const e=Error(status===401?'Войдите в SocialNet, чтобы синхронизировать игры.':status===404?'Сервис игр ещё не доступен на этом сервере.':status===409?'На другом устройстве появилась новая версия. Сначала получите сохранение.':status===422?'Сервер не подтвердил запись партии. Локальный результат сохранён.':'Сервер недоступен. Локальная партия сохранена.');e.status=status;throw e}}
const api=arcadeAPI;
function syncUI(id,v,reload){let revision=null;const status=$('cloud-status');
  const run=async fn=>{for(const x of ['cloud-save','cloud-load'])$(x).disabled=true;try{await fn()}catch(e){status.textContent=e.message}finally{for(const x of ['cloud-save','cloud-load'])$(x).disabled=false}};
  $('cloud-save').onclick=()=>run(async()=>{const current=await api('saves/'+id);if(current.revision&&revision!==current.revision&&!confirm('В облаке уже есть партия. Заменить её сохранением с этого устройства?'))return;revision=current.revision;v.save();const r=await api('saves/'+id,{method:'PUT',body:JSON.stringify({revision,data:v.data})});revision=r.revision;status.textContent='Сохранено в вашем аккаунте SocialNet.'});
  $('cloud-load').onclick=()=>run(async()=>{const r=await api('saves/'+id);if(!r.revision){status.textContent='В аккаунте пока нет сохранения этой игры.';return}if(v.data.current&&!confirm('Загрузить облачную партию вместо партии на этом устройстве?'))return;v.replace(r.data);revision=r.revision;status.textContent='Сохранение получено.';reload()});
}
