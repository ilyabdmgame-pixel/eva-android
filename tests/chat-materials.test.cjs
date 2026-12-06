const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../runtime/codex-mobile/app.js'),'utf8');
test('switching chats restores the matching draft, attachment and reading position',()=>{
 const input={value:'Где мой билет?',dispatchEvent(){}};
 const box={scrollHeight:1000,clientHeight:250,scrollTop:300};
 const env={thread:'travel',attachments:[{path:'ticket.pdf'}],recoveredDraftId:'ticket',recoveredServerDraft:true,
  $:id=>id==='input'?input:box,document:{body:{classList:{contains:()=>false}}},
  Event:class{},renderAttachmentChips(){},requestAnimationFrame:fn=>fn()};
 vm.runInNewContext(source.slice(source.indexOf('const chatViews='),source.indexOf('async function openThread')),env);
 env.rememberChatView();env.thread='music';env.resumeChatView('music');
 assert.equal(input.value,'');assert.equal(env.attachments.length,0);
 input.value='Включи музыку';env.rememberChatView();env.thread='travel';box.scrollTop=0;env.resumeChatView('travel');
 assert.equal(input.value,'Где мой билет?');assert.equal(env.attachments[0].path,'ticket.pdf');
 assert.equal(env.recoveredDraftId,'ticket');assert.equal(box.scrollTop,300);
});

test('share inbox preserves an existing draft and never submits it',()=>{
 const input={value:'Уже написано',dispatchEvent(){},focus(){}};
 const env={threadSwitching:false,savingDraft:false,attachments:[],pendingUploads:new Map(),
  $:()=>input,Event:class{},renderAttachmentChips(){},close(){},message(){}};
 vm.runInNewContext(source.slice(source.indexOf(' function draft(text,files=[]){'),source.indexOf(' function incoming(){')),env);
 assert.equal(env.draft('Из браузера',[{path:'file.pdf'}]),true);
 assert.equal(input.value,'Уже написано\nИз браузера');
 assert.equal(env.attachments.length,1);
 env.threadSwitching=true;
 assert.equal(env.draft('Не тот чат'),false);
 assert.equal(input.value,'Уже написано\nИз браузера');
});
