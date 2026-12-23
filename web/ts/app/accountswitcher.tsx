import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useLayoutEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {Self,UserCard,login,register,verify2FA,fullName,get,withSessionDeadline} from "./api.js";
import {useNetwork} from "./network.js";
import {FieldIcon,PasswordField,SubmitButton,useFieldFeedback,Registration,RegistrationForm} from "./auth.js";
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
  const feedback=useFieldFeedback();
  const design=useNetwork();
  const [profiles,setProfiles]=useState(read);
  const [email,setEmail]=useState(""),[password,setPassword]=useState("");
  const [mfa,setMFA]=useState(""),[code,setCode]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  const [profile,select]=useState<UserCard>();
  const [creating,setCreating]=useState(false);
  const [methods,show]=useState<Methods>();
  const dialog=useRef<HTMLDialogElement>(null);

  useEffect(()=>{
    const all=[card(user),...read().filter(x=>x.id!==user.id)].slice(0,5);
    setProfiles(all);save(all);
    const changed=(e:StorageEvent)=>{if(e.key===key)setProfiles(read())};
    window.addEventListener("storage",changed);
    return()=>window.removeEventListener("storage",changed);
  },[user.id,user.username,user.first_name,user.last_name,user.avatar_url]);

  function clear(){feedback.clear();setPassword("");setEmail("");setMFA("");setCode("");setError(null);setCreating(false)}
  function changeMode(){
    feedback.clear();
    setPassword("");setEmail("");setError(null);setCreating(!creating);
  }
  useLayoutEffect(()=>{
    const panel=dialog.current;
    if(!panel?.open)return;
    panel.scrollTop=0;
    panel.querySelector("input")?.focus({preventScroll:true});
  },[creating,mfa,methods]);
  function open(p?:UserCard){
    clear();select(p);dialog.current?.showModal();
    if(!methods)void withSessionDeadline(signal=>get<Methods>("/auth/providers",signal)).then(show,setError);
  }
  function remove(id:number){
    const all=read().filter(x=>x.id!==id);setProfiles(all);save(all);
  }
  async function submit(registration?:Registration,fields?:FormData){
    if(busy)return;
    setBusy(true);setError(null);
    try{
      const signIn=async()=>{
        if(registration)await register(registration);
        else if(mfa)await verify2FA(mfa,String(fields?.get("code")??code).trim());
        else{
          const result=await login(String(fields?.get("email")??email).trim(),String(fields?.get("password")??password));setPassword("");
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
    <dialog ref={dialog} class="music-dialog account-login" aria-label={creating?"Регистрация":"Переключение аккаунта"} onClose={clear}
      onKeyDown={e=>{if(e.key==="Escape")e.stopPropagation()}}
      onClick={e=>{if((e.target as Element).closest('a[target="_blank"]'))e.stopPropagation()}}
      onCancel={e=>{if(busy)e.preventDefault()}}>
      <div class="sn-dialog-body">
        <div class="sn-dialog-head">
          <span class="sn-logo" aria-hidden="true">{design.mark}</span>
          <h2>{creating?"Регистрация":mfa?"Подтверждение входа":profile?"Войти как @"+profile.username:"Войти в другой аккаунт"}</h2>
          <button type="button" class="sn-dismiss" aria-label="Отмена" disabled={busy} onClick={()=>dialog.current?.close()}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
          </button>
        </div>
        {!methods&&!error&&<Loading/>}
        {methods?.local&&creating&&<RegistrationForm onSubmit={submit} busy={busy} error={error}/>}
        {methods?.local&&!creating&&<form class="auth-form" noValidate onInput={feedback.edit} onSubmit={e=>{
          e.preventDefault();
          if(feedback.validate(e.currentTarget))void submit(undefined,new FormData(e.currentTarget));
        }}>
          {mfa?<label>Код двухфакторной защиты или резервный код
            <input {...feedback.attrs("code")} name="code" required autoComplete="one-time-code" value={code} onInput={e=>setCode(e.currentTarget.value)}/>{feedback.note("code")}
          </label>:<>
            <label>Электронная почта<FieldIcon name="mail">
              <input {...feedback.attrs("email")} name="email" placeholder="name@example.com" type="email" required autoComplete="username" value={email} onInput={e=>setEmail(e.currentTarget.value)}/>
            </FieldIcon>{feedback.note("email")}</label>
            <PasswordField feedback={feedback} value={password} onInput={e=>setPassword((e.target as HTMLInputElement).value)}/>
          </>}
          <SubmitButton label="Войти" busy={busy}/>
        </form>}
        {methods?.local&&!mfa&&<button type="button" class="sn-alternate" disabled={busy} onClick={changeMode}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d={creating?"M20 12H4m7-7-7 7 7 7":"M12 4v16M4 12h16"}/>
          </svg>
          {creating?"Вернуться ко входу":"Создать новый аккаунт"}
        </button>}
        {!creating&&!mfa&&!busy&&methods?.providers.map(p=><a class="primary" data-external key={p.id} href={p.url+"?switch=1"}>{p.label}</a>)}
        {!creating&&<ErrorLine error={error}/>}
      </div>
    </dialog>
  </section>;
}
