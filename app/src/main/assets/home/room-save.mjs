import {migrateTown} from './town-plan.mjs';
import {initialEconomy} from './economy.mjs';

const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const entries=value=>Array.isArray(value)?value.filter(record):[];

// Old installations can have a valid room object with only a few settings.
// Validate the containers before migrating coordinates or drawing any lamps.
export function restoreRoomSave(value){
 const room=record(value)?value:{};
 for(const field of ['lamps','chairs','roomRoutineCursor','roomActivityCounts']){
   if(!record(room[field]))room[field]={};
 }
 for(const [id,p] of Object.entries(room.chairs)){
   if(!record(p))delete room.chairs[id];
 }
 room.decor=entries(room.decor);
 if(room.window==null)room.window=false;
 if(room.dialog==null)room.dialog=0;
 if(!Number.isFinite(room.townGrid)||room.townGrid<=0)delete room.townGrid;
 const economy=initialEconomy(room.economy,room);
 if(economy===room.economy){
   const defaults=initialEconomy(null,room);
   economy.placements=entries(economy.placements);
   if(!record(economy.stock))economy.stock={};
   if(!record(economy.shifts))economy.shifts={};
   for(const field of ['coins','fullness','at','next','completed']){
     if(!Number.isFinite(economy[field]))economy[field]=defaults[field];
   }
   for(const p of economy.placements){
     if(Number.isSafeInteger(p.id)&&p.id>=economy.next)economy.next=p.id+1;
   }
 }
 room.economy=economy;
 migrateTown(room);
 return room;
}
