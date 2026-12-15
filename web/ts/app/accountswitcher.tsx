import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {Self,UserCard,login,verify2FA,fullName,get,withSessionDeadline} from "./api.js";
import {Avatar,ErrorLine,Loading} from "./ui.js";

interface Methods {local:boolean;providers:{id:string;label:string;url:string}[]}
const key="sn-known-profiles";

// Keep only public profile fields, including when migrating the previous
// profile list that also stored the user's email address.
function card(p:UserCard):UserCard{
  return {id:p.id,username:p.username,first_name:p.first_name,last_name:p.last_name,avatar_url:p.avatar_url};
}
function read():UserCard[]{
  try{
    const a=JSON.parse(localStorage.getItem(key)??"[]");
    return Array.isArray(a)?a.filter(v=>typeof v?.id==="number"&&typeof v.username==="string"&&typeof v.first_name==="string"&&typeof v.last_name==="string").slice(0,5).map(card):[];
  }catch{return []}
}
function save(profiles:UserCard[]){
  try{localStorage.setItem(key,JSON.stringify(profiles))}catch{}
}

export function AccountSwitcher({user}:{user:Self}){
  const [profiles,setProfiles]=useState(read);
  const [email,setEmail]=useState(""),[password,setPassword]=useState("");
  const [mfa,setMFA]=useState(""),[code,setCode]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  const [profile,select]=useState<UserCard>();
  const [methods,show]=useState<Methods>();
  const dialog=useRef<HTMLDialogElement>(null);

  useEffect(()=>{
    const all=[card(user),...read().filter(x=>x.id!==user.id)].slice(0,5);
    setProfiles(all);save(all);
    const changed=(e:StorageEvent)=>{if(e.key===key)setProfiles(read())};
    window.addEventListener("storage",changed);
    return()=>window.removeEventListener("storage",changed);
  },[user.id,user.username,user.first_name,user.last_name,user.avatar_url]);

  function clear(){setPassword("");setEmail("");setMFA("");setCode("");setError(null)}
  function open(p?:UserCard){
    clear();select(p);dialog.current?.showModal();
    if(!methods)void withSessionDeadline(signal=>get<Methods>("/auth/providers",signal)).then(show,setError);
  }
  function remove(id:number){
    const all=read().filter(x=>x.id!==id);setProfiles(all);save(all);
  }
  async function submit(e:Event){
    e.preventDefault();if(busy)return;
    setBusy(true);setError(null);
    try{
      const signIn=async()=>{
        if(mfa)await verify2FA(mfa,code.trim());
        else{
          const result=await login(email.trim(),password);setPassword("");
          if(result.mfa_token){setMFA(result.mfa_token);return}
        }
        location.replace("/");
      };
      // Refresh rotates a cookie shared by tabs. Don't let a pending rotation
      // restore the previous account after a successful sign-in.
      if(navigator.locks)await navigator.locks.request("socialnet-refresh",signIn);
      else await signIn();
    }catch(e){setError(e)}finally{setBusy(false)}
  }
  return <section class="account-profiles">
    <h2>Другие аккаунты</h2>
    {profiles.filter(p=>p.id!==user.id).map(p=><div key={p.id} class="account-profile-row">
      <button onClick={()=>open(p)} aria-label={`Переключиться на ${fullName(p)}`}>
        <Avatar user={p} size={48}/><span><strong>{fullName(p)}</strong><small>@{p.username}</small></span>
      </button>
      <button class="profile-remove" onClick={()=>remove(p.id)} aria-label={`Забыть ${p.username}`}>×</button>
    </div>)}
    <button class="account-add" onClick={()=>open()}><span aria-hidden="true">＋</span>Добавить аккаунт</button>
    <p class="muted">Здесь сохраняются только имена и аватары. Для переключения войдите снова.</p>
    <dialog ref={dialog} class="music-dialog account-login" aria-label="Переключение аккаунта" onClose={clear}
      onCancel={e=>{if(busy)e.preventDefault()}}>
      <div class="stack">
        <h2>{mfa?"Подтверждение входа":profile?"Войти как @"+profile.username:"Войти в другой аккаунт"}</h2>
        {!methods&&!error&&<Loading/>}
        {methods?.local&&<form class="stack" onSubmit={submit}>
          {mfa?<label>Код двухфакторной защиты или резервный код
            <input required autoComplete="one-time-code" value={code} onInput={e=>setCode(e.currentTarget.value)}/>
          </label>:<>
            <label>Электронная почта<input type="email" required autoComplete="username" value={email} onInput={e=>setEmail(e.currentTarget.value)}/></label>
            <label>Пароль<input type="password" required autoComplete="current-password" value={password} onInput={e=>setPassword(e.currentTarget.value)}/></label>
          </>}
          <button class="primary" disabled={busy}>Войти</button>
        </form>}
        {!mfa&&!busy&&methods?.providers.map(p=><a class="primary" data-external key={p.id} href={p.url+"?switch=1"}>{p.label}</a>)}
        <ErrorLine error={error}/>
        <button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Отмена</button>
      </div>
    </dialog>
  </section>;
}
