import test from 'node:test';
import assert from 'node:assert/strict';
import {windowWeather} from '../../../app/src/main/assets/home/window-weather.mjs';

test('zoom changes the window backing resolution while still weather reuses the previous texture',t=>{
  const scales=[],draws=[];
  const context=()=>({
    setTransform(s){scales.push(s);},
    fillRect(){},
    drawImage(...args){draws.push(args);}
  });
  const previousWindow=Object.getOwnPropertyDescriptor(globalThis,'document');
  const previousImage=Object.getOwnPropertyDescriptor(globalThis,'Image');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{
    createElement:()=>({getContext:context})
  }});
  Object.defineProperty(globalThis,'Image',{configurable:true,value:class {complete=false;}});
  t.after(()=>{
    if(previousWindow)Object.defineProperty(globalThis,'document',previousWindow);else delete globalThis.document;
    if(previousImage)Object.defineProperty(globalThis,'Image',previousImage);else delete globalThis.Image;
  });

  const weather=windowWeather(()=>{});
  const clear={daylight:1,season:'spring',weather:'clear'};
  assert.equal(weather(0,clear,false,220).width,384);
  assert.equal(weather(100,clear,false,240),null);
  assert.equal(weather(200,clear,false,610).width,768);
  assert.deepEqual(draws.at(-1).slice(1),[0,0,384,168]);
  assert.equal(weather(300,clear,false,382),null);
  assert.equal(weather(400,clear,false,250).height,168);
  assert.deepEqual(scales,[1,1,2,2,1,1]);
});

test('direct light passes through the window only on a clear day and changes angle',async()=>{
  const {climateAt,windowSun}=await import('../../../app/src/main/assets/home/weather.mjs');
  const at=(hour,season,weather='clear')=>windowSun(climateAt(new Date(2026,5,21,hour),{season,weather}));
  assert.equal(at(2,'summer').strength,0);
  for(const weather of ['cloudy','rain','storm','snow','fog','wind'])assert.equal(at(12,'summer',weather).strength,0);
  assert.ok(at(12,'summer').strength>.9);
  assert.ok(at(7,'summer').across<0&&at(19,'summer').across>0);
  assert.ok(at(12,'summer').drop>at(12,'winter').drop);
});

test('the normal desktop zoom fits the window and foreground on portrait phones',async()=>{
  const {room,roomEdge,roomView,roomWindowCorners,desktopWindowFrame}=await import('../../../app/src/main/assets/home/room.mjs');
  const {camera,project}=await import('../../../app/src/main/assets/home/camera.mjs');
  for(const [width,height,yaw,extra] of [[369,286,1.38,0],[320,214,.9,1.24],[430,388,1.56,0]]){
    const {centre,scale}=roomView(extra),frame=desktopWindowFrame(width,height,centre,yaw,extra,scale*1.09);
    const view=camera({width,height,pixelsPerMeter:frame.scale*width,...centre,yaw});
    view.y+=frame.offset*height;
    const floor=[-roomEdge,roomEdge+extra].flatMap(u=>[-roomEdge,roomEdge+extra].map(v=>[room.u+u,room.v+v,0]));
    for(const [u,v,z] of [...roomWindowCorners,...floor]){
      const {y}=project(view,{u,v,z});assert.ok(y>=0&&y<height);
    }
  }
});
