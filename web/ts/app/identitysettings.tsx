import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
import type {SecurityMethods} from "./securityfactor.js";
export function IdentityLinkSettings(){
 const load=useLoad(()=>get<{providers:{id:string;label:string}[]}>("/auth/providers"),[]);
 const methods=useLoad(()=>get<SecurityMethods>("/users/me/security-methods"),[]);
 const [password,setPassword]=useState("");const [code,setCode]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState<unknown>(null);
 if(!load.data?.providers.length)return null;
 if(!methods.data)return methods.error?<ErrorLine error={methods.error}/>:null;
 if(!methods.data.local_password)return <section><h2>Способ входа</h2><p>{methods.data.mango_linked?"Mango ID уже связан с вашим профилем SocialNet. Используйте «Войти с Mango ID», чтобы входить с тем же аккаунтом и паролем.":"Этот профиль использует внешний сервис входа."}</p></section>;
 async function link(id:string){setBusy(true);setError(null);try{const result=await post<{url:string}>(`/auth/oidc/${id}/link`,{password,code});setPassword("");setCode("");location.assign(result.url);}catch(e){setError(e);setBusy(false);}}
 return <section><h2>Связать аккаунт с сервисом входа</h2><p>Подтвердите пароль текущего аккаунта, затем войдите у провайдера. Ваш профиль и данные сохранятся. Аккаунты автоматически не объединяются.</p><label>Текущий пароль<input type="password" autoComplete="current-password" value={password} onInput={e=>setPassword(e.currentTarget.value)}/></label><label>Код двухфакторной аутентификации (если включена)<input inputMode="numeric" autoComplete="one-time-code" value={code} onInput={e=>setCode(e.currentTarget.value)}/></label><ErrorLine error={error}/>{load.data.providers.map(p=><button disabled={busy||!password} onClick={()=>link(p.id)}>Связать с {p.label}</button>)}</section>;
}
