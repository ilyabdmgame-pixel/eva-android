import test from 'node:test';
import assert from 'node:assert/strict';
import {createStroll,destinations} from '../../../app/src/main/assets/home/city-stroll.mjs';
import {regionAt,surfaceAt} from '../../../app/src/main/assets/home/district.mjs';
import {camera} from '../../../app/src/main/assets/home/camera.mjs';
import {climateAt} from '../../../app/src/main/assets/home/weather.mjs';
import {drawGarland,garlandMode} from '../../../app/src/main/assets/home/room.mjs';

function finish(stroll,reduced=false){
 for(let i=0;i<500&&stroll.busy;i++)stroll.advance(.05,reduced);
 assert(!stroll.busy,stroll.key+' failed to stop');
}

test('all outings and all interactions are reachable from the previous point, even when a seat was occupied',()=>{
 assert.equal(destinations.length,5);
 const locals=new Set();
 for(const {key} of destinations){
   const lines=[],errors=[];
   const stroll=createStroll(key,(id,text)=>lines.push([id,text]),msg=>errors.push(msg));
   locals.add(stroll.host.id);
   assert.equal(stroll.actions[0].use,'npc');
   assert(stroll.nearby().some(o=>o.id===stroll.host.id&&o.use==='npc'));
   assert(!stroll.blocked(stroll.actor.u,stroll.actor.v));
   assert(!stroll.choose(-1));
   for(const action of stroll.actions){
     const before=lines.length;
     assert(stroll.choose(action.id),key+' '+action.name);
     finish(stroll);
     const p=stroll.actor;
     assert.equal(regionAt(p.u,p.v)?.key,key);
     assert(Number.isFinite(surfaceAt(p.u,p.v)));
     assert(Math.hypot(action.at.u-p.u,action.at.v-p.v)<1.9,action.name);
     if(action.use==='sit'){
       assert.equal(stroll.seated,action.id);
       assert.equal(stroll.activity,'сидит');
     }else{
       assert.equal(stroll.seated,undefined);
       assert(!stroll.blocked(p.u,p.v));
       assert.equal(lines.length-before,action.use==='npc'?2:1);
     }
   }
   assert.deepEqual(errors,[]);
   assert.deepEqual(lines.slice(0,2).map(([id])=>id),[stroll.host.id,15]);
   assert(stroll.choose(stroll.host.id));finish(stroll,true);
   assert.notEqual(lines.at(-2)[1],lines[0][1]);
 }
 assert.equal(locals.size,destinations.length);
});

test('walking away cancels the queued response and no city state leaks between visits',()=>{
 const says=[],errors=[];
 const visit=createStroll('cafe',(...line)=>says.push(line),msg=>errors.push(msg));
 const start={...visit.actor};
 visit.choose(visit.host.id);
 for(let i=0;i<200&&!says.length;i++)visit.advance(.05,false);
 assert.equal(says.length,1);
 assert(visit.tap({id:0,p:start}));finish(visit);
 assert.equal(says.length,1);
 assert(!visit.tap({id:0,p:{u:600,v:600}}));
 assert.equal(errors.length,1);
 assert(visit.choose(81));finish(visit,true);
 assert(visit.choose(81));finish(visit,true);
 assert.equal(visit.seated,undefined);
 const second=createStroll('cafe',()=>{},()=>{});
 assert.deepEqual(second.actor,start);
 assert.notEqual(second.actor,visit.actor);
 assert.throws(()=>createStroll('home'),/маршрут/);
});

test('streetlights are reachable, switch locally and reset on later visits',()=>{
 for(const key of ['street','park','beach']){
   const errors=[];
   const visit=createStroll(key,()=>{},msg=>errors.push(msg));
   const light=visit.actions.find(a=>a.use==='lamp');
   assert(light&&visit.blocked(light.at.u,light.at.v));
   assert.equal(light.label,'Зажечь фонарь');
   assert(visit.choose(light.id));finish(visit);
   assert.equal(light.label,'Погасить фонарь');
   assert.equal(createStroll(key).actions.find(a=>a.use==='lamp').label,'Зажечь фонарь');
   assert(visit.choose(light.id));finish(visit,true);
   assert.equal(light.label,'Зажечь фонарь');
   assert.deepEqual(errors,[]);
 }
});

test('the 3D actor and the host fit in portrait and landscape in every opening shot',()=>{
 const climate=climateAt(new Date(2026,1,1,12),{weather:'snow'});
 for(const {key} of destinations){
   const visit=createStroll(key,()=>{},()=>{});
   for(const [clientWidth,clientHeight] of [[320,568],[432,850],[850,432]]){
     const graphics={
       prepare({u,v},scale,offset,yaw){
         const view=camera({u,v,width:clientWidth,height:clientHeight,pixelsPerMeter:clientWidth*scale,yaw});
         view.y+=clientHeight*offset;
         return view;
       },
       artReady:()=>true,artAspect:()=>1,
       sprite:(id,key,p,h)=>({...p,z:p.z+h}),
       reset(){},setLightingFocus(){},setWavePhase(){},scenery(){},shadow(){},
       box(){},panel(){},illustratedPart(){},castFloor(){},artPanel(){},actorMesh(){},flush(){}
     };
     for(const closeUp of [false,true]){
       const {anchors}=visit.paint(graphics,{clientWidth,clientHeight},climate,false,new Float32Array(16));
       assert.equal(anchors.size,2);
       for(const {x,y} of anchors.values()){
         assert(x>=20&&x<clientWidth-20,key+' horizontal framing');
         assert(y>=55&&y<clientHeight-100,key+' vertical framing');
       }
       assert.equal(visit.toggleCloseUp(),!closeUp);
     }
   }
 }
});

test('garland keeps its fixture geometry and omits the glow layer when switched off',()=>{
 assert.equal(garlandMode('unknown'),'warm');
 for(const extra of [0,1.24]){
   for(const mode of ['warm','lilac','off']){
     let halos=0,bulbs=0;
     const emit=(points,tint,material)=>{
       assert(points.flat().every(Number.isFinite));
       if(material==='glow')bulbs++;
     };
     drawGarland({triangle:emit,panel:emit,lightWash(points){halos++;emit(points);}},extra,mode);
     assert.equal(halos,mode==='off'?0:extra?18:16);
     assert.equal(bulbs>0,mode!=='off');
   }
 }
});
