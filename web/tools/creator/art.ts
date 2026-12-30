import {Group} from "konva/lib/Group";
import {Text} from "konva/lib/shapes/Text";
import {Image as Sticker} from "konva/lib/shapes/Image";

export interface Decoration {
  id:number;label:string;color:string;
  x:number;y:number;angle:number;size:number;
  image?:HTMLImageElement;
}

// A short-lived scene at export resolution. No second canvas in the DOM and no
// drag handles baked into a photo. Coordinates stay relative through cropping.
export function paintLayers(ctx:CanvasRenderingContext2D,items:Decoration[]):void {
  const {width,height}=ctx.canvas;
  const group=new Group();
  try {
    for(const item of items){
      const unit=Math.max(1,Math.min(width,height)*item.size/100);
      const image=item.image;
      const attrs={x:width*item.x/100,y:height*item.y/100,rotation:item.angle,listening:false};
      const node=image?new Sticker({...attrs,image,width:unit*image.naturalWidth/Math.max(image.naturalHeight,image.naturalWidth),
        height:unit*image.naturalHeight/Math.max(image.naturalHeight,image.naturalWidth)})
        :new Text({...attrs,text:item.label,fill:item.color,fontFamily:"system-ui, sans-serif",fontStyle:"bold",
          fontSize:unit,lineHeight:1.25,align:"center",shadowColor:"#0b132a",shadowBlur:unit*.09,shadowOpacity:.85,shadowOffsetY:unit*.035});
      if(node.width()>width*.94)node.width(width*.94);
      const scale=Math.min(1,height*.94/node.height());
      node.scale({x:scale,y:scale});
      node.offset({x:node.width()/2,y:node.height()/2});
      group.add(node);
    }
    ctx.drawImage(group.toCanvas({x:0,y:0,width,height,pixelRatio:1}),0,0);
  } finally {group.destroy()}
}
