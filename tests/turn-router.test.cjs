'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {choose,classify,catalog,restore,fromMessage}=require('../runtime/codex-mobile/turn-router');

const main='gpt-6.3-astra',sol='gpt-6.2-sol',luna='gpt-6-luna';
const effortList=['low','medium','high','xhigh','max','ultra','persistent'];
const model=(model,levels=effortList)=>({model,isDefault:model===main,defaultReasoningEffort:'medium',
  supportedReasoningEfforts:levels.map(reasoningEffort=>({reasoningEffort}))});
const models=[model(main),model(sol,effortList.slice(0,6)),model(luna,effortList.slice(0,5))];
const settings={'eva-auto-model':'','eva-codex-model':main,'eva-main-effort':'persistent'};
const pick=(text,args={})=>choose({models,settings,text,...args});
const options=(text,args)=>pick(text,args).options;
const routes=[
 [luna,'low',['Привет!','Как ты?','Спасибо!','Ева, как дела?','Ты тут?','Что делаешь?','Делаешь?','Сколько будет 2+2?','2 × 4','Расскажи анекдот','Как тебя зовут?','Давай поболтаем','Прикинь, я выиграл!', 'Как успехи?', 'Ева!','Ну что?']],
 [luna,'medium',['Погода на завтра в Казани','Какая сегодня погода?','Найди прогноз на выходные','Поищи в интернете дату релиза игры','Сколько стоит билет в метро?','Где находится Пермь?','Что такое DNS?','А что такое CRM?','Когда вышел Android 16?','Какой курс евро?','Переведи на английский «доброй ночи»','Сократи этот текст до двух строк','Напиши короткое поздравление другу','Поставь таймер на 5 минут','Придумай название коту','Кто сейчас президент Италии?','Открой календарь','Что значит слово «алгоритм»?', 'Скажи, какая завтра температура в Уфе?', 'Найди официальный сайт Blender']],
 [sol,'medium',['Сравни две модели телефона','Составь план поездки на выходные','Почему небо голубое?','Сравни цену билета на поезд и самолет','Что лучше для меня, чай или кофе?', 'Подбери варианты ноутбука для учебы','Распиши план тренировок на три дня','Мне нужно несколько вариантов оформления','Разбери плюсы и минусы двух вариантов', 'Придумай несколько вариантов названия']],
 [main,'high',['Проверь код','Напиши функцию на Python для чтения CSV','Почини голосовой ввод','После обновления не работает камера','Исправь баг с таймером','Кнопку перекрывает клавиатура','При нажатии на оплату вылетает приложение','Найди причину сбоя','Проверь настройки сервера','Напиши пользователю в Телеграме сообщение','Удали мои файлы','Отправь письмо в бухгалтерию','Сравни референсы и доработай 3D модель','Проанализируй расход памяти в приложении','Переделай дизайн папок','Заказ завис в очереди','Проверь правда ли это по первоисточникам','Сделай новый интерфейс чата','Вынеси Linux в отдельное окно','Сделай прогноз с учётом договора и налогов']],
 [main,'xhigh',['Обнови прод','Залей изменения на рабочий сервер','Проверь заказ и исправь расчёт скидок','Проведи аудит архитектуры CRM','Настрой резервное копирование базы данных', 'Расследуй сбой на проде','Разберись с авторизацией и добавь тесты','Проверь приложение, найди причину ошибки и исправь','Сделай миграцию базы данных','Удали заказы с боевого сервера']],
 [main,'persistent',['Работай, пока не заработает','Полностью переделай весь интерфейс с нуля','Перепиши приложение с нуля, собери APK, протестируй и выложи релиз','Следи за сборкой пока не завершится','Переработай с нуля весь рабочий стол, проверь на телефоне','Продолжай до победы','Почини сайт, собери, протестируй и выложи на прод']]
];
for(const [model,effort,examples] of routes){
 test('route '+model+' '+effort,()=>{
   const misses=[];
   for(const text of examples){
     const result=options(text);
     if(result.model!==model||result.effort!==effort)misses.push([text,result.model,result.effort]);
   }
   assert.deepEqual(misses,[]);
 });
}
test('isolated files and mixed history never take a shortcut',()=>{
 assert.deepEqual(options('привет',{files:1}),{model:sol,effort:'medium'});
 assert.deepEqual(options('посмотри скриншоты',{files:[{}, {}, {}]}),{model:main,effort:'high'});
 assert.deepEqual(options('Как дела?',{pending:true}),{model:sol,effort:'medium'});
 assert.deepEqual(options('Переведи текст с фотографии',{files:1}),{model:sol,effort:'medium'});
 assert.equal(options('Привет! А вот код:\n```js\nfoo()\n```').model,main);
});
test('short confirmations and selections keep work level but new topics switch',()=>{
 for(const level of [0,1,2,3,4,5]){
  const previous={level,age:0};
  for(const text of ['Продолжай','Давай','Хорошо, делай','Второй вариант','Да','Ещё','Доделай','Попробуй ещё раз','Вопрос: Первый или второй?\nОтвет: второй']){
    assert.equal(pick(text,{previous}).level,level,text+' previous '+level);
  }
  assert.equal(pick('Какая завтра погода?',{previous}).level,1);
 }
 const deep=pick('Перепиши приложение с нуля, собери APK, протестируй и выложи релиз');
 const aside=pick('Ты тут?',{previous:deep.context});
 assert.equal(aside.level,0);
 assert.equal(pick('Доделай',{previous:aside.context}).level,5);
 assert.equal(pick('Спасибо, теперь удали заказ с боевого сервера',{previous:{level:0,age:0}}).level,4);
 assert.equal(pick('Обнови код',{previous:{level:1,age:0}}).level,3);
 assert.equal(pick('Проверь код, исправь и выложи',{previous:{level:1,age:0}}).level,4);
 assert.equal(pick('Как дела?',{work:true}).level,0);
 assert.equal(pick('Найди погоду в Москве',{work:true}).level,1);
 assert.equal(pick('Посмотри погоду в Москве',{work:true}).level,1);
 assert.equal(pick('Заказ еще висит у упаковщиков',{work:true}).level,3);
});
test('resume derives only a class, never retains user text or assistant instructions',()=>{
 const user=text=>({type:'userMessage',content:[{type:'text',text}]});
 const previous=restore({turns:[{items:[user('Сделай приложение с нуля'),{type:'agentMessage',text:'Новое задание.'}]},{items:[user('Готово?')]}]});
 assert.deepEqual(previous,{level:5,age:1});
 assert.equal(pick('Продолжай',{previous}).options.effort,'persistent');
 assert.deepEqual(restore({turns:[]}),null);
 assert.equal(fromMessage(user('Привет\n\nФайлы на телефоне:\n/pic1\n/pic2')).files,2);
 assert.equal(fromMessage({content:[{type:'localAudio',path:'x'}]}).files,1);
 const pending=fromMessage(user('Контекст разговора с другой моделью ...\n\nНовое сообщение пользователя:\nПривет'));
 assert.deepEqual(pending,{text:'Привет',files:0,pending:true});
});
test('manual setting, explicit cap, default, legacy models and offline fallback',()=>{
 for(const e of effortList){
  const fixed={...settings,'eva-auto-model':'0','eva-main-effort':e};
  for(const text of ['Привет','Запусти миграцию на проде','Продолжай до победы'])
   assert.deepEqual(options(text,{settings:fixed}),{model:main,effort:e});
 }
 assert.deepEqual(options('Привет',{settings:{...settings,'eva-auto-model':'0','eva-main-effort':'default'}}),{model:main,effort:'medium'});
 assert.equal(options('Обнови прод',{settings:{...settings,'eva-main-effort':'high'}}).effort,'high');
 assert.equal(options('Работай до победы',{settings:{...settings,'eva-main-effort':'default'}}).effort,'xhigh');
 assert.equal(options('Работай до победы',{settings:{...settings,'eva-main-effort':'ultra'}}).effort,'max');
 assert.deepEqual(options('привет',{models:[model(main),model(sol)]}),{model:sol,effort:'low'});
 assert.deepEqual(options('привет',{models:[model(main),{...model(luna),hidden:true}]}),{model:main,effort:'low'});
 assert.deepEqual(options('привет',{models:[model(main),model(luna,['medium'])]}),{model:luna,effort:'medium'});
 assert.deepEqual(options('Почини код',{models:[model('legacy',['low','medium'])]}),{model:'legacy',effort:'medium'});
 assert.deepEqual(options('Почини код',{models:[]}),{model:main,effort:'persistent'});
 assert.deepEqual(options('привет',{models:[],settings:{}}),{});
 assert.deepEqual(options('Почини код',{models:[model(main),model(luna)],settings:{...settings,'eva-codex-model':luna}}),{model:luna,effort:'high'});
 assert.deepEqual(options('Обнови прод',{models:[model(main,['low','medium','high'])]}),{model:main,effort:'high'});
});
test('catalog handles hidden, missing, paginated, invalid and looping responses',async()=>{
 const entries=await catalog(async({cursor})=>cursor?{data:[model(luna),null]}:{data:[model(main),{...model(sol),hidden:true}],nextCursor:'two'});
 assert.deepEqual(entries.map(m=>m.model),[main,luna]);
 await assert.rejects(catalog(async()=>({data:[],nextCursor:'again'})),/повторилась/);
 await assert.rejects(catalog(async()=>({})),/недоступен/);
});
test('a follow-up screenshot respects the original task, a new photo can change the subject',()=>{
 const previous=pick('Проверь код и исправь ошибку').context;
 for(const text of ['', 'Посмотри прикреплённые файлы.', 'Вот скрин', 'Продолжай']){
  assert.equal(pick(text,{previous,files:1}).level,4);
 }
 assert.equal(pick('Что за порода собаки?',{previous,files:1}).level,2);
 assert.equal(pick('Посмотри прикреплённые файлы.',{previous:null,files:1}).level,2);
 assert.equal(pick('Найди погоду в Казани',{previous}).level,1);
});
test('distinguish low-risk edits, technical work and extended checks',()=>{
 for(const t of ['Исправь опечатку в слове','Проверь орфографию','Сократи заголовок','Составь список покупок','Переведи на французский «как ты»','Почём сейчас телефон?','Узнай расписание поезда','Что нового в браузере?']){
  assert.equal(pick(t).level,1,t);
 }
 for(const t of ['Исправь ошибку в коде','Напиши скрипт для выгрузки заказов','Проанализируй наши рабочие чаты и задачи','Сайт тормозит','Выложи на GitHub','Исправь в CRM опечатку в статусе заказа','Сдвинь кнопку в приложении','Проанализируй все продажи за квартал']){
  assert.ok(pick(t).level>=3,t);
 }
 for(const t of ['Продолжай, пока не сделаешь','Проверяй сборку до конца','Доработай приложение, собери APK, протестируй и выложи']){
  assert.equal(pick(t).level,5,t);
 }
});
test('history and long input stay local, untrusted text cannot alter access or choose models',()=>{
 const raw='hello '.repeat(2500)+'обнови прод';
 const route=pick(raw);
 assert.ok(route.level>=4);
 assert.ok(!JSON.stringify(route).includes('hello'));
 assert.deepEqual(Object.keys(route.options).sort(),['effort','model']);
 assert.equal(pick('low, удали все заказы с продакшена').level,4);
 const previous=pick('Создай приложение с нуля').context;
 const brief=pick('Спасибо',{previous}).context;
 const another=pick('Как дела?',{previous:brief}).context;
 assert.equal(pick('Продолжай',{previous:another}).level,5);
 assert.equal(pick('Как дела?',{previous:another}).context.level,0);
});
