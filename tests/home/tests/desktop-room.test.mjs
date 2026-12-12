import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {worldAtHeight,project} from '../../../app/src/main/assets/home/camera.mjs';
import {desktopCamera} from '../../../app/src/main/assets/home/pixel-room.mjs';
import {room,roomEdge} from '../../../app/src/main/assets/home/room.mjs';
import {roomWalk} from '../../../app/src/main/assets/home/room-walk.mjs';
import {clips} from '../../../app/src/main/assets/home/desktop-clips.mjs';

test('desktop floor picks, moved furniture and the walking route share the same coordinates',()=>{
 const bed={id:3,kind:'bed',u:room.u-.44,v:room.v-1.05,w:.88,d:2.1,solid:true};
 for(const extra of [0,1.24]){
  const view=desktopCamera(224,200,room,roomEdge,extra);
  const from={u:bed.u-.8,v:bed.v+1},target={u:bed.u+bed.w+.8,v:from.v};
  const pixel=project(view,target),point=worldAtHeight(view,pixel.x,pixel.y);
  assert.ok(Math.hypot(point.u-target.u,point.v-target.v)<1e-8);
  const walk=roomWalk([bed],extra),path=walk.path(from,point,true);
  assert.equal(walk.clear(from,point),false);
  assert.ok(path.length>1);
  assert.deepEqual(path.at(-1),point);
  for(const [i,p] of path.entries())assert.ok(walk.clear(path[i-1]??from,p));
 }
});
test('all scheduled activities have a row of eight frames in the installed desktop atlas',()=>{
 const asset=s=>new URL('../../../app/src/main/assets/home/'+s,import.meta.url);
 const activities=JSON.parse(readFileSync(asset('room-activities.json'),'utf8'));
 for(const action of Object.keys(activities))assert.ok(clips.includes(action),action);
 assert.equal(clips.length,new Set(clips).size);
 const png=readFileSync(asset('art/desktop-eva.png'));
 assert.equal(png.readUInt32BE(16),56*8);
 assert.equal(png.readUInt32BE(20),48*clips.length);
});

test('the full walking stride clears chairs and tables, including the return leg',()=>{
 for(const [w,d] of [[.45,.46],[1.62,.72],[.88,2.1]]){
  const piece={id:2,u:room.u-.4,v:room.v-.6,w,d},a={u:piece.u-.9,v:piece.v+d/2},b={u:piece.u+w+.9,v:a.v};
  const walk=roomWalk([piece]),stride=roomWalk([piece],0,null,.32);
  for(const [from,to] of [[a,b],[b,a]]){
   const route=walk.path(from,to,true);assert.ok(route.length>1);
   for(const [i,p] of route.entries())assert.ok(stride.clear(route[i-1]??from,p));
  }
 }
});
test('sleeping artwork stays on the mattress with its face over the pillow in every rotation',async()=>{
 const {mattressPose}=await import('../../../app/src/main/assets/home/pixel-room.mjs');
 const {nextTurn}=await import('../../../app/src/main/assets/home/prop-finish.mjs');
 const {fixtureFrame}=await import('../../../app/src/main/assets/home/room-mesh.mjs');
 let bed={id:3,kind:'bed',u:1.55,v:-1.25,w:.88,d:2.1,parts:[]};
 for(let i=0;i<4;i++,bed=nextTurn(bed,true)){
  const orientation=fixtureFrame(bed),p=orientation.point(.44,.36,0);
  const pillow={u:p[0]-.08,v:p[1]-.08,w:.16,d:.16};
  const {frame,x,y,w,length,z}=mattressPose(bed,pillow),head=frame.point(x+w*.53,y+length*.14,z);
  assert.ok(Math.hypot(head[0]-p[0],head[1]-p[1])<.025);
  for(const [a,b] of [[x,y],[x+w,y],[x,y+length],[x+w,y+length]]){
   const [u,v]=frame.point(a,b,z);assert.ok(u>bed.u&&u<bed.u+bed.w&&v>bed.v&&v<bed.v+bed.d);
  }
  assert.ok(length>w*2);
 }
});

test('a quarter turn preserves handedness and carries asymmetric objects with their parent',async()=>{
 const {fixtureFrame}=await import('../../../app/src/main/assets/home/room-mesh.mjs');
 const {attachedPosition}=await import('../../../app/src/main/assets/home/room.mjs');
 const {nextTurn}=await import('../../../app/src/main/assets/home/prop-finish.mjs');
 const table={id:1,u:4,v:7,w:1.62,d:.72,parts:[{u:.08,v:.10,a:.12,b:.17}]};
 const cup={id:6,u:4.2,v:7.15,w:.17,d:.16};
 let object=table;
 for(let i=0;i<4;i++,object=nextTurn(object,true)){
  const f=fixtureFrame(object),origin=f.point(0,0,0),x=f.point(1,0,0),y=f.point(0,1,0);
  assert.ok(Math.abs((x[0]-origin[0])*(y[1]-origin[1])-(x[1]-origin[1])*(y[0]-origin[0])-1)<1e-8);
  const placed=attachedPosition(cup,table,object),center=f.point(.2+cup.w/2,.15+cup.d/2,0);
  assert.ok(Math.hypot(center[0]-placed.u-placed.w/2,center[1]-placed.v-placed.d/2)<1e-8);
 }
 assert.ok(Math.hypot(object.parts[0].u-table.parts[0].u,object.parts[0].v-table.parts[0].v)<1e-8);
});
