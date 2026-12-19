'use strict';
// The Dot view is deliberately outside Eva's transcript, voice, task and backup handlers.
(() => {
  const button=document.getElementById('dot-open');
  if(!button) return;
  const dialog=document.getElementById('dot-chat');
  // All remote content, including names and previews, uses textContent.
  const el=id=>dialog.querySelector('#dot-'+id);
  const log=el('log'),scroll=el('scroll'),input=el('input'),send=el('send'),empty=el('empty');
  const older=el('older'),feedback=el('feedback'),latest=el('latest'),refresh=el('refresh');
  const days=new Intl.DateTimeFormat('ru-RU',{year:'numeric',month:'long',day:'numeric'});
  const times=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
  // Unsent text survives closing this panel, not leaving the app. Bound to a single room.
  const drafts=new Map();
  let view=null;
  function showMessage(text) {
    feedback.textContent=text;
    feedback.hidden=!text;
  }
  function fit() {
    input.style.height='auto';
    input.style.height=input.scrollHeight+'px';
  }
  const visible=s=>view===s && dialog.open;
  const nearEnd=()=>scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<78;
  function bottom() {scroll.scrollTop=scroll.scrollHeight;latest.hidden=true;}
  let pinned=true;
  scroll.addEventListener('scroll',()=>{ pinned=nearEnd();latest.hidden=pinned; },{passive:true});
  new ResizeObserver(()=>{if(dialog.open && pinned)bottom();}).observe(scroll);
  latest.onclick=bottom;
  const request=(data,signal)=>api('/dot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal});
  function controls(s) {
    if(!visible(s))return;
    const busy=!!s.draft?.sending;
    input.disabled=!s.session || s.paused;
    input.readOnly=busy;
    send.disabled=input.disabled || busy || !input.value.trim();
    send.classList.toggle('dot-busy',busy);
    refresh.disabled=s.loading || busy;
    older.disabled=s.loading || busy;
    refresh.classList.toggle('dot-busy',s.loading && s.manual);
    el('subtitle').textContent=!s.session ? 'ChatGPT' :
      s.paused ? 'Dot на паузе' : busy ? 'Отправляю…' : 'ChatGPT';
  }
  function part(tag,cls,text) {
    const n=document.createElement(tag); n.className=cls;
    if(text) n.textContent=text;
    return n;
  }
  function bubble(row) {
    const n=part('article','dot-message dot-'+row.author);
    const text=part('div','dot-text',row.text);text.dir='auto';n.append(text);
    if(row.hint)n.append(part('small','dot-hint',row.hint));
    const time=part('time','dot-time',times.format(row.at));
    time.dateTime=new Date(row.at).toISOString();
    time.setAttribute('aria-label',(row.author==='me'?'Ты':row.author==='dot'?'Dot':'ChatGPT')+', '+time.textContent);
    n.append(time);
    return n;
  }
  // Existing messages keep their DOM nodes on refresh, including the user's text selection.
  function merge(s,rows,mode) {
    const follow=mode==='open' || mode==='send' || (mode!=='older' && nearEnd());
    const top=scroll.getBoundingClientRect().top;
    const anchor=!follow && [...log.children].find(n=>n.getBoundingClientRect().bottom>=top);
    const y=anchor && anchor.getBoundingClientRect().top;
    for(const row of rows) {
      if(row.request && row.request===s.draft?.id && !s.draft.sending) {
        s.draft.text='';s.draft.id=null;s.draft.warning='';input.value='';fit();
      }
      const prev=s.items.get(row.id);
      if(prev && prev.text===row.text && prev.hint===row.hint && prev.at===row.at && prev.author===row.author)continue;
      s.items.set(row.id,{...row,element:bubble(row)});
    }
    const ordered=Array.from(s.items.values()).sort((a,b)=>a.at-b.at);
    empty.hidden=!!ordered.length;
    empty.textContent='Диалог открыт. Напиши первое сообщение своему Dot.';
    older.hidden=!s.older;
    const today=new Date(),yesterday=new Date(today);
    yesterday.setDate(today.getDate()-1);
    let prev='',index=0;
    function put(node) {
      const current=log.children[index++];
      if(current!==node) log.insertBefore(node,current||null);
    }
    for(const item of ordered) {
      const when=new Date(item.at).toDateString();
      const day=when===today.toDateString()?'Сегодня':when===yesterday.toDateString()?'Вчера':days.format(item.at);
      if(day!==prev) {
        if(!s.days.has(day))s.days.set(day,part('div','dot-day',day));
        put(s.days.get(day));prev=day;
      }
      put(item.element);
    }
    while(log.children.length>index) log.lastChild.remove();
    if(follow)bottom();
    else if(anchor && anchor.isConnected)scroll.scrollTop+=anchor.getBoundingClientRect().top-y;
    pinned=nearEnd();latest.hidden=pinned;
  }
  function schedule(s) {
    clearTimeout(s.timer);
    if(!visible(s) || document.hidden || !s.session || s.loading || s.draft?.sending || s.paused || s.suspended)return;
    const wait=Date.now()<s.fastUntil ? 3500 : 16000;
    s.timer=setTimeout(()=>read(s,'refresh',false),wait);
  }
  function reset() {
    log.replaceChildren();input.value='';input.disabled=true;send.disabled=true;
    older.hidden=latest.hidden=true;empty.hidden=false;empty.textContent='Открываю Dot…';
    el('title').textContent='Мой Dot';el('subtitle').textContent='ChatGPT';showMessage('');
  }
  function failure(s,e,posting=false) {
    const fatal=['login','denied','missing','mismatch','expired'].includes(e?.code);
    const reason=e?.code ? e.message : posting ? 'Отправка не подтверждена. Обнови чат перед повтором.' : 'Нет связи с Dot. Попробуй обновить чат.';
    s.suspended=true;
    if(posting && s.draft)s.draft.warning=reason;
    if(fatal) {
      s.session=null;s.items.clear();s.days.clear();s.older=null;s.draft=null;
      reset();
    }
    if(!s.session) {
      empty.textContent=reason;
      empty.hidden=false;
    }else showMessage(reason);
  }
  async function read(s,mode='refresh',manual=true) {
    if(!visible(s) || s.loading || s.draft?.sending || (!manual && document.hidden))return;
    clearTimeout(s.timer);
    const open=!s.session;
    if(open) {mode='open';reset();}
    const params=open ? {op:'open'} : {op:'history',session:s.session};
    if(mode==='older')params.before=s.older;
    const controller=new AbortController();
    s.loading=controller;s.manual=manual;controls(s);
    try {
      const result=await request(params,controller.signal);
      if(!visible(s) || s.loading!==controller)return;
      s.suspended=false;
      if(open) {
        s.session=result.session;
        if(!drafts.has(s.session)) {
          if(drafts.size>=4)drafts.delete(drafts.keys().next().value);
          drafts.set(s.session,{text:'',id:null,warning:'',sending:false});
        }
        s.draft=drafts.get(s.session);
        input.value=s.draft.text;fit();
      }
      s.paused=result.paused;
      el('title').textContent=result.name;
      if(open || mode==='older')s.older=result.older;
      if(mode==='refresh' && result.rows.length && s.items.size && !result.rows.some(m=>s.items.has(m.id))) {
        // After a long absence, never present two separated pages as continuous history.
        s.items.clear();s.days.clear();log.replaceChildren();s.older=result.older;mode='open';
      }
      merge(s,result.rows,mode);
      showMessage(s.paused?'Возобновить работу Dot можно в ChatGPT.':s.draft.warning);
    } catch(e) {
      if(visible(s) && s.loading===controller && !controller.signal.aborted)failure(s,e);
    } finally {
      if(s.loading===controller) {s.loading=null;controls(s);schedule(s);}
    }
  }
  function stopReading(s) {
    clearTimeout(s.timer);s.loading?.abort();s.loading=null;
  }
  input.addEventListener('input',()=>{
    if(!view?.draft || view.draft.sending)return;
    const draft=view.draft;
    if(draft.text!==input.value) {
      draft.text=input.value;draft.id=null;draft.warning='';showMessage('');
    }
    fit();controls(view);
  });
  input.addEventListener('keydown',e=>{
    if(e.key==='Enter' && !e.isComposing && (e.ctrlKey || e.metaKey)) {e.preventDefault();send.click();}
  });
  el('form').onsubmit=async e=>{
    e.preventDefault();
    const s=view;
    if(!s || !visible(s) || !s.session || s.paused || s.draft.sending || !input.value.trim())return;
    stopReading(s);
    const draft=s.draft;
    if(input.value!==draft.text){draft.text=input.value;draft.id=null;}
    draft.id=draft.id || crypto.randomUUID();draft.sending=true;draft.warning='';
    showMessage('');controls(s);
    try {
      const {row}=await request({op:'send',session:s.session,text:draft.text,requestId:draft.id,timezone:new Date().getTimezoneOffset()});
      if(!row || row.request!==draft.id)throw Error('unconfirmed');
      draft.id=null;draft.text='';
      if(view?.draft===draft && visible(view)) {
        input.value='';fit();merge(view,[row],'send');
        view.suspended=false;view.fastUntil=Date.now()+55000;
      }
    } catch(e) {
      draft.warning='Отправка не подтверждена. Обнови чат перед повтором.';
      if(view?.draft===draft && visible(view))failure(view,e,true);
    } finally {
      draft.sending=false;
      if(view && (view===s || view.draft===draft)){controls(view);schedule(view);}
    }
  };
  function explain(open) {
    el('info').setAttribute('aria-expanded',String(open));el('about').hidden=!open;
  }
  el('info').onclick=()=>explain(el('about').hidden);
  el('back').onclick=()=>dialog.close();
  refresh.onclick=()=>read(view);
  older.onclick=()=>{if(view?.older)read(view,'older');};
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    if(view)stopReading(view);
    view=null;reset();explain(false);
    document.getElementById('header-toggle')?.focus({preventScroll:true});
  });
  document.addEventListener('visibilitychange',()=>{
    if(!view || !dialog.open)return;
    if(document.hidden) {stopReading(view);controls(view);}
    else if(!view.suspended)read(view);
  });
  button.onclick=()=>{
    if(dialog.open)return;
    document.getElementById('sidebar').hidden=true;
    reset();explain(false);dialog.showModal();
    view={session:null,items:new Map(),days:new Map(),draft:null,older:null,paused:false};
    read(view);
  };
})();
