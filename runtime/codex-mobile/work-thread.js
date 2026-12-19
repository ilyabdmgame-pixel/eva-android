'use strict';
const fs=require('node:fs');
const path=require('node:path');

// A new, empty Codex thread lives only in the server process until its first rollout.
// Reading an unloaded thread is not evidence that the conversation has disappeared.
function createWorkOpener(rpc,directory,ensureDirectory){
 const file=path.join(directory,'work-thread.json');
 let opening;
 async function resolve(){
  const cwd=ensureDirectory();
  let saved={};
  try{saved=JSON.parse(fs.readFileSync(file,'utf8'))}
  catch(error){if(error.code!=='ENOENT')throw error}
  if(saved.id){
   let current,missing=false;
   try{current=(await rpc('thread/read',{threadId:saved.id})).thread}
   catch(error){
    if(!/thread not loaded|thread not found|no rollout found/i.test(error.message))throw error;
    try{current=(await rpc('thread/resume',{threadId:saved.id})).thread}
    catch(resumeError){
     if(!/no rollout found|thread not found/i.test(resumeError.message))throw resumeError;
     missing=true;
    }
   }
   if(!missing){
    if(current?.id!==saved.id||current.cwd!==cwd)throw Error('Сохранённый рабочий чат относится к другой папке');
    return current.id;
   }
  }
  const {thread}=await rpc('thread/start',{cwd});
  if(!thread?.id||thread.cwd!==cwd)throw Error('Не удалось создать рабочий чат');
  const previous=new Set(saved.previousThreads||[]);
  if(saved.id)previous.add(saved.id);
  const temporary=file+'.tmp';
  fs.writeFileSync(temporary,JSON.stringify({id:thread.id,previousThreads:Array.from(previous)}),{mode:0o600});
  fs.renameSync(temporary,file);
  return thread.id;
 }
 return ()=>opening??=resolve().finally(()=>{opening=null});
}
module.exports={createWorkOpener};
