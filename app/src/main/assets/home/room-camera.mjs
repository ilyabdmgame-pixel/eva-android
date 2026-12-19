import {defaultYaw} from './camera.mjs';
import {fixtureTop} from './contact.mjs';
const tau=2*Math.PI;
export const cameraDefaults=Object.freeze({yaw:defaultYaw,zoom:1});
export function roomCamera(value) {
  const yaw=Number.isFinite(value?.yaw)?value.yaw:defaultYaw;
  const zoom=Number.isFinite(value?.zoom)?value.zoom:1;
  return {yaw:((yaw%tau)+tau)%tau,zoom:Math.min(1.45,Math.max(.75,zoom))};
}
export function visibleRoomWalls(yaw) {
  return {u:Math.cos(yaw)>-.025,v:Math.sin(yaw)>-.025};
}

// Size against the diagonal, independent of yaw. Re-fitting each angle fights
// the user's pinch and makes the walls "breathe" during a rotation.
export function detailRoomFrame(width,height,side,follow=false) {
  const span=(side+.40)*Math.SQRT2;
  const rise=3.12*Math.sqrt(2/3);
  const compact=height<560;
  const usable=Math.max(height*.46,height-(compact?132:224));
  const meters=follow?Math.min(width*.51,usable*.40):
    Math.min(width*.962/span,usable/(span/Math.sqrt(3)+rise));
  const offset=(meters*(follow?.77:rise/2)-(compact?4:54))/height;
  return {scale:meters/width,offset};
}

export function adjustRoomCamera(pose,action){
  if(action==='reset')return {...cameraDefaults};
  const turn=action==='left'?-1:action==='right'?1:0;
  const step=action==='out'?-1:action==='in'?1:0;
  return roomCamera({yaw:pose.yaw+turn*Math.PI/4,zoom:pose.zoom+step*.15});
}

// A sightline rises 1 / sqrt(2) metres for every metre along the floor.
// Intersect the ray with the furniture footprint to estimate which part of
// the actor is hidden. The small margin also protects the sides of the face.
function obstruction(actor,yaw,items,margin){
 const du=Math.cos(yaw),dv=Math.sin(yaw);
 let highest=0;
 for(const {o,height} of items){
   let near=0,far=Infinity;
   for(const [delta,x,width] of [[du,o.u-actor.u,o.w],[dv,o.v-actor.v,o.d]]){
     if(Math.abs(delta)<1e-8){
       if(x>margin||x+width<-margin){far=-1;break;}
       continue;
     }
     const a=(x-margin)/delta,b=(x+width+margin)/delta;
     near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
   }
   if(near<=far)highest=Math.max(highest,height-near*Math.SQRT1_2);
 }
 return highest;
}

// Pick a clear angle once on entering follow mode. Leave the user's orbit,
// saved overview, and all subsequent manual rotations alone.
export function followAngle(yaw,actor,fixtures,seat){
 if(seat?.sleep)return yaw;
 const items=fixtures.filter(o=>o.solid!==false&&o.kind!=='shower'&&o.id!==seat?.id)
   .map(o=>({o,height:fixtureTop(o)})).filter(item=>item.height>1.2);
 // Prioritise a clear face, then torso. A blocked leg only warrants one
 // step to the side. Never turn for low furniture or transparent glass.
 const score=angle=>{
   const hidden=obstruction(actor,angle,items,.09);
   if(hidden>(seat?1.06:1.32))return 8;
   if(hidden>.76)return 4;
   return obstruction(actor,angle,items,0)>.34?1:0;
 };
 let best=yaw,cost=score(yaw);
 for(const step of [-1,1,-2,2,-3,3,4]){
   const turn=Math.abs(step)*.75;
   if(turn>=cost)break;
   const angle=yaw+step*Math.PI/4,value=score(angle)+turn;
   if(value<cost){best=angle;cost=value;}
 }
 return best===yaw?yaw:roomCamera({yaw:best}).yaw;
}

export function bindRoomCamera(canvas,{enabled,read,write,releaseTouch}) {
  const touches=new Map();
  let gesture=null;
  function fingers(){
    const [a,b]=touches.values();
    return {x:(a.x+b.x)/2,angle:Math.atan2(b.y-a.y,b.x-a.x),span:Math.max(12,Math.hypot(b.x-a.x,b.y-a.y))};
  }
  function finish(save){
    if(gesture&&save)write(read(),true);
    const ids=[...touches.keys()];
    gesture=null;touches.clear();
    for(const id of ids)if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch'||!enabled())return;
    if(gesture){
      // A replacement finger must not rebase an ongoing pair or leak a tap to furniture.
      e.stopImmediatePropagation();e.preventDefault();return;
    }
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(touches.size<2)return;
    const start=fingers();
    // Ordinary single-finger taps and the system navigation edge keep their original handlers.
    releaseTouch();
    gesture={...read(),...start};
    for(const id of touches.keys())canvas.setPointerCapture(id);
    e.stopImmediatePropagation();e.preventDefault();
  },true);
  canvas.addEventListener('pointermove',e=>{
    if(!touches.has(e.pointerId))return;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(!gesture)return;
    if(touches.size!==2){e.stopImmediatePropagation();e.preventDefault();return;}
    const p=fingers(),delta=p.angle-gesture.angle;
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    const yaw=gesture.yaw+turn+(p.x-gesture.x)/Math.max(120,canvas.clientWidth)*Math.PI;
    write(roomCamera({yaw,zoom:gesture.zoom*p.span/gesture.span}),false);
    e.stopImmediatePropagation();e.preventDefault();
  },true);
  function up(e){
    if(!touches.has(e.pointerId))return;
    if(e.type==='lostpointercapture'&&canvas.hasPointerCapture(e.pointerId))return;
    if(!gesture){touches.delete(e.pointerId);return;}
    // Keep consuming the last finger until it lifts, so releasing a pinch never opens furniture.
    e.stopImmediatePropagation();e.preventDefault();
    touches.delete(e.pointerId);
    if(!touches.size)finish(true);
  }
  canvas.addEventListener('pointerup',up,true);
  canvas.addEventListener('pointercancel',up,true);
  canvas.addEventListener('lostpointercapture',up,true);
  window.addEventListener('blur',()=>finish(Boolean(gesture)));
  return ()=>finish(Boolean(gesture));
}
