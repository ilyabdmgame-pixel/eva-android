import {speechCues,voiceMotion} from './speech.mjs';

// Replies can arrive after a route change. A matching object number alone
// is insufficient because furniture ids are shared by the room and the café.
export function townMessage(message,token,scene){
 const home=scene.location==='Комната';
 const context='\n\n['+(home?'Комната':'Дом')+' Евы, игровой снимок] '+JSON.stringify(scene)+
   '\nЕсли выбираешь одно игровое действие, добавь в самом конце [town '+token+' ID USE] из nearby. Действие выполнится при получении ответа '+(home?'в комнате.':'в городе.');
 if(message.length+context.length>8000)return {text:message,request:null};
 const actions=scene.nearby.filter(o=>o.use).map(({id,use})=>({id,use}));
 return {text:message+context,request:{token,location:scene.location,actions}};
}

export function townAction(text,request,scene){
 const suffix=text.match(/\[town ([\da-f-]{36}) ([0-9]+) ([a-zA-Z]+)\]\s*$/);
 if(!suffix)return {text};
 const plain=text.slice(0,suffix.index).trim(),id=Number(suffix[2]),use=suffix[3];
 if(!request||request.token!==suffix[1])return {text:plain||'Эта команда уже неактуальна.'};
 const selected={text:plain,consume:true};
 if(request.location!==scene.location)return {...selected,note:'Место изменилось. Действие пропущено.'};
 const matches=o=>o?.id===id&&o?.use===use;
 if(!Array.isArray(request.actions)||!request.actions.some(matches)||!scene.nearby.some(matches)){
   return {...selected,note:'Этого действия сейчас нет рядом.'};
 }
 return {...selected,id,use};
}

export function townChat({note,quip,world,apply,usage,stream,react}){
 const form=document.getElementById('town-compose'),input=form.querySelector('input'),
 mic=form.querySelector('[data-mic]'),send=form.querySelector('[type=submit]'),
 mark=document.getElementById('town-mark'),bubble=document.getElementById('town-answer'),
 choices=document.getElementById('town-options');
 const labels={working:'Ева работает',done:'Дело готово',question:'Ева ждёт ответа'};
 const post=(op,extra={})=>window.Desk?.town?.(JSON.stringify({op,...extra}));
 let active=!document.hidden,open=false,head=null,covered=false,roomBusy=false,pending=null,position=null;
 let status='idle',answer=null,choicePoll=null,words=[],page='',timer=0,spoken=false,ack='',lastDraft='';
 let voiceOptions={rate:1,pitch:.7},phrase=null,cues=null,voice=null,animateWords=true;
 input.value=sessionStorage.getItem('townDraft')||'';
 function controls(){send.disabled=!input.value.trim()||!!pending||roomBusy;input.readOnly=!!pending;}
 function draft(){sessionStorage.setItem('townDraft',input.value);controls();}
 function anchor(point,sheet){
  head=point;covered=!!sheet;
  const visible=active&&point&&!covered;
  mark.hidden=!visible||!labels[status];form.hidden=!active||covered;
  bubble.hidden=!visible||!page||spoken;
  choices.hidden=!visible||!choicePoll||!!pending;
  if(!visible||mark.hidden&&bubble.hidden&&choices.hidden)return;
  const vp=window.visualViewport,w=vp?.width||innerWidth,h=vp?.height||innerHeight,
   top=vp?.offsetTop||0,left=vp?.offsetLeft||0;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function place(el,x,y){
   if(el.hidden)return;
   const l=clamp(x-el.offsetWidth/2,left+6,left+w-el.offsetWidth-6),
    t=clamp(y,top+6,top+h-el.offsetHeight-6);
   const v='translate('+Math.round(l)+'px,'+Math.round(t)+'px)';
   if(el.style.transform!==v)el.style.transform=v;
  }
  place(mark,point.x,point.y-mark.offsetHeight-4);
  place(bubble,point.x,point.y-bubble.offsetHeight-(mark.hidden?12:33));
  place(choices,point.x,point.y-choices.offsetHeight-(mark.hidden?12:33));
  /* The desktop composer stays in the bottom grid row, including during dictation. */

 }
 const layout=()=>anchor(head,covered);
 function close(){if(!open)return false;open=false;position=null;input.blur();layout();return true;}
 function tap(){
  if(open){close();return;}
  if(!answer)quip();
  open=true;layout();post('state',{activate:true});
  if(!form.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches)form.animate?.([
   {opacity:.58,translate:'0 6px'},{opacity:1,translate:'0 0'}
  ],{duration:170,easing:'cubic-bezier(.2,.8,.3,1)'});
 }
 function playVoice(id,text,volume,options){
  voice=voiceMotion(id,options.voiceName==='silero-kseniya'?text.trim():text,options.rate);
  if(options.voiceName==='silero-kseniya')post('synthesize',{...options,id,text,volume});
  else if(window.Desk?.townSpeakVoice)window.Desk.townSpeakVoice(id,text,options.rate,options.pitch,volume,options.voiceName||'');
  else window.Desk?.townSpeak?.(id,text,options.rate,options.pitch,volume);
 }
 function stopPhrase(){
  if(!phrase)return;
  window.Desk?.stopRoomVoice?.(phrase.id);phrase=voice=null;
 }
 function speakPhrase(text,volume){
  if(!active||answer||volume<=0||(!window.Desk?.townSpeak&&!window.Desk?.townSpeakVoice))return false;
  stopPhrase();
  phrase={id:'room-'+crypto.randomUUID(),text,volume};
  playVoice(phrase.id,text,volume,voiceOptions);
  return true;
 }
 function finish(){
  const id=answer?.id;if(!id)return;
  voice=cues=null;
  document.querySelector('#speech [data-speaker="15"]')?.style.removeProperty('display');clearTimeout(timer);page='';answer=null;choicePoll=null;choices.replaceChildren();spoken=false;ack=id;layout();post('read',{id});
 }
 function step(){
  if(!active||!answer||covered){timer=setTimeout(step,350);return;}
  if(!words.length){finish();return;}
  const next=words[0],candidate=page?page+' '+next:next;
  bubble.textContent=candidate;bubble.hidden=false;
  if(page&&bubble.scrollHeight>bubble.clientHeight+1){
   bubble.textContent=page;
   timer=setTimeout(()=>{page='';step();},1100);return;
  }
  page=candidate;words.shift();
  cues=animateWords?speechCues(next,performance.now(),words.length?165:290,{word:true}):null;
  layout();timer=setTimeout(step,words.length?135:1700);
 }
 function text(animate=true){
  spoken=false;page='';voice=cues=null;animateWords=animate;
  // Split unusually long unbroken tokens so a URL can fill successive pages.
  words=(answer.text.match(/\S+/gu)||[]).flatMap(w=>Array.from(w).length>45?w.match(/.{1,22}/gu):[w]);
  step();
 }
 function showChoices(){
  const title=document.createElement('strong');title.textContent=choicePoll.question;choices.replaceChildren(title);
  for(const value of choicePoll.options){
   const option=document.createElement('button');option.type='button';option.textContent=value;
   option.onclick=()=>{
    const response='Вопрос: '+choicePoll.question+' Ответ: '+value;
    input.value=[input.value.trim(),response].filter(Boolean).join(' ').slice(0,8000);
    open=true;draft();finish();
   };
   choices.append(option);
  }
  layout();
 }
 function update(data){
  if(data.op==='voiceStart'||data.op==='voiceRange'){
   if(active)voice?.position(data,performance.now());
   return;
  }
  if(data.op==='stream'){stream?.(data);return;}
  if('week' in data)usage?.(data.week);
  if(data.op==='state'&&!data.error){
   const {voiceName,rate=1,pitch=.7,accent,yo}=data;
   voiceOptions={voiceName,rate,pitch,accent,yo};
  }
  if(phrase?.id&&data.id===phrase.id){
   if(data.op==='voiceError'&&voiceOptions.voiceName==='silero-kseniya'&&!phrase.fallback){
    phrase.fallback=true;
    voice=voiceMotion(phrase.id,phrase.text,voiceOptions.rate);
    window.Desk?.townSpeak?.(phrase.id,phrase.text,voiceOptions.rate,voiceOptions.pitch,phrase.volume);
   }else phrase=voice=null;
   return;
  }
  if(data.op==='mic'){
   mic.classList.toggle('listening',data.status==='listening');mic.setAttribute('aria-pressed',String(data.status==='listening'));
   if(data.text){input.value=(input.value+' '+data.text).trim().slice(0,8000);draft();}
  }
  if(data.op==='send'){
   if(!data.error){input.value='';sessionStorage.removeItem('townDraft');lastDraft='';if(choicePoll)finish();}
   pending=null;
  }
  if(data.error){
   if(data.op!=='state')note(data.error);
   controls();return;
  }
  if(data.op==='spoken'&&answer?.id===data.id){finish();return;}
  if(data.op==='voiceStop'&&answer?.id===data.id&&spoken){text(false);return;}
  if(data.op==='voiceError'&&answer?.id===data.id&&spoken){note('Озвучка недоступна. Показываю ответ.');text();return;}
  if(!data.status||data.op==='mic')return;
  if(active&&data.roomBusy&&!roomBusy)react?.('consider');
  roomBusy=!!data.roomBusy;status=data.status;mark.dataset.status=status;
  mark.textContent=status==='question'?'?':status==='done'?'✓':'…';mark.setAttribute('aria-label',labels[status]||'');
  controls();layout();
  if(active&&data.answer&&!answer){
   if(ack===data.answer.id){post('read',{id:ack});return;}
   stopPhrase();answer={...data.answer};
   let request;
   try{request=JSON.parse(sessionStorage.getItem('townActionToken'));}
   catch{sessionStorage.removeItem('townActionToken');}
   const reply=townAction(answer.text,request,world());
   if(reply.consume)sessionStorage.removeItem('townActionToken');
   const report=reply.use?apply(reply.id,reply.use):reply.note;
   if(report)note(report);
   else react?.('acknowledge');
   answer.text=reply.text||report;
   document.querySelector('#speech [data-speaker="15"]')?.style.setProperty('display','none');
   choicePoll=window.EvaQuestions?.parse(answer.text)||null;
   if(choicePoll){showChoices();return;}
   if(data.voice&&window.Desk?.townSpeak){spoken=true;playVoice(answer.id,answer.text,1,voiceOptions);}
   else text();
  }
 }
 form.onsubmit=e=>{
  e.preventDefault();if(send.disabled)return;
  const message=input.value.trim();
  if(lastDraft!==message){form.dataset.request=crypto.randomUUID();lastDraft=message;}
  pending=form.dataset.request;controls();
  const {text,request}=townMessage(message,pending,world());
  if(request)sessionStorage.setItem('townActionToken',JSON.stringify(request));
  else sessionStorage.removeItem('townActionToken');
  post('send',{id:pending,text});
 };
 input.addEventListener('focus',()=>{if(!open){open=true;post('state',{activate:true});}});
 input.oninput=draft;
 mic.onclick=()=>window.Desk?.townMic?.();
 function openChat(indicator){close();window.Desk?.openRoomChat?.(indicator);}
 form.querySelector('[data-expand]').onclick=()=>openChat(false);
 mark.onclick=()=>openChat(true);
 // The canvas resolves actor hits after pointerup. Other launcher surfaces can
 // dismiss on click without cancelling a drag or stealing touches inside the form.
 document.addEventListener('click',event=>{
  if(!event.target.closest('#town-compose,#town-mark,#town-options,#scene'))close();
 },true);
 window.closeTown=close;window.townEvent=update;
 window.visualViewport?.addEventListener('resize',layout);
 window.visualViewport?.addEventListener('scroll',layout);
 form.hidden=document.hidden;
 controls();
 let pollTimer=0;
 function poll(){
  clearTimeout(pollTimer);
  if(!active||document.hidden)return;
  post('state');
  pollTimer=setTimeout(poll,roomBusy||pending?2200:5500);
 }
 poll();
 return {tap,anchor,close,speakPhrase,stopPhrase,
  mouth:t=>!active||covered?null:voice?voice.sample(t):answer&&!choicePoll?cues?.(t):null,
  refresh:()=>post('state',{activate:true}),get playing(){return !!answer;},get composing(){return open;},active(value){
  if(active===value)return;active=value;
  if(!value){
    voice=cues=null;
    clearTimeout(pollTimer);clearTimeout(timer);phrase=null;page='';answer=null;spoken=false;pending=null;
    choicePoll=null;choices.replaceChildren();
    document.querySelector('#speech [data-speaker="15"]')?.style.removeProperty('display');
    mic.classList.remove('listening');mic.setAttribute('aria-pressed','false');controls();
  }
  else poll();
  layout();
 }};
}
