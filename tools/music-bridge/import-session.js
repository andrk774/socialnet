(function(root){
  // The site may bundle its modules. Importing session.js then creates a second,
  // uninitialised singleton; authenticate through the existing HttpOnly session.
  async function connect(api){
    let current=null;
    const signedIn=async()=>{
      if(!await api.refresh()){current=null;throw Error('Сначала войдите в socialnet.');}
      const user=await api.get('/users/me');
      if(!Number.isSafeInteger(user?.id)||user.id<=0){current=null;throw Error('Не удалось подтвердить аккаунт SocialNet.');}
      return user;
    };
    current=await signedIn();
    const owner=current.id;
    async function verify(){
      const user=await signedIn();
      if(user.id!==owner){current=null;throw Error('Аккаунт SocialNet изменился. Откройте перенос заново.');}
      current=user;
    }
    const wrap=name=>async(...args)=>{await verify();return api[name](...args);};
    return {me:()=>current,get:wrap('get'),post:wrap('post'),upload:wrap('upload')};
  }
  const exported={connect};
  if(typeof module==='object'&&module.exports)module.exports=exported;
  else root.SocialnetImportSession=exported;
})(typeof globalThis==='object'?globalThis:this);
