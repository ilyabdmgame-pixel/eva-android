import test from 'node:test';
import assert from 'node:assert/strict';
import {townAction,townMessage} from '../../../app/src/main/assets/home/town-chat.mjs';

const token='9d39f5be-2086-4f3e-b649-7376d80c44cb';
const scene={location:'Кафе',nearby:[{id:81,use:'sit'},{id:101,use:'npc'},{id:83,use:''}]};
const home={...scene,location:'Комната'};
const response='Сяду рядом. [town '+token+' 81 sit]';

test('a chat command belongs to one location, draft and set of nearby actions',()=>{
 const {text,request}=townMessage('Садись',token,scene);
 assert(text.includes('[Дом Евы, игровой снимок]'));
 assert(text.includes('"location":"Кафе"'));
 assert(text.endsWith('в городе.'));
 assert.equal(request.actions.length,2);
 assert.deepEqual(townAction(response,request,scene),{text:'Сяду рядом.',id:81,use:'sit',consume:true});
 for(const stale of [home,{...scene,nearby:[]},{...scene,nearby:[{id:81,use:'carry'}]}]){
   const result=townAction(response,request,stale);
   assert(result.note&&result.consume);
   assert.equal(result.use,undefined);
   assert.equal(result.text,'Сяду рядом.');
 }
 const different=townAction(response,{...request,token:'other'},scene);
 assert.equal(different.text,'Сяду рядом.');
 assert(!different.use&&!different.consume);
 assert(!townAction(response,null,scene).use);
 const added={...scene,nearby:[...scene.nearby,{id:83,use:'tea'}]};
 assert(!townAction(response.replace('81 sit','83 tea'),request,added).use);
 assert.deepEqual(townAction('Пример [town ID USE]',request,scene),{text:'Пример [town ID USE]'});
});

test('a long message is preserved without suggesting a command, home keeps its chat prefix',()=>{
 const {text}=townMessage('Привет',token,home);
 assert(text.includes('[Комната Евы, игровой снимок]'));
 assert(text.endsWith('в комнате.'));
 const long='а'.repeat(8000);
 assert.deepEqual(townMessage(long,token,home),{text:long,request:null});
});
