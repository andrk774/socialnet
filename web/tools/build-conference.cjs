// Scoped build: do not regenerate unrelated work-in-progress screens.
const fs=require('node:fs'),path=require('node:path');
const ts=require(process.env.TYPESCRIPT_PATH||'typescript');
const web=path.resolve(__dirname,'..');
for(const file of ['conference-types.ts','conference-rtc.ts','conference-media.ts','meeting-board.tsx','emoji-catalog.ts','mask-art.ts','mask-renderer.ts','mask-picker.tsx','face-overlay.ts','conference.tsx','main.tsx','calls.tsx','messages.tsx']){
 const source=fs.readFileSync(path.join(web,'ts/app',file),'utf8');
 const result=ts.transpileModule(source,{fileName:file,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.React,jsxFactory:'h',jsxFragmentFactory:'Fragment'}});
 if(result.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error))throw new Error(ts.formatDiagnosticsWithColorAndContext(result.diagnostics,{getCurrentDirectory:()=>web,getNewLine:()=> '\n',getCanonicalFileName:f=>f}));
 fs.writeFileSync(path.join(web,'static/app',file.replace(/\.tsx?$/,'.js')),result.outputText);
}
