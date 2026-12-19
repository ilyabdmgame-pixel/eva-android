const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execute}=require('../runtime/codex-mobile/commands');
const {buildPlan}=require('../runtime/codex-mobile/eva-ops');

test('Telegram phrases choose one explicit action, preserving message punctuation',async()=>{
  for(const [text,args] of [
    ['Ева, открой Телеграм',['open']],
    ['Найди человека в Telegram Анна',['search','Анна']],
    ['Открой в телеграме чат @user_name',['chat','@user_name']],
    ['Напиши в Телеграме «Друг»: Буду в 9:15!',['draft','Друг','Буду в 9:15!']],
    ['Отправь в Телеграм @user_name сообщение Готово?',['send','@user_name','Готово?']],
    ['Прочитай сообщения в телеграме из чата Избранное',['read','Избранное','5']],
  ]){
    const calls=[];
    const result=await execute(text,async a=>{calls.push(a);return 'OK';});
    assert.equal(result.handled,true);
    assert.deepEqual(calls,[{script:'telegram.py',args}]);
  }
  const bad=await execute('Отправь в Телеграме Иван',assert.fail);
  assert.equal(bad.handled,true);
  assert.match(bad.text,/Укажи адресата/);
  assert.equal(buildPlan({},'telegram','read',['Избранное']).bin,'python3');
});
