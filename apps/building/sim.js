// Building Simulator, the simulation: who is in which unit, doing what, at this hour. Ported as is,
// apart from the list of units, which here is a building two or three windows wide.
import {clamp,rnd,pick,fl,inSpan} from './util.js';
import {RW,RH,WALL,DOORX,NV,S,env,hour} from './state.js';
import {BIZ,mkLook,at,PAINTS,freeSprite,dropRoom} from './art.js';

/* ---------- rooms and agents ---------- */
export let rooms=[];
export const ALL={};
const UPPER=['apartment','apartment','apartment','office','office','studio','yoga','clinic','hotel','hotel','lab','library','dance','classroom','server'];
const STREETS=['cafe','restaurant','bar','bookshop','bakery','florist','grocery','barber','laundry','records','ramen','arcade','bank','clinic','cinema'];
/* the original's twelve tenants, restacked three wide and four high (floor 4 first) */
const HOME=['apartment','studio','apartment', 'apartment','office','office', 'gym','office','bookshop', 'cafe','restaurant','bar'];
export const homeType=(f,c)=>f<=4&&c<3?HOME[(4-f)*3+c]:f===1?pick(STREETS):pick(UPPER);
export const setVar=(room,v)=>{room.v=v;room.i=room.i0+v*101;room.ns=Math.random()*1e6|0;room.rev=(room.rev||0)+1};
let saved=null;
/* what was kept from last time (app.js), used as each unit is first made */
export const restore=s=>{saved=s};
/* the units of a building rows high and cols wide whose facade starts at (bx,by). Units that drop off
   the top stay in ALL, so their tenants are still there when the floors come back. */
export function placeRooms(rows,cols,bx,by){
  const list=[];
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    const f=rows-r,key=f+'ABC'[c],x=bx+WALL+c*(RW+WALL),y=by+WALL+r*(RH+WALL);let room=ALL[key];
    if(!room){
      const m=saved&&saved.modes&&saved.modes[key],t=saved&&saved.types&&saved.types[key];
      room=ALL[key]={i:f*4+c,i0:f*4+c,v:0,rev:0,key,f,c,r,x,y,name:'Unit '+key,type:'vacant',slots:[],agents:[],spots:{},doorT:0,lit:false,mode:['auto','on','off'].includes(m)?m:'auto',st:{}};
      setType(room,BIZ[t]?t:homeType(f,c));
      const sv=saved&&saved.vars&&saved.vars[key];if(sv>0&&sv<NV)setVar(room,sv|0);
      const sn=saved&&saved.names&&saved.names[key];if(sn>=0)room.ns=sn|0;
    }else if(!rooms.includes(room))resync(room);
    room.r=r;room.x=x;room.y=y;list.push(room);
  }
  for(const room of rooms)if(!list.includes(room)){room.agents.forEach(freeSprite);room.agents=[];dropRoom(room)}
  rooms=list;if(S.sel&&!rooms.includes(S.sel))S.sel=null;
}

function setType(room,type){
  const b=BIZ[type];room.type=type;room.biz=b;room.ns=Math.random()*1e6|0;room.rev=(room.rev||0)+1;room.agents.forEach(freeSprite);room.agents=[];room.slots=[];room.spots={};room.st={};
  for(const k in b.spots)room.spots[k]=Object.assign({by:null},b.spots[k]);
  b.roles.forEach(role=>{for(let i=0;i<role.n;i++)room.slots.push({role,i,shift:role.flow?0:(Math.random()*2-1)*(role.stagger??.3),look:role.flow?null:mkLook(role.look),agent:null,cool:0,ph:null})});
  if(b.init)b.init(room);
  resync(room);
}
function phaseOf(room,s,h){
  const r=s.role;
  if(r.flow){const boost=room.type==='bar'||room.type==='gym'?1:env.flow;return s.i<Math.round(clamp(r.f(h,S.weekend))*r.n*boost)?r:null}
  const tt=((h-s.shift)%24+24)%24,d=S.weekend?'we':'wk';
  for(const p of r.phases){if(p.d&&p.d!==d)continue;if(inSpan(tt,p.a,p.b))return p}
  return null;
}
function go(room,a,name,ph){
  let sp=name&&room.spots[name];
  if(sp&&sp.by&&sp.by!==a)sp=null;
  if(!sp){
    const c=[];for(const n of ph.spots){const m=n.replace('$',a.slot.i),q=room.spots[m];if(q&&!q.by)c.push(q)}
    if(!c.length){a.timer=rnd(2,4);return false}
    sp=pick(c);
  }
  if(a.spot)a.spot.by=null;
  a.spot=sp;sp.by=a;a.tx=sp.x;a.state='walk';if(!sp.behind)a.behind=false;
  return true;
}
function arrive(a){a.state='at';a.x=a.tx;a.timer=rnd(a.spot.dur[0],a.spot.dur[1]);a.dir=a.spot.dir;a.behind=!!a.spot.behind}
function spawn(room,s,ph,instant){
  const role=s.role,a={slot:s,x:DOORX,tx:DOORX,dir:-1,state:'idle',timer:0,spot:null,look:role.flow?mkLook(role.look):s.look,tk:Math.random()*10,stay:role.flow?rnd(role.stay[0],role.stay[1])*(instant?Math.random():1):0,behind:false,expired:false,gone:false};
  if(!go(room,a,instant?null:role.first,ph))return;
  s.agent=a;room.agents.push(a);
  if(instant)arrive(a);else room.doorT=.7;
}
function leave(a){if(a.spot)a.spot.by=null;a.spot=null;a.tx=DOORX;a.state='leave';a.behind=false}
function resync(room){
  room.agents.forEach(freeSprite);room.agents=[];for(const k in room.spots)room.spots[k].by=null;
  const h=hour();
  for(const s of room.slots){s.agent=null;s.cool=0;s.ph=phaseOf(room,s,h);if(s.ph)spawn(room,s,s.ph,true)}
  if(room.biz.tick&&room.st.p)room.st.p.forEach((p,i)=>{p.length=0;if(at(room,'e'+(i+1)))for(let k=0;k<80;k++)p.push([fl(Math.random()*9.5),fl(Math.random()*14),1+fl(Math.random()*2),PAINTS[(room.i+i*3+(Math.random()*3|0))%8]])});
}
function updateRoom(room,dt){
  const h=hour(),b=room.biz;
  if(room.doorT>0)room.doorT-=dt;
  for(const s of room.slots){
    s.ph=phaseOf(room,s,h);const a=s.agent;
    if(!a){if(s.cool>0)s.cool-=dt;else if(s.ph)spawn(room,s,s.ph,false)}
    else if(a.state==='at'&&(!s.ph||a.expired))leave(a);
  }
  for(const a of room.agents){
    a.tk+=dt;
    if(a.state==='at'){
      a.timer-=dt;
      if(a.slot.role.flow){a.stay-=dt;if(a.stay<=0)a.expired=true}
      if(a.timer<=0&&a.slot.ph&&!a.expired)go(room,a,null,a.slot.ph);
    }else{
      const dx=a.tx-a.x,st=17*dt;
      if(Math.abs(dx)<=st){if(a.state==='leave'){a.gone=true;room.doorT=.6;a.slot.agent=null;a.slot.cool=a.slot.role.flow?rnd(2,8):1}else arrive(a)}
      else{a.x+=Math.sign(dx)*st;a.dir=Math.sign(dx)}
    }
  }
  if(room.agents.some(a=>a.gone))room.agents=room.agents.filter(a=>!a.gone||freeSprite(a));
  if(b.tick)b.tick(room,dt);
  const awake=room.agents.some(a=>!(a.state==='at'&&a.spot.pose==='sleep'));
  room.lit=room.mode==='on'?true:room.mode==='off'?false:(awake||!!(b.autoLit&&inSpan(h,b.open[0],b.open[1])));
}
export const resyncAll=()=>rooms.forEach(resync);
export {setType,resync,updateRoom};
