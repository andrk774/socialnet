// Bundle the emitted modules without changing TypeScript's checked output.
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const args=['static/app/main.js','--bundle','--format=esm','--target=es2022','--minify','--charset=utf8','--outfile=static/app/bundle.js'];
const cwd=path.resolve(__dirname,'..');
// Preserve the deployed player and viewer changes from 130d828, whose
// TypeScript sources were unavailable. Fail closed on any conflicting edit.
const root=path.resolve(cwd,'..'),overlay='web/tools/release-130d828.patch';
const apply=(...opts)=>execFileSync('git',['apply',...opts,overlay],{cwd:root,stdio:'pipe'});
try { apply('--reverse','--check') } catch {
  try { apply('--check');apply() } catch(err){console.error(err.stderr.toString());throw err}
}
for (const options of [args, ['entry.css','--bundle','--minify-whitespace','--charset=utf8','--outfile=static/entry.css']]) {
  if(process.env.ESBUILD_BINARY) execFileSync(process.env.ESBUILD_BINARY,options,{cwd,stdio:'inherit'});
  else execFileSync(process.platform==='win32'?'npx.cmd':'npx',['--yes','esbuild@0.28.2',...options],{cwd,stdio:'inherit',shell:process.platform==='win32'});
}
