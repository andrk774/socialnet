const key="socialnet-link-check-enabled";
export function linkCheckEnabled():boolean {try{return localStorage.getItem(key)!=="false";}catch{return true;}}
export function setLinkCheckEnabled(enabled:boolean):void {localStorage.setItem(key,String(enabled));}
