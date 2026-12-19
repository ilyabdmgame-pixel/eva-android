'use strict';
{
 const tabs={phone:'Телефон',apps:'Приложения',services:'Службы'};
 const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});
 const timeFormat=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
 const thermal=['Норма','Лёгкий нагрев','Умеренный нагрев','Сильный нагрев','Критический','Аварийный','Отключение'];
 const cpuHistory=[];
 let current='phone',request=0,timer=0,body,refresh,tabBar;
 let expanded=false,active=true;
 const open=()=>active&&!document.hidden && (sheet==='device-monitor'||!sheet) && body?.isConnected &&
   (expanded||body.clientHeight!==0);
 const appFor=pkg=>apps.find(app=>app.key.startsWith(pkg+'/'));
 const gigabytes=value=>number.format(value/1073741824)+' ГБ';
 function setTab(tab){
  current=tab;
  for(const button of tabBar.children)button.setAttribute('aria-pressed',String(button.dataset.tab===tab));
  body.replaceChildren(node('p','Считываю данные Android…','sub'));
  poll();
 }
 function stop(){clearTimeout(timer);request++;if(refresh)refresh.disabled=false;}
 function poll(){
  clearTimeout(timer);
  if(!open())return;
  const id=++request;
  refresh.disabled=true;
  window.Desk?.deviceSnapshot?.(current,id);
  timer=setTimeout(()=>{
   if(id===request&&open()){
    body.replaceChildren(node('p','Android ещё не вернул данные.','sub'));
    refresh.disabled=false;
   }
  },4200);
 }
 function metric(out,name,value,detail){
  const card=node('div',null,'device-metric');
  card.append(node('span',name),node('strong',value));
  if(detail)card.append(node('small',detail));
  out.append(card);
 }
 function displayPhone(data){
  const grid=node('div',null,'device-metrics'),value=(key,unit='')=>Number.isFinite(data[key])?number.format(data[key])+unit:'—';
  const use=(used,total)=>Number.isFinite(used)&&total?gigabytes(total-used)+' / '+gigabytes(total):'—';
  metric(grid,'Заряд',value('battery','%'));
  metric(grid,'Батарея',value('batteryTemp',' °C'),'Температура аккумулятора');
  metric(grid,'Нагрев системы',thermal[data.thermal]||'—','Статус Android');
  metric(grid,'ЦП Евы',value('cpuPercent','%'),'100% = одно ядро');
  metric(grid,'Оперативная память',use(data.memoryFree,data.memoryTotal),'Занято');
  metric(grid,'Хранилище',use(data.diskFree,data.diskTotal),'Занято');
  if(Number.isFinite(data.uptime)){
   const min=Math.floor(data.uptime/60000);
   metric(grid,'После перезагрузки',Math.floor(min/60)+' ч '+min%60+' мин');
  }
  body.replaceChildren(grid);
 }
 function entry(out,title,detail,app){
  const row=app?btn(null,'device-entry',()=>launchApp(app)):node('div',null,'device-entry');
  if(app)row.append(icon(app));
  const names=node('div',null);
  names.append(node('strong',title),node('small',detail));row.append(names);
  out.append(row);
 }
 function displayApps(data){
  body.replaceChildren();
  const processes=menuSection(body,'Процессы, видимые Еве');
  for(const process of data.running||[]){
   const app=(process.packages||[]).map(appFor).find(Boolean);
   entry(processes,app?.name||process.name,(app?process.name+' · ':'')+'PID '+process.pid,app);
  }
  if(processes.childElementCount===1)processes.append(node('p','Android не вернул процессы.','sub'));
  const recent=menuSection(body,'Использованы за последний час');
  if(!data.usageAccess){
   recent.append(label('Доступ к истории использования','Открыть настройки Android','↗',()=>Desk.deviceSettings('usage')));
  }else{
   for(const item of data.recent||[]){
    const app=appFor(item.package);
    entry(recent,app?.name||item.package,timeFormat.format(new Date(item.lastUsed)),app);
   }
   if(recent.childElementCount===1)recent.append(node('p','За последний час список пуст.','sub'));
  }
  body.append(btn('Настройки приложений','back-link',()=>Desk.deviceSettings('apps')));
 }
 function displayServices(data){
  body.replaceChildren(node('p','Запущенные службы Евы, доступные через Android.','sub'));
  for(const item of data.services||[]){
   const name=item.name.split('.').at(-1);
   entry(body,serviceNames[name]||name,(item.foreground?'На переднем плане · ':'')+'PID '+item.pid);
  }
  if(body.childElementCount===1)body.append(node('p','Активных служб в списке нет.','sub'));
 }
 const serviceNames={CodexService:'Среда Codex',TownService:'Чат комнаты',LifeService:'Распорядок комнаты',EvaAccessibility:'Управление экраном',EvaVoiceService:'Голосовой помощник'};
 function previewMetric(grid,key,name,value,ratio){
  const cell=node('div',null,'monitor-stat');cell.dataset.metric=key;
  cell.append(node('span',name),node('strong',value));
  if(Number.isFinite(ratio)){
   const rail=node('i',null,'metric-rail');rail.setAttribute('aria-hidden','true');
   rail.style.setProperty('--level',Math.max(0,Math.min(100,ratio*100))+'%');
   cell.append(rail);
  }else if(key==='cpu'&&cpuHistory.length){
   const trace=node('i',null,'cpu-trace');trace.setAttribute('aria-hidden','true');
   const peak=Math.max(100,...cpuHistory);
   for(const reading of cpuHistory){
    const sample=node('b',null);sample.style.height=Math.max(1,Math.round(9*reading/peak))+'px';trace.append(sample);
   }
   cell.append(trace);
  }
  grid.append(cell);
 }
 function phonePreview(data){
  const grid=node('div',null,'monitor-stats');
  const val=(key,suffix)=>Number.isFinite(data[key])?number.format(data[key])+suffix:'—';
  const used=(free,total)=>Number.isFinite(free)&&total?number.format((total-free)/1073741824)+'/'+number.format(total/1073741824):'—';
  const ratio=(free,total)=>Number.isFinite(free)&&total>0?1-free/total:null;
  const minutes=Math.floor((data.uptime||0)/60000);
  if(Number.isFinite(data.cpuPercent)){cpuHistory.push(data.cpuPercent);if(cpuHistory.length>18)cpuHistory.shift();}
  for(const args of [
   ['battery','Заряд',val('battery','%'),Number.isFinite(data.battery)?data.battery/100:null],
   ['temperature','АКБ',val('batteryTemp',' °C')],['thermal','Нагрев',thermal[data.thermal]||'—'],
   ['cpu','ЦП Евы',val('cpuPercent','%')],['memory','ОЗУ · ГБ',used(data.memoryFree,data.memoryTotal),ratio(data.memoryFree,data.memoryTotal)],
   ['disk','Диск · ГБ',used(data.diskFree,data.diskTotal),ratio(data.diskFree,data.diskTotal)],
   ['uptime','После запуска',Number.isFinite(data.uptime)?Math.floor(minutes/1440)+'д '+Math.floor(minutes/60)%24+'ч':'—']
  ])previewMetric(grid,...args);
  body.replaceChildren(grid);
 }
 function listPreview(data){
  const list=node('div',null,'monitor-list');
  function row(title,detail,fn){
   const line=fn?btn(null,'monitor-line',fn):node('div',null,'monitor-line');
   line.append(node('span',title),node('small',detail));list.append(line);
  }
  if(current==='services'){
   for(const service of data.services||[]){
    const key=service.name.split('.').at(-1);
    row(serviceNames[key]||key,(service.foreground?'Активна · ':'')+'PID '+service.pid);
   }
   if(!list.childElementCount)row('Активных служб нет','');
  }else{
   const procs=data.running||[],recent=data.recent||[];
   for(const process of procs){
    const app=(process.packages||[]).map(appFor).find(Boolean);
    row(app?.name||process.name,'PID '+process.pid,app?()=>launchApp(app):undefined);
   }
   if(!procs.length)row('Нет видимых процессов','');
   if(data.usageAccess&&recent.length){
    const app=appFor(recent[0].package);
    row(app?.name||recent[0].package,'Недавнее · '+timeFormat.format(new Date(recent[0].lastUsed)),app?()=>launchApp(app):undefined);
   }else if(!data.usageAccess)row('История за последний час','Дать доступ ↗',()=>Desk.deviceSettings('usage'));
  }
  body.replaceChildren(list);
 }
 window.evaDeviceSnapshot=(id,data)=>{
  if(id!==request||!open())return;
  clearTimeout(timer);refresh.disabled=false;
  if(data.error)body.replaceChildren(node('p',data.error,'sub'));
  else if(!expanded){if(current==='phone')phonePreview(data);else listPreview(data);}
  else if(current==='phone')displayPhone(data);
  else if(current==='apps')displayApps(data);
  else displayServices(data);
  if(current==='phone')timer=setTimeout(poll,3000);
 };
 // On short screens only the tabs fit. Taps should open the requested page
 // in the sheet, and hidden measurements must not keep polling Android.
 const visibility=window.ResizeObserver&&new ResizeObserver(entries=>{
   if(expanded||sheet||!entries.some(e=>e.target===body))return;
   if(!open())stop();
   else if(!refresh.disabled)poll();
 });
 function mount(out,large){
  stop();visibility?.disconnect();expanded=large;out.replaceChildren();
  const head=node('div',null,'panel-heading');
  refresh=btn(null,'device-refresh',()=>!large&&body.clientHeight===0?window.openDeviceMonitor():poll());refresh.innerHTML=EvaIcons.html('refresh');refresh.setAttribute('aria-label','Обновить показатели');head.append(refresh);
  if(!large){
   const more=btn(null,'',()=>window.openDeviceMonitor());more.innerHTML=EvaIcons.html('expand');more.setAttribute('aria-label','Развернуть диспетчер');head.append(more);
  }
  tabBar=node('div',null,'device-tabs');tabBar.setAttribute('role','group');tabBar.setAttribute('aria-label','Разделы диспетчера');
  for(const [key,title] of Object.entries(tabs)){
   const button=btn(title,'',()=>{
    if(!large&&body.clientHeight===0){current=key;window.openDeviceMonitor();}
    else setTab(key);
   });button.dataset.tab=key;tabBar.append(button);
  }
  body=node('div',null,'device-results');out.append(head,tabBar,body);setTab(current);
  if(!large)visibility?.observe(body);
 }
 window.evaMonitorChanged=()=>{
   if(!sheet){if(expanded||!body?.isConnected)mount($('inline-monitor'),false);else poll();}
   else if(sheet!=='device-monitor')stop();
 };
 window.setMonitorActive=value=>{
   active=value;
   if(!open())stop();
   else if(!refresh.disabled)poll();
 };
 document.addEventListener('visibilitychange',()=>window.setMonitorActive(active));
 window.openDeviceMonitor=()=>mount(showSheet('device-monitor','Диспетчер'),true);
 $('device-monitor').onclick=window.openDeviceMonitor;
 mount($('inline-monitor'),false);
}
