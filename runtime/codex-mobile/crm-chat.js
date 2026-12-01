#!/usr/bin/env node
'use strict';
const fs=require('fs');
const path=require('node:path');
async function main(){
 if(process.argv.length!==2)throw Error('Команда не принимает параметры');
 const url=new URL(fs.readFileSync(path.join(__dirname,'current-url'),'utf8').trim());
 if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!/^\d+$/.test(url.port))throw Error('Неверный адрес локального интерфейса');
 const token=url.hash.slice(1);if(!/^[0-9a-f]{48}$/.test(token))throw Error('Не удалось прочитать ключ локального интерфейса');
 url.hash='';url.pathname='/ui/open-thread';url.search='';
 const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','x-codex-token':token},signal:AbortSignal.timeout(8000)});
 const data=await res.json();if(!res.ok)throw Error(data.error||'Не удалось запросить переход');
 console.log('Запрос на переход в чат CRM передан открытому интерфейсу. Переход может отложиться, если в чате есть черновик или идёт отправка.');
}
main().catch(e=>{console.error('Ошибка: '+e.message);process.exitCode=1});
