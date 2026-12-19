// Optional outings use their own actors, routes and clock. No room coordinates,
// furniture, schedule or currency are changed by an outing.
import {district,extent,localPath,roundRoute,route,paceRoute,surfaceAt,worldPoint,worldObjects} from './district.mjs';
import {approach,blocksActor} from './contact.mjs';
import {drawScenery,drawSurroundings} from './scenery.mjs';
import {buildingEdge,buildings,drawBuilding} from './buildings.mjs';
import {roomSeat,seatSample,seatMotion} from './seat-motion.mjs';
import {drawRoomModel} from './room-models.mjs';
import {finish,roomMesh} from './room-mesh.mjs';
import {atmosphere} from './atmosphere.mjs';
import {drawNotice} from './street-furniture.mjs';
import {streetLife} from './street-life.mjs';
import {people} from './citizens.mjs';
import {heading,walkHeading} from './orientation.mjs';
import {paletteFor,seasons,terrainState,windowSun} from './weather.mjs';
import {createEvaAnimator,uvz} from './eva-rig.mjs';
import {evaModel} from './eva-model.mjs';
import {inView,project} from './camera.mjs';
import {streetScale} from './city-textures.mjs';

const stops={
 cafe:{host:'asya',visit:'Ася и чай у окна',lines:[
   ['Свежие булочки. Кофейник, правда, уже устал.','Два чая. Один кофейнику.'],
   ['Поймала себя на том, что мешаю сахар в пустой чашке.','У тебя смена закончилась раньше, чем руки поняли.'],
   ['У окна освободился диван.','Беру. Принеси чай, пока я здесь не прописалась.']
 ],activities:[
   [83,'tea','Заглянуть в чашку','Чашка ещё тёплая. У окна как раз освободилось место.','ponder'],
   [84,'coffee','Заглянуть за стойку','Кофемашина шипит громче меня по утрам. Уважаю.','ponder'],
   [87,'plant','Осмотреть суккулент','Свежий листик. Ему здесь точно хватает света.','stoop'],
   [193,'wallArt','Прочитать меню','Круассан к чаю. Ладно, признаю поражение.','ponder']]},
 park:{host:'nika',spot:[-.97,.51],lantern:[451,1.42,-1.47],visit:'Ника рисует у фонтана',lines:[
   ['У фонтана каждые две минуты другой цвет.','Попробуй нарисовать брызги. Они вообще на месте не стоят.'],
   ['Постой так. Хочу поймать твой силуэт.','Ладно. Главное, оставь мне обе ноги.'],
   ['На этюде дерево влезло, а скамейка уже нет.','Предлагаю сесть на неё и подумать.']
 ],activities:[
   [125,'fountain','Подойти к фонтану','Отсюда видно, как вода разбивает отражение деревьев.','ponder'],
   [50,'notice','Заглянуть к велопарковке','Кто-то опять привязал замок к стойке и унёс велосипед.','shrug']]},
 shop:{host:'mio',visit:'Мио собирает букет',lines:[
   ['Две ленты, три заказа. Математика решила подраться.','Третьему букету повяжем бант из чека.'],
   ['Гортензия любит эту сторону витрины.','Я тоже. Тут свет мягче.'],
   ['Заказали букет, который простоит вечность.','Сложная у тебя конкуренция с обоями.']
 ],activities:[
   [73,'flowers','Рассмотреть букет','Коралловые лепестки на фоне зелени. Вот этот букет я бы забрала.','hairTuck'],
   [74,'plant','Проверить гортензию','У нижнего листа появилась маленькая почка.','stoop'],
   [192,'wallArt','Рассмотреть картину','Подсолнухи тут круглый год. Даже в декабре.','ponder']]},
 beach:{host:'ren',spot:[1.53,-.42],lantern:[452,.97,-1.69],visit:'Рэн и морские этюды',lines:[
   ['Вода на рисунке выглядит как синяя стена.','Добавь пару белых бликов. Уже будет мокрая стена.'],
   ['Уже третий раз волна стирает мою подпись на песке.','Редактор сегодня строгий.'],
   ['Чайка села ровно туда, где я рисовал лодку.','Теперь у лодки есть капитан.']
 ],activities:[
   [94,'shell','Послушать ракушку','Слышу море. Учитывая, где мы стоим, эксперимент так себе.','ponder'],
   [92,'radio','Покрутить настройку','Между двумя станциями поймала шум прибоя.','reach'],
   [97,'look','Дойти до спасательного круга','Издалека этот круг похож на огромный пончик.','shrug']]},
 street:{host:'kir',spot:[.98,.49],lantern:[453,.71,-2.86],visit:'Кир на почтовом маршруте',lines:[
   ['Запомнил двор по рыжему коту. Кот ушёл, я заблудился.','У тебя навигатор на самовыгуле.'],
   ['Посылка с надписью «Осторожно, хрупкое» весит семь кило.','Может, там самооценка.'],
   ['Забираю письма у доски объявлений.','Смотри, там ещё афиша выставки.']
 ],activities:[
   [31,'vending','Посмотреть ассортимент','Лимонад, вишня и кнопка возврата. Классика.','ponder'],
   [34,'flowers','Заглянуть в кашпо','Здесь даже ящик с цветами пережил утренний час пик.','stoop'],
   [53,'notice','Посмотреть объявления','Вечером в парке рисуют с натуры. Надо спросить у Ники про кисти.','hairTuck']]}
};
export const destinations=Object.entries(stops).map(([key,{visit}])=>({key,title:district(key).title,visit}));
const actorId=15;
const casualArt=new Set(['asya','nika','kir']);
const point=(p)=>({u:p.u,v:p.v,z:surfaceAt(p.u,p.v)});
const distance=(p,q)=>Math.hypot(p.u-q.u,p.v-q.v);
function nearestClear(p,blocked){
 if(!blocked(p.u,p.v))return p;
 for(let r=.12;r<3;r+=.12)for(let i=0;i<16;i++){
   const q={u:p.u+r*Math.cos(i*Math.PI/8),v:p.v+r*Math.sin(i*Math.PI/8)};
   if(!blocked(q.u,q.v))return q;
 }
 throw Error('Нет свободного места для прогулки');
}

export function createStroll(key,say,report){
 if(!Object.hasOwn(stops,key))throw Error('Неизвестный маршрут');
 const stop=stops[key],area=district(key),indoors=!!buildings[area.theme];
 const half=indoors?3.47:5.02;
 const within=(u,v)=>Math.abs(area.u-u)<half&&Math.abs(area.v-v)<half;
 const props=worldObjects({}).filter(o=>o.sector===key&&(o.kind==='wallArt'||within(o.u+o.w/2,o.v+o.d/2)));
 const streetlight=stop.lantern&&{id:stop.lantern[0],name:'Уличный фонарь',kind:'lantern',
   u:area.u+stop.lantern[1]-.12,v:area.v+stop.lantern[2]-.12,w:.24,d:.24};
 if(streetlight)props.push(streetlight);
 const solid=(u,v)=>!within(u,v)||blocksActor(u,v,props,[]);
 const model=people.find(p=>p.key===stop.host);
 const [,x,y]=model.spots.find(s=>s[0]===key);
 const host={...model,...nearestClear(worldPoint(key,...(stop.spot??[x,y])),solid),direction:'down'};
 const blocked=(u,v)=>solid(u,v)||Math.hypot(host.u-u,host.v-v)<.36;
 const actor=nearestClear(worldPoint(key,...area.start),blocked);
 const actions=[{id:host.id,name:host.name,use:'npc',label:'Поговорить · '+host.name,at:host,
   target:{u:host.u-.16,v:host.v-.16,w:.32,d:.32,kind:'npc'}}];
 let lit=null,dusk=false;
 if(streetlight)actions.push({id:streetlight.id,name:streetlight.name,use:'lamp',target:streetlight,
   at:{u:streetlight.u+.12,v:streetlight.v+.12},get label(){return (lit??dusk)?'Погасить фонарь':'Зажечь фонарь';}});
 for(const chair of props.filter(o=>o.kind==='chair')){
   const seat=roomSeat(chair,{
     blocked:p=>blocked(p.u,p.v),
     clear:(p,q,id)=>[.25,.5,.75,1].every(f=>!blocksActor(p.u+(q.u-p.u)*f,p.v+(q.v-p.v)*f,props,[],id))
   });
   if(seat)actions.push({id:chair.id,name:chair.name,use:'sit',label:'Сесть',at:seat.at,target:chair,seat});
 }
 for(const [id,use,label,line,clip] of stop.activities){
   const target=props.find(o=>o.id===id);
   if(target)actions.push({id,use,label,line,clip,name:target.name,target,
     at:{u:target.u+target.w*.5,v:target.v+target.d*.5}});
 }
 const pathTo=to=>localPath(actor,to,blocked)??roundRoute(actor,route(actor,to,blocked),blocked);
 let path=[],direction='down',stride=0,speed=0,arrival=null,clock=0,action=null,reply=null,count=0;
 let resting=null,sample=null,air=null,skyCanvas=null,closeUp=false;
 const seats=props.filter(o=>o.kind==='chair');
 const life=streetLife(),animate=createEvaAnimator();
 function arrive(){
   if(!arrival)return;
   const goal=arrival;arrival=null;
   direction=heading(goal.at.u-actor.u,goal.at.v-actor.v,direction);
   if(goal.seat){
     direction=goal.seat.facing;
     resting=seatMotion(goal.seat,goal.seat.stand,goal.seat.at,direction,clock*1000);
     sample=seatSample(resting,clock*1000);
   }else if(goal.use==='npc'){
     host.direction=heading(actor.u-host.u,actor.v-host.v,host.direction);
     const [text,answer]=stop.lines[count++%stop.lines.length];
     say(host.id,text);reply={text:answer,at:clock+2.55};
     action={clip:'wave',start:clock,duration:2.17};
   }else if(goal.use==='lamp'){
     lit=!(lit??dusk);say(actorId,lit?'Зажгла фонарь.':'Погасила фонарь.');
     action={clip:'reach',start:clock,duration:1.55};
   }else{
     say(actorId,goal.line);action={clip:goal.clip,start:clock,duration:3.1};
   }
 }
 function travel(to,goal=null){
   if(!to||blocked(to.u,to.v)){report('Здесь не пройти. Выбери свободное место.');return false;}
   const next=distance(actor,to)<.06?[]:pathTo(to);
   if(distance(next.at(-1)??actor,to)>.16){report('Отсюда не пройти. Попробуй с другой стороны.');return false;}
   action=null;reply=null;path=next;arrival=goal;
   if(resting){
     resting=seatMotion(resting.seat,sample,resting.seat.stand,direction,clock*1000,sample.amount,0);
     sample=seatSample(resting,clock*1000);
   }else if(!path.length)arrive();
   return true;
 }
 function choose(id){
   const goal=actions.find(a=>a.id===id);
   if(!goal)return false;
   if(goal.seat){
     if(resting?.seat.id===id)return travel(resting.seat.stand);
     return travel(goal.seat.stand,goal);
   }
   const target=approach(goal.target,actor,blocked,goal.use==='npc'?.58:.34);
   return travel(target&&{u:target[0],v:target[1]},goal);
 }
 function tap({id,p}){
   if(actions.some(a=>a.id===id))return choose(id);
   const moving=life.visible.find(o=>o.id===id);
   if(moving){report(moving.name);return true;}
   const object=props.find(o=>o.id===id);
   if(object){report(object.name);return true;}
   if(!within(p.u,p.v)){report('Другие места открываются через «Маршрут».');return false;}
   return travel({u:p.u,v:p.v});
 }
 function advance(dt,reduced){
   clock+=dt;
   if(!reduced&&!indoors)life.tick(dt,[actor,host]);
   if(resting){
     sample=seatSample(resting,clock*1000,reduced);
     if(sample.complete&&resting.to===0){
       resting=null;sample=null;
       if(!path.length)arrive();
     }
   }else if(path.length){
     const step=paceRoute(actor,path,dt,speed,1.66);speed=step.speed;
     stride+=step.distance;direction=walkHeading(step.du,step.dv,direction);
     if(!path.length)arrive();
   }
   if(action&&clock-action.start>=action.duration)action=null;
   if(reply&&clock>=reply.at){
     say(actorId,reply.text);reply=null;action={clip:'hairTuck',start:clock,duration:3.2,reply:true};
   }
 }
 function paint(renderer,canvas,climate,reduced,lamps,paintWindow,mouth,graphics){
   const width=canvas.clientWidth||1,height=canvas.clientHeight||1;
   const scale=streetScale(width,height,closeUp);
   // Share the close-up with whoever we are talking to. As Eva walks
   // farther away, return the camera smoothly to her own position.
   const p=sample??actor,weight=closeUp?Math.max(0,Math.min(.5,(3.4-distance(p,host))/1.8)):0;
   const target={u:p.u+(host.u-p.u)*weight,v:p.v+(host.v-p.v)*weight};
   const offset=closeUp?.065:.025;
   const view=renderer.prepare(target,scale/width,offset,Math.PI/4,0,(closeUp&&graphics?.portrait)||graphics?.street||1800000);
   view.offset=offset;view.target=target;
   const terrain=terrainState(climate),night=1-climate.daylight,lighting=paletteFor(climate,!indoors);
   dusk=climate.daylight<.65;
   const lightOn=lit??dusk;
   const style=key+'/'+terrain.season+'/'+Number(terrain.wet)+Number(terrain.snow)+Number(dusk)+Number(lightOn);
   const at=point(sample??actor);
   renderer.reset(key,indoors);renderer.setLightingFocus({...at,z:at.z+.81},climate.daylight,indoors?windowSun(climate):null);
   renderer.setWavePhase(reduced?0:clock*.53);
   renderer.scenery([{key,cacheKey:'walk/'+style}],()=>{
     if(indoors)drawInterior(renderer,area,{...terrain,daylight:climate.daylight,occupied:true,interior:true});
     else{
       drawSurroundings(renderer,extent,terrain);
       drawScenery(renderer,area,{...terrain,snow:key==='beach'?false:terrain.snow,daylight:climate.daylight},false);
       if(streetlight)drawStreetlight(renderer,streetlight,lightOn);
     }
     for(const chair of seats)drawRoomModel(renderer,{...chair,model:chair.id===126?12:chair.id,z:surfaceAt(chair.u,chair.v)});
   });
   if(indoors&&paintWindow){
     // Both panes share the same landscape upload. Set the front pane last
     // because its width determines the projection of the sunlight.
     for(const side of [1,0]){
       const pane=buildings[key].sides[side].find(hole=>hole.kind==='window');
       const a=pane.at-pane.width/2+.033,b=pane.at+pane.width/2-.033;
       const plane=-buildingEdge+.035;
       const pt=(s,z)=>[area.u+(side?plane:s),area.v+(side?s:plane),z];
       const image=side?paintWindow(clock*1000,climate,reduced,view.scale*1.65):null;
       renderer.windowPanel([pt(a,pane.top),pt(b,pane.top),pt(b,pane.bottom),pt(a,pane.bottom)],pane.id,image);
     }
   }
   lamps.fill(0);
   if(indoors){
     lamps.set([area.u,area.v,2.4,.46+night*.45]);
     lamps.set([area.u-2.89,area.v-3.57,1.67,.67+night*.45],4);
     lamps.set([area.u+2.92,area.v-3.57,1.67,.67+night*.45],8);
   }else{
     if(streetlight&&lightOn)lamps.set([streetlight.u+.12,streetlight.v+.12,1.88,.75+night*.67]);
     lamps.set([at.u,at.v,1.78,.05+night*.24],8);
   }
   lamps.set([host.u,host.v,1.92,.17+night*.19],12);
   for(const prop of props){
     if(prop===streetlight){
       renderer.shadow({u:prop.u+.12,v:prop.v+.12,z:surfaceAt(prop.u,prop.v)+.028},.245,.23);
       continue;
     }
     if(prop.kind==='chair'){
       renderer.shadow({u:prop.u+prop.w*.5,v:prop.v+prop.d*.5,z:surfaceAt(prop.u,prop.v)+.028},prop.w*.68,prop.d*.81);
       continue;
     }
     if(prop.kind==='lamp'&&night>.22)lamps.set([prop.u,prop.v,2.2,.92],4);
     if(propVisible(view,prop))drawProp(renderer,prop,climate,clock,reduced);
   }
   if(!indoors)life.draw(renderer,view,clock*1000,reduced);
   const neighbor=point(host),t=clock*1000;
   // The work atlas is only 160 × 192 per frame. Use the original illustration
   // for each pose and keep the shoes on the contact patch as the person turns.
   const work=host.key+'-work',idle=host.key+'-idle';
   const talking=!!reply||action?.clip==='wave'||action?.reply;
   const paused=talking||!reduced&&(clock+host.id)%14>10.9;
   const casual=casualArt.has(host.key)&&renderer.artReady(idle);
   const profile=actor.u-actor.v-(host.u-host.v);
   const frame={key:paused&&casual?idle:work,flip:profile<-.15};
   const breath=reduced?0:Math.sin(clock*1.52+host.id);
   const nod=!reduced&&reply?Math.sin((reply.at-clock)*Math.PI*2)*.011:0;
   renderer.shadow({...neighbor,z:neighbor.z+.029},.37,.225);
   for(const sign of [-1,1])renderer.shadow({...neighbor,u:neighbor.u+sign*.057,v:neighbor.v-sign*.057,z:neighbor.z+.031},.129,.101);
   const head=renderer.sprite(host.id,frame.key,neighbor,host.height*(1.025+.003*breath+nod),frame.flip,
     {lean:breath*.004,cast:{ground:neighbor.z,inside:indoors}},true);
   const walking=!resting&&path.length>0&&!reduced;
   const clip=resting?'sit':walking?'walk':reduced?'idle':action?.clip??'idle';
   const rig=animate({at,clip,time:t,clipSeconds:action?clock-action.start:clock,mouth,
     seat:resting?.seat,seatSample:sample,support:resting&&seats.find(o=>o.id===resting.seat.id),
     facing:direction,walkDistance:stride,walkWeight:walking?Math.min(1,speed/1.1):0,reduced});
   if(!resting){
     renderer.shadow({...at,z:at.z+.027},.31,.215);
     for(const side of ['left','right']){
       const ankle=rig.joints[side].ankle;
       renderer.shadow({u:ankle[0],v:ankle[1],z:at.z+.029},.104,.087);
     }
   }
   renderer.actorMesh(evaModel(),rig,actorId,resting?null:{inside:indoors,ground:at.z});
   renderer.flush(false,night,lamps,lighting);
   const anchor=p=>{
     const pt=project(view,p);
     return {x:pt.x*width/view.width,y:pt.y*height/view.height};
   };
   const anchors=new Map([[actorId,{...anchor(uvz(rig.head)),feetY:anchor(at).y}]]);
   if(head)anchors.set(host.id,anchor(head));
   return {view,lighting,anchors,motionFrames:{[actorId]:{key:clip,column:rig.frame,jaw:rig.mouth?.[0]??0},[host.id]:frame}};
 }
 function drawAir(canvas,climate,reduced){
   if(indoors||reduced){air?.clear();return;}
   if(!air){skyCanvas=canvas;air=atmosphere(skyCanvas,false);}
   air.draw(clock*1000,climate,true);
 }
 return {key,title:area.title,get actor(){return sample??actor;},host,actions,indoors,advance,paint,tap,choose,blocked,
   toggleCloseUp(){closeUp=!closeUp;return closeUp;},
   react(kind){
     if(resting||path.length||reply||action&&!action.response)return;
     const wave=kind==='acknowledge';
     action={clip:wave?'wave':'ponder',start:clock,duration:wave?2.17:3.1,response:true};
   },
   drawAir,dispose(){air?.clear();if(skyCanvas)skyCanvas.width=skyCanvas.height=1;air=skyCanvas=null;},
   get moving(){return path.length;},get busy(){return !!(path.length||reply||action||resting&&!sample?.complete);},
   get seated(){return resting?.seat.id;},
   get direction(){return direction;},
   get activity(){return resting?'сидит':path.length?'идёт':reply||action?.reply?'разговаривает':'на прогулке';},
   nearby:()=>actions.map(({id,name,use,at})=>({id,name,use,distance:Math.round(distance(sample??actor,at)*10)/10}))
     .filter(o=>o.distance<=6).sort((a,b)=>a.distance-b.distance)};
}

function drawStreetlight(renderer,o,on){
 const u=o.u+.12,v=o.v+.12,z=surfaceAt(u,v);
 const post=roomMesh(renderer,{...o,u,v,z});
 const metal=[.232,.274,.32],cream=on?[1,.84,.54]:[.86,.79,.64];
 post.vessel(0,0,[[0,.127],[.09,.125],[.14,.088],[.32,.081],[.43,.04],[1.68,.036]],metal,10);
 post.vessel(0,0,[[.31,.088],[.36,.083]],finish.brass,10);
 post.vessel(0,0,[[1.58,.047],[1.66,.14],[1.69,.13]],metal,6);
 post.vessel(0,0,[[1.69,.121],[2,.165]],cream,6,on?'glow':undefined);
 for(let i=0;i<6;i++){
   const c=Math.cos(i*Math.PI/3),s=Math.sin(i*Math.PI/3);
   post.rod([c*.124,s*.124,1.68],[c*.17,s*.17,2.01],.014,.016,metal,4);
 }
 post.vessel(0,0,[[2,.207],[2.034,.201],[2.17,.039]],metal,6);
 post.vessel(0,0,[[2.14,.032],[2.215,.046],[2.252,.006]],finish.brass,8);
 if(!on)return;
 renderer.lightWash([[u-.24,v+.50,z+2.46],[u+.50,v-.24,z+2.46],
   [u+.50,v-.24,z+1.23],[u-.24,v+.50,z+1.23]],[1,.74,.34]);
}

function drawInterior(renderer,area,climate){
 const e=buildingEdge,shop=area.key==='shop',wall=roomMesh(renderer,{id:251,...area,w:1,d:1});
 wall.box(-e,-e,-.24,e*2,e*2,.21,finish.walnut,'room-walnut');
 wall.box(-e,-e,-.04,e*2,e*2,.04,shop?[1,.92,.89]:[.97,.87,.79],shop?'room-floor':'room-tiles');
 drawBuilding(renderer,area,climate,false);
 wall.box(-2.39,-2.61,.003,3.98,2.88,.011,shop?[.84,.93,.91]:[.87,.76,.72],'room-rug');
 // Short shelves hang off the walking area, so tap and path coordinates stay shared.
 for(const [a,b,z] of [[-3.62,-1.7,.74],[-2.13,-3.62,.74],[-3.53,-3.62,1.26]]){
   const side=a===-3.62;
   wall.box(a,b,z,side?.19:1.26,side?1.31:.19,.045,finish.oak,'room-oak');
   for(let i=0;i<3;i++){
     const offset=.13+i*.42;
     const u=a+(side?.09:offset),v=b+(side?offset:.09);
     if(shop||i===0){
       drawRoomModel(renderer,{id:251,model:87,kind:'plant',u:area.u+u-.10,v:area.v+v-.10,z:z+.045,w:.2,d:.2});
     }else{
       wall.vessel(u,v,[[z+.045,.069],[z+.28-i*.039,.08],[z+.30-i*.039,.05]],i===1?finish.rose:finish.linen,9,'room-linen');
     }
   }
 }
 for(const x of [-2.89,2.92]){
   wall.box(x,-e+.14,1.66,.018,.018,.96,finish.brass);
   wall.vessel(x,-e+.14,[[1.65,.134],[1.86,.070]],[1,.81,.56],12,'glow');
   const a=area.u+x,b=area.v-e+.105;
   renderer.lightWash([[a-.48,b,2.21],[a+.48,b,2.21],[a+.48,b,1.25],[a-.48,b,1.25]],[1,.69,.32]);
 }
}

function propVisible(view,o){
 // Only request a painted cell when its full footprint, shadow or a small
 // approaching margin can enter the view. Other props have bespoke meshes.
 if(o.artSpan){
   const centre={u:o.u+o.w/2,v:o.v+o.d/2};
   const span=Math.max(o.w*.64,o.d*.64,o.artSpan*.5);
   return inView(view,centre,span,3.7,view.scale*.55);
 }
 return inView(view,o,Math.max(o.w,o.d,1.2),3.7,view.scale*.7);
}

function drawProp(r,o,climate,t,reduced){
 const ground=surfaceAt(o.u,o.v),p={u:o.u+o.w*.5,v:o.v+o.d*.5,z:ground+(o.z||0)};
 const tree=o.kind==='seasonTree';
 const art=tree?o.id%4===1?'town-spruce':seasons[climate.season].trees:o.art;
 if(o.kind==='wallArt'){
   const {u,v,z,w}=o,h=w/(r.artAspect(art)||1);
   r.artPanel([[u,v,z+h],[u+w,v,z+h],[u+w,v,z],[u,v,z]],art,o.id);return;
 }
 if(!o.z)r.shadow({...p,z:ground+.026},o.w*.63+.09,o.d*.63+.09);
 if(art&&r.artReady(art)){
   const lean=tree&&!reduced?Math.sin(t*1.35+o.id)*.018:0;
   r.sprite(o.id,art,p,o.visualHeight,!!o.artFlip,{span:o.artSpan,anchor:o.artAnchor,bias:o.artBias,
     lean,foliage:tree,cast:{ground,inside:false}});
 }else{
   for(const part of o.parts??[])r.box(o.id,{u:o.u+part.u,v:o.v+part.v,z:ground+part.z},
     part.a,part.b,part.h,part.tint,part.mat);
   if(o.poster&&r.artReady(o.poster))drawNotice(r,o,ground);
 }
}
