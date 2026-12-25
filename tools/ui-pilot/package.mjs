import {readFileSync,readdirSync,writeFileSync,mkdirSync,copyFileSync,cpSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
const files=[];
function walk(dir,prefix=''){for(const f of readdirSync(dir,{withFileTypes:true})){const name=prefix+f.name;if(f.isDirectory())walk(join(dir,f.name),name+'/');else if(/\.(html|css|js|txt)$/.test(name))files.push({name,content:readFileSync(join(dir,f.name),'utf8')});else throw Error('Unsupported hosted file: '+name);}}
copyFileSync('node_modules/@vkontakte/vkui/LICENSE','dist/UI-LICENSE.txt');
copyFileSync('node_modules/react/LICENSE','dist/REACT-LICENSE.txt');
copyFileSync('node_modules/react-dom/LICENSE','dist/REACT-DOM-LICENSE.txt');
for(const dep of ['icons','vkjs','vkui-floating-ui','icons-sprite']){
  copyFileSync('node_modules/@vkontakte/'+dep+'/LICENSE','dist/'+dep+'-LICENSE.txt');
}
walk('dist');const result=JSON.stringify({html:'',css:'',js:'',entry:'index.html',files});
if(Buffer.byteLength(result)>20*1024*1024)throw Error('Package exceeds hosting limit');
mkdirSync('artifacts',{recursive:true});writeFileSync('artifacts/ui-pilot.json',result);
const target=resolve('../../web/static/downloads/ui-pilot.json');mkdirSync(dirname(target),{recursive:true});writeFileSync(target,result);
console.log(`Hosted package: ${files.length} files, ${Buffer.byteLength(result)} bytes`);
cpSync('dist','../../web/static/ui-pilot',{recursive:true});
