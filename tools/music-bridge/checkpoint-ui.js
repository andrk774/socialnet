let checkpoint=null;
document.getElementById('scanLibrary').onclick=()=>action(async()=>{
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!SocialnetVK.vkPage(tab?.url))throw Error('Откройте свою музыку или плейлист источника.');
 const r=await chrome.runtime.sendMessage({op:'autoStart',tabId:tab.id,label:document.getElementById('playlist').value});if(r.error)throw Error(r.error);
 await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js','collect.js','scan-library.js']});
 return 'Сбор запущен на странице источника. Прогресс и остановка — внизу страницы. Песни не включаются.';
});
async function refreshCheckpoint(){
 const reply=await chrome.runtime.sendMessage({op:'checkpoint'});
 checkpoint=reply.queue||null;
 document.getElementById('checkpointStatus').textContent=checkpoint?`Обработано ${checkpoint.index} из ${checkpoint.keys.length}. ${checkpoint.index===checkpoint.keys.length?'Очередь завершена.':'Можно продолжить с сохранённой позиции.'}`:'Сохранённой очереди скачивания пока нет.';
 document.getElementById('resumeQueue').disabled=!checkpoint||checkpoint.index>=checkpoint.keys.length;
 document.getElementById('queueReport').disabled=!checkpoint;
}
document.getElementById('resumeQueue').onclick=()=>action(async()=>{
 await refreshCheckpoint();if(!checkpoint)return 'Очередь не найдена.';
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!SocialnetVK.vkPage(tab?.url)||new URL(tab.url).origin+new URL(tab.url).pathname!==checkpoint.source)throw Error('Откройте исходную страницу музыки источника: '+checkpoint.source);
 if(!confirm(`Продолжить скачивание с позиции ${checkpoint.index+1} из ${checkpoint.keys.length}? Убедитесь, что открыт нужный аккаунт источника.`))return 'Отменено.';
 for(const message of [{op:'autoStart',tabId:tab.id,label:''},{op:'resumeQueue',tabId:tab.id}]){const r=await chrome.runtime.sendMessage(message);if(r.error)throw Error(r.error);}
 await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js','auto-click.js']});
 return 'Очередь возобновлена на странице источника. Ссылки будут проверены заново.';
});
document.getElementById('queueReport').onclick=()=>action(async()=>{
 await refreshCheckpoint();if(!checkpoint)return 'Отчёта пока нет.';
 const text=['Перенос музыки в SocialNet — отчёт скачивания',`Обработано: ${checkpoint.index} / ${checkpoint.keys.length}`,`Осталось: ${checkpoint.keys.length-checkpoint.index}`,'Это скачивание файлов на компьютер, не подтверждение импорта в SocialNet.','',...checkpoint.results].join('\r\n');
 const url=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/plain;charset=utf-8'}));
 try{await chrome.downloads.download({url,filename:'socialnet-music/transfer-report.txt',saveAs:true});setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(e){URL.revokeObjectURL(url);throw e;}
 return 'Отчёт подготовлен.';
});
void refreshCheckpoint().catch(()=>{document.getElementById('checkpointStatus').textContent='Не удалось прочитать очередь. Обновите расширение.';});
