import {propArt} from './prop-art.mjs';

export function streetScale(width,height,closeUp){
 const base=Math.min(Math.max(width/6.7,height/12),height/6.75);
 return closeUp?Math.max(base,Math.min(width/3.28,height/4.9,base*1.87)):base;
}

// These atlases use 3 × 2 square cells with their own gutters. A visit rarely
// needs more than one or two of them. Preserve the padding for both mip levels.
const sheets=new Set(['finish-town','finish-interior','finish-coast','finish-details']);
export const visitFrames=new Map();
const cells=new Map();
for(const [key,[sheet,x,y,r,b,aspect]] of Object.entries(propArt)){
 if(!sheets.has(sheet))continue;
 const u=Math.floor(x*3),v=Math.floor(y*2),id='visit-'+key;
 visitFrames.set(key,[id,x*3-u,y*2-v,r*3-u,b*2-v,aspect]);
 cells.set(id,[3,2,u,v]);
}
// The shelters have zinc roofs. Indoor walls need only the glass and stone
// cells of the outdoor 2 × 2 atlases. Their sampling uses local cell UVs.
cells.set('shelter-roofs',[2,2,0,1]);
cells.set('indoor-glass',[2,2,0,1]);
cells.set('indoor-stone',[2,2,0,0]);
const scenery=new Set(['coast','terrain','shelter-roofs','indoor-glass','indoor-stone','street-illustrations']);

export function visitSample(key,pixelsPerMeter,memory,maxSize=4096){
 const cell=cells.get(key);
 if(!cell&&!scenery.has(key))return null;
 // Projected size at maximum zoom, including the actual WebGL backing scale.
 // Leave the actors and fine text at native resolution on every device.
 const limited=memory>0&&memory<=4;
 let factor=1;
 if(scenery.has(key)){
   if(pixelsPerMeter<=(limited?180:146))factor=.5;
   else if(pixelsPerMeter<=(limited?330:266))factor=.75;
   // The vehicle/animal sheet has twelve rows, each 198 pixels high.
   if(key==='street-illustrations'&&maxSize<2376)factor=Math.min(factor,.75);
 }
 return !cell&&factor===1?null:{cell:cell??[1,1,0,0],factor};
}

export function visitRegion({cell:[cols,rows,u,v],factor},width,height){
 const w=width/cols,h=height/rows;
 return {x:w*u,y:h*v,w,h,width:Math.max(1,Math.round(w*factor)),height:Math.max(1,Math.round(h*factor))};
}

// If the WebView does not support worker modules or transferring bitmaps,
// resolve with null so the renderer can use the regular image/2D canvas path.
export function visitLoader(){
 let worker=null,disabled=false,sequence=0,timeout=0;
 const pending=new Map();
 function stop(){
   clearTimeout(timeout);
   worker?.terminate();worker=null;
   for(const resolve of pending.values())resolve(null);
   pending.clear();
 }
 function unavailable(){disabled=true;stop();}
 async function load(src,sample){
   if(disabled||typeof Worker!=='function'||typeof createImageBitmap!=='function')return null;
   try{
     if(!worker){
       const current=worker=new Worker(new URL('./city-texture-worker.mjs',import.meta.url),{type:'module'});
       timeout=setTimeout(unavailable,8000);
       current.onerror=event=>{event.preventDefault();if(worker===current)unavailable();};
       current.onmessageerror=()=>{if(worker===current)unavailable();};
       current.onmessage=({data:{id,tile}})=>{
         const resolve=pending.get(id);pending.delete(id);
         if(resolve)resolve(tile);else tile?.close();
         if(worker===current&&!pending.size)stop();
       };
     }
     const id=++sequence;
     worker.postMessage({id,src,sample});
     return new Promise(resolve=>pending.set(id,resolve));
   }catch{unavailable();return null;}
 }
 return {load,stop};
}
