(() => {
  if (document.getElementById('eva-pet-header')) return;
  const settings = document.getElementById('voice-settings-open');
  if (settings) {
    const button = document.createElement('button');
    button.id = 'eva-pet-controls';
    button.type = 'button';
    button.innerHTML = uiIcon('tune') + '<span>Рабочий стол и питомец</span>';
    button.addEventListener('click', () => EvaApp.petSettings());
    settings.insertAdjacentElement('afterend', button);
  }
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '/eva-pet-ui.css';
  document.head.append(style);
  const sharedStyle = document.createElement('link');
  sharedStyle.rel = 'stylesheet';
  sharedStyle.href = '/eva-composer.css';
  document.head.append(sharedStyle);
  const header = document.createElement('div');
  header.id = 'eva-pet-header';
  const title = document.createElement('strong');
  title.textContent = 'Ева';
  const presence = document.createElement('span');
  presence.className = 'eva-mini-presence';
  presence.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 3; i++) presence.append(document.createElement('i'));
  header.append(presence, title);
  window.evaMiniPresence = state => { if (presence.dataset.state !== state) presence.dataset.state = state; };
  const voiceStatus = document.createElement('span');
  voiceStatus.id = 'eva-mini-listening';
  voiceStatus.setAttribute('role', 'status');
  header.append(voiceStatus);
  const games = document.createElement('button');
  games.type = 'button';
  games.id = 'eva-pet-games-launcher';
  games.className = 'pet-composer-extra';
  games.innerHTML = uiIcon('game') + '<span>Игры</span>';
  games.setAttribute('aria-label', 'Игры с Евой');
  games.addEventListener('click', openGames);
  header.append(games);
  let closeButton;
  for (const [icon, label, action] of [
    ['tune','Поведение в приложении','petAppProfile'],
    ['map','Покажи, что видишь','petMap'],
    ['close','Закрыть мини-чат','closePetChat']
  ]) {
    const control = document.createElement('button');
    control.type = 'button';
    control.innerHTML = uiIcon(icon);
    control.setAttribute('aria-label', label);
    if (action === 'petAppProfile' || action === 'petMap') control.className = 'pet-composer-extra';
    if(action==='closePetChat')closeButton=control;
    control.title = label;
    control.addEventListener('click', () => EvaApp[action]());
    header.append(control);
  }
  document.body.prepend(header);

  const minimize = document.createElement('button');
  minimize.id = 'eva-minimize-chat';
  minimize.type = 'button';
  minimize.textContent = '−';
  minimize.title = 'Свернуть чат';
  minimize.setAttribute('aria-label', minimize.title);
  minimize.addEventListener('click', () => EvaApp.minimizeChat());
  document.body.append(minimize);

  const composer = document.getElementById('form');
  const input = document.getElementById('input');
  const normalHint=input?.placeholder;
  const mic = document.getElementById('mic');
  const expand = document.createElement('button');
  expand.id = 'eva-compose-expand';
  expand.type = 'button';
  expand.hidden = true;
  expand.setAttribute('aria-label', 'Развернуть чат');
  expand.innerHTML = uiIcon('expand');
  expand.addEventListener('click', () => EvaApp.expandPetChat());
  composer?.append(expand);
  let composing = false;
  const voiceSession = () => document.body.classList.contains('eva-voice-session');
  const draftKey = () => (voiceSession() ? 'eva-voice-draft:' : 'eva-pet-draft:') +
    (localStorage.getItem('eva-current-thread') || 'new');
  window.evaDismissQuickActions=()=>{
    if(tools.hidden)return false;
    setTools(false);quickMenu.focus();return true;
  };
  const narration=document.getElementById('voice-output');
  const narrationAnchor=document.createComment('Full chat narration');
  narration?.after(narrationAnchor);
  window.evaPetComposer = (active, themed) => {
    if(narration){
      if(themed&&!active)header.insertBefore(narration,closeButton);
      else if(narration.parentNode===header)narrationAnchor.before(narration);
    }
    composer?.classList.toggle('eva-composer', themed);
    if(normalHint&&input.placeholder===(themed?normalHint:'Напиши…'))
      input.placeholder=themed?'Напиши…':normalHint;
    expand.hidden = !themed;
    window.updateComposerActions?.();
    const quick=active&&!voiceSession();
    if(quick)header.append(expand,closeButton);
    else composer?.append(expand);
    if(!quick)setTools(false);
    placeWorkCards(quick);
    if (active === composing) return;
    if(quick)setScreen(EvaApp.screenTaskEnabled?.()??false);
    if (active && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      [header, composer].forEach(node => node?.animate?.([
        { opacity: .65, translate: '0 5px' }, { opacity: 1, translate: '0 0' }
      ], { duration: 175, easing: 'cubic-bezier(.2,.8,.3,1)' }));
    }
    window.syncPortraitMotion?.();
    composing = active;
    if (composing && !input.value) {
      input.value = localStorage.getItem(draftKey()) || '';
      if (input.value) input.dispatchEvent(new Event('input'));
    }
  };
  input?.addEventListener('input', () => {
    if (!composing || (voiceSession() && mic?.classList.contains('listening'))) return;
    if (input.value) localStorage.setItem(draftKey(), input.value);
    else localStorage.removeItem(draftKey());
  });
  input?.addEventListener('focus', () => {
    if (voiceSession()) window.evaStopAssistant?.();
  });
  composer?.addEventListener('submit', () => {
    if (!composing || !input.value.trim()) return;
    const key = draftKey();
    EvaApp.petComposerDetails();
    queueMicrotask(() => { if (!input.value) localStorage.removeItem(key); });
  }, true);
  mic?.addEventListener('click', () => {
    if (composing && !voiceSession()) EvaApp.petComposerDetails();
  }, true);

  // Keep the underlying application visible while the normal chat pipeline handles the task.
  const tools=document.createElement('div');
  tools.id='eva-screen-actions';
  header.after(tools);
  const overlayActive=()=>composing&&!voiceSession()&&typeof EvaApp.screenTaskMaterial==='function';
  const quickMenu=action('Действия',()=>setTools(tools.hidden));
  quickMenu.id='eva-quick-menu';
  quickMenu.setAttribute('aria-controls',tools.id);
  function setTools(open){
    tools.hidden=!open;quickMenu.setAttribute('aria-expanded',String(open));
  }
  function placeWorkCards(quick){
    const cards=document.getElementById('eva-pet-work-cards');
    if(!cards)return;
    if(quick&&cards.parentElement!==tools)tools.append(cards);
    else if(!quick&&cards.parentElement===tools)header.after(cards);
  }
  new MutationObserver(()=>placeWorkCards(overlayActive())).observe(document.body,{childList:true});
  setTools(false);
  header.append(quickMenu);
  const screenToggle=action('С экраном',()=>{
    const enabled=screenToggle.getAttribute('aria-pressed')!=='true';
    EvaApp.enableScreenTask(enabled);setScreen(enabled);
  });
  // Drafts can move between chat views before a failed send is retried.
  // Track only files added here. A manual attachment may have the same path.
  const automaticScreens=new WeakSet();
  function removeAutomaticScreens(exceptPath){
    if(typeof attachments==='undefined')return;
    let changed=false;
    for(let i=attachments.length-1;i>=0;i--){
      if(automaticScreens.has(attachments[i])&&attachments[i].path!==exceptPath){
        attachments.splice(i,1);
        changed=true;
      }
    }
    if(changed)renderAttachmentChips();
  }
  function setScreen(enabled){
    if(!enabled)removeAutomaticScreens();
    screenToggle.setAttribute('aria-pressed',String(enabled));
    screenToggle.textContent=enabled?'С экраном':'Без экрана';
  }
  setScreen(EvaApp.screenTaskEnabled?.()??false);
  tools.append(screenToggle);
  for(const [label,prompt] of [
    ['Выжимка','Дай короткую выжимку видимого содержимого экрана.'],
    ['Разбор','Разбери видимое содержимое, выдели главное и объясни свой вывод.'],
    ['Ответить','Подготовь только текст ответа собеседнику по видимой переписке.'],
    ['В образцы','Сохрани этот элемент как образец в /sdcard/Documents/Codex/Образцы вместе со снимком и кратким описанием. Элемент: '],
    ['В проект','Примени идею этого элемента в рабочем проекте. Проект и элемент: ']
  ]){
    tools.append(action(label,()=>{
      if(!overlayActive())return;
      setTools(false);
      EvaApp.petComposerDetails();
      const needsDetail=label==='В образцы'||label==='В проект';
      const previous=input.value.trim();
      input.value=prompt+(previous?' '+previous:'');
      input.dispatchEvent(new Event('input'));
      if(needsDetail&&!previous){input.focus();return;}
      composer.requestSubmit(document.getElementById('send'));
    }));
  }
  let awaiting=false, previousAnswer=null;
  const insert=action('Вставить',()=>{
    const reply=latestAnswer();
    if(overlayActive()&&reply&&reply!==previousAnswer&&!busy)EvaApp.insertTaskReply(reply.dataset.rawText||reply.textContent);
  });
  insert.id="eva-insert-reply";insert.hidden=true;header.append(insert);
  insert.setAttribute('aria-label','Вставить ответ в исходное приложение');
  function latestAnswer(){const replies=document.querySelectorAll('#messages .agent');return replies[replies.length-1];}
  function updateInsert(){insert.hidden=!awaiting||busy||!latestAnswer()||latestAnswer()===previousAnswer;}
  new MutationObserver(updateInsert).observe(document.getElementById('messages'),{childList:true});
  new MutationObserver(updateInsert).observe(document.getElementById('status'),{childList:true,subtree:true});
  composer.addEventListener('submit',event=>{
    if(!overlayActive()||!input.value.trim()||threadSwitching||savingDraft||pendingUploads.size)return;
    const wantsScreen=screenToggle.getAttribute('aria-pressed')==='true';
    if(wantsScreen){
      function stop(reason){event.preventDefault();event.stopImmediatePropagation();EvaApp.petComposerDetails();message(reason);}
      if(modelProvider!=='codex'){stop('Для анализа экрана выбери Codex или нажми «Без экрана».');return;}
      let frame;
      try{frame=JSON.parse(EvaApp.screenTaskMaterial());}
      catch{stop('Не удалось получить снимок. Попробуй ещё раз или выбери «Без экрана».');return;}
      if(typeof frame?.path!=='string'||!frame.path.trim()){
        stop((frame?.error||'Снимок недоступен')+'. Можно отправить задачу без экрана.');return;
      }
      removeAutomaticScreens(frame.path);
      if(!attachments.some(f=>f.path===frame.path)){
        if(attachments.length>=20){stop('Освободи место для снимка.');return;}
        const automaticScreen={path:frame.path,name:'Экран приложения'+(frame.app?' · '+frame.app:''),image:true};
        automaticScreens.add(automaticScreen);
        attachments.push(automaticScreen);
        renderAttachmentChips();
      }
    }else removeAutomaticScreens();
    previousAnswer=latestAnswer();awaiting=true;insert.hidden=true;
    EvaApp.petComposerDetails();
  },true);

  const items = [
    { id:'ball', name:'Мяч' }, { id:'camera', name:'Фотоаппарат' }, { id:'plane', name:'Самолёт' }
  ];
  let dialog, stage, heading, gameMenu, timer;
  function make(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  function action(text, fn, className) {
    const node = make('button', text, className);
    node.type = 'button';
    node.addEventListener('click', fn);
    return node;
  }
  function prop(item) {
    const art = make('img');
    art.alt = '';
    art.src = '/eva-pet-game/' + item.id + '.png';
    return art;
  }
  function stopClock() { clearTimeout(timer); }
  function later(fn, delay) { stopClock(); timer = setTimeout(fn, delay); }
  function closeGames() {
    if (!dialog?.open) return false;
    dialog.close();
    stopClock();
    document.removeEventListener('visibilitychange', onVisibility);
    dialog.remove();
    dialog = stage = heading = gameMenu = null;
    games.focus();
    return true;
  }
  function onVisibility() { if (document.hidden) closeGames(); }
  function page(name, home=false) {
    stopClock();
    gameMenu.hidden=home;
    heading.textContent = name;
    stage.replaceChildren();
    dialog.scrollTop=0;
    heading.focus();
  }
  function status(text) {
    const node = make('p', text, 'game-status');
    node.setAttribute('aria-live','polite');
    node.setAttribute('aria-atomic','true');
    stage.append(node);
    return node;
  }
  function endButtons(restart) {
    const row = make('div', '', 'game-actions');
    const replay = action('Ещё раз', restart, 'game-primary');
    row.append(replay, action('К играм', menu));
    stage.append(row);
    replay.focus();
  }
  function openGames() {
    if (dialog?.open) return;
    dialog = make('dialog');
    dialog.id = 'eva-pet-games';
    dialog.setAttribute('aria-labelledby','eva-game-title');
    const bar = make('div', '', 'game-bar');
    heading = make('h2');
    heading.id = 'eva-game-title';
    heading.tabIndex = -1;
    gameMenu=action('Игры',menu,'game-close');
    gameMenu.setAttribute('aria-label','Назад к играм');
    bar.append(gameMenu, heading, action('В чат', closeGames, 'game-close'));
    stage = make('section', '', 'game-stage');
    dialog.append(bar, stage);
    document.body.append(dialog);
    dialog.addEventListener('cancel', e => { e.preventDefault(); closeGames(); });
    document.addEventListener('visibilitychange', onVisibility);
    window.evaPetGameBack = closeGames;
    dialog.showModal();
    menu();
  }
  function menu() {
    page('Игры с Евой',true);
    function choice(name, description, item, start) {
      const entry = action('', start, 'game-entry');
      const copy = make('span');
      copy.append(make('strong',name), make('small',description));
      entry.append(prop(item),copy);
      stage.append(entry);
    }
    choice('Карманные пары','Найди три пары в моих карманах.',items[1],pairs);
    choice('Отбей подачу','Лови момент. У тебя пять мячей.',items[0],volley);
    choice('За мной','Запомни порядок и повтори без спешки.',items[2],sequence);
  }
  function sequence() {
    page('За мной');
    const pattern=[];
    const line=status('Смотри на предметы, потом нажми их в том же порядке.');
    const row=make('div','','memory-row');
    const labels=items.map(item=>item.id==='camera'?'Камера':item.name);
    const keys=items.map((item,index)=>{
      const key=action('',()=>pick(index),'memory-key');
      key.append(prop(item),make('span',labels[index]));
      row.append(key);
      return key;
    });
    const replay=action('Показать порядок',show,'game-primary');
    stage.append(row,replay);
    let active=false,step=0;
    function lock(locked){
      active=!locked;
      for(const key of keys)key.disabled=locked;
    }
    function extend(){
      const last=pattern[pattern.length-1];
      let next=Math.floor(Math.random()*(last===undefined?keys.length:keys.length-1));
      if(last!==undefined&&next>=last)next++;
      pattern.push(next);
    }
    function show(){
      if(replay.disabled)return;
      if(step===pattern.length)extend();
      step=0;
      lock(true);
      replay.disabled=true;
      replay.textContent='Смотри…';
      function cue(i){
        const index=pattern[i];
        keys[index].className='memory-key lit';
        line.textContent=(i+1)+' из '+pattern.length+' · '+labels[index];
        later(()=>{
          keys[index].className='memory-key';
          if(i+1<pattern.length)later(()=>cue(i+1),190);
          else {
            lock(false);
            line.textContent='Теперь повтори. Всего нажатий — '+pattern.length+'.';
            replay.disabled=false;
            replay.textContent='Показать ещё раз';
            keys[0].focus();
          }
        },950);
      }
      cue(0);
    }
    function pick(index){
      if(!active)return;
      if(index!==pattern[step]){
        line.textContent='На шаге '+(step+1)+' был другой предмет. Посмотрим ещё раз?';
        lock(true);
        replay.focus();
        return;
      }
      step++;
      line.textContent='Верно! '+step+' из '+pattern.length+'.';
      if(step!==pattern.length)return;
      lock(true);
      if(pattern.length===5){
        line.textContent='Все пять на месте. Ладно, напоминать мне теперь будешь ты.';
        replay.remove();
        endButtons(sequence);
      }else{
        replay.textContent='Добавить предмет';
        replay.focus();
      }
    }
    extend();extend();
    lock(true);
  }
  function pairs() {
    page('Карманные пары');
    const cards = [...items, ...items];
    for (let i=cards.length-1; i>0; i--) {
      const j = Math.floor(Math.random()*(i+1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    const line = status('Открой два кармана с одинаковой вещью.');
    const board = make('div', '', 'pocket-board');
    stage.append(board);
    let first = -1, matches = 0, turns = 0, locked = false;
    const buttons = cards.map((_,i) => {
      const tile = action('', () => flip(i), 'pocket-tile');
      board.append(tile);
      return tile;
    });
    function cover(i) {
      buttons[i].className = 'pocket-tile';
      buttons[i].replaceChildren(make('span', String(i+1)));
      buttons[i].setAttribute('aria-label', 'Открыть карман ' + (i+1));
    }
    function flip(i) {
      if (locked || i===first || buttons[i].disabled) return;
      const tile = buttons[i];
      tile.className = 'pocket-tile shown';
      tile.replaceChildren(prop(cards[i]));
      tile.setAttribute('aria-label', 'Карман ' + (i+1) + ' — ' + cards[i].name);
      if (first<0) { first=i; line.textContent=cards[i].name + '. Выбирай второй.'; return; }
      const a = first;
      first = -1;
      turns++;
      if (cards[a]===cards[i]) {
        matches++;
        for (const k of [a,i]) {
          buttons[k].disabled=true;
          buttons[k].classList.add('found');
          buttons[k].setAttribute('aria-label','Пара найдена · '+cards[k].name);
        }
        line.textContent = matches===3 ? 'Все три пары твои. Ходов: ' + turns + '. Карманы верни!' :
          'Нашлись! Пар: ' + matches + ' из 3.';
        if (matches===3) endButtons(pairs);
        else buttons.find(button=>!button.disabled)?.focus();
      } else {
        locked=true;
        for(const k of [a,i])buttons[k].classList.add('missed');
        line.textContent=cards[a].name + ' и ' + cards[i].name + '. Мимо.';
        later(() => { cover(a); cover(i); locked=false; line.textContent='Открывай следующую пару.'; }, 1200);
      }
    }
    buttons.forEach((_,i) => cover(i));
  }
  function volley() {
    page('Отбей подачу');
    const line = status('Жми «Отбить», когда Ева подаст мяч.');
    const court = action('', press, 'volley-court');
    const label = make('strong','Я готова. Начнём?');
    const ball = prop(items[0]);
    court.append(ball,label);
    stage.append(court);
    let state='between', round=0, hits=0, sentAt=0;
    function finish(hit, text) {
      stopClock();
      if (hit) hits++;
      state='between';
      court.className='volley-court '+(hit?'returned':'missed');
      line.textContent='Подача ' + round + '/5 · Отбито ' + hits + '. ' + text;
      if (round===5) {
        court.remove();
        line.textContent='Отбито ' + hits + ' из 5. ' + (hits===5?'Ладно, берёшь мои кеды и место в сборной.':hits?'Мяч верни, чемпион.':'Хорошо, что окна виртуальные.');
        endButtons(volley);
      } else { label.textContent='Следующая подача'; }
    }
    function press() {
      if (state==='flying') {
        const ms = Math.round(performance.now()-sentAt);
        finish(ms<=1600, ms<=1600 ? 'Есть! ' + ms + ' мс.' : 'Ушёл в аут.');
      } else if (state==='waiting') { finish(false,'Рано. Я ещё шнурок вязала.'); }
      else {
        round++;
        state='waiting';
        court.className='volley-court waiting';
        label.textContent='Жди…';
        line.textContent='Подача ' + round + '/5 · Отбито ' + hits + '. Следи за мячом.';
        later(() => {
          state='flying';
          court.className='volley-court flying';
          label.textContent='Отбить!';
          line.textContent='Мяч летит! Отбей подачу.';
          sentAt=performance.now();
          later(() => finish(false,'Мимо. Чуть папку не снесло.'),1600);
        }, 950+Math.random()*1500);
      }
    }
  }
})();
