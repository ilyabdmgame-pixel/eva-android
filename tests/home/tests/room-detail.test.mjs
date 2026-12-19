import test from 'node:test';
import assert from 'node:assert/strict';
import {camera,project,worldAtHeight} from '../../../app/src/main/assets/home/camera.mjs';
import {detailRoomFrame,adjustRoomCamera,cameraDefaults,followAngle} from '../../../app/src/main/assets/home/room-camera.mjs';
import {expandedRoom,roomEdge,room,roomFurniture} from '../../../app/src/main/assets/home/room.mjs';
import {worldObjects} from '../../../app/src/main/assets/home/district.mjs';
import {roomFurnishings} from '../../../app/src/main/assets/home/room-furnishings.mjs';
import {roomWalk} from '../../../app/src/main/assets/home/room-walk.mjs';
import {fixtureTop} from '../../../app/src/main/assets/home/contact.mjs';
import {skySize} from '../../../app/src/main/assets/home/room-sky.mjs';
import {restoreRoomSave} from '../../../app/src/main/assets/home/room-save.mjs';
import {bubblePosition} from '../../../app/src/main/assets/home/speech.mjs';
import {evaClips,EVA_FPS} from '../../../app/src/main/assets/home/eva-clips.mjs';
import {evaRig} from '../../../app/src/main/assets/home/eva-rig.mjs';
import {ambientInterval,pulseExpression,roomReaction,gestures,roomGesture} from '../../../app/src/main/assets/home/room-presence.mjs';

test('a follow shot starts beside the fridge and preserves a clear or sleeping view',()=>{
 const actor={u:0,v:0},yaw=Math.PI/2;
 const fridge={id:302,u:-.33,v:.24,w:.63,d:.6,surfaceHeight:1.66,kind:'fridge'};
 assert.equal(followAngle(yaw,actor,[fridge]),0);
 assert.equal(followAngle(0,actor,[fridge]),0);
 assert.equal(followAngle(yaw,actor,[fridge],{sleep:true}),yaw);
 assert.equal(followAngle(yaw,actor,[{...fridge,kind:'shower'}]),yaw);
 assert.equal(followAngle(yaw,actor,[{...fridge,surfaceHeight:.88}]),yaw);
 assert.equal(followAngle(yaw,actor,[{...fridge,v:1.66}]),yaw-Math.PI/4);
});

test('a camera ray from the chest clears tall opaque furniture across the default walking area',()=>{
 const items=[...roomFurniture([...worldObjects({}),...roomFurnishings]).values()];
 const obstacles=items.filter(o=>o.solid!==false&&o.kind!=='shower'&&fixtureTop(o)>1.2);
 const walk=roomWalk(items);
 let checked=0;
 // Sample actual points along the ray independently of the camera's box clipping.
 for(let u=-3.4;u<3.41;u+=.18)for(let v=-3.4;v<3.41;v+=.18){
   const actor={u:room.u+u,v:room.v+v};
   if(walk.blocked(actor))continue;
   for(let i=0;i<8;i++){
     const yaw=followAngle(i*Math.PI/4,actor,items);
     const du=Math.cos(yaw),dv=Math.sin(yaw);
     for(const o of obstacles){
       const reach=(fixtureTop(o)-.90)*Math.SQRT2;
       for(let distance=.01;distance<reach;distance+=.04){
         const x=actor.u+du*distance,y=actor.v+dv*distance;
         if(x>o.u&&x<o.u+o.w&&y>o.v&&y<o.v+o.d)assert.fail('Hidden behind '+o.kind+' at '+[u,v,i]);
       }
     }
     checked++;
   }
 }
 assert.ok(checked>5000);
});

test('a partial previous save cannot break the lamp renderer or erase other preferences',()=>{
 const room=restoreRoomSave({weatherOptions:{season:'summer',weather:'rain'},chairs:{2:null},
   lamps:null,unknown:{v:123},economy:{version:1,coins:38,stock:{tea:3},placements:[null,{id:5,item:'tea',u:1,v:1}]}});
 assert.equal(room.lamps[5],undefined);
 assert.deepEqual(room.chairs,{});
 assert.deepEqual(room.weatherOptions,{season:'summer',weather:'rain'});
 assert.deepEqual(room.unknown,{v:123});
 assert.equal(room.economy.coins,38);
 assert.deepEqual(room.economy.stock,{tea:3});
 assert.equal(room.economy.next,6);
 assert.equal(room.economy.placements.length,1);
 const once=JSON.stringify(room);
 assert.equal(JSON.stringify(restoreRoomSave(JSON.parse(once))),once);
 for(const saved of [null,7,true,'broken',[]]){
   const recovered=restoreRoomSave(saved);
   assert.deepEqual(recovered.decor,[]);
   assert.equal(recovered.economy.stock.paper,1);
 }
});

test('tight landscape close-ups move speech beside the head and clear the camera controls',()=>{
 const head={x:390,y:110},balloon={w:180,h:92},screen={w:780,h:360};
 const controls={x:400,y:0,w:380,h:61};
 const right=bubblePosition(head,balloon,screen,[controls]);
 assert.equal(right.side,'right');
 assert(right.x>head.x&&right.y>controls.h);
 const left=bubblePosition(head,balloon,screen,[controls,right]);
 assert.equal(left.side,'left');
 assert(left.x+left.w<head.x);
 assert.equal(bubblePosition(head,balloon,screen,[controls,right,left]),null);
});

const sizes=[[320,568],[360,640],[432,850],[850,432],[768,1024],[1080,2400],[412,390]];
test('default detail keeps every wall and floor corner inside the canvas, at all camera angles',()=>{
 for(const [width,height] of sizes)for(const extra of [0,expandedRoom]){
   const side=roomEdge*2+extra;
   const {scale,offset}=detailRoomFrame(width,height,side);
   for(let deg=0;deg<360;deg+=5){
     const view=camera({width,height,yaw:deg*Math.PI/180,pixelsPerMeter:width*scale});
     view.y+=height*offset;
     for(const du of [1,-1])for(const dv of [1,-1])for(const z of [0,3.12]){
       const p={u:du*(side/2+.18),v:dv*(side/2+.18),z};
       const {x,y}=project(view,p);
       assert(x>=0&&x<=width&&y>=0&&y<=height,JSON.stringify({p,width,height,deg,x,y}));
       const hit=worldAtHeight(view,x,y,z);
       assert(Math.hypot(p.u-hit.u,p.v-hit.v)<1e-10);
     }
   }
 }
});

test('close-up leaves room for the head and feet, panorama dimensions stay within budget',()=>{
 for(const [width,height] of sizes){
   const {scale,offset}=detailRoomFrame(width,height,2*roomEdge,true);
   const view=camera({width,height,pixelsPerMeter:scale*width});
   view.y+=height*offset;
   const head=project(view,{u:0,v:0,z:1.75}).y;
   assert(head>0&&view.y<height&&view.y-head>height*.20);
   const [w,h]=skySize(width,height);
   assert(w<=1280&&h<=1280&&w<=width&&h<=height);
   assert(Math.abs(w/h-width/height)<.002);
 }
});

test('one-finger controls respect the same limits as pinch without mutating the saved pose',()=>{
 let pose={...cameraDefaults};
 for(let i=0;i<8;i++)pose=adjustRoomCamera(pose,'left');
 assert(Math.abs(pose.yaw-cameraDefaults.yaw)<1e-10);
 for(let i=0;i<10;i++)pose=adjustRoomCamera(pose,'in');
 assert.equal(pose.zoom,1.45);
 for(let i=0;i<10;i++)pose=adjustRoomCamera(pose,'out');
 assert.equal(pose.zoom,.75);
 assert.deepEqual(adjustRoomCamera(pose,'reset'),cameraDefaults);
 assert.equal(pose.zoom,.75);
});

test('an Android nod and a wave run on separate clocks, even without a native profile',()=>{
 const native={acknowledge:[540,.028,2]};
 const wave=roomReaction(native,'acknowledge',200);
 assert.equal(wave.clip,'wave');
 assert.equal(wave.duration,evaClips.wave.count*1000/EVA_FPS);
 assert(wave.duration>2000);
 assert.deepEqual(pulseExpression(wave,470),{x:.028,y:.038});
 assert.equal(pulseExpression(wave,750),null);
 assert.deepEqual(roomReaction({},'acknowledge',200),wave);
 assert.deepEqual(roomReaction({acknowledge:[null]},'acknowledge',200),wave);
 assert.equal(roomReaction(native,'acknowledge',200,false).clip,null);
 assert.equal(roomReaction(native,'consider',0).clip,'ponder');
});

test('idle reactions have continuous wrists and elbows, planted feet and a late-night blink',()=>{
 const day=new Set(),night=new Set();
 for(let i=0;i<10;i++){
   day.add(roomReaction({},'settle',0,true,i,false).clip);
   night.add(roomReaction({},'settle',0,true,i,true).clip);
 }
 assert.deepEqual(day,new Set(['hairTuck','ponder','shrug']));
 assert(night.has('yawn'));
 const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
 assert.equal(roomGesture('unknown',100),null);
 for(const clip of Object.keys(gestures)){
   assert.equal(roomGesture(clip,100).duration,evaClips[clip].count*1000/EVA_FPS);
   let previous;
   for(let i=0;i<=evaClips[clip].count;i++){
     const pose=evaRig({clip,facing:'down',time:(i+.01)*1000/EVA_FPS,at:{u:0,v:0,z:0}});
     if(previous)for(const side of ['left','right']){
       const a=pose.joints[side],b=previous.joints[side];
       assert(distance(a.ankle,b.ankle)<1e-8);
       assert(distance(a.hand,a.shoulder)>.08,clip+' arm folded through shoulder '+i);
       assert(distance(a.hand,b.hand)<.075,clip+' wrist '+i);
       assert(distance(a.elbow,b.elbow)<.10,clip+' elbow '+i);
     }
     if(clip==='yawn'&&i===60)assert.equal(pose.blink,1);
     if(clip==='bow'&&i===43)assert.equal(pose.blink,1);
     if(clip==='cheer'&&i===40)assert.equal(pose.face,2);
     if(clip==='hairTuck'&&i===44){
       assert(pose.frames.rightHand.up[2]>.94);
       assert(pose.palms[0]>.5);
     }
     previous=pose;
   }
 }
});

test('still weather keeps detailed idle animation alive while reduced motion stops ambient frames',()=>{
 assert(ambientInterval({})<160);
 assert(ambientInterval({desktop:true})>=200);
 assert(ambientInterval({follow:true})<ambientInterval({}));
 assert.equal(ambientInterval({weather:true,follow:true,reduced:true}),Infinity);
});
