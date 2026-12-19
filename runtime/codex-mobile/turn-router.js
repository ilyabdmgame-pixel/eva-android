'use strict';

// Same local policy for the chat WebView and the desktop's Node bridge.
// Only the current request and the preceding task's class are needed.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EvaTurnRouter = api;
})(globalThis, function () {
  const tiers = [
    {name:'Разговор и короткие ответы', model:'luna', effort:'low'},
    {name:'Быстрый поиск и простые задачи', model:'luna', effort:'medium'},
    {name:'Повседневная работа', model:'sol', effort:'medium'},
    {name:'Сложная задача', model:'main', effort:'high'},
    {name:'Глубокая проверка', model:'main', effort:'xhigh'},
    {name:'Длительная работа', model:'main', effort:'persistent'}
  ];
  const efforts = ['none','minimal','low','medium','high','xhigh','max','ultra','persistent'];
  const light = 'gpt-6-luna', standard = 'gpt-6.2-sol';
  const word = /[a-zа-я0-9]+/g;
  const [CHAT,LOOKUP,NORMAL,HIGH,DEEP,LONG]=tiers.map((_,i)=>i);
  // Stable IDs are ordinal so a continuation may raise the previous level.
  // Never rely on JS \b for Cyrillic token boundaries.
  const engineering = /^(?:python$|javascript$|java$|kotlin$|css$|html$|react$|godot$|годот|блендер|blender$|программ|кодинг|скрипт|репозитори|репо$|сервер|терминал|исходник|прошивк|плагин|коммит|эндпоинт|бэкенд|фронтенд|баз[аеуы]$|бекенд|api$|github$|гитхаб|android$|андроид|apk$|апк$|gradle$|sql$|webview$|linux$|линукс|adb$|код(?:а|е|ом|у)?$|приложени|сборк|проект|авторизац|интеграц|синхронизац|депло|продакш|проде?$|прода$|релиз|бэкап|бекап)/;
  const product = /^(?:crm$|црм$|сайт|заказ|корзин|загрузчик|верстк|карточк|кабинет|виджет|диспетчер|лаунчер|интерфейс|анимаци|функционал|рассылк|остатк|уведомлени|упаковщик|админк|продаж|маркетплейс)/;

  function normalize(value) {
    const raw=String(value || '').toLowerCase().replace(/ё/g,'е').trim().replace(/[.?!… ]+$/,'');
    if(/^(?:ну что|привет|приветик|ева|слушай|спасибо)$/.test(raw))return raw;
    return raw
      .replace(/^(?:(?:привет|слушай|эй)[,! ]+)?ева(?:[,!:. ]+|$)/,'')
      .replace(/^(?:(?:так|ну|блин|короче|пожалуйста|слушай|привет)[,!. ]+){1,4}/,'')
      .replace(/^(?:а |и )(?=что |кто |где |сколько |когда |как |како|зачем |знаешь |найди |поищи |погода)/,'')
      .replace(/^(?:скажи|покажи|посмотри|подскажи), +/,'')
      .replace(/\s+/g,' ').replace(/[.?!… ]+$/,'');
  }

  // Classify intent first. Length is evidence of scope, never a reason to
  // downgrade a small but consequential request such as a production change.
  function classify({text='', files=0, pending=false, work=false, previous=null}={}) {
    const raw = String(text || '');
    const t = normalize(raw);
    const count = Array.isArray(files) ? files.length : Number(files)||0;
    const words = t.match(word) || [];
    const has = re => words.some(w => re.test(w));
    const prior = Number.isInteger(previous?.level) && tiers[previous.level] ? previous.level : null;
    const result = (level, reason, aside=false) => ({
      level, reason,
      context: aside && prior != null && (previous.age||0) < 2
        ? {level:prior,age:(previous.age||0)+1} : {level,age:0}
    });
    const short = t.length <= 160;
    // A file-only mobile message is often the next screenshot in a debugging
    // session. Independent questions about a new picture still start at Sol.
    const fileOnly = !t || t==='посмотри прикрепленные файлы';
    const attachedFollowUp = /^(?:вот(?: (?:скрин|файл|они|он|она|так|здесь|тут))?|смотри(?: и делай)?|скрин(?:шот)?|дальше|продолжай|еще один|то же самое|все еще так)$/.test(t);
    if(count && !pending && prior>=HIGH && (fileOnly||attachedFollowUp))
      return result(prior,'Вложение к текущей задаче');
    if(count && count<3 && fileOnly)return result(NORMAL,'Вложение');
    const structured = /\x60\x60\x60|(?:^|\n)\s*(?:Traceback|Exception|at [\w.]+\()|(?:\b(?:SELECT|UPDATE|INSERT|DELETE)\b[\s\S]{1,120}\b(?:FROM|SET|INTO)\b)/i.test(raw);
    const isolated = !count && !pending && !structured;
    const aside = /^(?:hello|hi|hey|thanks|how are you|че(?: там| делаешь| как)|как (?:оно|жизнь|сам[а]?|там с задач[а-я]*)|что ты (?:снова |опять |сейчас )?проверяешь|на каком этапе|что с задачей|ева|привет(?:ик)?|здравствуй(?:те)?|здаров[ао]?|хай|хей|доброе утро|добры[йе] (?:день|вечер)|спокойной ночи|как (?:ты|дела|настроение)|как у тебя дела|ты (?:тут|здесь|на связи|работаешь)|ты как|что (?:ты )?делаешь|делаешь|как (?:там |идут )?(?:дела|успехи|прогресс)|ну что|готов[ао]?|что (?:там|сейчас проверяешь)|долго еще|статус|спасибо(?: большое)?|благодарю|отлично|круто|понял[а]?|окей|молодец|ах+а[ах]*|[👍👌❤️🔥😂]+)$/u;
    if (isolated && short && (aside.test(t) || (!t && /ева/i.test(raw))))
      return result(CHAT,'Короткая реплика или статус',true);

    const chain = /^(?:(?:да|хорошо|ок|ладно|давай|тогда|ага)[, ]+)*(?:продолж|додел|дораб|доработ|законч|повтори|попробуй (?:еще|снова|на той)|исправь (?:это|там)|так же|то же|давай дальше|вперед|поехали|как раньше|все равно|снова|опять|не помогло|не сработало|не получилось|не работает|все еще|жду результат|(?:все )?сохран[еи][а-я]*[, ]+(?:ставь|устанавл|делай|запускай)|дальше по плану|keep going|continue$|finish it$)/.test(t)
      || (short && /^(?:да|ага|нет|ок|окей|хорошо|делай|сделай|давай|погнали|дальше|еще|согласен|разрешаю|верно|смотри и делай|[1-9]|(?:перв|втор|трет|четверт|пят|последн)\S*(?: вариант)?)(?:[, ]+(?:давай|так|дальше|делай|сделай|тогда|еще|попробуй|его|этот|вариант|жду|жду результат хороший))*$/.test(t))
      || /^вопрос:.{1,400} ответ:/.test(t)
      || (short && /^(?:и (?:на |в |тут|там|это|все)|тогда |по этой |на той |этот же |туда же |с этим |в таком же )/.test(t));
    const domain = has(engineering) || has(product)
      || /рабоч(?:ий|его|ем) стол|голосово[йм] ввод|баз[ауые] данных|рабоч(?:ая|ую|ей) верси/.test(t);
    const broken = /(?:не (?:работа|открыва|запуска|сохраня|обновля|пуска|приход|отправля|груз|видно|показыва|совпада|меня|вход|загружа|мож[еу]т? войти)|неверн|сбрасыва|пропада|перекрыва|сливаетс|вылета|завис(?:а|л| |$)|тормоз|лагает|отвалил|отвалива|дублиру|падает|сломал|развалил|неправильн|в чем (?:проблем|трабл)|перестал[аои]? (?:работ|открыва|отправ|груз))/.test(t)
      || /(?:завис|висит|пропал|пропал[аи]|дубль|проблем[аыу])(?: |$)/.test(t)
      || has(/^(?:баг|сбо[яйеивю]|краш|исключени|дебаг|отлад|traceback|exception|ошибк|регресси)/);
    const change = has(/^(?:залей|внедри|почист|выкати|адаптир|перемест|перестро|связать|сдвин|расстав|разбей|подправ|перемодел|передел|сдел[ае]|додел|меняй|добав|замен|перенес|перенос|переработ|измени|поменя|убер|убра|исправ|почин|чини|чинить|пофикс|поправ|отремонт|разработ|реализ|внедр|обнов|перепиш|перепис|перерис|подключ|запусти|собер|собрат|постав|установ|настро|верн[иу]|распредели|оптимиз|включ|отключ|перестав|выведи|вывест|вынес|размест|удал|разверн|восстанов|перезапуст|созда|запуш|запуль|вылож|вклин|привяж|разберис|прикрут|переключ|расшир|раздели|объедин|сохрани|сохранить)/);
    const check = has(/^(?:проверь|проверить|протест|посмотри|покаж|выясни|выяснить|разбер|разобра|анализ|проанализ|изуч|исслед|сравн|аудит|диагност|отследи|оцени|разлож|прочита)/);
    const critical = has(/^(?:прод$|проде$|прода$|продакш|боево|боеву|боевы|миграци|депло|откат|бэкап|бекап|приватн|парол|секрет|токен|учетк|безопасност|уязвим|шифров|платеж|платежн|оплат|банк|переводит|ипотек|налог|договор|юридич|лекарств|диагноз|дозиров|лечени)/)
      || /баз[ауые] данных|переведи .{0,35}(руб|ден[ье]г|₽)|ключ[аи]? (?:api|доступа)|рабоч(?:ая|ую|ей) верси|рабоч(?:ий|ем|его) сервер|без потери|реальн\S* (?:данн|заказ)/.test(t);
    const external = has(/^(?:отправь|отправит|позвон|напиши|опублику|удали|залей|запуш|запуль|вылож|очисти|переведи|купи|оплати|сотри)/);
    const impactful = has(/^(?:отправь|отправит|позвон|опублику|удали|залей|запуш|запуль|вылож|очисти|купи|оплати|сотри)/)
      || (external && /(?:телеграм|telegram|в чате|в чат |на почту|пользователю|в вацап|в whatsapp|сообщение .{1,100}[:@])/.test(t))
      || /(?:на |в )(?:гитхаб|github).{0,24}(?:тоже|добав|перен|вылож|залей)/.test(t);
    const investigation = /(?:глубок|тщательн|основательн|детальн|исчерпывающ|подробн\S* (?:анализ|сравнен|исследован|разбор)|разных источни|нескольк\S* источни|первоисточник|фактчек|проверь (?:слух|факт|правда|достоверност)|по источникам|с доказательств|на основе (?:наших|всех)|(?:разбер|проанализ|изуч).{0,50}(?:чаты|переписк|задачи|истори|лог[иа]|данные|продажи)|подробн\S* отчет|архитектур|аудит|комплексн)/.test(t);
    const stages = [
      /(?:исследуй|проанализ|проведи анализ|найди (?:причин|проблем)|разберись|диагност|составь план)/,
      /(?:передел|сделай|создай|построй|доработ|исправ|перепиш|перепис|реализ|обнови|добавь|разработ|почин|переработ|измени|напиши код|перенес|оптимиз)/,
      /(?:собер|собрат|сборк[ауи]|скомпилир)/,
      /(?:проверь|протест|проверить|регресс|тесты|тестами|тестирован)/,
      /(?:разверн|релиз|выкат|депло|установи|вылож|опублику|запуш|залей|запуль|на гитхаб|на github)/
    ].filter(re=>re.test(t)).length;
    const sustained = /(?:пока не (?:сдела|почини|заработ|получ|заверш|будет готов|закончи|исправ|пройд|добь|устран)|до (?:побед|полного (?:заверш|выполн|исправ)|готового результата|конца (?:работ|проект))|не останавливайся|следи за .{1,100}(?:пока|час|минут|до )|мониторь|(?:наблюдай|контролируй|проверяй).{0,72}(?:час|минут|до конца)|кажд(?:ые|ую|ый) \d+ (?:секунд|минут|час)|работай (?:всю ночь|самостоятельно до)|долгоиграющ)/.test(t);
    const overhaul = /(?:с нуля|полностью|целиком|под ключ|весь (?:интерфейс|функционал|проект|сайт)|полная переработка|от начала до конца|вс[ею] (?:анимаци|приложени|систему))/.test(t);
    const many = (raw.match(/(?:^|\n)\s*(?:[-•*]|\d+[.)])\s+/g)||[]).length >= 3
      || /(?:а (?:потом|затем)|после этого|затем |и еще |так же (?:надо|нужно|добавь)|а еще )/.test(t);
    const multiple = / и (?:поставь|включи|выключи|открой|скачай|установи|напиши|сделай|проанализируй|добавь|проверь|исправь|сравни|обнови|найди|расскажи|покажи|пришли|запусти)/.test(t);
    const constraints = many || multiple || t.length>320 || count>=2 || stages>=2;
    const lookup = /(?:что нового в|узнай|погугли|загугли|почем |расписание |погод[ауеы]|курс (?:валют|доллар|евро)|температура (?:в|на)|который час|во сколько |сколько (?:стоит|сейчас|времени|лет)|когда (?:выш|вый|нач)|кто (?:сейчас|такой|такая)|где (?:наход|купить)|дат[ау] выход|официальный сайт|прогноз (?:на |погод)|что такое )/.test(t);
    const code = /(?:напиши|сгенерируй|создай|добавь|реализуй|перепиши|покажи|измени|проверь|проведи ревью).{0,55}(?:функци|скрипт|код(?: |$)|бота|метод|запрос sql|класс |сервис|тесты|программу)/.test(t)
      || has(/^(?:дебаг|рефакторинг|миграци|депло)/)
      || /(?:fix|debug|implement|refactor|write) .{0,48}(?:code|bug|app|script|function|tests|integration)/.test(t);
    const creative = /дизайн|модел[ьи]|систем[уы]|игр[уы]|функционал|анимаци|автоматизац|персонаж|визуал|аватар|качеств[аоу]|стил[ьяею]|график[ау]|рендер|интерфейс|(?:^| )ui(?: |$)|рпг|текстур/.test(t);
    const requirements = /нужн|надо|должн|не так|хочу чтоб|при нажат|вместо|не нравит|на основе|я .{1,20}жду|по качеству/.test(t);
    const followWork = prior>=HIGH && !lookup && ((count && short && /(?:^| )(?:не|нет|снова|опять|так же|осталось)(?: |$)/.test(t)) || /(?:но все равно|только это|еще правк|(?:не нравятся|не нравится)|нужно разделение|как на референс|теперь надо|качество|вместо этого|по поводу (?:правок|задачи))/.test(t)
      || (creative && (requirements||check||/лучше|далеко от|плох|страш|сдела|смотр/.test(t))));
    const smallEdit = /^(?:сделай (?:этот )?текст (?:короче|проще|вежливее|покороче)|(?:проверь|поправь|исправь) (?:мои |тут |здесь )?(?:правописание|орфографию|пунктуацию|опечатк|грамматик|ошибки в (?:слове|тексте|фразе))|сделай список покупок|составь список покупок|сделай (?:краткое )?резюме текста|добавь (?:в заметк|задачу)|поставь таймер)/.test(t);
    const localWork = domain || code || (work && !lookup && !smallEdit && (change||broken||check||requirements));
    const full = localWork || structured || (creative && (change||requirements||followWork));
    const liveChange = /прод(?:акш|е?(?: |$))|боев[оуы]|рабоч(?:ая|ую|ей) верси|рабоч(?:ий|ем|его) сервер|баз[ауые] данных|миграц|депло|бэкап|бекап|откат/.test(t);

    let level=NORMAL, reason='Обычная задача';
    if (smallEdit && isolated && !constraints && !critical && !impactful && !code && !domain)
      return result(LOOKUP,'Короткая правка или поручение');
    if (sustained || (full && (stages>=4 || (overhaul && change && (stages>=2 || constraints || /с нуля|весь интерфейс/.test(t)))))
        || (stages>=3 && (critical || many || t.length>350))) {
      level=LONG;reason='Длительная работа или полный цикл с проверкой';
    } else if ((critical && (impactful || (liveChange && (change||broken||check)) || (domain && change)))
        || (full && (stages>=2 || (constraints && (broken||change||check)) || (overhaul && change)))
        || (investigation && (constraints || change || localWork)) || (change && (stages>=3 || t.length>1000))) {
      level=DEEP;reason=critical?'Изменения с высоким риском':'Несколько этапов или глубокая проверка';
    } else if (structured || critical || impactful || investigation || broken || code || followWork
        || (localWork && (change||check||/нужн|надо|должн|как у нас|у нас |почему|хочу чтоб|при нажат|не так|вместо/.test(t)))
        || (full && (change||requirements)) || (count && (change||check||/сравн|доработ|передел/.test(t)))
        || (change && constraints) || count>=3 || (t.length>700 && !/^(?:переведи|сократи|перескажи)/.test(t))
        || has(/^(?:почини|починить|доработ|пофикс|рефакторинг|исправь|чинить|отремонтиру|отлад|оптимизиру)/)) {
      level=HIGH;reason=critical||impactful?'Ответственное действие или важные данные':broken?'Разбор неполадки':investigation?'Проверка по нескольким условиям':'Работа с проектом или материалами';
    } else if (isolated && !constraints) {
      const search = lookup || /(?:найди|поищи|ищи |посмотри|выясни|прогугли|в интернете|в сети|новости|цена |цены |когда будет|последняя версия|что там с )/.test(t);
      const simple = /^(?:what is |who is |find |search |look up |translate |что знаешь (?:про |о )|что (?:такое|значит|означает|за )|зачем |как (?:правильно|пишется|сказать|перевести)|кто |где |сколько |когда |переведи |перескажи |сократи |перефразируй |подскажи |объясни (?:коротко|в двух словах|простыми словами)|придумай |напиши (?:коротк|шутк|анекдот|тост|стих|поздравлен|пару строк)|поставь таймер|открой |включи |покажи |выключи |как(?:ой|ая|ие|ое) |скажи |расскажи (?:про|о )|добавь (?:в заметк|задачу)|посчитай |напомни |запомни |ответь )/.test(t);
      const trivial = /^(?:(?:а )?(?:сколько (?:будет|получится)|посчитай|вычисли) )?[\d\s+*/=.,()%×÷−-]+$/.test(t)
        || /^(?:(?:давай |расскажи |скажи |выдай |пошути |придумай )?(?:анекдот|шутк|пошути|прикол|поболта|поговори|мем)|поприветствуй|как твои |что нового у тебя|что ты умеешь|как тебя зовут|ты кто|кто ты|ответь (?:только|одним словом))/.test(t);
      const compare = /(?:сравн|отлича|разниц|плюсы и минусы|или .+ лучше|вариант[аыов]* |составь план|подбери|нескольк|в чем |почему |по шагам)/.test(t);
      if (trivial && short && !search) {level=CHAT;reason='Короткий ответ или простой расчёт';}
      else if (!compare && (search||simple)) {
        level=LOOKUP;reason=search?'Быстрый поиск одного факта':'Простой вопрос или поручение';
      } else if (short && !change && !domain && !check && !compare && !chain && !external && !work
          && /^(?:ты |а ты |я |мне |привет|здорово|хочешь |давай (?:поболтаем|поговорим)|прикинь|смешно|жесть|охренеть|ахуенно|хаха)/.test(t)) {
        level=CHAT;reason='Разговор';
      }
    } else if (count) reason='Вложение';
    else if (pending) reason='Продолжение с переданной историей';

    if (chain && prior!=null && !pending && (!count || prior>=HIGH) && !lookup && (level<HIGH || prior>level)) {
      const next = Math.max(prior,level>=HIGH?level:CHAT);
      return result(next,'Продолжение предыдущей задачи');
    }
    return result(level,reason);
  }

  function fromMessage(item) {
    const parts = Array.isArray(item?.content) ? item.content : [];
    const raw = parts.filter(p=>p.type==='text').map(p=>p.text||'').join('\n');
    const [body, paths] = raw.split('\n\nФайлы на телефоне:\n');
    const pending = body.startsWith('Контекст разговора с другой моделью');
    const text = pending ? body.split('\n\nНовое сообщение пользователя:\n').pop() : body;
    const files = Math.max(paths?.trim().split('\n').length||0,parts.filter(p=>/image|audio/i.test(p.type)).length);
    return {text,files,pending};
  }

  // Rebuild only a small, thread-local class on resume. Never save prompts.
  function restore(thread, work=false) {
    let previous=null;
    for (const turn of (thread?.turns||[]).slice(-12)) {
      for (const item of turn.items||[]) {
        if(item.type!=='userMessage')continue;
        const request=fromMessage(item);
        if(request.text||request.files)previous=classify({...request,work,previous}).context;
      }
    }
    return previous;
  }

  function visible(models) {
    return (models||[]).filter(m=>m && !m.hidden && typeof m.model==='string' && m.model);
  }
  async function catalog(fetchPage) {
    const seen=new Set(), items=[];
    let cursor;
    do {
      const page=await fetchPage({limit:100,...(cursor?{cursor}:{})});
      if(!Array.isArray(page?.data))throw Error('Список моделей недоступен');
      items.push(...page.data);
      cursor=page.nextCursor;
      if(cursor && seen.has(cursor))throw Error('Страница моделей повторилась');
      seen.add(cursor);
    } while (cursor && items.length<500 && seen.size<10);
    return visible(items);
  }

  function choose({models=[],settings={},...request}) {
    const decision=classify(request);
    const auto=settings['eva-auto-model']!=='0';
    const savedEffort=settings['eva-main-effort']||'default';
    const list=visible(models);
    const find=name=>list.find(m=>m.model===name);
    const saved=settings['eva-codex-model'];
    const main=find(saved)||list.find(m=>m.isDefault)||list[0];
    const declared=main?.supportedReasoningEfforts||[];
    const requested=!declared.length || declared.some(r=>r.reasoningEffort===savedEffort)?savedEffort:'default';
    const tier=tiers[decision.level];
    const isLight=main?.model===light||main?.model==='gpt-5.6-luna';
    let selected=main;
    if(auto && !isLight && main) {
      if(tier.model==='luna')selected=find(light)||find(standard)||main;
      else if(tier.model==='sol')selected=find(standard)||main;
    }
    const model=selected?.model||saved;
    const supported=(selected?.supportedReasoningEfforts||[]).map(r=>r.reasoningEffort).filter(Boolean);
    const defaultEffort=selected?.defaultReasoningEffort;
    const fallback=!supported.length || supported.includes(defaultEffort)?defaultEffort:supported[0];
    let effort=supported.includes(requested)?requested:fallback;
    let reason=auto?decision.reason:'Ручной выбор';
    if(!selected) {
      reason='Каталог недоступен, использую настройки чата';
      if(model && efforts.includes(requested) && (!auto || requested!=='ultra'))effort=requested;
    } else if(auto) {
      // The manual value is an upper bound. Never auto-enable delegation.
      const ceiling=efforts.includes(requested)?efforts.indexOf(requested):efforts.indexOf('xhigh');
      const target=Math.min(ceiling,efforts.indexOf(tier.effort));
      const usable=efforts.filter(e=>supported.includes(e)&&e!=='ultra');
      const lower=usable.filter(e=>efforts.indexOf(e)<=target);
      effort=lower.at(-1)||usable[0]||(fallback!=='ultra'?fallback:undefined);
      if(effort && effort!==tier.effort)reason+=ceiling<efforts.indexOf(tier.effort)?' · задан предел':' · доступный уровень';
    } else if(savedEffort!=='default' && effort!==savedEffort)reason+=' · доступный уровень';
    return {...decision,reason,options:{...(model?{model}:{}),...(effort?{effort}:{})}};
  }

  return {classify,restore,fromMessage,choose,catalog,tiers};
});
