const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/eva-pet/ui.js'),'utf8');

function overlay(){
 const nodes=[];
 class Element extends EventTarget {
  constructor(){super();nodes.push(this);this.value='';this.dataset={};this.classList={contains:()=>false,toggle(){}};}
  setAttribute(k,v){this[k]=v;} getAttribute(k){return this[k];}
  append(){} after(){} prepend(){} focus(){}
  requestSubmit(){this.sent=this.dispatchEvent(new Event('submit',{cancelable:true}));}
 }
 const byId=id=>nodes.find(n=>n.id===id);
 for(const id of ['form','input','mic','send','status','messages'])new Element().id=id;
 const environment={window:{},document:{head:new Element(),body:new Element(),getElementById:byId,
  createElement:()=>new Element(),createComment:()=>new Element(),querySelectorAll:()=>[]},Event,uiIcon:()=>'',matchMedia:()=>({matches:true}),
  threadSwitching:false,savingDraft:false,pendingUploads:new Set(),attachments:[],busy:false,modelProvider:'codex',
  renderAttachmentChips(){},errors:[],localStorage:{getItem(){},setItem(){},removeItem(){}},
  MutationObserver:class{observe(){}},queueMicrotask,
  EvaApp:{screenTaskEnabled:()=>true,screenTaskMaterial:()=>JSON.stringify({path:'/sample.jpg',app:'sample'}),petComposerDetails(){},enableScreenTask(){}}};
 environment.message=m=>environment.errors.push(m);
 vm.runInNewContext(source,environment);
 environment.window.evaPetComposer(true,true);
 return {byId,environment,click:text=>nodes.find(n=>n.textContent===text).dispatchEvent(new Event('click'))};
}
test('summary uses the invocation screen; a sample waits for the element description',()=>{
 const {byId,environment,click}=overlay();
 click('В образцы');assert.match(byId('input').value,/Элемент/);assert.equal(byId('form').sent,undefined);
 byId('input').value='';click('Выжимка');assert.equal(byId('form').sent,true);
 assert.equal(environment.attachments[0].path,'/sample.jpg');assert.equal(environment.attachments.length,1);
});
test('unavailable screen leaves the task editable and permits explicit text-only submission',()=>{
 const {byId,environment,click}=overlay();
 environment.EvaApp.screenTaskMaterial=()=>'{"error":"Недоступно"}';
 click('Разбор');assert.equal(byId('form').sent,false);assert.equal(environment.attachments.length,0);
 assert.match(byId('input').value,/Разбери/);click('С экраном');byId('form').requestSubmit();assert.equal(byId('form').sent,true);
});

test('quick actions close after selection and Back returns focus to their trigger',()=>{
 const {byId,environment,click}=overlay();
 const actions=byId('eva-screen-actions');
 assert.equal(actions.hidden,true);
 click('Действия');assert.equal(actions.hidden,false);
 assert.equal(environment.window.evaDismissQuickActions(),true);
 assert.equal(actions.hidden,true);
 assert.equal(environment.window.evaDismissQuickActions(),false);
 click('Действия');click('Разбор');assert.equal(actions.hidden,true);
});
