const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../runtime/codex-mobile/app.js'), 'utf8');
const fadeStops = vm.runInNewContext(
  source.slice(source.indexOf('function chatFadeStops('), source.indexOf('function bindChatFade(')) + '\nchatFadeStops'
);

test('the face and neck stay clear and the fade leaves space to read in a smaller window', () => {
  const chat = {top: 0, height: 720};
  const portrait = {top: 20, height: 750};
  const normal = fadeStops(chat, portrait);
  assert.equal(normal.start, 395);
  assert.ok(normal.end > normal.start + 60);
  const compact = fadeStops({top: 0, height: 220}, {top: 0, height: 270});
  assert.ok(compact.end <= 132);
  assert.ok(compact.start >= 90 && compact.end > compact.start);
  assert.equal(fadeStops({top: 0, height: 70}, portrait).end, 0);
});

test('a chat opened before appearance resolves updates its mask without a resize or another message',()=>{
  const document=new EventTarget();
  const classes=new Set();
  document.body={matches:selector=>selector.split(',').some(name=>classes.has(name))};
  const frames=[],properties=new Map();
  let stock=false,taps=0,intercept,mask='linear-gradient(...)';
  const viewport={
    clientHeight:720,getBoundingClientRect:()=>({top:0,height:720}),
    addEventListener:(name,fn,capture)=>{if(name==='click'&&capture)intercept=fn;},
    style:{setProperty:(name,value)=>properties.set(name,value)},
    toggleAttribute:(name,value)=>properties.set(name,value)
  };
  const messages={querySelector:s=>s==='.message',clientHeight:720,scrollHeight:720,scrollTop:0,scrollTo(){}};
  const figure={getBoundingClientRect:()=>({top:20,width:420,height:750}),click:()=>taps++};
  const noopObserver=class{observe(){}};
  vm.runInNewContext(source.slice(source.indexOf('function bindChatFade('),source.indexOf('\nbindChatFade();'))+'\nbindChatFade();',{
    document,chatFadeStops:fadeStops,avatarStage:{querySelector:()=>figure,
      getBoundingClientRect:()=>({top:0,width:420,height:850})},
    $:id=>id==='messages-viewport'?viewport:messages,
    window:{getSelection:()=>null},getComputedStyle:()=>({maskImage:mask}),
    ResizeObserver:noopObserver,MutationObserver:noopObserver,
    requestAnimationFrame:fn=>frames.push(fn),mouthVisible:()=>stock
  });
  function check(expected){
    assert.equal(frames.length,1);
    frames.shift()();
    assert.equal(properties.get('data-chat-fade'),expected);
  }
  check(false);
  stock=true;document.dispatchEvent(new Event('eva-personal-portrait'));check(true);
  assert.equal(properties.get('--chat-fade-start'),'395px');
  function click(clientY,detail=1){
    let stopped=false,prevented=false;
    intercept({clientY,detail,button:0,target:{closest:()=>true},
      stopPropagation(){stopped=true},preventDefault(){prevented=true}});
    assert.equal(stopped,prevented);
    return stopped;
  }
  assert.equal(click(394),true);
  assert.equal(click(395),false);
  assert.equal(click(50,0),false);
  mask='none';assert.equal(click(80),false);assert.equal(taps,1);
  stock=false;classes.add('.eva-model-portrait');document.dispatchEvent(new Event('eva-model-portrait'));check(true);
  assert.equal(properties.get('--chat-fade-start'),'425px');
  classes.clear();classes.add('.eva-custom-portrait');document.dispatchEvent(new Event('eva-personal-portrait'));check(true);
  classes.add('.keyboard-open');document.dispatchEvent(new Event('eva-personal-portrait'));check(false);
  classes.clear();
  stock=true;document.dispatchEvent(new Event('eva-model-portrait'));check(true);
});
