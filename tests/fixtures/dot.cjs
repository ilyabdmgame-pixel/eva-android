'use strict';
// Local fake provider. It must not be included in any runtime.
const make=({name='Dot',account='test-owner',roomId='room-a'}={})=>{
 const state={name,account,roomId,code:0,log:[],sent:[],active:true,paused:false};
 const body=(id,text,author='unit-dot',extra={})=>({id:'m-'+id,content:{text},account_user_id:author,
   created_at:new Date(Date.parse('2026-12-14T13:40:00Z')+id*60000).toISOString(),role:'user',...extra});
 state.body=body;
 state.rows=[
  body(1,'Собери идеи для прогулки в выходные.','unit-person'),
  body(2,'Можно пройти по набережной, заглянуть в кофейню и встретить закат у воды.'),
  body(7,'А если будет дождь?','unit-person'),
  body(8,'Тогда начнём с галереи. Кофейня совсем рядом, а к вечеру посмотрим на погоду.'),
 ];
 state.rpc=async(method,params)=>{
  if(method!=='getAuthStatus'||!params.includeToken)throw Error('Unexpected RPC');
  const claims={exp:Math.ceil(Date.now()/1000)+3600,'https://api.openai.com/auth':{
   chatgpt_account_id:state.account,chatgpt_account_user_id:'unit-person',chatgpt_user_id:'test-user'}};
  return {authMethod:'chatgpt',authToken:'fixture.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture'};
 };
 state.fetch=async (url,options)=>{
  if(url.origin!=='https://chatgpt.com'||options.redirect!=='manual')throw Error('Unexpected endpoint');
  const path=url.pathname.slice('/backend-api/'.length);
  state.log.push([options.method,path,url.search]);
  if(state.code)return Response.json({error:'NEVER_FORWARD'}, {status:state.code});
  const profile={id:'agent-a',display_name:state.name,messaging_room_id:state.roomId,status:'active',active_root_thread_id:'thread-a',is_paused:state.paused};
  if(path==='tbo/primary')return Response.json({selection:{aeon_id:'agent-a',available:state.active,messaging_room_id:state.roomId,thread_id:'thread-a'},profile:state.fallback?null:profile});
  if(path==='tbo/by-thread/thread-a')return Response.json(profile);
  if(path==='messaging/rooms/'+state.roomId)return Response.json({id:state.roomId,type:'DM',app_source:'chatgpt:messaging',aeon_id:'agent-a',
    members:[{account_user_id:state.alien?'other':'unit-person'},{account_user_id:'unit-dot',aeon_id:'agent-a'}]});
  if(path==='messaging/rooms/'+state.roomId+'/messages') {
    if(options.method==='POST') {
      const current=JSON.parse(options.body);state.sent.push(current);
      const old=state.rows.find(m=>m.request_id===current.request_id);
      const row=old||body(10+state.sent.length,current.content.text,'unit-person',{request_id:current.request_id});
      if(!old)state.rows.push(row);
      if(state.slow)await new Promise(r=>setTimeout(r,450));
      if(state.uncertain)throw TypeError('fixture connection lost');
      return Response.json(state.badEcho?{...row,request_id:'unknown'}:row);
    }
    if(url.searchParams.get('before'))return Response.json({items:[body(-1230,'Вернулась к прошлому разговору.'),state.rows[0]]});
    return Response.json({items:[...state.rows].reverse(),prev_cursor:'opaque+/=?&room=42'});
  }
  throw Error('Wrong path');
 };
 return state;
};
module.exports={make};
