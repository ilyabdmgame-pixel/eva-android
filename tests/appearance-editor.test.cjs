const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('close saves edited style, preserves edits on failure and does not clear an untouched profile', async()=>{
 const nodes=new Map();
 function element(id){
  if(!nodes.has(id)){
   const node=new EventTarget();
   Object.assign(node,{value:'',hidden:id==='frame-controls',open:false,close(){this.open=false;},showModal(){this.open=true;}});
   nodes.set(id,node);
  }
  return nodes.get(id);
 }
 let saved='old',fail=false,writes=0;
 const document=new EventTarget();
 Object.assign(document,{getElementById:element,documentElement:{dataset:{evaCustomPortrait:'0'}}});
 const preferences=new Map([['eva-expressions','face']]);
 const localStorage={getItem:k=>preferences.get(k),setItem:(k,v)=>preferences.set(k,v)};
 const context={window:{},document,localStorage,location:{hash:''},fetch:async(url,options)=>{
  if(options.method==='POST'){
   writes++;
   if(fail)return {ok:false,json:async()=>({error:'offline'})};
   saved=JSON.parse(options.body).style.trim();
  }
  return {ok:true,json:async()=>({style:saved,portraitVersion:''})};
 }};
 vm.runInNewContext(fs.readFileSync(require.resolve('../runtime/codex-mobile/appearance-ui.js'),'utf8'),context);
 const expressions=element('expression-mode');
 assert.equal(expressions.value,'face');
 expressions.value='off';expressions.onchange();
 assert.equal(preferences.get('eva-expressions'),'off');
 await context.window.EvaAppearance.refresh();
 const dialog=element('appearance-settings'),field=element('appearance-style'),close=element('appearance-close');
 await close.onclick();assert.equal(writes,0);dialog.showModal();
 field.value='updated';field.dispatchEvent(new Event('input'));
 await context.window.EvaAppearance.refresh();assert.equal(field.value,'updated');
 fail=true;await close.onclick();assert.ok(dialog.open);assert.equal(saved,'old');
 fail=false;await close.onclick();assert.equal(saved,'updated');assert.equal(dialog.open,false);
});
