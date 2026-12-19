import assert from 'node:assert/strict';

// Called with the isolated home WebView from verify_ui.mjs. Use actual taps
// and the public diagnostics so this exercises CSS hit targets as well.
export async function verifyRoomDetail(room,replay){
  const tap=selector=>room.press('document.querySelector('+JSON.stringify(selector)+')',selector);
  const control=name=>tap('[data-camera="'+name+'"]');
  const row=title=>room.press(`[...document.querySelectorAll('#content button')].find(b=>b.querySelector('strong')?.textContent===${JSON.stringify(title)})`,title);
  const save='JSON.parse(localStorage.getItem("room"))';
  const shot=async name=>{await replay?.frame(room,name);await room.shot(name);};
  await tap('#enter-3d');
  const start=await room.until(`(()=>{
    const state=worldCheck(),screen=document.querySelector('#screen');
    return screen.classList.contains('room-3d')&&state.sizeConstant&&!state.move&&
      {scale:state.cameraScale,yaw:state.cameraYaw};
  })()`,'Direct entry into the detail camera failed');
  await shot('room-detail');
  await control('right');
  await room.until('Math.abs(worldCheck().cameraYaw-('+start.yaw+'+Math.PI/4))<.001','The one-finger orbit button did not rotate');
  await control('left');
  await control('in');
  await room.until('Math.abs(worldCheck().cameraScale/'+start.scale+'-1.15)<.001','Overview zoom did not change');
  const saved=await room.evaluate(save+'.camera');
  await control('follow');
  await room.until(`(()=>{
    const s=worldCheck();
    return s.followingEva&&s.cameraScale>${2*start.scale}&&Math.hypot(s.center.u-s.eva.u,s.center.v-s.eva.v)<.001;
  })()`,'The close-up did not centre on Eva');
  await shot('room-follow');
  await tap('#focus-activities');await row('Жесты Евы');await row('Поклониться');
  await room.until("worldCheck().motionFrames[15].key==='bow'",'The selected gesture did not play');
  await control('out');await control('left');
  await control('follow');
  assert.deepEqual(await room.evaluate(save+'.camera'),saved,'The close-up overwrote the saved overview');
  await room.until('Math.abs(worldCheck().cameraScale/'+start.scale+'-1.15)<.001','Leaving the close-up lost the zoom');
  await control('reset');
  await room.until('Math.abs(worldCheck().cameraScale/'+start.scale+'-1)<.001','Camera reset failed');
  await tap('#focus-items');await row('Гирлянда над кроватью');await row('Сирень и мята');
  assert.equal(await room.evaluate(save+'.garland'),'lilac');
  await tap('#focus-items');await row('Гирлянда над кроватью');
  assert.equal(await room.evaluate('document.querySelector("#content [aria-pressed=true] strong").textContent'),'Сирень и мята');
  await row('Тёплый свет');
  assert.equal(await room.evaluate(save+'.garland'),'warm');
  await tap('#leave-3d');
  assert(await room.evaluate('!worldCheck().followingEva&&!document.querySelector("#screen").classList.contains("room-3d")'));
  console.log('Room overview, close-up, one-finger camera controls and lighting preferences passed.');

  for(const [name,value] of [['Экономия','light'],['Детали','fine'],['Баланс','balanced']]){
    await tap('#home-menu');await row('Комната');await row('Обстановка');await row('Качество 3D');
    await row(name);
    await room.until(save+'.graphics==='+JSON.stringify(value)+' && document.querySelector("#sheet").hidden','Graphics preference');
  }
  const before=await room.evaluate(save);
  await tap('#home-menu');await row('Прогулка');await row('Кафе');
  await room.until(`worldCheck().section==='cafe'&&worldCheck().anchors[101]&&document.querySelector('#room-camera').getClientRects().length===0`,'Café and Asya did not render');
  await room.until('worldCheck().visitTextureCount>0&&worldCheck().pendingVisitTextures===0','Café textures did not finish loading',8000);
  const normal=await room.evaluate('worldCheck().cameraScale');
  await tap('#stroll-title');
  await room.until(`worldCheck().cameraScale>${normal*1.35}&&document.querySelector('#stroll-title').getAttribute('aria-pressed')==='true'`,'Visit close-up unavailable');
  await shot('walk-cafe');
  await tap('#stroll-host');
  await room.until(`worldCheck().activity==='разговаривает'&&document.querySelector('#speech [data-speaker="101"]')`,'Asya did not answer');
  await tap('#stroll-places');await row('Сесть');
  await room.until(`worldCheck().activity==='сидит'`,'The café seat could not be reached');
  await tap('#stroll-places');await row('Встать');
  await room.until(`worldCheck().activity==='на прогулке'`,'Standing up did not finish');
  // Capture a simulated send inside the isolated WebView. Both the café and
  // the home contain a sofa numbered 81. A late reply must not cross over.
  const outgoing=await room.evaluate(`(()=>{
    const bridge=Desk.town,form=document.querySelector('#town-compose'),input=form.querySelector('input');
    let request=null;
    try{
      Desk.town=raw=>{const data=JSON.parse(raw);if(data.op==='send')request=data;};
      input.value='Садись';input.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();
      window.townEvent({op:'send',status:'working',roomBusy:true});
      return request;
    }finally{Desk.town=bridge;}
  })()`);
  assert(outgoing?.text.includes('[Дом Евы, игровой снимок]')&&outgoing.text.includes('"location":"Кафе"'));
  await room.until("worldCheck().pose==='ponder'&&document.querySelector('#town-mark').dataset.status==='working'",'Waiting gesture did not start');
  await tap('#stroll-route');await row('Парк');
  await room.until(`worldCheck().section==='park'&&worldCheck().outdoors&&worldCheck().anchors[102]`,'Park route did not replace the café');
  assert.equal(await room.evaluate("document.querySelector('#stroll-title').getAttribute('aria-pressed')"),'false');
  await tap('#leave-3d');
  await room.until(`worldCheck().section==='home'&&!worldCheck().outdoors&&worldCheck().visitTextureCount===0&&worldCheck().pendingVisitTextures===0`,'City textures remained loaded at home');
  const answer={id:'mock-reply',text:'Сяду рядом. [town '+outgoing.id+' 81 sit]'};
  await room.evaluate(`window.townEvent({op:'state',status:'done',answer:${JSON.stringify(answer)}})`);
  assert(await room.evaluate(`!worldCheck().move&&document.querySelector('#world-status').textContent.includes('Место изменилось')`),'A late café reply selected furniture at home');
  await room.evaluate("window.townEvent({op:'state',status:'idle'})");
  await room.evaluate(`(()=>{
    const read=Desk.worldTake,write=Desk.worldResult;
    Desk.worldTake=()=>{
      Desk.worldTake=read;
      return JSON.stringify({id:81,use:'sit',location:'Кафе'});
    };
    Desk.worldResult=message=>{window.lateWorldResult=message;Desk.worldResult=write;};
  })()`);
  await room.until("window.lateWorldResult?.includes('Место изменилось')&&!worldCheck().move",'An Android action escaped its original location');
  assert.deepEqual(await room.evaluate(save),before,'An optional walk changed the saved room');
  console.log('Optional walk, local dialogue, sitting, route changes and unchanged home data passed.');

  const size=await room.evaluate('({width:innerWidth,height:innerHeight,deviceScaleFactor:devicePixelRatio,mobile:true})');
  try{
    await room.rpc('Emulation.setDeviceMetricsOverride',{...size,width:844,height:440});
    await room.until(`innerWidth===844&&document.querySelector('#world').clientHeight>=180`,'The launcher collapsed to a narrow strip in landscape');
    await tap('#inline-monitor [data-tab=apps]');
    await room.until(`document.querySelector('#sheet[data-page=device-monitor]')&&!document.querySelector('#sheet').hidden&&document.querySelector('#content').textContent.includes('PID 124')`,'A compact monitor tab changed an invisible list');
    await tap('#sheet [data-tab=phone]');await tap('#close');
    await tap('#enter-3d');await tap('#focus-items');
    assert(await room.evaluate("document.querySelector('#sheet').dataset.page==='decor'&&document.querySelector('#content').textContent.includes('Гирлянда над кроватью')"),'Landscape quick actions were not reachable');
    await tap('#close');await tap('#leave-3d');
  }finally{await room.rpc('Emulation.setDeviceMetricsOverride',size);}
  await room.until('innerWidth==='+size.width+' && document.querySelector("#inline-monitor [data-metric=battery] strong")?.textContent==="78%"','Visible monitor did not restart on rotation');
  assert(await room.evaluate(`(()=>{
    const snapshot=Desk.deviceSnapshot;
    let queries=0;
    try{
      Desk.deviceSnapshot=(...args)=>{queries++;snapshot(...args);};
      setHomeActive(false);
      window.evaMonitorChanged();
      if(queries!==0)return false;
      setHomeActive(true);
      return queries===1;
    }finally{Desk.deviceSnapshot=snapshot;setHomeActive(true);}
  })()`),'Native visibility failed to pause and resume monitor polling');
  console.log('Landscape launcher and compact monitor routing passed.');
}
