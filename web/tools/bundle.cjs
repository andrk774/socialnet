// Bundle the emitted modules without changing TypeScript's checked output.
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const args=['static/app/main.js','--bundle','--format=esm','--target=es2022','--minify','--outfile=static/app/bundle.js'];
const cwd=path.resolve(__dirname,'..');
if(process.env.ESBUILD_BINARY) execFileSync(process.env.ESBUILD_BINARY,args,{cwd,stdio:'inherit'});
else execFileSync(process.platform==='win32'?'npx.cmd':'npx',['--yes','esbuild@0.28.2',...args],{cwd,stdio:'inherit',shell:process.platform==='win32'});
