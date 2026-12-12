'use strict';
// A single place for the current conversation and the same destinations as in the Android widget.
(() => {
 const hub=document.getElementById('eva-actions');
 if(!hub)return;
 const resume=()=>Desk.resumeChatLabel?.()||'';
 function refresh(){
  const name=resume();
  hub.toggleAttribute('data-resume',!!name);
  hub.setAttribute('aria-label',name?'Ева · продолжить '+name:'Быстрые действия Евы');
 }
 function show(){
  const out=showSheet('eva-actions','Ева');
  const current=resume();
  function link(id,title,info,icon,activate){
   const b=label(title,info,'',()=>{closeSheet();activate()});
   b.id=id;b.firstElementChild.innerHTML=EvaIcons.html(icon);
   const more=node('span',null,'out-arrow');more.innerHTML=EvaIcons.html('next');b.append(more);
   out.append(b);
  }
  if(current)link('resume-chat','Продолжить разговор',current,'chat',()=>Desk.resumeLastChat());
  else link('launch-chat','Чат с Евой','Открыть личный разговор','chat',()=>Desk.eva());
  if(Desk.openEvaPanel){
   for(const [id,title,info,icon] of [
    ['notes','Заметки','Записать мысль или найти запись','note'],
    ['tasks','Задачи','Проверить планы и напоминания','tasks'],
    ['materials','Материалы','Файлы из разговоров','attach'],
    ['actions','Другие действия','Поиск, голос и настройки чата','spark']
   ])link('launch-'+id,title,info,icon,()=>Desk.openEvaPanel(id));
  }
  link('launch-limit','Лимит Codex','Расход за неделю','activity',()=>$('wallet').click());
  link('launch-settings','Настройки дома','Android, обои и звук','tune',phoneTheme);
 }
 hub.onclick=show;
 $('alarms').onclick=()=>Desk.openAlarms?.();
 window.addEventListener('focus',refresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 refresh();
})();
