import assert from 'node:assert/strict';

// Only synthetic names and records. This suite is invoked on a new tab of the
// local fixture server. The UI, layout and form handlers are the shipped ones.
export const organizerFixture=String.raw`
(() => {
 const realFetch=window.fetch;
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const name='Работа с иллюстрациями';
 localStorage.setItem('eva-current-thread','old-empty');
 localStorage.setItem('eva-empty-thread','old-empty');
 localStorage.setItem('eva-work-thread-id','stale-work');
 localStorage.setItem('mira-model','codex');
 window.EvaApp={openHome(){},homeEnabled(){return true},incomingMaterials:()=>'[]',hasFilePermission:()=>false,filePermission(){}};
 window.testUI={
  sent:[],rejectDone:true,rejectNote:true,models:false,
  notes:[{id:'one',title:'Новая комната',text:'Тёплый свет от окна, стеллаж с книгами, плед на кресле.',updatedAt:'2026-03-16T19:00:00Z'}],
  tasks:[
   {id:'a',title:'Заказать материалы',done:false,due:'2026-03-16T20:45:45+05:00'},
   {id:'b',title:'Забрать материалы для печати',done:false,due:'2026-03-16T19:30:00+02:00'},
   {id:'c',title:'Зарядить планшет',done:false,due:null},
   {id:'d',title:'Проверить сборку',done:true,due:null}
  ]
 };
 const f=window.testUI;
 window.fetch=async (url,options={})=>{
  const post=options.method==='POST',input=post?JSON.parse(options.body||'{}'):{};
  if(url==='/rpc'){
   const {method,params}=input;
   if(method==='thread/list'){
    const rows=params.cursor?[['slow','Идеи для игры'],['old','Каталог']]:
      [['home','Комната Евы [Дом Евы, игровой снимок] {"location":"Дом"}'],['slow','Идеи для игры'],['art',name],
       ['stale-work','Закрытая сессия'],['shelf','Планы на пятницу'],['delivery','Заказы и доставка']];
    return json({result:{data:rows.map(([id,preview])=>({id,preview,status:{type:id==='slow'?'active':'idle'}})),
       nextCursor:params.cursor?null:'second'}});
   }
   if(method==='model/list'){
    const available=f.models;
    await sleep(90);
    if(available==='offline')return json({error:'Нет сети'},503);
    return json({result:{data:available?[{model:'sample',displayName:'Тестовая модель',isDefault:true,supportedReasoningEfforts:[]}]:[]}});
   }
   if(method==='thread/resume'||method==='thread/read'){
    const id=params.threadId;
    if(id==='old-empty'||id==='lost')return json({error:method==='thread/read'?'thread not loaded: '+id:'no rollout found for thread id '+id},400);
    if(id==='warming'&&!f.ready){
     if(method==='thread/read')f.ready=true;
     return json({error:'thread not loaded: '+id},400);
    }
    if(id==='slow')await sleep(330);
    return json({result:{thread:{id,turns:[]}}});
   }
  }
  if(url==='/ui/work-thread')return json({threadId:'real-work'});
  if(url==='/notes')return json({notes:f.notes});
  if(url==='/tasks')return json({tasks:f.tasks});
  if(/^\/(?:notes|tasks)\//.test(url)&&post){
   f.sent.push([url,input]);await sleep(120);
   if(url==='/tasks/update'&&f.rejectDone){f.rejectDone=false;return json({error:'Сбой обновления'},503)}
   if(url==='/tasks/edit'||url==='/tasks/update'){
    Object.assign(f.tasks.find(t=>t.id===input.id),input);return json({ok:true});
   }
   if(url==='/notes/save'){
    if(f.rejectNote){f.rejectNote=false;return json({error:'Сбой записи'},500)}
    f.notes.push({...input,id:'two',updatedAt:'2026-03-17T19:00:00Z'});return json({ok:true});
   }
  }
  if(url==='/limits')return json({fiveHour:null,week:{remaining:19,resetsAt:Math.round(Date.now()/1000)+3600},observedAt:Date.now()});
  if(url==='/backup/summary')return json({unlocked:!!f.backup,configured:true,copies:f.backup?[{label:'Чат',at:Date.now(),id:'sample'}]:undefined,count:4,previous:2,bytes:102400,latest:'2026-03-16T19:00:00Z'});
  if(url==='/backup/unlock'||url==='/backup/lock'){f.backup=url==='/backup/unlock';return json({unlocked:f.backup})}
  if(url==='/backup/recover'){f.selection=input.copies;return json({count:1,path:'fixture'})}
  if(url==='/backup/local')return json({ok:true});
  if(url==='/dot'){
   if(!['open','history'].includes(input.op))throw Error('Dot fixture is read-only');
   return json({session:'test-room',name:'Мой Dot',paused:false,older:null,rows:[{id:'one',author:'dot',text:'Привет!',at:Date.now()}]});
  }
  if(url==='/account')return json({ready:true,checked:true,authenticated:true});
  if(url==='/voice-settings'&&!post)return json({settings:{},sileroAvailable:true});
  return realFetch(url,options);
 };
})();
`;

export async function verifyOrganizer(page,site){
 const {evaluate:ev,until,press,shot,rpc}=page;
 const tap=selector=>press('document.querySelector('+JSON.stringify(selector)+')',selector);
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const size=async(width,height)=>{await rpc('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await wait(250)};
 await rpc('Page.navigate',{url:site.url+'/#synthetic'});
 await until("document.readyState==='complete' && typeof openThread==='function' && !localStorage.getItem('eva-current-thread')",'Cold blank thread left a stale pointer');
 assert.equal(await ev("$('thread-status').textContent"),'');
 await size(390,812);await tap('#header-toggle');
 await until("$('threads').childElementCount===6",'Recent chat list');
 await wait(300);await shot('chat-sidebar');
 assert.equal(await ev("document.querySelector('.thread-title').textContent"),'Комната Евы');
 await tap('#older-chats');
 await until("$('threads').childElementCount===7 && $('older-chats').hidden",'Cursor pagination did not deduplicate');
 await tap('#threads .thread-row:last-child .chat-more');
 await until("!!$('chat-options')?.open",'No chat settings dialog');
 await ev("document.querySelector('#chat-options input[type=text]').value='Утренний чай';document.querySelector('#chat-options input[type=checkbox]').checked=true");
 await shot('chat-options');await tap('#chat-options button[type=submit]');
 await until("document.querySelector('.thread-row.pinned .thread-title')?.textContent==='Утренний чай'",'Pin did not move to top');
 await ev('list()');
 await until("document.querySelector('.thread-row.pinned .thread')?.dataset.chatId==='old'",'Pin lost on page change');
 await tap('#threads .chat-more');
 await rpc('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await rpc('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await until("!$('chat-options') && !$('sidebar').hidden",'Escape dismissed two layers');
 await ev("openThread('warming')");
 assert(await ev("thread==='warming' && !$('thread-status').textContent"));
 await ev("openThread('slow');openThread('art')");
 await wait(450);assert.equal(await ev('thread'),'art');
 await ev("$('input').value='Черновик';$('input').dispatchEvent(new Event('input'));$('menu').click()");
 await until("document.querySelector('[data-chat-id=\"stale-work\"]') && !threadSwitching",'Work shortcut absent');
 await tap('[data-chat-id="stale-work"]');
 await until("thread==='real-work'",'Stale work alias was not resolved on server');
 await ev("openThread('art')");
 assert.equal(await ev("$('input').value"),'Черновик');
 await ev("$('menu').click();openThread('lost')");
 await until("$('thread-status').querySelector('button') && !threadSwitching",'Missing retry button');
 assert.equal(await ev("thread==='art' && $('input').value==='Черновик' && !$('thread-status').textContent.includes('thread not loaded')"),true);
 for(const [w,h] of [[320,640],[812,390],[390,812]]){
  await size(w,h);
  await ev("$('sidebar').scrollTop=0");
  if(w>h)await shot('chat-landscape');
  assert(await ev("$('sidebar').scrollWidth<=$('sidebar').clientWidth+1"),'Sidebar overflowed at '+w);
 }
 await ev("$('sidebar').hidden=true;$('tasks-open').click()");
 await until("$('tasks-list').querySelectorAll('.task-row').length===4",'Task cards');
 await wait(250);await shot('chat-tasks');
 assert.equal(await ev("document.querySelector('.task-edit span').textContent"),'Заказать материалы');
 await tap('.task-edit');
 await ev("$('task-title').value='Оформить заказ';$('task-form').requestSubmit();$('task-form').requestSubmit()");
 await until("!taskSaving && !taskEditing && testUI.tasks[0].title==='Оформить заказ'",'Task editor');
 assert.equal(await ev("testUI.sent.length===1 && testUI.sent[0][1].due"),'2026-03-16T20:45:45+05:00');
 await tap('.task-row input');
 await until("$('task-status').textContent==='Сбой обновления'",'Mutation error hidden');
 assert.equal(await ev("document.querySelector('.task-row input').checked"),false);
 await tap('.task-row input');
 await until("$('tasks-list').querySelectorAll('.task-row.done').length===2",'Retry did not complete task');
 await ev("window.evaChatBack();$('notes-open').click()");
 await until("!!document.querySelector('.note-edit')",'Notes list');
 await ev("$('notes-search').value='комната теплый';renderNotes()");
 assert.equal(await ev("document.querySelectorAll('.note-edit').length"),1);
 await wait(250);await shot('chat-notes');
 await tap('#notes-new');
 await ev("$('note-text').value='Новый текст';window.evaChatBack();$('notes-open').click();$('note-form').requestSubmit()");
 await until("$('note-status').textContent==='Сбой записи'",'Save error hidden');
 assert.equal(await ev("$('note-text').value"),'Новый текст');
 await ev("$('note-form').requestSubmit();$('note-form').requestSubmit()");
 await until("$('note-form').hidden && testUI.notes.length===2",'Note retry failed');
 assert.equal(await ev("testUI.sent.filter(([url])=>url==='/notes/save').length"),2);
 await ev("window.evaChatBack();$('voice-settings-open').click()");
 await wait(250);await shot('chat-voice');
 assert(await ev("document.querySelector('.silero-option').hidden"));
 assert(await ev("['voice-pitch','voice-rate'].every(id=>$(id).getBoundingClientRect().height>=48 && $(id).getAttribute('aria-label'))"));
 await ev("$('voice-select').value='silero-kseniya';$('voice-select').dispatchEvent(new Event('change'))");
 assert(await ev("!document.querySelector('.silero-option').hidden && $('voice-pitch').disabled"));
 await ev("$('voice-rate').value='1.3';$('voice-rate').dispatchEvent(new Event('input'))");
 assert.equal(await ev("$('voice-rate-value').textContent"),'1,3×');
 await ev("window.evaChatBack();$('models-open').click()");
 await until("!$('codex-retry').hidden && !modelsLoading",'Missing model list retry');
 await ev("testUI.models=true");
 await tap('#codex-retry');
 await until("$('codex-model').value==='sample' && $('codex-retry').hidden",'Models retry did not recover');
 await ev("testUI.models='offline';loadCodexModels()");
 assert(await ev("!$('codex-retry').hidden && $('codex-model').value==='sample' && !$('codex-model').disabled"));
 await ev("testUI.models=false;loadCodexModels()");
 assert(await ev("!$('codex-retry').hidden && $('codex-model').value==='sample'"));
 await ev("testUI.models=true;loadCodexModels();$('group-settings').open=true");
 await until("!modelsLoading && $('codex-retry').hidden",'Failed to reset catalog error');
 assert(await ev("[...document.querySelectorAll('#group-settings input[type=checkbox]')].every(e=>e.closest('label').getBoundingClientRect().height>=48)"));
 await ev("window.evaChatBack();$('account-open').click()");
 await until("!document.querySelector('.eva-account').hidden",'Account panel');
 await wait(200);await shot('chat-account');
 assert(await ev("(()=>{const r=document.querySelector('.eva-account').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1})()"),'Account partly outside screen');
 assert(await ev("window.evaChatBack() && document.querySelector('.eva-account').hidden"));
 await ev(`
  window.testInbox=[{id:'one',text:'Отрывок',files:[]}];window.reads=0;
  window.EvaApp.incomingMaterials=()=>{reads++;return JSON.stringify(testInbox)};
  window.EvaApp.dismissMaterial=id=>{testInbox=testInbox.filter(item=>item.id!==id)};
  window.evaRefreshMaterials();
  testInbox.push({id:'two',text:'Обложка',files:[{path:'/sdcard/Documents/Codex/example.png',name:'example.png',image:true}]});
  window.evaRefreshMaterials();
 `);
 assert(await ev("reads===2 && document.querySelectorAll('#material-panel article').length===2"));
 await tap('#material-panel article button');
 assert(await ev("$('input').value==='Черновик\\nОтрывок' && $('materials-open').textContent.includes('1')"));
 await ev("$('menu').click();$('chat-tools').open=true;refreshLimits()");
 await until("$('limits-content').querySelector('meter')?.value===19",'Limits meter');
 assert(await ev("$('limits-content').querySelectorAll('meter').length===1 && $('limits-content').textContent.includes('Нет данных')"));
 await ev("$('limits-card').scrollIntoView({block:'center'})");await wait(250);await shot('chat-limits');
 await ev("$('chat-backup-open').click()");
 await until("document.querySelector('.chat-backup-dialog input')?.required",'Locked backup panel');
 await wait(200);await shot('chat-backup');
 await ev("document.querySelector('.chat-backup-dialog input').value='fixture only';document.querySelector('.chat-backup-dialog form').requestSubmit()");
 await until("document.querySelector('.backup-lock')?.getClientRects().length && !document.querySelector('.backup-lock').disabled",'Unlock did not refresh controls');
 assert(await ev("document.querySelector('.chat-backup-dialog input').value===''"));
 await ev("document.querySelector('.backup-copy').value='sample'");
 await tap('.backup-recover');
 await until("testUI.selection?.[0]==='sample' && !document.querySelector('.backup-lock').disabled",'Backup selection');
 await tap('.backup-lock');
 await until("!testUI.backup && document.querySelector('.backup-lock').hidden",'Could not lock backup');
 await ev("window.evaChatBack();$('dot-open').click()");
 await until("$('dot-log').querySelector('.dot-message') && !$('dot-input').disabled",'Dot fixture');
 await ev("$('dot-input').value='Отдельный текст';$('dot-input').dispatchEvent(new Event('input'));window.evaChatBack()");
 await wait(180);await ev("$('dot-open').click()");
 await until("$('dot-input').value==='Отдельный текст'",'Dot draft not restored');
 assert(await ev("!$('input').value.includes('Отдельный текст')"));
 await ev('window.evaChatBack()');
 await ev(`$('tasks-open').click();$('task-title').value='На завтра';$('task-due').value='2027-01-03T17:35';
  $('task-title').dispatchEvent(new Event('input',{bubbles:true}));window.evaChatBack();
  $('notes-open').click();$('notes-new').click();$('note-text').value='Не потеряй меня';
  $('note-text').dispatchEvent(new Event('input',{bubbles:true}));`);
 const start=await ev('performance.timeOrigin');
 await rpc('Page.reload',{ignoreCache:true});
 await until(`performance.timeOrigin!==${start} && document.readyState==='complete' && typeof restoreNoteDraft==='function'`,'Reload');
 assert(await ev("$('task-title').value==='На завтра' && $('task-due').value==='2027-01-03T17:35' && !testUI.sent.length"));
 assert(await ev("!$('note-form').hidden && $('note-text').value==='Не потеряй меня' && !testUI.sent.length"));
 await ev("localStorage.setItem('eva-planner:task','{}');setTaskEditing(null);closeNoteEditor()");
 assert(await ev("localStorage.getItem('eva-planner:task')==='{}' && !localStorage.getItem('eva-planner:note')"));
 assert.deepEqual(page.errors,[]);
 console.log('Cold chat, work alias, paging, pins, interrupted navigation, drafts, organizer, speech and model retry passed.');
}
