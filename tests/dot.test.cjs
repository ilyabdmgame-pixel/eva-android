'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {make}=require('./fixtures/dot.cjs');
const {createDot}=require('../runtime/codex-mobile/dot');

function setup(t) {
  const mock=make();
  t.mock.method(global,'fetch',mock.fetch);
  const api=createDot(mock.rpc);
  return {mock,call:api.handle};
}
const open={op:'open'};
const send=(session,extra={})=>({op:'send',session,text:'Проверка',requestId:randomUUID(),timezone:-120,...extra});

test('open reads the primary DM only, handles the separate profile and opaque history cursors',async t=>{
  const {mock,call}=setup(t);
  mock.fallback=true;
  const {status,body}=await call(open);
  assert.equal(status,200);
  assert.deepEqual(body.rows.map(m=>m.author),['me','dot','me','dot']);
  assert.ok(mock.log.every(([method])=>method==='GET'));
  for(const secret of ['fixture.','unit-person','unit-dot','room-a','agent-a','test-owner','opaque+'])assert.ok(!JSON.stringify(body).includes(secret));
  const page=await call({op:'history',session:body.session,before:body.older});
  assert.equal(page.body.older,null);
  assert.equal(page.body.rows[1].id,body.rows[0].id);
  assert.equal(new URLSearchParams(mock.log.at(-1)[2]).get('before'),'opaque+/=?&room=42');
});

test('room, account and participant mismatches prevent a post or disclosure',async t=>{
  const {mock,call}=setup(t);
  mock.alien=true;
  assert.equal((await call(open)).body.code,'mismatch');
  mock.alien=false;
  const {body}=await call(open);
  mock.roomId='room-b';
  assert.equal((await call(send(body.session))).body.code,'mismatch');
  mock.account='different';
  assert.equal((await call({op:'history',session:body.session})).body.code,'mismatch');
  assert.equal((await call(send(body.session))).body.code,'expired');
  assert.equal(mock.sent.length,0);
});

test('the client cannot name arbitrary endpoints, recipients, bodies or actions',async t=>{
  const {mock,call}=setup(t);
  for(const data of [null,[],{op:'constructor'},{op:'getAuthStatus'},{op:'open',url:'https://example.com'},{op:'open',room:'other'}])
    assert.equal((await call(data)).body.code,'input');
  assert.equal(mock.log.length,0);
  const {body:{session}}=await call(open);
  for(const data of [{url:'x'},{roomId:'x'},{text:' '},{text:'a'.repeat(12001)},{requestId:'xx'},{timezone:841},{content:{}}])
    assert.equal((await call(send(session,data))).body.code,'input');
  assert.equal((await call({op:'history',session,before:'unknown'})).body.code,'expired');
  assert.equal(mock.sent.length,0);
});

test('sending uses one stable key, requires matching confirmation and never automatically retries',async t=>{
  const {mock,call}=setup(t);
  const {body:{session}}=await call(open);
  const input=send(session);
  mock.uncertain=true;
  assert.equal((await call(input)).body.code,'uncertain');
  assert.equal(mock.sent.length,1);
  mock.uncertain=false;
  const confirmed=await call(input);
  assert.equal(confirmed.body.row.request,input.requestId);
  assert.equal(confirmed.body.row.author,'me');
  assert.deepEqual(mock.sent[0],{content:{text:input.text},request_id:input.requestId,idempotency_token:input.requestId,timezone_offset_min:-120});
  assert.deepEqual(mock.sent[0],mock.sent[1]);
  assert.equal(mock.rows.filter(m=>m.request_id===input.requestId).length,1);
  assert.equal((await call({...input,text:'другое'})).body.code,'input');
  mock.badEcho=true;
  assert.equal((await call(send(session))).body.code,'uncertain');
  assert.equal(mock.sent.length,3);
});

test('paused, inactive, malformed and upstream errors stay local and safe',async t=>{
  const {mock,call}=setup(t);
  const {body:{session}}=await call(open);
  mock.paused=true;
  assert.equal((await call(send(session))).body.code,'paused');
  mock.active=false;
  assert.equal((await call(open)).body.code,'missing');
  mock.active=true;
  mock.roomId='../escape';
  assert.equal((await call(open)).body.code,'format');
  for(const code of [301,401,403,429,500]) {
    mock.code=code;
    const result=await call(open);
    assert.ok(result.status>=400);
    assert.ok(!JSON.stringify(result).includes('NEVER_FORWARD'));
  }
  assert.equal(mock.sent.length,0);
  assert.equal((await createDot(async()=>({authMethod:'apikey',authToken:'not-for-dot'})).handle(open)).body.code,'login');
  assert.equal((await createDot(async()=>{throw Error('private')}).handle(open)).body.code,'login');
});

test('deleted content, attachment details and action payloads do not enter the chat renderer',async t=>{
  const {mock,call}=setup(t);
  mock.rows=[
    mock.body(1,'deleted private text','unit-person',{deleted_at:'2026-01-01'}),
    mock.body(2,'','unit-dot',{content:{attachments:[{id:'secret-ref'}]}}),
    mock.body(3,'',null,{role:'assistant',content:{elicitation:{value:'raw-payload'}}}),
    mock.body(4,'',null,{role:'system',preview:'готово'})
  ];
  const {body}=await call(open);
  assert.deepEqual(body.rows.map(m=>m.author),['me','dot','dot','system']);
  assert.equal(body.rows[3].text,'готово');
  assert.match(body.rows[1].hint,/Вложение/);
  assert.match(body.rows[2].hint,/подтверждение/);
  assert.doesNotMatch(JSON.stringify(body),/deleted private text|secret-ref|raw-payload/);
});
