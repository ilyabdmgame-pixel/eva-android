'use strict';

// The client only needs the expected turn's state while it is in progress.
// Once it ends, the transcript is needed to reconcile missed events.
function mobileThreadView(result,expected){
 const thread=result?.thread;
 if(!thread||!Array.isArray(thread.turns))return result;
 if(typeof expected==='string'&&expected){
  const active=thread.turns.find(t=>t.id===expected&&t.status==='inProgress');
  if(active)return {thread:{id:thread.id,turns:[{id:active.id,status:active.status,items:[]}]}};
 }
 return {thread:{id:thread.id,turns:thread.turns.map(turn=>({
  id:turn.id,status:turn.status,...(turn.error?.message?{error:{message:turn.error.message}}:{}),
  items:(turn.items||[]).filter(item=>item.type==='userMessage'||item.type==='agentMessage')
 }))}};
}
module.exports={mobileThreadView};
