// Building Simulator, the scene: the facade, the sky, the street, and the frame that puts it all on
// the panel. The world is 360 units wide (the panel at two pixels a unit) and as tall as the building
// needs; the camera shows 360 units of it. The facade, sky, street and weather are ported from
// building-simulator.leo.gd; what is new is that nothing that stays the same is drawn twice: the
// facade, the ground, the far skyline's windows, each cloud, each car and each awning are kept as
// pictures, and a frame is mostly a couple of dozen of them put down in order.
import {clamp,lerp,sstep,hash,rnd,pick,hex,mix,css,fl} from './util.js';
import {RW,RH,WALL,STREET,S,env,WX,E,hour} from './state.js';
import {setG,R,HL,HL2,disc,toHex,dark,light,sheet,mkLook,vswatch,stale,paintRoom,drawRoom,walker,freeSprite} from './art.js';
import {rooms,placeRooms,updateRoom} from './sim.js';

export const W=360,VH=360;                /* the panel, in units */
const NIGHT='rgb(6,9,30)';
let g=null;
const use=c=>{g=c;setG(c)};
let COLS=3,ROWS=4,H=VH,BW=0,BH=0,GY=0,BX=0,BY=0,rev=0;
let Y0=0,camB=0,camT=0;
/* a picture with everything in it painted the colour of night: laid over the picture itself, more of it as
   the light goes, it does what tinting every pixel each frame did */
function shadowOf(pic,into){const x=into.x;x.globalCompositeOperation='copy';x.drawImage(pic,0,0,pic.width/2,pic.height/2);x.globalCompositeOperation='source-in';x.fillStyle=NIGHT;x.fillRect(0,0,pic.width/2,pic.height/2);x.globalCompositeOperation='source-over'}


/* ---------- facade (static) ---------- */
let fc=null,fcS=null,ROOF=0,TANKX=0,BULKX=0,ACX=0,ANTX=0,VENTS=[];
const shades=c=>{const q=hex(c),Wh=[255,255,255],K=[0,0,0];return[toHex(...mix(q,Wh,.5)),toHex(...mix(q,Wh,.28)),c,toHex(...mix(q,K,.1)),toHex(...mix(q,K,.22)),toHex(...mix(q,K,.34))]};
export const FSTY={
  brick:{name:'Red brick',pat:'brick',wall:'#8a5544',trim:'#cbbda6',plinth:'#8f8a82',frame:'#3a3028',sur:'stone',roof:'cornice'},
  wood:{name:'Clapboard',pat:'clap',wall:'#6f8fa6',trim:'#f4f1ea',plinth:'#8f8a82',frame:'#2c3345',sur:'wood',roof:'mansard',roofc:'#4a4f5a'},
  tudor:{name:'Tudor',pat:'tudor',wall:'#e9e0c8',trim:'#4a3426',plinth:'#6b6258',frame:'#22150e',sur:'wood',roof:'mansard',roofc:'#7a4a30'},
  stucco:{name:'Stucco',pat:'smooth',wall:'#e8a98a',trim:'#f4f1ea',plinth:'#b9b2a6',frame:'#2f5a55',sur:'shutter',shut:'#3d6a5a',roof:'mansard',roofc:'#b5603c'},
  tile:{name:'Tiled',pat:'tile',wall:'#f1eee6',trim:'#e6dfcf',plinth:'#8f8a82',frame:'#1f2a44',sur:'stone',roof:'cornice'},
  deco:{name:'Art deco',pat:'block',wall:'#d6ccb6',trim:'#e6dfcf',plinth:'#a8a090',frame:'#33363d',sur:'stone',roof:'step',deco:1},
  concrete:{name:'Concrete',pat:'board',wall:'#8e9096',trim:'#a2a5ac',plinth:'#6c6e73',frame:'#22232b',sur:'thin',roof:'flat'},
  glass:{name:'Glass',pat:'panel',wall:'#27303c',trim:'#55606e',plinth:'#3a3d44',frame:'#15181e',sur:'thin',roof:'flat'},
  metal:{name:'Metal',pat:'rib',wall:'#c8553d',trim:'#3a3d44',plinth:'#55585f',frame:'#15181e',sur:'thin',roof:'flat'}
};
function facadeWall(F,Wc){
  R(BX,BY,BW,BH,Wc[2]);
  if(F.pat==='brick'){
    for(let y=BY,row=0;y<GY;y+=2,row++){
      for(let x=BX+(row%2?2:0)-4;x<BX+BW;x+=4){
        const h=hash(x*13.3+row*71.7);
        if(h>.84)R(x+.5,y,3.5,1.5,Wc[1]);else if(h<.13)R(x+.5,y,3.5,1.5,Wc[4]);else if(h>.5&&h<.57)R(x+.5,y,3.5,1.5,Wc[3]);
        R(x+.5,y,3.5,.5,'rgba(255,255,255,.06)');R(x,y,.5,1.5,Wc[5]);
      }
      R(BX,y+1.5,BW,.5,Wc[5]);
    }
  }else if(F.pat==='block'){
    for(let y=BY,row=0;y<GY;y+=6,row++){
      for(let x=BX+(row%2?7:0)-14;x<BX+BW;x+=14){
        const h=hash(x*7.1+row*31.3);
        if(h>.7)R(x+.5,y,13.5,5.5,Wc[1]);else if(h<.25)R(x+.5,y,13.5,5.5,Wc[3]);
        R(x+.5,y,13.5,.5,'rgba(255,255,255,.1)');R(x,y,.5,5.5,Wc[5]);
        for(let k=0;k<3;k++)R(x+1+fl(hash(x+k+row)*11),y+1+fl(hash(x*3+k)*3.5),1.5,.5,'rgba(0,0,0,.07)');
      }
      R(BX,y+5.5,BW,.5,Wc[5]);
    }
  }else if(F.pat==='smooth'){
    for(let i=0;i<700;i++)R(BX+fl(hash(i+11)*BW),BY+fl(hash(i*3+7)*BH),.5+(i%3)*.5,.5,i%2?'rgba(0,0,0,.05)':'rgba(255,255,255,.08)');
    for(let y=BY+WALL/2;y<GY;y+=RH+WALL){R(BX,y-1,BW,2,Wc[1]);R(BX,y+1,BW,.5,Wc[4])}
    for(let i=0;i<24;i++){const x=BX+fl(hash(i+70)*BW),y=BY+fl(hash(i+80)*BH);R(x,y,.5,6+fl(hash(i)*14),'rgba(0,0,0,.06)')}
  }else if(F.pat==='board'){
    for(let x=BX;x<BX+BW;x+=3){R(x,BY,.5,BH,'rgba(0,0,0,.09)');if(hash(x)>.6)R(x+.5,BY,2.5,BH,hash(x*3)>.5?'rgba(255,255,255,.05)':'rgba(0,0,0,.05)')}
    for(let y=BY+16;y<GY;y+=16){R(BX,y,BW,.5,Wc[5]);R(BX,y+.5,BW,.5,'rgba(255,255,255,.08)');for(let x=BX+8;x<BX+BW;x+=24)disc(x,y-8,.5,Wc[5])}
    for(let i=0;i<30;i++){const x=BX+fl(hash(i+40)*BW),y=BY+fl(hash(i+50)*BH);R(x,y,1,8+fl(hash(i)*20),'rgba(0,0,0,.07)')}
  }else if(F.pat==='clap'){
    for(let y=BY,row=0;y<GY;y+=3,row++){R(BX,y,BW,.5,'rgba(255,255,255,.12)');R(BX,y+2.5,BW,.5,Wc[5]);R(BX,y+2,BW,.5,Wc[4]);for(let k=0;k<5;k++){const x=BX+fl(hash(row*7+k)*BW);R(x,y,.5,2.5,Wc[4])}if(hash(row)>.7)R(BX,y+.5,BW,1.5,'rgba(0,0,0,.04)')}
    R(BX,BY,3,BH,'#f4f1ea');R(BX+BW-3,BY,3,BH,'#f4f1ea');R(BX+2.5,BY,.5,BH,'rgba(0,0,0,.2)');R(BX+BW-3,BY,.5,BH,'rgba(0,0,0,.2)');
  }else if(F.pat==='tudor'){
    const tb='#4a3426',td='#33221a';
    for(let i=0;i<500;i++)R(BX+fl(hash(i+11)*BW),BY+fl(hash(i*3+7)*BH),.5+(i%3)*.5,.5,i%2?'rgba(0,0,0,.05)':'rgba(255,255,255,.1)');
    for(let k=0;k<=ROWS;k++){const y=BY+k*(RH+WALL);R(BX,y,BW,1.5,tb);R(BX,y+1.5,BW,.5,td);R(BX,y+WALL-2,BW,1.5,tb);R(BX,y+WALL-.5,BW,.5,td);for(let x=BX+6;x<BX+BW;x+=13){R(x,y+2,1.5,WALL-4,tb);R(x+1.5,y+2,.5,WALL-4,td)}}
    for(let c=0;c<=COLS;c++){const x=BX+c*(RW+WALL);R(x,BY,1.5,BH,tb);R(x+WALL-1.5,BY,1.5,BH,tb);R(x+1.5,BY,.5,BH,td);
      for(let k=0;k<ROWS;k++){const y=BY+WALL+k*(RH+WALL),d=(c+k)%2;for(let j=0;j<RH;j+=.5){const t=j/RH,xx=x+1.5+(d?t:1-t)*3.5;R(fl(xx),y+j,1.5,.5,tb)}R(x+1.5,y+RH/2-.5,WALL-3,1.5,tb)}}
  }else if(F.pat==='tile'){
    const b1='#2f6fb0',b2='#8fb8de',gr='#cfc8ba';
    for(let y=BY,iy=0;y<GY;y+=4,iy++)for(let x=BX,ix=0;x<BX+BW;x+=4,ix++){
      if((ix+iy)%2){R(x+2,y+1,.5,2.5,b1);R(x+1,y+2,2.5,.5,b1);R(x+.5,y+.5,.5,.5,b2);R(x+3.5,y+3.5,.5,.5,b2)}else{R(x+1,y+1,2.5,2.5,b2);R(x+1.5,y+1.5,1.5,1.5,'#f1eee6');R(x+2,y+2,.5,.5,b1)}
      R(x,y,.5,4,gr);R(x,y,4,.5,gr)}
    for(let k=0;k<=ROWS;k++){const y=BY+k*(RH+WALL)+WALL/2-1;R(BX,y,BW,2,b1);R(BX,y,BW,.5,b2)}
  }else if(F.pat==='rib'){
    for(let x=BX;x<BX+BW;x+=2){R(x,BY,.5,BH,Wc[4]);R(x+.5,BY,.5,BH,Wc[1])}
    for(let k=0;k<=ROWS;k++){const y=BY+k*(RH+WALL)+WALL/2;R(BX,y-.5,BW,1,Wc[5]);R(BX,y+.5,BW,.5,Wc[1]);for(let x=BX+4;x<BX+BW;x+=8)R(x,y-1.5,.5,.5,Wc[0])}
    R(BX,BY+BH-WALL-RH*.5,BW,0,'#000');for(let i=0;i<26;i++){const x=BX+fl(hash(i+40)*BW),y=BY+fl(hash(i+50)*BH);R(x,y,1,6+fl(hash(i)*18),'rgba(60,20,0,.12)')}
  }else{
    for(let y=BY;y<GY;y+=8){for(let x=BX;x<BX+BW;x+=13){const h=hash(x*3.3+y*1.7);R(x+.5,y+.5,12.5,7.5,h>.6?'#3d5870':h<.2?'#2c4258':'#35506a');R(x+.5,y+.5,12.5,.5,'rgba(255,255,255,.14)');if(h>.75)for(let k=0;k<4;k++)R(x+2+k,y+1+k*1.5,3,1.5,'rgba(255,255,255,.08)')}}
    for(let x=BX;x<BX+BW;x+=13)R(x,BY,.5,BH,Wc[5]);for(let y=BY;y<GY;y+=8)R(BX,y,BW,.5,Wc[4]);
  }
}
function buildFacade(){
  use(fc.x);
  const F=FSTY[S.style]||FSTY.brick,Wc=shades(F.wall),T=shades(F.trim),Pl=shades(F.plinth),Fm=shades(F.frame);
  g.save();g.beginPath();g.rect(BX,BY,BW,BH);g.clip();
  facadeWall(F,Wc);
  for(let i=0;i<40;i++)R(BX+fl(hash(i+900)*BW),BY+fl(hash(i+950)*BH),.5,3+fl(hash(i)*6),'rgba(0,0,0,.08)');
  R(BX,BY,2,BH,'rgba(255,220,190,.12)');R(BX+BW-3,BY,3,BH,'rgba(0,0,0,.25)');
  g.restore();
  R(BX+BW-7,BY,1.5,BH-6,'#4a5560');R(BX+BW-7,BY,.5,BH-6,'#6b7884');for(let y=BY+10;y<GY-10;y+=30)R(BX+BW-7.5,y,2.5,1,'#33363d');R(BX+BW-8,GY-8,3,2,'#4a5560');
  /* plinth */
  R(BX-2,GY-WALL+2,BW+4,WALL-2,Pl[2]);R(BX-2,GY-WALL+2,BW+4,.5,Pl[1]);R(BX-2,GY-WALL+4.5,BW+4,.5,Pl[4]);for(let x=BX;x<BX+BW;x+=13){R(x,GY-WALL+2.5,.5,2,Pl[4]);R(x+6,GY-WALL+5,.5,3,Pl[4])}
  /* cornice */
  if(F.roof==='mansard'){}
  else if(F.roof==='flat'||F.roof==='step'){R(BX-1,ROOF+1,BW+2,7,T[3]);R(BX-1,ROOF+1,BW+2,.5,T[1]);R(BX-2,ROOF-1,BW+4,2,T[2]);R(BX-2,ROOF-1,BW+4,.5,T[0]);R(BX-1,ROOF+7.5,BW+2,.5,'rgba(0,0,0,.35)');
    if(F.roof==='step')[[170,0],[110,1],[56,2]].forEach(([w,k])=>{const x=BX+BW/2-w/2,y=ROOF-5-k*4;R(x,y,w,4,T[2]);R(x,y,w,.5,T[0]);R(x,y+3.5,w,.5,T[4]);R(x+2,y+1.5,w-4,.5,'#c9a24b');for(let q=x+6;q<x+w-4;q+=8)R(q,y+2,.5,1.5,T[4])})}
  else{
  R(BX-5,ROOF-1,BW+10,1.5,T[1]);R(BX-5,ROOF-1,BW+10,.5,T[0]);R(BX-4,ROOF+.5,BW+8,3,T[3]);R(BX-4,ROOF+2,BW+8,.5,T[4]);R(BX-3,ROOF+3.5,BW+6,1.5,T[4]);R(BX-2,ROOF+5,BW+4,2.5,T[3]);R(BX-2,ROOF+7.5,BW+4,.5,'rgba(0,0,0,.35)');
  for(let x=BX-1;x<BX+BW;x+=3){R(x,ROOF+5,1.5,2,T[1]);R(x+1.5,ROOF+5,.5,2,T[5])}
  }
  if(F.deco)for(let c=0;c<=COLS;c++){const x=BX+c*(RW+WALL)+WALL/2-2;R(x,BY+2,4,BH-WALL,T[2]);R(x,BY+2,.5,BH-WALL,T[0]);R(x+1.5,BY+2,.5,BH-WALL,T[4]);R(x+3.5,BY+2,.5,BH-WALL,T[5])}
  for(const r of rooms){
    if(F.sur==='thin'){R(r.x-2,r.y-2,RW+4,RH+4,T[2]);R(r.x-2,r.y-2,RW+4,.5,T[0]);R(r.x-2,r.y+RH+1.5,RW+4,.5,T[5]);R(r.x+RW+1.5,r.y-2,.5,RH+4,T[4])}
    else if(F.sur==='wood'){R(r.x-3,r.y-2,RW+6,RH+4,T[2]);R(r.x-3,r.y-2,.5,RH+4,T[0]);R(r.x+RW+2.5,r.y-2,.5,RH+4,T[4]);R(r.x-4,r.y-4.5,RW+8,2.5,T[1]);R(r.x-4,r.y-4.5,RW+8,.5,T[0]);R(r.x-4,r.y-2,RW+8,.5,T[5]);R(r.x-4,r.y+RH+2,RW+8,2,T[1]);R(r.x-4,r.y+RH+2,RW+8,.5,T[0]);R(r.x-3.5,r.y+RH+4,RW+7,.5,T[5])}
    else if(F.sur==='shutter'){const sc=shades(F.shut);R(r.x-1.5,r.y-1.5,RW+3,RH+3,T[2]);
      for(const sx of [r.x-4.5,r.y*0+r.x+RW+1.5]){R(sx,r.y-1,3,RH+2,sc[2]);R(sx,r.y-1,.5,RH+2,sc[1]);R(sx+2.5,r.y-1,.5,RH+2,sc[5]);for(let y=r.y+1;y<r.y+RH;y+=2)R(sx+.5,y,2,.5,sc[4])}
      R(r.x+6,r.y+RH+2,RW-12,3,'#8a5a3c');R(r.x+6,r.y+RH+2,RW-12,.5,'#b98a5a');for(let x=r.x+7;x<r.x+RW-7;x+=2.5){const h=hash(x+r.y);R(x,r.y+RH+.5+fl(h),1.5,1.5,'#4f8a5b');if(h>.4)R(x+.5,r.y+RH+fl(h*1.5),1,1,['#d84c4c','#f0a6b8','#e9c341'][(h*9|0)%3])}}
    else{
    R(r.x-2.5,r.y-2,RW+5,RH+4,T[2]);R(r.x-2.5,r.y-2,.5,RH+4,T[0]);R(r.x+RW+2,r.y-2,.5,RH+4,T[4]);
    for(let y=r.y+4;y<r.y+RH;y+=7){R(r.x-2.5,y,2,.5,T[4]);R(r.x+RW+.5,y,2,.5,T[4])}
    R(r.x-4,r.y-4,RW+8,2,T[1]);R(r.x-4,r.y-4,RW+8,.5,T[0]);R(r.x-4,r.y-2.5,RW+8,.5,T[4]);
    for(let x=r.x+2;x<r.x+RW;x+=9)R(x,r.y-3.5,.5,1,T[3]);
    R(r.x+RW/2-3,r.y-4,6,2,F.deco?'#c9a24b':T[0]);R(r.x+RW/2-3,r.y-4,.5,2,T[3]);R(r.x+RW/2+2.5,r.y-4,.5,2,T[3]);
    R(r.x-4.5,r.y+RH+2,RW+9,1.5,T[1]);R(r.x-4.5,r.y+RH+2,RW+9,.5,T[0]);R(r.x-4,r.y+RH+3.5,RW+8,.5,T[5]);
    }
    R(r.x-1,r.y-1,RW+2,RH+2,Fm[2]);R(r.x-.5,r.y-.5,RW+1,RH+1,Fm[1]);R(r.x,r.y,RW,RH,'#111');
  }
  /* roof: water tank, stair bulkhead, AC units, vents, antenna */
  const TY=ROOF-1;
  for(const lx of [2,10,19]){R(TANKX+lx,TY-9,1,9,'#3a3a40');R(TANKX+lx,TY-9,.5,9,'#55585f')}
  for(let i=0;i<8;i++)R(TANKX+3+i,TY-8+i,1,.5,'#3a3a40'),R(TANKX+18-i,TY-8+i,1,.5,'#3a3a40');
  R(TANKX-.5,TY-10,23,1,'#3a3a40');R(TANKX-.5,TY-10,23,.5,'#55585f');
  R(TANKX+1,TY-30,20,20,'#7a5a3e');for(let x=TANKX+1;x<TANKX+21;x+=2){R(x,TY-30,.5,20,'#5e4530');if(hash(x)>.6)R(x+.5,TY-30,1.5,20,'rgba(0,0,0,.08)')}
  R(TANKX+1,TY-30,3,20,'rgba(255,230,190,.14)');R(TANKX+17,TY-30,4,20,'rgba(0,0,0,.2)');
  for(const hy of [27,21,14])R(TANKX+.5,TY-hy,21,1,'#4a3626'),R(TANKX+.5,TY-hy,21,.5,'#8a8d94');
  for(let i=0;i<10;i++)R(TANKX+1+i,TY-30.5-i*.5,20-i*2,.5,i%2?'#5b4636':'#4f3c2d');R(TANKX+10.5,TY-37,1,2,'#3a3a40');
  for(let y=TY-28;y<TY;y+=2)R(TANKX+22.5,y,2,.5,'#55585f');R(TANKX+22,TY-29,.5,29,'#55585f');R(TANKX+24.5,TY-29,.5,29,'#55585f');
  R(BULKX,TY-18,30,18,Wc[3]);for(let y=TY-18;y<TY;y+=2){R(BULKX,y+1.5,30,.5,Wc[5]);for(let x=BULKX+((y/2)%2?2:0);x<BULKX+30;x+=4)R(x,y,.5,1.5,Wc[5])}
  R(BULKX-1,TY-20,32,2,Wc[5]);R(BULKX-1,TY-20,32,.5,Wc[2]);R(BULKX+27,TY-18,3,18,'rgba(0,0,0,.2)');
  R(BULKX+17.5,TY-14,9,14,'#2b3644');R(BULKX+18,TY-13.5,8,13.5,'#3d4a5c');R(BULKX+19,TY-12.5,6,5,'#4a5a70');R(BULKX+19,TY-6,6,5,'#4a5a70');R(BULKX+24.5,TY-7,1,1,'#c9ccd2');
  R(BULKX+20,TY-17,4,2,'#f4e3a0');R(BULKX+20,TY-17,4,.5,'#fff');
  for(const x of [ACX,ACX+20]){R(x,TY-9,16,9,'#aab2b8');R(x,TY-9,16,.5,'#dfe5ea');R(x,TY-9,.5,9,'#c9d0d5');R(x+15,TY-9,1,9,'#8a9299');for(let i=0;i<7;i++)R(x+1.5,TY-7.5+i,7,.5,'#6b737a');disc(x+12,TY-4.5,2.5,'#33363d');disc(x+12,TY-4.5,1.5,'#55585f');R(x+11.5,TY-5,1,1,'#22232b');R(x+1,TY-.5,2,.5,'#33363d');R(x+13,TY-.5,2,.5,'#33363d')}
  for(const vx of VENTS){R(vx,TY-5,2,5,'#77777f');R(vx,TY-5,.5,5,'#aab2b8');R(vx-1,TY-6.5,4,1.5,'#55585f')}
  R(ANTX,TY-34,1,34,'#55585f');R(ANTX,TY-34,.5,34,'#8a8d94');for(const[a,w]of[[30,8],[26,6],[22,4]])R(ANTX-w/2+.5,TY-a,w,.5,'#55585f');
  for(let i=0;i<9;i++)R(ANTX+1+i*.5,TY-1-i,.5,1,'#3a3a40');disc(ANTX+14,TY-6,3,'#c9ccd2');disc(ANTX+14.5,TY-6.5,2,'#8a9299');R(ANTX+13.5,TY-3,1,3,'#55585f');
  if(F.roof==='mansard'){const c=shades(F.roofc);for(let i=0;i<7;i++){const y=ROOF-11+i*2,ins=(6-i)*1.5,x0=BX-4+ins,w=BW+8-ins*2;R(x0,y,w,2,i%2?c[2]:c[3]);R(x0,y+1.5,w,.5,c[5]);for(let x=x0+(i%2?2:0);x<x0+w;x+=4){R(x,y,.5,1.5,c[5]);if(hash(x+i*9)>.8)R(x+.5,y,3.5,1.5,c[1])}}
    R(BX+5,ROOF-12,BW-10,1,c[4]);R(BX-5,ROOF+3,BW+10,1.5,T[1]);R(BX-5,ROOF+3,BW+10,.5,T[0]);R(BX-4,ROOF+4.5,BW+8,3,T[3]);R(BX-4,ROOF+7.5,BW+8,.5,'rgba(0,0,0,.35)')}
}

/* Lay the world out for a building rows high and cols wide, and build its facade. Four floors and the
   street fill the panel exactly; a taller building makes the world taller, and the view scrolls. */
export function layout(rows=ROWS,cols=COLS){
  ROWS=rows;COLS=cols;rev++;
  BH=ROWS*RH+(ROWS+1)*WALL;BW=COLS*RW+(COLS+1)*WALL;
  H=Math.max(VH,BH+STREET+48);
  GY=H-STREET;BX=Math.round((W-BW)/2);BY=GY-BH;ROOF=BY-6;TANKX=BX+Math.round(BW*.114);BULKX=BX+Math.round(BW*.373);ACX=BX+Math.round(BW*.658);ANTX=BX+Math.round(BW*.895);
  VENTS=[.263,.548,.811].map(f=>BX+Math.round(BW*f)).filter(x=>x+3<ACX||x>ACX+38);
  camT=clamp(camT,0,H-VH);camB=camT;Y0=Math.round((H-VH-camB)*2)/2;
  GL0=GY-58;LB0=GY-34;
  if(!fc||fc.height!==H*2){fc=sheet(W,H);fcS=sheet(W,H)}else fc.x.clearRect(0,0,W,H);
  placeRooms(ROWS,COLS,BX,BY);
  for(const r of rooms)r.awk=null;
  buildFacade();shadowOf(fc,fcS);
}

/* ---------- sky ---------- */
const SKY=[[0,'#060a1e','#141b3c'],[4.6,'#0a1029','#1e2750'],[6,'#40508a','#ee9a6c'],[7.6,'#6aa5de','#f6dcae'],[10,'#3f8ad8','#a9d6f3'],[16,'#3f8ad8','#a9d6f3'],[18,'#5870b4','#f4aa5c'],[19.3,'#2b2e6c','#d95f4b'],[20.6,'#0d1231','#2b2b5d'],[24,'#060a1e','#141b3c']].map(k=>[k[0],hex(k[1]),hex(k[2])]);
function skyAt(h){for(let i=0;i<SKY.length-1;i++){const a=SKY[i],b=SKY[i+1];if(h>=a[0]&&h<=b[0]){const t=(h-a[0])/(b[0]-a[0]);return[mix(a[1],b[1],t),mix(a[2],b[2],t)]}}return[SKY[0][1],SKY[0][2]]}
const HZ=112;
/* the sky's bands of colour: one pixel a band, stretched over the panel */
const BANDS=document.createElement('canvas');BANDS.width=1;BANDS.height=VH/2;
const bandsX=BANDS.getContext('2d'),bandsD=bandsX.createImageData(1,VH/2);let bandsKey='';
const STARS=[];for(let i=0;i<150;i++)STARS.push({x:fl(hash(i)*W),y:fl(hash(i+200)*VH*.62),s:i%13?.5:1,c:i%9?'#e8ecff':'#ffe9c0',wide:i%29===0,i});
const clouds=[];for(let i=0;i<14;i++){const w=34+hash(i+90)*44,b=[];for(let k=0;k<6;k++)b.push([4+hash(i*9+k)*(w-8),2.5+hash(i*5+k+40)*4]);clouds.push({x:hash(i+5)*(W+140)-90,yf:hash(i+50),w,v:2+hash(i+130)*5,b,pic:null,key:''})}
const drops=[];for(let i=0;i<400;i++)drops.push({x:Math.random()*(W+80),y:Math.random()*VH,v:260+Math.random()*90,l:2+Math.random()*3});
const flakes=[];for(let i=0;i<240;i++)flakes.push({x:Math.random()*W,y:Math.random()*VH,v:14+Math.random()*26,p:Math.random()*6,s:Math.random()<.25?1:.5});
let bolt=null,boltT=4;
/* a cloud, drawn into its own picture (4 units of margin, its base line 11 down) */
function paintCloud(c,ccs,cs,ch){
  const w=fl(c.w);if(!c.pic)c.pic=sheet(Math.ceil(c.w)+8,18);
  const to=g;use(c.pic.x);g.clearRect(0,0,c.pic.width,c.pic.height);
  const x=4,y=11;
  for(const b of c.b)disc(x+fl(b[0]),y-fl(b[1]*.5),b[1],ccs);
  R(x,y-1,w,4.5,ccs);R(x+1.5,y+3.5,w-3,1,ccs);R(x+3,y+4.5,w-6,.5,cs);R(x+2,y+2.5,w-4,1,cs);
  for(const b of c.b)R(x+fl(b[0])-b[1]*.5,y-fl(b[1]*1.5)+.5,b[1],.5,ch);
  use(to);
}
/* the far skyline's windows, kept as two pictures (every window dark, and the ones with a light on) that
   cover the view and as much again above and below; the facade hides most of them, and those are left out */
let SKD=null,SKL=null,skKey='',sk0=0,skH=0;
const farBlock=i=>{const bx=(i*36-12+hash(i+3)*12)|0,bw=(24+hash(i+11)*20)|0,bh=((55+hash(i+23)*150+(i%5===2?45:0))*Math.max(1,BH/200))|0;return[bx,bw,bh,GY-bh]};
function paintSkyline(thr){
  skH=Math.min(H,VH*2);sk0=clamp(Math.round(Y0-(skH-VH)/2),0,H-skH);
  if(!SKD||SKD.height!==skH*2){SKD=sheet(W,skH);SKL=sheet(W,skH)}
  const d=SKD.x,l=SKL.x;d.clearRect(0,0,W,skH);l.clearRect(0,0,W,skH);d.fillStyle='rgb(0,10,30)';d.beginPath();
  for(let i=0;i*36-12<W;i++){
    const[bx,bw,,by]=farBlock(i);
    for(let wy=by+4;wy<GY-6;wy+=4){
      if(wy+2<sk0||wy>sk0+skH)continue;
      for(let wx=bx+3;wx<bx+bw-3;wx+=3){
        if(wx+1.5>BX&&wx<BX+BW&&wy+2>BY)continue;
        const hv=hash(i*131+wx*7.3+wy*13.7);
        d.rect(wx,wy-sk0,1.5,2);
        if(hv>thr){l.fillStyle=`rgb(255,${200+hv*30|0},${110+hv*60|0})`;l.fillRect(wx,wy-sk0,1.5,2)}
      }
    }
  }
  d.fill();
}
function drawSky(h,dt){
  let[top,bot]=skyAt(h);
  const grey=mix([20,23,32],[150,158,168],env.rawDay),gd=S.weather==='storm'?.7:1;
  top=mix(top,mix(grey,[0,0,0],1-gd*.85),env.over);bot=mix(bot,mix(grey,[0,0,0],1-gd),env.over);
  /* keep the backdrop subdued so the lit interiors carry the picture */
  top=mix(top,[6,7,14],.55);bot=mix(bot,[8,9,18],.48);
  if(env.flash>.02){top=mix(top,[225,232,255],env.flash*.6);bot=mix(bot,[225,232,255],env.flash*.6)}
  const key=(top[0]|0)+','+(top[1]|0)+','+(top[2]|0)+','+(bot[0]|0)+','+(bot[1]|0)+','+(bot[2]|0);
  if(key!==bandsKey){bandsKey=key;const q=bandsD.data;for(let i=0,n=VH/2;i<n;i++){const t=clamp(i*2/(VH-STREET));q[i*4]=lerp(top[0],bot[0],t)|0;q[i*4+1]=lerp(top[1],bot[1],t)|0;q[i*4+2]=lerp(top[2],bot[2],t)|0;q[i*4+3]=255}bandsX.putImageData(bandsD,0,0)}
  g.drawImage(BANDS,0,0,1,VH/2,0,Y0,W,VH);
  const sa=(1-env.rawDay)*(1-env.over);
  if(sa>.03){for(const s of STARS){const y=Y0+s.y;if(s.x>=BX&&s.x<BX+BW&&y>=BY)continue;g.globalAlpha=sa*(.4+.6*Math.sin(E.t*1.7+s.i*2.3)**2);R(s.x,y,s.s,s.s,s.c);if(s.wide)R(s.x-.5,y+.25,2,.5,'rgba(232,236,255,.5)')}}
  const hid=(x,y,r)=>x-r>=BX&&x+r<=BX+BW&&y-r>=BY;   /* wholly behind the building */
  g.globalAlpha=clamp(1-env.over*1.25);
  if(h>5.8&&h<19.8){const p=(h-5.8)/14,sx=fl(lerp(14,W-14,p)),sy=Y0+fl(HZ+20-Math.sin(p*Math.PI)*(HZ+2)),low=1-Math.sin(p*Math.PI);
    if(!hid(sx,sy,16)){const c=mix([255,240,170],[255,150,80],low*low);disc(sx,sy,16,css(c,.08));disc(sx,sy,12,css(c,.14));disc(sx,sy,8,css(c));disc(sx-1.5,sy-1.5,5,css(mix(c,[255,255,255],.35)))}}
  if(h>18.6||h<6.6){const p=((h-18.6+24)%24)/12,mx=fl(lerp(20,W-20,p)),my=Y0+fl(HZ+14-Math.sin(p*Math.PI)*(HZ-6));
    if(!hid(mx,my,11)){disc(mx,my,11,'rgba(220,228,255,.07)');disc(mx,my,8.5,'rgba(220,228,255,.1)');disc(mx,my,6,'#e8ecf5');disc(mx-1,my-1,4,'#f4f6fb');
    disc(mx-2.5,my-1.5,1.2,'#c3c9d9');disc(mx+2,my+2,1.6,'#c3c9d9');disc(mx+2.5,my-3,.8,'#c3c9d9');R(mx-1,my+3,1,.5,'#c3c9d9')}}
  g.globalAlpha=1;
  if(bolt&&env.flash>.35){for(const s of bolt){R(s[0]-.5,Y0+s[1],s[2]+1,s[3],'rgba(180,200,255,.5)');R(s[0],Y0+s[1],s[2],s[3],'#f4f6ff')}}
  const cc=mix(mix([38,44,70],[250,251,255],env.rawDay),mix([30,33,44],[120,126,138],env.rawDay*gd),env.over*.85),cd=mix(cc,[10,12,22],.4),cs=css(mix(cd,[0,0,0],.16)),ch=css(mix(cd,[255,255,255],.3)),ccs=css(cd);
  const n=env.cloud*14;let fresh=2;
  clouds.forEach((c,i)=>{
    c.x+=c.v*dt*(S.weather==='storm'?3:1);if(c.x>W+20)c.x=-c.w-20;
    const a=clamp(n-i);if(a<=0)return;
    /* its colour follows the light: repaint it when that has changed, two clouds a frame at most */
    if(!c.pic||(c.key!==ccs&&fresh-->0)){paintCloud(c,ccs,cs,ch);c.key=ccs}
    g.globalAlpha=a*.94;g.drawImage(c.pic,fl(c.x)-4,Y0+fl(10+c.yf*Math.max(24,HZ-34))-11,c.pic.width/2,c.pic.height/2);
  });
  g.globalAlpha=1;
  /* distant skyline */
  const far=mix(bot,[22,26,42],.55),lit=clamp((1-env.rawDay)*1.4),thr=h>17&&h<23.5?.5:h>=23.5||h<5?.88:.66;
  for(let i=0;i*36-12<W;i++){
    const[bx,bw,bh,by]=farBlock(i);
    if(bx>=BX&&bx+bw<=BX+BW&&by-9>=BY)continue;
    const bc=mix(far,bot,hash(i+40)*.35);
    R(bx,by,bw,bh,css(bc));R(bx,by,1,bh,css(mix(bc,bot,.25)));R(bx+bw-2,by,2,bh,css(mix(bc,[0,0,0],.12)));
    if(hash(i+60)>.4){R(bx+3,by-3,bw-10,3,css(bc));R(bx+5,by-5,4,2,css(bc))}
    if(hash(i+70)>.5)R(bx+bw-6,by-9,.5,9,css(bc));
    if(hash(i+80)>.6)R(bx+2,by-1,bw-4,1,css(mix(bc,[0,0,0],.2)));
  }
  const k=thr+'/'+rev;
  if(k!==skKey||Y0<sk0||Y0+VH>sk0+skH){skKey=k;paintSkyline(thr)}
  if(lit<.6){g.globalAlpha=.1*(1-lit);g.drawImage(SKD,0,(Y0-sk0)*2,W*2,VH*2,0,Y0,W,VH)}
  if(lit>.15){g.globalAlpha=lit*.75;g.drawImage(SKL,0,(Y0-sk0)*2,W*2,VH*2,0,Y0,W,VH)}
  g.globalAlpha=1;
}

/* ---------- street ---------- */
/* the ground and what stands on it (GL), from 58 units above the pavement to the bottom of the world, with
   its night shadow (GLS); the strip the people and cars are drawn on (LB) */
const GLH=STREET+58,LBH=STREET+34;
let GL0=0,LB0=0,glKey='';
const GL=sheet(W,GLH),GLS=sheet(W,GLH),LB=sheet(W,LBH);
const lamps=()=>[BX-34,BX+BW+33].filter(x=>x>-9&&x<W+9);
function paintGround(){
  const x=GL.x;x.setTransform(2,0,0,2,0,0);x.clearRect(0,0,W,GLH);x.setTransform(2,0,0,2,0,-GL0*2);
  use(x);drawGround();shadowOf(GL,GLS);
}
const SPARECARS=[];
const peds=[],cars=[];let carT=2;
function updateStreet(dt,h){
  const act=.12+.88*sstep(5.5,8.5,h)*(1-sstep(20.5,23.8,h)),want=Math.round(6*act*env.flow);
  if(peds.length<want&&Math.random()<dt*.9){const d=Math.random()<.5?1:-1;peds.push({x:d>0?-12:W+12,dir:d,v:rnd(9,15),look:mkLook('casual'),tk:Math.random()*9})}
  for(const p of peds){p.x+=p.v*p.dir*dt;p.tk+=dt*(p.v/11)}
  for(let i=peds.length-1;i>=0;i--)if(peds[i].x<-20||peds[i].x>W+20){freeSprite(peds[i]);peds.splice(i,1)}
  carT-=dt;if(carT<=0){carT=rnd(3,9)/(.25+.75*act);const d=Math.random()<.5?1:-1;cars.push({x:d>0?-60:W+8,dir:d,v:rnd(70,110),c:pick(['#b0413e','#3f6fa0','#e6dccb','#2b2b33','#d9a441','#4f8a5b','#8d8d93']),taxi:Math.random()<.2})}
  for(const c of cars)c.x+=c.v*c.dir*dt*(env.rain>.5||env.cover>.4?.7:1);
  for(let i=cars.length-1;i>=0;i--)if(cars[i].x<-80||cars[i].x>W+80){if(cars[i].pic)SPARECARS.push(cars[i].pic);cars.splice(i,1)}
}
function tree(tx,s){
  R(tx-3,GY+5,8,2.5,'#55524c');R(tx-2.5,GY+5.5,7,1.5,'#3b3a36');
  R(tx,GY-22,2,29,'#4a3626');R(tx,GY-22,.5,29,'#6b4c31');R(tx+1.5,GY-22,.5,29,'#33241a');R(tx-1.5,GY-26,1,5,'#4a3626');R(tx+2.5,GY-28,1,7,'#4a3626');
  const G=['#2f5a3a','#3a6e48','#4f8a5b','#27482f'];
  for(let k=0;k<16;k++){const a=hash(k+s),b=hash(k*3+s+5);disc(tx+1+fl((a-.5)*20),GY-33-fl(b*16),3+fl(hash(k*7+s)*3.5),G[k%4])}
  for(let k=0;k<22;k++){const a=hash(k+s+50),b=hash(k*3+s+70);R(tx+1+fl((a-.5)*22),GY-36-fl(b*17),1.5,1,k%3?'#6fa878':'#8fc48f')}
  if(env.cover>.05)for(let k=0;k<12;k++){const a=hash(k+s+20);R(tx-8+fl(a*18),GY-48+fl(hash(k+s+33)*8),4,1,`rgba(244,247,252,${env.cover})`)}
}
function drawGround(){
  const wet=env.wet,sw=mix([172,168,160],[112,112,118],wet),st=mix([62,64,72],[40,42,52],wet);
  R(0,GY,W,10,css(sw));R(0,GY,W,.5,css(mix(sw,[0,0,0],.25)));
  for(let x=4;x<W;x+=18){R(x,GY,.5,10,css(mix(sw,[0,0,0],.2)));R(x+.5,GY,.5,10,css(mix(sw,[255,255,255],.12)))}
  R(0,GY+5,W,.5,css(mix(sw,[0,0,0],.1)));
  for(let i=0;i<90;i++)R(fl(hash(i+400)*W),GY+.5+fl(hash(i+500)*9),.5,.5,i%2?'rgba(0,0,0,.12)':'rgba(255,255,255,.14)');
  R(0,GY+9.5,W,1.5,css(mix(sw,[255,255,255],.3)));R(0,GY+11,W,.5,css(mix(sw,[0,0,0],.4)));
  R(0,GY+11.5,W,H-GY-11.5,css(st));
  for(let i=0;i<160;i++)R(fl(hash(i+600)*W),GY+12+fl(hash(i+700)*34),1,.5,i%3?'rgba(0,0,0,.14)':'rgba(255,255,255,.07)');
  for(let x=6;x<W;x+=30){R(x,GY+29,16,1,'#b9a961');R(x,GY+29,16,.5,'#d6c67a')}
  R(150,GY+13,7,2,'#2b2d35');R(150.5,GY+13.5,6,1,'#3a3d47');for(let i=0;i<3;i++)R(151+i*2,GY+13.5,.5,1,'#15151a');
  for(const dx of [90,400]){R(dx,GY+11,6,1,'#15151a');for(let i=0;i<3;i++)R(dx+.5+i*2,GY+11,.5,1,'#55585f')}
  if(wet>.1)for(let i=0;i<9;i++){const x=fl(hash(i+800)*W),y=GY+13+fl(hash(i+820)*32),w=8+fl(hash(i+840)*14);R(x,y,w,1,`rgba(150,180,225,${.16*wet})`);R(x+2,y+1,w-5,.5,`rgba(150,180,225,${.16*wet})`);R(x+1,y,w/2,.5,`rgba(255,255,255,${.12*wet})`)}
  if(env.cover>.02){R(0,GY,W,10,`rgba(240,244,250,${env.cover*.85})`);R(0,GY+11.5,W,H-GY-11.5,`rgba(240,244,250,${env.cover*.45})`);for(let i=0;i<30;i++)R(fl(hash(i+860)*W),GY+9,6+hash(i)*8,1.5,`rgba(250,252,255,${env.cover})`)}
  if(BX-49>-12)tree(BX-49,3);if(BX+BW+47<W+12)tree(BX+BW+47,17);
  for(const lx of lamps()){
    const d=lx<W/2?1:-1;
    R(lx-1,GY+5,3,3,'#22232b');R(lx-.5,GY+2,2,3,'#2b2d35');R(lx,GY-42,1,45,'#2b2d35');R(lx,GY-42,.5,45,'#4a4d58');
    R(lx-.5,GY-30,2,.5,'#4a4d58');R(lx-.5,GY-12,2,.5,'#4a4d58');
    for(let i=0;i<7;i++)R(lx+d*i+(d<0?0:0),GY-42-Math.min(i,3)*.5,1,.5,'#2b2d35');
    R(d>0?lx+4:lx-8,GY-43,5,1,'#2b2d35');R(d>0?lx+4.5:lx-7.5,GY-42,4,1.5,'#3a3d47');
  }
}
const laneY=c=>c.dir>0?GY+26:GY+12;
/* a car, drawn once into its own picture (facing right, its corner at 1.5,3) */
function drawCar(c){
  const d2=dark(c.c,.22),d3=dark(c.c,.42),l1=light(c.c,.3),gl='#9fc4dc';
  g.save();g.translate(1.5,3);
  R(3,19,46,1,'rgba(0,0,0,.35)');R(1,19.5,50,.5,'rgba(0,0,0,.2)');
  /* cabin */
  R(15,0,21,1,d2);R(15,0,21,.5,HL);R(13,1,25,7,d2);R(12,2,1,6,d2);R(11,4,1,4,d2);R(38,2,1.5,6,d2);R(39.5,3.5,1.5,4.5,d2);R(41,5.5,1.5,2.5,d2);
  R(13.5,2,10.5,5.5,gl);R(26,2,11.5,5.5,gl);R(37.5,3,1.5,4.5,gl);R(39,4.5,1,3,gl);R(12.5,3.5,1,4,gl);
  R(15,2,1.5,5.5,HL2);R(17.5,2,.5,5.5,HL);R(28,2,1.5,5.5,HL2);R(30.5,2,.5,5.5,HL);R(13.5,6.5,24,1,'rgba(20,30,50,.25)');
  R(31,3.5,3.5,4,'rgba(20,24,36,.7)');disc(32.75,3.5,1.5,'rgba(20,24,36,.7)');R(36,5,1,2.5,'rgba(20,24,36,.7)');
  /* body */
  R(0,8,52,8,c.c);R(42,7.5,9.5,.5,c.c);R(1,7.5,10,.5,c.c);R(0,8,52,1,l1);R(0,13.5,52,2.5,d2);R(1,12,50,.5,d3);
  R(25,8.5,.5,7,d3);R(12.5,8.5,.5,7,d3);R(38.5,8.5,.5,7,d3);R(20,10,3,.5,d3);R(33,10,3,.5,d3);R(20,10.5,3,.5,HL);R(33,10.5,3,.5,HL);R(38.5,6,2.5,1.5,d3);
  R(44,9,5,.5,d3);R(-1,13,2,3,'#8a8d94');R(51,13,2,3,'#8a8d94');R(-1,13,2,.5,'#c9ccd2');R(51,13,2,.5,'#c9ccd2');R(49.5,9.5,2,2.5,'#d9d2a0');R(0,9.5,1.5,2.5,'#8a2a2a');
  for(const cx of [10,41]){disc(cx,15,5.5,d3);disc(cx,15.5,4.25,'#15151a');disc(cx,15.5,2.5,'#8a8d94');disc(cx,15.5,1.75,'#c9ccd2');disc(cx,15.5,.75,'#33363d');R(cx-2,15.25,4,.5,'#77777f');R(cx-.25,13.5,.5,4,'#77777f')}
  if(c.taxi){R(21,-2.5,9,2.5,'#f2d13d');R(21,-2.5,9,.5,HL2);R(22.5,-1.75,6,1,'#22232b');for(let i=0;i<16;i++)R(2+i*3,10.5+(i%2)*.75,1.5,.75,'#22232b'),R(3.5+i*3,10.5+((i+1)%2)*.75,1.5,.75,'#f2d13d')}
  g.restore();
}
function drawCarLights(c){
  const x=fl(c.x),y=laneY(c),f=c.dir>0,n=1-env.day;
  R(f?x+49.5:x+.5,y+9.5,2,2.5,'#fff2b0');R(f?x:x+50.5,y+9.5,1.5,2.5,'#e0403a');
  if(n>.3){for(let i=0;i<7;i++)R(f?x+53+i*5:x-6-i*5,y+8-i*.5,5,6+i,`rgba(255,240,170,${.2*n*(1-i/8)})`);R(f?x-4:x+52,y+9,4,3.5,`rgba(255,60,50,${.22*n})`)}
}
function putCar(c){
  if(!c.pic){c.pic=SPARECARS.pop()||sheet(56,24);const to=g;use(c.pic.x);g.clearRect(0,0,56,24);drawCar(c);use(to)}
  const x=fl(c.x),y=laneY(c);
  if(c.dir>0)g.drawImage(c.pic,x-1.5,y-3,56,24);
  else{g.save();g.translate(x+53.5,y-3);g.scale(-1,1);g.drawImage(c.pic,0,0,56,24);g.restore()}
}

/* ---------- frame ---------- */
function updateEnv(dt,h){
  const w=WX[S.weather],k=1-Math.exp(-dt*1.4);
  for(const p of ['cloud','over','rain','snow','fog','flow'])env[p]=lerp(env[p],w[p],k);
  env.rawDay=sstep(5.3,7.6,h)*(1-sstep(17.8,20.3,h));
  env.day=env.rawDay*(1-.45*env.over);
  env.cover=clamp(env.cover+dt*(env.snow>.5?.07:-.035));
  env.wet=clamp(env.wet+dt*(env.rain>.2?.5:-.06));
  env.flash*=Math.exp(-dt*5);
  if(S.weather==='storm'&&env.rain>.8){boltT-=dt;if(boltT<=0){boltT=rnd(2.5,8);env.flash=1;bolt=[];let x=fl(rnd(30,W-30)),y=0;const end=clamp(ROOF-Y0-10-Math.random()*40,12,VH*.6);while(y<end){const dx=fl(Math.random()*8-4),dy=1.5+fl(Math.random()*4);bolt.push([Math.min(x,x+dx),y,Math.abs(dx)+.5,.5]);x+=dx;bolt.push([x,y,.5,dy]);y+=dy;if(Math.random()<.12){let bx=x,by2=y;for(let k=0;k<5;k++){const ex=fl(Math.random()*6-3),ey=1+fl(Math.random()*3);bolt.push([Math.min(bx,bx+ex),by2,Math.abs(ex)+.5,.5]);bx+=ex;bolt.push([bx,by2,.5,ey]);by2+=ey}}}}}
  env.nightA=clamp(((1-env.rawDay)*.66+env.over*.12)*(1-env.flash*.8));
}
/* the weather as it is now, at once (after a restart, or a change that should not drift in) */
export function settle(){const w=WX[S.weather];Object.assign(env,{cloud:w.cloud,over:w.over,rain:w.rain,snow:w.snow,fog:w.fog,flow:w.flow})}

/* Move everything on by dt seconds: the weather, the people in every unit, the street, the camera. */
export function step(dt){
  const h=hour();
  E.t+=dt;
  updateEnv(dt,h);
  const adt=dt*(S.speed>=60?3:1);
  for(const r of rooms)updateRoom(r,adt);
  updateStreet(dt,h);
  camB=lerp(camB,camT,1-Math.exp(-dt*14));Y0=Math.round((H-VH-camB)*2)/2;
}

/* Which rooms get their kept pictures drawn again this frame: any whose lights, door or bed changed
   (four at most a frame; the rest wait a frame), then two of those with something moving in them. */
let turn=0;
function refresh(list,now,every){
  let fresh=4,moving=2;
  for(let k=0,n=list.length;k<n;k++){
    const r=list[(k+turn)%n];
    if(!r.cb)paintRoom(r,now);
    else if(stale(r)){if(fresh-->0)paintRoom(r,now)}
    else if(r.anim&&now-r.ct>=every&&moving-->0)paintRoom(r,now);
  }
  turn++;
}
/* the awning over a ground-floor business, kept as a picture in tonight's colours */
function awning(r,NA){
  const sw=vswatch(r),key=sw+(NA*32|0);
  if(r.awk!==key){
    r.awk=key;if(!r.aw)r.aw=sheet(RW+8,10);
    const to=g,q=r.aw.x;use(q);q.clearRect(0,0,RW+8,10);q.save();q.translate(4-r.x,6-r.y);
    const nt=c=>css(mix(c,[6,9,30],NA)),c1=mix(hex(sw),[40,30,30],.25),a=nt(c1),b=nt([240,236,226]),sh=nt(mix(c1,[0,0,0],.3));
    R(r.x-3.5,r.y-5.5,RW+7,1,nt([60,56,60]));
    for(let x=r.x-3,k=0;x<r.x+RW+3;x+=3.5,k++){const c=k%2?b:a,w=Math.min(3.5,r.x+RW+3.5-x);R(x,r.y-4.5,w,5,c);R(x+.5,r.y+.5,w-1,1,c);R(x+1,r.y+1.5,w-2,.5,c)}
    R(r.x-3,r.y-4.5,RW+6.5,.5,'rgba(255,255,255,.2)');R(r.x-3,r.y,RW+6.5,.5,sh);R(r.x,r.y+2,RW,1.5,'rgba(0,0,0,.14)');
    q.restore();use(to);
  }
  g.drawImage(r.aw,r.x-4,r.y-6,RW+8,10);
}
/* the pool of light under a street lamp */
const LAMP=sheet(76,76);
{const x=LAMP.x,gr=x.createRadialGradient(38,38,1,38,38,38);gr.addColorStop(0,'rgba(255,226,150,.5)');gr.addColorStop(1,'rgba(255,226,150,0)');x.fillStyle=gr;x.fillRect(0,0,76,76)}

/* Draw the frame into ctx (the panel's canvas, 720 px square). crop: when the view is zoomed in on one
   unit, the part of the world still in sight ({x,y,w,h}, units); only that is drawn. */
export function frame(ctx,dt,crop){
  const h=hour(),NA=env.nightA,n=1-env.day,now=performance.now();
  use(ctx);ctx.setTransform(2,0,0,2,0,-Y0*2);
  const x0=crop?crop.x:0,y0=crop?crop.y:Y0,x1=crop?crop.x+crop.w:W,y1=crop?crop.y+crop.h:Y0+VH;
  if(crop){ctx.save();ctx.beginPath();ctx.rect(crop.x,crop.y,crop.w,crop.h);ctx.clip()}
  else drawSky(h,dt);
  /* the facade, and night over it */
  const band=p=>g.drawImage(p,x0*2,y0*2,(x1-x0)*2,(y1-y0)*2,x0,y0,x1-x0,y1-y0);
  band(fc);if(NA>.01){g.globalAlpha=NA;band(fcS);g.globalAlpha=1}
  /* the ground: painted again only as it gets wet or white */
  const street=!crop&&GL0<Y0+VH;
  if(street){
    const gk=(env.wet*24|0)+'/'+(env.cover*24|0)+'/'+rev;
    if(gk!==glKey){glKey=gk;paintGround()}
    g.drawImage(GL,0,GL0,W,GLH);if(NA>.01){g.globalAlpha=NA;g.drawImage(GLS,0,GL0,W,GLH);g.globalAlpha=1}
  }
  if(env.cover>.02){const sc=css(mix([244,247,252],[70,80,120],NA*.8),env.cover);
    R(BX-5,ROOF-3,BW+10,2,sc);R(BX-3,ROOF-3.5,BW+6,.5,sc);R(TANKX+4,ROOF-38,14,1.5,sc);R(BULKX-1,ROOF-23,32,2,sc);R(ACX,ROOF-12,16,2,sc);R(ACX+20,ROOF-12,16,2,sc);
    for(const r of rooms){R(r.x-4.5,r.y+RH+1,RW+9,1,sc);R(r.x-2,r.y+RH+.5,RW+4,.5,sc);R(r.x-4,r.y-5,RW+8,1,sc)}}
  if(env.rawDay<.6&&Math.floor(E.t*1.3)%2){R(ANTX,ROOF-36,1,1,'#ff3b3b');disc(ANTX+.5,ROOF-35.5,2.5,'rgba(255,60,60,.25)')}
  /* rooms */
  const seen=crop?(S.sel?[S.sel]:[]):rooms.filter(r=>r.y<=Y0+VH+6&&r.y+RH>=Y0-6);
  refresh(seen,now,crop?70:150);use(ctx);
  for(const r of seen){if(r.lit&&n>.2){R(r.x-5,r.y-5,RW+10,RH+10,`rgba(255,200,110,${.07*n})`);R(r.x-3,r.y-3,RW+6,RH+6,`rgba(255,200,110,${.1*n})`)}drawRoom(ctx,r)}
  /* awnings over ground-floor businesses */
  for(const r of seen)if(r.r===ROWS-1&&r.biz.open)awning(r,NA);
  if(street){
    for(const r of rooms)if(r.r===ROWS-1&&r.lit&&n>.2){R(r.x-3,GY,RW+6,10,`rgba(255,205,120,${.2*n})`);R(r.x+4,GY+11.5,RW-8,H-GY-11.5,`rgba(255,205,120,${(.05+.1*env.wet)*n})`)}
    if(n>.3)for(const lx of lamps()){const cx=lx<W/2?lx+6.5:lx-5.5,cy=GY-40.5;g.globalAlpha=n;g.drawImage(LAMP,cx-38,cy-38,76,76);g.globalAlpha=1;R(cx-2,cy,4,.5,'#fff3c4');R(cx-14,GY,28,10,`rgba(255,226,150,${.14*n})`)}
    /* people and cars on the street: drawn on a strip of their own so the night can be laid over just them */
    if(peds.length||cars.length){
      const x=LB.x;x.setTransform(2,0,0,2,0,0);x.clearRect(0,0,W,LBH);x.setTransform(2,0,0,2,0,-LB0*2);use(x);
      for(const c of cars)if(c.dir<0)putCar(c);
      const umb=env.rain>.25||env.snow>.6;
      for(const p of peds){R(fl(p.x)-.5,GY+8.5,7,1,'rgba(0,0,0,.2)');walker(x,p,p.x,GY+9,umb?p.look.umb:null)}
      for(const c of cars)if(c.dir>0)putCar(c);
      x.globalCompositeOperation='source-atop';x.fillStyle=`rgba(6,9,30,${NA*.85})`;x.fillRect(0,LB0,W,LBH);x.globalCompositeOperation='source-over';
      use(ctx);g.drawImage(LB,0,LB0,W,LBH);
      for(const c of cars)drawCarLights(c);
    }
  }
  /* selection: dim everything but the selected unit, then mark its corners with brackets */
  if(S.sel){
    const r=S.sel,d='rgba(3,4,10,.55)',sx=r.x-4,sy=r.y-4,w=RW+8,hh=RH+8,i=1.5,ya=sy+i,yz=Math.max(sy+hh-i,Y0);
    R(0,Y0,W,Math.max(0,ya-Y0),d);R(0,yz,W,Math.max(0,Y0+VH-yz),d);R(0,ya,sx+i,hh-2*i,d);R(sx+w-i,ya,W-sx-w+i,hh-2*i,d);
    for(const[cx,qx]of[[sx-1,1],[sx+w+1,-1]])for(const[cy,qy]of[[sy-1,1],[sy+hh+1,-1]]){R(qx>0?cx:cx-9,qy>0?cy:cy-2.5,9,2.5,'#fff');R(qx>0?cx:cx-2.5,qy>0?cy:cy-9,2.5,9,'#fff')}
  }
  /* weather in front: each kind is one path, filled once */
  const rn=env.rain*drops.length|0;
  if(rn>2){
    g.fillStyle=`rgba(190,210,255,${.4+.2*env.rawDay})`;g.beginPath();
    for(let i=0;i<rn;i++){const d=drops[i];d.y+=d.v*dt;d.x-=d.v*.22*dt;if(d.y>VH){d.y=-6;d.x=Math.random()*(W+80)}const x=fl(d.x),y=Y0+fl(d.y);if(x<x0-1||x>x1||y>y1||y+d.l*2<y0)continue;g.rect(x,y,.5,d.l);g.rect(x-.5,y+d.l,.5,d.l)}
    g.fill();
    if(street){g.fillStyle='rgba(210,225,255,.45)';g.beginPath();for(let i=0;i<rn/10;i++){const x=fl(Math.random()*W),y=GY+fl(Math.random()*STREET);g.rect(x,y,1.5,.5);g.rect(x-.5,y-.5,.5,.5);g.rect(x+1.5,y-.5,.5,.5)}g.fill()}
  }
  const sn=env.snow*flakes.length|0;
  if(sn>2){
    g.fillStyle='rgba(250,252,255,.85)';g.beginPath();
    for(let i=0;i<sn;i++){const f=flakes[i];f.y+=f.v*dt*(f.s+.5);f.x+=Math.sin(E.t*1.3+f.p)*9*dt;if(f.y>VH){f.y=-3;f.x=Math.random()*W}const x=fl(f.x),y=Y0+fl(f.y);if(x<x0-1||x>x1||y>y1||y<y0-1)continue;g.rect(x,y,f.s,f.s)}
    g.fill();
  }
  if(env.fog>.02){const fcl=mix([58,64,84],[204,210,218],env.rawDay);R(x0,y0,x1-x0,y1-y0,css(fcl,.3*env.fog));
    const band2=css(fcl,.05*env.fog);
    for(let i=0;i*36<H;i++){if(58+i*36>y1||58+i*36+25<y0)continue;const x=((hash(i+70)*W*2+E.t*(3+i))%(W+240))-120;for(let k=0;k<4;k++)R(fl(x)+k*10,58+i*36+k*3,170+i*12-k*20,16-k*3,band2)}}
  if(env.flash>.03)R(x0,y0,x1-x0,y1-y0,`rgba(230,236,255,${env.flash*.22})`);
  if(crop)ctx.restore();
}

/* ---------- the camera, and where things are ---------- */
export const maxCam=()=>Math.max(0,H-VH);
/* how far up the building the view is, in units (0: at street level); camTo puts it there at once */
export const cam=()=>camT;
export const camTo=v=>{camT=camB=clamp(v,0,maxCam())};
/* bring a unit into view; at once if now */
export function reveal(r,now){camT=clamp(H-VH-(r.y-(VH-RH)/2),0,maxCam());if(now){camB=camT;Y0=Math.round((H-VH-camB)*2)/2}}
/* is all of a unit, and the brackets round it, in the view as it will be once the camera has settled */
export const inView=r=>{const y=restY();return r.y-8>=y&&r.y+RH+8<=y+VH};
/* the view's top once the camera has settled, in units */
export const restY=()=>Math.round((H-VH-camT)*2)/2;
/* the unit at a point of the view (units from its top left), if any */
export function roomAt(ux,uy){
  const x=ux,y=uy+Y0;
  for(const r of rooms)if(x>=r.x-4&&x<r.x+RW+4&&y>=r.y-4&&y<r.y+RH+4)return r;
  return null;
}
export const size=()=>({rows:ROWS,cols:COLS});
