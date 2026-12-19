import {evaClips,EVA_FPS} from './eva-clips.mjs';

// The shared Android profile describes a short head movement. Hands have a
// separate timeline, otherwise a 540 ms nod cuts the wave off mid-gesture.
const defaults={acknowledge:[540,.028,2],consider:[1080,-.035,-2.3],settle:[760,.018,1.2]};
const daytime=['hairTuck','ponder','shrug','hairTuck','ponder'];
const late=['yawn','hairTuck','ponder','yawn','shrug'];
export const gestures={
 wave:'Помахать рукой',hairTuck:'Поправить волосы',ponder:'Задуматься',shrug:'Пожать плечами',
 bow:'Поклониться',cheer:'Отпраздновать победу',yawn:'Зевнуть'
};
export function roomGesture(clip,start){
 if(!Object.hasOwn(gestures,clip))return null;
 return {kind:'gesture',start,curve:defaults.settle,clip,duration:evaClips[clip].count*1000/EVA_FPS};
}
export function roomReaction(profile,kind,start,body=true,index=0,night=false){
 const settings=profile?.[kind];
 const curve=Array.isArray(settings)&&settings.length===3&&settings.every(Number.isFinite)&&settings[0]>0?
   settings:defaults[kind];
 if(!curve)return null;
 const idle=night?late:daytime;
 const clip=!body?null:kind==='acknowledge'?'wave':kind==='consider'?'ponder':idle[index%idle.length];
 const duration=clip?evaClips[clip].count*1000/EVA_FPS:curve[0];
 return {kind,start,curve,clip,duration};
}

export function pulseExpression(pulse,time){
 if(!pulse)return null;
 const [duration,x,y]=pulse.curve;
 const phase=(time-pulse.start)/duration;
 if(phase<=0||phase>=1)return null;
 const amount=Math.sin(phase*Math.PI)**2;
 return {x:x*amount,y:y*amount*.019};
}

// Detailed mode keeps breathing and blinking alive even when there are no
// particles outside the window. The desktop has a much smaller render budget.
export function ambientInterval({reduced,desktop,weather,follow}){
 if(reduced)return Infinity;
 if(desktop)return 240;
 if(weather||follow)return 72;
 return 135;
}
