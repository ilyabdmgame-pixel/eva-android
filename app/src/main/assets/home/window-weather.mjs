const WIDTH=384,HEIGHT=168;
const moving=new Set(['rain','storm','snow','wind']);
export const windowWeatherMoves=(climate,reduced)=>!reduced&&moving.has(climate.weather);
const noise=(i,salt)=>Math.abs((Math.sin(i*127.1+salt*311.7)*43758.5453)%1);
const palettes={
 spring:{sky:'#93c8ca',horizon:'#f5e1b6',ridge:'#86a69b',hill:'#66937d',field:'#a6bb77',wood:'#635c57',shade:'#b4788a',leaf:'#ecb9bd',tips:'#ffe3d4'},
 summer:{sky:'#70b8d5',horizon:'#e9e9bd',ridge:'#779caa',hill:'#5b897c',field:'#8eaa58',wood:'#524f49',shade:'#476d51',leaf:'#6c9352',tips:'#b1c56e'},
 autumn:{sky:'#95b8c2',horizon:'#f5d6a5',ridge:'#9a9e97',hill:'#a18e66',field:'#c7a466',wood:'#5c4d47',shade:'#995934',leaf:'#d98945',tips:'#f1bb64'},
 winter:{sky:'#9cbccc',horizon:'#f1dec9',ridge:'#abbac4',hill:'#8c9fa7',field:'#e4e6d9',wood:'#645d60',shade:'#7b8190',leaf:'#becad0',tips:'#f6f1db'}
};
function pixel(ctx,x,y,w,h,color){
 ctx.fillStyle=color;ctx.fillRect(2*Math.round(x),2*Math.round(y),2*w,2*h);
}
function oval(ctx,x,y,rx,ry,color){
 for(let dy=-ry;dy<=ry;dy++){
   const dx=Math.round(rx*Math.sqrt(Math.max(0,1-dy*dy/(ry*ry))));
   pixel(ctx,x-dx,y+dy,2*dx+1,1,color);
 }
}
function cloud(ctx,x,y,w,color){
 pixel(ctx,x,y,w,3,color);pixel(ctx,x+w*.12,y-2,w*.68,2,color);
 pixel(ctx,x+w*.35,y-5,w*.32,3,color);
}
function branch(ctx,x,y,dx,dy,width,color){
 const steps=Math.max(Math.abs(dx),Math.abs(dy));
 for(let k=0;k<=steps;k++)pixel(ctx,x+dx*k/steps,y+dy*k/steps,width,2,color);
}
function orchard(ctx,x,y,size,season,p){
 const scale=v=>Math.round(v*size),wood=p.wood;
 branch(ctx,x,y,scale(1),-scale(27),Math.max(1,scale(3)),wood);
 for(const [dx,dy,h] of [[-13,-15,11],[11,-17,17],[-6,-15,25],[7,-9,30]]){
   const bx=x+scale(dx),by=y-scale(h)+scale(dy);
   branch(ctx,x+1,y-scale(h),scale(dx),scale(dy),Math.max(1,scale(2)),wood);
   if(season==='winter'){
     branch(ctx,bx,by,-scale(4),-scale(5),1,wood);
     branch(ctx,bx,by,scale(2),-scale(6),1,wood);
     pixel(ctx,bx,by,Math.max(2,scale(4)),1,p.tips);continue;
   }
   oval(ctx,bx,by,scale(10),scale(7),p.shade);
   oval(ctx,bx-scale(1),by-scale(2),scale(9),scale(6),p.leaf);
   pixel(ctx,bx-scale(6),by-scale(5),scale(6),2,p.tips);
 }
}
function landscape(ctx,{daylight,weather,season,sunPosition=.5}){
 const p=palettes[season],cloudy=weather!=='clear'&&weather!=='wind',winter=season==='winter';
 pixel(ctx,0,0,192,84,p.sky);
 for(let i=0;i<8;i++){ctx.globalAlpha=(i+1)/10;pixel(ctx,0,21+i*4,192,4,p.horizon);}
 ctx.globalAlpha=1;
 if(daylight<.24){
   pixel(ctx,0,0,192,60,'#253751');
   if(!cloudy){
     for(let i=0;i<28;i++)pixel(ctx,noise(i,5)*190,noise(i,9)*35,1,1,'#c2cacd');
     oval(ctx,118,15,7,7,'#eee1b9');oval(ctx,121,12,6,6,'#253751');
   }
 }else if(!cloudy&&sunPosition>0&&sunPosition<1){
   const x=38+120*sunPosition,y=43-31*Math.sin(Math.PI*sunPosition);
   ctx.globalAlpha=.23;oval(ctx,x,y,11,10,'#fff0c1');ctx.globalAlpha=1;
   oval(ctx,x,y,6,6,'#fff2bf');
 }
 if(cloudy){
   ctx.globalAlpha=weather==='storm'?.68:.36;
   pixel(ctx,0,0,192,62,weather==='storm'?'#485873':'#8798aa');ctx.globalAlpha=1;
 }
 const overcast=weather==='storm'?'#607080':cloudy?'#aab7bf':'#f3edda';
 if(daylight>.24||cloudy)for(let i=0;i<(cloudy?9:3);i++)
   cloud(ctx,(i*67+11)%192-13,8+(i*11)%24,cloudy?45+i%3*9:17+i*4,overcast);
 for(let x=0;x<192;x+=2){
   const far=Math.round(44+7*Math.sin(x*.038)+4*Math.cos(x*.091));
   const hill=Math.round(55+4*Math.sin(x*.045+2)+3*Math.cos(x*.08));
   pixel(ctx,x,far,2,84-far,p.ridge);pixel(ctx,x,hill,2,84-hill,p.hill);
   if(winter)pixel(ctx,x,far,2,2,'#e1e4dc');
   const field=Math.round(66+.032*x+2*Math.cos(x*.06));
   pixel(ctx,x,field,2,84-field,p.field);
 }
 // A distant cottage fixes the scale of the near tree and the moving precipitation.
 pixel(ctx,111,53,13,9,winter?'#adb5b7':'#d5bb93');
 for(let i=0;i<5;i++)pixel(ctx,109+i,52-i,17-i*2,1,winter?'#e4e7df':'#8d6453');
 pixel(ctx,114,55,2,3,daylight<.35?'#ffd584':'#646d6c');
 for(let j=0;j<3;j++){
   const x=157+j*12,y=64+j%2*4;pixel(ctx,x,y-22,2,23,p.wood);
   for(let i=0;i<4;i++){const w=2+i*2;pixel(ctx,x-w,y-24+i*5,w*2+2,5,winter?'#748e87':'#496c57');if(winter)pixel(ctx,x-w,y-24+i*5,w*2,2,'#d7e2da');}
 }
 orchard(ctx,22,82,1.22,season,p);orchard(ctx,69,67,.53,season,p);
 if(daylight<1){
   ctx.globalAlpha=(1-daylight)*.55;pixel(ctx,0,0,192,84,'#12203c');ctx.globalAlpha=1;
   if(daylight<.35)pixel(ctx,114,55,2,3,'#e8c486');
 }
 if(weather==='fog'){
   for(const [y,h,a] of [[24,16,.21],[40,11,.48],[51,10,.64],[61,12,.43],[73,11,.2]]){
     ctx.globalAlpha=a;pixel(ctx,0,y,192,h,'#d5dedd');
   }
   ctx.globalAlpha=1;
 }
}
export function windowWeather(){
 const scenery=document.createElement('canvas'),image=document.createElement('canvas');
 const base=scenery.getContext('2d'),ctx=image.getContext('2d');
 let lastKey='',lastFrame=-1,density=0;
 function draw(t,climate,reduced,screenWidth=WIDTH){
   const nextDensity=screenWidth>(density===2?WIDTH*.88:WIDTH*1.05)?2:1;
   if(density!==nextDensity){
     density=nextDensity;
     for(const [canvas,context] of [[scenery,base],[image,ctx]]){
       canvas.width=WIDTH*density;canvas.height=HEIGHT*density;
       context.setTransform(density,0,0,density,0,0);context.imageSmoothingEnabled=false;
     }
     lastKey='';lastFrame=-1;
   }
   const key=[climate.weather,climate.season,Math.round(climate.daylight*24),Math.round((climate.sunPosition??.5)*55)].join('/');
   const animated=windowWeatherMoves(climate,reduced),frame=animated?Math.floor(t/110):0;
   if(key===lastKey&&frame===lastFrame)return null;
   if(key!==lastKey){landscape(base,climate);lastKey=key;}
   lastFrame=frame;ctx.drawImage(scenery,0,0,WIDTH,HEIGHT);
   const {weather,season,daylight}=climate;
   if(moving.has(weather)){
     const snow=weather==='snow',wind=weather==='wind',storm=weather==='storm',clock=frame*.11;
     const count=wind?13:snow?43:storm?76:49;
     ctx.globalAlpha=.52+.36*daylight;
     for(let i=0;i<count;i++){
       const y=(noise(i,10)*95+clock*(wind?7:snow?11+i%6:52+i%25))%95-5;
       const dx=clock*(wind?27:storm?-36:snow?3:-13);
       const x=((noise(i,12)*192+dx+Math.sin(clock+i)*2)%192+192)%192;
       if(snow)pixel(ctx,x,y,1+i%3,1+i%2,'#fff8ec');
       else if(wind)pixel(ctx,x,y,4+i%3,1+i%2,season==='winter'?'#ebf3ee':palettes[season].tips);
       else {const tint=storm?'#c5dae9':'#d2e2e8';pixel(ctx,x,y,1,3,tint);pixel(ctx,x-1,y+3,1,storm?5:3,tint);}
     }
     ctx.globalAlpha=1;
     if(storm&&animated&&frame%117===49){ctx.fillStyle='#dee5ef25';ctx.fillRect(0,0,WIDTH,HEIGHT);}
   }
   return image;
 }
 draw.invalidate=()=>{lastFrame=-1;lastKey='';};
 return draw;
}
