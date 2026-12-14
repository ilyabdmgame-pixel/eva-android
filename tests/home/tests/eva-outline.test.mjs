import assert from 'node:assert/strict';
import test from 'node:test';
import {camera,project} from '../../../app/src/main/assets/home/camera.mjs';
import {evaRig,boneIndex} from '../../../app/src/main/assets/home/eva-rig.mjs';
import {evaModel} from '../../../app/src/main/assets/home/eva-model.mjs';
import {createEvaOutline,inkSprite,outlineBounds,outlineWidth,rimSide} from '../../../app/src/main/assets/home/eva-outline.mjs';

const empty=(w,h=w)=>new Float32Array(w*h).fill(-Infinity);
const image=(width,height=width)=>({width,height,data:new Uint8ClampedArray(width*height*4)});
function paint(day,coat=[47,27,42,255],side=0){
 const depth=empty(7),tile=image(7);
 for(let y=2;y<=4;y++)for(let x=2;x<=4;x++){
   depth[y*7+x]=-6;
   tile.data.set(coat,(y*7+x)*4);
 }
 const original=depth.slice();
 inkSprite(tile,0,0,depth,empty(7),7,day,side);
 assert.deepEqual(depth,original,'outline must never claim a tap');
 return (x,y)=>Array.from(tile.data.slice(4*(y*7+x),4*(y*7+x+1)));
}
test('sprite ink extends one cardinal pixel and leaves the painted interior intact',()=>{
 const pixel=paint(1);
 assert.deepEqual(pixel(3,3),[47,27,42,255]);
 for(let y=0;y<7;y++)for(let x=0;x<7;x++){
   const distance=Math.max(0,Math.abs(x-3)-1)+Math.max(0,Math.abs(y-3)-1);
   assert.equal(pixel(x,y)[3],distance<=1?255:0);
 }
 assert(pixel(3,1)[2]>pixel(3,1)[1]);
});
test('rim light follows daylight, keeps highlights and favours the upper edge',()=>{
 const noon=paint(1),midnight=paint(0);
 assert(noon(3,2)[0]>noon(3,2)[2]);
 assert(midnight(3,2)[2]>midnight(3,2)[0]);
 assert(noon(3,2)[0]>noon(3,4)[0]);
 assert.deepEqual(paint(0,[251,247,233,255])(3,2),[251,247,233,255]);
});
test('ink does not cross a nearer prop, wrap across rows or escape the scene',()=>{
 const depth=empty(6),cuts=empty(6),tile=image(5,5);
 depth[12]=-7;cuts[13]=-6;
 const foreground=[178,138,80,255];
 tile.data.set(foreground,4*(2*5+2));
 inkSprite(tile,-1,0,depth,cuts,6,1);
 assert.deepEqual(Array.from(tile.data.slice(48,52)),foreground);
 assert.equal(tile.data[4*10+3],0,'outside left edge');
 assert.equal(tile.data[4*6+3],255,'above the character');
 const whole=image(6);
 inkSprite(whole,0,0,depth,cuts,6,0);
 assert.equal(whole.data[11*4+3],0,'previous row');
 assert.equal(whole.data[13*4+3],0,'furniture in front');
 cuts[13]=-8;
 inkSprite(whole,0,0,depth,cuts,6,0);
 assert.equal(whole.data[13*4+3],255,'furniture behind');
});
const viewAt=(scale,yaw=1.19,pixelFinish=true)=>({...camera({width:512,height:512,pixelsPerMeter:scale,yaw}),pixelFinish});
const neutral={clip:'idle',at:{u:0,v:0,z:0},time:0,facing:'down'};
test('window rim swaps sides smoothly when the camera orbits',()=>{
 const right=rimSide(viewAt(30,0)),left=rimSide(viewAt(30,Math.PI));
 assert.equal(right,1);assert.equal(left,-1);
 assert(Math.abs(rimSide(viewAt(30,Math.PI/2)))<1e-8);
 assert(rimSide(viewAt(30,Math.PI/2),.4)<0);
 const a=paint(1,undefined,right),b=paint(1,undefined,left);
 assert.deepEqual(a(2,3),b(4,3));assert.deepEqual(a(4,3),b(2,3));
 assert(a(4,3)[0]>a(2,3)[0]);
});
test('native pixel ink stays narrow and detailed outlines scale within limits',()=>{
 for(const s of [17,36,120,280])assert.equal(outlineWidth(viewAt(s)),1);
 assert.deepEqual([15,110,210,310].map(s=>outlineWidth(viewAt(s,1,false))),[1,2,3,3]);
});
test('integer crop holds the skinned silhouette including weighted locks, feet and lifted hands',()=>{
 const mesh=evaModel(),v=mesh.vertices;
 for(const [clip,facing,time,yaw,scale,pixel] of [
   ['idle','down',0,1.21,29,true],['walk','down-left',720,.72,42,true],
   ['tea','left',2070,4.59,39,true],['air','up-right',920,3.8,120,false],
   ['sleep','down',1320,-1.62,68,true]
 ]){
   const rig=evaRig({...neutral,clip,facing,time,workTop:{u:0,v:.56,z:.8},...(
    clip==='sleep'?{seat:{sleep:true,height:.67,edge:{height:.57}},seatSample:{amount:1,pose:'sleep',recline:1},support:{kind:'bed'}}:{})});
   const view=viewAt(scale,yaw,pixel),box=outlineBounds(view,mesh,rig),margin=outlineWidth(view);
   assert(Object.values(box).every(Number.isInteger));
   assert(box.width*box.height<view.width*view.height/2);
   const m=rig.matrices;
   function transform(i,j,c){return m[j+c]*v[i]+m[j+c+4]*v[i+1]+m[j+c+8]*v[i+2]+m[j+c+12];}
   for(let i=0;i<v.length;i+=mesh.stride){
     const a=v[i+8]*16,b=v[i+9]*16,t=v[i+16];
     const p=[0,1,2].map(c=>(1-t)*transform(i,a,c)+t*transform(i+13,b,c));
     if(pixel&&v[i+8]===boneIndex.head){
       const d=p.map((n,c)=>n-m[a+12+c]);
       const local=[.48,.42,.22].map((factor,axis)=>factor*(1-.94*rig.recline)*
         (d[0]*m[a+axis*4]+d[1]*m[a+axis*4+1]+d[2]*m[a+axis*4+2]));
       for(let c=0;c<3;c++)p[c]+=m[a+c]*local[0]+m[a+4+c]*local[1]+m[a+8+c]*local[2];
     }
     if(v[i+17]>1.5)p[2]=Math.max(p[2],rig.bedFloor);
     const {x,y}=project(view,{u:p[0],v:p[1],z:p[2]});
     assert(x>=box.x+margin&&x<=box.x+box.width-margin,clip+' horizontal clip');
     assert(view.height-y>=box.y+margin&&view.height-y<=box.y+box.height-margin,clip+' vertical clip');
   }
 }
});

function driver(){
 const calls=[];
 const gl=new Proxy({
   getParameter:()=>4096,getShaderParameter:()=>true,getProgramParameter:()=>true,
   checkFramebufferStatus:()=>gl.FRAMEBUFFER_COMPLETE,
 },{get(target,key){
   if(key in target)return target[key];
   if(/^[A-Z_0-9]+$/.test(key))return key;
   return (...args)=>{calls.push([key,...args]);return {};};
 }});
 return {gl,events:name=>calls.filter(c=>c[0]===name)};
}
test('character pass reuses its textures and restores the room viewport, program and sampler',()=>{
 const {gl,events}=driver(),program={},uniforms={view:{},size:{}};
 const layer=createEvaOutline(gl,program,{},uniforms),mesh=evaModel();
 const view=viewAt(30);
 for(const time of [0,30,60]){
   assert(layer.begin(view,mesh,evaRig({...neutral,time})));
   layer.finish(view,1);
 }
 assert.equal(events('createTexture').length,3);
 assert.equal(events('drawArrays').length,6);
 assert.deepEqual(events('activeTexture').at(-1),['activeTexture',gl.TEXTURE0]);
 assert.deepEqual(events('viewport').at(-1),['viewport',0,0,view.width,view.height]);
 assert.deepEqual(events('uniform3f').at(-1),['uniform3f',uniforms.view,view.x,view.y,view.scale]);
 assert.deepEqual(events('uniform2f').at(-1),['uniform2f',uniforms.size,view.width,view.height]);
 assert.equal(events('useProgram').at(-1)[1],program);
 assert.equal(events('bindFramebuffer').at(-1)[2],null);
 assert.equal(events('readPixels').length,0);
 const detail=viewAt(100,1.3,false);
 assert(layer.begin(detail,mesh,evaRig(neutral)));
 layer.finish(detail,0);
 assert.equal(events('createTexture').length,6);
 layer.retire();
 assert.equal(events('deleteTexture').length,6);
 assert.equal(events('deleteProgram').length,1);
 assert.equal(events('deleteFramebuffer').length,1);
});
test('failed depth attachment falls back to the original room without retrying on each draw',t=>{
 const {gl,events}=driver(),layer=createEvaOutline(gl,{},{},{});
 const warned=t.mock.method(console,'warn',()=>{});
 gl.checkFramebufferStatus=()=>gl.FRAMEBUFFER_INCOMPLETE_ATTACHMENT;
 for(let i=0;i<2;i++)assert.equal(layer.begin(viewAt(32),evaModel(),evaRig(neutral)),false);
 assert.equal(events('bindFramebuffer').at(-1)[2],null);
 assert.equal(events('drawArrays').length,0);
 assert.equal(warned.mock.callCount(),1);
 layer.retire();
 assert.equal(events('deleteTexture').length,3);
});
