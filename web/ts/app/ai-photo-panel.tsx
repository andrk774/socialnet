import {h} from '../vendor/preact/index.js';
import {useEffect,useRef,useState} from '../vendor/preact/hooks.js';
import {Capability,installed} from './ai-device.js';
import {barcodeScanner,describePhoto} from './ai-photo.js';

export function PhotoPanel({vision}:{vision:Capability}){
  const [file,setFile]=useState<File>(),[preview,setPreview]=useState('');
  const [busy,setBusy]=useState(false),[result,setResult]=useState(''),[error,setError]=useState('');
  const request=useRef<AbortController>();
  const model=installed(vision),scan=!!barcodeScanner();
  useEffect(()=>{
    if (!file) {setPreview('');return}
    const url=URL.createObjectURL(file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  useEffect(()=>()=>request.current?.abort(),[]);
  function cancel(){
    request.current?.abort();request.current=undefined;setBusy(false);
  }
  function select(next?:File){
    cancel();setError('');setResult('');setFile(undefined);
    if (next) {
      if (!model&&!scan&&next.type!=='image/jpeg') {setError('Для проверки геометки выберите JPEG.');return}
      if (!['image/jpeg','image/png','image/webp'].includes(next.type)||!next.size||next.size>10*1024*1024) {
        setError('Выберите JPEG, PNG или WebP до 10 МБ.');return;
      }
      setFile(next);
    }
  }
  async function analyze(mode:'objects'|'landmark'){
    if (!file||request.current) return;
    const task=new AbortController();request.current=task;
    setBusy(true);setResult('');setError('');
    try {
      const text=await describePhoto(file,mode,vision,task.signal);
      if (!task.signal.aborted) setResult(text);
    } catch {if (!task.signal.aborted) setError('Не удалось прочитать снимок. Попробуйте другой файл.')}
    finally {if (task===request.current) {request.current=undefined;setBusy(false)}}
  }
  return <details class="ai-device-photo">
    <summary>Распознать фото</summary>
    <p>{model?'Модель браузера определяет предметы и известные места.'+(vision==='en'?' Ответ будет на английском.':''):'Модель зрения недоступна. Можно проверить геометку JPEG'+(scan?' и прочитать QR- или штрихкод.':'.')}</p>
    <p>Снимок остаётся на устройстве. При поиске места Манго также проверит геометку JPEG по небольшому списку ориентиров.</p>
    <label>{model||scan?'Фото':'JPEG'} до 10 МБ<input type="file" accept={model||scan?'image/jpeg,image/png,image/webp':'image/jpeg'} onChange={e=>{const chosen=e.currentTarget.files?.[0];e.currentTarget.value='';if (chosen) select(chosen)}}/></label>
    {preview&&<div class="ai-device-actions">
      <img src={preview} alt="Выбранное фото"/>
      {(model||scan)&&<button type="button" disabled={busy} onClick={()=>void analyze('objects')}>{model?'Предметы в кадре':'Прочитать код'}</button>}
      <button type="button" disabled={busy||(!model&&file?.type!=='image/jpeg')} onClick={()=>void analyze('landmark')}>{model?'Место и достопримечательность':'Проверить геометку'}</button>
      <button type="button" onClick={()=>select()}>{busy?'Отменить и убрать':'Убрать фото'}</button>
    </div>}
    {busy&&<p role="status">Анализирую снимок…</p>}
    {error&&<p role="alert">{error}</p>}
    {result&&<p class="ai-device-result" role="status" dir="auto">{result}</p>}
  </details>;
}
