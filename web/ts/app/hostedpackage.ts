export interface HostedFile {name:string;content:string}
export interface HostedCode {html:string;css:string;js:string;entry?:string;files?:HostedFile[]}
export interface HostingLimits {max_bytes:number;max_files:number}
export const defaultHostingLimits:HostingLimits={max_bytes:20*1024*1024,max_files:1000};
export function codeBytes(c:HostedCode){return new TextEncoder().encode(c.html+c.css+c.js+(c.files||[]).map(f=>f.content).join("")).length}
export function codeReady(c:HostedCode){return c.files?.length?c.files.some(f=>f.name===c.entry&&/\.html?$/i.test(f.name)&&!!f.content.trim()):!!c.html.trim()}
export function validFileName(name:string){return name.length<=240&&!/[\\?#%:\u0000-\u001f\u007f]/.test(name)&&!name.split('/').some(p=>!p||p==='.'||p==='..')&&/\.(html?|css|m?js|json|txt)$/i.test(name)}

// Read text only. Uploaded HTML is never inserted into the editor's DOM.
export async function readPreviewFiles(files:File[],limits=defaultHostingLimits):Promise<HostedCode>{
 if(!files.length||files.length>limits.max_files||files.reduce((n,f)=>n+f.size,0)>limits.max_bytes)throw new Error(`Выберите до ${limits.max_files} файлов общим размером до ${Math.floor(limits.max_bytes/1048576)} МиБ.`);
 const folder=files.every(f=>!!f.webkitRelativePath);
 const names=files.map(f=>folder?f.webkitRelativePath.split('/').slice(1).join('/'):f.name);
 const seen=new Set<string>();
 for(const name of names){const key=name.toLowerCase();if(!validFileName(name))throw new Error(`Неподдерживаемый файл или путь: ${name}. Разрешены HTML, CSS, JS, MJS, JSON и TXT.`);if(seen.has(key))throw new Error(`Повторяется имя файла: ${name}`);seen.add(key)}
 const entries=names.filter(n=>/\.html?$/i.test(n));
 if(!entries.length)throw new Error("В пакете должен быть HTML-файл.");
 const entry=entries.find(n=>/^index\.html?$/i.test(n))||entries[0];
 const result:HostedCode={html:"",css:"",js:"",entry,files:await Promise.all(files.map(async(f,i)=>({name:names[i],content:await f.text()})))};
 if(codeBytes(result)>limits.max_bytes||!codeReady(result))throw new Error("Нужна непустая HTML-точка входа; размер пакета превышать лимит сервера не должен.");
 return result;
}
