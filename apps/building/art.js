// Building Simulator, the pictures: the pixel drawing kit, the people, the furniture, the twenty-six
// tenants and their six versions each, ported as they are from building-simulator.leo.gd. What is new is
// at the end of the file: on this device a room's furniture is drawn once into a small picture and a
// person into a sprite, and a frame only puts those pictures down.
import {clamp,lerp,bump,hash,pick,hex,mix,css,fl,inSpan} from './util.js';
import {RW,RH,FY,E,env} from './state.js';

/* Everything draws into g, in units (two device pixels each). */
let g=null;
const setG=c=>{g=c};
const R=(x,y,w,h,c)=>{g.fillStyle=CUR?rm(c):c;g.fillRect(x,y,w,h)};
const SH='rgba(0,0,0,.18)',SH2='rgba(0,0,0,.3)',HL='rgba(255,255,255,.18)',HL2='rgba(255,255,255,.35)';

/* ---------- tenant versions ---------- */
/* Six versions per tenant: 0 is the original room; 1-5 are named concepts (BIZ[type].vars) with their own
   materials, palette, sign, furniture styles, wall decor and floor plan direction. */
let MIR=false,CUR=null,SUBS=null,VI=0;
const WOODS={walnut:[18,.95,.6,0],pine:[36,.95,1.2,.14],ebony:[240,.2,.4,.02],white:[40,.3,.45,.52],grey:[30,.3,.95,.1],cherry:[5,1.15,.82,0],teal:[184,.8,.9,.04]};
const SIGNS={cafe:'CAFE',gym:'GYM',bookshop:'BOOKS',bar:'BAR',laundry:'LAUNDRY',barber:'BARBER',yoga:'YOGA',arcade:'ARCADE',clinic:'CLINIC',florist:'FLORIST',bakery:'BAKERY',ramen:'RAMEN',records:'RECORDS',library:'LIBRARY',classroom:'ABC',bank:'BANK',grocery:'MARKET',vacant:'FOR LEASE'};
const toHex=(r,g2,b)=>'#'+[r,g2,b].map(v=>clamp(Math.round(v),0,255).toString(16).padStart(2,'0')).join('');
function fromHsl(h,s,l){const cc=(1-Math.abs(2*l-1))*s,x=cc*(1-Math.abs((h/60)%2-1)),m=l-cc/2,q=h<60?[cc,x,0]:h<120?[x,cc,0]:h<180?[0,cc,x]:h<240?[0,x,cc]:h<300?[x,0,cc]:[cc,0,x];return toHex((q[0]+m)*255,(q[1]+m)*255,(q[2]+m)*255)}
/* recolour furniture for the current variant: woods go to the variant's timber, other colours rotate, neutrals may be tinted */
function rm(c){
  const v=CUR;if(typeof c!=='string'||c.length!==7||c[0]!=='#')return c;
  const m=v._m||(v._m={});let o=m[c];if(o)return o;
  let[r,g2,b]=hex(c);r/=255;g2/=255;b/=255;
  const mx=Math.max(r,g2,b),mn=Math.min(r,g2,b),d=mx-mn,l=(mx+mn)/2,s=d?d/(1-Math.abs(2*l-1)+1e-6):0;let h=0;
  if(d){h=mx===r?((g2-b)/d)%6:mx===g2?(b-r)/d+2:(r-g2)/d+4;h=(h*60+360)%360}
  if(s<.13)o=v.nt&&l>.45?toHex(...mix(hex(c),hex(v.nt),.38)):c;
  else if(h>=12&&h<=36&&s<.64&&l>.08&&l<.6){const W=WOODS[v.w];o=W?fromHsl(W[0],clamp(s*W[1]),clamp(l*W[2]+W[3],.03,.95)):c}
  else if((h>=37&&h<=58)||l>.82||l<.1||!v.a)o=c;
  else o=fromHsl((h+v.a+720)%360,clamp(s),l);
  return m[c]=o;
}
const vspec=room=>room.v?room.biz.vars&&room.biz.vars[room.v-1]||null:null;
const vname=room=>{const v=vspec(room);return v?v.n:room.biz.name};
const vswatch=room=>{const v=vspec(room);if(!v)return room.biz.swatch;const sv=CUR;CUR=v;const o=rm(room.biz.swatch);CUR=sv;return o};
function wallPat(v,sd){
  const k=v.wp;if(!k)return;
  if(k==='brick'){for(let y=0,j=0;y<50;y+=3,j++){R(0,y+2.5,RW,.5,'rgba(0,0,0,.2)');for(let x=(j%2)*4;x<RW;x+=8){R(x,y,.5,2.5,'rgba(0,0,0,.16)');const q=hash(x*1.7+j*13+sd);if(q>.72)R(x+.5,y,7.5,2.5,q>.86?'rgba(255,255,255,.07)':'rgba(0,0,0,.08)')}}}
  else if(k==='panel'){for(let x=0;x<RW;x+=6){R(x,0,.5,49.5,'rgba(0,0,0,.14)');R(x+.5,0,.5,49.5,'rgba(255,255,255,.07)');if(hash(x+sd)>.6)R(x+2,fl(hash(x*3+sd)*40),.5,6,'rgba(0,0,0,.06)')}}
  else if(k==='stripe'){for(let x=0;x<RW;x+=8)R(x,0,4,49.5,v.wc||'rgba(255,255,255,.12)')}
  else if(k==='tile'){for(let y=0,j=0;y<50;y+=3,j++){R(0,y,RW,.5,'rgba(0,0,0,.12)');R(0,y+.5,RW,.5,'rgba(255,255,255,.1)');for(let x=(j%2)*3;x<RW;x+=6)R(x,y,.5,3,'rgba(0,0,0,.1)')}}
  else if(k==='half'){R(0,0,RW,24,v.wc||'#f4f4f0');R(0,24,RW,1,'rgba(0,0,0,.2)');R(0,24,RW,.5,HL2)}
  else if(k==='conc'){for(let i=0;i<16;i++)R(fl(hash(i+sd)*96),fl(hash(i*3+sd)*44),6+fl(hash(i*7)*10),2,i%2?'rgba(0,0,0,.05)':'rgba(255,255,255,.05)');for(const x of [34,69])R(x,0,.5,49.5,'rgba(0,0,0,.1)');R(0,25,RW,.5,'rgba(0,0,0,.07)')}
}
/* wall and ceiling decor, drawn on the bare wall so furniture sits in front of it */
function prop(room,p){
  const[k,a,b,c,d,e,f,h]=p,lit=room.lit,sd=room.i0;
  switch(k){
  case'neon':{const kk=e||1,w=c.length*4*kk,on=lit&&Math.floor(E.T*1.3+a)%11>0;
    if(lit){R(a-2,b-2,w+3,5*kk+4,css(hex(d),.07));R(a-1,b-1,w+1,5*kk+2,css(hex(d),.07))}
    text(c,a,b,on?d:dark(d,.55),kk);if(on&&kk>1)text(c,a,b,'rgba(255,255,255,.4)',kk,true);/* white tube core inside each lit block */break}
  case'bulbs':for(let x=1,i=0;x<RW;x+=4.5,i++){const y=a+fl(Math.sin(x/RW*Math.PI*3)*1.5+1.5);R(x,y,4.5,.5,'#22232b');if(i%2){const c2=['#ffd36b','#ff8a6a','#8fd0ff','#a0e08a'][(i>>1)%4];R(x+1.5,y+.5,1,1.5,lit?c2:dark(c2,.4));if(lit)disc(x+2,y+1.5,2,css(hex(c2),.1))}}break;
  case'bunt':for(let x=0,i=0;x<RW;x+=6,i++){const y=a+fl(Math.sin(x/RW*Math.PI*2)+1),cc=i%2?c:b;R(x,y,6,.5,'#55585f');for(let r=0;r<4;r++)R(x+.5+r*.5,y+.5+r,5-r,1,cc)}break;
  case'hang':{const L=b||6;R(a,0,.5,L,'#8a6a45');R(a-2,L,4.5,2.5,'#b5603c');R(a-2,L,4.5,.5,HL2);for(let i=0;i<6;i++){const q=hash(i+a+sd);R(a-3+i*1.2,L+2,1,2+fl(q*6),i%2?'#4f8a5b':'#3a6e48')}break}
  case'lant':{const L=c||4,y=L+3.5;R(a,0,.5,L,'#22232b');disc(a+.25,y,3.5,lit?b:dark(b,.35));R(a-3,y-1.5,6.5,.5,'rgba(0,0,0,.18)');R(a-3,y+1.5,6.5,.5,'rgba(0,0,0,.18)');R(a-1,y+3.5,2.5,.5,'#22232b');if(lit){disc(a+.25,y,6,css(hex(b),.1));disc(a+.25,y,9,css(hex(b),.05))}break}
  case'fan':{const w=fl(Math.abs(Math.cos(E.T*5+a))*9)+1;R(a,0,.5,3.5,'#55585f');R(a-1,3.5,2.5,1.5,'#8a6a45');R(a-w,4,w,.5,'#6b4a35');R(a+.5,4,w,.5,'#6b4a35');R(a-w,4.5,w*2+.5,.5,SH);break}
  case'post':{const s=e||1;R(a,b,c,d,'#f4f1ea');R(a,b,c,.5,HL2);R(a+.5,b+.5,c-1,d-1,PAINTS[s%8]);R(a+.5,b+fl(d*.55),c-1,d-.5-fl(d*.55),PAINTS[(s+3)%8]);disc(a+fl(c*.5),b+fl(d*.38),Math.max(1,fl(Math.min(c,d)*.22)),PAINTS[(s+5)%8]);R(a+1.5,b+d-2.5,c-3,.5,'#f4f1ea');R(a+c-.5,b,.5,d,SH);break}
  case'mir':disc(a,b,c+1,'#c9a24b');disc(a,b,c,'#a9c4cf');for(let i=0;i<c;i++)R(a-fl(c*.5)+i*.5,b-fl(c*.6)+i,2,1,'rgba(255,255,255,.25)');break;
  case'clock':{disc(a,b,3.5,'#33363d');disc(a,b,3,'#f4f4f0');const m=E.min%60/60*6.283,hh=E.min/720*6.283;for(let q=1;q<=5;q++)R(fl(a+Math.sin(m)*q*.5),fl(b-Math.cos(m)*q*.5),.5,.5,'#33363d');for(let q=1;q<=3;q++)R(fl(a+Math.sin(hh)*q*.5),fl(b-Math.cos(hh)*q*.5),.5,.5,'#a8323a');break}
  case'shelf':{R(a,b,c,1,'#6b4a35');R(a,b,c,.5,'#8f6a4e');R(a+1,b+1,.5,2,'#3b2619');R(a+c-1.5,b+1,.5,2,'#3b2619');
    for(let x=a+1,i=0;x<a+c-3;i++){const q=hash(x*3.1+b+sd);
      if(d==='bot'){const bh=3+fl(q*3),cc=BOTC[(q*40|0)%5];R(x,b-bh,1.5,bh,cc);R(x,b-bh,.5,bh,HL2);R(x+.5,b-bh-1,.5,1,cc);x+=2.5}
      else if(d==='pot'){R(x,b-2.5,3,2.5,i%2?'#b5603c':'#d9d2c0');R(x+.5,b-4.5-fl(q*2),1+fl(q*1.5),2+fl(q*2),'#4f8a5b');R(x+1.5,b-4,1,1.5,'#3a6e48');x+=5}
      else{const bh=4+fl(q*2.5),w=1+fl(q);R(x,b-bh,w,bh,BOOKC[(q*53|0)%8]);R(x,b-bh,.5,bh,HL);x+=w}}break}
  case'flag':R(a-1,b,c+2,.5,'#8a6a45');R(a,b+.5,c,d,e);R(a,b+.5,c,.5,HL);R(a+c-.5,b+.5,.5,d,SH);disc(a+fl(c/2),b+fl(d/2),Math.max(1,fl(Math.min(c,d)*.28)),f);for(let x=a;x<a+c;x+=2)R(x,b+d+.5,1,1,e);break;
  case'pipe':R(0,a,RW,2,'#77777f');R(0,a,RW,.5,'#aab2b8');R(0,a+1.5,RW,.5,'#55585f');for(let x=10;x<RW;x+=24){R(x,a-.5,1.5,3,'#55585f');R(x+.5,0,.5,a,'#55585f')}break;
  case'beam':R(0,0,RW,3,a);R(0,3,RW,.5,SH2);for(let x=8;x<RW;x+=24){R(x,3,3,3,a);R(x,3,.5,3,HL);R(x+3,3,.5,5,SH)}break;
  case'band':R(0,a,RW,b,c);R(0,a,RW,.5,HL);break;
  case'ball':disc(a,3,2.5,'#c9ccd2');for(let i=0;i<6;i++)R(a-2+((i*3)%5),1+((i*2)%4),1,1,i%2?'#eef0f3':'#8a8d94');R(a,0,.5,1,'#55585f');if(lit)for(let i=0;i<6;i++){const q=E.T*.8+i;R(fl(a+Math.cos(q)*(10+i*3)),fl(16+Math.sin(q*1.3)*10+i),1,1,'rgba(255,255,255,.3)')}break;
  case'tv':{R(a,b,12,8,'#15151a');if(lit){const q=Math.floor(E.T*3+a);R(a+.5,b+.5,11,7,css([70+hash(q)*130,90+hash(q+1)*110,130+hash(q+2)*100]));R(a+2+(q%5),b+2,3,3.5,'rgba(255,255,255,.3)')}else R(a+.5,b+.5,11,7,'#1c2430');R(a+5,b+8,2,1,'#33363d');break}
  case'vine':{const L=b||28;R(a,0,.5,L,'#3a6e48');for(let i=0;i<L/2.5-1;i++){const q=hash(i+a+sd);R(a+(i%2?.5:-2),2+i*2.5,2,1.5,q>.5?'#4f8a5b':'#3a6e48');if(q>.8)R(a+(i%2?2.5:-3),2.5+i*2.5,1,1,'#5d9a69')}break}
  case'frames':for(let i=0;i<c;i++){const q=hash(i*7+d+sd),w=5+fl(q*3),hh=6+fl(hash(i+d)*4),x=a+i*8,y=b+fl(q*2);R(x,y,w,hh,i%2?'#22232b':'#c9a24b');R(x+.5,y+.5,w-1,hh-1,'#f1e6cf');R(x+1.5,y+1.5,w-3,hh-3,PAINTS[(i*3+d)%8])}break;
  case'mural':{g.save();g.beginPath();g.rect(a,b,c,d);g.clip();R(a,b,c,d,'rgba(0,0,0,.08)');
    if(e==='sun'){const cx=a+fl(c/2),r=fl(Math.min(c/2,d)*.9);disc(cx,b+d,r,h);disc(cx,b+d,fl(r*.66),f);disc(cx,b+d,Math.max(1,fl(r*.33)),h)}
    else if(e==='hill'){for(let x=0;x<c;x+=.5){const y1=fl(d*.45+Math.sin(x*.35+sd)*d*.18),y2=fl(d*.65+Math.sin(x*.22+2+sd)*d*.14);R(a+x,b+y1,.5,d-y1,h);R(a+x,b+y2,.5,d-y2,f)}}
    else if(e==='wave'){for(let j=0;j<3;j++)for(let x=0;x<c;x+=.5){const y=fl(d*(.25+j*.25)+Math.sin(x*.5+j*2)*1.5);R(a+x,b+y,.5,d-y,j%2?h:f)}}
    else{for(let i=0,n=0;i<c+d;i+=4,n++)for(let j=0;j<d;j+=.5)R(a+i-j,b+j,4,.5,n%2?f:h)}
    g.restore();break}
  case'sconce':R(a,b+3,1,3,'#8a6a2a');R(a-1,b,3,3.5,lit?'#ffe9a8':'#8a7a55');R(a-1.5,b+3.5,4,.5,'#c9a24b');if(lit){disc(a+.5,b+2,5,'rgba(255,210,130,.08)');disc(a+.5,b+2,8,'rgba(255,210,130,.04)')}break;
  case'win':{R(a-1,b-1,c+2,d+2,'#e8e4da');R(a,b,c,d,css(mix([14,18,44],[150,200,240],E.day)));R(a+fl(c/2)-.5,b,1,d,'#e8e4da');R(a,b+fl(d/2),c,1,'#e8e4da');R(a-2,b+d+1,c+4,1,'#cfc8ba');for(let i=0;i<5;i++)R(a+1+i,b+1+i*2,3,2,'rgba(255,255,255,.12)');break}
  case'palm':{R(a,45,4.5,6,'#b5603c');R(a-.5,45,5.5,1,'#c97a52');R(a+2,31,.5,14,'#3a6e48');for(let i=0;i<7;i++){const q=i-3;for(let j=0;j<6;j++)R(fl(a+1.5+q*j*.6),fl(29+Math.abs(q)*j*.5+j*.5),1.5,1,(i+j)%2?'#4f8a5b':'#3a6e48')}break}
  case'chalk':R(a,b,c,d,'#8a6a45');R(a+.5,b+.5,c-1,d-1,'#27302b');for(let i=0;i*2.5<d-3;i++)R(a+2,b+2+i*2.5,fl((c-5)*(.5+hash(i+sd)*.5)),.5,i?'#aab8ae':'#f3e7b3');break;
  case'sign':{const w=c.length*4+3;R(a,b,w,9,d);R(a,b,w,.5,HL2);R(a,b+8.5,w,.5,SH2);text(c,a+2,b+2,e);break}
  }
}
const FONT={A:'25755',B:'65656',C:'34443',D:'65556',E:'74647',F:'74644',G:'34553',H:'55755',I:'72227',K:'55655',L:'44447',M:'57555',N:'65555',O:'25552',P:'65644',R:'65655',S:'34216',T:'72222',U:'55557',Y:'55222',J:'11152',Q:'25563',V:'55552',W:'55775',X:'55255',Z:'71247',0:'75557',1:'26227',2:'61247',3:'71317',4:'55711',5:'74717',6:'74757',7:'71222',8:'75757',9:'75717'};
function text(s,x,y,c,k=1,core=false){let raw=0;if(SUBS&&SUBS[0]===s){s=SUBS[1];if(SUBS[2]){c=SUBS[2];raw=1}}if(CUR&&!raw)c=rm(c);const flip=MIR;if(flip){g.save();g.translate(2*x+s.length*4*k-k,0);g.scale(-1,1)}g.fillStyle=c;for(const ch of s){const f=FONT[ch];if(f)for(let r=0;r<5;r++){const b=+f[r];for(let i=0;i<3;i++)if(b&(4>>i)){if(core)g.fillRect(x+i*k+k/4,y+r*k+k/4,k/2,k/2);else g.fillRect(x+i*k,y+r*k,k,k)}}x+=4*k}if(flip)g.restore()}
function disc(cx,cy,r,c){g.fillStyle=CUR?rm(c):c;for(let dy=-r;dy<=r;dy+=.5){const w=fl(Math.sqrt(r*r-dy*dy));g.fillRect(cx-w,cy+dy,2*w+.5,.5)}}

/* ---------- people (drawn in fine pixels: 12 wide, 38 tall) ---------- */
const SKIN=['#f6d3b3','#e9b98f','#c98e63','#9a623c','#6e4326','#f1c7a0'];
const HAIR=['#1d1a1a','#3a2616','#6b4423','#b98537','#d8c27a','#8d8d93','#a6402a'];
const CASUAL=['#c8553d','#3d7ea6','#e0b04a','#5d8c5a','#8e5ea8','#e8e4da','#d9788f','#3c4a66','#e07b39'];
const PANTS=['#2c3345','#3b3b44','#55504a','#4a5a78','#6b5a48'];
const UMB=['#d84c4c','#2f6fb0','#e9c341','#2b2b33','#4a9a72','#b65fa8'];
const dark=(h,t=.2)=>css(mix(hex(h),[0,0,0],t));
const light=(h,t=.2)=>css(mix(hex(h),[255,255,255],t));
function mkLook(kind){
  const L={skin:pick(SKIN),hair:pick(HAIR),style:pick([0,0,1,1,3,2,5,6]),shirt:pick(CASUAL),pants:pick(PANTS),shoe:pick(['#22232b','#3b2a20','#22232b']),umb:pick(UMB),blanket:pick(['#5b7fb8','#b0596a','#6f9a7a','#c79a4b']),long:Math.random()<.4};
  switch(kind){
    case'office':L.shirt=pick(['#e9edf2','#bcd0ea','#7f9cc9','#d9c9e8','#f0e2c8','#3d4f73']);L.pants=pick(['#2c3345','#3b3b44','#55504a']);L.long=true;L.collar=true;if(Math.random()<.45)L.tie=pick(['#a8323a','#2f4f8a','#333']);break;
    case'janitor':L.shirt='#4c7a8c';L.pants='#3a5c6a';L.style=4;L.cap='#3a5c6a';L.long=true;break;
    case'barista':L.shirt='#f1ede4';L.apron='#3f6b4a';break;
    case'waiter':L.shirt='#f4f4f4';L.apron='#1c1c22';L.pants='#1c1c22';L.long=true;L.collar=true;break;
    case'bartender':L.shirt='#1c1c22';L.pants='#2a2a33';L.apron='#5a2d2d';L.long=true;break;
    case'clerk':L.shirt='#7a8f5a';L.apron='#d9c9a3';break;
    case'gym':L.shirt=pick(['#ff6b4a','#32c4b0','#f2d13d','#e84f8a','#f4f4f4','#5a8cff']);L.pants=pick(['#1c1c22','#2c3345','#444444']);L.shorts=Math.random()<.7;L.long=false;L.shoe=pick(['#f4f4f4','#ff6b4a','#22232b']);L.logo='rgba(255,255,255,.55)';break;
    case'home':L.shirt=pick(['#b9c4a8','#d8b9a0','#9fb3c8','#e6dccb','#c9a3b4','#8892a8']);L.pants=pick(['#6b7488','#8a7f72','#4a5568']);break;
    case'night':L.shirt=pick(['#1c1c22','#b0303f','#e8e4da','#6a3fa0','#1f6f8b','#d9a441']);L.pants=pick(['#1c1c22','#2c3345','#3a2a3a']);break;
    case'baker':L.shirt='#f4f4f4';L.apron='#f1e6cf';L.style=4;L.cap='#f4f4f4';break;
    case'chef':L.shirt='#f4f4f4';L.pants='#22232b';L.style=4;L.cap='#f4f4f4';L.long=true;break;
    case'barber':L.shirt='#f4f4f4';L.apron='#2f4858';break;
    case'doctor':L.shirt='#f4f4f4';L.pants='#3d7ea6';L.long=true;L.collar=true;break;
    case'artist':L.shirt='#e9e4d8';L.apron='#6a7fa8';break;
    case'builder':L.shirt='#f28c28';L.pants='#3b4a6b';L.style=4;L.cap='#f2c230';L.long=true;L.shoe='#3b2a20';break;
  }
  L.sleeve=dark(L.shirt,.16);L.shirt2=light(L.shirt,.22);L.skin2=dark(L.skin,.16);L.hair2=light(L.hair,.22);L.pants2=dark(L.pants,.25);
  L.blanket2=light(L.blanket,.25);L.blanket3=dark(L.blanket,.2);
  return L;
}
const SITP={sit:1,type:1,eat:1,read:1};
function person(x,fy,dir,pose,tk,L,umb){
  x=Math.round(x*2)/2;
  g.save();
  g.translate(dir>0||pose==='sleep'?x:x+6,fy);g.scale(dir>0||pose==='sleep'?.5:-.5,.5);
  if(pose==='sleep'){
    const br=Math.floor(tk*.7)%2;
    R(8,-18-br,44,12+br,L.blanket);R(8,-18-br,44,2,L.blanket2);R(8,-8,44,2,L.blanket3);
    for(let i=0;i<5;i++)R(15+i*8,-16-br,2,8+br,'rgba(255,255,255,.14)');
    R(8,-18-br,3,12+br,'#f4f1ea');R(24,-19-br,10,1,L.blanket);R(38,-19-br,8,1,L.blanket);
    R(1,-22,6,1,L.skin);R(0,-21,8,8,L.skin);R(0,-24,8,3,L.hair);R(0,-21,2,5,L.hair);R(3,-24,3,1,L.hair2);
    R(4,-17,3,1,'#22202a');R(6,-15,2,1,L.skin2);
    const pa=g.globalAlpha;
    for(let k=0;k<2;k++){const zp=(tk*.4+k*.5)%1,s=1+k,zx=10+(zp*14|0)+k*4,zy=-30-(zp*20|0);g.globalAlpha=pa*(1-zp);
      R(zx,zy,3*s,s,'#dfe6ff');R(zx+s,zy+s,s,s,'#dfe6ff');R(zx,zy+2*s,3*s,s,'#dfe6ff')}
    g.globalAlpha=pa;g.restore();return;
  }
  const sit=SITP[pose];let bob=0,o=0,ph=0;
  if(pose==='walk'){ph=Math.floor(tk*7)%4;o=[2,0,-2,0][ph];bob=ph&1}
  else if(pose==='run'){ph=Math.floor(tk*12)%4;o=[4,0,-4,0][ph];bob=ph&1}
  else if(pose==='ride'){ph=Math.floor(tk*10)%4;o=[2,0,-2,0][ph]}
  else if(pose==='dance'){ph=Math.floor(tk*4)%4;g.translate([0,2,0,-2][ph],0);bob=ph&1}
  const lc=L.shorts?L.skin:L.pants,lc2=L.shorts?L.skin2:L.pants2;
  if(sit){
    R(4,-13,12,1,L.pants2);R(4,-12,12,4,L.pants);R(4,-9,12,1,L.pants2);
    R(12,-8,4,6,lc);R(12,-8,1,6,lc2);R(12,-2,6,2,L.shoe);R(12,-1,6,1,'#111');
  }else{
    const leg=(bx,off,c,lift)=>{R(bx+off/2,-13,4,6,L.shorts?L.pants:c);R(bx+off,-7,4,5-lift,c);R(bx+off,-7,1,5-lift,lc2);R(bx+off,-2-lift,5,2,L.shoe);R(bx+off,-1-lift,5,1,'#111')};
    leg(2,-o,lc2,ph===1&&o===0&&pose!=='dance'?1:0);leg(6,o,lc,ph===3&&pose!=='dance'?1:0);
  }
  g.translate(0,(sit?4:0)-bob);
  /* torso */
  R(2,-26,8,14,L.shirt);R(2,-26,2,14,L.sleeve);R(9,-25,1,9,L.shirt2);
  if(!sit)R(2,-13,8,1,L.pants2);
  R(5,-26,3,1,L.skin2);
  if(L.collar){R(4,-26,1,2,'#fff');R(8,-26,1,2,'#fff')}
  if(L.logo)R(5,-22,3,2,L.logo);
  if(L.apron){R(3,-22,6,10,L.apron);R(4,-26,1,4,L.apron);R(8,-26,1,4,L.apron);R(4,-17,4,1,SH2)}
  if(L.tie){R(6,-25,1,8,L.tie);R(5,-25,3,1,L.tie)}
  /* head */
  R(5,-28,3,2,L.skin2);
  R(3,-37,6,1,L.skin);R(2,-36,8,7,L.skin);R(3,-29,6,1,L.skin);
  R(3,-33,1,2,L.skin2);R(2,-31,1,2,L.skin2);R(10,-33,1,2,L.skin);
  R(6,-33,1,2,'#22202a');R(8,-33,1,2,'#22202a');R(7,-30,2,1,'rgba(120,40,40,.55)');
  const hc=L.hair,h2=L.hair2;
  const cap0=()=>{R(3,-38,6,1,hc);R(2,-37,8,2,hc);R(2,-35,2,3,hc);R(4,-35,1,1,hc);R(5,-37,3,1,h2)};
  switch(L.style){
    case 0:cap0();break;
    case 1:cap0();R(1,-36,2,11,hc);R(3,-34,1,7,hc);R(1,-26,3,1,hc);R(1,-33,1,5,h2);break;
    case 2:R(3,-37,6,1,hc);R(2,-36,2,2,hc);break;
    case 3:cap0();R(0,-40,4,4,hc);R(1,-39,1,1,h2);break;
    case 4:R(3,-38,6,1,L.cap);R(2,-37,8,2,L.cap);R(8,-35,5,1,L.cap);R(2,-36,8,1,SH);R(2,-34,2,2,hc);break;
    case 5:R(2,-40,8,1,hc);R(1,-39,10,4,hc);R(1,-35,2,3,hc);R(4,-39,2,1,h2);R(8,-38,1,1,h2);break;
    case 6:cap0();R(0,-35,2,2,hc);R(-1,-33,2,6,hc);R(-1,-32,1,3,h2);break;
  }
  /* arms */
  const fore=L.long?L.sleeve:L.skin;
  const down=(ax,sw=0)=>{R(ax,-25,2,5,L.sleeve);R(ax+sw,-20,2,4,fore);R(ax+sw,-16,2,2,L.skin)};
  const fwd=(dy,len=4)=>{R(9,-24+dy,3,2,L.sleeve);R(12,-24+dy,len,2,fore);R(12+len,-24+dy,2,2,L.skin)};
  const up=ax=>{R(ax,-26,2,3,L.sleeve);R(ax,-33,2,7,fore);R(ax,-35,2,2,L.skin)};
  switch(pose){
    case'type':fwd(Math.floor(tk*6)%2);break;
    case'work':down(0);fwd(Math.floor(tk*3)%2);break;
    case'browse':down(0);fwd(Math.floor(tk*.8)%2?-4:0);break;
    case'read':fwd(0);R(15,-28,5,7,'#f3efe2');R(15,-28,1,7,'#b0413e');R(17,-26,2,1,'#9d97a3');R(17,-24,2,1,'#9d97a3');break;
    case'box':{down(0);const j=Math.floor(tk*5)%2?8:3;fwd(0,j);R(13+j,-25,3,4,'#b0303f');break}
    case'paint':{down(0);const dy=[-4,-2,0,-2][Math.floor(tk*2)%4];fwd(dy);R(17,-24+dy,4,1,'#7a4a2a');R(21,-24+dy,1,1,'#e9c341');break}
    case'eat':case'drink':{
      const sip=Math.floor(tk*.6)%3===0;
      if(!sit)down(0);
      if(sip){R(10,-25,2,4,L.sleeve);R(11,-29,2,4,fore);R(11,-30,2,1,L.skin);R(11,-33,3,3,'#fff');R(11,-33,3,1,'#d9d2c0')}
      else if(sit){fwd(0);R(18,-27,3,4,'#fff');R(18,-27,3,1,'#b98a5a')}
      else{down(10);R(12,-18,3,4,'#fff');R(12,-18,3,1,'#b98a5a')}
      break}
    case'phone':down(0);R(10,-25,2,3,L.sleeve);R(10,-31,2,6,fore);R(9,-35,2,5,'#22232b');R(9,-34,1,2,'#6fa8dc');break;
    case'lift':{
      const u=Math.floor(tk*1.1)%2,by=u?-44:-25;
      if(u){R(0,-26,2,2,L.sleeve);R(10,-26,2,2,L.sleeve);R(0,-42,2,16,L.skin);R(10,-42,2,16,L.skin)}
      else{R(0,-25,2,6,L.sleeve);R(10,-25,2,6,L.sleeve);R(0,-24,2,2,L.skin);R(10,-24,2,2,L.skin)}
      R(-10,by,32,2,'#c9ccd2');R(-10,by,32,1,'#eef0f3');R(-13,by-5,3,12,'#1b1c20');R(-10,by-3,2,8,'#33363d');R(22,by-5,3,12,'#1b1c20');R(20,by-3,2,8,'#33363d');break}
    case'stretch':if(Math.floor(tk*.45)%2){up(0);up(10)}else{down(0);fwd(0)}break;
    case'dance':if(ph&1||Math.floor(tk*2)%2){up(0);down(10)}else{down(0);up(10)}break;
    default:down(0,o/2);down(10,-o/2);
  }
  if(umb){
    R(11,-52,1,30,'#3a3a40');R(11,-22,3,1,'#3a3a40');
    R(-2,-58,26,2,umb);R(-7,-56,36,2,umb);R(-10,-54,42,3,umb);R(-10,-52,42,1,SH2);
    for(let i=0;i<4;i++)R(-10+i*11,-51,9,1,umb);
    R(-2,-58,26,1,HL);R(10,-60,2,2,'#3a3a40');for(let i=1;i<4;i++)R(-10+i*10.5,-56,1,5,SH);
  }
  g.restore();
}

/* ---------- room furniture ---------- */
function shell(room,wall,wain,floor,fl2,kind){
  const sd=room.i*37,v=CUR;if(v&&v.p)[wall,wain,floor,fl2,kind]=v.p;
  CUR=null;
  R(0,0,RW,51,wall);
  for(let i=0;i<50;i++)R(fl(hash(i+sd)*RW),fl(hash(i*3+sd)*49),.5,.5,i%2?'rgba(0,0,0,.05)':'rgba(255,255,255,.06)');
  if(v){wallPat(v,sd);if(v.x)for(const p of v.x)prop(room,p)}
  R(0,0,RW,2.5,'rgba(0,0,0,.12)');R(0,2.5,RW,3,'rgba(0,0,0,.05)');R(0,0,2,51,'rgba(0,0,0,.07)');R(RW-2,0,2,51,'rgba(0,0,0,.07)');
  if(wain){R(0,38,RW,13,wain);R(0,38,RW,.5,HL2);R(0,38.5,RW,.5,SH);for(let x=5;x<RW;x+=11){R(x,40,.5,8.5,SH);R(x+.5,40,.5,8.5,'rgba(255,255,255,.08)')}}
  R(0,49.5,RW,1.5,'rgba(0,0,0,.28)');R(0,49.5,RW,.5,HL);
  R(0,51,RW,5,floor);R(0,51,RW,.5,fl2);
  if(kind==='wood'){for(let i=0;i<3;i++){R(0,52.5+i*1.5,RW,.5,'rgba(0,0,0,.14)');for(let x=(i*9)%13;x<RW;x+=13)R(x,51+i*1.5,.5,1.5,'rgba(0,0,0,.18)')}for(let i=0;i<20;i++)R(fl(hash(i+sd+9)*RW),51.5+fl(hash(i*5+sd)*4),3,.5,'rgba(255,255,255,.06)')}
  else if(kind==='tile'){for(let x=0;x<RW;x+=6){R(x,51,.5,5,'rgba(0,0,0,.16)');if((x/6)&1)R(x+.5,51.5,5.5,4.5,'rgba(0,0,0,.09)')}R(0,53.5,RW,.5,'rgba(0,0,0,.1)')}
  else if(kind==='check'){for(let x=0,i=0;x<RW;x+=4,i++){R(x,i%2?51:53.5,4,2.5,fl2);R(x,51,.5,5,'rgba(0,0,0,.08)')}R(0,51,RW,.5,'rgba(0,0,0,.2)')}
  else if(kind==='conc'){for(let i=0;i<40;i++)R(fl(hash(i+sd+3)*RW),51.5+fl(hash(i*7+sd)*4),.5+(i%3)*.5,.5,i%3?'rgba(0,0,0,.12)':'rgba(255,255,255,.1)');for(const x of [22,58,90])R(x,51,.5,5,'rgba(0,0,0,.14)')}
  else{for(let i=0;i<70;i++)R(fl(hash(i+sd+3)*RW),51.5+fl(hash(i*7+sd)*4),.5,.5,i%3?'rgba(0,0,0,.14)':'rgba(255,255,255,.1)')}
  CUR=v;
}
function door(room,c='#6b4a35'){
  const sv=CUR,st=VI%3;if(sv)c=rm(c);CUR=null;
  R(88,27,12,24,'#3a2a20');R(88,27,12,.5,'rgba(255,255,255,.15)');
  if(room.doorT>0){R(89,28,10,23,'#15131a');R(89,28,3,23,c);R(89,28,.5,23,HL);R(92,28,7,23,'rgba(255,220,150,.07)');CUR=sv;return}
  R(89,28,10,23,c);
  if(st===1){R(90.5,29.5,7,19.5,'#9fc4c8');R(90.5,29.5,7,.5,SH2);R(92,30.5,1,17,HL2);R(90.5,39.5,7,.5,c);R(96.5,40.5,1,4,'#c9ccd2')}
  else if(st===2){for(let x=91;x<99;x+=2.5)R(x,28,.5,23,'rgba(0,0,0,.14)');disc(94,34.5,3,'rgba(0,0,0,.3)');disc(94,34.5,2.5,'#9fc4c8');R(93,33,1,2,HL2);R(89,44,10,.5,SH2);R(96.5,39,1.5,2.5,'#c9ccd2')}
  else{for(const py of [29.5,40]){R(90.5,py,7,8.5,'rgba(0,0,0,.1)');R(90.5,py,7,.5,SH2);R(90.5,py,.5,8.5,SH2);R(90.5,py+8,7,.5,HL);R(97,py,.5,8.5,HL)}
    R(96.5,38.5,1.5,2.5,'#8a7a3a');R(96.5,39,2,1,'#e2c15a')}
  R(89,30,.5,2,'#22202a');R(89,46,.5,2,'#22202a');CUR=sv;
}
function lamp(x,room){
  const sv=CUR,st=VI%5,lit=room.lit;CUR=null;
  R(x,0,.5,4,'#22232b');
  if(st===1){R(x-1,3.5,2.5,1,'#33363d');disc(x+.25,7.5,3,lit?'#fff3c4':'#b9b2a0');R(x-2,6,1.5,1,HL2)}
  else if(st===2){R(x,4,.5,2.5,'#22232b');R(x-.5,6.5,1.5,.5,'#8a6a2a');R(x-.5,7,1.5,2.5,lit?'#ffd36b':'#8a7a55');if(lit)disc(x+.25,8,2.5,'rgba(255,210,110,.14)')}
  else if(st===3){R(x-4,4,8.5,4,'#e6dccb');R(x-4,4,8.5,.5,HL2);R(x-4,7.5,8.5,.5,SH);if(lit)R(x-3.5,4.5,7.5,3,'rgba(255,236,170,.5)')}
  else if(st===4){R(x-2.5,4,5.5,1,'#8a6a2a');R(x-3.5,5,7.5,2,'#c9a24b');R(x-3.5,5,7.5,.5,HL2);R(x-1.5,7,3.5,.5,lit?'#fff7d6':'#8a8a90')}
  else{R(x-1,4,2.5,1,'#33363d');R(x-2,5,4.5,1,'#3d4048');R(x-3,6,6.5,1,'#474a53');R(x-3,6,6.5,.5,HL);R(x-1.5,7,3.5,.5,lit?'#fff7d6':'#8a8a90')}
  if(lit)for(let i=0;i<8;i++)R(x-3-i*1.6,8+i*5.5,6.5+i*3.2,5.5,'rgba(255,236,170,.028)');
  CUR=sv;
}
const at=(room,n)=>{const a=room.spots[n]&&room.spots[n].by;return a&&a.state==='at'};
function chair(x,right,c='#3b2a20'){
  const sv=CUR,st=VI%5;if(sv)c=rm(c);CUR=null;
  const bx=right?x+6:x-1;
  if(st===1){const tx=right?bx-1:bx;R(tx,38,2,13,c);R(tx,38,2,.5,HL);R(x-1,49,8,2.5,light(c,.14));R(x-1,49,8,.5,HL2);R(x-1,51.5,1,3.5,dark(c,.3));R(x+6,51.5,1,3.5,dark(c,.3))}
  else if(st===2){R(bx,39,1,12,c);R(bx,39,1,.5,HL);const ix=right?bx-2:bx+1;R(ix,39.5,2,.5,c);R(ix,43.5,2,.5,c);R(x-1,50.5,8,1,c);R(x-1,50.5,8,.5,HL);R(x-.5,51.5,.5,3.5,c);R(x+6.5,51.5,.5,3.5,c)}
  else if(st===3){const tx=right?bx-1.5:bx;R(tx,36,2.5,19,c);R(tx,36,2.5,.5,HL);R(right?tx:tx+2,37,.5,12,light(c,.2));R(x-1,49.5,8,5.5,dark(c,.15));R(x-1,49.5,8,1.5,light(c,.16));R(x-1,54.5,8,.5,SH2)}
  else if(st===4){R(bx,42,.5,9,'#aab2b8');R(right?bx-.5:bx,42,1,3.5,c);R(x-1,50.5,8,1,c);R(x-1,50.5,8,.5,HL2);for(let i=0;i<7;i++){R(x-.5+i,51.5+i*.5,.5,.5,'#aab2b8');R(x+6-i,51.5+i*.5,.5,.5,'#aab2b8')}}
  else{R(bx,40,1,11,c);R(bx,40,1,.5,HL);R(right?bx-.5:bx+1,42,.5,7,dark(c,.2));
    R(x-1,50.5,8,1,c);R(x-1,50.5,8,.5,HL);R(x-1,51.5,1,3.5,c);R(x+6,51.5,1,3.5,c);R(x,53,6,.5,dark(c,.25))}
  CUR=sv;
}
const DESKS=[3,29,55],BOOKC=['#b0413e','#3f6fa0','#d9a441','#4f8a5b','#7a4f8f','#e6dccb','#c26a3a','#2f4858'],BOTC=['#5fa86a','#c98a3a','#d9d2c0','#a83e4a','#4f7fb0'];
const PAINTS=['#d84c4c','#2f6fb0','#e9c341','#4a9a72','#b65fa8','#e07b39','#1f2a44','#f0a6b8'];
function plant(x,y,s){
  const sv=CUR,st=VI%3;CUR=null;
  R(x,y,4,4,st===1?'#d9d2c0':st===2?'#55585f':'#b5603c');R(x-.5,y,5,1,st===1?'#f4f1ea':st===2?'#77777f':'#c97a52');R(x+.5,y+3.5,3,.5,SH2);
  if(st===1){R(x+1,y-7,2,7,'#4f8a5b');R(x+1,y-7,.5,7,'#6fae7a');R(x-.5,y-4.5,1,2.5,'#4f8a5b');R(x-.5,y-2.5,1.5,1,'#4f8a5b');R(x+3.5,y-5.5,1,3,'#4f8a5b');R(x+3,y-3,1.5,1,'#4f8a5b');R(x+1.5,y-8,1,1,'#f0a6b8')}
  else if(st===2){for(let i=0;i<5;i++){const h=5+fl(hash(i+s)*5);R(x-.5+i,y-h,1,h,i%2?'#4f8a5b':'#3a6e48');R(x-.5+i,y-h,.5,h,'#8fc48f')}}
  else{for(let i=0;i<7;i++){const h=hash(i+s);R(x+fl(h*4)-.5,y-2-fl(hash(i*3+s)*5),1.5,2.5,i%2?'#4f8a5b':'#3a6e48')}R(x+1.5,y-4,1,4,'#3a6e48')}
  CUR=sv;
}
function pic(x,y,w,h,c,bg){R(x,y,w,h,c);R(x,y,w,.5,HL);R(x+.5,y+.5,w-1,h-1,bg);R(x+.5,y+h-.5,w-.5,.5,SH2)}

const BIZ={
  office:{name:'Office',swatch:'#7f9cc9',
    spots:{desk0:{x:4,pose:'type',dir:1,dur:[8,20]},desk1:{x:30,pose:'type',dir:1,dur:[8,20]},desk2:{x:56,pose:'type',dir:1,dur:[8,20]},
      cooler:{x:75,pose:'drink',dir:1,dur:[3,6]},m1:{x:14,pose:'work',dir:1,dur:[2,4]},m2:{x:42,pose:'work',dir:-1,dur:[2,4]},m3:{x:68,pose:'work',dir:1,dur:[2,4]}},
    roles:[
      {n:3,stagger:.6,look:'office',phases:[{a:8.6,b:12.2,d:'wk',spots:['desk$','desk$','desk$','cooler']},{a:13,b:17.7,d:'wk',spots:['desk$','desk$','desk$','cooler']}]},
      {n:1,stagger:.3,look:'janitor',phases:[{a:19.3,b:20.5,d:'wk',spots:['m1','m2','m3']}]}],
    back(room){
      shell(room,'#d5dbe0','#bcc5cd','#5f6f82','#74859a','carpet');door(room,'#8a94a0');
      for(let x=4;x<84;x+=20){R(x,0,14,1.5,'#f4f6f8');R(x,1.5,14,.5,room.lit?'#fffbe8':'#9aa0a8');R(x+7,0,.5,1.5,'#c3c9d0')}
      if(room.lit)for(let i=0;i<6;i++)R(0,2+i*6,RW,6,'rgba(240,248,255,.012)');
      pic(33,9,20,13,'#8a94a0','#f4f4f0');for(let i=0;i<4;i++)R(35,12+i*2.5,16,.5,'#dfe3e6');
      R(36,16,2,4.5,'#7f9cc9');R(39.5,13,2,7.5,'#e07b39');R(43,15,2,5.5,'#7f9cc9');R(46.5,11.5,2,9,'#4f8a5b');R(35,20.5,16,.5,'#55585f');
      disc(69.5,13.5,3.5,'#33363d');disc(69.5,13.5,3,'#f4f4f0');
      {const m=E.min%60/60*6.283,hh=E.min/720*6.283;for(let k=1;k<=5;k++)R(fl(69.5+Math.sin(m)*k*.5),fl(13.5-Math.cos(m)*k*.5),.5,.5,'#33363d');for(let k=1;k<=3;k++)R(fl(69.5+Math.sin(hh)*k*.5),fl(13.5-Math.cos(hh)*k*.5),.5,.5,'#a8323a')}
      R(5,24,20,.5,'#8a94a0');R(5,24.5,20,.5,SH);for(let i=0;i<11;i++){const h=hash(i+room.i*5);R(6+i*1.5,24-4-fl(h*1.5),1,4+fl(h*1.5),['#3d4f73','#a8323a','#e6dccb','#4f8a5b','#33363d'][(h*5)|0]);R(6+i*1.5,21.5,1,.5,HL2)}
      R(82,36,5,15,'#e8eef2');R(82,36,.5,15,'#fff');R(86.5,36,.5,15,'#b9c2cb');R(83,28.5,3,7.5,'#7cc4ee');R(83,28.5,1,7.5,'#b5e0f7');R(83.5,28,2,.5,'#3d7ea6');R(83,40,1,1,'#3d7ea6');R(85,40,1,1,'#c8553d');R(82.5,43,4,.5,'#b9c2cb');
      for(const dx of DESKS){R(dx,39,2,12,'#2f3640');R(dx,39,2,.5,HL);R(dx+.5,41,1,7,'#3d4552');R(dx,50.5,8,1,'#2f3640');R(dx,50.5,8,.5,HL);R(dx+3.5,51.5,1,2,'#55585f');R(dx+1,53.5,6,.5,'#22262d');R(dx+1,54,1,1,'#15151a');R(dx+6,54,1,1,'#15151a');R(dx+1.5,47,5,.5,'#22262d')}
    },
    mid(){for(const dx of DESKS){
      R(dx+10,45,14,2,'#c9a36b');R(dx+10,45,14,.5,'#e3c18c');R(dx+10,46.5,14,.5,'#a8844f');R(dx+10,47,1,8,'#a8844f');R(dx+19,47,5,8,'#b8925a');R(dx+19,47,.5,8,'#a8844f');
      for(const y of [48,51])R(dx+19.5,y,4,2.5,'#c9a36b'),R(dx+21,y+1,1.5,.5,'#6b4a35');
      R(dx+18,43,2,2,'#33363d');R(dx+17,44.5,4,.5,'#22262d');R(dx+15,35,7,8,'#22262d');R(dx+15.5,35.5,6,7,'#3a4350');R(dx+15,35,7,.5,'#44474f');
      R(dx+11,44,4,1,'#55585f');R(dx+11,44,4,.5,'#8a8d94');R(dx+22.5,42.5,1.5,2.5,'#e55050');R(dx+22.5,42.5,1.5,.5,'#fff');
    }},
    glow(room){DESKS.forEach((dx,i)=>{if(at(room,'desk'+i)){R(dx+15.5,35.5,6,7,'#bfe3ff');R(dx+15.5,35.5,6,1,'#6fa8dc');for(let k=0;k<4;k++)R(dx+16,37.5+k,2+((Math.floor(E.T*2)+i+k*3)%4)*.5+1,.5,'#5a7fa8');if(E.day<.5)R(dx+8,36,7,8,'rgba(160,210,255,.07)')}})}
  },
  apartment:{name:'Apartment',swatch:'#dcc9a6',
    spots:{bed:{x:6,y:-2,pose:'sleep',dir:1,dur:[30,60]},sofa:{x:43,pose:'sit',dir:1,dur:[8,18]},phone:{x:76,pose:'phone',dir:-1,dur:[4,8]},shelf:{x:28,pose:'browse',dir:1,dur:[3,5]},stand:{x:62,pose:'stand',dir:-1,dur:[2,4]}},
    roles:[{n:1,stagger:1.2,look:'home',phases:[
      {a:22.8,b:6.8,d:'wk',spots:['bed']},{a:6.8,b:8.3,d:'wk',spots:['sofa','phone','shelf','stand']},{a:18.3,b:22.8,d:'wk',spots:['sofa','sofa','phone','shelf','stand']},
      {a:23.6,b:8.6,d:'we',spots:['bed']},{a:8.6,b:11.5,d:'we',spots:['sofa','sofa','phone','shelf','stand']},{a:14.5,b:23.6,d:'we',spots:['sofa','sofa','phone','shelf','stand']}]}],
    back(room){
      shell(room,'#dcc9a6',null,'#8b5e3c','#a57448','wood');
      for(let x=3;x<RW;x+=6){R(x,0,.5,49.5,'rgba(0,0,0,.05)');for(let y=3+(x%4);y<48;y+=7)R(x-1,y,2.5,.5,'rgba(0,0,0,.07)'),R(x-.5,y-.5,1.5,1.5,'rgba(255,255,255,.1)')}
      R(0,0,RW,1.5,'#f1ead8');R(0,1.5,RW,.5,SH);
      door(room);
      pic(7,13,14,10,'#5a3b28','#9fc0c8');R(7.5,18.5,13,4,'#6f9a7a');R(7.5,17,5,2,'#5a8a6a');R(11,16,6,3,'#7fa98a');R(15,14.5,2,2,'#f4e3a0');R(7.5,21,13,1.5,'#4f7a5a');
      R(35,20,24,1,'#5a3b28');R(35,20,24,.5,'#7a553c');R(36,21,.5,2,'#3b2619');R(57.5,21,.5,2,'#3b2619');
      for(let i=0;i<14;i++){const h=hash(i+room.i*3);if(i===9){R(50,16,3,4,'#b5603c');R(50.5,13.5,2,2.5,'#4f8a5b');continue}if(i>9&&i<12)continue;R(36+i*1.5,15+fl(h*2),1.5,5-fl(h*2),BOOKC[(hash(i*3+room.i)*8)|0]);R(36+i*1.5,16.5+fl(h*2),1.5,.5,HL2)}
      R(61,30,.5,21,'#3a3a40');R(59.5,50.5,3.5,.5,'#3a3a40');R(58.5,25,5.5,1,room.lit?'#fff3c4':'#c9b78c');R(58,26,6.5,2,room.lit?'#ffe6a0':'#b9a57a');R(57.5,28,7.5,2,room.lit?'#f6d98a':'#a8946a');
      if(room.lit)for(let i=0;i<5;i++)R(55-i*2,30+i*4,12+i*4,4,'rgba(255,225,150,.03)');
      /* bed */
      R(2,37,2,15,'#5a3b28');R(2,37,2,.5,HL);R(2.5,39,1,10,'#6b4a35');R(32,43,2,9,'#5a3b28');R(32,43,2,.5,HL);R(3,50,30,2,'#5a3b28');R(3,50,30,.5,'#7a553c');R(4,52,1,3,'#3b2619');R(31,52,1,3,'#3b2619');
      R(4,46,28,4,'#f1ede4');R(4,49.5,28,.5,'#cfc8ba');R(5,43.5,7,2.5,'#fff');R(5,45.5,7,.5,'#d9d4c8');R(5.5,44,2,.5,'#e6e1d6');
      if(!at(room,'bed')){const L=room.slots[0]&&room.slots[0].look,bc=L?L.blanket:'#5b7fb8';R(13,45.5,19,4.5,bc);R(13,45.5,19,.5,HL2);R(13,45.5,1.5,4.5,'#f4f1ea');for(let i=0;i<4;i++)R(17+i*4,46,1,4,'rgba(255,255,255,.14)')}
      R(0,43,2,8,'#5a3b28');R(0,43,2,.5,HL);
      /* rug, sofa, tv */
      R(39,53,38,2,'#b0503f');R(39,53,38,.5,'#c96a58');for(let x=40;x<76;x+=3)R(x,54,1.5,.5,'#e0b04a');R(38.5,53,.5,2,'#e6dccb');R(77,53,.5,2,'#e6dccb');
      R(36,39.5,3,12.5,'#8a3a32');R(36,39.5,3,.5,HL);R(36,47,22,5,'#a8483e');R(39,44.5,17,2.5,'#bf5a4e');R(39,44.5,17,.5,'#d47264');R(47.5,44.5,.5,2.5,'#8a3a32');R(56,43.5,2.5,8.5,'#8a3a32');R(56,43.5,2.5,.5,HL);R(36,51.5,22.5,.5,'#6e2c26');R(37,52,1,3,'#3b2619');R(56.5,52,1,3,'#3b2619');
      R(39.5,41.5,4,3,'#e0b04a');R(39.5,41.5,4,.5,HL2);
      R(67,46,17,6,'#4a3626');R(67,46,17,.5,'#6b4c31');R(68,47.5,7,3.5,'#3b2a1c');R(76,47.5,7,3.5,'#3b2a1c');R(71,49,1,.5,'#c9a24b');R(79,49,1,.5,'#c9a24b');R(68,52,1,3,'#3b2619');R(82,52,1,3,'#3b2619');
      R(68,33.5,15,11.5,'#15151a');R(68.5,34,14,10,'#1c2430');R(68.5,34,14,.5,'#2a3444');R(74,45,3,1,'#15151a');R(82,44.5,.5,.5,'#d84c4c');
      plant(84.5,47,room.i);
    },
    glow(room){if(at(room,'sofa')){const k=Math.floor(E.T*3);const c=[90+hash(k)*120,120+hash(k+1)*100,170+hash(k+2)*80];R(68.5,34,14,10,css(c));R(68.5,40,14,4,css(mix(c,[20,30,50],.45)));R(70+(k%5),36,4,5,'rgba(255,255,255,.3)');R(77-(k%3),38,2,4,'rgba(20,20,40,.35)');if(!room.lit||E.day<.4)R(36,26,48,29,'rgba(120,170,255,.06)')}}
  },
  cafe:{name:'Cafe',swatch:'#587a5c',open:[7,19],
    spots:{b1:{x:9,pose:'work',dir:1,dur:[3,7],behind:1},b2:{x:21,pose:'work',dir:1,dur:[3,6],behind:1},b3:{x:32,pose:'stand',dir:1,dur:[2,5],behind:1},
      order:{x:42,pose:'stand',dir:-1,dur:[2,4]},s1:{x:45,pose:'eat',dir:1,dur:[10,25]},s2:{x:58,pose:'eat',dir:-1,dur:[10,25]},s3:{x:67,pose:'eat',dir:1,dur:[10,25]},s4:{x:80,pose:'eat',dir:-1,dur:[10,25]}},
    roles:[{n:1,stagger:.2,look:'barista',phases:[{a:6.5,b:19.4,spots:['b1','b2','b3']}]},
      {flow:1,n:4,first:'order',look:'casual',stay:[16,32],spots:['s1','s2','s3','s4'],f:(h,we)=>inSpan(h,7,19)?.3+.7*bump(h,8.2,1.2)+.5*bump(h,12.5,1)+.5*bump(h,15.5,1.2)+(we?.2:0):0}],
    back(room){
      shell(room,'#eadfc6','#587a5c','#cfc4ae','#efe6d4','tile');
      door(room,'#3f5a44');R(90.5,29.5,7,8.5,'#9fc4c8');R(90.5,29.5,7,.5,SH2);R(92,30.5,1,6,HL2);
      for(const x of [54,76]){R(x,0,.5,6,'#22232b');R(x-1.5,6,3.5,1,'#c98a3a');R(x-2.5,7,5.5,2.5,'#d9a441');R(x-2.5,7,5.5,.5,HL2);R(x-1,9.5,2.5,.5,room.lit?'#fff7d6':'#8a8a90');if(room.lit)for(let i=0;i<7;i++)R(x-3-i*1.4,10+i*5.5,6.5+i*2.8,5.5,'rgba(255,225,150,.03)')}
      pic(5,7,32,15,'#5a3b28','#27302b');text('CAFE',8,9.5,'#f3e7b3');R(8,15,13,.5,'#f3e7b3');
      for(let i=0;i<3;i++){R(8,16.5+i*1.5,7+hash(i)*4,.5,'#aab8ae');R(19,16.5+i*1.5,2,.5,'#e0b04a');R(25,10+i*3.5,7+hash(i+4)*3,.5,'#aab8ae');R(25,11+i*3.5,4,.5,'#7d8c82');R(33.5,10+i*3.5,1.5,.5,'#e0b04a')}
      R(4,28,34,1,'#5a3b28');R(4,28,34,.5,'#7a553c');R(5,29,.5,2,'#3b2619');R(36.5,29,.5,2,'#3b2619');
      for(let i=0;i<10;i++){const x=5.5+i*3.2;if(i%4===3){R(x,24,2,4,'#b5603c');R(x,24,2,1,'#3b2619');continue}R(x,25.5,2,2.5,i%3?'#f4f4f0':'#d9a441');R(x,25.5,2,.5,HL2);R(x+2,26,.5,1,i%3?'#f4f4f0':'#d9a441')}
      pic(64,12,12,10,'#5a3b28','#f1e6cf');disc(70,17,2.5,'#6b4a35');disc(70,17,1.5,'#c9a36b');R(71.5,14,1,1.5,'#d9d2c0');
      plant(40.5,33,room.i+4);
      chair(45,0);chair(58,1);chair(67,0);chair(80,1);
    },
    mid(){
      R(3,41,38,2,'#6b4a35');R(3,41,38,.5,'#8f6a4e');R(3,42.5,38,.5,'#4a3222');R(4,43,36,12,'#8a6248');
      for(let x=4;x<40;x+=9){R(x+1,44.5,7,9,'#7b563e');R(x+1,44.5,7,.5,SH2);R(x+1,44.5,.5,9,SH2);R(x+1,53,7,.5,HL);R(x+7.5,44.5,.5,9,HL)}
      R(4,54,36,1,'#4a3222');
      R(26,32.5,9,8.5,'#b8bcc2');R(26,32.5,9,.5,'#e8eef2');R(26,32.5,.5,8.5,'#d5d9de');R(27,34,7,2,'#33363d');R(27.5,34.5,1,1,'#e55050');R(29.5,34.5,1,1,'#6fe0a0');R(31,34.5,2.5,1,'#22262d');
      R(28.5,37,.5,2.5,'#55585f');R(31.5,37,.5,2.5,'#55585f');R(27.5,39.5,2.5,1.5,'#f4f4f0');R(30.5,39.5,2.5,1.5,'#f4f4f0');R(26,40.5,9,.5,'#77777f');R(27,31,4,1.5,'#e8eef2');R(27,31,4,.5,'#fff');
      for(let k=0;k<3;k++){const p=(E.T*.5+k*.33)%1;R(28+k*.5,38-p*4,.5,.5,`rgba(255,255,255,${.5*(1-p)})`)}
      R(6,34.5,13,6.5,'rgba(190,225,238,.55)');R(6,34.5,13,.5,'#8fa9b3');R(6,34.5,.5,6.5,'#8fa9b3');R(18.5,34.5,.5,6.5,'#8fa9b3');R(6,37.5,13,.5,'#8fa9b3');R(7,35,1,5,HL2);
      R(8,36,2.5,1.5,'#c98a3a');R(11.5,36,2.5,1.5,'#e9c9a0');R(15,35.5,2,2,'#a8483e');R(7.5,39,3,1.5,'#e9c9a0');R(8,38.5,2,.5,'#8a5a3c');R(12,39,3,1.5,'#c98a3a');R(16,39,2,1.5,'#f1e6cf');
      R(21.5,37.5,3,3.5,'#33363d');R(22,38,2,1.5,'#9fd3a0');R(36.5,38,2,3,'#f4f4f0');R(37,37,1,1,'#4f8a5b');
      for(const tx of [51,73]){R(tx,45,7,1.5,'#5a3b28');R(tx,45,7,.5,'#7a553c');R(tx+3,46.5,1,7.5,'#3b2619');R(tx+1,54,5,1,'#3b2619');R(tx+1,54,5,.5,HL);R(tx+3,43.5,1,1.5,'#f4f4f0');R(tx+3,42.5,1,1,'#d84c4c')}
    }
  },
  restaurant:{name:'Restaurant',swatch:'#7d2f2f',open:[11.5,22.6],
    spots:{w1:{x:24,pose:'stand',dir:-1,dur:[2,5]},w2:{x:51,pose:'work',dir:-1,dur:[2,5]},w3:{x:78,pose:'stand',dir:-1,dur:[2,5]},
      s1:{x:4,pose:'eat',dir:1,dur:[12,30]},s2:{x:17,pose:'eat',dir:-1,dur:[12,30]},s3:{x:31,pose:'eat',dir:1,dur:[12,30]},s4:{x:44,pose:'eat',dir:-1,dur:[12,30]},s5:{x:58,pose:'eat',dir:1,dur:[12,30]},s6:{x:71,pose:'eat',dir:-1,dur:[12,30]}},
    roles:[{n:1,stagger:.1,look:'waiter',phases:[{a:11,b:14.9,spots:['w1','w2','w3']},{a:17.4,b:23,spots:['w1','w2','w3']}]},
      {flow:1,n:6,look:'casual',stay:[22,40],spots:['s1','s2','s3','s4','s5','s6'],f:(h,we)=>inSpan(h,11.5,14.5)?.25+.6*bump(h,12.8,.9)+(we?.15:0):inSpan(h,18,22.6)?.3+.8*bump(h,20,1.4)+(we?.15:0):0}],
    back(room){
      shell(room,'#7d2f2f','#4b1d1d','#3d2a1e','#57402e','wood');
      for(let x=2;x<RW;x+=5)for(let y=4+(x%2?2.5:0);y<36;y+=5){R(x,y,.5,1.5,'rgba(255,200,120,.1)');R(x-.5,y+.5,1.5,.5,'rgba(255,200,120,.1)')}
      R(0,0,RW,2,'#c9a24b');R(0,2,RW,.5,SH2);R(0,.5,RW,.5,'#e6c878');
      door(room,'#2e1a14');
      for(const x of [13,40,67]){R(x+1,18,1,4,'#8a6a2a');R(x-.5,21.5,4,.5,'#c9a24b');R(x,14,3,4,room.lit?'#ffe9a8':'#8a7a55');R(x,14,3,.5,room.lit?'#fff':'#a39366');R(x-.5,18,4,.5,'#c9a24b');if(room.lit){disc(x+1.5,16,6,'rgba(255,210,130,.07)');disc(x+1.5,16,10,'rgba(255,210,130,.04)')}}
      pic(21,9,16,12,'#c9a24b','#2f4858');R(21.5,16,15,4.5,'#3d6a5a');R(24,14,8,3,'#4f8a6b');R(30,11,3,3,'#f4e3a0');R(21.5,19,15,1.5,'#27424a');R(22,10,14,.5,'#e6c878');
      pic(48,9,16,12,'#c9a24b','#e6dccb');R(52,11,2.5,6,'#4f8a5b');R(51,16.5,4.5,2.5,'#a83e4a');R(56,13,4,4,'#d9a441');R(57,12,2,1,'#4f8a5b');R(55,18,6,1,'#8a6a45');
      R(78,36,7,15,'#3b2619');R(78,36,7,.5,HL);for(let i=0;i<3;i++){R(78.5,38+i*4,6,.5,'#57402e');for(let k=0;k<4;k++)R(79+k*1.5,35.5+i*4,1,2.5,k%2?'#3d6a4a':'#5a2d3a'),R(79+k*1.5,35+i*4,.5,.5,'#c9a24b')}
      for(const x of [4,31,58]){chair(x,0,'#2a1a12');chair(x+13,1,'#2a1a12');R(x-.5,42,.5,6,'#7d2f2f');R(x+19.5,42,.5,6,'#7d2f2f')}
    },
    mid(){for(const x of [4,31,58]){
      R(x+8.5,47,1,7,'#2a1a12');R(x+7,54,4,1,'#2a1a12');
      R(x+4.5,44,10,2,'#f4efe6');R(x+4.5,44,10,.5,'#fff');R(x+5,46,9,4.5,'#e4ddd0');for(let k=0;k<4;k++)R(x+6+k*2,46,.5,4.5,'#cfc7b8');R(x+5,50,9,.5,'#bdb5a6');
      R(x+9,41.5,1,2.5,'#fffbe8');R(x+8.5,43.5,2,.5,'#c9a24b');R(x+5.5,43.5,2.5,.5,'#fff');R(x+11.5,43.5,2.5,.5,'#fff');R(x+6,43,1.5,.5,'#c98a3a');R(x+12,43,1.5,.5,'#5d8c5a');
      R(x+7.5,41.5,.5,2,'rgba(220,235,245,.8)');R(x+7,41,1.5,1,'rgba(160,40,60,.8)');
    }},
    glow(room){if(room.lit)for(const x of [4,31,58]){const f=Math.floor(E.T*6+x)%2;R(x+9,40.5-f*.5,1,1+f*.5,'#ffd36b');R(x+9.5,40.5,.5,.5,'#fff');disc(x+9.5,41,3.5,'rgba(255,200,100,.09)');disc(x+9.5,41,7,'rgba(255,200,100,.05)')}}
  },
  gym:{name:'Gym',swatch:'#e8792b',open:[6,22],autoLit:1,
    spots:{tread:{x:11,y:-3,pose:'run',dir:1,dur:[10,22]},lift:{x:44,pose:'lift',dir:1,dur:[6,12]},bag:{x:60,pose:'box',dir:1,dur:[6,12]},rest:{x:80,pose:'drink',dir:-1,dur:[3,6]}},
    roles:[{flow:1,n:3,look:'gym',stay:[18,34],spots:['tread','lift','bag','rest'],f:h=>inSpan(h,6,22)?.25+.75*bump(h,7,1.2)+.75*bump(h,18.3,1.6):0}],
    back(room){
      shell(room,'#3b4352','#2f3643','#2b2e35','#3a3e47','rubber');R(0,20,RW,2,'#e8792b');R(0,20,RW,.5,'#f79a55');R(0,22,RW,.5,SH2);
      door(room,'#22262d');
      for(const x of [10,44,78]){R(x,0,14,1.5,'#e8eef2');R(x,1.5,14,.5,room.lit?'#fff':'#8a8a90');if(room.lit)for(let i=0;i<5;i++)R(x-i*2,2+i*8,14+i*4,8,'rgba(230,240,255,.02)')}
      text('GYM',5,7,'#e8792b',2);R(5,18,23,.5,'#f79a55');
      R(31,23,42,24,'#22262d');R(31.5,23.5,41,23,'#8fa9b8');R(31.5,23.5,41,23,'rgba(60,70,90,.35)');
      for(let i=0;i<9;i++){R(37+i*1.5,23.5+i*2.5,5,2.5,'rgba(255,255,255,.14)');R(52+i*1.5,23.5+i*2.5,2,2.5,'rgba(255,255,255,.1)')}
      R(45,23.5,.5,23,'#22262d');R(59,23.5,.5,23,'#22262d');R(31.5,40,41,.5,'rgba(255,255,255,.12)');
      if(CUR&&CUR.n==='Spin studio'){
        /* spin bikes stand where the riders sit; drawn in true colours */
        const c0=CUR,sp=Math.floor(E.T*10)%2;CUR=null;
        for(const X of [11,44,60]){
          R(X-3,54,14,1,'#0c0c10');R(X-3,54,14,.5,'#33363d');
          disc(X+8.5,50.5,3,'#1c1e22');disc(X+8.5,50.5,2,'#ff5fa8');disc(X+8.5,50.5,1,'#16161f');
          if(sp)R(X+7,50.5,3.5,.5,'#16161f');else R(X+8.5,49,.5,3.5,'#16161f');
          R(X+2,47.5,1,6.5,'#77777f');R(X+.5,47,4.5,1,'#111');R(X+3,51,5,1,'#55585f');
          R(X+9.5,43,1,7,'#77777f');R(X+8.5,42.5,3.5,1,'#c9ccd2');R(X+11,41,2,2,'#0d2a1a');R(X+11.5,41.5,1,1,'#6fe0ff');
        }
        CUR=c0;
      }else{
      R(31,48,42,1,'#55585f');for(let i=0;i<6;i++){const x=33+i*6.5;R(x,46.5,4,1.5,'#1b1c20');R(x+.5,46,1,2.5,'#33363d');R(x+2.5,46,1,2.5,'#33363d');R(x+1.5,47,1,.5,'#c9ccd2')}
      /* treadmill */
      R(4,52,25,3,'#1c1e22');R(4,52,25,.5,'#33363d');R(5,51,23,1,'#55585f');for(let x=5+((E.T*20)%3);x<28;x+=3)R(fl(x),51,.5,1,'#3a3d44');R(5,54.5,2,.5,'#000');R(26,54.5,2,.5,'#000');
      R(25,34.5,1,17,'#77777f');R(25,34.5,.5,17,'#aab2b8');R(21.5,32.5,6.5,3.5,'#1c1e22');R(22,33,5.5,2,'#0d2a1a');R(22.5,33.5,2,1,'#6fe0a0');R(25.5,33.5,1.5,.5,'#e55050');R(17,40,9,1,'#77777f');R(17,40,1,1.5,'#22232b');
      /* bench and rack */
      R(38,51.5,20,1.5,'#1c1e22');R(38,51.5,20,.5,'#3a3d44');R(39,53,1,2,'#55585f');R(56,53,1,2,'#55585f');R(54,52.5,3,2.5,'#1b1c20');R(54.5,53,2,1.5,'#33363d');R(55,49.5,1,2,'#c9ccd2');R(53.5,49,4,.5,'#c9ccd2');
      /* bag */
      R(66,0,10,1,'#55585f');R(72,1,.5,21,'#77777f');R(72.5,3,.5,1,'#aab2b8');R(69,22,7,19,'#8c2f2f');R(69,22,1.5,19,'#a83e3e');R(75,22,1,19,'#6e2424');R(69,22,7,1,'#22232b');R(69,26,7,.5,'#6e2424');R(69,36,7,.5,'#6e2424');R(70,41,5,.5,'#6e2424');R(70.5,29,4,3,'rgba(255,255,255,.14)');
      }
      R(80.5,24,5,8,'#f4f4f0');R(80.5,24,5,2,'#e8792b');for(let i=0;i<3;i++)R(81.5,27.5+i*1.5,3,.5,'#77777f');
    }
  },
  bookshop:{name:'Bookshop',swatch:'#3f6fa0',open:[10,20],
    spots:{c1:{x:13,pose:'stand',dir:1,dur:[4,9],behind:1},c2:{x:6,pose:'work',dir:1,dur:[2,5],behind:1},
      br1:{x:30,pose:'browse',dir:1,dur:[5,11]},br2:{x:44,pose:'read',dir:-1,dur:[6,12]},br3:{x:58,pose:'browse',dir:1,dur:[5,11]},br4:{x:72,pose:'browse',dir:-1,dur:[5,11]},pay:{x:25,pose:'stand',dir:-1,dur:[2,4]}},
    roles:[{n:1,stagger:.2,look:'clerk',phases:[{a:9.6,b:20.3,spots:['c1','c1','c2']}]},
      {flow:1,n:3,look:'casual',stay:[14,28],spots:['br1','br2','br3','br4','pay'],f:(h,we)=>inSpan(h,10,20)?(.35+.4*bump(h,13,2)+.5*bump(h,17.5,1.5))*(we?1.4:1):0}],
    back(room){
      shell(room,'#e6dcc8',null,'#6e4b33','#86603f','wood');door(room,'#2f4858');R(90.5,29.5,7,8.5,'#9fc4c8');R(92,30.5,1,6,HL2);
      lamp(14,room);
      text('BOOKS',3,12,'#5a3b28');R(3,18,19,.5,'#5a3b28');R(3,19,12,.5,'#a8946a');
      pic(4,22,8,10,'#5a3b28','#f1e6cf');R(5.5,24,5,.5,'#5a3b28');R(5.5,25.5,4,.5,'#8a7a66');R(5.5,27,5,.5,'#8a7a66');R(6,28.5,3,2,'#b0413e');
      R(25,9,61,42,'#5a3b28');R(25,9,61,.5,'#7a553c');R(24.5,8,62,1,'#6b4a35');R(26,10,59,40,'#3d281b');
      for(const vx of [45.5,65.5])R(vx,10,1,40,'#5a3b28');
      for(let k=0;k<4;k++){const by=20+k*10;R(26,by,59,1,'#5a3b28');R(26,by,59,.5,'#7a553c');R(26,by-9,59,1,'rgba(0,0,0,.25)');
        let x=27;while(x<84){if(x>44&&x<47){x=47;continue}if(x>64&&x<67){x=67;continue}
          const h=hash(x*7.3+k*131+room.i*17);if(h<.06){x+=2;continue}
          if(h>.93){for(let s=0;s<3;s++)R(x,by-1.5-s*1.5,5,1.5,BOOKC[(hash(x+s)*8)|0]),R(x,by-1.5-s*1.5,5,.5,HL);x+=5.5;continue}
          const bh=5+((h*97|0)%6)*.5,w=1+((h*31|0)%3)*.5,c=BOOKC[(h*53|0)%8];
          R(x,by-bh,w,bh,c);R(x,by-bh,.5,bh,HL);R(x,by-bh+1,w,.5,HL2);if(w>1)R(x,by-2,w,.5,SH2);x+=w}}
      R(29,53,52,2,'#8a3a32');R(29,53,52,.5,'#a8483e');for(let x=30;x<80;x+=4)R(x,54,2,.5,'#d9a441');
      R(48,47,8,4,'#6b4a35');R(48,47,8,.5,HL);for(let i=0;i<4;i++)R(49+i*1.5,44.5-(i%2)*.5,1.5,2.5+(i%2)*.5,BOOKC[(i*3+room.i)%8]);
      R(21,24,1.5,27,'#8a6a45');R(21,24,.5,27,'#a8844f');
    },
    mid(){
      R(3,42,21,2,'#5a3b28');R(3,42,21,.5,'#7a553c');R(4,44,19,11,'#7b5a3c');R(5.5,45.5,16,8,'#6b4c31');R(5.5,45.5,16,.5,SH2);R(5.5,53,16,.5,HL);R(4,54.5,19,.5,'#3b2619');
      R(15,35.5,6,6.5,'#33363d');R(15,35.5,6,.5,'#55585f');R(15.5,36.5,5,2,'#9fd3a0');R(16,37,2,.5,'#22262d');for(let i=0;i<3;i++)for(let k=0;k<3;k++)R(16+k*1.5,39+i,1,.5,'#aab2b8');
      for(let s=0;s<3;s++){R(5,40.5-s*1.5,6,1.5,BOOKC[(s*3+1)%8]);R(5,40.5-s*1.5,6,.5,HL)}
      R(12,40,1.5,2,'#f4f4f0');R(12.5,38,.5,2,'#4f8a5b');
    }
  },
  bar:{name:'Bar',swatch:'#ff5fa8',open:[17,2],tint:'rgba(70,20,110,.26)',
    spots:{k1:{x:10,pose:'work',dir:1,dur:[3,6],behind:1},k2:{x:28,pose:'work',dir:1,dur:[3,6],behind:1},k3:{x:44,pose:'stand',dir:1,dur:[2,5],behind:1},
      st1:{x:7,y:-1,pose:'eat',dir:1,dur:[10,24]},st2:{x:21,y:-1,pose:'eat',dir:1,dur:[10,24]},st3:{x:35,y:-1,pose:'eat',dir:-1,dur:[10,24]},st4:{x:49,y:-1,pose:'eat',dir:-1,dur:[10,24]},
      d1:{x:65,pose:'dance',dir:1,dur:[6,14]},d2:{x:77,pose:'dance',dir:-1,dur:[6,14]}},
    roles:[{n:1,stagger:.1,look:'bartender',phases:[{a:16.5,b:2.3,spots:['k1','k2','k3']}]},
      {flow:1,n:6,look:'night',stay:[20,38],spots:['st1','st2','st3','st4','d1','d2'],f:(h,we)=>{if(!inSpan(h,17,2))return 0;const hh=h<12?h+24:h;return(.25+.85*bump(hh,22.5,2.2))*(we?1.3:1)}}],
    back(room){
      shell(room,'#2b2040','#1f1730','#2a1a16','#3a2620','wood');
      for(let y=3;y<37;y+=3){R(0,y,RW,.5,'rgba(0,0,0,.18)');for(let x=(y%2)*4;x<RW;x+=8)R(x,y-2.5,.5,2.5,'rgba(0,0,0,.14)')}
      door(room,'#1a1326');
      R(4,13,52,22,'#1a1326');R(5,14,50,20,'#3a2c52');for(let i=0;i<10;i++)R(8+i*2,14+i*2,6,2,'rgba(255,255,255,.04)');
      for(const sy of [24,33.5]){R(5,sy,50,1,'#5a3b28');R(5,sy,50,.5,'#8a6a45');
        for(let x=6.5;x<53;x+=2.5){const h=hash(x*3+sy+room.i),bh=4+fl(h*3),c=BOTC[(h*40|0)%5];R(x,sy-bh,1.5,bh,c);R(x,sy-bh,.5,bh,HL2);R(x+.5,sy-bh-1.5,.5,1.5,c);R(x+.5,sy-bh-2,.5,.5,'#d9d2c0');R(x,sy-bh+1.5,1.5,1,'rgba(244,240,224,.7)')}}
      text('BAR',64,9,'#5a2a48',2);
      disc(72,3,2.5,'#c9ccd2');for(let i=0;i<6;i++)R(70+((i*3)%5),1+((i*2)%4),1,1,i%2?'#eef0f3':'#8a8d94');R(72,0,.5,1,'#55585f');
      R(60,26,11,10,'#1a1326');R(60.5,26.5,10,9,'#2f4858');R(62,28,3,3,'#e9c341');R(66,31,3,3,'#d84c4c');
      R(84,44,3,7,'#1c1c22');R(83.5,43,4,1,'#33363d');R(84.5,45,2,2,'#55585f');
    },
    mid(){
      R(3,40,56,2,'#7a4f2e');R(3,40,56,.5,'#a8744a');R(3,41.5,56,.5,'#4a2f1e');R(4,42,54,13,'#4a2f1e');
      for(let x=5;x<56;x+=9){R(x,43.5,7.5,7.5,'#573824');R(x,43.5,7.5,.5,SH2);R(x,43.5,.5,7.5,SH2);R(x,50.5,7.5,.5,HL);R(x+7,43.5,.5,7.5,HL)}
      R(4,52.5,54,1,'#b58a3a');R(4,52.5,54,.5,'#e6c878');for(let x=8;x<58;x+=12)R(x,53.5,.5,1.5,'#8a6a2a');
      R(29,33.5,6,1,'#c9c9c9');R(29,33.5,6,.5,'#fff');R(30,34.5,1,5.5,'#c9c9c9');R(33,34.5,1,5.5,'#c9c9c9');R(29.5,36,2,.5,'#22232b');R(32.5,36,2,.5,'#22232b');R(31.5,34.5,.5,3,'#8a8d94');
      for(const x of [14,40,52]){R(x,38,1.5,2,'rgba(220,235,245,.7)');R(x,38.5,1.5,1,'rgba(230,170,60,.8)')}
      R(22,39,3,1,'#f4f4f0');R(23,38.5,1,.5,'#5d8c5a');
      for(const x of [7,21,35,49]){R(x-.5,49.5,7,1,'#8c2f2f');R(x-.5,49.5,7,.5,'#b04a4a');R(x,50.5,6,.5,'#1c1c22');R(x+2.5,51,1,4,'#aab2b8');R(x+1,53,4,.5,'#aab2b8');R(x+.5,54.5,5,.5,'#55585f')}
    },
    glow(room){
      if(!room.lit)return;
      const on=Math.floor(E.T*1.5)%9;
      R(60,5,32,18,'rgba(255,95,168,.08)');R(62,7,28,14,'rgba(255,95,168,.08)');text('BAR',64,9,on?'#ff7fbd':'#c24a86',2);if(on)text('BAR',64.5,9.5,'rgba(255,230,245,.55)',1.5);
      R(62,20.5,25,.5,on?'#6fe0ff':'#3a8aa0');
      const cols=[[255,80,160],[80,200,255],[255,220,80]];
      for(let i=0;i<3;i++){const k=(Math.floor(E.T*2)+i)%3;R(62+i*9,51,8,5,css(cols[k],.32));for(let j=0;j<8;j++)R(64+i*9-j*.4,3+j*6,4+j*.8,6,css(cols[k],.03))}
      for(let i=0;i<8;i++){const a=E.T*.8+i*.8;R(fl(72+Math.cos(a)*(12+i*3)),fl(22+Math.sin(a*1.3)*14+i),1,1,'rgba(255,255,255,.35)')}
    }
  },
  studio:{name:'Art studio',swatch:'#e9c341',
    spots:{e1:{x:21,pose:'paint',dir:1,dur:[8,18]},e2:{x:53,pose:'paint',dir:1,dur:[8,18]},mix:{x:74,pose:'work',dir:1,dur:[2,4]},look:{x:10,pose:'stand',dir:1,dur:[2,4]}},
    roles:[{n:1,stagger:1.5,look:'artist',phases:[{a:9.5,b:13,spots:['e1','e1','e1','mix','look']},{a:14,b:19.6,spots:['e1','e1','e1','mix','look']}]},
      {flow:1,n:1,look:'casual',stay:[26,42],spots:['e2','e2','mix'],f:(h,we)=>we?(inSpan(h,10,16)?.9:0):(inSpan(h,17,20.5)?.9:0)}],
    init(room){room.st={p:[[],[]],pt:0,done:0}},
    tick(room,dt){
      room.st.pt-=dt;if(room.st.pt>0)return;room.st.pt=.22;
      ['e1','e2'].forEach((n,i)=>{if(!at(room,n))return;const p=room.st.p[i];if(p.length>170){p.length=0;room.st.done++}
        const base=(room.st.done+i*3+room.i)%8;p.push([fl(Math.random()*9.5),fl(Math.random()*14),1+fl(Math.random()*2),Math.random()<.65?PAINTS[(base+(Math.random()*3|0))%8]:pick(PAINTS)])});
    },
    back(room){
      shell(room,'#eceae4',null,'#b9b2a6','#cfc9bd','concrete');
      for(let i=0;i<34;i++){const x=fl(hash(i+room.i*9)*RW),y=51.5+fl(hash(i*5+room.i)*4);R(x,y,.5+(i%3)*.5,.5,PAINTS[i%8]);if(i%5===0)R(x+.5,y+.5,1.5,.5,PAINTS[i%8])}
      for(let x=0;x<RW;x+=13)R(x,0,.5,49.5,'rgba(0,0,0,.04)');
      door(room,'#8a94a0');lamp(46,room);lamp(14,room);
      for(let i=0;i<3;i++){const x=4+i*13+(i>1?44:0),s=room.st.done+i*5+room.i,a=PAINTS[(hash(s)*8)|0],b=PAINTS[(hash(s+1)*8)|0],c=PAINTS[(hash(s+2)*8)|0];
        pic(x,9,11,13,'#33363d',a);R(x+.5,15,10,6.5,b);R(x+2,12,4,4.5,c);R(x+5.5,16,3.5,3.5,a);R(x+1,18,3,2,'#fbfaf5');R(x+7,10.5,2,2,'#fbfaf5');R(x+5,9,.5,-2,'#77777f')}
      R(76,41.5,12,1,'#8a6a45');R(76,41.5,12,.5,'#a8844f');R(77,42.5,1,8.5,'#8a6a45');R(86.5,42.5,1,8.5,'#8a6a45');R(77,47,10,.5,'#8a6a45');
      for(let i=0;i<4;i++){const c=PAINTS[(i*3+room.i)%8];R(77+i*2.7,37.5,2,4,'#c9ccd2');R(77+i*2.7,37.5,2,1,c);R(77+i*2.7,38.5,.5,2,c);R(77+i*2.7,37.5,.5,4,HL2)}
      R(78,44,3,3,'#e9e4d8');for(let i=0;i<3;i++)R(78.5+i,41.5-i%2-2,.5,2+i%2,'#8a6a45');R(83,44.5,3.5,2.5,'#6a7fa8');
      [30,62].forEach((ex,i)=>{
        R(ex-.5,31,1,24,'#8a6a45');R(ex+10.5,31,1,24,'#8a6a45');R(ex+5,21,1,34,'#7a5a38');R(ex-1.5,44,14,1,'#8a6a45');R(ex-1.5,44,14,.5,'#a8844f');R(ex+3,24.5,5,1,'#8a6a45');
        R(ex-1,26.5,13,17.5,'#c9b89a');R(ex-.5,27,12,16.5,'#fbfaf5');R(ex+11.5,27,.5,17,'#a8946a');
        for(const s of room.st.p[i])R(ex+s[0],28+s[1],s[2],.5,s[3]),R(ex+s[0]+.5,28.5+s[1],s[2]-.5,.5,s[3]);
      });
      R(43.5,48.5,6,1,'#5a3b28');R(43.5,48.5,6,.5,HL);R(44,49.5,1,5.5,'#5a3b28');R(48,49.5,1,5.5,'#5a3b28');R(44,52,5,.5,'#3b2619');
      R(2,44,6,7,'#c9b89a');R(2.5,44.5,5,6,'#fbfaf5');R(4,42,6,9,'#c9b89a');R(4.5,42.5,5,8,PAINTS[(room.i+2)%8]);R(5.5,44,3,3,PAINTS[(room.i+5)%8]);
    }
  },
  laundry:{name:'Laundromat',swatch:'#6fa8dc',open:[7,22],autoLit:1,
    spots:{w1:{x:9,pose:'work',dir:1,dur:[3,6]},w2:{x:33,pose:'work',dir:-1,dur:[3,6]},b1:{x:63,pose:'read',dir:1,dur:[10,22]},b2:{x:75,pose:'sit',dir:-1,dur:[8,18]},ph:{x:52,pose:'phone',dir:-1,dur:[4,9]}},
    roles:[{flow:1,n:3,look:'casual',stay:[20,36],spots:['w1','w2','b1','b2','ph'],f:(h,we)=>inSpan(h,7,22)?.25+.5*bump(h,9.5,2)+.6*bump(h,19,2)+(we?.25:0):0}],
    back(room){
      shell(room,'#dfe9ec','#a9cdd2','#c9d0d5','#e8eef2','tile');door(room,'#4a7a8c');
      for(const x of [8,40,72]){R(x,0,16,1.5,'#f4f6f8');R(x,1.5,16,.5,room.lit?'#fff':'#9aa0a8')}
      text('LAUNDRY',5,7,'#3d7ea6',2);R(5,18.5,55,.5,'#6fa8dc');
      for(let i=0;i<5;i++){const x=4+i*10.5,run=hash(i*7+room.i+Math.floor(E.T/14))>.45,cx=x+5,cy=43;
        R(x,31,10,20,'#eef2f5');R(x,31,10,.5,'#fff');R(x+9.5,31,.5,20,'#b9c2cb');R(x,31,.5,20,'#fff');R(x,50.5,10,.5,'#8a9299');
        R(x+.5,32,9,3.5,'#c9d0d5');R(x+1,33,3,1.5,'#22262d');R(x+1.5,33.5,run?2:.5,.5,'#6fe0a0');disc(x+6,33.75,.75,'#55585f');disc(x+8,33.75,.75,run?'#e55050':'#55585f');
        disc(cx,cy,4,'#8a9299');disc(cx,cy,3.5,'#33363d');disc(cx,cy,2.75,run?'#5a8cb8':'#1c2430');
        if(run){const a=E.T*5+i;for(let k=0;k<3;k++)R(fl(cx+Math.cos(a+k*2.1)*1.5)-.5,fl(cy+Math.sin(a+k*2.1)*1.5)-.5,1.5,1.5,BOOKC[(i+k*2)%8]);R(cx-2,cy+1,4,1,'rgba(255,255,255,.3)')}
        R(cx-2,cy-2.5,1.5,.5,HL2);
        if(i%2){R(x+2,27.5,3,3.5,PAINTS[(i+room.i)%8]);R(x+2,27.5,3,1,'#f4f4f0')}else R(x+5,29,4,2,'#f4f4f0')}
      pic(62,10,16,10,'#55585f','#f4f4f0');for(let i=0;i<3;i++)R(63.5,12+i*2.5,13-i*2,.5,'#8a9299');
      R(61,50.5,25,1.5,'#c9a36b');R(61,50.5,25,.5,'#e3c18c');R(62,52,1,3,'#55585f');R(84,52,1,3,'#55585f');
      R(55,50,5,5,'#e6dccb');R(55,50,5,.5,'#fff');for(let k=0;k<3;k++)R(55.5+k*1.5,51,.5,3.5,'#b9a57a');R(55.5,48.5,4,1.5,'#d9788f');R(57,48,2,1,'#7f9cc9');
    }
  },
  barber:{name:'Barber',swatch:'#c8553d',open:[9,19],
    spots:{c1:{x:14,pose:'sit',dir:1,dur:[14,26]},c2:{x:44,pose:'sit',dir:1,dur:[14,26]},k1:{x:6,pose:'work',dir:1,dur:[5,10]},k2:{x:36,pose:'work',dir:1,dur:[5,10]},wt1:{x:66,pose:'read',dir:-1,dur:[8,16]},wt2:{x:77,pose:'sit',dir:-1,dur:[8,16]}},
    roles:[{n:1,stagger:.2,look:'barber',phases:[{a:8.8,b:19.2,spots:['k1','k2']}]},
      {flow:1,n:3,look:'casual',stay:[18,32],spots:['c1','c2','wt1','wt2'],f:(h,we)=>inSpan(h,9,19)?.35+.4*bump(h,12,2)+.4*bump(h,17,1.5)+(we?.25:0):0}],
    back(room){
      shell(room,'#e9e4d8','#2f4858','#d8d2c4','#f1ede4','tile');door(room,'#2f4858');lamp(34,room);lamp(64,room);
      text('BARBER',4,6,'#2f4858');R(4,12,23,.5,'#c8553d');
      for(const x of [12,42]){
        pic(x,16,14,18,'#8a6a45','#a9c4cf');for(let i=0;i<6;i++)R(x+2+i,17+i*2.5,4,2.5,'rgba(255,255,255,.18)');
        R(x-1,36,16,1,'#8a6a45');R(x-1,36,16,.5,HL);for(let k=0;k<4;k++)R(x+1+k*3,33+(k%2),1.5,3-(k%2),BOTC[(k+x)%5]);
        R(x+1,50.5,9,1.5,'#8c2f2f');R(x+1,50.5,9,.5,'#b04a4a');R(x,41,2,10,'#8c2f2f');R(x,41,2,.5,HL);R(x+.5,38,1.5,3,'#22232b');R(x+4.5,52,2,2,'#aab2b8');R(x+2,54,7,1,'#77777f');R(x+2,54,7,.5,'#c9ccd2');R(x+9,48,3,.5,'#aab2b8');R(x+10,53,3,.5,'#aab2b8')}
      R(60.5,19,4,1.5,'#c9ccd2');R(61,20.5,3,13,'#f4f4f0');
      for(let k=-2;k<8;k++){const y=18.5+(((k*4+E.T*3)%16)+16)%16;if(y>=20.5&&y<32.5)R(61,fl(y),3,1,k%2?'#c8553d':'#3d7ea6')}
      R(60.5,33.5,4,1.5,'#c9ccd2');R(61,20.5,.5,13,HL2);
      chair(66,1);chair(77,1);R(71.5,47,4,4,'#6b4a35');R(71.5,47,4,.5,HL);R(72,46,3,1,'#f4f4f0');
      for(let i=0;i<8;i++)R(fl(8+hash(i+room.i)*40),54,1,.5,'#3a2616');
    }
  },
  yoga:{name:'Yoga studio',swatch:'#b9c4a8',open:[6.5,21],
    spots:{m1:{x:8,pose:'stretch',dir:1,dur:[8,16]},m2:{x:26,pose:'stretch',dir:1,dur:[8,16]},m3:{x:44,pose:'stretch',dir:1,dur:[8,16]},m4:{x:62,pose:'stretch',dir:1,dur:[8,16]},lead:{x:78,pose:'stretch',dir:-1,dur:[8,16]}},
    roles:[{n:1,stagger:.1,look:'gym',phases:[{a:6.6,b:8.6,spots:['lead']},{a:11.6,b:13.1,spots:['lead']},{a:17.3,b:20.9,spots:['lead']}]},
      {flow:1,n:4,look:'gym',stay:[30,50],spots:['m1','m2','m3','m4'],f:(h,we)=>clamp(bump(h,7.6,.7)+.8*bump(h,12.3,.5)+bump(h,18.2,.6)+bump(h,19.9,.6))*(we?.7:1)}],
    back(room){
      shell(room,'#ece5d6',null,'#c9a36b','#e3c18c','wood');door(room,'#b9a57a');
      text('YOGA',6,8,'#8a9a7a',2);
      disc(52,19,9,'#d9a441');disc(52,19,7.5,'#ece5d6');disc(52,19,5,'#e07b39');disc(50.5,17.5,2,'#f0a35e');
      for(const x of [34,72]){R(x,0,.5,6,'#8a6a45');R(x-2,6,4.5,3,'#b5603c');R(x-2,6,4.5,.5,HL2);for(let k=0;k<6;k++){const h=hash(k+x+room.i);R(x-3+k*1.2,8,1,2+fl(h*7),k%2?'#4f8a5b':'#3a6e48')}}
      for(const x of [16,88]){R(x,0,.5,3,'#55585f');disc(x+.25,6,3,room.lit?'#f6e7ae':'#cfc7a8');R(x-2.5,5,5.5,.5,'rgba(0,0,0,.1)');R(x-2.5,7,5.5,.5,'rgba(0,0,0,.1)')}
      R(4,32,24,1,'#8a6a45');R(4,32,24,.5,'#a8844f');for(let k=0;k<5;k++){disc(7+k*4.5,30,2,PAINTS[(k*3+room.i)%8]);disc(7+k*4.5,30,.75,'#ece5d6')}
      [8,26,44,62,78].forEach((x,i)=>{const c=['#6a7fa8','#b0596a','#6f9a7a','#c79a4b','#8e5ea8'][i];R(x-3,53.5,13,2,c);R(x-3,53.5,13,.5,HL2);R(x-3,55,13,.5,SH2)});
      plant(1,47,room.i+2);
    }
  },
  arcade:{name:'Arcade',swatch:'#6a3fa0',open:[12,23.9],autoLit:1,tint:'rgba(30,20,90,.3)',
    spots:{p1:{x:7,pose:'work',dir:1,dur:[10,22]},p2:{x:31,pose:'work',dir:1,dur:[10,22]},p3:{x:55,pose:'work',dir:1,dur:[10,22]},tok:{x:72,pose:'work',dir:1,dur:[2,4]}},
    roles:[{flow:1,n:3,look:'casual',stay:[20,40],first:'tok',spots:['p1','p2','p3'],f:(h,we)=>inSpan(h,12,23.9)?(.3+.7*bump(h,20,2.5)+.4*bump(h,15.5,1.5))*(we?1.3:1):0}],
    back(room){
      shell(room,'#1a1a2e','#141426','#2a1f4a','#3a2c66','carpet');
      for(let i=0;i<40;i++)R(fl(hash(i+room.i*3)*RW),51.5+fl(hash(i*7)*4),1,.5,PAINTS[i%8]);
      for(let i=0;i<30;i++)R(fl(hash(i+77)*RW),fl(hash(i+99)*36),.5,.5,'rgba(255,255,255,.25)');
      door(room,'#141426');text('ARCADE',28,6,'#3a2c66',2);
      [15,39,63].forEach((x,i)=>{const c=['#b0303f','#1f6f8b','#d9a441'][i];
        R(x,26,10,29,c);R(x,26,10,.5,HL);R(x+8.5,26,1.5,29,SH2);R(x-1,26,2,4.5,c);R(x-1,26.5,1.5,3,'#c9c2a0');
        R(x-.5,31,1.5,9,'#15151a');R(x-3,41,4.5,1.5,'#22232b');R(x-3,41,4.5,.5,'#55585f');R(x-2.5,39.5,.5,1.5,'#c9ccd2');R(x-3,39,1.5,1,'#e55050');R(x-.5,40.5,1,.5,'#f2d13d');
        R(x-1,42.5,2,12.5,dark(c,.25));R(x+2,46,5,3.5,'#15151a');R(x+3,47,1,1.5,'#e9c341');R(x+5,47,1,1.5,'#e9c341');
        R(x+2,29,6,9,'rgba(255,255,255,.08)');disc(x+5,33.5,2,PAINTS[(i*3+2)%8]);R(x+3,37,4,.5,PAINTS[(i*3+5)%8])});
      R(79,34,7,17,'#55585f');R(79,34,7,.5,HL);R(80,36,5,4,'#15151a');R(80.5,42,2,1,'#f2d13d');R(80,45,5,3,'#22232b');R(79,50.5,7,.5,SH2);
    },
    glow(room){
      if(!room.lit)return;
      const on=Math.floor(E.T*2)%7;R(26,4,52,14,'rgba(120,90,255,.08)');text('ARCADE',28,6,on?'#8fd0ff':'#4a7ab0',2);R(28,17.5,47,.5,'#ff5fa8');
      [15,39,63].forEach((x,i)=>{const k=Math.floor(E.T*4+i*3),c=[80+hash(k+i)*175,80+hash(k+i+9)*175,120+hash(k+i+5)*135],play=at(room,'p'+(i+1));
        R(x-.5,31.5,1.5,8,css(c));R(x-.5,31.5+(k%7),1.5,1,'#fff');R(x-1,26.5,1.5,3,play?'#fff7d6':'#c9c2a0');
        for(let j=0;j<4;j++)R(x-2-j*2.5,30-j,2.5,11+j*2,css(c,(play?.16:.07)*(1-j/5)))});
      R(80,36,5,4,'#6fe0a0');R(81,37,3,.5,'#0d2a1a');R(81,38.5,2,.5,'#0d2a1a');
    }
  },
  clinic:{name:'Clinic',swatch:'#4a9a72',open:[8,18],
    spots:{r1:{x:10,pose:'work',dir:1,dur:[6,14],behind:1},r2:{x:17,pose:'stand',dir:1,dur:[3,6],behind:1},p1:{x:36,pose:'read',dir:1,dur:[10,20]},p2:{x:48,pose:'sit',dir:1,dur:[10,20]},p3:{x:60,pose:'sit',dir:1,dur:[10,20]},d1:{x:72,pose:'stand',dir:-1,dur:[4,8]},d2:{x:28,pose:'work',dir:-1,dur:[2,4]}},
    roles:[{n:1,stagger:.15,look:'clerk',phases:[{a:7.8,b:18.2,d:'wk',spots:['r1','r1','r2']},{a:8.8,b:13.2,d:'we',spots:['r1','r2']}]},
      {n:1,stagger:.3,look:'doctor',phases:[{a:8.2,b:12.5,d:'wk',spots:['d1','d1','d2']},{a:13.3,b:18,d:'wk',spots:['d1','d1','d2']},{a:9,b:13,d:'we',spots:['d1','d2']}]},
      {flow:1,n:3,look:'casual',stay:[18,34],spots:['p1','p2','p3'],f:(h,we)=>we?(inSpan(h,9,13)?.5:0):(inSpan(h,8,18)?.45+.35*bump(h,10,1.5)+.3*bump(h,16,1.5):0)}],
    back(room){
      shell(room,'#eef3f4','#bfe0dc','#d5dde0','#f4f8f9','tile');door(room,'#f4f8f9');R(90.5,29.5,7,8.5,'#bfe0dc');
      for(const x of [10,46,76]){R(x,0,16,1.5,'#f4f6f8');R(x,1.5,16,.5,room.lit?'#fff':'#9aa0a8')}
      R(8,8,3,9,'#4a9a72');R(5,11,9,3,'#4a9a72');R(8,8,3,.5,HL2);R(5,11,3,.5,HL2);R(11,11,3,.5,HL2);
      text('CLINIC',17,10,'#4a9a72');R(17,16.5,23,.5,'#bfe0dc');
      pic(36,20,10,15,'#8a9299','#ffffff');for(let i=0;i<5;i++)R(41-(5-i)*.75,21.5+i*2.5,(5-i)*1.5,i<2?1:.5,'#33363d');
      pic(52,20,14,10,'#8a9299','#dff0ee');disc(56,25,2,'#d84c4c');R(59,23,5,.5,'#8a9299');R(59,25,4,.5,'#8a9299');R(59,27,5,.5,'#8a9299');
      chair(36,0,'#3d7ea6');chair(48,0,'#3d7ea6');chair(60,0,'#3d7ea6');
      R(79,32,7,19,'#e8eef2');R(79,32,7,.5,'#fff');R(82.5,33,.5,17,'#b9c2cb');R(79,41,7,.5,'#b9c2cb');R(84,35,1.5,.5,'#d84c4c');R(84.5,34.5,.5,1.5,'#d84c4c');R(81.5,37,.5,1.5,'#8a9299');R(83.5,37,.5,1.5,'#8a9299');
      plant(68,47,room.i);
    },
    mid(){
      R(3,41,24,2,'#f4f8f9');R(3,41,24,.5,'#fff');R(3,42.5,24,.5,'#9aa0a8');R(4,43,22,12,'#bfe0dc');R(4,43,22,.5,SH);R(6,45,18,8,'#a9d2cd');R(13,48,5,1.5,'#4a9a72');R(14.75,46.25,1.5,5,'#4a9a72');R(4,54.5,22,.5,'#8fb5b0');
      R(18,35,6,5,'#22262d');R(18.5,35.5,5,4,'#3a4350');R(20.5,40,1,1,'#33363d');R(5,39.5,4,1.5,'#f4f4f0');R(10,38,1.5,3,'#d9d2c0');R(10,37,.5,1,'#3d7ea6');R(11,37,.5,1,'#d84c4c');
    },
    glow(room){if(at(room,'r1')){R(18.5,35.5,5,4,'#bfe3ff');R(19,36.5,3,.5,'#5a7fa8');R(19,38,4,.5,'#5a7fa8')}}
  },
  florist:{name:'Florist',swatch:'#d9788f',open:[9,19],
    spots:{c1:{x:10,pose:'work',dir:1,dur:[4,9],behind:1},c2:{x:16,pose:'stand',dir:1,dur:[3,6],behind:1},br1:{x:34,pose:'browse',dir:1,dur:[5,11]},br2:{x:54,pose:'browse',dir:-1,dur:[5,11]},br3:{x:70,pose:'browse',dir:1,dur:[5,11]},pay:{x:27,pose:'stand',dir:-1,dur:[2,4]}},
    roles:[{n:1,stagger:.2,look:'barista',phases:[{a:8.6,b:19.3,spots:['c1','c1','c2']}]},
      {flow:1,n:2,look:'casual',stay:[12,24],spots:['br1','br2','br3','pay'],f:(h,we)=>inSpan(h,9,19)?(.4+.4*bump(h,12.5,2)+.5*bump(h,17.3,1.3))*(we?1.4:1):0}],
    back(room){
      shell(room,'#f1e6d6','#7a9a6a','#8b5e3c','#a57448','wood');door(room,'#4f7a5a');R(90.5,29.5,7,8.5,'#9fc4c8');lamp(18,room);
      text('FLORIST',4,12,'#4f7a5a');R(4,18.5,27,.5,'#d9788f');
      for(const x of [42,60,78]){R(x,0,.5,5,'#8a6a45');R(x-2,5,4.5,2.5,'#b5603c');R(x-2,5,4.5,.5,HL2);for(let k=0;k<6;k++){const h=hash(k+x+room.i);R(x-3+k*1.2,7,1,2+fl(h*6),k%2?'#4f8a5b':'#3a6e48')}}
      R(33,32,.5,19,'#6b4a35');R(82.5,32,.5,19,'#6b4a35');
      const FL=['#d84c4c','#e9c341','#f0a6b8','#b65fa8','#f4f4f0','#e07b39'];
      for(let t=2;t>=0;t--){const y=50-t*9,x0=30+t*3,x1=86-t*3;R(x0,y,x1-x0,1,'#6b4a35');R(x0,y,x1-x0,.5,'#8f6a4e');
        for(let x=x0+1.5;x<x1-5;x+=6.5){const s=x*3+t*17+room.i,c=FL[(hash(s)*6)|0];
          R(x,y-4,4.5,4,t%2?'#8a9299':'#c9ccd2');R(x,y-4,4.5,.5,HL2);R(x+4,y-4,.5,4,SH);
          for(let j=0;j<6;j++){const fx=x+fl(hash(s+j)*4),fy=y-6-fl(hash(s+j*5)*3);R(fx+.5,fy,.5,y-4-fy,'#3a6e48');if(j%2)R(fx,fy+1.5,1,.5,'#4f8a5b');disc(fx+.5,fy,1,c);R(fx+.5,fy,.5,.5,'#fff7d6')}}}
    },
    mid(){
      R(3,42,22,2,'#6b4a35');R(3,42,22,.5,'#8f6a4e');R(4,44,20,11,'#e6dccb');R(4,44,20,.5,SH);for(let x=6;x<24;x+=4)R(x,45,.5,9,'#cfc4ae');R(4,54.5,20,.5,'#8a7a66');
      R(17,36,6,6,'#33363d');R(17.5,37,5,2,'#9fd3a0');R(5,39,6,3,'#b98a5a');R(5,39,6,.5,HL2);R(6,36.5,4,3,'#f4f1ea');disc(7,36,1,'#d84c4c');disc(9,36,1,'#f0a6b8');disc(8,35,1,'#e9c341');R(12.5,38.5,2,3.5,'#7fb3c8');R(13.25,36,.5,2.5,'#3a6e48');disc(13.5,36,1,'#e9c341');
    }
  },
  bakery:{name:'Bakery',swatch:'#c98a3a',open:[6.5,18],
    spots:{b1:{x:9,pose:'work',dir:-1,dur:[4,8],behind:1},b2:{x:24,pose:'work',dir:1,dur:[3,7],behind:1},order:{x:42,pose:'stand',dir:-1,dur:[2,4]},br1:{x:54,pose:'browse',dir:1,dur:[4,8]},br2:{x:72,pose:'browse',dir:-1,dur:[4,8]}},
    roles:[{n:1,stagger:.2,look:'baker',phases:[{a:5.4,b:18.3,spots:['b1','b2','b2']}]},
      {flow:1,n:3,first:'order',look:'casual',stay:[10,20],spots:['br1','br2','order'],f:(h,we)=>inSpan(h,6.5,18)?.3+.7*bump(h,8,1.3)+.4*bump(h,12.5,1)+.4*bump(h,16.5,1)+(we?.2:0):0}],
    back(room){
      shell(room,'#f3e2c4','#d9a45a','#cfc4ae','#efe6d4','tile');door(room,'#8a5a3c');R(90.5,29.5,7,8.5,'#9fc4c8');
      for(const x of [50,74]){R(x,0,.5,6,'#22232b');R(x-2.5,6,5.5,3,'#f4f1ea');R(x-2.5,6,5.5,.5,HL2);R(x-1,9,2.5,.5,room.lit?'#fff7d6':'#8a8a90');if(room.lit)for(let i=0;i<7;i++)R(x-3-i*1.4,9.5+i*5.5,6.5+i*2.8,5.5,'rgba(255,225,150,.03)')}
      text('BAKERY',26,6,'#8a5a3c',2);R(26,17.5,47,.5,'#c98a3a');
      R(3,18,20,23,'#8a5544');for(let y=18;y<41;y+=2){R(3,y+1.5,20,.5,'#6a4033');for(let x=3+((y/2)%2?2:0);x<23;x+=4)R(x,y,.5,1.5,'#6a4033')}
      R(3,17,20,1.5,'#b9ab95');disc(13,31,6,'#3a2a20');R(7,31,12.5,7,'#3a2a20');disc(13,31,5,'#1c1410');R(8,31,10.5,6,'#1c1410');R(6,38,14.5,1,'#b9ab95');R(11,13,4,5,'#55585f');R(10.5,12,5,1,'#33363d');
      R(46,24,40,27,'#6b4a35');R(47,25,38,25,'#3d281b');
      for(let k=0;k<3;k++){const by=33+k*8;R(47,by,38,1,'#8f6a4e');R(47,by,38,.5,'#a8844f');
        for(let x=48.5,j=0;x<82;x+=6,j++){const t=(j+k+room.i)%3;
          if(t===0){R(x,by-3.5,5,3.5,'#c98a3a');R(x+.5,by-4,4,.5,'#c98a3a');R(x+1,by-3.5,.5,2,'#e9c9a0');R(x+2.5,by-3.5,.5,2,'#e9c9a0');R(x,by-1,5,1,'#a8703a')}
          else if(t===1){disc(x+2.5,by-2.5,2.5,'#b9783a');R(x,by-2.5,5.5,2.5,'#b9783a');R(x+1.5,by-4.5,2,.5,'#e9c9a0');R(x+2.25,by-5,.5,1.5,'#e9c9a0')}
          else{for(let b=0;b<3;b++){R(x+b*1.75,by-6,1.25,6,'#d9a45a');R(x+b*1.75,by-5,1.25,.5,'#a8703a');R(x+b*1.75,by-3,1.25,.5,'#a8703a')}}}}
      R(26,22,14,12,'#27302b');R(26.5,22.5,13,11,'#2f3a34');for(let i=0;i<4;i++){R(28,24.5+i*2.5,6+hash(i)*3,.5,'#aab8ae');R(37,24.5+i*2.5,1.5,.5,'#e0b04a')}
    },
    mid(){
      R(3,41,38,2,'#8a5a3c');R(3,41,38,.5,'#b98a5a');R(3,42.5,38,.5,'#5a3b28');R(4,43,36,12,'#f1e6cf');for(let x=4;x<40;x+=6)R(x,43,.5,12,'#d9cdb0');R(4,54,36,1,'#b9a57a');
      R(6,34.5,22,6.5,'rgba(190,225,238,.5)');R(6,34.5,22,.5,'#8fa9b3');R(6,34.5,.5,6.5,'#8fa9b3');R(27.5,34.5,.5,6.5,'#8fa9b3');R(6,37.5,22,.5,'#8fa9b3');R(7,35,1,5,HL2);
      for(let i=0;i<6;i++){R(8+i*3.2,36,2.5,1.5,i%2?'#c98a3a':'#e9c9a0');R(8+i*3.2,39,2.5,1.5,i%3?'#b9783a':'#f0a6b8');R(8.5+i*3.2,38.5,1.5,.5,'#f4f1ea')}
      R(31,37.5,3.5,3.5,'#33363d');R(31.5,38,2.5,1.5,'#9fd3a0');R(36,37,3,4,'#b98a5a');R(36.5,35,.5,2,'#d9a45a');R(37.5,34.5,.5,2.5,'#d9a45a');R(38.5,35.5,.5,1.5,'#d9a45a');
    },
    glow(room){if(!room.lit)return;const f=Math.floor(E.T*7);R(8.5,33,9.5,4,'#b0431a');for(let i=0;i<5;i++)R(9+i*1.8,34-hash(f+i)*2.5,1.5,3+hash(f+i)*2.5,i%2?'#ffb03a':'#ff7a2a');R(10,36,6,1,'#ffe08a');disc(13,33,9,'rgba(255,150,60,.06)')}
  },
  ramen:{name:'Eatery',swatch:'#d84c4c',open:[11.5,23],
    spots:{k1:{x:12,pose:'work',dir:1,dur:[3,6],behind:1},k2:{x:34,pose:'work',dir:-1,dur:[3,6],behind:1},k3:{x:48,pose:'stand',dir:1,dur:[2,4],behind:1},
      st1:{x:7,y:-1,pose:'eat',dir:1,dur:[10,22]},st2:{x:21,y:-1,pose:'eat',dir:1,dur:[10,22]},st3:{x:35,y:-1,pose:'eat',dir:-1,dur:[10,22]},st4:{x:49,y:-1,pose:'eat',dir:-1,dur:[10,22]},wait:{x:70,pose:'phone',dir:-1,dur:[4,8]}},
    roles:[{n:1,stagger:.1,look:'chef',phases:[{a:10.8,b:23.3,spots:['k1','k2','k3']}]},
      {flow:1,n:4,look:'casual',stay:[16,30],spots:['st1','st2','st3','st4','wait'],f:(h,we)=>inSpan(h,11.5,23)?.2+.7*bump(h,12.8,1)+.8*bump(h,19.8,1.6)+.3*bump(h,22,.8)+(we?.15:0):0}],
    back(room){
      shell(room,'#4a3528','#33241a','#3a2a20','#57402e','wood');
      for(let x=0;x<RW;x+=9)R(x,0,.5,37.5,'rgba(0,0,0,.2)');
      door(room,'#2a1a12');
      R(3,13,56,22,'#2a1d15');R(4,14,54,20,'#57402e');R(4,24,54,1,'#33241a');
      for(let i=0;i<8;i++){R(6+i*6.5,26,4,5,i%2?'#c9ccd2':'#8a9299');R(6+i*6.5,26,4,.5,HL2);R(5.5+i*6.5,31,5,.5,'#33363d')}
      for(let i=0;i<10;i++){R(5.5+i*5.2,15,3.5,8,'#f1e6cf');R(6+i*5.2,16,2.5,.5,'#33241a');for(let k=0;k<3;k++)R(6.5+i*5.2,17.5+k*1.5,1+hash(i+k)*1.5,.5,k?'#33241a':'#d84c4c')}
      for(const x of [66,78]){R(x,0,.5,4,'#22232b');R(x-2.5,4,5.5,1,'#22232b');disc(x+.25,9,4,room.lit?'#e0483a':'#8a2f28');R(x-3.5,7,7.5,.5,'rgba(0,0,0,.2)');R(x-3.5,10.5,7.5,.5,'rgba(0,0,0,.2)');R(x-2.5,13,5.5,1,'#22232b');R(x,14,.5,3,'#e9c341')}
      text('RAMEN',62,20,'#f1e6cf');R(60.5,18.5,23,.5,'#d84c4c');R(60.5,26.5,23,.5,'#d84c4c');
      R(68,45,10,6,'#57402e');R(68,45,10,.5,HL);R(69,51,1,4,'#33241a');R(76,51,1,4,'#33241a');
    },
    mid(){
      R(3,40,56,2,'#c9a36b');R(3,40,56,.5,'#e3c18c');R(3,41.5,56,.5,'#8a6a45');R(4,42,54,13,'#6b4a35');for(let x=4;x<58;x+=3)R(x,42,.5,13,'#57402e');R(4,52.5,54,.5,'#33241a');
      for(let x=3;x<59;x+=7){R(x,35.5,6,3,x%2?'#2f4858':'#27424a');R(x+2,36.5,2,1,'#f1e6cf');R(x+5.5,35.5,.5,3,'#1c2a30')}R(3,35,56,.5,'#33241a');
      for(const x of [14,28,42,54]){R(x,38,4,2,'#f4f1ea');R(x-.5,38,5,.5,'#d84c4c');R(x+1,37,2.5,.5,'#8a6a45')}
      for(const x of [7,21,35,49]){R(x-.5,49.5,7,1,'#33241a');R(x-.5,49.5,7,.5,'#57402e');R(x+2.5,50.5,1,4.5,'#22232b');R(x+.5,54.5,5,.5,'#22232b')}
    },
    glow(room){if(!room.lit)return;for(const x of [66,78]){disc(x+.25,9,6,'rgba(255,90,60,.1)');disc(x+.25,9,10,'rgba(255,90,60,.05)')}
      for(let k=0;k<10;k++){const p=(E.T*.35+k*.1)%1;R(fl(18+(k%4)*10+Math.sin(E.T+k)*1.5),fl(34-p*14),1.5,1,`rgba(255,255,255,${.22*(1-p)})`)}}
  },
  records:{name:'Record shop',swatch:'#e0b04a',open:[11,20],
    spots:{c1:{x:11,pose:'stand',dir:1,dur:[4,9],behind:1},c2:{x:5,pose:'work',dir:1,dur:[3,6],behind:1},br1:{x:30,pose:'browse',dir:1,dur:[6,12]},br2:{x:48,pose:'browse',dir:1,dur:[6,12]},br3:{x:62,pose:'browse',dir:-1,dur:[6,12]},listen:{x:78,pose:'dance',dir:-1,dur:[6,12]}},
    roles:[{n:1,stagger:.3,look:'night',phases:[{a:10.6,b:20.3,spots:['c1','c1','c2']}]},
      {flow:1,n:3,look:'casual',stay:[14,28],spots:['br1','br2','br3','listen'],f:(h,we)=>inSpan(h,11,20)?(.3+.4*bump(h,14,2)+.5*bump(h,18,1.4))*(we?1.5:1):0}],
    back(room){
      shell(room,'#d9b56a','#8a5a3c','#6e4b33','#86603f','wood');door(room,'#22232b');lamp(46,room);lamp(72,room);
      text('RECORDS',3,5,'#22232b');R(3,11.5,27,.5,'#d84c4c');
      for(let i=0;i<7;i++){const x=34+i*7.5,c=PAINTS[(i*3+room.i)%8];if(x>82)break;R(x,13,6.5,6.5,'#22232b');R(x+.5,13.5,5.5,5.5,c);disc(x+3.25,16.25,1.75,PAINTS[(i*5+2+room.i)%8]);R(x+3,16,.5,.5,'#f4f1ea')}
      for(let i=0;i<7;i++){const x=34+i*7.5,c=PAINTS[(i*3+4+room.i)%8];if(x>82)break;R(x,21.5,6.5,6.5,'#22232b');R(x+.5,22,5.5,5.5,c);R(x+1.5,23,3.5,1,'#f4f1ea');R(x+1.5,25,2,1.5,PAINTS[(i+1)%8])}
      for(const cx of [28,44,60]){R(cx,43,14,8,'#8a6a45');R(cx,43,14,.5,'#a8844f');R(cx,46.5,14,.5,'#6b4a35');R(cx+1,51,1,4,'#6b4a35');R(cx+12,51,1,4,'#6b4a35');
        for(let k=0;k<12;k++){const h=hash(k+cx+room.i);R(cx+1+k,40.5+fl(h*1.5),1,2.5-fl(h*1.5),BOOKC[(h*8)|0]);R(cx+1+k,40.5+fl(h*1.5),.5,2.5-fl(h*1.5),HL)}}
      R(82,36,5,15,'#33363d');R(82.5,37,4,5,'#15151a');disc(84.5,39.5,1.5,'#55585f');R(82.5,43.5,4,6,'#22232b');disc(84.5,46.5,2,'#55585f');disc(84.5,46.5,.75,'#15151a');
      pic(5,15,12,16,'#22232b',PAINTS[(room.i+3)%8]);disc(11,22,4,'#15151a');disc(11,22,1.5,'#e9c341');R(6,28,10,2,'#f4f1ea');
    },
    mid(room){
      R(3,42,20,2,'#22232b');R(3,42,20,.5,'#55585f');R(4,44,18,11,'#33363d');for(let i=0;i<3;i++)pic(5+i*5.7,45.5,5,5,'#15151a',PAINTS[(i*2+room.i)%8]);R(4,54.5,18,.5,'#15151a');
      R(13,39,9,3,'#8a6a45');R(13,39,9,.5,'#a8844f');disc(17,39.5,2.75,'#15151a');const a=E.T*3;R(fl(17+Math.cos(a)*1.5),fl(39.5+Math.sin(a)*.5),1,.5,'#55585f');disc(17,39.5,.75,'#d84c4c');R(20.5,38,.5,2,'#c9ccd2');
      R(5,38,5,4,'#55585f');R(5.5,38.5,4,1.5,'#9fd3a0');
    }
  },
  dance:{name:'Dance studio',swatch:'#f0a6b8',open:[9,21],
    spots:{d1:{x:8,pose:'dance',dir:1,dur:[8,16]},d2:{x:25,pose:'stretch',dir:1,dur:[6,12]},d3:{x:42,pose:'dance',dir:-1,dur:[8,16]},d4:{x:59,pose:'dance',dir:1,dur:[8,16]},lead:{x:76,pose:'dance',dir:-1,dur:[8,16]}},
    roles:[{n:1,stagger:.1,look:'gym',phases:[{a:9.6,b:11.3,spots:['lead']},{a:15.8,b:21,spots:['lead']}]},
      {flow:1,n:4,look:'gym',stay:[30,50],spots:['d1','d2','d3','d4'],f:(h,we)=>clamp(bump(h,10.4,.6)+bump(h,16.6,.5)+bump(h,18.3,.6)+bump(h,20,.6))*(we?.8:1)}],
    back(room){
      shell(room,'#e9dfe2',null,'#d9b77c','#efd09a','wood');door(room,'#c9a3b4');
      for(const x of [12,44,76]){R(x,0,14,1.5,'#f4f6f8');R(x,1.5,14,.5,room.lit?'#fff':'#9aa0a8')}
      R(3,13,82,30,'#8a8d94');R(3.5,13.5,81,29,'#b9cdd6');R(3.5,13.5,81,29,'rgba(90,100,120,.22)');
      for(const vx of [23.5,44,64.5])R(vx,13.5,.5,29,'#8a8d94');
      for(let i=0;i<11;i++){R(10+i*1.5,13.5+i*2.6,6,2.6,'rgba(255,255,255,.14)');R(50+i*1.5,13.5+i*2.6,3,2.6,'rgba(255,255,255,.1)');R(70+i*1.5,13.5+i*2.6,5,2.6,'rgba(255,255,255,.12)')}
      R(2,38,84,1,'#c9a36b');R(2,38,84,.5,'#e3c18c');for(const x of [6,26,46,66,84]){R(x,38.5,1,12.5,'#8a6a45');R(x-.5,37.5,2,.5,'#8a6a45')}
      R(0,44,2.5,7,'#22232b');disc(1,46,1,'#55585f');disc(1,49,1,'#55585f');
    }
  },
  library:{name:'Library',swatch:'#7a4f8f',open:[9,20],
    spots:{l1:{x:9,pose:'work',dir:1,dur:[6,14],behind:1},l2:{x:16,pose:'stand',dir:1,dur:[3,6],behind:1},r1:{x:34,pose:'read',dir:1,dur:[14,28]},r2:{x:47,pose:'read',dir:-1,dur:[14,28]},r3:{x:60,pose:'read',dir:1,dur:[14,28]},r4:{x:73,pose:'type',dir:-1,dur:[14,28]},br:{x:27,pose:'browse',dir:1,dur:[4,8]}},
    roles:[{n:1,stagger:.2,look:'clerk',phases:[{a:8.7,b:20.2,spots:['l1','l1','l2']}]},
      {flow:1,n:4,look:'casual',stay:[26,44],spots:['r1','r2','r3','r4','br'],f:(h,we)=>inSpan(h,9,20)?.35+.4*bump(h,11,1.5)+.5*bump(h,15.5,2)+(we?.2:0):0}],
    back(room){
      shell(room,'#d8cdb8','#5a3b28','#4f6a5a','#62806e','carpet');door(room,'#3d281b');
      text('LIBRARY',3,6,'#3d281b');R(3,12.5,27,.5,'#7a4f8f');
      R(31,3,55,38,'#5a3b28');R(31,3,55,.5,'#7a553c');R(32,4,53,36,'#3d281b');for(const vx of [49.5,67.5])R(vx,4,1,36,'#5a3b28');
      for(let k=0;k<4;k++){const by=13+k*9;R(32,by,53,1,'#5a3b28');R(32,by,53,.5,'#7a553c');let x=33;while(x<84){if(x>48.5&&x<50.5){x=50.5;continue}if(x>66.5&&x<68.5){x=68.5;continue}
        const h=hash(x*7.3+k*131+room.i*17);if(h<.05){x+=2;continue}const bh=5+((h*97|0)%5)*.5,w=1+((h*31|0)%3)*.5,c=['#5a2d3a','#2f4858','#3d6a4a','#8a6a2a','#4a3a5a','#6e2c26'][(h*53|0)%6];
        R(x,by-bh,w,bh,c);R(x,by-bh,.5,bh,HL);R(x,by-bh+1,w,.5,'rgba(230,200,120,.6)');x+=w}}
      R(27,14,1.5,37,'#8a6a45');R(27,14,.5,37,'#a8844f');for(let y=18;y<50;y+=5)R(24,y,4.5,.5,'#8a6a45');R(23.5,14,1,37,'#8a6a45');
      chair(34,0,'#5a3b28');chair(47,1,'#5a3b28');chair(60,0,'#5a3b28');chair(73,1,'#5a3b28');
    },
    mid(){
      R(3,42,19,2,'#5a3b28');R(3,42,19,.5,'#7a553c');R(4,44,17,11,'#6b4a35');R(5.5,45.5,14,8,'#5a3b28');R(5.5,45.5,14,.5,SH2);R(4,54.5,17,.5,'#3b2619');
      for(let sI=0;sI<3;sI++){R(5,40.5-sI*1.5,6,1.5,BOOKC[(sI*3+2)%8]);R(5,40.5-sI*1.5,6,.5,HL)}R(14,37,6,5,'#22262d');R(14.5,37.5,5,4,'#3a4350');
      for(const tx of [40,66]){R(tx,45,8,1.5,'#6b4a35');R(tx,45,8,.5,'#8f6a4e');R(tx+.5,46.5,1,8.5,'#3b2619');R(tx+6.5,46.5,1,8.5,'#3b2619');R(tx+3.5,41,1,4,'#8a6a2a');R(tx+2,40,4,1.5,'#3d6a4a');R(tx+2,40,4,.5,'#5d8c5a')}
      R(71.5,43,3,2,'#33363d');R(71,44.5,4,.5,'#55585f');
    },
    glow(room){if(room.lit)for(const tx of [40,66]){R(tx+2.5,41.5,3,.5,'#fff3c4');for(let i=0;i<3;i++)R(tx+1.5-i,42+i,5+i*2,1,'rgba(255,236,170,.08)')}if(at(room,'l1'))R(14.5,37.5,5,4,'#bfe3ff')}
  },
  classroom:{name:'Classroom',swatch:'#3d6a4a',
    spots:{t1:{x:16,pose:'work',dir:1,dur:[5,10]},t2:{x:32,pose:'stand',dir:1,dur:[4,8]},s1:{x:50,pose:'read',dir:-1,dur:[20,40]},s2:{x:63,pose:'sit',dir:-1,dur:[20,40]},s3:{x:76,pose:'read',dir:-1,dur:[20,40]}},
    roles:[{n:1,stagger:.1,look:'office',phases:[{a:8.2,b:12,d:'wk',spots:['t1','t2']},{a:12.9,b:15.8,d:'wk',spots:['t1','t2']}]},
      {flow:1,n:3,look:'casual',stay:[80,120],spots:['s1','s2','s3'],f:(h,we)=>!we&&(inSpan(h,8.5,11.9)||inSpan(h,13,15.6))?1:0}],
    back(room){
      shell(room,'#e6dfc8','#9ab09a','#b98a5a','#d0a372','wood');door(room,'#4f7a5a');R(90.5,29.5,7,8.5,'#9fc4c8');
      for(const x of [10,44,76]){R(x,0,14,1.5,'#f4f6f8');R(x,1.5,14,.5,room.lit?'#fff':'#9aa0a8')}
      R(5,11,46,21,'#8a6a45');R(6,12,44,19,'#2f4a3a');R(6,12,44,19,'rgba(255,255,255,.03)');R(5,32,46,1.5,'#a8844f');R(8,31,3,1,'#f4f4f0');R(13,31,2,1,'#e9c341');R(40,30.5,5,1.5,'#55585f');
      text('ABC',9,14,'rgba(244,244,240,.85)',2);for(let i=0;i<4;i++)R(24,15+i*3.5,18-(i%2)*5,.5,'rgba(244,244,240,.7)');R(9,27,10,.5,'rgba(233,195,65,.8)');disc(40,25,2.5,'rgba(244,244,240,.6)');disc(40,25,2,'#2f4a3a');
      for(let i=0;i<8;i++){R(56+i*4,6,3.5,4.5,PAINTS[i%8]);R(57+i*4,7.5,1.5,1.5,'#f4f1ea')}
      disc(69.5,20,3.5,'#33363d');disc(69.5,20,3,'#f4f4f0');{const m=E.min%60/60*6.283;for(let k=1;k<=5;k++)R(fl(69.5+Math.sin(m)*k*.5),fl(20-Math.cos(m)*k*.5),.5,.5,'#33363d')}
      R(1,42,5,9,'#8a6a45');R(1,42,5,.5,HL);disc(3.5,39,2.5,'#3f6fa0');R(2,38,2,1.5,'#4f8a5b');R(4,40,1.5,1,'#4f8a5b');R(3.25,41.5,.5,1,'#33363d');
      chair(50,1,'#3f6fa0');chair(63,1,'#3f6fa0');chair(76,1,'#3f6fa0');
    },
    mid(){for(const x of [50,63,76]){R(x-6,45,7,1.5,'#d9b77c');R(x-6,45,7,.5,'#efd09a');R(x-5.5,46.5,.5,8.5,'#77777f');R(x,46.5,.5,8.5,'#77777f');R(x-5,44,3.5,1,'#f4f4f0');R(x-1,43.5,1,1.5,'#d84c4c')}}
  },
  lab:{name:'Laboratory',swatch:'#32c4b0',
    spots:{b1:{x:10,pose:'work',dir:1,dur:[6,12],behind:1},b2:{x:30,pose:'work',dir:1,dur:[6,12],behind:1},b3:{x:50,pose:'work',dir:-1,dur:[6,12],behind:1},wb:{x:72,pose:'browse',dir:1,dur:[4,8]}},
    roles:[{n:2,stagger:.8,look:'doctor',phases:[{a:9,b:12.6,d:'wk',spots:['b1','b2','b3','wb']},{a:13.3,b:18.4,d:'wk',spots:['b1','b2','b3','wb']}]},
      {n:1,stagger:1.5,look:'doctor',phases:[{a:11,b:16,d:'we',spots:['b1','b2','b3','wb']},{a:19,b:22.5,d:'wk',spots:['b2','b3']}]}],
    back(room){
      shell(room,'#e8eef0','#c9d6da','#aab6bc','#c5d0d5','tile');for(let y=4;y<37;y+=4)R(0,y,RW,.5,'rgba(0,0,0,.05)');for(let x=0;x<RW;x+=6)R(x,0,.5,37.5,'rgba(0,0,0,.04)');
      door(room,'#c9d6da');R(90.5,29.5,7,8.5,'#9fc4c8');
      for(const x of [8,40,72]){R(x,0,16,1.5,'#f4f6f8');R(x,1.5,16,.5,room.lit?'#fff':'#9aa0a8')}
      R(4,22,40,1,'#8a9299');R(4,22,40,.5,'#c9d0d5');for(let i=0;i<13;i++){const h=hash(i+room.i*7),c=['#7fb3c8','#b0596a','#e9c341','#6f9a7a','#f4f4f0'][(h*5)|0],bh=3+fl(h*3);R(5+i*3,22-bh,2,bh,c);R(5+i*3,22-bh,.5,bh,HL2);R(5.5+i*3,21-bh,1,1,'#55585f')}
      pic(66,9,20,16,'#8a9299','#f8fafb');for(let i=0;i<4;i++)R(68,11.5+i*3,10+hash(i+room.i)*6,.5,i%2?'#3d7ea6':'#33363d');disc(81,20,2,'#d84c4c');disc(81,20,1.5,'#f8fafb');R(67,24.5,6,.5,'#33363d');
      R(48,12,14,10,'#f4f6f8');R(48,12,14,.5,'#fff');R(49,13,5.5,8,'#c9d6da');R(55.5,13,5.5,8,'#c9d6da');R(54,16,.5,2,'#8a9299');R(56,16,.5,2,'#8a9299');
      R(80,40,7,11,'#c9d0d5');R(80,40,7,.5,'#fff');R(81,41.5,5,4,'#e8eef0');R(81,46.5,5,4,'#e8eef0');R(85,43,.5,1,'#55585f');R(85,48,.5,1,'#55585f');
    },
    mid(){
      R(3,41,64,2,'#33363d');R(3,41,64,.5,'#55585f');R(4,43,62,12,'#dfe5e8');for(let x=4;x<66;x+=10.5){R(x+.5,44.5,9.5,9,'#c9d6da');R(x+.5,44.5,9.5,.5,SH);R(x+8,48,1,2,'#8a9299')}R(4,54.5,62,.5,'#8a9299');
      R(20,33,1,8,'#55585f');R(18,40,5,1,'#33363d');R(19.5,33,4,1.5,'#33363d');R(22,34.5,1.5,3,'#55585f');R(21,38.5,3.5,.5,'#8a9299');
      R(40,34,8,6,'#22262d');R(40.5,34.5,7,5,'#3a4350');R(43.5,40,2,1,'#33363d');
      R(60,36,.5,5,'#8a9299');R(57,36,6,.5,'#8a9299');R(59,38,2.5,.5,'#8a9299');
    },
    glow(room){
      const cols=['#6fe0a0','#ff7fbd','#6fb8ff','#ffd36b'];
      [8,27,33,54,58.5].forEach((x,i)=>{const c=cols[i%4],tall=i%2;R(x+.5,tall?35:36.5,1.5,tall?2.5:1.5,'rgba(220,235,245,.6)');R(x,tall?37.5:38,2.5,3,'rgba(220,235,245,.5)');R(x,39,2.5,2,c);R(x,39,2.5,.5,HL2);
        for(let k=0;k<2;k++){const p=(E.T*(.6+i*.1)+k*.5)%1;R(x+.5+k,40-p*3,.5,.5,`rgba(255,255,255,${.8*(1-p)})`)}
        if(!room.lit||E.day<.4)disc(x+1.25,39.5,3,'rgba(120,255,200,.06)')});
      R(58.5,41.5,.1,.1,'#000');if(room.lit){const f=Math.floor(E.T*8)%2;R(59.5,36.5+f*.5,1.5,1.5-f*.5,'#6fb8ff')}
      if(at(room,'b2')||at(room,'b3')){R(40.5,34.5,7,5,'#0d2a1a');for(let k=0;k<6;k++)R(41+k,37-Math.sin(E.T*3+k)*1.5,.5,.5,'#6fe0a0')}
    }
  },
  server:{name:'Server room',swatch:'#5a8cff',tint:'rgba(20,40,110,.22)',
    spots:{s1:{x:16,pose:'work',dir:1,dur:[5,10]},s2:{x:52,pose:'work',dir:-1,dur:[5,10]},s3:{x:76,pose:'type',dir:-1,dur:[8,16]}},
    roles:[{n:1,stagger:1,look:'office',phases:[{a:10,b:11.6,d:'wk',spots:['s1','s2','s3']},{a:15,b:16.4,d:'wk',spots:['s1','s2','s3']},{a:2,b:2.8,d:'we',spots:['s1','s2']}]}],
    back(room){
      shell(room,'#2a2e38','#22252e','#3a3f4a','#4a505c','tile');door(room,'#33363d');R(96,36,2,3,'#22232b');R(96.5,36.5,1,1,'#e55050');
      for(let x=0;x<RW;x+=8)R(x,2.5,6,1.5,'#3a3f4a');R(0,4,RW,1.5,'#55585f');R(0,4,RW,.5,'#77777f');for(let i=0;i<5;i++)R(6+i*20,5.5,1,8,i%2?'#3d7ea6':'#e9c341');
      [4,22,40,58].forEach((x,r)=>{R(x,13,15,38,'#15151a');R(x,13,15,.5,'#3a3d44');R(x,13,.5,38,'#33363d');R(x+14.5,13,.5,38,'#0a0a0d');
        for(let u=0;u<11;u++){const y=14.5+u*3.3;R(x+1,y,13,2.5,u%4===3?'#1c2430':'#22262d');R(x+1,y,13,.5,'#33363d');for(let k=0;k<5;k++)R(x+7+k*1.2,y+1,.5,1,'#0a0a0d')}
        R(x+2,50.5,2,.5,'#55585f');R(x+11,50.5,2,.5,'#55585f')});
      R(76,12,10,6,'#aab2b8');R(76,12,10,.5,'#dfe5ea');for(let i=0;i<4;i++)R(77,13.5+i,8,.5,'#6b737a');
      chair(76,1,'#22232b');
    },
    mid(){R(69,45,8,1.5,'#55585f');R(69,45,8,.5,'#8a8d94');R(69.5,46.5,.5,8.5,'#33363d');R(76,46.5,.5,8.5,'#33363d');R(70,39.5,5,4.5,'#15151a');R(72,44,1,1,'#33363d')},
    glow(room){
      [4,22,40,58].forEach((x,r)=>{for(let u=0;u<11;u++){const y=14.5+u*3.3;for(let k=0;k<3;k++){const h=hash(r*31+u*7+k*3+room.i+Math.floor(E.T*(2+k*1.7)+u));R(x+2+k*1.3,y+1,.5,.5,h>.75?'#ffb03a':h>.2?'#4dff8a':'#0d2a1a')}R(x+12.5,y+1,.5,.5,'#4d9aff')}
        R(x-1,13,17,38,'rgba(70,130,255,.04)')});
      R(70.5,40,4,3.5,'#0d1a2a');for(let k=0;k<4;k++)R(71,40.5+k*.75,1+((Math.floor(E.T*2)+k)%3),.5,'#4dff8a');
      R(0,0,RW,RH,'rgba(40,90,255,.05)');
    }
  },
  hotel:{name:'Hotel room',swatch:'#7a3f4a',
    spots:{bed:{x:6,y:-2,pose:'sleep',dir:1,dur:[30,60]},chairS:{x:44,pose:'read',dir:1,dur:[8,18]},phone:{x:60,pose:'phone',dir:-1,dur:[4,8]},desk:{x:70,pose:'work',dir:1,dur:[4,9]},stand:{x:32,pose:'stand',dir:-1,dur:[2,4]},m1:{x:14,pose:'work',dir:-1,dur:[3,5]},m2:{x:40,pose:'work',dir:1,dur:[3,5]}},
    roles:[{n:1,stagger:1.4,look:'home',phases:[{a:23,b:7.6,spots:['bed']},{a:7.6,b:9.2,spots:['stand','phone','desk']},{a:17,b:23,spots:['chairS','chairS','phone','desk','stand']}]},
      {n:1,stagger:.6,look:'janitor',phases:[{a:11,b:12,spots:['m1','m2']}]}],
    back(room){
      shell(room,'#cfd8d3','#b5c4be','#7a3f4a','#93505c','carpet');for(let x=4;x<RW;x+=8)R(x,52+(x%3),2,.5,'rgba(233,195,65,.35)');
      R(0,0,RW,2,'#f1ead8');R(0,2,RW,.5,SH);door(room,'#5a3b28');R(93,33,2,1,'#c9a24b');
      pic(8,12,22,12,'#c9a24b','#2f4858');R(8.5,19,21,4.5,'#3d6a5a');disc(22,16.5,2,'#f4e3a0');R(8.5,21.5,21,2,'#27424a');
      R(1,30,33,14,'#5a2d3a');R(1,30,33,.5,HL);for(let x=5;x<32;x+=7)R(x,31,.5,12,'rgba(0,0,0,.2)');
      R(2,50,31,2,'#3b2619');R(2,52,1,3,'#22150e');R(31,52,1,3,'#22150e');R(3,45.5,29,4.5,'#f4f1ea');R(3,49.5,29,.5,'#cfc8ba');R(4.5,43,7,3,'#fff');R(4.5,45.5,7,.5,'#d9d4c8');R(12,43.5,5,2.5,'#f1ede4');
      if(!at(room,'bed')){R(14,45,18,5,'#f4f1ea');R(14,45,18,.5,'#fff');R(22,45,10,5,'#7a3f4a');R(22,45,10,.5,'#93505c');R(22,47,10,.5,'#c9a24b')}
      R(35,41,5,10,'#3b2619');R(35,41,5,.5,HL);R(36,36.5,.5,4.5,'#c9a24b');R(34.5,33,3.5,3.5,room.lit?'#ffe6a0':'#b9a57a');R(36,44,3,.5,'#c9a24b');
      R(42,40,2.5,11.5,'#2f4858');R(42,40,2.5,.5,HL);R(42,47,10,4.5,'#3d6a7a');R(44.5,45,7,2,'#4a7a8c');R(50.5,44.5,2,7,'#2f4858');R(43,51.5,1,3.5,'#22150e');R(50.5,51.5,1,3.5,'#22150e');
      R(64,44,20,1.5,'#5a3b28');R(64,44,20,.5,'#7a553c');R(65,45.5,1,9.5,'#3b2619');R(82,45.5,1,9.5,'#3b2619');R(76,45.5,7,5,'#4a3020');R(79,47.5,1.5,.5,'#c9a24b');
      R(66,32,12,9,'#15151a');R(66.5,32.5,11,8,'#1c2430');R(71,41,2,3,'#15151a');R(80,40,.5,4,'#c9a24b');R(78.5,37,3.5,3,room.lit?'#ffe6a0':'#b9a57a');
      R(55,47,6,8,'#33363d');R(55,47,6,.5,'#55585f');R(57,45.5,2,1.5,'#22232b');R(55.5,50,5,.5,'#22232b');R(56,54.5,1,.5,'#000');R(59,54.5,1,.5,'#000');
    },
    glow(room){if(at(room,'chairS')){const k=Math.floor(E.T*3);R(66.5,32.5,11,8,css([90+hash(k)*120,120+hash(k+1)*100,170+hash(k+2)*80]));R(68+(k%4),34,3,4,'rgba(255,255,255,.3)')}}
  },
  bank:{name:'Bank',swatch:'#2f4858',open:[9,17],
    spots:{t1:{x:7,pose:'work',dir:1,dur:[6,12],behind:1},t2:{x:19,pose:'work',dir:1,dur:[6,12],behind:1},serve:{x:33,pose:'stand',dir:-1,dur:[5,9]},q1:{x:45,pose:'stand',dir:-1,dur:[4,8]},q2:{x:56,pose:'phone',dir:-1,dur:[4,8]},atm:{x:71,pose:'work',dir:1,dur:[4,7]}},
    roles:[{n:2,stagger:.2,look:'office',phases:[{a:8.7,b:17.3,d:'wk',spots:['t$']}]},
      {flow:1,n:3,look:'casual',stay:[12,22],spots:['serve','q1','q2','atm'],f:(h,we)=>!we&&inSpan(h,9,17)?.4+.4*bump(h,12.3,1.2)+.4*bump(h,16,1):0}],
    back(room){
      shell(room,'#e6e1d6','#2f4858','#c9ccd2','#e8eaee','tile');door(room,'#2f4858');R(90.5,29.5,7,8.5,'#9fc4c8');
      R(0,0,RW,2,'#c9a24b');R(0,2,RW,.5,SH2);lamp(40,room);lamp(64,room);
      text('BANK',5,6,'#2f4858',2);R(5,17.5,31,.5,'#c9a24b');
      disc(54,26,11,'#55585f');disc(54,26,10,'#aab2b8');disc(54,26,8.5,'#8a9299');disc(54,26,7.5,'#c9ccd2');for(let k=0;k<8;k++){const a=k*.785;R(fl(54+Math.cos(a)*9.25)-.5,fl(26+Math.sin(a)*9.25)-.5,1,1,'#33363d')}
      disc(54,26,2.5,'#55585f');R(48,25.75,12,.5,'#55585f');R(53.75,20,.5,12,'#55585f');disc(54,26,1,'#c9a24b');R(64.5,22,1.5,8,'#77777f');
      R(78,30,8,21,'#33363d');R(78,30,8,.5,'#55585f');R(79,32,6,5,'#15151a');R(79.5,39,3,3,'#55585f');for(let i=0;i<3;i++)for(let k=0;k<3;k++)R(79.75+k,39.25+i,.5,.5,'#c9ccd2');R(83.5,39.5,1.5,.5,'#15151a');R(79,44,6,1,'#15151a');R(78,28,8,2,'#2f4858');
      for(const x of [42,64]){R(x,43,1,8,'#c9a24b');R(x-.5,42,2,1,'#e6c878');R(x-1,51,3,.5,'#8a6a2a')}for(let i=0;i<21;i++)R(43+i,44+Math.sin(i/20*3.14)*2,1,.5,'#8c2f2f');
    },
    mid(){
      R(3,41,29,2,'#33363d');R(3,41,29,.5,'#77777f');R(4,43,27,12,'#5a3b28');for(let x=5;x<30;x+=8.7){R(x,44.5,7.5,9,'#6b4a35');R(x,44.5,7.5,.5,SH2);R(x,53,7.5,.5,HL)}R(4,54.5,27,.5,'#22150e');
      R(3,28,29,.5,'#8a9299');for(const x of [3,16,31]){R(x,28,1,13,'#8a9299')}R(4,28.5,12,12.5,'rgba(190,225,238,.22)');R(17,28.5,14,12.5,'rgba(190,225,238,.22)');R(6,29,1,11,HL);R(19,29,1,11,HL);R(8,39,5,2,'#22232b');R(21,39,5,2,'#22232b');
    },
    glow(room){if(room.lit){R(79,32,6,5,'#1f6f8b');R(80,33,4,.5,'#bfe3ff');R(80,34.5,3,.5,'#bfe3ff');if(at(room,'atm'))R(74,30,5,10,'rgba(120,200,255,.08)')}}
  },
  grocery:{name:'Grocery',swatch:'#4f8a5b',open:[8,21],
    spots:{c1:{x:10,pose:'work',dir:1,dur:[4,9],behind:1},br1:{x:30,pose:'browse',dir:1,dur:[4,9]},br2:{x:46,pose:'browse',dir:-1,dur:[4,9]},br3:{x:60,pose:'browse',dir:1,dur:[4,9]},fr:{x:72,pose:'browse',dir:1,dur:[3,6]},pay:{x:24,pose:'stand',dir:-1,dur:[2,5]}},
    roles:[{n:1,stagger:.2,look:'clerk',phases:[{a:7.7,b:21.2,spots:['c1']}]},
      {flow:1,n:4,look:'casual',stay:[12,24],spots:['br1','br2','br3','fr','pay'],f:(h,we)=>inSpan(h,8,21)?.3+.4*bump(h,9,1.2)+.4*bump(h,12.5,1.2)+.7*bump(h,18.2,1.6)+(we?.2:0):0}],
    back(room){
      shell(room,'#eef0e4','#4f8a5b','#d5d2c4','#ecebe0','tile');door(room,'#4f8a5b');R(90.5,29.5,7,8.5,'#9fc4c8');
      for(const x of [8,40,72]){R(x,0,16,1.5,'#f4f6f8');R(x,1.5,16,.5,room.lit?'#fff':'#9aa0a8')}
      text('MARKET',4,6,'#4f8a5b');R(4,12.5,23,.5,'#e07b39');
      R(28,8,48,31,'#c9ccd2');R(29,9,46,29,'#f4f6f8');
      for(let k=0;k<4;k++){const by=16+k*7.3;R(29,by,46,1,'#aab2b8');R(29,by+1,46,.5,k%2?'#e07b39':'#e9c341');
        for(let x=30;x<74;){const h=hash(x*5.1+k*77+room.i*13),w=1.5+((h*7|0)%3)*.5,bh=3+((h*23|0)%5)*.5,c=PAINTS[(h*41|0)%8];R(x,by-bh,w,bh,c);R(x,by-bh,.5,bh,HL2);if(w>1.5)R(x+.5,by-bh+1,w-1,1,'rgba(255,255,255,.55)');x+=w+.5}}
      for(let b=0;b<3;b++){const x=28+b*14,c=[['#e07b39','#f0a35e'],['#d84c4c','#f07a6a'],['#5d8c5a','#8fc48f']][b];R(x,45,13,6,'#8a6a45');R(x,45,13,.5,'#a8844f');R(x+1,51,1,4,'#6b4a35');R(x+11,51,1,4,'#6b4a35');
        for(let i=0;i<9;i++){const h=hash(i+b*9+room.i);disc(x+1.5+(i%5)*2.5+(i>4?1:0),44.5-(i>4?1.75:0),1.25,c[i%2]);}R(x+3,47,7,2.5,'#f4f1ea');R(x+4,48,4,.5,'#33363d')}
      R(76,24,11,27,'#c9d0d5');R(76,24,11,.5,'#fff');R(77,25.5,9,24,'#22303a');for(let k=0;k<4;k++){R(77,31+k*6,9,.5,'#8a9299');for(let i=0;i<4;i++)R(77.5+i*2.2,27.5+k*6,1.5,3.5,['#f4f4f0','#7fb3c8','#e9c341','#d84c4c'][(i+k)%4])}R(81.5,25.5,.5,24,'#8a9299');R(80.5,36,.5,4,'#c9ccd2');
    },
    mid(){
      R(3,42,19,2,'#8a9299');R(3,42,19,.5,'#c9d0d5');R(4,44,17,11,'#4f8a5b');R(4,44,17,.5,SH);R(6,47,13,5,'#5d9a69');R(4,54.5,17,.5,'#2f5a3a');R(5,41.5,8,.5,'#22232b');
      R(15,36,6,6,'#33363d');R(15.5,36.5,5,2.5,'#9fd3a0');R(5,38.5,4,3.5,'#b98a5a');R(5.5,37,1,2,'#5d8c5a');R(7,36.5,1.5,2,'#e07b39');
    },
    glow(room){if(room.lit){R(77,25.5,9,24,'rgba(170,220,255,.14)');R(77,25.5,9,.5,'#dff3ff');R(73,28,4,24,'rgba(170,220,255,.05)')}}
  },
  cinema:{name:'Cinema',swatch:'#8c2f2f',open:[13,23.6],tint:'rgba(4,4,18,.5)',
    spots:{s1:{x:22,pose:'sit',dir:-1,dur:[30,60]},s2:{x:34,pose:'eat',dir:-1,dur:[30,60]},s3:{x:46,pose:'sit',dir:-1,dur:[30,60]},s4:{x:58,pose:'eat',dir:-1,dur:[30,60]},s5:{x:70,pose:'sit',dir:-1,dur:[30,60]},us:{x:80,pose:'stand',dir:-1,dur:[5,10]}},
    roles:[{n:1,stagger:.1,look:'waiter',phases:[{a:12.7,b:23.8,spots:['us']}]},
      {flow:1,n:5,look:'casual',stay:[50,80],spots:['s1','s2','s3','s4','s5'],f:(h,we)=>clamp(.7*bump(h,14.5,.6)+.8*bump(h,17,.6)+bump(h,19.6,.7)+bump(h,22.2,.7))*(we?1:.8)}],
    back(room){
      shell(room,'#3a1a22','#2a1218','#2a1a20','#3a2630','carpet');
      for(let x=0;x<RW;x+=4){R(x,0,2,37.5,'rgba(0,0,0,.16)');R(x+2,0,.5,37.5,'rgba(255,255,255,.04)')}
      R(0,0,RW,3,'#5a1f28');for(let x=0;x<RW;x+=6)disc(x+3,3,3,'#5a1f28');R(0,0,RW,.5,'#c9a24b');
      door(room,'#22150e');R(89,22,10,4,'#15151a');
      R(0,10,4,38,'#15151a');R(1,11,2.5,36,'#c9ccd2');
      R(84,8,6,5,'#33363d');R(83,9.5,1.5,2,'#8a9299');R(86,13,2,2,'#22232b');
      for(const x of [30,60]){R(x,24,2,4,'#c9a24b');R(x,22,2,2,room.lit?'#8a6a3a':'#4a3a2a')}
      for(const x of [22,34,46,58,70]){R(x+5.5,38.5,3,13.5,'#8c2f2f');R(x+5.5,38.5,3,.5,'#b04a4a');R(x+6,40,2,5,'#a83e3e');R(x-1,50,9.5,2,'#8c2f2f');R(x-1,50,9.5,.5,'#b04a4a');R(x+1,47,5.5,1,'#22150e');R(x+3,52,3,3,'#22150e')}
    },
    glow(room){
      if(!room.lit)return;
      const k=Math.floor(E.T*2.5),c=[110+hash(k)*145,110+hash(k+3)*145,130+hash(k+7)*125];
      R(1,11,2.5,36,css(c));R(1,11+(k%9)*4,2.5,4,'rgba(255,255,255,.35)');R(1,30,2.5,10,css(mix(c,[20,20,40],.4)));
      for(let i=0;i<16;i++){const x=4+i*5,t=i/15;R(x,lerp(11,9.5,t),5,lerp(36,3,t),css(c,.045+.02*(k%2)))}
      for(let i=0;i<5;i++)R(4+i*4,10,4,39,css(c,.05*(1-i/5)));
      R(83,9.75,1.5,1.5,'#fff');R(86.5,25,2,1,'#4dff8a');
      for(let i=0;i<10;i++){const p=(hash(i)+E.T*.03)%1;R(fl(10+p*70),fl(14+hash(i+5)*18+p*6),.5,.5,'rgba(255,255,255,.35)')}
    }
  },
  vacant:{name:'Vacant',swatch:'#8e9096',spots:{},roles:[],
    back(room){
      shell(room,'#8e9096',null,'#6c6e73','#7d7f85','concrete');
      for(let i=0;i<14;i++)R(fl(hash(i+room.i)*96),fl(hash(i*3+room.i)*44),6+fl(hash(i*7)*8),2,'rgba(0,0,0,.04)');
      for(let i=0;i<9;i++){R(30+i,6+i*1.5,.5,1.5,'rgba(0,0,0,.2)');R(70-i*.5,30+i*2,.5,2,'rgba(0,0,0,.16)')}
      R(0,36,RW,.5,'rgba(0,0,0,.1)');for(let x=0;x<RW;x+=26)R(x,0,.5,49.5,'rgba(0,0,0,.08)');
      door(room,'#55585f');
      R(52,0,.5,7,'#22232b');R(51,7,2.5,1,'#55585f');disc(52.25,9.5,1.5,room.lit?'#fff3c4':'#b9b6a3');
      R(28,12.5,48,14,'#8a2a2a');R(29,13,46,13,'#b33a3a');R(30,14,44,11,'#f4f0e0');text('FOR LEASE',35,17,'#b33a3a');R(35,23.5,34,.5,'#b33a3a');R(30,10,.5,3,'#55585f');R(73.5,10,.5,3,'#55585f');
      R(12,22,1,33,'#c9a36b');R(20,22,1,33,'#c9a36b');R(12,22,.5,33,'#e3c18c');R(20,22,.5,33,'#e3c18c');for(let y=26;y<54;y+=6){R(12,y,9,1,'#c9a36b');R(12,y+1,9,.5,SH2)}R(11.5,54,2,1,'#22232b');R(19.5,54,2,1,'#22232b');
      R(60,41,13,10,'#b08a5a');R(60,41,13,.5,'#c9a36b');R(60,45,13,.5,'#8a6a45');R(66,41,1.5,10,'#d9c9a3');R(61,47,3,2,'#f4f0e0');R(63,33,10,8,'#b08a5a');R(63,33,10,.5,'#c9a36b');R(67,33,1.5,8,'#d9c9a3');R(72.5,33,.5,8,'#8a6a45');R(72.5,41,.5,10,'#8a6a45');
      R(78,46,5,5,'#c9ccd2');R(78,46,.5,5,'#fff');R(78,46,5,1,'#f4f4f0');R(77.5,44,6,.5,'#77777f');R(77.5,44,.5,3,'#77777f');R(83,44,.5,3,'#77777f');R(79,47.5,3,1.5,'#3f6fa0');
      R(30,52,24,3,'rgba(240,238,225,.5)');R(30,52,24,.5,'rgba(255,255,255,.4)');R(44,50,3,2.5,'#8a6a45');R(44.5,49,2,1,'#c9ccd2');
    }
  }
};
/* p: [wall, wainscot, floor, floor highlight, floor kind] · wp: wall pattern · w: timber · a: hue rotation of coloured furniture
   nt: tint for white goods · s: sign text · m: mirrored plan · x: decor props */
const VSPEC={
office:[
 {n:'Startup',p:['#a8573f',null,'#b98a5a','#d0a372','wood'],wp:'brick',w:'pine',a:140,x:[['neon',6,9,'HELLO','#ff5fa8'],['hang',60,8],['bulbs',5]]},
 {n:'Law firm',p:['#2f4a3a','#3d281b','#5a2d3a','#6e3a48','carpet'],wp:'panel',w:'walnut',a:-30,m:1,x:[['frames',6,7,2,2],['sconce',59,14],['sconce',79,14]]},
 {n:'Design studio',p:['#e9e4d8',null,'#8a8d94','#a2a5ac','conc'],wp:'conc',w:'ebony',a:200,x:[['pipe',6],['post',6,9,9,11,3],['post',16,9,9,11,5],['tv',74,10]]},
 {n:'Accountants',p:['#c9b78c','#8a6a45','#6b5a48','#86705a','carpet'],wp:'stripe',wc:'#bfab7c',w:'cherry',a:60,m:1,x:[['clock',60,26],['shelf',74,22,11,'book'],['fan',20]]},
 {n:'Trading desk',p:['#1f2430','#171b24','#2b2e35','#3a3e47','carpet'],w:'ebony',a:-120,x:[['tv',74,9],['tv',8,8],['band',30,1,'#32c4b0'],['neon',56,12,'BUY','#6fe0a0']]}],
apartment:[
 {n:'Loft',p:['#a8573f',null,'#8a8d94','#a2a5ac','conc'],wp:'brick',w:'ebony',a:180,x:[['pipe',5],['win',64,9,20,18],['post',24,10,8,12,3]]},
 {n:'Scandi flat',p:['#f4f4f0',null,'#d9b77c','#efd09a','wood'],w:'pine',a:150,m:1,x:[['hang',28,8],['frames',64,10,3,9],['hang',80,10]]},
 {n:'Seventies flat',p:['#d9a441','#8a5a3c','#6b4a35','#86603f','carpet'],wp:'stripe',wc:'#c98a3a',w:'walnut',a:-40,x:[['mural',64,8,20,16,'sun','#e07b39','#8a3a32'],['lant',28,'#e07b39',6]]},
 {n:'Student flat',p:['#bcd0d8',null,'#b9b2a6','#cfc9bd','carpet'],w:'white',a:90,m:1,x:[['post',64,8,9,13,2],['post',75,10,9,12,6],['bulbs',4],['post',24,12,8,10,8]]},
 {n:'Townhouse',p:['#27424a','#1c2a30','#3b2619','#57402e','wood'],w:'cherry',a:-150,x:[['mir',74,17,6],['sconce',63,14],['sconce',84,14],['frames',24,10,1,5]]}],
cafe:[
 {n:'Espresso bar',s:'BREW',p:['#2f3a36','#1f2724','#8a8d94','#a2a5ac','conc'],wp:'tile',w:'ebony',a:150,x:[['neon',46,14,'OPEN','#ffb03a'],['shelf',44,30,18,'pot'],['pipe',4]]},
 {n:'Tea house',s:'CHAI',p:['#e9d9c0',null,'#c9a36b','#e3c18c','wood'],wp:'panel',w:'pine',a:-60,m:1,x:[['lant',46,'#e9c341',5],['lant',84,'#e07b39',8],['mural',42,24,20,12,'hill','#7a9a6a','#b9c4a8'],['hang',66,7]]},
 {n:'Diner',s:'EATS',p:['#bfe0dc','#f4f4f0','#22232b','#f4f4f0','check'],wp:'half',wc:'#f4f4f0',w:'white',a:-110,x:[['neon',44,27,'PIE','#ff5fa8'],['clock',82,18],['band',23,1,'#d84c4c']]},
 {n:'Book cafe',s:'READ',p:['#3d4f73','#2c3345','#6e4b33','#86603f','wood'],w:'walnut',a:40,m:1,x:[['shelf',42,26,20,'book'],['shelf',42,35,20,'book'],['frames',78,11,1,7],['palm',81]]},
 {n:'Juice bar',s:'JUS',p:['#fbf3d0',null,'#e8eaee','#ffffff','tile'],wp:'stripe',wc:'#f5e3a0',w:'white',a:95,x:[['bunt',4,'#e07b39','#4a9a72'],['mural',42,24,18,13,'sun','#e07b39','#e9c341'],['hang',84,6],['neon',64,27,'FRESH','#4a9a72']]}],
restaurant:[
 {n:'Trattoria',p:['#e9d9b8','#8a5a3c','#b5603c','#c97a52','tile'],w:'pine',a:120,x:[['bunt',5,'#4f8a5b','#d84c4c'],['sign',68,9,'PIZZA','#4f8a5b','#f4f1ea'],['shelf',68,26,17,'bot'],['vine',3,26]]},
 {n:'Sushi bar',p:['#e6dcc8',null,'#c9a36b','#e3c18c','wood'],wp:'panel',w:'pine',a:-140,m:1,x:[['flag',70,6,14,15,'#27424a','#f4f1ea'],['lant',8,'#d84c4c',4],['lant',84,'#f4f1ea',4],['neon',68,27,'SUSHI','#ff7a6a']]},
 {n:'Diner',p:['#d84c4c','#f4f4f0','#22232b','#f4f4f0','check'],wp:'half',wc:'#9fd3d0',w:'white',a:170,x:[['neon',66,8,'DINER','#6fe0ff'],['clock',6,29],['tv',70,26]]},
 {n:'Taqueria',p:['#e07b39','#2f6fb0','#b5603c','#c97a52','tile'],w:'teal',a:70,m:1,x:[['bunt',4,'#e9c341','#b65fa8'],['bulbs',10],['sign',67,24,'TACOS','#2f6fb0','#fff7d6'],['palm',1]]},
 {n:'Steakhouse',p:['#3a2620','#1c1410','#3b2619','#57402e','wood'],wp:'brick',w:'walnut',a:-20,x:[['beam','#2a1a12'],['frames',68,9,2,4],['sconce',6,27],['neon',67,26,'GRILL','#ffb03a']]}],
gym:[
 {n:'Boxing club',s:'BOX',p:['#5a2420','#3a1714','#2b2e35','#3a3e47','conc'],wp:'brick',a:-25,x:[['post',36,5,9,12,2],['post',47,5,9,12,6],['bunt',3,'#e9c341','#f4f4f0']]},
 {n:'Spin studio',s:'SPIN',p:['#16161f','#101018','#1c1e22','#2a2d35','conc'],a:250,m:1,x:[['neon',42,7,'RIDE','#ff5fa8',2],['ball',84]]},
 {n:'Climbing gym',s:'CLIMB',p:['#d8d2c4','#b9b2a6','#3d6a7a','#4a7a8c','carpet'],a:150,x:[['mural',48,4,22,15,'geo','#e07b39','#3d7ea6'],['hang',84,6]]},
 {n:'Iron gym',s:'IRON',p:['#c9b78c','#8a6a45','#6e4b33','#86603f','wood'],wp:'panel',a:-170,m:1,x:[['flag',40,3,10,14,'#8c2f2f','#e9c341'],['flag',53,3,10,14,'#2f4858','#f4f1ea'],['fan',82]]},
 {n:'Health club',s:'FIT',p:['#eef3f4','#bfe0dc','#c9a36b','#e3c18c','wood'],a:130,x:[['hang',36,7],['hang',52,10],['vine',62,16],['hang',84,8]]}],
bookshop:[
 {n:'Comic shop',s:'COMIC',p:['#f2d13d',null,'#3d7ea6','#5a9ac0','check'],w:'white',a:60,x:[['post',13,22,8,11,4],['bunt',4,'#d84c4c','#3d7ea6']]},
 {n:'Rare books',sc:'#c9a24b',s:'RARE',p:['#3a2a2a',null,'#3b2619','#57402e','wood'],w:'walnut',a:-15,m:1,x:[['sconce',17,26],['beam','#2a1a12']]},
 {n:"Children's books",s:'TALES',p:['#bfe0f0',null,'#e9c341','#f5dc7a','carpet'],w:'pine',a:120,x:[['mural',13,22,8,12,'sun','#e07b39','#e9c341'],['bulbs',5]]},
 {n:'Art books',s:'ZINES',p:['#f4f4f0',null,'#8a8d94','#a2a5ac','conc'],w:'ebony',a:200,m:1,x:[['neon',4,4,'ART','#ff5fa8'],['pipe',8]]},
 {n:'Map room',sc:'#e6dccb',s:'MAPS',p:['#2f4858',null,'#8b5e3c','#a57448','wood'],w:'cherry',a:-80,x:[['clock',17,28],['hang',8,4]]}],
bar:[
 {n:'Pub',s:'PUB',tint:'rgba(90,60,10,.2)',p:['#1f3a2a','#3b2619','#3b2619','#57402e','wood'],w:'walnut',a:160,x:[['bulbs',5],['frames',74,26,2,3]]},
 {n:'Tiki bar',s:'TIKI',tint:'rgba(120,60,10,.2)',p:['#5a3b28','#3b2619','#c9a36b','#e3c18c','wood'],wp:'panel',w:'pine',a:60,m:1,x:[['lant',10,'#e07b39',3],['lant',26,'#4a9a72',5],['lant',42,'#e9c341',3],['vine',58,30]]},
 {n:'Wine bar',s:'VIN',tint:'rgba(110,30,30,.18)',p:['#4a1f2a','#2a1218','#2a1a16','#3a2620','wood'],w:'cherry',a:30,x:[['shelf',6,10,48,'bot'],['sconce',78,30]]},
 {n:'Jazz club',s:'JAZZ',tint:'rgba(20,40,120,.26)',p:['#14182a','#0e111e','#1c1e22','#2a2d35','conc'],w:'ebony',a:-120,m:1,x:[['post',76,25,9,12,1],['bulbs',6]]},
 {n:'Sports bar',s:'ALE',tint:'rgba(90,80,20,.14)',p:['#6e4b33','#3b2619','#22232b','#f4f4f0','check'],wp:'panel',a:90,x:[['tv',8,3],['tv',30,3],['flag',76,24,9,13,'#2f6fb0','#f4f1ea']]}],
studio:[
 {n:'Atelier',p:['#d8cdb8',null,'#6e4b33','#86603f','wood'],wp:'panel',w:'walnut',a:30,x:[['win',44,5,16,14],['beam','#5a3b28']]},
 {n:'Street art studio',p:['#33363d',null,'#55585f','#6b6e75','conc'],wp:'brick',w:'ebony',a:120,m:1,x:[['neon',44,6,'ART','#6fe0ff',2],['mural',42,20,18,12,'geo','#ff5fa8','#e9c341']]},
 {n:'Art class',p:['#fbf3d0',null,'#7fb3c8','#9fd3e0','tile'],w:'pine',a:-90,x:[['bunt',4,'#d84c4c','#2f6fb0'],['frames',44,26,2,11]]},
 {n:'Gallery studio',p:['#fbfaf5',null,'#e8e4da','#ffffff','conc'],w:'white',a:200,m:1,x:[['band',36,.5,'#22232b'],['hang',54,6]]},
 {n:"Painter's loft",p:['#27304a',null,'#3b2619','#57402e','wood'],w:'cherry',a:-40,x:[['bulbs',5],['post',46,24,12,12,7]]}],
laundry:[
 {n:'Retro wash',s:'SUDS',p:['#f6c6d0','#f4f4f0','#22232b','#f4f4f0','check'],nt:'#f0a6b8',a:120,x:[['neon',62,26,'OPEN','#ff5fa8'],['clock',80,38]]},
 {n:'Coin wash',sc:'#e9c341',s:'WASH',p:['#55585f','#3a3d44','#8a8d94','#a2a5ac','conc'],wp:'conc',nt:'#8a9299',a:-150,m:1,x:[['pipe',21],['tv',64,26],['flag',79,26,6,11,'#e9c341','#22232b']]},
 {n:'Eco laundry',s:'SOAP',p:['#e9f0dc','#7a9a6a','#c9a36b','#e3c18c','wood'],nt:'#cfe0c0',a:-80,x:[['hang',66,22],['hang',80,26],['shelf',62,44,22,'pot']]},
 {n:'Bubble wash',s:'BUBBLES',p:['#3d7ea6','#2f6fb0','#e8eaee','#ffffff','tile'],wp:'tile',nt:'#dff3ff',a:20,m:1,x:[['mural',62,24,22,18,'wave','#7fb3c8','#dff3ff']]},
 {n:'All-night wash',sc:'#6fe0ff',s:'ALL NITE',p:['#1f2430','#171b24','#2b2e35','#3a3e47','tile'],nt:'#aab2c8',a:110,x:[['neon',62,25,'24 HR','#6fe0a0'],['tv',66,34]]}],
barber:[
 {n:'Hair salon',s:'SALON',p:['#f6dfe2','#d9788f','#e8eaee','#ffffff','tile'],w:'white',a:-40,x:[['mir',76,20,6],['hang',30,8],['shelf',68,34,16,'bot']]},
 {n:"Gentlemen's barber",sc:'#e6dccb',s:'SHAVE',p:['#2f4a3a','#3b2619','#22232b','#f4f4f0','check'],w:'walnut',m:1,x:[['frames',68,10,2,6],['sconce',33,20]]},
 {n:'Fade shop',sc:'#f4f4f0',s:'FADES',p:['#3a3d44','#15151a','#8a8d94','#a2a5ac','conc'],wp:'brick',w:'ebony',a:180,x:[['neon',68,9,'CUTS','#6fe0ff'],['post',70,19,10,13,5]]},
 {n:'Surf cuts',s:'STYLE',p:['#bfe0dc','#e9c341','#c9a36b','#e3c18c','wood'],w:'pine',a:130,m:1,x:[['palm',70],['mural',68,10,16,14,'wave','#3d7ea6','#dff3ff'],['fan',32]]},
 {n:'Beauty bar',s:'NAILS',p:['#e8dff0','#b65fa8','#d8d2c4','#f1ede4','tile'],wp:'stripe',wc:'#dccfe8',w:'white',a:-70,x:[['shelf',68,16,16,'bot'],['shelf',68,26,16,'bot'],['bulbs',3]]}],
yoga:[
 {n:'Hot yoga',sc:'#fff3c4',s:'HEAT',p:['#b5603c',null,'#8b5e3c','#a57448','wood'],a:-20,x:[['lant',70,'#e9c341',10],['lant',80,'#e07b39',16],['band',40,1,'#e9c341']]},
 {n:'Zen dojo',s:'ZEN',p:['#e8e4da',null,'#33363d','#4a4d55','conc'],w:'ebony',a:160,m:1,x:[['mural',66,14,18,22,'hill','#8a9a7a','#55585f'],['palm',34]]},
 {n:'Pilates studio',s:'CORE',p:['#dfe9ec','#a9cdd2','#d9b77c','#efd09a','wood'],a:150,x:[['mir',75,24,8],['hang',66,6]]},
 {n:'Meditation room',sc:'#e9c341',s:'OM',p:['#2a2440','#1f1a30','#4a3a5a','#5d4a70','carpet'],a:-110,m:1,x:[['bulbs',3],['mural',66,16,18,18,'sun','#e9c341','#8e5ea8'],['lant',28,'#b65fa8',22]]},
 {n:'Jungle yoga',sc:'#f4f1ea',s:'FLOW',p:['#3d6a4a',null,'#c9a36b','#e3c18c','wood'],a:60,x:[['vine',66,34],['vine',76,28],['vine',86,38],['palm',30]]}],
arcade:[
 {n:'Pinball hall',s:'PINBALL',tint:'rgba(90,20,20,.25)',p:['#3a1418','#2a0e12','#22232b','#f4f4f0','check'],a:150,x:[['bulbs',20],['post',4,5,9,12,3]]},
 {n:'Retro arcade',s:'RETRO',p:['#141426','#0e0e1c','#1a1a2e','#ff5fa8','carpet'],a:-60,m:1,x:[['mural',2,5,22,16,'sun','#ff5fa8','#e9c341'],['neon',78,8,'80','#6fe0ff',2]]},
 {n:'E-sports lounge',s:'ESPORTS',tint:'rgba(10,60,50,.25)',p:['#101820','#0a1016','#1c1e22','#2a2d35','conc'],a:100,x:[['tv',4,6],['tv',78,20],['band',23,.5,'#6fe0a0']]},
 {n:'Fun zone',s:'PLAY',tint:'rgba(255,220,120,.05)',p:['#3d7ea6','#2f6fb0','#e9c341','#f5dc7a','carpet'],a:40,m:1,x:[['bunt',3,'#d84c4c','#e9c341'],['mural',2,9,22,14,'geo','#e07b39','#f4f1ea']]},
 {n:'VR arena',s:'VR',p:['#1a1a1a','#101010','#15151a','#6a3fa0','conc'],wp:'tile',a:-150,x:[['neon',4,8,'ZONE','#ff5fa8'],['pipe',3],['ball',82]]}],
clinic:[
 {n:'Dentist',s:'DENTAL',p:['#eaf4fb','#bcdcf0','#d5dde0','#f4f8f9','tile'],a:60,x:[['post',6,22,10,13,4],['mural',68,10,16,14,'wave','#7fb3c8','#dff3ff']]},
 {n:'Vet',s:'VET',p:['#f5ecd8','#e0b04a','#c9a36b','#e3c18c','wood'],w:'pine',a:-110,m:1,x:[['frames',6,22,3,12],['hang',70,8],['post',74,14,10,12,9]]},
 {n:'Optician',s:'OPTIC',p:['#f4f4f0','#22232b','#8a8d94','#a2a5ac','conc'],w:'ebony',a:120,x:[['shelf',6,26,24,'bot'],['shelf',6,34,24,'bot'],['mir',76,18,6]]},
 {n:'Physio',s:'PHYSIO',p:['#e9f0dc','#7a9a6a','#3d6a7a','#4a7a8c','carpet'],a:-60,m:1,x:[['post',6,22,11,13,2],['band',36,1,'#7a9a6a'],['hang',76,10]]},
 {n:'Pharmacy',s:'PHARMA',p:['#ffffff','#d84c4c','#22232b','#f4f4f0','check'],a:-150,x:[['shelf',6,26,24,'bot'],['shelf',6,34,24,'bot'],['neon',70,10,'RX','#6fe0a0',2]]}],
florist:[
 {n:'Bloom studio',s:'BLOOM',p:['#fbfaf5',null,'#8a8d94','#a2a5ac','conc'],w:'ebony',a:30,x:[['neon',46,16,'HELLO','#ff5fa8'],['frames',6,24,2,3]]},
 {n:'Garden shop',s:'GARDEN',p:['#cfe0c0','#6b4a35','#b5603c','#c97a52','tile'],wp:'panel',w:'walnut',a:-30,m:1,x:[['win',6,22,18,14],['vine',32,30]]},
 {n:'Cactus shop',s:'CACTI',p:['#e9c9a0','#c97a52','#d9b77c','#efd09a','tile'],w:'pine',a:60,x:[['mural',46,13,26,12,'sun','#e07b39','#c8553d'],['shelf',5,30,20,'pot']]},
 {n:'Rose boutique',sc:'#f0a6b8',s:'ROSES',p:['#3a1a22','#2a1218','#3b2619','#57402e','wood'],w:'cherry',a:-10,m:1,x:[['mir',14,29,6],['sconce',50,16],['sconce',69,16]]},
 {n:'Tropical plants',sc:'#e9c341',s:'FLORA',p:['#27424a','#e9c341','#c9a36b','#e3c18c','wood'],w:'pine',a:140,x:[['palm',26],['bulbs',22],['post',8,23,12,13,10]]}],
bakery:[
 {n:'Patisserie',s:'CAKES',p:['#f6dfe2','#e9b8c4','#22232b','#f4f4f0','check'],x:[['mir',81,13,4],['bulbs',2]]},
 {n:'Donut shop',s:'DONUTS',p:['#bfe0f0','#ff8fb8','#f4f4f0','#ffffff','tile'],wp:'stripe',wc:'#d6ecf7',m:1,x:[['neon',78,20,'HOT','#ff5fa8'],['clock',82,10]]},
 {n:'Sourdough bakery',s:'BREAD',p:['#d8cdb8','#6b4a35','#6e4b33','#86603f','wood'],wp:'panel',x:[['beam','#5a3b28'],['shelf',76,20,10,'pot']]},
 {n:'Bagel shop',s:'BAGELS',p:['#f4f4f0','#22232b','#22232b','#f4f4f0','check'],wp:'tile',m:1,x:[['sign',78,10,'NY','#22232b','#e9c341'],['pipe',3]]},
 {n:'Pie shop',s:'PIES',p:['#7fb3a0','#f1e6cf','#b5603c','#c97a52','tile'],x:[['bunt',3,'#d84c4c','#f4f1ea'],['frames',76,9,1,5]]}],
ramen:[
 {n:'Sushi counter',s:'SUSHI',p:['#2f4858','#c9a36b','#c9a36b','#e3c18c','wood'],w:'pine',a:-150,x:[['mural',6,3,50,9,'wave','#2f6fb0','#f4f1ea'],['flag',64,29,8,12,'#27424a','#f4f1ea']]},
 {n:'Taco counter',s:'TACOS',p:['#e9c341','#e07b39','#b5603c','#c97a52','tile'],w:'teal',a:100,m:1,x:[['bunt',4,'#b65fa8','#4a9a72'],['sign',62,30,'SALSA','#d84c4c','#fff7d6']]},
 {n:'Curry house',s:'CURRY',p:['#8c2f4a','#5a1f30','#3b2619','#57402e','wood'],w:'cherry',a:40,x:[['bulbs',5],['frames',62,29,3,8]]},
 {n:'Noodle shop',s:'PHO',p:['#3d6a5a','#27424a','#8a8d94','#a2a5ac','conc'],w:'grey',a:-60,m:1,x:[['neon',10,4,'NOODLES','#6fe0a0'],['tv',66,30]]},
 {n:'Izakaya',s:'SAKE',p:['#1c1410','#120c08','#2a1a12','#3a2620','wood'],w:'ebony',a:15,x:[['lant',10,'#e9c341',2],['lant',24,'#e9c341',2],['lant',38,'#e9c341',2],['lant',52,'#e9c341',2],['shelf',63,36,22,'bot']]}],
records:[
 {n:'Hi-fi shop',sc:'#e9c341',s:'HIFI',p:['#22232b',null,'#3b2619','#57402e','wood'],w:'walnut',a:180,x:[['neon',19,16,'LIVE','#ff5a5a'],['shelf',36,37,40,'book']]},
 {n:'Tape shop',s:'TAPES',p:['#f0a6b8',null,'#3d7ea6','#5a9ac0','check'],w:'white',a:90,m:1,x:[['mural',19,14,13,20,'geo','#e9c341','#2f6fb0'],['bunt',3,'#e9c341','#f4f1ea']]},
 {n:'Jazz records',sc:'#e9c341',s:'JAZZ',p:['#27304a',null,'#6e4b33','#86603f','wood'],w:'cherry',a:-40,x:[['post',20,14,11,15,4],['sconce',25,32],['bulbs',31]]},
 {n:'Punk records',sc:'#f4f4f0',s:'NOISE',p:['#3a3d44',null,'#55585f','#6b6e75','conc'],wp:'brick',w:'ebony',a:-90,m:1,x:[['post',19,13,7,9,1],['post',25,21,7,9,5],['post',20,31,7,8,9],['pipe',31]]},
 {n:'Disco records',sc:'#f4f4f0',s:'DISCO',p:['#6a3fa0',null,'#22232b','#f4f4f0','check'],a:140,x:[['ball',25],['mural',19,17,13,16,'sun','#ff5fa8','#e9c341']]}],
dance:[
 {n:'Ballet school',p:['#f6dfe2',null,'#c9a36b','#e3c18c','wood'],w:'pine',x:[['sign',5,3,'BALLET','#d9788f','#ffffff'],['sconce',62,5]]},
 {n:'Hip-hop studio',p:['#33363d',null,'#55585f','#6b6e75','conc'],wp:'brick',w:'ebony',m:1,x:[['neon',6,5,'HIP HOP','#6fe0ff'],['pipe',11],['ball',70]]},
 {n:'Salsa club',p:['#8c2f2f',null,'#6e4b33','#86603f','wood'],w:'cherry',x:[['bulbs',7],['neon',30,3,'SALSA','#ffb03a']]},
 {n:'Ballroom',p:['#27424a',null,'#3b2619','#57402e','wood'],w:'walnut',m:1,x:[['sign',5,3,'TANGO','#c9a24b','#27424a'],['lant',34,'#f4e3a0',1],['lant',66,'#f4e3a0',1]]},
 {n:'Kids dance',p:['#bfe0f0',null,'#e9c341','#f5dc7a','carpet'],w:'white',x:[['bunt',5,'#d84c4c','#4a9a72'],['sign',30,3,'TAP','#2f6fb0','#ffffff']]}],
library:[
 {n:'Law library',sc:'#c9a24b',s:'LAW',p:['#2f4a3a','#3b2619','#5a2d3a','#6e3a48','carpet'],w:'walnut',a:-30,x:[['frames',4,16,2,3],['sconce',12,30]]},
 {n:"Children's library",s:'STORIES',p:['#fbf3d0','#e07b39','#3d7ea6','#5a9ac0','carpet'],w:'pine',a:100,m:1,x:[['mural',4,17,18,14,'sun','#e07b39','#e9c341'],['bunt',1,'#d84c4c','#4a9a72']]},
 {n:'Archive',s:'ARCHIVE',p:['#b9b2a6','#8a8d94','#8a8d94','#a2a5ac','conc'],wp:'conc',w:'grey',a:180,x:[['pipe',15],['clock',12,26]]},
 {n:'Media library',s:'MEDIA',p:['#f4f4f0',null,'#e07b39','#f0a35e','carpet'],w:'white',a:-120,m:1,x:[['tv',6,17],['neon',5,30,'READ','#6fe0ff']]},
 {n:'Reading room',sc:'#e6dccb',s:'STUDY',p:['#5a2d3a','#3b2619','#3b2619','#57402e','wood'],w:'cherry',a:20,x:[['win',5,16,14,16],['sconce',20,36]]}],
classroom:[
 {n:'Art room',s:'ART',p:['#fbfaf5','#e9c341','#8a8d94','#a2a5ac','conc'],w:'pine',a:-100,x:[['frames',55,13,2,5],['post',75,13,10,13,3]]},
 {n:'Music room',s:'DO',p:['#e8dff0','#8e5ea8','#6e4b33','#86603f','wood'],w:'walnut',a:130,m:1,x:[['post',55,14,9,12,8],['bulbs',3]]},
 {n:'Science class',s:'H2O',p:['#dfe9ec','#3d7ea6','#d5dde0','#f4f8f9','tile'],w:'white',a:60,x:[['shelf',54,24,12,'bot'],['mural',75,13,11,12,'geo','#3d7ea6','#6fe0a0']]},
 {n:'Kindergarten',s:'123',p:['#f5e3a0','#e07b39','#4a9a72','#5fb088','carpet'],w:'pine',a:-60,m:1,x:[['bunt',2,'#d84c4c','#2f6fb0'],['mural',54,14,12,14,'sun','#e07b39','#e9c341']]},
 {n:'Night school',s:'LAW',p:['#3a2a2a','#2a1a1a','#3b2619','#57402e','wood'],w:'cherry',a:180,x:[['sconce',58,16],['sconce',80,16],['frames',75,26,1,2]]}],
lab:[
 {n:'Chem lab',p:['#27304a','#1f2638','#55585f','#6b6e75','conc'],a:120,x:[['neon',6,6,'DANGER','#ffb03a'],['pipe',3]]},
 {n:'Botany lab',p:['#e9f0dc','#7a9a6a','#c9d0d5','#e8eef2','tile'],a:-80,m:1,x:[['hang',10,5],['hang',26,7],['hang',42,4],['vine',64,30]]},
 {n:'Robotics lab',p:['#f4f4f0','#e9c341','#33363d','#4a4d55','conc'],a:-150,x:[['band',34,1.5,'#e9c341'],['sign',5,4,'ROBOTICS','#22232b','#e9c341'],['tv',66,28]]},
 {n:'Physics lab',p:['#c9b78c','#8a6a45','#6e4b33','#86603f','wood'],wp:'panel',nt:'#d9c9a0',a:40,m:1,x:[['chalk',5,4,38,9],['clock',70,32]]},
 {n:'Clean room',p:['#fff7d6','#e9c341','#e8eaee','#ffffff','tile'],nt:'#fff3c4',a:180,x:[['band',30,1,'#e07b39'],['sign',5,4,'CLEAN ROOM','#e07b39','#ffffff']]}],
server:[
 {n:'Mainframe',tint:'rgba(120,90,30,.12)',p:['#c9b78c','#a8946a','#6b5a48','#86705a','tile'],nt:'#d9c9a0',a:-100,x:[['clock',80,27],['band',36,1,'#8a6a45']]},
 {n:'Mining rig',tint:'rgba(110,20,90,.22)',p:['#1a1a1a','#101010','#22232b','#33363d','conc'],a:160,m:1,x:[['neon',76,23,'HOT','#ff5fa8'],['pipe',0]]},
 {n:'Telecom exchange',tint:'rgba(200,220,255,.05)',p:['#dfe5e8','#aab2b8','#8a9299','#aab2b8','tile'],nt:'#c9d6e0',a:60,x:[['sign',74,22,'TEL','#e07b39','#ffffff'],['band',10,1,'#e07b39']]},
 {n:'Compute cluster',tint:'rgba(20,110,60,.2)',p:['#0e1a16','#0a1210','#15231e','#1f352c','tile'],a:-60,m:1,x:[['neon',76,23,'AI','#6fe0a0',2]]},
 {n:'Data vault',tint:'rgba(120,20,20,.2)',p:['#3a1418','#2a0e12','#2b2e35','#3a3e47','conc'],a:-140,x:[['sign',74,22,'B2','#e9c341','#22232b'],['pipe',0]]}],
hotel:[
 {n:'Boutique hotel',p:['#27424a','#1c2a30','#c9a36b','#e3c18c','wood'],w:'walnut',a:160,x:[['mir',50,18,7],['sconce',38,16],['sconce',62,16]]},
 {n:'Motel',p:['#e9c9a0','#b5603c','#4a7a5a','#5d9a70','carpet'],wp:'panel',w:'pine',a:60,m:1,x:[['post',40,10,12,14,6],['fan',56]]},
 {n:'Beach resort',p:['#f4f4f0',null,'#d9b77c','#efd09a','wood'],w:'white',a:-140,x:[['win',40,8,22,20],['hang',84,8]]},
 {n:'Business hotel',p:['#dfe5e8','#aab2b8','#55585f','#6b6e75','carpet'],w:'grey',a:-80,m:1,x:[['band',26,1,'#3d7ea6'],['tv',42,10],['clock',60,14]]},
 {n:'Grand hotel',p:['#8c2f2f','#5a1f28','#3b2619','#57402e','wood'],wp:'stripe',wc:'#7a2828',w:'cherry',x:[['frames',38,10,3,7],['lant',84,'#f4e3a0',3]]}],
bank:[
 {n:'Credit union',s:'LOAN',p:['#e9f0dc','#4f8a5b','#c9a36b','#e3c18c','wood'],w:'pine',a:-60,x:[['post',70,7,12,14,3],['palm',36]]},
 {n:'Gold exchange',sc:'#c9a24b',s:'GOLD',p:['#22232b','#15151a','#22232b','#f4f4f0','check'],w:'ebony',a:-160,m:1,x:[['sconce',72,12],['sconce',84,12],['frames',6,20,3,2]]},
 {n:'Cash point',s:'CASH',p:['#e9c341','#d84c4c','#8a8d94','#a2a5ac','conc'],a:150,x:[['neon',70,6,'OPEN','#ff5a5a'],['tv',70,15]]},
 {n:'Private bank',sc:'#c9a24b',s:'FUND',p:['#3d281b','#2a1a12','#5a2d3a','#6e3a48','carpet'],wp:'panel',w:'walnut',a:100,m:1,x:[['frames',70,8,2,9],['clock',20,23]]},
 {n:'Post office',s:'POST',p:['#f4efe6','#3d7ea6','#d5d2c4','#ecebe0','tile'],w:'white',a:15,x:[['shelf',6,26,28,'book'],['flag',72,6,10,13,'#d84c4c','#f4f1ea']]}],
grocery:[
 {n:'Bodega',s:'BODEGA',p:['#f5e3a0','#d84c4c','#22232b','#f4f4f0','check'],a:-140,x:[['neon',5,17,'24 HR','#ff5a5a'],['tv',6,26]]},
 {n:'Organic market',s:'FRESH',p:['#e9dcc0','#6b4a35','#8b5e3c','#a57448','wood'],w:'walnut',a:-40,m:1,x:[['hang',22,13],['chalk',4,22,16,12]]},
 {n:'Asian market',sc:'#e9c341',s:'MART',p:['#d84c4c','#8c2f2f','#c9ccd2','#e8eaee','tile'],a:120,x:[['lant',8,'#e9c341',13],['lant',20,'#f4e3a0',15],['flag',10,28,8,9,'#e9c341','#8c2f2f']]},
 {n:'Delicatessen',s:'DELI',p:['#f4f4f0','#27424a','#22232b','#f4f4f0','check'],wp:'tile',a:60,m:1,x:[['shelf',5,24,20,'bot'],['shelf',5,33,20,'bot']]},
 {n:'Discount store',sc:'#e9c341',s:'SAVE',p:['#2f6fb0','#e9c341','#8a8d94','#a2a5ac','conc'],a:-90,x:[['sign',4,16,'SALE','#e9c341','#d84c4c'],['sign',4,27,'2 FOR 1','#d84c4c','#ffffff']]}],
cinema:[
 {n:'Art-house cinema',p:['#1f2430','#171b24','#22232b','#33363d','carpet'],a:-140,x:[['sign',30,9,'FILM CLUB','#f4f1ea','#22232b']]},
 {n:'Old theatre',p:['#3b2a10','#2a1e0a','#3a1418','#4a1c22','carpet'],a:40,m:1,x:[['sconce',18,12],['sconce',45,12],['sconce',72,12]]},
 {n:'Party cinema',p:['#3a2c66','#2a1f4a','#2a1f4a','#3a2c66','carpet'],a:-70,x:[['bulbs',8],['neon',26,13,'MOVIE NITE','#ffd36b']]},
 {n:'Planetarium',p:['#0a1020','#060a16','#141a2a','#1e2740','carpet'],a:-120,m:1,x:[['mural',18,8,54,13,'sun','#1e2750','#f4e3a0']]},
 {n:'Screening room',p:['#1f3a2a','#142a1c','#22150e','#3b2619','wood'],a:150,x:[['frames',20,9,5,4]]}],
vacant:[
 {n:'For rent',s:'FOR RENT',p:['#e8e4da',null,'#8a8d94','#a2a5ac','conc'],a:120,x:[['band',30,1,'#b9b2a6']]},
 {n:'Under renovation',s:'NO ENTRY',p:['#c9b78c',null,'#b9b2a6','#cfc9bd','conc'],wp:'conc',w:'pine',a:40,m:1,x:[['pipe',4],['band',28,2,'#e9c341']]},
 {n:'Old storeroom',sc:'#f4f4f0',s:'STORAGE',p:['#55585f',null,'#3b2619','#57402e','wood'],wp:'brick',w:'walnut',a:-150,x:[['shelf',36,36,24,'book'],['pipe',5]]},
 {n:'Stripped shell',s:'TO LET',p:['#a8573f',null,'#6b6e75','#8a8d94','conc'],wp:'brick',w:'grey',a:200,m:1,x:[['pipe',6]]},
 {n:'Fresh paint',s:'WET PAINT',p:['#f4f4f0','#bfe0dc','#d9b77c','#efd09a','wood'],w:'white',a:-110,x:[['band',20,4,'#bfe0dc']]}]
};
for(const k in VSPEC)BIZ[k].vars=VSPEC[k];
const TYPES=Object.keys(BIZ);
const DEFAULT=['apartment','studio','apartment','apartment','office','office','gym','office','cafe','bookshop','restaurant','bar'];
const VERB={type:'Working',work:'Working',sleep:'Sleeping',eat:'Eating',drink:'Drinking',run:'Running',lift:'Lifting',box:'Boxing',stretch:'Stretching',dance:'Dancing',paint:'Painting',browse:'Browsing',read:'Reading',sit:'Sitting',phone:'On the phone',stand:'Standing',walk:'Walking'};

/* ---------- putting a unit on screen ----------
   The original drew every room from nothing on every frame: a few hundred to a couple of thousand small
   rectangles each. Here a room keeps two pictures, its back wall and furniture (cb) and whatever stands
   in front of the staff (cm), drawn again only when something in them changes: the lights, the door,
   the bed, a canvas being painted. Rooms with something that moves (a fan, a television, a wall clock)
   are drawn again a few times a second. People are sprites, drawn again only when their pose changes. */
const PX=2;
function sheet(w,h){const c=document.createElement('canvas');c.width=w*PX;c.height=h*PX;const x=c.getContext('2d');x.scale(PX,PX);x.imageSmoothingEnabled=false;c.x=x;return c}
/* the slanted reflections on the glass, once */
const GLASS=sheet(RW,RH);
{const x=GLASS.x;x.fillStyle='#fff';for(let i=0;i<14;i++){x.fillRect(20+i*2,i*4,9,4);x.fillRect(36+i*2,i*4,2.5,4)}x.globalAlpha=.7;for(let i=0;i<14;i++)x.fillRect(78+i*2,i*4,4,4)}

let SPINR=false;const RIDES={run:1,lift:1,box:1},isSpin=r=>r.type==='gym'&&(vspec(r)||{}).n==='Spin studio';
function setup(room){const vs=vspec(room);VI=vs?room.v:0;SUBS=vs&&vs.s&&SIGNS[room.type]?[SIGNS[room.type],vs.s,vs.sc]:null;MIR=!!(vs&&vs.m);SPINR=isSpin(room);return vs}
function done(){CUR=null;SUBS=null;VI=0;SPINR=false;MIR=false}
/* what a room's kept pictures depend on (rev counts changes of tenant and version; sim.js) */
function roomKey(room){
  const p=room.st.p;
  return room.rev*8+(room.lit?1:0)+(room.doorT>0?2:0)+(room.spots.bed&&at(room,'bed')?4:0)+(p?(p[0].length+p[1].length*211+room.st.done*44521)*1e6:0);
}
const stale=room=>!room.cb||room.ck!==roomKey(room);
function paintRoom(room,now){
  const vs=setup(room),b=room.biz;
  if(!room.cb)room.cb=sheet(RW,RH);
  E.used=false;
  g=room.cb.x;CUR=vs;b.back(room);CUR=null;
  if(b.mid){if(!room.cm)room.cm=sheet(RW,RH);g=room.cm.x;g.clearRect(0,0,RW,RH);CUR=vs;b.mid(room);CUR=null}
  room.anim=E.used;room.ck=roomKey(room);room.ct=now;done();
}
const dropRoom=room=>{room.cb=room.cm=null;room.ck=null};

/* people: one sprite each, 32 units square with the feet at (8,31); FR says which drawing of a pose tk is on */
const fr=(k,n)=>t=>Math.floor(t*k)%n;
const FR={walk:fr(7,4),run:fr(12,4),ride:fr(10,4),dance:fr(4,4),type:fr(6,2),work:fr(3,2),browse:fr(.8,2),box:fr(5,2),paint:fr(2,4),
  eat:t=>Math.floor(t*.6)%3?1:0,drink:t=>Math.floor(t*.6)%3?1:0,lift:fr(1.1,2),stretch:fr(.45,2)};
const SPARE=[];
function stamp(o,x,fy,dir,pose,tk,L,umb){
  const f=FR[pose],k=pose+(f?f(tk):'')+(umb||'');
  let c=o.spr;if(!c){c=o.spr=SPARE.pop()||sheet(32,32);o.sk=null}
  if(o.sk!==k||o.sl!==L){const to=g;g=c.x;g.clearRect(0,0,32,32);person(8,31,1,pose,tk,L,umb);g=to;o.sk=k;o.sl=L}
  x=Math.round(x*2)/2;
  if(dir>0)g.drawImage(c,x-8,fy-31,32,32);
  else{g.save();g.translate(x+14,fy-31);g.scale(-1,1);g.drawImage(c,0,0,32,32);g.restore()}
}
/* give a person's sprite back when they leave */
const freeSprite=o=>{if(o.spr){SPARE.push(o.spr);o.spr=null;o.sk=null}};
/* someone on the pavement, into ctx */
function walker(ctx,p,x,fy,umb){g=ctx;stamp(p,x,fy,p.dir,'walk',p.tk,p.look,umb)}

function drawAgent(a){
  const s=a.state==='at';let pose=s?a.spot.pose:'walk',fy=FY+(s&&a.spot.y||0);
  if(SPINR&&s&&RIDES[pose]){pose='ride';fy=FY-3}
  if(pose==='sleep'){person(a.x,fy,a.dir,pose,a.tk,a.look);return}
  if(!a.behind){R(fl(a.x)-.5,fy-.5,7,1,'rgba(0,0,0,.2)');R(fl(a.x)+.5,fy+.5,5,.5,'rgba(0,0,0,.14)')}
  stamp(a,a.x,fy,a.dir,pose,a.tk,a.look,null);
}
function drawRoom(ctx,room){
  const b=room.biz,vs=setup(room);
  g=ctx;g.save();g.translate(room.x,room.y);g.beginPath();g.rect(0,0,RW,RH);g.clip();
  if(MIR){g.translate(RW,0);g.scale(-1,1)}
  g.drawImage(room.cb,0,0,RW,RH);
  for(const a of room.agents)if(a.behind)drawAgent(a);
  if(b.mid&&room.cm)g.drawImage(room.cm,0,0,RW,RH);   /* a room just let to someone new may wait a frame for its picture */
  for(const a of room.agents)if(!a.behind)drawAgent(a);
  R(0,0,RW,1.5,'rgba(0,0,0,.22)');R(0,1.5,RW,1,'rgba(0,0,0,.1)');R(0,0,1,RH,'rgba(0,0,0,.16)');R(RW-.5,0,.5,RH,'rgba(0,0,0,.12)');
  const tn=(vs&&vs.tint)||b.tint;
  if(room.lit){if(tn)R(0,0,RW,RH,tn);else if(env.day<.7)R(0,0,RW,RH,`rgba(255,180,80,${.09*(1-env.day)})`)}
  else R(0,0,RW,RH,`rgba(7,10,28,${.22+.6*(1-env.day)})`);
  CUR=vs;if(b.glow)b.glow(room);CUR=null;
  /* glass: slanted reflections, stronger by day */
  g.globalAlpha=.025+.045*env.rawDay;g.drawImage(GLASS,0,0,RW,RH);g.globalAlpha=1;
  if(env.rain>.2)for(let i=0;i<16;i++){const p=(hash(i+room.i*7)+E.t*(.05+hash(i*3)*.12))%1;R(fl(hash(i*5+room.i)*RW),fl(p*RH),.5,1.5+hash(i)*2,`rgba(210,228,255,${.35*env.rain})`)}
  if(env.flash>.05&&!room.lit)R(0,0,RW,RH,`rgba(220,230,255,${env.flash*.25})`);
  done();g.restore();
}

export {setG,R,SH,SH2,HL,HL2,disc,text,toHex,dark,light,sheet,mkLook,person,at,BIZ,TYPES,DEFAULT,VERB,PAINTS,vspec,vname,vswatch,isSpin,RIDES,
  stale,paintRoom,dropRoom,drawRoom,walker,freeSprite};
