'use strict';
// Direct client for the account owner's primary Dot. This protocol is unofficial.
// Interop reference: https://github.com/inline-chat/inline/tree/main/crates/dots
// Do not forward RPC results, raw API errors, bearer credentials or account IDs to the WebView.
const crypto = require('node:crypto');

class DotFailure extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = code => { throw new DotFailure(code); };
const validId = x => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:@~-]{0,255}$/.test(x);
const safeId = x => validId(x) ? x : fail('format');
const segment = x => encodeURIComponent(safeId(x));
const apiOrigin = 'https://chatgpt.com';

async function login(rpc,refreshToken=false) {
  // The app-server owns auth and refresh. Never read credentials from disk.
  const info = await rpc('getAuthStatus', {includeToken:true, refreshToken}).catch(() => fail('login'));
  if (info?.authMethod !== 'chatgpt' || typeof info.authToken !== 'string') fail('login');
  const bearer = info.authToken;
  let claims;
  try { claims = JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url').toString('utf8')); }
  catch { fail('login'); }
  const who = claims?.['https://api.openai.com/auth'];
  const account = who?.chatgpt_account_id;
  const owners = [who?.chatgpt_account_user_id, who?.chatgpt_user_id].filter(validId);
  if (!validId(account) || !owners.length || !Number.isFinite(claims.exp)) fail('login');
  if (claims.exp*1000<=Date.now()+15000) {
    if(refreshToken)fail('login');
    return login(rpc,true);
  }
  return {bearer,account,owners};
}

async function request(identity, route, post) {
  const url = new URL('/backend-api/' + route, apiOrigin);
  if (url.origin !== apiOrigin || !url.pathname.startsWith('/backend-api/')) fail('format');
  const headers = {
    'Accept':'application/json', 'User-Agent':'EvaAndroid/Dot',
    'Authorization':'Bearer ' + identity.bearer, 'ChatGPT-Account-Id':identity.account,
    'X-OpenAI-Expected-Account-Id':identity.account
  };
  if (post) headers['Content-Type']='application/json';
  const options = {headers,redirect:'manual',signal:AbortSignal.timeout(14000),cache:'no-store',
    method:post ? 'POST' : 'GET',body:post ? JSON.stringify(post) : undefined};
  try {
    const response = await fetch(url,options);
    if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      await response.body?.cancel().catch(()=>{});
      fail(({401:'login',403:'denied',404:'missing',429:'limited'})[response.status] || (response.ok ? 'format' : 'service'));
    }
    const chunks=[];
    let size=0;
    for await(const buf of response.body) {
      size+=buf.length;
      if(size>4*1024*1024) fail('size');
      chunks.push(buf);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { fail('format'); }
  } catch(e) {
    if (e instanceof DotFailure) throw e;
    fail('network');
  }
}

async function primary(identity) {
  const current = await request(identity,'tbo/primary');
  if (!current || !Object.hasOwn(current,'selection')) fail('format');
  const item=current.selection;
  if (!item || item.available!==true) fail('missing');
  const dot=safeId(item.aeon_id), id=safeId(item.messaging_room_id), thread=safeId(item.thread_id);
  const profile = current.profile || await request(identity,'tbo/by-thread/'+segment(thread));
  if(profile?.id!==dot || profile.messaging_room_id!==id ||
      (profile.active_root_thread_id && profile.active_root_thread_id!==thread)) fail('mismatch');
  if(profile.status!=='active') fail('missing');
  const room = await request(identity,'messaging/rooms/'+segment(id));
  if(room?.id!==id || room.aeon_id!==dot || room.type!=='DM' || room.app_source!=='chatgpt:messaging' ||
      !Array.isArray(room.members) || room.members.length!==2) fail('mismatch');
  const owner=room.members.find(m=>m && !m.aeon_id && identity.owners.includes(m.account_user_id));
  const contact=room.members.find(m=>m && m.aeon_id===dot && validId(m.account_user_id));
  if(!owner || !contact || owner.account_user_id===contact.account_user_id) fail('mismatch');
  const name=typeof profile.display_name==='string' && profile.display_name.trim().slice(0,70) || 'Dot';
  return {id,dot,owner:owner.account_user_id,contact:contact.account_user_id,name,
    paused:!!(profile.is_paused || profile.is_admin_paused)};
}

async function messages(identity,room,before) {
  const params=new URLSearchParams({limit:'32'});
  if(before) params.set('before',before);
  const page=await request(identity,'messaging/rooms/'+segment(room.id)+'/messages?'+params);
  if(!Array.isArray(page?.items)) fail('format');
  return page;
}

const errorCodes = {
  input:[400,'Неверный запрос к Dot.'],
  login:[401,'Войди в Еву через тот же аккаунт ChatGPT, где настроен Dot.'],
  missing:[404,'Dot не найден. Проверь аккаунт и настройку Dot в ChatGPT.'],
  denied:[403,'ChatGPT не дал доступ к Dot. Проверь его в приложении ChatGPT.'],
  mismatch:[409,'Личный диалог изменился. Открой Dot заново.'],
  expired:[409,'Подключись к Dot заново.'],
  paused:[409,'Dot на паузе. Возобновить работу можно в ChatGPT.'],
  limited:[429,'ChatGPT просит подождать. Обнови чат позже.'],
  size:[502,'Ответ Dot слишком большой. Открой его в ChatGPT.'],
  format:[502,'Формат сообщений Dot изменился. Открой чат в ChatGPT.'],
  network:[503,'Не удалось связаться с ChatGPT. Проверь интернет.'],
  service:[503,'Dot пока недоступен. Попробуй обновить чат.'],
  uncertain:[502,'ChatGPT не подтвердил отправку. Обнови чат перед повтором.'],
};
const uuid = value => typeof value==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const plain = v => typeof v==='string' ? v : '';
function remember(map,key,value,limit) {
  map.delete(key);
  map.set(key,value);
  if(map.size>limit) map.delete(map.keys().next().value);
}

function createDot(rpc) {
  const key=crypto.randomBytes(32);
  const tag=(...parts)=>crypto.createHmac('sha256',key).update(JSON.stringify(parts)).digest('base64url');
  // Only short-lived routing state. No message bodies, tokens, file URLs or drafts on disk.
  const sessions=new Map(), outgoing=new Map();
  function normalize(m,room) {
    if(!m || !validId(m.id) || !Number.isFinite(Date.parse(m.created_at))) fail('format');
    let author;
    if(m.role==='system') author='system';
    else if(m.account_user_id===room.owner) author='me';
    else if(m.account_user_id===room.contact || (!m.account_user_id && m.role==='assistant')) author='dot';
    else fail('mismatch');
    const body=m.content||{};
    const media=Array.isArray(body.attachments) && body.attachments.length>0;
    const hint=body.elicitation ? 'Запрос на подтверждение открой в ChatGPT.' :
      media ? 'Вложение доступно в ChatGPT.' : '';
    const words=plain(body.text) || plain(m.preview);
    return {id:tag(room.id,m.id), author, at:Date.parse(m.created_at),
      text:m.deleted_at ? 'Сообщение удалено' : words || (hint?'':'Открой это сообщение в ChatGPT.'),
      hint:m.deleted_at?'':hint,request:author==='me' && uuid(m.request_id) ? m.request_id : null};
  }
  async function history(identity,state,beforeKey) {
    const {room,cursors}=state;
    let before;
    if(beforeKey!==undefined) {
      if(typeof beforeKey!=='string' || !cursors.has(beforeKey)) fail('expired');
      before=cursors.get(beforeKey);
    }
    const page=await messages(identity,room,before);
    const rows=page.items.map(m=>normalize(m,room)).sort((a,b)=>a.at-b.at);
    let older=null;
    const cursor=plain(page.prev_cursor);
    if(cursor && cursor.length<=4096 && cursor!==before && rows.length) {
      older=tag(room.id,cursor);
      remember(cursors,older,cursor,160);
    }
    return {rows,older,name:room.name,paused:room.paused};
  }
  const ownerKey=identity=>tag(identity.account,identity.owners);
  const viewKey=(identity,room)=>tag(ownerKey(identity),room.id,room.dot,room.owner,room.contact);
  async function submit(identity,data) {
    const {text,requestId,timezone}=data;
    if(typeof text!=='string' || !text.trim() || text.length>12000 || !uuid(requestId) ||
      !Number.isInteger(timezone) || Math.abs(timezone)>840) fail('input');
    const room=await primary(identity);
    if(viewKey(identity,room)!==data.session) fail('mismatch');
    if(room.paused) fail('paused');
    const fingerprint=tag(data.session,text);
    const prior=outgoing.get(requestId);
    if(prior && prior!==fingerprint) fail('input');
    remember(outgoing,requestId,fingerprint,160);
    // No implicit retries. An explicit retry reuses both keys, even after a timeout.
    try {
      const result=await request(identity,'messaging/rooms/'+segment(room.id)+'/messages',{
        content:{text},request_id:requestId,idempotency_token:requestId,timezone_offset_min:timezone
      });
      const row=normalize(result,room);
      if(row.request!==requestId || row.author!=='me' || result.deleted_at) fail('uncertain');
      return {row};
    } catch (e) {
      if(e instanceof DotFailure && ['login','limited','denied','missing'].includes(e.code)) throw e;
      fail('uncertain');
    }
  }
  async function invoke(data) {
    const fields={open:['op'],history:['op','session','before'],send:['op','session','text','requestId','timezone']};
    if(!data || typeof data!=='object' || Array.isArray(data) || typeof data.op!=='string' ||
      !Object.hasOwn(fields,data.op) || Object.keys(data).some(k=>!fields[data.op].includes(k))) fail('input');
    const now=Date.now();
    for(const [id,s] of sessions) if(s.until<now) sessions.delete(id);
    const identity=await login(rpc);
    if(data.op==='open') {
      const room=await primary(identity);
      const session=viewKey(identity,room);
      const state={owner:ownerKey(identity),room,cursors:sessions.get(session)?.cursors || new Map(),until:now+1800000,checked:now};
      const current=await history(identity,state);
      remember(sessions,session,state,4);
      return {...current,session};
    }
    const state=sessions.get(data.session);
    if(!state) fail('expired');
    if(state.owner!==ownerKey(identity)) {sessions.clear();fail('mismatch');}
    state.until=now+1800000;
    if(data.op==='send') return submit(identity,data);
    if(state.room.paused || now-state.checked>60000) {
      const room=await primary(identity);
      if(viewKey(identity,room)!==data.session){ sessions.delete(data.session);fail('mismatch'); }
      state.room=room;
      state.checked=now;
    }
    return history(identity,state,data.before);
  }
  async function handle(requestBody) {
    try {return {status:200,body:await invoke(requestBody)};}
    catch (e) {
      const code=e instanceof DotFailure && Object.hasOwn(errorCodes,e.code) ? e.code : 'service';
      const [status,error]=errorCodes[code];
      return {status,body:{error,code}};
    }
  }
  return {handle};
}
module.exports={createDot};
