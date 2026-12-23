// Experimental built-in Prompt API. Never initiate model installation. Keep
// permissions, the supported language and image input separate from text.
export type Turn={role:'user'|'assistant';content:string};
type Input=Turn|{role:'user';content:({type:'text';value:string}|{type:'image';value:ImageBitmap})[]};
type Language='ru'|'en';
export type Capability=Language|'missing'|'unavailable';
type Options={
  expectedInputs:({type:'text';languages:Language[]}|{type:'image'})[];
  expectedOutputs:{type:'text';languages:Language[]}[];
};
interface Model {
  availability(options:Options):Promise<string>;
  create(options:Options&{signal:AbortSignal}):Promise<{
    prompt(input:Input[],options:{signal:AbortSignal}):Promise<string>;
    destroy():void;
  }>;
}
function device() {return (window as Window&{LanguageModel?:Model}).LanguageModel}
function options(language:Language,image:boolean):Options {
  const text={type:'text' as const,languages:[language]};
  return {expectedInputs:image?[text,{type:'image'}]:[text],expectedOutputs:[text]};
}
export async function deviceCapability(image:boolean):Promise<Capability> {
  const model=device();
  if (!model?.availability||!model.create) return 'unavailable';
  let missing=false;
  for (const lang of ['ru','en'] as const) {
    try {
      const state=await model.availability(options(lang,image));
      if (state==='available') return lang;
      if (state==='downloadable'||state==='downloading') missing=true;
    } catch { /* This language or modality is not supported. */ }
  }
  return missing?'missing':'unavailable';
}

export function installed(value:Capability):value is Language {return value==='ru'||value==='en'}
export async function deviceReply(language:Language,signal:AbortSignal,history:Turn[],prompt:string,image?:ImageBitmap) {
  const model=device(),config=options(language,!!image);
  if (!model||await model.availability(config)!=='available') throw new Error('Unavailable');
  signal.throwIfAborted();
  const session=await model.create({...config,signal});
  try {
    const input:Input=image?{role:'user',content:[{type:'text',value:prompt},{type:'image',value:image}]}:{role:'user',content:prompt};
    const answer=await session.prompt([...history,input],{signal});
    if (!answer.trim()) throw new Error('Empty result');
    return answer;
  } finally {session.destroy()}
}
