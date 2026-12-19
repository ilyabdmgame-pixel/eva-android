import test from 'node:test';
import assert from 'node:assert/strict';
import {speechCues,voiceMotion} from '../../../app/src/main/assets/home/speech.mjs';
import {createEvaAnimator,evaRig} from '../../../app/src/main/assets/home/eva-rig.mjs';
import {townChat} from '../../../app/src/main/assets/home/town-chat.mjs';

test('displayed vowels use different shapes and leave punctuation silent',()=>{
 const line=speechCues('А, у.',1000,3500);
 assert.equal(line(999),null);
 assert.deepEqual(line(1115),[.91,.1]);
 assert.equal(line(1390),null);
 const rounded=line(1665);
 assert.ok(rounded[0]>.46&&rounded[1]>.95);
 assert.equal(line(4600),null);
 assert.deepEqual(line(1115),[.91,.1]);
 assert.equal(speechCues('...?!',100,2000),null);
 const short=speechCues('Привет',0,165,{word:true});
 assert.ok(short(80)[0]>0);assert.equal(short(165),null);
});

test('queued speech waits for playback and a later range overrides the estimated rhythm',()=>{
 const motion=voiceMotion('ok','ааауиии',1);
 const event=(op,from,to,time,id='ok')=>motion.position({id,op,from,to},time);
 assert.equal(motion.sample(90),null);
 event('voiceStart',0,7,100,'previous');assert.equal(motion.sample(215),null);
 event('voiceStart',0,7,100);assert.deepEqual(motion.sample(215),[.91,.1]);
 event('voiceRange',3,4,300);assert.deepEqual(motion.sample(415),[.49,1]);
 for(const [from,to] of [[1,2],[-1,1],[4,8],[6,5],[4.5,6]]){
   event('voiceRange',from,to,490);
 }
 assert.equal(motion.sample(605),null);
 event('voiceRange',4,7,700);assert.deepEqual(motion.sample(815),[.27,0]);
 assert.equal(motion.sample(1600),null);
});

test('Silero uses each chunk duration and system speech without ranges ends on its own',()=>{
 const motion=voiceMotion('silero','ааааа',1);
 motion.position({id:'silero',op:'voiceStart',from:0,to:5,duration:620},200);
 assert.ok(motion.sample(260)[0]>.85);assert.equal(motion.sample(820),null);
 const fallback=voiceMotion('tts','ааа',1);
 fallback.position({id:'tts',op:'voiceStart',from:0,to:3},200);
 assert.ok(fallback.sample(775)[0]>.85);assert.equal(fallback.sample(1000),null);
});

test('spoken replies and room phrases clear the active mouth on stop, cancellation and hiding',()=>{
 const names=['window','document','sessionStorage'],originals=names.map(key=>Object.getOwnPropertyDescriptor(globalThis,key));
 const element=()=>({value:'',dataset:{},addEventListener(){},replaceChildren(){},
   querySelector:element,classList:{remove(){}},setAttribute(){}});
 const played=[];
 let chat;
 try{
   globalThis.document={hidden:false,getElementById:element,querySelector:()=>null,addEventListener(){}};
   globalThis.sessionStorage={getItem:()=>null};
   globalThis.window={Desk:{townSpeak:id=>played.push(id)}};
   chat=townChat({world:()=>({location:'Комната',nearby:[]}),note(){}});
   const state=id=>window.townEvent({op:'state',status:'done',voice:true,answer:{id,text:'Ааа аа'}});
   const start=id=>window.townEvent({op:'voiceStart',id,from:0,to:6});
   const moving=()=>Array.from({length:12},(_,i)=>chat.mouth(performance.now()+i*20)).some(x=>x?.[0]>.4);
   state('a');assert.deepEqual(played,['a']);assert.equal(moving(),false);
   start('a');assert.ok(moving());
   window.townEvent({op:'voiceStop',id:'a'});assert.equal(moving(),false);
   chat.active(false);chat.active(true);
   state('b');start('b');assert.ok(moving());
   chat.active(false);start('b');chat.active(true);start('b');assert.equal(moving(),false);
   state('c');start('c');assert.ok(moving());
   window.townEvent({op:'spoken',id:'c'});assert.equal(moving(),false);
   assert.ok(chat.speakPhrase('Ааа аа',.55));
   const phrase=played.at(-1);start(phrase);assert.ok(moving());
   chat.stopPhrase();start(phrase);assert.equal(moving(),false);
 }finally{
   chat?.active(false);
   names.forEach((key,i)=>{
     if(originals[i])Object.defineProperty(globalThis,key,originals[i]);else delete globalThis[key];
   });
 }
});

const idle={at:{u:0,v:0,z:0},time:0,clip:'idle',facing:'down'};
test('close-up gaze eases toward a visible camera and never twists backwards',()=>{
 const character=createEvaAnimator();
 character(idle);
 const camera={...idle,observerYaw:Math.PI/2};
 const first=character({...camera,time:33});
 const settled=character({...camera,time:630});
 assert.ok(first.gaze.yaw>0&&first.gaze.yaw<.13);
 assert.ok(settled.gaze.pitch<-.15&&settled.gaze.yaw>.42&&settled.gaze.yaw<=.46);
 assert.ok(settled.frames.head.front[2]>evaRig(idle).frames.head.front[2]);
 const away=character({...camera,time:670,clip:'hairTuck'});
 assert.ok(away.gaze.yaw>0&&away.gaze.yaw<settled.gaze.yaw);
 for(const override of [{observerYaw:-Math.PI*.75},{clip:'yawn'},{reduced:true},{clip:'walk'}]){
   const pose=evaRig({...camera,...override});
   assert.equal(Math.abs(pose.gaze.pitch)+Math.abs(pose.gaze.yaw),0);
 }
});

test('sleep and reduced motion suppress speech, while a yawn couples the eyelids to the jaw',()=>{
 for(const extra of [{reduced:true},{clip:'sleep'},{clip:'nap'}]){
   assert.equal(evaRig({...idle,mouth:[.7,.1],...extra}).mouth,null);
 }
 const yawn=evaRig({...idle,time:2000,clip:'yawn'});
 assert.equal(yawn.blink,1);assert.deepEqual(yawn.mouth,[1,.68]);
 for(const time of [1330,5180,10490,10900,14550]){
   assert.equal(evaRig({...idle,time}).blink,1);
   assert.equal(evaRig({...idle,reduced:true,time}).blink,0);
   assert.equal(evaRig({...idle,time:time+215}).blink,0);
 }
});
