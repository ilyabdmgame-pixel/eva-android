const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const create=require('../runtime/codex-mobile/town-chat'),petWork=require('../runtime/codex-mobile/pet-work');
test('indicator skips missing results, keeps cold chats and drops deleted targets',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'eva-town-results-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'cards.json');
 const cards=petWork(()=>{},root,file);
 for(const threadId of ['cold','missing']){
  cards.event({method:'turn/completed',params:{threadId,turn:{id:'result',status:'completed'}}});
 }
 let offline=true;
 const rpc=async(method,{threadId})=>{
  if(offline)throw Error('offline');
  if(method==='thread/read')throw Error('thread not loaded: '+threadId);
  assert.equal(method,'thread/resume');
  if(threadId==='missing')throw Error('no rollout found for thread id '+threadId);
  return {thread:{id:threadId}};
 };
 const town=create({root,cards,rpc,authenticated:()=>true});
 const open=()=>town.run({op:'open',indicator:true});
 await assert.rejects(open(),/offline/);
 assert.equal(cards.list().length,2);
 offline=false;
 assert.equal((await open()).id,'cold');
 assert.deepEqual(petWork(()=>{},root,file).list().map(c=>c.thread),['cold']);
 town.forgetThread('cold');
 assert.equal((await town.run({op:'destination'})).id,null);
 assert.equal((await town.run({op:'state'})).status,'idle');
 assert.deepEqual(petWork(()=>{},root,file).list(),[]);
});
test('a failed room navigation runs once, and a late response cannot override a manual switch',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../runtime/codex-mobile/app.js'),'utf8');
 const opened=[];
 const env={window:{addEventListener(){}},document:{addEventListener(){}},canLeaveChat:()=>true,
  thread:'current',threadSwitchSequence:0,setInterval(fn){env.tick=fn},
  openThread:async id=>{opened.push(id)},api:async()=>({id:'missing'})};
 require('node:vm').runInNewContext(source.slice(source.indexOf('let townOpening='),source.indexOf('// Chat materials')),env);
 env.window.evaOpenRoomChat(true);
 await new Promise(resolve=>setImmediate(resolve));
 await env.tick();
 assert.deepEqual(opened,['missing']);
 env.window.evaOpenRoomChat(true);
 env.threadSwitchSequence++;
 await new Promise(resolve=>setImmediate(resolve));
 await env.tick();
 assert.deepEqual(opened,['missing']);
});
test('one desktop conversation, work, question, completion, voice and retry',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'eva-town-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const cards=petWork(()=>{},root),calls=[];
 const rpc=async(method,params)=>{if(method==='model/list')return {data:[]};calls.push([method,params]);return method==='turn/start'?{turn:{id:'turn-1'}}:{thread:{id:'desktop'}}};
 const town=create({root,cards,rpc,authenticated:()=>true}),run=town.run;
 const event=m=>{cards.event(m);town.event(m)};
 assert.equal((await run({op:'state'})).status,'idle');
 const request={op:'send',id:'test-retry-1',text:'тест'};
 assert.equal((await run(request)).status,'working');
 await run(request);assert.equal(calls.length,2);assert.equal(calls[1][1].sandboxPolicy.type,'readOnly');
 assert.equal(calls[1][1].spoken,false);
 await assert.rejects(run({...request,id:'test-other-1'}));
 const params={threadId:'desktop',turnId:'turn-1'};
 event({id:7,method:'item/tool/requestUserInput',params});assert.equal((await run({op:'state'})).status,'question');
 await run({op:'open',indicator:true});assert.equal((await run({op:'destination'})).id,'desktop');
 await run({op:'opened',id:'desktop'});assert.equal(cards.list().length,1);cards.answered(7);
 event({method:'item/completed',params:{...params,item:{type:'agentMessage',text:'готово'}}});
 event({method:'turn/completed',params:{...params,turn:{id:'turn-1',status:'completed'}}});
 const result=await run({op:'state'});assert.equal(result.status,'done');assert.equal(result.answer.text,'готово');assert.equal(result.voice,false);
 await run({op:'voice',enabled:true});assert.equal((await run({op:'state'})).voice,true);
 await run({op:'voice',enabled:false});fs.writeFileSync(path.join(root,'voice-settings.json'),JSON.stringify({voiceOutput:'1',voiceName:'silero-kseniya'}));
 const restored=create({root,cards,rpc,authenticated:()=>true});assert.equal((await restored.run({op:'state'})).voice,true);
 assert.equal((await restored.run({op:'read',id:'stale'})).status,'done');assert.equal((await restored.run({op:'read',id:'turn-1'})).status,'idle');
 await restored.run({op:'open'});assert.equal(calls.at(-1)[0],'thread/resume');
 await restored.run({...request,id:'test-voice-1'});assert.equal(calls.at(-1)[1].spoken,true);
});
test('a direct follow-up stays yellow until the next turn, including after reading',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'eva-town-q-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const town=create({root,cards:petWork(()=>{},root),authenticated:()=>true,rpc:async()=>({thread:{id:'room'}})});
 await town.run({op:'open'});
 const params={threadId:'room',turnId:'t1'};
 town.event({method:'item/completed',params:{...params,item:{type:'agentMessage',text:'Какую папку открыть?'}}});
 town.event({method:'turn/completed',params:{...params,turn:{id:'t1',status:'completed'}}});
 assert.equal((await town.run({op:'read',id:'t1'})).status,'question');
 town.event({method:'turn/started',params:{threadId:'room',turn:{id:'t2'}}});assert.equal((await town.run({op:'state'})).status,'working');
});
test('desktop selects per task, retains context after restart, and respects access and manual mode',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'eva-town-routing-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'voice-settings.json');
 const main='gpt-6.3-astra',luna='gpt-6-luna',sol='gpt-6.2-sol';
 const save=(auto='1',effort='persistent')=>fs.writeFileSync(file,JSON.stringify({
  'eva-codex-model':main,'eva-main-effort':effort,'eva-auto-model':auto,voiceOutput:'1'
 }));
 const data=[main,luna,sol].map(model=>({model,defaultReasoningEffort:'medium',
  supportedReasoningEfforts:['low','medium','high','xhigh','persistent'].map(reasoningEffort=>({reasoningEffort}))}));
 const calls=[],turns=[];
 let offline=false,fail=false;
 const rpc=async(method,params)=>{
  if(method==='model/list'){if(offline)throw Error('offline');return {data}}
  if(method==='thread/start'||method==='thread/resume')return {thread:{id:'room',turns}};
  assert.equal(method,'turn/start');
  if(fail){fail=false;throw Error('thread not loaded')}
  calls.push(params);
  const turn={id:'mock-turn-'+calls.length,items:[{type:'userMessage',content:params.input}]};
  turns.push(turn);return {turn};
 };
 const init=()=>create({root,cards:petWork(()=>{},root),rpc,authenticated:()=>true});
 let town=init();
 const send=async(text,model,effort)=>{
  const id='send-room-'+calls.length;
  const before=calls.length;
  await town.run({op:'send',id,text});
  const p=calls.at(-1), turn=turns.at(-1);
  assert.deepEqual([p.model,p.effort,p.serviceTierForTurn,p.approvalPolicy,p.sandboxPolicy.type,p.spoken],
   [model,effort,'default','on-request','readOnly',true]);
  assert.equal(p.input[0].text,text);
  town.event({method:'turn/completed',params:{threadId:'room',turn:{id:turn.id,status:'completed'}}});
  await town.run({op:'send',id,text});
  assert.equal(calls.length,before+1);
 };
 save();
 await send('Привет',luna,'low');
 await send('Найди прогноз погоды',luna,'medium');
 await send('Составь план поездки',sol,'medium');
 await send('Проверь код',main,'high');
 await send('Проверь код и исправь ошибку',main,'xhigh');
 await send('Переделай весь сайт с нуля',main,'persistent');
 await send('Ты тут?',luna,'low');
 town=init();
 await send('Продолжай',main,'persistent');
 fail=true;await send('Доделай',main,'persistent');
 save('0');await send('Привет',main,'persistent');
 save('0','max');await send('Привет',main,'medium');
 save('1','high');await send('Проверь и исправь код',main,'high');
 offline=true;await send('Привет',main,'high');
});
