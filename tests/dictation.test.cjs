const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const runtime = path.join(__dirname, '../runtime/codex-mobile');
const bridge = fs.readFileSync(path.join(runtime, 'native-voice.js'), 'utf8');
const chat = fs.readFileSync(path.join(runtime, 'app.js'), 'utf8');

function chatControls(window) {
  const mic = {};
  const input = {value: 'Черновик', dispatchEvent() {}};
  const page = vm.createContext({window, Event, $: id => ({mic, input})[id],
    document: {body: {classList: {contains: () => false}}},
    busy: false, conversation: false, refreshVoiceButton() {}, message: assert.fail});
  vm.runInContext(bridge, page);
  vm.runInContext(chat.slice(chat.indexOf('const SpeechRecognition='),chat.indexOf('let recognition=null')) +
    'let recognition=null;\n' + chat.slice(chat.indexOf('function speechInputError('),
    chat.indexOf('// Read only a completed answer')), page);
  return {mic, input};
}

test('the chat microphone prefers the app bridge, keeps the draft and can start again', () => {
  const calls = [];
  class Browser {constructor(){throw Error('wrong recognizer');}}
  const window = {SpeechRecognition: Browser, webkitSpeechRecognition: Browser,
    NativeVoice: {startRecognition(lang){calls.push(lang);}, stopRecognition(){calls.push('stop');}}};
  const {mic,input} = chatControls(window);
  mic.onclick();
  window.__nativeRecognitionResult('провер', false);
  assert.equal(input.value,'Черновик провер');
  window.__nativeRecognitionResult('проверка', true);
  mic.onclick();
  window.__nativeRecognitionFinish(null);
  window.__nativeRecognitionResult('поздно', true);
  assert.equal(input.value,'Черновик проверка');
  mic.onclick();
  assert.deepEqual(calls,['ru-RU','stop','ru-RU']);
});

test('the browser microphone works without an Android bridge', () => {
  let starts = 0;
  const {mic} = chatControls({webkitSpeechRecognition: class {start(){starts++;}}});
  mic.onclick();
  assert.equal(starts,1);
});
