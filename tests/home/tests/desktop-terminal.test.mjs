import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../../../app/src/main/assets/home/desktop-terminal.js',import.meta.url),'utf8');

function desktop(){
  const nodes=new Map(), listeners={}, timers=new Map(), queue=[], commands=[], output=[];
  let session=0, running=false, nextId=0, title;
  function $(id){
    if(nodes.has(id))return nodes.get(id);
    const flags=new Set(), el={
      hidden:false,clientWidth:320,clientHeight:100,children:[],
      classList:{contains:k=>flags.has(k),toggle:(k,on)=>on?flags.add(k):flags.delete(k)},
      append(item){this.children.push(item)},setAttribute(k,v){this[k]=v},
      addEventListener(k,fn){this[k]=fn},querySelector:selector=>$(selector)
    };
    nodes.set(id,el);return el;
  }
  class Terminal{
    rows=5;cols=32;
    element={querySelector:()=>({clientWidth:this.cols*8,clientHeight:this.rows*16})};
    open(){} blur(){} focus(){} onData(){} onTitleChange(fn){title=fn}
    resize(cols,rows){this.rows=rows;this.cols=cols}
    write(bytes){output.push(Buffer.from(bytes).toString())}
  }
  const Desk={
    terminalStart(){if(!running){running=true;session++}},
    terminalRead(){return btoa(queue.shift()||'')},
    terminalWrite(bytes){commands.push(bytes)},terminalResize(){}
  };
  const window={}, document={hidden:false,addEventListener(k,fn){listeners[k]=fn}};
  runInNewContext(source,{
    $, Terminal, Desk, document, window, atob, EvaIcons:{html:k=>k},
    ResizeObserver:class{observe(){}},btn:(text,_,click)=>({text,click}),
    requestAnimationFrame:fn=>fn(),clearTimeout:id=>timers.delete(id),
    setTimeout(fn){timers.set(++nextId,fn);return nextId}
  });
  return {$,window,queue,commands,output,title,timers,session:()=>session,exit(){running=false},
    visible(value){document.hidden=!value;listeners.visibilitychange()},
    poll(){assert.equal(timers.size,1);[...timers.values()][0]()}};
}

test('repeated taps keep a live shell and a tap after exit opens a new one',()=>{
  const d=desktop(), display=d.$('linux-display');
  assert.equal(d.session(),1);
  display.pointerdown();display.pointerdown();
  assert.equal(d.session(),1);
  d.exit();display.pointerdown();assert.equal(d.session(),2);
  assert.equal(d.timers.size,1);
  d.title('  ~/work  ');assert.equal(d.$('.terminal-title b').textContent,'Linux · ~/work');
});

test('folded terminal drains output, and a hidden document suspends polling',()=>{
  const d=desktop(), fold=d.$('linux-fold');
  fold.onclick();assert.equal(d.$('linux-display').hidden,true);
  d.queue.push('first','second');d.poll();d.poll();
  assert.deepEqual(d.output,['first','second']);
  d.visible(false);assert.equal(d.timers.size,0);
  d.queue.push('resumed');d.visible(true);
  assert.equal(d.output.at(-1),'resumed');
  assert.equal(d.session(),1);
  fold.onclick();assert.equal(d.$('linux-display').hidden,false);
  assert.equal(d.timers.size,1);
});

test('expansion from a folded terminal restores input, keys and Back',()=>{
  const d=desktop(), fold=d.$('linux-fold');
  fold.onclick();d.$('linux-expand').onclick();
  assert.equal(d.$('linux-display').hidden,false);
  assert.equal(fold.disabled,true);
  const keys=d.$('linux-keys');assert.equal(keys.hidden,false);
  keys.children.find(k=>k.text==='Ctrl+C').click();assert.deepEqual(d.commands,['\x03']);
  assert.equal(d.window.closeDesktopTerminal(),true);
  assert.equal(d.window.closeDesktopTerminal(),false);
  assert.equal(fold.disabled,false);assert.equal(keys.hidden,true);
});
