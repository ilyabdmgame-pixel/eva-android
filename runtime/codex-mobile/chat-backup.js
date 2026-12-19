'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib');
const {pipeline}=require('stream/promises');
const MAGIC=Buffer.from('EVACHAT1'), CHECK=Buffer.from('Eva encrypted chat backup verification v1');
function createBackupManager({directory='/sdcard/Documents/Codex/Ева-резерв-чаты',sessionsDir='/root/.codex/sessions',recoveryDir='/root/.codex/eva-chat-recovery'}={}){
 let key=null,busy=false,queued=false,lastError='',lastSuccess=null,timer=null,localQueue=Promise.resolve();
 const derive=(pass,salt)=>new Promise((resolve,reject)=>crypto.scrypt(pass,salt,32,(e,k)=>e?reject(e):resolve(k)));
 const atomic=(file,data)=>{const tmp=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';try{fs.writeFileSync(tmp,data,{mode:0o600,flag:'wx'});fs.renameSync(tmp,file)}finally{try{fs.unlinkSync(tmp)}catch{}}};
 async function unlock(pass){if(typeof pass!=='string'||pass.length<10||pass.length>1024)throw Error('Пароль должен содержать от 10 до 1024 символов');fs.mkdirSync(directory,{recursive:true});const file=path.join(directory,'проверка-пароля.json');let next;
  if(fs.existsSync(file)){try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(v.version!==1||typeof v.salt!=='string')throw Error();next=await derive(pass,Buffer.from(v.salt,'base64'));const decipher=crypto.createDecipheriv('aes-256-gcm',next,Buffer.from(v.iv,'base64'));decipher.setAuthTag(Buffer.from(v.tag,'base64'));const plain=Buffer.concat([decipher.update(Buffer.from(v.data,'base64')),decipher.final()]);if(!crypto.timingSafeEqual(plain,CHECK))throw Error()}catch{if(next)next.fill(0);throw Error('Неверный пароль или повреждён файл проверки')}}
  else{const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12);next=await derive(pass,salt);const cipher=crypto.createCipheriv('aes-256-gcm',next,iv),data=Buffer.concat([cipher.update(CHECK),cipher.final()]);const payload=JSON.stringify({version:1,salt:salt.toString('base64'),iv:iv.toString('base64'),data:data.toString('base64'),tag:cipher.getAuthTag().toString('base64')});try{fs.writeFileSync(file,payload,{mode:0o600,flag:'wx'})}catch(e){next.fill(0);throw e}}
  if(key)key.fill(0);key=next;snapshots.clear();lastError='';return status()}
 function lock(){if(key)key.fill(0);key=null;clearTimeout(timer);return status()}
 function status(){return {unlocked:!!key,busy,lastError,lastSuccess,configured:fs.existsSync(path.join(directory,'проверка-пароля.json'))}}
 function list(dir,out=[]){if(!fs.existsSync(dir))return out;for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory())list(f,out);else if(e.isFile()&&/^rollout-.*\.jsonl$/.test(e.name))out.push(f)}return out}
 function lastComplete(file,size){const fd=fs.openSync(file,'r');try{let pos=size;const buf=Buffer.alloc(65536);while(pos>0){const n=Math.min(pos,buf.length);pos-=n;fs.readSync(fd,buf,0,n,pos);const i=buf.lastIndexOf(10,n-1);if(i>=0)return pos+i+1}return 0}finally{fs.closeSync(fd)}}
 async function encryptStream(input,dest){if(!key)throw Error('Сначала разблокируйте резервные копии');const current=Buffer.from(key),iv=crypto.randomBytes(12),tmp=dest+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';let ok=false;try{fs.writeFileSync(tmp,Buffer.concat([MAGIC,iv]),{mode:0o600,flag:'wx'});const cipher=crypto.createCipheriv('aes-256-gcm',current,iv);await pipeline(input,zlib.createGzip({level:3}),cipher,fs.createWriteStream(tmp,{flags:'a'}));fs.appendFileSync(tmp,cipher.getAuthTag());const fd=fs.openSync(tmp,'r');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}if(fs.existsSync(dest)){const previous=dest.replace(/\.gcm$/,'.prev.gcm');fs.renameSync(dest,previous)}fs.renameSync(tmp,dest);ok=true}finally{current.fill(0);if(!ok)try{fs.unlinkSync(tmp)}catch{}}}
 // Cache only successfully encrypted snapshots for this unlocked session.
 const snapshots=new Map();
 async function backupSessions(){
  if(!key)return;
  if(busy){queued=true;return}
  busy=true;
  lastError='';
  try{
   for(const file of list(sessionsDir)){
    if(!key)break;
    const stat=fs.statSync(file,{bigint:true});
    const stamp=[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
    const name=path.basename(file).replace(/\.jsonl$/,'.jsonl.gz.gcm');
    const dest=path.join(directory,name);
    if(snapshots.get(file)===stamp&&fs.existsSync(dest))continue;
    const end=lastComplete(file,Number(stat.size));
    if(!end)continue;
    await encryptStream(fs.createReadStream(file,{start:0,end:end-1}),dest);
    snapshots.set(file,stamp);
   }
   lastSuccess=new Date().toISOString();
  }catch(e){
   lastError=String(e.message||e);
   throw e;
  }finally{
   busy=false;
   if(queued&&key){queued=false;schedule()}
  }
 }
 function schedule(){if(!key)return;clearTimeout(timer);timer=setTimeout(()=>backupSessions().catch(e=>console.error('Резерв чатов:',e.message)),2000);timer.unref?.()}
 async function backupLocal(data){if(!key)throw Error('Сначала разблокируйте резервные копии');if(typeof data!=='string'||Buffer.byteLength(data)>8*1024*1024)throw Error('История внешних моделей слишком велика');JSON.parse(data);const work=localQueue.catch(()=>{}).then(async()=>{const {Readable}=require('stream');await encryptStream(Readable.from([Buffer.from(data)]),path.join(directory,'внешние-чаты.json.gz.gcm'));lastSuccess=new Date().toISOString();lastError=''});localQueue=work;return work}
 // Never extract into the live session tree. All choices refer to a specific
 // revision of an existing regular file, even if an automatic backup rotates it.
 const revision=(name,stat)=>crypto.createHash('sha256')
  .update([name,stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join('\0')).digest('hex');
 async function inventory(){
  let files;
  try{files=await fs.promises.readdir(directory,{withFileTypes:true})}
  catch(error){if(error.code!=='ENOENT')throw error;return []}
  const out=[];
  for(const entry of files){
   const name=entry.name;
   if(!entry.isFile()||!/^.+\.gz(?:\.prev)?\.gcm$/.test(name))continue;
   let stat;
   try{stat=await fs.promises.lstat(path.join(directory,name))}
   catch(error){if(error.code==='ENOENT')continue;throw error}
   if(!stat.isFile())continue;
   out.push({name,id:revision(name,stat),previous:name.endsWith('.prev.gcm'),bytes:stat.size,at:stat.mtimeMs});
  }
  return out.sort((a,b)=>b.at-a.at);
 }
 async function summary(){
  const rows=await inventory(),previous=rows.filter(r=>r.previous).length;
  return {...status(),count:rows.length-previous,previous,bytes:rows.reduce((n,r)=>n+r.bytes,0),
   latest:rows.length?new Date(rows[0].at).toISOString():null,
   ...(key?{copies:rows.map(({name,...entry})=>({...entry,
    label:name==='внешние-чаты.json.gz.gcm'||name==='внешние-чаты.json.gz.prev.gcm'?'Внешние чаты':
      'Чат · '+name.replace(/\.jsonl\.gz(?:\.prev)?\.gcm$/,'').slice(-8)}))}:{})};
 }
 async function decryptFile(src,dest,expected){
  if(!key)throw Error('Сначала разблокируйте резервные копии');
  const current=Buffer.from(key),tmp=dest+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';
  let input;
  try{
   input=await fs.promises.open(src,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
   const stat=await input.stat(),size=stat.size;
   if(!stat.isFile()||(expected&&revision(path.basename(src),stat)!==expected))throw Error('Список копий изменился. Выбери копию заново.');
   if(size<36)throw Error('Файл слишком мал');
   const head=Buffer.alloc(20),tag=Buffer.alloc(16);
   await input.read(head,0,20,0);await input.read(tag,0,16,size-16);
   if(!head.subarray(0,8).equals(MAGIC))throw Error('Неверный формат');
   const d=crypto.createDecipheriv('aes-256-gcm',current,head.subarray(8));
   d.setAuthTag(tag);
   // Limit the expanded data as well as checking free space up front.
   const {Transform}=require('node:stream');
   let remaining=await available(path.dirname(dest));
   const budget=new Transform({transform(chunk,encoding,next){
    remaining-=chunk.length;
    next(remaining<0?Error('Недостаточно места для извлечения копии'):null,chunk);
   }});
   await pipeline(input.createReadStream({start:20,end:size-17,autoClose:false}),d,zlib.createGunzip(),budget,
    fs.createWriteStream(tmp,{flags:'wx',mode:0o600}));
   await fs.promises.copyFile(tmp,dest,fs.constants.COPYFILE_EXCL);
  }finally{
   current.fill(0);
   await input?.close();
   await fs.promises.rm(tmp,{force:true});
  }
 }
 async function available(folder){
  const stat=await fs.promises.statfs(folder);
  // A verified temporary file and an exclusive copy coexist until commit.
  return Math.floor((stat.bavail*stat.bsize-16*1024*1024)/2);
 }
 let extracting=false;
 async function recoverAll(selection){
  if(!key)throw Error('Сначала разблокируйте резервные копии');
  if(extracting)throw Error('Извлечение уже идёт');
  extracting=true;
  let dest;
  try{
   let files=await inventory();
   if(selection!==undefined){
    if(!Array.isArray(selection)||!selection.length)throw Error('Выбери копию');
    const chosen=new Set(selection);
    files=files.filter(f=>chosen.has(f.id));
    if(files.length!==chosen.size)throw Error('Список копий изменился. Выбери копию заново.');
   }
   if(!files.length)throw Error('Зашифрованных копий пока нет');
   await fs.promises.mkdir(recoveryDir,{recursive:true,mode:0o700});
   if(await available(recoveryDir)<files.reduce((n,f)=>n+f.bytes,0))throw Error('Недостаточно места для извлечения копий');
   dest=await fs.promises.mkdtemp(path.join(recoveryDir,'restored-'));
   for(const {name,id,previous} of files){
    const out=name.replace(/\.gz(?:\.prev)?\.gcm$/,'')+(previous?'.previous':'');
    if(!out||out==='.'||out==='..')throw Error('Некорректное имя копии');
    await decryptFile(path.join(directory,name),path.join(dest,out),id);
   }
   return {count:files.length,path:dest};
  }catch(error){
   if(dest)await fs.promises.rm(dest,{recursive:true,force:true});
   throw error;
  }finally{extracting=false}
 }
 return {unlock,lock,status,summary,backupSessions,backupLocal,schedule,decryptFile,recoverAll};
}
module.exports={createBackupManager};
