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
 for(let i=1;i<20;i++)env.attachments.push({path:'test-'+i});
 assert.equal(env.draft('',[{path:'file.pdf'},{path:'file.pdf'}]),true);
 assert.equal(env.attachments.length,20);
 assert.equal(env.draft('Лишнее',[{path:'too-many.pdf'}]),false);
 env.threadSwitching=true;
 assert.equal(env.draft('Не тот чат'),false);
 assert.equal(input.value,'Уже написано\nИз браузера');
});

test('chat photos preserve parentheses and resolve angle-bracket or encoded links',()=>{
 const env={};
 vm.runInNewContext(source.slice(source.indexOf('function imagePathAllowed('),source.indexOf('function appendInline('))+
   source.slice(source.indexOf('function* chatPictures('),source.indexOf('function pictureButton(')),env);
 const text='[Документ](/sdcard/Documents/Codex/файл.pdf) и [Фото](</sdcard/Documents/Codex/тест (2).jpg>) и ![Ещё](sandbox:/sdcard/Documents/Codex/мой%20кадр.png)';
 assert.deepEqual([...env.chatPictures(text)].map(file=>file.path),
   ['/sdcard/Documents/Codex/тест (2).jpg','/sdcard/Documents/Codex/мой кадр.png']);
 assert.equal([...env.chatPictures('[Лишнее](/sdcard/Documents/Codex/../другое.jpg)')].length,0);
});

test('history shows one photo for a path and its matching localImage',()=>{
 const env={};
 vm.runInNewContext(source.slice(source.indexOf('function imagePathAllowed('),source.indexOf('function appendInline('))+
   source.slice(source.indexOf('function userHistoryText('),source.indexOf('function history(')),env);
 const path='/sdcard/Documents/Codex/город (1).png';
 const content=[{type:'text',text:'Где это?\n\nФайлы на телефоне:\n'+path},{type:'localImage',path}];
 assert.equal(env.userHistoryText(content),'Где это?\n![Фото]('+path+')');
});

test('only paired, game-generated instructions are removed when displaying chat history',async()=>{
 const {townMessage}=await import('../app/src/main/assets/home/town-chat.mjs');
 const token='00000000-0000-0000-0000-000000000001';
 const {text}=townMessage('Что делаешь?',token,{location:'Кафе',nearby:[{id:81,use:'sit'}]});
 const seen=[];
 const env={document:{createDocumentFragment:()=>({})},$:()=>({replaceChildren(){}}),scrollToLatest(){},message:t=>seen.push(t)};
 vm.runInNewContext(source.slice(source.indexOf('function userHistoryText('),source.indexOf('const missingThread=')),env);
 const items=[{type:'userMessage',content:[{type:'text',text}]},{type:'agentMessage',text:'Сижу. [town '+token+' 81 sit]'}];
 env.history({turns:[{items}]});
 assert.deepEqual(seen,['Что делаешь?','Сижу.']);
 const regular='Код [Дом Евы, игровой снимок] {"location":"Дом"}';
 assert.equal(env.userHistoryText([{type:'text',text:regular}]),regular);
 assert.equal(items[0].content[0].text,text);
});
