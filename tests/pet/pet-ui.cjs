const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.events = new Map();
    this.value = '';
    const classes = new Set();
    this.classList = { toggle: (name, on) => on ? classes.add(name) : classes.delete(name), contains: name => classes.has(name) };
  }
  get parentNode() { return this.parent; }
  insertBefore(child, reference) {
    if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1);
    const index = reference ? this.children.indexOf(reference) : this.children.length;
    assert.notEqual(index, -1);
    this.children.splice(index, 0, child);
    child.parent = this;
  }
  before(child) { this.parent.insertBefore(child, this); }
  append(...children) { for (const child of children) this.insertBefore(child, null); }
  prepend(child) { this.children.unshift(child); child.parent=this; }
  after(child) { this.parent.children.splice(this.parent.children.indexOf(this)+1,0,child); child.parent=this.parent; }
  insertAdjacentElement(position, child) {
    assert.equal(position, 'afterend');
    this.inserted = child;
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name]; }
  addEventListener(type, listener) { this.events.set(type, [...(this.events.get(type)||[]), listener]); }
  dispatchEvent(event) { for(const listener of this.events.get(event.type)||[])listener(event); }
  click() { this.dispatchEvent({ type: 'click' }); }
}

const body = new Element('body');
const head = new Element('head');
const settings = new Element('button');
const input = new Element('textarea');
input.placeholder='Сообщение Еве…';
const mic = new Element('button');
const form = new Element('form');
const toolbar = new Element('header'), narration = new Element('button'), neighbor = new Element('button');
toolbar.append(narration, neighbor);
const ids = new Map([['voice-output', narration], ['voice-settings-open', settings], ['form', form], ['mic', mic], ['input', input]]);
const saved = new Map([['eva-current-thread', 'test-thread']]);
const localStorage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) };
const calls = [];
const document = {
  body, head,
  getElementById: id => ids.get(id) || body.children.find(child => child.id === id),
  createComment: () => new Element('#comment'),
  createElement: name => new Element(name)
};
const EvaApp = Object.fromEntries(
  ['petSettings', 'petAppProfile', 'petMap', 'expandPetChat', 'closePetChat', 'petComposerDetails','minimizeChat'].map(action => [action, () => calls.push(action)])
);
const script = fs.readFileSync(path.join(__dirname, '../../app/src/main/assets/eva-pet/ui.js'), 'utf8');
const window = {};
const globals = { document, EvaApp, window, localStorage, Event, queueMicrotask, MutationObserver:class{observe(){}},
  matchMedia: () => ({ matches:false }),
  uiIcon: icon => '<svg aria-hidden="true" data-icon="'+icon+'"></svg>' };
vm.runInNewContext(script, globals);
vm.runInNewContext(script, globals);
assert.equal(head.children.length, 2);
assert.deepEqual(body.children.map(node=>node.id), ['eva-pet-header','eva-screen-actions','eva-minimize-chat']);
document.getElementById('eva-minimize-chat').click();
assert.equal(head.children[0].href, '/eva-pet-ui.css');
assert.equal(head.children[1].href, '/eva-composer.css');
assert.equal(settings.inserted.id, 'eva-pet-controls');
settings.inserted.click();
const [presence, title, ...buttons] = body.children[0].children;
assert.equal(presence.attributes['aria-hidden'], 'true');
assert.equal(presence.children.length, 3);
window.evaMiniPresence('listening');
assert.equal(presence.dataset.state, 'listening');
const control = label => buttons.find(button => button.attributes['aria-label'] === label);
const expand = form.children[0], close = control('Закрыть мини-чат');
const profile = control('Поведение в приложении');
assert(profile);
profile.click();
const map = control('Покажи, что видишь');
assert(map);
map.click();
assert.equal(title.textContent, 'Ева');
assert.equal(expand.attributes['aria-label'], 'Развернуть чат');
assert.equal(close.attributes['aria-label'], 'Закрыть мини-чат');
expand.click();
close.click();
const miniHeader = document.getElementById('eva-pet-header');
for (let i = 0; i < 2; i++) {
  window.evaPetComposer(false, true);
  assert.equal(input.placeholder,'Напиши…');
  assert.equal(narration.parentNode, miniHeader);
  assert.equal(miniHeader.children.indexOf(narration), miniHeader.children.indexOf(close) - 1);
  window.evaPetComposer(false, false);
  assert.equal(input.placeholder,'Сообщение Еве…');
  assert.equal(narration.parentNode, toolbar);
  assert.deepEqual(toolbar.children.filter(n => n.tagName === 'button'), [narration, neighbor]);
}
window.evaPetComposer(true, true);
assert.equal(narration.parentNode, toolbar);
assert(form.classList.contains('eva-composer') && !expand.hidden);
input.value = 'Черновик';
input.dispatchEvent(new Event('input'));
window.evaPetComposer(false, false);
assert(!form.classList.contains('eva-composer') && expand.hidden);
input.value = '';
window.evaPetComposer(true, true);
assert.equal(input.value, 'Черновик');
mic.click();
form.dispatchEvent(new Event('submit'));
assert.deepEqual(calls, ['minimizeChat','petSettings', 'petAppProfile', 'petMap', 'expandPetChat', 'closePetChat',
  'petComposerDetails', 'petComposerDetails']);
const manual={path:'/manual.jpg',image:true};
const errors=[];
Object.assign(globals,{threadSwitching:false,savingDraft:false,pendingUploads:new Set(),attachments:[manual],
  modelProvider:'codex',renderAttachmentChips(){},message:msg=>errors.push(msg)});
document.querySelectorAll=()=>[];
const toggle=document.getElementById('eva-screen-actions').children[0];
EvaApp.enableScreenTask=()=>{};
toggle.click();
for(const bad of ['{','null','{"path":true}']){
  EvaApp.screenTaskMaterial=()=>bad;
  const submit=new Event('submit',{cancelable:true});
  form.dispatchEvent(submit);
  assert(submit.defaultPrevented);
  assert.deepEqual(globals.attachments,[manual]);
}
assert.equal(errors.length,3);
for(const path of ['/first.jpg','/second.jpg']){
  EvaApp.screenTaskMaterial=()=>JSON.stringify({path});
  form.dispatchEvent(new Event('submit'));
  assert.deepEqual(globals.attachments.map(f=>f.path),['/manual.jpg',path]);
}
const priorDraft=globals.attachments.slice();
globals.attachments=[manual];
EvaApp.screenTaskMaterial=()=>JSON.stringify({path:'/third.jpg'});
form.dispatchEvent(new Event('submit'));
toggle.click();
assert.deepEqual(globals.attachments,[manual],'turning off screen sharing preserves only manual files');
globals.attachments=priorDraft;
form.dispatchEvent(new Event('submit'));
assert.deepEqual(globals.attachments,[manual],'a restored chat cannot resend its old automatic screen');
const css = fs.readFileSync(path.join(__dirname, '../../app/src/main/assets/eva-pet/ui.css'), 'utf8');
const formRule = css.match(/body\.eva-pet-chat #form\s*\{([^}]*)\}/);
assert(formRule && !/display:\s*none/i.test(formRule[1]));
const home = fs.readFileSync(path.join(__dirname, '../../app/src/main/assets/home/index.html'), 'utf8');
assert(home.includes('href="composer.css"') && home.includes('id="town-compose" class="eva-composer"'));
const {parse} = require('../../runtime/codex-mobile/question-options');
assert.deepEqual(parse('Сначала уточню.\nКак оформить?\n\n1. **Список**\n2. Таблица'),
  {question: 'Как оформить?', options: ['Список', 'Таблица'], text: 'Сначала уточню.'});
assert.deepEqual(parse('```eva-poll\n{"question":"Где?","options":["Дома","В парке"]}\n```').options,
  ['Дома', 'В парке']);
assert.deepEqual(parse('**Выбери вариант:**\n\n**1.** Дома\n\n**2.** В парке').options, ['Дома', 'В парке']);
assert.deepEqual(parse('Куда?\nВарианты ответа:\n— В парк\n— Домой').options, ['В парк', 'Домой']);
assert.deepEqual(parse('```eva-poll\r\n{"question":"Где?","options":["Тут","Там"]}\r\n```').options, ['Тут', 'Там']);
assert.equal(parse('Порядок действий:\n1. Открыть\n2. Проверить'), null);
assert.equal(parse('Как оформить?\n1. Единственный способ'), null);
console.log('Pet UI: settings, CSP-compatible stylesheet, accessible controls and bridge actions OK');
