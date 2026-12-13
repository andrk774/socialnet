// Read-only, explicit user action. Return types/counts, never URLs or credentials.
(() => {
  function kind(value) {
    if(!value)return 'нет источника';
    if(String(value).startsWith('blob:'))return 'blob (формат исходного потока неизвестен)';
    try {
      const u=new URL(value),path=u.pathname.toLowerCase();
      if(u.hostname==='mradx.net'||u.hostname.endsWith('.mradx.net'))return 'реклама';
      if(/\/(bb[123]|audio_api_unavailable)\.mp3$/.test(path))return 'служебный адрес';
      if(path.endsWith('.m3u8'))return 'HLS';
      if(path.endsWith('.mpd'))return 'DASH';
      if(/\.(mp3|m4a|ogg|opus|flac|wav|aac)$/.test(path))return 'аудиофайл';
      if(/\.(ts|m4s)$/.test(path))return 'сегмент';
    }catch{}
    return 'неизвестный формат';
  }
  const audio=[...document.querySelectorAll('audio')];
  const active=audio.filter(a=>!a.paused&&!a.ended&&a.readyState>=2);
  let record='недоступна';
  let fields='недоступны';
  try {
    const raw=window.getAudioPlayer?.().getCurrentAudio?.();
    if(Array.isArray(raw)) {
      record=kind(raw[2]);
      fields=`массив (${raw.length}); id: ${typeof raw[0]}, корректный=${/^\d+$/.test(String(raw[0]))}; owner: ${typeof raw[1]}, корректный=${/^-?\d+$/.test(String(raw[1]))}; название: ${typeof raw[3]}, непустое=${typeof raw[3]==='string'&&!!raw[3].trim()}; исполнитель: ${typeof raw[4]}`;
    }else fields=`формат ${typeof raw}, массив=false`;
  }catch{}
  const recent={HLS:0,DASH:0,'аудиофайл':0,'сегмент':0,'реклама':0,'служебный адрес':0};
  const now=performance.now();
  for(const entry of performance.getEntriesByType('resource')) {
    if(now-entry.startTime>120000)continue;
    const type=kind(entry.name);
    if(Object.hasOwn(recent,type))recent[type]++;
  }
  return [
    'Диагностика источника 0.1.20',
    `Аудиоэлементов: ${audio.length}; воспроизводятся: ${active.length}.`,
    `Источники активных аудио: ${active.length?active.map(a=>kind(a.currentSrc)).join('; '):'не обнаружены'}.`,
    `Запись текущего трека источника: ${record}.`,
    `Поля записи: ${fields}.`,
    `MediaSession: название=${!!navigator.mediaSession?.metadata?.title}, исполнитель=${!!navigator.mediaSession?.metadata?.artist}.`,
    `MediaKeys у активного аудио: ${active.some(a=>a.mediaKeys)?'есть (признак EME)':'не обнаружены; это не исключает защиту'}.`,
    `Ресурсы страницы за 2 минуты: HLS=${recent.HLS}, DASH=${recent.DASH}, аудиофайлы=${recent['аудиофайл']}, сегменты=${recent['сегмент']}.`,
    `Исключено: реклама=${recent['реклама']}, служебные адреса=${recent['служебный адрес']}. Недоступная запись плеера: ${record==='недоступна'||record==='нет источника'||record==='служебный адрес'}.`,
    'Ресурсы могут относиться к видео, рекламе или предыдущему треку; это подсказка, а не доказательство формата текущей песни.',
    'Нулевые счётчики не исключают поток: запросы могут идти из worker или не иметь расширения в адресе.'
  ].join('\n');
})();
