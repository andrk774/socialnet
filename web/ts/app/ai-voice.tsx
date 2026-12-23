import {h} from '../vendor/preact/index.js';
import {useEffect,useRef,useState} from '../vendor/preact/hooks.js';

interface Recognition {
  lang:string;processLocally:boolean;
  start():void;abort():void;
  onresult:(e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void;
  onend:()=>void;
  onerror:(event:{error:string})=>void;
}
interface RecognitionFactory {
  new():Recognition;
  available(options:{langs:string[];processLocally:true}):Promise<string>;
}
function speechInput(){
  const api=window as Window&{SpeechRecognition?:RecognitionFactory;webkitSpeechRecognition?:RecognitionFactory};
  const factory=api.SpeechRecognition??api.webkitSpeechRecognition;
  // Older Web Speech providers may stream audio for remote transcription.
  if (factory?.available&&'processLocally' in factory.prototype) return factory;
  return undefined;
}

export function MangoVoice({busy,locked,lock,append,answer,language}:{
  busy:boolean;locked:boolean;lock:(value:boolean)=>void;append:(text:string)=>void;answer?:string;language:string;
}){
  const [voice,setVoice]=useState<SpeechSynthesisVoice>(),[canListen,setCanListen]=useState(false);
  const [reading,setReading]=useState(false),[problem,setProblem]=useState('');
  const mic=useRef<Recognition>(),audio=useRef<SpeechSynthesisUtterance>();
  function stopReading(){
    if (audio.current) {audio.current=undefined;window.speechSynthesis.cancel();setReading(false)}
  }
  function stopListening(){
    const current=mic.current;
    mic.current=undefined;
    current?.abort();lock(false);
  }
  useEffect(()=>{
    let alive=true;
    const speech=window.speechSynthesis;
    const refresh=()=>setVoice(speech?.getVoices().find(item=>item.localService&&item.lang.toLowerCase().startsWith(language.slice(0,2))));
    refresh();
    speech?.addEventListener('voiceschanged',refresh);
    void Promise.resolve().then(()=>speechInput()?.available({langs:[language],processLocally:true})).then(state=>{
      if (alive) setCanListen(state==='available');
    }).catch(()=>{});
    function hide(){if (document.hidden) {stopReading();stopListening()}}
    document.addEventListener('visibilitychange',hide);
    return ()=>{
      alive=false;
      document.removeEventListener('visibilitychange',hide);
      speech?.removeEventListener('voiceschanged',refresh);
      stopReading();stopListening();
    };
  },[language]);
  useEffect(()=>{stopReading();setProblem('')},[answer,busy]);
  function read(){
    if (reading) {stopReading();return}
    if (!voice||!answer) return;
    const item=new SpeechSynthesisUtterance(answer);
    audio.current=item;item.voice=voice;item.lang=voice.lang;
    item.onend=()=>{if (item===audio.current){audio.current=undefined;setReading(false)}};
    const failed=()=>{if (item===audio.current){audio.current=undefined;setReading(false);setProblem('Не удалось озвучить ответ на устройстве.')}};
    item.onerror=failed;
    setReading(true);setProblem('');
    try {window.speechSynthesis.speak(item)} catch {failed()}
  }
  function listen(){
    if (mic.current) {stopListening();return}
    const Input=speechInput();
    if (!Input||!canListen||busy) return;
    setProblem('');stopReading();
    try {
      const current=new Input();
      current.processLocally=true;
      if (current.processLocally!==true) throw new Error();
      mic.current=current;current.lang=language;
      current.onresult=e=>{
        if (current!==mic.current) return;
        const text=e.results[0]?.[0]?.transcript?.trim();
        if (text) append(text); else setProblem('Речь не распознана. Попробуйте ещё раз.');
        stopListening();
      };
      current.onend=()=>{if (current===mic.current){mic.current=undefined;lock(false)}};
      current.onerror=e=>{
        if (current!==mic.current) return;
        setProblem(e.error==='not-allowed'?'Разрешите доступ к микрофону в настройках браузера.':'Речь не распознана. Проверьте языковой пакет и микрофон.');
        current.onend();
      };
      lock(true);current.start();
    } catch {stopListening();setProblem('Не удалось включить локальный голосовой ввод.')}
  }
  if (!voice&&!canListen) return <details class="ai-device-voice-info">
    <summary>Голос Манго</summary>
    <small>В этом браузере нет доступной автономной диктовки и озвучивания для выбранного языка. Манго использует только локальные голоса и языковые пакеты.</small>
  </details>;
  return <div class="ai-device-voice">
    {canListen&&<button type="button" aria-pressed={locked} onClick={listen} disabled={busy}>{locked?'Отменить запись':'Надиктовать'}</button>}
    {voice&&answer&&<button type="button" aria-pressed={reading} onClick={read} disabled={busy||locked}>{reading?'Остановить чтение':'Озвучить ответ'}</button>}
    <small role="status">{locked?'Слушаю… Текст появится в черновике.':canListen?'Голосовой ввод на устройстве. Отправка вручную.':'Автономная диктовка недоступна.'}{!voice&&' Локального голоса для чтения нет.'}</small>
    {problem&&<small role="alert">{problem}</small>}
  </div>;
}
