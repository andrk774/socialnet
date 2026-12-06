// Pinned, self-hosted MediaPipe. Pixels never leave this worker/browser.
let task;
async function load() {
  const { ImageSegmenter, FilesetResolver } = await import('./vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks('/static/call-effects/wasm');
  return ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: '/static/call-effects/selfie_segmenter_landscape.tflite', delegate: 'CPU' },
    runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true,
  });
}
onmessage = async ({ data: { frame } }) => {
  try {
    task ||= load();
    const segmenter = await task;
    const canvas = new OffscreenCanvas(frame.width, frame.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(frame, 0, 0);
    const result = segmenter.segment(canvas);
    try {
      const confidence = result.confidenceMasks[0];
      const values = confidence.getAsFloat32Array();
      const mask = new OffscreenCanvas(confidence.width, confidence.height);
      const mc = mask.getContext('2d'), pixels = mc.createImageData(mask.width, mask.height);
      for (let i = 0; i < values.length; i++) {
        pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = 255;
        pixels.data[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, (values[i] - .25) / .5)) * 255);
      }
      mc.putImageData(pixels, 0, 0);
      const bitmap = mask.transferToImageBitmap();
      postMessage({ mask: bitmap }, [bitmap]);
    } finally { result.close(); }
  } catch (e) { postMessage({ error: e instanceof Error ? e.message : String(e) }); }
  finally { frame.close(); }
};
