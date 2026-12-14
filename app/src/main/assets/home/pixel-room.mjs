import {inkSprite,rimSide} from './eva-outline.mjs';
import {windowSun} from './weather.mjs';
import {clips} from './desktop-clips.mjs';
import {camera,project,worldAtHeight} from './camera.mjs';
import {collectMesh,rasterMesh,sampleRoomPaint} from './mesh-preview.mjs';
import {drawRoomModel} from './room-models.mjs';
import {drawFloorDecor,drawComputer,warmCatalogTexture} from './room-furnishings.mjs';
import {drawBedding} from './room.mjs';
import {fixtureFrame} from './room-mesh.mjs';
import {roomSurface} from './room-models.mjs';

// The same metre coordinates drive the floor, models, occlusion, picking and placement.
export function desktopCamera(width,height,room,edge,extra=0){
 const span=2*edge+extra,yaw=Math.PI*.46;
 const scale=(width-8)/(span*(Math.cos(yaw)+Math.sin(yaw)));
 const view=camera({width,height,pixelsPerMeter:scale,yaw,u:room.u+extra/2,v:room.v+extra/2});
 view.y+=height*.32+(width-8)/(2*Math.sqrt(3))-height/2;
 return view;
}
// Keep the head on the pillow and the feet inside the footboard after any quarter-turn.
export function mattressPose(bed,pillow){
 const frame=fixtureFrame(bed),z=roomSurface(bed)+.14;
 const head=pillow?frame.local([pillow.u+pillow.w/2,pillow.v+pillow.d/2,z]):[frame.width/2,.18*frame.depth];
 const length=Math.min(1.75,frame.depth-.14),w=Math.min(.65,frame.width-.10);
 const x=Math.max(.045,Math.min(frame.width-w-.045,head[0]-w*.53));
 const y=Math.max(.055,Math.min(frame.depth-length-.045,head[1]-length*.14));
 return {frame,x,y,w,length,z};
}
function furnitureFaces(objects,state,poses){
 const bed=objects.find(o=>o.id===3);
 return collectMesh(r=>{
  for(const o of objects){
   if(o.kind==='window'||o.kind==='wallArt')continue;
   if(bed&&(o.kind==='pillow'||o.kind==='blanket')){
    drawBedding(r,{...bed,id:o.id},o,o.kind==='blanket'&&state.blanket,0,!!state.pillow);
   }else if(o.kind==='computer'){
    drawComputer(r,o,state.computerOn,false);
   }else if(o.kind==='floorDecor'){
    drawFloorDecor(r,o);
   }else if(!drawRoomModel(r,o,poses.get(o.id))){
    for(const part of o.parts||[])r.box(o.id,{u:o.u+part.u,v:o.v+part.v,z:(o.z||0)+part.z},part.a,part.b,part.h,part.tint,part.mat);
   }
  }
 });
}
export function pixelRoom(canvas,room,edge,repaint,onAction,onArrange){
 const ctx=canvas.getContext('2d',{alpha:false}),width=canvas.width,height=canvas.height;
 const layer=document.createElement('canvas');layer.width=width;layer.height=height;
 const paper=layer.getContext('2d'),pose=document.createElement('canvas');pose.width=56;pose.height=48;
 const ink=pose.getContext('2d',{willReadFrequently:true});
 const ids=new Uint16Array(width*height),poseFrames=new Map();
 let cuts=null,view=null,texture=null,lastKey='',crop=null,anchors=new Map(),press=null;
 function load(path){const img=new Image();img.onload=()=>{lastKey='';repaint();};img.src=path;return img;}
 const floor=load('art/desktop-floor.png'),eva=load('art/desktop-eva.png'),sleeper=load('art/desktop-sleep.png');
 const actorDepth=new Float32Array(width*height).fill(-Infinity);
 let sleepingAnchor=null,sleepTexture=null,glassMask=null,sky=null;
 warmCatalogTexture()?.then(atlas=>{texture=atlas;lastKey='';repaint();});
 const point=(u,v,z=0)=>project(view,{u,v,z});
 function ground(ctx,o,color){
  const vertices=[[o.u,o.v],[o.u+o.w,o.v],[o.u+o.w,o.v+o.d],[o.u,o.v+o.d]].map(([u,v])=>point(u,v));
  ctx.beginPath();vertices.forEach(({x,y},i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
  ctx.fillStyle=color;ctx.fill();return vertices;
 }
 // The fallback painting is 224 × 200. Follow its curtain edges and keep both sash bars.
 function makeGlassMask(){
   const path=new Path2D();
   for(let y=17;y<38;y++){
     if(y>=29&&y<32)continue;
     const flare=Math.floor((y-17)*.23);
     for(const [left,right] of [[154-flare,166],[170,189],[193,202+flare]]){
       let start=left;
       for(let x=left;x<=right;x++){
         if(x<right&&!ids[y*width+x])continue;
         if(x>start)path.rect(start,y,x-start,1);
         start=x+1;
       }
     }
   }
   return path;
 }
 function projectedLight(sun){
   if(!sun.strength)return;
   const near=60+19/sun.drop,far=60+42/sun.drop,dx=36*sun.across-10;
   paper.save();paper.globalAlpha=sun.strength*.32;paper.fillStyle='#ffe6a5';
   for(const left of [149,168,188]){
     paper.beginPath();paper.moveTo(left+dx,near);paper.lineTo(left+dx+16,near);
     paper.lineTo(left+dx*2+16,far);paper.lineTo(left+dx*2,far);paper.closePath();paper.fill();
   }
   paper.restore();
 }
 function scenery(objects,state,poses,sun){
  paper.imageSmoothingEnabled=false;paper.fillStyle='#775033';paper.fillRect(0,0,width,height);
  if(floor.naturalWidth){
   paper.drawImage(floor,0,0,width,height);
   // Remove the reference rug from the floor plate. Rugs are movable room items.
   for(const x of [62,111])paper.drawImage(floor,6,117,49,58,x,117,49,58);
  }
  projectedLight(sun);
  for(const o of objects)if(o.solid!==false&&!o.z)ground(paper,o,'rgba(49,31,33,.25)');
  const pixels=paper.getImageData(0,0,width,height),rgb=[0,0,0],tones=[0,0,0];
  function color(face,n,a,b,c,base,index){
   if(face.material==='room-glass'){
    const x=index%width,y=Math.floor(index/width);
    if((x+3*y)%29!==1||y%8>1)return null;
    return [135,166,164];
   }
   const source=texture&&face.paint?sampleRoomPaint(face,n,a,b,c,texture,rgb):base;
   // Limited ink levels keep the painted furniture readable at its native pixel size.
   const wood=['room-oak','room-walnut','room-painted-wood'].includes(face.material);
   for(let k=0;k<3;k++){
    const grain=source[k]*(wood?.54:.69)+base[k]*(wood?.46:.31);
    const shade=wood?[.89,.78,.70][k]:[.97,.94,.91][k];
    tones[k]=Math.min(255,Math.max(0,Math.round(((grain-96)*1.12+96)*shade/10)*10));
   }
   return tones;
  }
  ids.fill(0);cuts=rasterMesh(furnitureFaces(objects,state,poses),view,pixels.data,color,ids);
  for(let i=width+1;i<ids.length-width-1;i++){
   if(!ids[i]||ids[i]===ids[i+1]&&ids[i]===ids[i+width])continue;
   if(cuts[i]<=Math.max(cuts[i+1],cuts[i+width]))continue;
   for(let c=0;c<3;c++)pixels.data[i*4+c]=Math.round(pixels.data[i*4+c]*.67);
  }
  paper.putImageData(pixels,0,0);glassMask=makeGlassMask();anchors=new Map();
  for(let i=0;i<ids.length;i++){
   const id=ids[i];if(!id)continue;
   const x=i%width,y=Math.floor(i/width),box=anchors.get(id);
   if(box){box.left=Math.min(x,box.left);box.right=Math.max(x,box.right);box.feetY=Math.max(box.feetY,y);}
   else anchors.set(id,{left:x,right:x,y,feetY:y});
  }
 }
 function actorFrame(clip,index,flip){
  const row=Math.max(0,clips.indexOf(clip)),key=[row,index,flip].join('/');
  if(!poseFrames.has(key)){
   ink.save();ink.clearRect(0,0,56,48);
   if(flip){ink.translate(56,0);ink.scale(-1,1);}
   ink.drawImage(eva,index*56,row*48,56,48,0,0,56,48);ink.restore();
   poseFrames.set(key,ink.getImageData(0,0,56,48));
  }
  return poseFrames.get(key);
 }
 function drawInBed(bed,pillow,index,recline,day,side){
  if(!sleeper.naturalWidth)return false;
  if(!sleepTexture){
   const tile=document.createElement('canvas');tile.width=sleeper.width;tile.height=sleeper.height;
   const paint=tile.getContext('2d');paint.drawImage(sleeper,0,0);sleepTexture=paint.getImageData(0,0,tile.width,tile.height);
  }
  const {frame,x,y,w,length,z}=mattressPose(bed,pillow);
  const reach=length*(.70+.30*recline),origin=y+(length-reach)*.65;
  const vertices=[[x,origin],[x+w,origin],[x+w,origin+reach],[x,origin+reach]].map(([a,b])=>point(...frame.point(a,b,z)));
  const left=Math.max(0,Math.floor(Math.min(...vertices.map(p=>p.x)))-1),right=Math.min(width,Math.ceil(Math.max(...vertices.map(p=>p.x)))+1);
  const y0=Math.floor(Math.min(...vertices.map(p=>p.y))),y1=Math.ceil(Math.max(...vertices.map(p=>p.y)));
  const top=Math.max(0,y0-1),bottom=Math.min(height,y1+1);
  if(left>=right||top>=bottom)return false;
  const patch=ctx.getImageData(left,top,right-left,bottom-top);
  for(let py=top;py<bottom;py++)for(let px=left;px<right;px++){
   const world=worldAtHeight(view,px+.5,py+.5,z),[a,b]=frame.local([world.u,world.v,z]);
   const tx=Math.floor((a-x)*22/w),ty=Math.floor((b-origin)*48/reach);
   if(tx<0||tx>=22||ty<0||ty>=48)continue;
   const sample=4*(ty*sleepTexture.width+22*index+tx),at=py*width+px;
   const depth=project(view,world).depth;
   if(!sleepTexture.data[sample+3]||cuts[at]>depth+.015)continue;
   patch.data.set(sleepTexture.data.subarray(sample,sample+4),((py-top)*(right-left)+px-left)*4);actorDepth[at]=depth;
  }
  inkSprite(patch,left,top,actorDepth,cuts,width,day,side);
  ctx.putImageData(patch,left,top);
  const head=point(...frame.point(x+w*.53,origin+reach*.14,z));
  sleepingAnchor={x:head.x,y:Math.min(head.y,Math.max(0,y0)),feetY:Math.min(height,y1)};
  return true;
 }
 function drawActor(actor,clip,index,flip,seat,narrow,day,side){
  const reclined=clip==='nap'||clip==='sleep';
  const base=point(actor.u,actor.v,reclined?(actor.height??seat?.height??0):0);
  crop={x:Math.round(base.x-(flip?30:26)),y:Math.round(base.y-(reclined?38:43))};
  if(!eva.naturalWidth)return;
  const frame=actorFrame(clip,index,flip),image=ink.createImageData(56,48);
  const pivot=flip?30:26,scale=view.scale/28.35;
  for(let i=0;i<56*48;i++){
   const col=i%56,row=Math.floor(i/56);
   const srcCol=Math.round(pivot+(col-pivot)/(scale*(narrow?.72:1)));
   const srcRow=Math.round(42+(row-42)/scale),src=srcRow*56+srcCol;
   if(srcCol<0||srcCol>=56||srcRow<0||srcRow>=48||!frame.data[src*4+3])continue;
   const x=crop.x+i%56,y=crop.y+Math.floor(i/56);
   if(x<0||y<0||x>=width||y>=height)continue;
   const at=y*width+x,depth=base.depth+(base.y-y)/view.scale/Math.sqrt(2);
   if(cuts[at]>depth+.012)continue;
   image.data.set(frame.data.subarray(4*src,4*src+4),4*i);actorDepth[at]=depth;
  }
  inkSprite(image,crop.x,crop.y,actorDepth,cuts,width,day,side);
  ink.putImageData(image,0,0);ctx.drawImage(pose,crop.x,crop.y);
 }
 function draw({climate,windowImage,objects,actor,expansion,flip,clip,frameIndex,seat,saved,revision,selection,issue,toy,carried,narrow,stateFor}){
  view=desktopCamera(width,height,room,edge,expansion);
  const poses=new Map(objects.map(o=>{
   const state=stateFor(o);
   state.stage=Math.round(state.stage*4)/4;
   state.drawer=Math.round(state.drawer*4)/4;
   state.spin=Math.floor(state.spin*2)%12;
   return [o.id,state];
  }));
  const sun=windowSun(climate),side=rimSide(view,sun.across*sun.strength);
  if(windowImage)sky=windowImage;
  const key=[Math.round(sun.across*30),Math.round(sun.drop*30),Math.round(sun.strength*24),revision,expansion,selection?.id,selection?.u,selection?.v,selection?.turned,selection?.back,
    ...Array.from(poses.values(),p=>[p.lit,p.stage,p.drawer,p.kettleInHand].join(',')),saved.fridge,saved.computerOn,saved.blanket,saved.pillow,saved.channel,saved.draw,saved.shower,
    JSON.stringify(saved.lamps),JSON.stringify(saved.cabinets),saved.drawer,carried,carried&&actor.u,carried&&actor.v].join('|');
  if(key!==lastKey){scenery(objects,saved,poses,sun);lastKey=key;}
  ctx.imageSmoothingEnabled=false;ctx.drawImage(layer,0,0);
  if(sky&&glassMask){
    ctx.save();ctx.clip(glassMask);ctx.drawImage(sky,149,17,58,21);ctx.restore();
  }
  if(selection){
   ground(ctx,selection,issue?'#c73c3355':'#eec46355');
   ctx.strokeStyle=issue?'#fb795d':'#ffd584';ctx.lineWidth=1;ctx.stroke();
  }
  sleepingAnchor=null;actorDepth.fill(-Infinity);
  const bed=seat?.sleep&&objects.find(o=>o.id===seat.id);
  if(bed&&(actor.recline??1)>.25&&drawInBed(bed,objects.find(o=>o.kind==='pillow'),frameIndex,actor.recline??1,climate.daylight,side)){
   crop=null;
  }else drawActor(actor,clip,frameIndex,flip,seat,narrow,climate.daylight,side);
  if(toy){
   const p=point(toy.u,toy.v,toy.z);ctx.fillStyle=toy.kind==='ball'?'#d78558':'#e8dcc5';
   ctx.fillRect(Math.round(p.x)-2,Math.round(p.y)-1,5,2);
  }
  const rect=canvas.getBoundingClientRect(),sx=rect.width/width,sy=rect.height/height;
  const result=new Map([...anchors].map(([id,b])=>[id,{x:(b.left+b.right)/2*sx,y:b.y*sy,feetY:b.feetY*sy}]));
  if(crop)result.set(15,{x:(crop.x+27)*sx,y:(crop.y+5)*sy,feetY:(crop.y+43)*sy});
  if(sleepingAnchor)result.set(15,{x:sleepingAnchor.x*sx,y:sleepingAnchor.y*sy,feetY:sleepingAnchor.feetY*sy});
  return result;
 }
 function hit(event){
  const r=canvas.getBoundingClientRect(),x=Math.floor((event.clientX-r.left)*width/r.width),y=Math.floor((event.clientY-r.top)*height/r.height);
  const at=x>=0&&y>=0&&x<width&&y<height?y*width+x:-1;
  let id=Number.isFinite(actorDepth[at])?15:ids[at]||0;
  if(!id&&x>width*.59&&y<height*.27)id=7;
  return {id,p:worldAtHeight(view,x,y)};
 }
 canvas.onpointerdown=e=>{
  if(!view||!e.isPrimary||e.button!==0)return;
  const at=hit(e);press={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now(),drag:false,
    arranging:onArrange('start',at,false)};canvas.setPointerCapture(e.pointerId);
 };
 canvas.onpointermove=e=>{
  if(!press||e.pointerId!==press.id)return;
  if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>7)press.drag=true;
  if(press.arranging&&press.drag)onArrange('move',hit(e),true);
 };
 canvas.onpointerup=e=>{
  const down=press;press=null;if(!down||e.pointerId!==down.id)return;
  const at=hit(e);
  if(down.arranging)onArrange('end',at,down.drag);
  else if(!down.drag)onAction(at,performance.now()-down.t>420);
 };
 canvas.onpointercancel=()=>{press=null;};canvas.oncontextmenu=e=>e.preventDefault();
 return {draw};
}
