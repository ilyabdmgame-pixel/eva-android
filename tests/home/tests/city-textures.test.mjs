import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {propArt} from '../../../app/src/main/assets/home/prop-art.mjs';
import {streetScale,visitFrames,visitSample,visitRegion,visitLoader} from '../../../app/src/main/assets/home/city-textures.mjs';

function pngSize(name){
 const file=readFileSync(new URL('../../../app/src/main/assets/home/art/'+name+'.png',import.meta.url));
 return [file.readUInt32BE(16),file.readUInt32BE(20)];
}

test('each visit prop keeps its original atlas coordinates, aspect and mip gutters',()=>{
 assert.equal(visitFrames.size,23);
 for(const [key,[tile,x,y,r,b,aspect]] of visitFrames){
   const [sheet,x0,y0,r0,b0,a]=propArt[key];
   const [width,height]=pngSize(sheet);
   const rect=visitRegion(visitSample(tile,95,2),width,height);
   assert.equal(rect.width,width/3);assert.equal(rect.height,height/2);
   assert.equal(rect.w,rect.h);assert.equal(aspect,a);
   for(const [pixel,source] of [[x*rect.w+rect.x,x0*width],[y*rect.h+rect.y,y0*height],
     [r*rect.w+rect.x,r0*width],[b*rect.h+rect.y,b0*height]]){
     assert.ok(Math.abs(pixel-source)<1e-5,key);
   }
   assert.ok(Math.min(x,1-r,y,1-b)*rect.w>=4,key);
 }
});

test('limited devices budget materials at maximum zoom without reducing actors or signs',()=>{
 for(const key of ['eva-rig-skin','room-indie','asya-work','nika-idle','kir-work','ren-work',
   'mio-work','walk-nika','vending','chalkboard','town-menu','town-landscape']){
   assert.equal(visitSample(key,80,2),null,key);
 }
 const [w,h]=pngSize('street-illustrations');
 assert.deepEqual([w,h],[1584,2376]);
 assert.equal(visitSample('street-illustrations',streetScale(432,850,true),undefined).factor,.5);
 assert.equal(visitSample('street-illustrations',streetScale(780,1688,true),8).factor,.75);
 assert.equal(visitSample('terrain',170,4).factor,.5);
 assert.equal(visitSample('terrain',170,8).factor,.75);
 assert.equal(visitSample('terrain',310,8),null);
 assert.equal(visitSample('terrain',310,2).factor,.75);
 assert.equal(visitSample('street-illustrations',310,8),null);
 const limited=visitRegion(visitSample('street-illustrations',310,8,2048),w,h);
 assert.ok(limited.width<=2048&&limited.height<=2048);
 for(const key of ['shelter-roofs','indoor-glass','indoor-stone']){
   const rect=visitRegion(visitSample(key,310,8),1254,1254);
   assert.deepEqual(rect,{x:0,y:key==='indoor-stone'?0:627,w:627,h:627,width:627,height:627});
 }
});

test('leaving a visit cancels queued work, closes late tiles and releases a finished worker',async()=>{
 const instances=[];
 const originals=['Worker','createImageBitmap'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
 try{
   globalThis.createImageBitmap=()=>{};
   globalThis.Worker=class{
     constructor(){instances.push(this);}
     postMessage({id}){this.id=id;}
     terminate(){this.stopped=true;}
     send(tile){this.onmessage({data:{id:this.id,tile}});}
   };
   const loader=visitLoader(),sample=visitSample('terrain',130,4);
   const a=loader.load('a',sample),b=loader.load('b',sample);
   assert.equal(instances.length,1);
   loader.stop();
   assert.deepEqual(await Promise.all([a,b]),[null,null]);assert.ok(instances[0].stopped);
   const c=loader.load('c',sample);
   let closed=false;
   instances[0].send({close(){closed=true;}});
   assert.ok(closed);assert.ok(!instances[1].stopped);
   instances[1].send('complete');assert.equal(await c,'complete');assert.ok(instances[1].stopped);
   const d=loader.load('d',sample);
   instances[2].onerror({preventDefault(){}});
   assert.equal(await d,null);assert.ok(instances[2].stopped);
   assert.equal(await loader.load('e',sample),null);assert.equal(instances.length,3);
 }finally{
   for(const [key,descriptor] of originals){
     if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
   }
 }
});
