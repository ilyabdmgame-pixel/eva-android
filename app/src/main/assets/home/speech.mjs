const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));

// Visual rhythm of a displayed line or an active speech range.
// Each vowel has a different opening and lip rounding. Stops leave the
// mouth closed. Paginated answers advance one word every 135 ms, so they
// get one beat per word instead of squeezing many syllables into a frame.
export function speechCues(text,start,limit,{word=false,rate=1,timed=false}={}){
 const beats=[];
 let length=0;
 for(const part of String(text).slice(0,4096).toLowerCase().match(/[а-яёa-z]+|[.,!?:…]/gu)??[]){
   if(/^[.,!?:…]$/.test(part)){length+=1.17;continue;}
   for(const letter of part.match(/[аоэиыуеяёюaeiou]/gu)??[]){
     const [opening,round]=/[аяa]/.test(letter)?[.91,.1]:/[оёo]/.test(letter)?[.71,.89]:
       /[уюu]/.test(letter)?[.49,1]:/[иыi]/.test(letter)?[.27,0]:[.5,.16];
     beats.push({at:length+.5,opening,round});
     length++;
     if(word)break;
   }
   length+=.22;
 }
 if(!beats.length)return null;
 const period=timed?clamp(limit/length,90,360):clamp(limit/length,145/rate,230/rate);
 const end=start+Math.min(length*period,limit);
 let cursor=0;
 return time=>{
   if(time<=start||time>=end)return null;
   const phase=(time-start)/period;
   let opening=0,round=0;
   while(cursor<beats.length&&beats[cursor].at<phase-.69)cursor++;
   while(cursor&&beats[cursor-1].at>=phase-.69)cursor--;
   for(let i=cursor;i<beats.length&&beats[i].at<=phase+.69;i++){
     const beat=beats[i];
     const d=Math.abs(phase-beat.at);
     if(d>=.69)continue;
     const intensity=.5+.5*Math.cos(Math.PI*d/.69);
     opening+=beat.opening*intensity;
     round+=beat.round*intensity;
   }
   if(!opening)return null;
   return [opening*Math.min(1,(end-time)/72,(time-start)/36),round];
 };
}

// Android TTS engines do not always provide word ranges. Use one bounded
// curve per started chunk in that case. Silero supplies its playback length.
export function voiceMotion(id,text,rate){
 let cue=null,offset=-1;
 const speed=Number.isFinite(rate)?clamp(rate,.5,2):1;
 function position({op,id:key,from,to,duration},now){
   if(key!==id||!(op==='voiceStart'||op==='voiceRange')||op==='voiceStart'&&from===offset||
     !Number.isInteger(from)||!Number.isInteger(to)||from<0||to<=from||to>text.length||from<offset)return;
   const timed=Number.isFinite(duration)&&duration>0;
   offset=from;
   cue=speechCues(text.slice(from,to),now,timed?duration:Infinity,{rate:speed,timed});
 }
 return {position,sample:time=>cue?.(time)??null};
}

export function bubblePosition(head,size,screen,obstacles){
  const {x,y}=head,{w,h}=size;
  if(x<8||x>screen.w-8||y<0||y>screen.h-8)return null;
  const ideal=y-h-13;
  const left=clamp(x-w/2,8,screen.w-w-8);
  const shifts=[left,clamp(x-w*.22,8,screen.w-w-8),clamp(x-w*.78,8,screen.w-w-8)];
  for(const rise of [0,18,35,52]){
    const top=ideal-rise;
    if(top<8)continue;
    for(const l of shifts){
      const box={x:l,y:top,w,h};
      if(obstacles.some(b=>overlap(box,b)))continue;
      return {...box,tail:clamp(x-l,9,w-9),length:Math.min(24,10+rise)};
    }
  }
  // With the close-up camera or a landscape viewport the toolbar can
  // occupy all the space above a speaker. Try both sides of their face.
  if(h+16<=screen.h){
    for(const side of ['right','left']){
      const l=side==='right'?x+36:x-w-36;
      if(l<8||l+w>screen.w-8)continue;
      for(const yOffset of [.5,.2,.8]){
        const top=clamp(y-h*yOffset,8,screen.h-h-8);
        const box={x:l,y:top,w,h};
        if(obstacles.some(b=>overlap(box,b)))continue;
        return {...box,side,tail:clamp(y-top,10,h-10),length:14};
      }
    }
  }
  return null;
}

export function createSpeech(layer,status,protectedElements){
  const lines=new Map();
  let noteUntil=0,serial=0,measuredAt=-Infinity,screen,protectedRects;
  function say(speaker,text,time,animate=true){
    let line=lines.get(speaker);
    if(!line){
      const el=document.createElement('div');
      el.className='speech-balloon';
      el.dataset.speaker=String(speaker);
      el.setAttribute('aria-live','polite');
      el.setAttribute('aria-atomic','true');
      layer.append(el);
      line={el};lines.set(speaker,line);
    }
    line.el.textContent=text;
    line.size=null;
    line.until=time+Math.min(6700,Math.max(3600,1600+text.length*48));
    line.cues=animate?speechCues(text,time,line.until-time):null;
    line.order=++serial;
  }
  function report(text,time){
    status.textContent=text;
    status.hidden=false;
    noteUntil=time+3900;
  }
  function clear(){
    for(const {el} of lines.values())el.remove();
    lines.clear();
  }
  function tick(time){
    let changed=false;
    for(const [speaker,line] of lines){
      if(time>=line.until){line.el.remove();lines.delete(speaker);changed=true;}
    }
    if(noteUntil&&time>=noteUntil){status.hidden=true;noteUntil=0;}
    return changed;
  }
  function layout(heads,canvas,streamBounds){
    if(!lines.size||layer.hidden)return;
    const t=performance.now();
    if(t-measuredAt>140){
      const viewport=canvas.getBoundingClientRect();
      if(screen?.w!==viewport.width||screen?.h!==viewport.height)for(const line of lines.values())line.size=null;
      screen={w:viewport.width,h:viewport.height};protectedRects=[];measuredAt=t;
      for(const el of protectedElements()){
        const r=el.getBoundingClientRect();
        if(r.width&&r.height)protectedRects.push({x:r.left-viewport.left-5,y:r.top-viewport.top-5,w:r.width+10,h:r.height+10});
      }
    }
    const rects=[...protectedRects];
    if(streamBounds)rects.push(streamBounds);
    for(const line of lines.values())line.size=line.size??{w:line.el.offsetWidth,h:line.el.offsetHeight};
    for(const [speaker,line] of [...lines].sort((a,b)=>b[1].order-a[1].order)){
      const head=heads.get(speaker);
      const placement=head&&bubblePosition(head,line.size,screen,rects);
      if(!placement){line.el.style.visibility='hidden';continue}
      line.el.style.visibility='visible';
      if(line.el.dataset.side!==(placement.side||''))line.el.dataset.side=placement.side||'';
      line.el.style.setProperty('--bubble-x',placement.x+'px');
      line.el.style.setProperty('--bubble-y',placement.y+'px');
      line.el.style.setProperty('--tail-x',placement.tail+'px');
      line.el.style.setProperty('--tail-height',placement.length+'px');
      rects.push(placement);
    }
  }
  return {say,report,clear,tick,layout,mouth:(speaker,t)=>lines.get(speaker)?.cues?.(t),
    stopMotion(){for(const line of lines.values())line.cues=null;},
    until:speaker=>lines.get(speaker)?.until||0,get waiting(){return lines.size>0||noteUntil>0}};
}
