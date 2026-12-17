import { Loader } from "./loaders.js";
import { startupLoader } from "./session.js";
import {h} from "../vendor/preact/index.js";
export function SessionScreen({error=false,retry}:{error?:boolean;retry?:()=>void}){
 return <main id="main" tabIndex={-1} class="session-screen"><section class="session-card" aria-labelledby="session-title">
  <span class="app-boot-logo" aria-hidden="true">s</span>
  <h1 id="session-title">{error?"Не удалось восстановить соединение":"Открываем SocialNet"}</h1>
  <p role="status">{error?"Не удалось связаться с сервером. Повторно вводить пароль пока не нужно — попробуйте подключиться ещё раз.":"Восстанавливаем сеанс…"}</p>
  {error?<div class="session-actions"><button class="primary" onClick={retry}>Повторить подключение</button><a href="/offline">Сохранённые материалы</a></div>:<Loader style={startupLoader()}/>}
 </section></main>;
}
