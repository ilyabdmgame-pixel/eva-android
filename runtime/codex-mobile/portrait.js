'use strict';

(function(root){
  const poses = ['warm','joy','laugh','curious','surprised','sly','thinking','skeptical','shy',
    'pout','confident','sad','excited','wink','annoyed','tired','relieved','confused'];
  const aliases = {'warm-soft':'warm','thinking-soft':'thinking','serious':'confident','smile-mid':'warm'};
  const fps=30, lastFace=11;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const ease=t=>t*t*(3-2*t);
  function faceName(name){const key=Object.hasOwn(aliases,name)?aliases[name]:name;return poses.includes(key)?key:'';}
  function blinkAt(ms){
    if(ms<0||ms>=300)return 0;
    if(ms<97)return Math.round(lastFace*ease(ms/97));
    if(ms<138)return lastFace;
    return Math.round(lastFace*(1-ease((ms-138)/162)));
  }
  // Overlay the painted lids only on held expressions with both eyes open.
  const blinkFaces=new Set(['warm','curious','thinking','confident','shy','sly','skeptical','sad','pout','confused','annoyed']);
  // Holds begin on the painted key, so late atlas decoding never skips a punchline.
  const reactions={
    agree:{label:'Кивает',steps:[
      {face:'warm',amount:.68,hold:390},{face:'warm',hold:680}
    ]},
    peek:{label:'Присматривается',still:'curious',steps:[
      {face:'glance',hold:390},{face:'curious',hold:880}
    ]},
    chuckle:{label:'Хихикает',steps:[
      {face:'laugh',hold:740},{face:'joy',amount:.85,hold:660}
    ]},
    doubt:{label:'Не верит',still:'skeptical',steps:[
      {face:'surprised',amount:.83,hold:320},{face:'skeptical',hold:950}
    ]},
    mischief:{label:'Дразнится',still:'wink',steps:[
      {face:'sly',hold:550},{face:'wink',hold:260},{face:'warm',amount:.75,hold:440}
    ]},
    delight:{label:'Восхищается',steps:[
      {face:'excited',hold:820},{face:'joy',hold:700}
    ]},
    exhale:{label:'Выдыхает',steps:[
      {face:'relieved',hold:750},{face:'warm',amount:.78,hold:770}
    ]},
    doze:{label:'Клюёт носом',steps:[
      {face:'tired',hold:1000},{face:'surprised',amount:.82,hold:490}
    ]}
  };
  const tapPoses={
    wave:{face:'warm',hold:1850},wink:{face:'wink',hold:340},
    tease:{face:'sly',hold:1080},blush:{face:'shy',hold:1220}
  };
  const greetings=['wave','wink','tease','blush','chuckle','peek','mischief','delight'];
  const replyReactions={wave:'wave',agree:'agree',curious:'peek',laugh:'chuckle',excited:'delight',tired:'doze',
    relieved:'exhale',skeptical:'doubt',sly:'mischief'};
  const idleBeats = {
    glance: {face:'glance', amount:1, hold:1050},
    nod: {face:'warm',amount:.34,hold:940},
    smile: {face:'warm', amount:.52, hold:1450},
    settle: {hold:1700},
    tilt: {hold:1320},
    ponder: {face:'thinking',amount:.56,hold:1620},
    listen: {face:'curious',amount:.64,hold:1350},
    soften: {face:'warm',amount:.72,hold:1770}
  };
  const gestureTime=Object.freeze({hair:3200,yawn:3600});
  function nextIdleBeat(bag, previous, random=Math.random){
    if(!bag.length)bag.push(...Object.keys(idleBeats));
    const options=bag.filter(name=>name!==previous);
    const name=options[Math.floor(random()*options.length)];
    bag.splice(bag.indexOf(name),1);
    return name;
  }
  function mount(stage,motion){
    const figure=stage.querySelector('.avatar-figure'), surface=figure.querySelector('.avatar-front-surface');
    const paint=surface.querySelector('.avatar-paint'),head=paint.querySelector('.avatar-head');
    function layer(className,parent){
      const node=document.createElement('span');node.className=className;node.setAttribute('aria-hidden','true');node.hidden=true;parent.append(node);return node;
    }
    const face=layer('avatar-cel avatar-cel-face',head), lids=layer('avatar-cel avatar-cel-lids',head);
    const waving=layer('avatar-cel-arm',surface),arm=document.createElement('span');
    arm.className='avatar-wave-cels';waving.append(arm);
    const cache = new Map();
    const visible=()=>!stage.hidden&&!document.hidden&&!document.body.classList.contains('eva-pet-chat')&&stockEnabled();
    const activity=()=>['avatar-is-reading','avatar-is-working','avatar-is-searching','avatar-is-music','avatar-idle-scratch','avatar-idle-yawn','avatar-idle-calm'].some(key=>stage.classList.contains(key));
    const body=surface.querySelector('.avatar-body');
    // This thumbnail ships inside the document. Keep it behind every dynamic
    // drawing, including a cold start or a process returning from the background.
    let bodyArt=null,bodyDecoded=false,baseReady=false;
    Promise.all([head.querySelector('.avatar-idle').decode(),body.firstElementChild.decode()])
      .then(()=>{baseReady=true;paint.dataset.baseReady='1';if(visible())syncBodyArt();}).catch(()=>{});
    function dropBodyArt(){
      if(!bodyArt)return;
      body.classList.remove('avatar-body-live');
      const previous=bodyArt;bodyArt=null;bodyDecoded=false;previous.remove();
    }
    function syncBodyArt(){
      if(!baseReady||motion.matches||!visible()){dropBodyArt();return;}
      if(!bodyArt&&!activity()){
        const image=new Image();bodyArt=image;image.className='avatar-idle-body';image.alt='';image.decoding='async';
        body.append(image);image.src='/avatar/idle-body.webp';
        image.decode().then(()=>{
          if(bodyArt===image){bodyDecoded=true;syncBodyArt();}
        }).catch(()=>{if(bodyArt===image)body.classList.remove('avatar-body-live');});
      }
      body.classList.toggle('avatar-body-live',bodyDecoded&&!activity()&&!gestureImage);
    }
    function artwork(name){
      let result=cache.get(name);
      if(result){cache.delete(name);cache.set(name,result);return result;}
      const img=new Image();img.src='/avatar/cel-'+name+'.webp';
      result=img.decode().then(()=>img).catch(err=>{if(cache.get(name)===result)cache.delete(name);throw err;});
      cache.set(name,result);
      while(cache.size>4)cache.delete(cache.keys().next().value);
      return result;
    }
    function setFrame(node,key,index,columns,rows){
      if(node.dataset.cel===key&&Number(node.dataset.frame)===index&&!node.hidden)return;
      if(node.dataset.cel!==key){
        node.style.backgroundImage=`url("/avatar/cel-${key}.webp")`;
        node.dataset.cel=key;
      }
      node.style.backgroundPosition=`${(index%columns)*100/(columns-1)}% ${Math.floor(index/columns)*100/(rows-1)}%`;
      node.dataset.frame=String(index);if(node.hidden)node.hidden=false;
    }
    let requested='', requestedAmount=1, override='', current='', position=0, goal=0, faceAt=0, blinkStarted=null, waveStarted=null;
    let frame=0, lastTick=-Infinity, serial=0, blinkId=0, waveId=0, wavePending=false, stillTimer=null;
    let idleTimer=null, blinkTimer=null, idle='', lastIdle='', lastTyping=-Infinity, doubleBlink=false;
    let gesture='', gestureStill=false, gestureImage=null, pendingGesture=null, gestureTimer=null, nextGestureAt=0, lastGesture='';
    let previewBlinkPending=false, reduced=motion.matches;
    let greeting=null, greetingTimer=null, tapCount=0, tappedAt=-Infinity;
    const previewing=()=>document.body.classList.contains('avatar-preview-active');
    function endGreeting(){
      clearTimeout(greetingTimer);greetingTimer=null;greeting=null;
      delete stage.dataset.greeting;delete stage.dataset.greetingHeld;
    }
    function releaseGreeting(){
      endGreeting();cancelWave();sync();
    }
    function advanceGreeting(){
      const next=greeting.index+1;
      if(motion.matches||next>=greeting.steps.length){releaseGreeting();return;}
      greeting.index=next;
      delete stage.dataset.greetingHeld;
      greetingTimer=setTimeout(releaseGreeting,5000);
      sync();
    }
    function holdGreeting(){
      const step=greeting?.steps[greeting.index];
      if(!step||step.face!==current||position!==goal||goal<=0||stage.dataset.greetingHeld)return;
      stage.dataset.greetingHeld='1';
      clearTimeout(greetingTimer);
      greetingTimer=setTimeout(advanceGreeting,motion.matches?1400:step.hold);
    }
    function play(name,reply=false){
      if(!visible()||activity()||stage.classList.contains('avatar-speaking'))return false;
      const reaction=Object.hasOwn(reactions,name)?reactions[name]:null;
      const steps=reaction?.steps||(Object.hasOwn(tapPoses,name)?[tapPoses[name]]:null);
      if(!steps)return false;
      stopIdle();endGreeting();cancelWave();clearBlink();override='';
      if(motion.matches&&previewing()){
        override=reaction?.still||steps[0].face;sync();return true;
      }
      greeting={steps,index:0,preview:previewing(),reply};
      stage.dataset.greeting=name;
      greetingTimer=setTimeout(releaseGreeting,5000);
      if(name==='wave')wave();
      else sync();
      return true;
    }
    function greet(){
      if(!visible()||foregroundPose()||previewing())return;
      const now=performance.now();
      if(now-tappedAt<480)return;
      if(now-tappedAt>45000)tapCount=0;
      tappedAt=now;
      return play(greetings[tapCount++%greetings.length]);
    }
    const bag=[];
    const autonomous=()=>visible()&&!motion.matches&&!previewing();
    // A very fast answer can arrive before the minimum thinking time expires.
    // The final reply already owns the face while that label is settling.
    const foregroundPose=(reply=false)=>activity()||stage.matches('.avatar-speaking,.avatar-listening,.avatar-is-happy,.avatar-is-surprised')||
      (!reply&&stage.classList.contains('avatar-thinking'));
    const canIdle=()=>autonomous()&&!foregroundPose()&&!greeting&&!override&&!wavePending&&waveStarted===null;
    const blinkPose=()=>stage.matches('.avatar-is-reading,.avatar-is-working,.avatar-is-searching');
    const blinkReady=()=>!current?!requested&&!override:
      current===requested&&position===goal&&goal>0&&blinkFaces.has(current);
    const canBlink=()=>visible()&&!motion.matches&&blinkReady()&&!gesture&&waveStarted===null&&!wavePending&&(!activity()||blinkPose());
    function clearBlink(){
      ++blinkId;blinkStarted=null;lids.hidden=true;delete stage.dataset.blinkFrame;stage.style.removeProperty('--cel-lid-edge');
    }
    function stopIdle(){
      clearTimeout(idleTimer);idleTimer=null;idle='';delete stage.dataset.idleBeat;
    }
    function finishIdleAfter(delay){
      clearTimeout(idleTimer);
      idleTimer=setTimeout(()=>{
        stopIdle();
        if(canIdle())idleTimer=setTimeout(advanceIdle,1450+Math.random()*2200);
        sync();
      },delay);
    }
    function setIdleBeat(name){
      idle=name;stage.dataset.idleBeat=name;
      finishIdleAfter(idleBeats[name]?.hold??gestureTime[name]+1500);
      sync();
    }
    function advanceIdle(){
      idleTimer=null;
      if(!canIdle()){sync();return;}
      if(blinkStarted!==null){idleTimer=setTimeout(advanceIdle,320);return;}
      if(performance.now()>=nextGestureAt){
        const hour=new Date().getHours();
        lastGesture=lastGesture==='hair'&&(hour>=21||hour<8||Math.random()<.35)?'yawn':'hair';
        nextGestureAt=performance.now()+26000+Math.random()*17000;
        setIdleBeat(lastGesture);
      }else{
        lastIdle=nextIdleBeat(bag,lastIdle);
        setIdleBeat(lastIdle);
      }
    }
    function noticeTyping(){
      const now=performance.now();
      if(!canIdle()||now-lastTyping<8500)return;
      lastTyping=now;
      stopIdle();
      setIdleBeat('nod');
    }
    function dropGestureImage(){
      clearTimeout(gestureTimer);
      figure.classList.remove('avatar-gesture-visible');
      pendingGesture?.remove();pendingGesture=null;gestureImage?.remove();gestureImage=null;
    }
    function showGesture(name,still=false){
      if(name===gesture&&still===gestureStill)return;
      clearTimeout(gestureTimer);pendingGesture?.remove();pendingGesture=null;
      gesture=name;gestureStill=still;delete stage.dataset.gestureFallback;
      if(!name){dropGestureImage();if(visible())syncBodyArt();return;}
      clearBlink();
      const image=new Image();pendingGesture=image;image.className='avatar-full-gesture';image.alt='';image.decoding='async';
      const asset=still?(name==='hair'?'scratch':'yawn'):'idle-'+name;
      image.src='/avatar/'+asset+'.webp';
      image.decode().then(()=>{
        if(pendingGesture!==image||!visible())return;
        pendingGesture=null;const previous=gestureImage;gestureImage=image;
        surface.append(image);previous?.remove();
        figure.classList.add('avatar-gesture-visible');
        syncBodyArt();
        if(idle===name)finishIdleAfter(gestureTime[name]);
        else if(!still)gestureTimer=setTimeout(()=>{dropGestureImage();syncBodyArt();},gestureTime[name]);
      }).catch(()=>{
        if(pendingGesture!==image)return;
        dropGestureImage();stage.dataset.gestureFallback=name;syncBodyArt();
      });
    }
    function nextBlink(){
      blinkTimer=null;
      if(!autonomous())return;
      const wasDouble=doubleBlink;
      doubleBlink=!wasDouble&&canBlink()&&Math.random()<.12;
      if(canBlink())blink();
      blinkTimer=setTimeout(nextBlink,doubleBlink?375:2400+Math.random()*3200);
    }
    function reset(){
      endGreeting();stopIdle();clearTimeout(blinkTimer);blinkTimer=null;doubleBlink=false;clearBlink();
      dropBodyArt();showGesture('');nextGestureAt=0;previewBlinkPending=false;
      clearTimeout(stillTimer);++serial;++waveId;requested=current='';position=goal=0;waveStarted=null;wavePending=false;
      if(!previewing())override='';
      face.hidden=lids.hidden=waving.hidden=true;figure.classList.remove('avatar-waving');
      if(cache.size){
        cache.clear();
        for(const node of [face,lids,arm]){
          node.style.removeProperty('background-image');delete node.dataset.cel;delete node.dataset.frame;
        }
      }
      delete stage.dataset.expression;
      cancelAnimationFrame(frame);frame=0;
    }
    function wake(){if(!frame&&visible())frame=requestAnimationFrame(tick);}
    function syncMotion(){
      if(reduced===motion.matches)return false;
      reduced=motion.matches;
      if(reduced){
        clearBlink();cancelWave();
        if(greeting?.preview){
          const scene=reactions[stage.dataset.greeting];
          override=scene?.still||greeting.steps[0].face;
          endGreeting();
        }
      }
      sync();wake();return true;
    }
    function tick(now){
      frame=0;if(!visible()){reset();return;}
      // A WebView can expose the new media value before sending change.
      if(syncMotion())return;
      if(now-lastTick>=1000/fps-.8){
        const previousTick=lastTick;
        lastTick=now;
        if(current){
          const delta=clamp(now-faceAt,0,80);faceAt=now;
          const travel=current==='glance'?(goal>position?165:210):(goal>position?500:340);
          const step=motion.matches?1:delta/travel;
          position+=Math.sign(goal-position)*Math.min(step,Math.abs(goal-position));
          if(position>0){
            setFrame(face,current,Math.round(ease(position)*lastFace),4,3);
            if(stage.dataset.expression!==current)stage.dataset.expression=current;
          }
          if(greeting)holdGreeting();
          if(position===0&&goal===0){
            face.hidden=true;current='';delete stage.dataset.expression;
            if(requested)enter(requested);
            else if(previewBlinkPending){previewBlinkPending=false;blink();}
          }
        }
        if(blinkStarted!==null){
          // A slow WebView can skip the whole 300 ms preview on the first
          // paint. Limit its step like the gaze transition. Automatic blinks
          // still keep wall time so they never queue up after a stall.
          if(previewing()){
            const delta=now-Math.max(previousTick,blinkStarted);
            if(delta>80)blinkStarted+=delta-80;
          }
          const elapsed=now-blinkStarted,index=blinkAt(elapsed);
          if(elapsed>=300)clearBlink();
          else{
            stage.dataset.blinkFrame=String(index);stage.style.setProperty('--cel-lid-edge',(23+index/lastFace*8)+'%');
            if(!activity()&&index>0)setFrame(lids,'blink',index,4,3);else lids.hidden=true;
          }
        }
        if(waveStarted!==null){
          const index=motion.matches?12:Math.floor((now-waveStarted)/(1000/fps));
          if(index>=45){cancelWave();sync();}
          else{const cel=waveFrame(index);setFrame(arm,'wave',cel,6,4);waving.hidden=false;figure.classList.add('avatar-waving');}
        }
      }
      // Fast taps can cancel a decoded drawing before its very first paint.
      // A skipped frame still owes the zero-position handoff to requested.
      if(current&&(position!==goal||goal===0)||blinkStarted!==null||waveStarted!==null&&(!motion.matches||waving.hidden))wake();
    }
    async function enter(name){
      const key=++serial;
      if(!name||!visible())return;
      try{await artwork(name);}catch{
        if(key===serial){
          requested='';
          if(greeting)releaseGreeting();
        }
        return;
      }
      if(key!==serial||requested!==name||!visible())return;
      current=name;position=0;goal=requestedAmount;faceAt=performance.now();wake();
    }
    function choose(name,amount=1){
      if(requested===name&&requestedAmount===amount)return;
      if(blinkStarted!==null)clearBlink();
      requested=name;requestedAmount=amount;++serial;
      if(name)previewBlinkPending=false;
      if(current&&current===name){goal=amount;faceAt=performance.now();wake();}
      else if(current){goal=0;faceAt=performance.now();wake();}
      else if(name)enter(name);
    }
    function sync(){
      if(!visible()){reset();return;}
      if(greeting&&(foregroundPose(greeting.reply)||override||greeting.preview!==previewing())){
        endGreeting();cancelWave();
      }
      syncBodyArt();
      if(canIdle()){
        if(!nextGestureAt)nextGestureAt=performance.now()+6500+Math.random()*3500;
        if(idleTimer===null)idleTimer=setTimeout(advanceIdle,1200+Math.random()*900);
      }else stopIdle();
      const cl=stage.classList;
      const manual=cl.contains('avatar-idle-scratch')?'hair':cl.contains('avatar-idle-yawn')?'yawn':'';
      showGesture(manual||(Object.hasOwn(gestureTime,idle)?idle:''),motion.matches&&!!manual);
      if(autonomous()){
        if(blinkTimer===null)blinkTimer=setTimeout(nextBlink,1500+Math.random()*1400);
      }else{clearTimeout(blinkTimer);blinkTimer=null;doubleBlink=false;}
      if(motion.matches||(!canBlink()&&blinkStarted!==null))clearBlink();
      if(activity()||stage.classList.contains('avatar-speaking')){
        if(wavePending||waveStarted!==null)cancelWave();
        choose('');return;
      }
      const stepPose=greeting?.steps[greeting.index];
      const primary=override||stepPose?.face||(cl.contains('avatar-is-happy')?'warm':cl.contains('avatar-is-surprised')?'surprised':cl.contains('avatar-thinking')?'thinking':cl.contains('avatar-listening')?'curious':cl.contains('avatar-preview-glance')?'glance':'');
      const beat=idleBeats[idle];
      choose(primary||beat?.face||'',primary?(stepPose?.amount??1):(beat?.amount??1));
      // Replaying the same held face may not require a single animation frame.
      if(greeting)holdGreeting();
    }
    async function blink(preview=false){
      if(preview&&motion.matches&&previewing()&&visible()){override='blink';sync();return;}
      if(preview&&visible()&&!motion.matches&&current&&!requested&&!override){previewBlinkPending=true;return;}
      if(!canBlink()||blinkStarted!==null)return;
      const id=++blinkId;
      if(!activity()){try{await artwork('blink');}catch{return;}}
      if(id!==blinkId||!canBlink())return;
      blinkStarted=performance.now();wake();
    }
    function cancelWave(){
      clearTimeout(stillTimer);++waveId;waveStarted=null;wavePending=false;waving.hidden=true;figure.classList.remove('avatar-waving');
    }
    async function wave(){
      const id=++waveId;
      if(!visible()||activity()||stage.classList.contains('avatar-speaking'))return;
      wavePending=true;stopIdle();clearBlink();sync();
      try{await artwork('wave');}catch{if(id===waveId){wavePending=false;sync();}return;}
      if(id!==waveId||!wavePending||!visible())return;
      wavePending=false;waveStarted=performance.now();wake();if(motion.matches)stillTimer=setTimeout(()=>{cancelWave();sync();},920);
    }
    function emote(name,faceOnly=false){
      const reaction=Object.hasOwn(replyReactions,name)?replyReactions[name]:'';
      if(!faceOnly&&reaction&&!previewing()&&!motion.matches&&!foregroundPose(true)&&play(reaction,true))return;
      override=name==='wave'||name==='agree'?'warm':faceName(name);sync();
    }
    function clear(){endGreeting();override='';previewBlinkPending=false;clearBlink();cancelWave();sync();}
    stage.classList.add('avatar-drawn');stage.dataset.portraitRenderer='cels';
    new MutationObserver(sync).observe(stage,{attributes:true,attributeFilter:['class','hidden']});
    new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});
    motion.addEventListener('change',syncMotion);
    document.addEventListener('visibilitychange',()=>{document.body.classList.toggle('portrait-suspended',document.hidden);sync();});
    document.addEventListener('eva-personal-portrait',sync);
    document.addEventListener('eva-model-portrait',sync);
    window.addEventListener('pagehide',reset);window.addEventListener('pageshow',sync);sync();
    return {emote,clear,blink,wave,greet,play,noticeTyping};
  }
  function stockEnabled(){
    const mode=document.documentElement.dataset.evaCustomPortrait;
    return mode!=='1'&&mode!=='pending'&&!document.body.classList.contains('eva-model-portrait');
  }
  function waveFrame(step){
    // Ease into the raised hand, two small waves, then release back to the resting sleeve.
    const sequence=[0,0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,17,16,15,14,13,12,11,10,10,11,12,13,14,15,16,15,14,13,12,18,19,20,21,22,23,23];
    return sequence[clamp(Math.floor(step),0,sequence.length-1)];
  }

  // Approximate articulation between word boundaries. Timings use relative speech units.
  function speechTrack(text) {
    const cues = [], byOffset = new Map(), groups = ['аяa', 'еэыиei', 'оёo', 'уюuw', 'мбпmbp', 'вфfv'];
    let duration = 0, offset = 0;
    for (const letter of text.toLowerCase()) {
      const pair = groups.findIndex(group => group.includes(letter));
      const rest = !/[\p{L}\p{N}]/u.test(letter);
      const weight = rest ? (/[.!?…]/u.test(letter) ? 2.8 : /[,;:—–]/u.test(letter) ? 1.6 : .58) : pair < 0 ? .68 : pair >= 4 ? .8 : 1.2;
      const begin = duration;
      duration += weight;
      cues.push({index:cues.length,soft:!rest&&pair<0,offset, begin, end:duration, shape:rest ? -1 : pair < 0 ? 2 : pair * 2,
        strength:rest ? 0 : pair < 0 ? .35 : pair >= 4 ? .65 : 1});
      byOffset.set(offset,cues[cues.length-1]);
      offset += letter.length;
    }
    return {cues, byOffset, duration};
  }

  function speechCue(track, position) {
    if (!track || position < 0 || position >= track.duration) return null;
    let low = 0, high = track.cues.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (track.cues[mid].end <= position) low = mid + 1;
      else high = mid;
    }
    return track.cues[low] || null;
  }

  // Carry the nearest vowel across weak consonants within a word. Explicit
  // lip closures (м/б/п) and labiodentals (в/ф) always keep their own pose.
  function speechPose(track,position){
    const cue=speechCue(track,position);
    if(!cue||cue.shape<0)return null;
    const i=cue.index, local=(position-cue.begin)/(cue.end-cue.begin);
    const prev=track.cues[i-1],next=track.cues[i+1];
    let shape=cue.shape;
    if(cue.soft){
      const neighbors=local<.5?[prev,next]:[next,prev];
      const vowel=neighbors.find(c=>c&&!c.soft&&c.shape>=0&&c.shape<8);
      if(vowel)shape=vowel.shape;
    }
    const edge=local<.5?prev:next;
    const floor=edge?.shape>=0 ? .54 : .12;
    return {row:shape/2,strength:cue.strength,
      opening:cue.strength*(floor+(1-floor)*Math.sin(Math.PI*local))};
  }
  const api = {speechPose,mount,stockEnabled,faceName,poses,blinkAt,waveFrame,nextIdleBeat,gestureTime,reactions,speechTrack,speechCue};
  root.EvaPortrait = api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
