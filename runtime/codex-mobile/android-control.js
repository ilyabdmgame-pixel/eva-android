#!/usr/bin/env node
'use strict';
const {execFile}=require('child_process');
const {promisify}=require('util');
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const exec=promisify(execFile);
const adb=process.env.EVA_ADB_BIN || '/usr/bin/adb';
const config=process.env.EVA_ADB_CONFIG || '/root/codex-mobile/.adb-device.json';
async function run(args,opts={}) { try { return await exec(adb,args,{timeout:30000,maxBuffer:16*1024*1024,...opts}); } catch(e) { throw Error((e.stderr?.toString().trim()||e.stdout?.toString().trim()||e.message).slice(0,500)); } }
function port(value){if(!/^\d{1,5}$/.test(value||'')||+value<1||+value>65535)throw Error('Укажите порт от 1 до 65535');return value;}
function coordinate(value){if(!/^\d{1,5}$/.test(value||''))throw Error('Координаты должны быть неотрицательными целыми числами');return value;}
async function devices(){const {stdout}=await run(['devices']);return stdout.split('\n').slice(1).map(s=>s.trim().split(/\s+/)).filter(x=>x[0]&&x[1]).map(([id,state])=>({id,state}));}
async function connection() {
  let saved;
  try { saved = JSON.parse(fs.readFileSync(config, 'utf8')).port; }
  catch (error) { if (error.code !== 'ENOENT') throw Error('Не удалось прочитать сохранённый порт ADB.'); }
  let list = await devices();
  const local = list.filter(entry => /^127\.0\.0\.1:\d+$/.test(entry.id) && entry.state === 'device');
  const id = saved ? '127.0.0.1:' + port(String(saved)) : local.length === 1 ? local[0].id : null;
  if (!id) return {list, error:'Нет однозначного подключения. Укажите порт: android-control.js connect ПОРТ'};
  if (local.some(entry => entry.id === id)) return {id, list};
  try { await run(['connect', id]); }
  catch (error) { return {list, error:error.message}; }
  list = await devices();
  if (list.some(entry => entry.id === id && entry.state === 'device')) return {id,list};
  return {list,error:'Телефон не подключён. Проверьте беспроводную отладку и текущий порт в настройках Android.'};
}
async function selected() {
  const state = await connection();
  if (state.error) throw Error(state.error);
  return state.id;
}
async function ui(prefix, cmd, args) {
  const [pkg, id] = args;
  const tap = cmd === 'tap-id';
  if (args.length !== (tap ? 2 : 1) || !/^[a-zA-Z]\w*(?:\.[a-zA-Z]\w*)*$/.test(pkg) ||
      (tap && (!id || id.length > 255))) throw Error('Укажи пакет Android' + (tap ? ' и точный resource-id.' : '.'));
  const {stdout:xml} = await run([...prefix,'exec-out','uiautomator','dump','/dev/tty']);
  const parsed = require('node:child_process').spawnSync('python3',
    [path.join(__dirname,'android-ui.py'),...args],{input:xml,encoding:'utf8',timeout:5000,maxBuffer:4*1024*1024});
  if (parsed.error || parsed.status !== 0) throw Error(parsed.error?.message || parsed.stderr.trim() || 'Не удалось прочитать экран.');
  if (!tap) { console.log(parsed.stdout.trim()); return; }
  const point=JSON.parse(parsed.stdout);
  const {stdout:activities}=await run([...prefix,'shell','dumpsys','activity','activities']);
  const focused=activities.match(/topResumedActivity=[^\n]*?\bu\d+\s+([^/\s]+)\//) ||
    activities.match(/mResumedActivity[^\n]*?\bu\d+\s+([^/\s]+)\//);
  if (focused?.[1] !== pkg) throw Error('Активное приложение сменилось. Нажатие отменено.');
  await run([...prefix,'shell','input','tap',...point.map(String)]);
  console.log('Нажатие передано Android.');
}
// These commands only read what shell can see on an already paired device.
const reports = {
  apps: ['pm','list','packages','--user','0','-3'],
  foreground: ['dumpsys','activity','activities'],
  'home-role': ['cmd','role','get-role-holders','--user','0','android.app.role.HOME'],
  memory: ['cat','/proc/meminfo'],
  thermal: ['dumpsys','thermalservice'],
  services: ['dumpsys','activity','services','--brief']
};
async function report(prefix,cmd,args){
  if(args.length)throw Error('Отчёт не принимает параметры');
  const {stdout}=await run([...prefix,'shell',...reports[cmd]]);
  if(/^(?:Error:|Unknown command|Can't find service|Permission Denial)/im.test(stdout))throw Error(stdout.trim().slice(0,250));
  if(cmd==='foreground'){
    const line=stdout.split('\n').find(s=>/topResumedActivity|mResumedActivity|ResumedActivity:/.test(s));
    if(!line)throw Error('Android не сообщил активное приложение');
    console.log(line.trim());
  }else console.log(stdout.trim());
}
async function main(){const [cmd,...args]=process.argv.slice(2);if(cmd==='status'){const {list,error}=await connection();console.log(JSON.stringify({devices:list.filter(x=>/^127\.0\.0\.1:\d+$/.test(x.id)),...(error?{error}: {})},null,2));return;}if(cmd==='connect'){if(args.length!==1)throw Error('Укажите порт подключения из настроек беспроводной отладки');const p=port(args[0]),id='127.0.0.1:'+p;const result=await run(['connect',id]);if(!(await devices()).some(x=>x.id===id&&x.state==='device'))throw Error(result.stdout.trim()||'Не удалось подключиться');fs.writeFileSync(config,JSON.stringify({port:p})+'\n',{mode:0o600});console.log('Телефон подключён.');return;}const id=await selected();const prefix=['-s',id];if(cmd==='ui'||cmd==='tap-id')return ui(prefix,cmd,args);if(Object.hasOwn(reports,cmd))return report(prefix,cmd,args);if(cmd==='screenshot'){if(args.length)throw Error('Команда не принимает параметры');const {stdout}=await run([...prefix,'exec-out','screencap','-p'],{encoding:'buffer'});if(stdout.length<100||!stdout.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw Error('Android не вернул корректный снимок');const dir='/sdcard/Documents/Codex';fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,`Экран-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.png`);fs.writeFileSync(file,stdout,{flag:'wx'});console.log(file);return;}if(cmd==='screen'){if(args.length)throw Error('Команда не принимает параметры');const {stdout}=await run([...prefix,'exec-out','uiautomator','dump','/dev/tty']);let xml=stdout.slice(stdout.indexOf('<?xml'));if(!xml.startsWith('<?xml')||!xml.includes('</hierarchy>'))throw Error('Не удалось прочитать элементы экрана');xml=xml.slice(0,xml.indexOf('</hierarchy>')+12);xml=xml.replace(/<node\b[^>]*password="true"[^>]*>/g,s=>s.replace(/\b(text|content-desc)="[^"]*"/g,'$1="[скрыто]"'));console.log(xml);return;}if(cmd==='tap'){if(args.length!==2)throw Error('Укажите X и Y');await run([...prefix,'shell','input','tap',...args.map(coordinate)]);console.log('Нажатие передано Android.');return;}if(cmd==='swipe'){if(args.length<4||args.length>5)throw Error('Укажите X1 Y1 X2 Y2 и необязательную длительность в миллисекундах');const values=args.map(coordinate);if(values[4]&&(+values[4]<50||+values[4]>10000))throw Error('Длительность: от 50 до 10000 мс');await run([...prefix,'shell','input','swipe',...values]);console.log('Жест передан Android.');return;}if(cmd==='key'){const keys={back:'KEYCODE_BACK',home:'KEYCODE_HOME',enter:'KEYCODE_ENTER',recent:'KEYCODE_APP_SWITCH'};if(args.length!==1||!keys[args[0]])throw Error('Допустимые клавиши: back, home, enter, recent');await run([...prefix,'shell','input','keyevent',keys[args[0]]]);console.log('Нажатие клавиши передано Android.');return;}if(cmd==='text'){if(args.length!==1||!args[0]||!/^[a-zA-Z0-9 ]+$/.test(args[0])||args[0].length>500)throw Error('Пока поддерживаются только латинские буквы, цифры и пробелы (до 500 символов)');await run([...prefix,'shell','input','text',args[0].replace(/ /g,'%s')]);console.log('Ввод передан Android.');return;}throw Error('Команды: status, connect ПОРТ, ui ПАКЕТ, tap-id ПАКЕТ ID, apps, foreground, home-role, memory, thermal, services, screenshot, screen, tap X Y, swipe X1 Y1 X2 Y2 [мс], key back|home|enter|recent, text "текст"');}
module.exports={selected};
if(require.main===module)main().catch(e=>{console.error('Ошибка: '+e.message);process.exitCode=1;});
