'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {createWorkOpener}=require('../runtime/codex-mobile/work-thread');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eva-organizer-'));
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
process.env.CODEX_TASKS_FILE=path.join(dir,'tasks.json');
process.env.EVA_NOTES_FILE=path.join(dir,'notes.json');
const tasks=require('../runtime/codex-mobile/tasks'),notes=require('../runtime/codex-mobile/notes');
test('changing a schedule keeps id, creation time, status and unrelated tasks',()=>{
 const original=tasks.create({title:'Чай',due:'2026-03-16T17:10:50+05:00'});
 const other=tasks.create({title:'Музыка'});
 tasks.change(original.id,true);
 const edited=tasks.edit({id:original.id,original,title:'Чай с лимоном',due:'2026-03-18T18:44:00Z'});
 assert.deepEqual(edited,{...original,done:true,title:'Чай с лимоном',due:'2026-03-18T18:44:00Z'});
 assert.throws(()=>tasks.edit({...original,original}),/уже изменилась/);
 assert.deepEqual(tasks.list(),[edited,other]);
 assert.equal(tasks.edit({id:edited.id,title:'Новое название'}).due,edited.due);
 assert.equal(tasks.edit({...edited,due:null}).due,null);
});
test('invalid input, stale deletes and malformed dates never erase a task',()=>{
 const original=tasks.list()[0];
 for(const due of ['2025-02-29T13:02:11Z','2026-12-01T24:00:00Z','2026-12-31T12:10',true]){
  assert.throws(()=>tasks.edit({...original,due}),/Дата|дату/);
 }
 assert.throws(()=>tasks.edit({...original,title:'  '}),/Название/);
 assert.deepEqual(tasks.list()[0],original);
 tasks.remove(original.id);
 assert.throws(()=>tasks.edit(original),/не найдена/);
});
test('a stale note editor cannot overwrite another saved version',()=>{
 const original=notes.put({title:'Заголовок',text:'Исходный текст'});
 assert.throws(()=>notes.put({...original,text:'Потерянная версия',expectedUpdate:'1999-01-01T00:00:00Z'}),/уже изменилась/);
 assert.deepEqual(notes.list(),[original]);
 assert.equal(notes.put({...original,text:'Готово',expectedUpdate:original.updatedAt}).text,'Готово');
});
const file=path.join(dir,'work-thread.json');
function saved(){return JSON.parse(fs.readFileSync(file,'utf8'))}
function setup(rpc){
 fs.writeFileSync(file,JSON.stringify({id:'old'}));
 return createWorkOpener(rpc,dir,()=>dir);
}
test('a cold work thread is resumed once when two WebViews open it together',async()=>{
 const calls=[];
 const open=setup(async(method,params)=>{
  calls.push(method);assert.equal(params.threadId,'old');
  if(method==='thread/read')throw Error('thread not loaded: old');
  return {thread:{id:'old',cwd:dir}};
 });
 assert.deepEqual(await Promise.all([open(),open()]),['old','old']);
 assert.deepEqual(calls,['thread/read','thread/resume']);
 assert.deepEqual(saved(),{id:'old'});
});
test('new work thread only after missing read and missing rollout, keep previous id',async()=>{
 const calls=[];
 const open=setup(async method=>{
  calls.push(method);
  if(method==='thread/read')throw Error('thread not loaded: old');
  if(method==='thread/resume')throw Error('no rollout found for thread id old');
  return {thread:{id:'new',cwd:dir}};
 });
 assert.equal(await open(),'new');
 assert.deepEqual(calls,['thread/read','thread/resume','thread/start']);
 assert.deepEqual(saved(),{id:'new',previousThreads:['old']});
});
test('never replace a work chat on timeout, ID mismatch or incomplete metadata',async()=>{
 for(const failure of [Error('timeout'),{}, {thread:{cwd:dir,id:'other'}},{thread:{cwd:'elsewhere',id:'old'}}]){
  const calls=[];
  const open=setup(async method=>{
   calls.push(method);
   if(method==='thread/read')throw Error('thread not loaded: old');
   if(failure instanceof Error)throw failure;
   return failure;
  });
  await assert.rejects(open());
  assert.deepEqual(calls,['thread/read','thread/resume']);
  assert.deepEqual(saved(),{id:'old'});
 }
});

test('active turn reconciliation skips history, terminal state carries all messages and the actual failure',()=>{
 const {mobileThreadView}=require('../runtime/codex-mobile/mobile-history');
 const turns=Array.from({length:285},(_,i)=>({id:String(i),status:'completed',items:[
  {type:'userMessage',content:[{type:'text',text:'Input '+i}]},
  {type:'commandExecution',aggregatedOutput:'x'.repeat(4096)},
  {type:'agentMessage',text:'Answer '+i}
 ]}));
 const source={thread:{id:'sample',turns}},last=turns.at(-1);
 last.status='inProgress';
 const active=mobileThreadView(source,last.id);
 assert.deepEqual(active.thread.turns,[{id:last.id,status:'inProgress',items:[]}]);
 assert(JSON.stringify(active).length<120);
 assert.equal(mobileThreadView(source,'previous').thread.turns.length,285);
 last.status='failed';last.error={message:'offline',diagnostics:'hidden'};
 const result=mobileThreadView(source,last.id).thread.turns;
 assert.deepEqual(result.at(-1).error,{message:'offline'});
 assert.equal(result.length,turns.length);
 assert.deepEqual(result.at(-1).items,[last.items[0],last.items[2]]);
 assert.equal(last.items.length,3);
});
