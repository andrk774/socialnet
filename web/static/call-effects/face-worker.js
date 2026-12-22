// All inference stays inside this worker. Process at most one frame at a time.
let model;
async function load(){
 const {FaceDetector,FilesetResolver}=await import('./vision_bundle.mjs');
 const files=await FilesetResolver.forVisionTasks(new URL('wasm',self.location.href).href);
 return FaceDetector.createFromOptions(files,{
  baseOptions:{modelAssetPath:new URL('blaze_face_short_range.tflite',self.location.href).href,delegate:'CPU'},
  runningMode:'IMAGE',minDetectionConfidence:.55
 });
}
onmessage=async({data:frame})=>{
 try{
  model ||= load();
  const detector=await model;
  const image=new OffscreenCanvas(frame.width,frame.height);
  image.getContext('2d').drawImage(frame,0,0);
  const face=detector.detect(image).detections.sort((a,b)=>b.boundingBox.width-a.boundingBox.width)[0];
  if(!face){postMessage(null);return;}
  const [a,b]=face.keypoints;
  const dx=b.x-a.x,dy=b.y-a.y;
  const angle=Math.abs(dx)>.001?Math.atan(dy*frame.height/(dx*frame.width)):0;
  postMessage({x:(a.x+b.x)/2,y:(a.y+b.y)/2,w:face.boundingBox.width/frame.width,angle});
 }catch{postMessage({failed:true})}finally{frame.close()}
};
