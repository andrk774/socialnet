// Optional offline model. Only explicitly installed same-origin resources can be loaded.
import { env, pipeline } from "/static/language/transformers.min.js";
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = "/static/language/";
env.backends.onnx.wasm.wasmPaths = "/static/language/";
env.backends.onnx.wasm.numThreads = 1;
env.useBrowserCache = false;
let engine;
self.onmessage = async ({data}) => {
  try {
    if(typeof data !== "string" || data.length > 1800) throw Error();
    engine ??= await pipeline("translation", "opus", {quantized:true});
    const output = await engine(data, {max_new_tokens:160, num_beams:1});
    self.postMessage(output[0].translation_text);
  } catch {
    self.postMessage(null);
  }
};
