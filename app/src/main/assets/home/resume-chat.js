(() => {
 const folders=document.getElementById('folders');
 if(!folders||!window.Desk?.resumeChatLabel)return;
 const card=document.createElement('button');
 card.type='button';card.id='resume-chat';card.onclick=()=>Desk.resumeLastChat();
 folders.before(card);
 function refresh(){
  const label=Desk.resumeChatLabel();
  card.hidden=!label;
  card.textContent=label?'Вернуться в чат · '+label:'';
 }
 window.addEventListener('focus',refresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 refresh();
})();
