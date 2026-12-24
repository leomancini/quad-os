// Building: Building Simulator (building-simulator.leo.gd) made for this panel. A building seen
// through its windows: twenty-six kinds of tenant, each with six versions, people who keep their
// hours, a sky, weather and a street. The original is one page for a desk: the picture on the left,
// an instrument panel on the right, a mouse. Here the picture is the whole square (three windows
// wide, four floors high, the original's twelve units restacked), and one finger does the rest:
//   tap a window        the view closes in on that unit, with what is going on in it underneath
//   tap anywhere else   the picture steps back to half size and the instrument panel comes up
//   drag up and down    a taller building scrolls
// Left alone it tours its own units, as the original's kiosk mode does.
// The parts: state.js (what everything reads), art.js (rooms, people, furniture), names.js, sim.js
// (who is where), scene.js (facade, sky, street, the frame). Nothing here reaches the network: the
// original's live weather is left out.
import {clamp,pick,inSpan} from './util.js';
import {RW,RH,NV,S,WX,hour} from './state.js';
import {BIZ,TYPES,VERB,vname,isSpin,RIDES} from './art.js';
import {rname} from './names.js';
import {rooms,ALL,homeType,setVar,setType,restore,resyncAll} from './sim.js';
import {W,VH,FSTY,layout,settle,step,frame,cam,camTo,maxCam,reveal,restY,inView,roomAt,size} from './scene.js';

const ZOOM=3,UX=48,UY=48;      /* looking into a unit: three times the size, its window at (48,48) on the panel */
const TOUR_IDLE=40000,TOUR_STAY=10000;
const PHASE=[[5,'night'],[7,'dawn'],[11.5,'morning'],[13.5,'midday'],[17.5,'afternoon'],[19.8,'dusk'],[23,'evening'],[24.1,'night']];
const t12=m=>{const h=m/60|0;return (h%12||12)+':'+String(m%60).padStart(2,'0')+(h<12?' AM':' PM')};
const two=n=>String(n).padStart(2,'0');
/* the original's pixel arrow */
const ARROW='<svg viewBox="0 0 9 7" width="18" height="14" shape-rendering="crispEdges" aria-hidden="true"><path d="M3 0h1v1H3zM2 1h1v1H2zM1 2h1v1H1zM0 3h9v1H0zM1 4h1v1H1zM2 5h1v1H2zM3 6h1v1H3z"/></svg>';

export default {
  id:'building',
  name:'Building',
  color:'#ffd75e',

  mount(root,os){
    root.innerHTML=`<div class="bs is-building">
      <div class="bs-stage"><canvas class="bs-cv" width="${W*2}" height="${VH*2}"></canvas></div>
      <div class="bs-hint"><b>Tap a window to look inside</b><span>Tap anywhere else for the controls</span></div>
      <section class="bs-unit">
        <p class="bs-label"><span data-f="key"></span><i></i><b data-f="time"></b></p>
        <b class="bs-name" data-f="name"></b>
        <div class="bs-cols">
          <dl class="bs-rows"><dt>Type</dt><dd data-f="kind"></dd><dt>Style</dt><dd data-f="style"></dd><dt>Status</dt><dd data-f="open"></dd><dt>Hours</dt><dd data-f="hours"></dd></dl>
          <dl class="bs-rows"><dt>People</dt><dd data-f="pop"></dd><dt>Activity</dt><dd data-f="act"></dd><dt>Lights</dt><dd data-f="lit"></dd></dl>
        </div>
        <div class="bs-bar"><button data-b="back">${ARROW}Back</button><button data-b="tenant">Tenant</button><button data-b="version"></button><button data-b="light"></button></div>
      </section>
      <section class="bs-desk">
        <div class="bs-side bs-left"><p class="bs-dim">Time</p><b class="bs-clock" data-f="clock"></b><p data-f="day"></p><p class="bs-dim" data-f="phase"></p></div>
        <dl class="bs-side bs-right bs-rows"><dt>Pop</dt><dd data-f="tpop"></dd><dt>Lit</dt><dd data-f="tlit"></dd><dt>Floors</dt><dd data-f="tfloors"></dd><dt>Units</dt><dd data-f="tunits"></dd></dl>
        <div class="bs-panel" data-on="time">
          <div class="bs-tab" data-tab="time">
            <div class="bs-sl bs-t24" data-s="time"><i></i></div>
            <div class="bs-seg" data-g="speed"></div>
            <div class="bs-seg" data-g="day"></div>
          </div>
          <div class="bs-tab" data-tab="weather"><div class="bs-grid" data-g="weather"></div></div>
          <div class="bs-tab" data-tab="building">
            <div class="bs-line"><p class="bs-dim">Floors <b data-f="floors"></b></p><div class="bs-sl bs-t11" data-s="floors"><i></i></div></div>
            <div class="bs-line"><p class="bs-dim">Per floor</p><div class="bs-seg" data-g="cols"></div><p class="bs-dim bs-gap">Tour</p><div class="bs-seg" data-g="tour"></div></div>
            <div class="bs-seg"><button data-b="shuffle">Shuffle tenants</button><button data-b="reset">Reset tenants</button></div>
          </div>
          <div class="bs-tab" data-tab="style"><div class="bs-grid" data-g="style"></div></div>
          <div class="bs-bar" data-g="tabs"></div>
        </div>
      </section>
      <section class="bs-pick">
        <p class="bs-label"><span>Tenant</span><i></i><b data-f="pkey"></b></p>
        <div class="bs-grid bs-four" data-g="biz"></div>
        <p class="bs-dim bs-foot">Tap the selected tenant again for its next version</p>
      </section>
    </div>`;
    const wrap=root.firstChild,q=s=>wrap.querySelector(s),F={};
    for(const el of wrap.querySelectorAll('[data-f]'))F[el.dataset.f]=el;
    const put=(k,t)=>{const el=F[k];if(el._t!==t){el._t=t;el.textContent=t}};
    const stage=q('.bs-stage'),cv=q('.bs-cv'),ctx=cv.getContext('2d');
    ctx.imageSmoothingEnabled=false;

    /* ---------- what was kept from last time ---------- */
    const saved=os.store.get('state',null);
    let rows0=4,cols0=3;
    if(saved){
      if(WX[saved.weather])S.weather=saved.weather;if(FSTY[saved.style])S.style=saved.style;
      if([0,1,10,60].includes(saved.speed))S.speed=saved.speed;
      if(typeof saved.weekend==='boolean')S.weekend=saved.weekend;if(typeof saved.tour==='boolean')S.tour=saved.tour;
      if(saved.floors>=1&&saved.floors<=12)rows0=saved.floors|0;if(saved.cols===2||saved.cols===3)cols0=saved.cols;
      restore(saved);
    }
    const save=()=>{const all=Object.values(ALL),by=f=>Object.fromEntries(all.map(r=>[r.key,f(r)])),z=size();
      os.store.set('state',{floors:z.rows,cols:z.cols,types:by(r=>r.type),modes:by(r=>r.mode),vars:by(r=>r.v),names:by(r=>r.ns),weather:S.weather,style:S.style,weekend:S.weekend,speed:S.speed,tour:S.tour})};
    const seen=os.store.get('seen',{});

    /* ---------- views ---------- */
    let view='building',picking=false,touring=false,hinting=false,cropAt=0,idle=0,tourNext=0,tourEnd=0;
    const paints=[];
    const repaint=()=>{for(const p of paints)p();status()};
    function look(){
      wrap.className='bs is-'+view+(picking?' is-pick':'')+(touring?' is-tour':'')+(hinting?' is-hint':'');
      const r=S.sel;
      cv.style.transform=view==='unit'&&r?`translate(${UX-ZOOM*r.x*2}px,${UY-ZOOM*(r.y-restY())*2}px) scale(${ZOOM})`:view==='desk'?'translate(180px,0px) scale(.5)':'';
    }
    /* once the view has closed in on a unit, only the part of the world still in sight is drawn */
    const crop=()=>{const r=S.sel;return view==='unit'&&r&&performance.now()>=cropAt?{x:r.x-8,y:r.y-8,w:120,h:72}:null};
    const draw=dt=>frame(ctx,dt,crop());
    function enterUnit(r,tour){
      S.sel=r;touring=!!tour;if(!inView(r))reveal(r);
      view='unit';cropAt=performance.now()+560;look();repaint();
      if(!tour&&!seen.unit){seen.unit=1;os.store.set('seen',seen)}
    }
    function toBuilding(){
      S.sel=null;touring=false;picking=false;view='building';look();draw(0);
      tourNext=performance.now()+18000+Math.random()*12000;
    }
    function openDesk(){view='desk';look();repaint();if(!seen.desk){seen.desk=1;os.store.set('seen',seen)}}

    /* ---------- controls ---------- */
    /* fn when el is tapped: on release, as the shell does (a click can go missing after a swipe) */
    function tap(el,fn){
      let d=null;const up=()=>{d=null;el.classList.remove('is-down')};
      el.addEventListener('pointerdown',e=>{d={x:e.clientX,y:e.clientY};el.classList.add('is-down')});
      el.addEventListener('pointerup',e=>{const ok=d&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<30*os.scale();up();if(ok)fn(e)});
      el.addEventListener('pointercancel',up);el.addEventListener('pointerleave',up);
    }
    /* a row or grid of buttons, one of them pressed */
    function seg(name,opts,get,set){
      const el=q(`[data-g="${name}"]`);
      for(const[v,label]of opts){const b=document.createElement('button');b.innerHTML=label;b._v=v;tap(b,()=>{set(v);repaint();save()});el.append(b)}
      paints.push(()=>{for(const b of el.children)b.setAttribute('aria-pressed',String(get()===b._v))});
    }
    /* a slider: the finger anywhere along it sets it */
    function slider(name,min,max,get,set){
      const el=q(`[data-s="${name}"]`);let id=null;
      const at=e=>{const b=el.getBoundingClientRect();set(Math.round(min+clamp((e.clientX-b.left)/b.width)*(max-min)))};
      el.addEventListener('pointerdown',e=>{if(id!==null)return;id=e.pointerId;try{el.setPointerCapture(id)}catch{}at(e)});
      el.addEventListener('pointermove',e=>{if(e.pointerId===id)at(e)});
      const up=e=>{if(e.pointerId===id){id=null;save()}};
      el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
      const show=()=>{const p=((get()-min)/(max-min)).toFixed(4);if(el._p!==p){el._p=p;el.style.setProperty('--p',p)}};
      paints.push(show);return show;
    }
    const timeShow=slider('time',0,1439,()=>S.t|0,v=>{S.t=v;resyncAll();status()});
    seg('speed',[[0,'Pause'],[1,'Slow'],[10,'Normal'],[60,'Fast']],()=>S.speed,v=>S.speed=v);
    seg('day',[[false,'Weekday'],[true,'Weekend']],()=>S.weekend,v=>{S.weekend=v;resyncAll()});
    seg('weather',Object.keys(WX).map(k=>[k,WX[k].label]),()=>S.weather,v=>S.weather=v);
    slider('floors',1,12,()=>size().rows,v=>{if(v!==size().rows){layout(v,size().cols);repaint()}});
    seg('cols',[[2,'2'],[3,'3']],()=>size().cols,v=>layout(size().rows,v));
    seg('tour',[[false,'Off'],[true,'On']],()=>S.tour,v=>S.tour=v);
    seg('style',Object.keys(FSTY).map(k=>[k,FSTY[k].name]),()=>S.style,v=>{S.style=v;layout()});
    seg('tabs',[['back',ARROW+'Back'],['time','Time'],['weather','Weather'],['building','Building'],['style','Style']],()=>q('.bs-panel').dataset.on,v=>{if(v==='back')toBuilding();else q('.bs-panel').dataset.on=v});
    seg('biz',TYPES.map(k=>[k,BIZ[k].name]),()=>S.sel&&S.sel.type,v=>{const r=S.sel;if(!r)return;if(r.type===v)setVar(r,(r.v+1)%NV);else{setType(r,v);setVar(r,Math.random()*NV|0)}picking=false;look()});
    const B=n=>q(`[data-b="${n}"]`);
    tap(B('back'),toBuilding);
    tap(B('tenant'),()=>{if(S.sel){picking=true;look();repaint()}});
    tap(B('version'),()=>{const r=S.sel;if(r){setVar(r,(r.v+1)%NV);repaint();save()}});
    tap(B('light'),()=>{const r=S.sel;if(r){r.mode={auto:'on',on:'off',off:'auto'}[r.mode];repaint();save()}});
    tap(B('shuffle'),()=>{rooms.forEach(r=>{setType(r,pick(TYPES.filter(t=>t!=='vacant'||Math.random()<.3)));setVar(r,Math.random()*NV|0)});repaint();save()});
    tap(B('reset'),()=>{rooms.forEach(r=>{r.mode='auto';setType(r,homeType(r.f,r.c));setVar(r,0)});repaint();save()});
    paints.push(()=>{const r=S.sel;if(!r)return;B('version').textContent='Version '+(r.v+1)+'/'+NV;B('light').textContent='Light '+r.mode;
      put('key','Unit '+r.key);put('pkey','Unit '+r.key);{const n=rname(r);put('name',n);F.name.classList.toggle('is-long',n.length>27)}put('kind',r.biz.name);put('style',r.v?vname(r):'Standard')});
    paints.push(()=>{const z=size();put('floors',two(z.rows));put('tfloors',two(z.rows));put('tunits',two(z.rows*z.cols))});

    /* ---------- readouts ---------- */
    const openOf=r=>{const b=r.biz;return b.open?(inSpan(hour(),b.open[0],b.open[1])?'Open':'Closed'):r.type==='vacant'?'Unlet':'Private'};
    const actOf=r=>{const c={},sp=isSpin(r);for(const a of r.agents){const p=a.state==='at'?a.spot.pose:'walk',v=sp&&RIDES[p]?'Cycling':VERB[p]||'Standing';c[v]=(c[v]||0)+1}
      const ks=Object.keys(c),still=ks.filter(k=>k!=='Walking');return r.agents.length?(still.length?still:ks).sort((a,b)=>c[b]-c[a]||(a<b?-1:1))[0]:'Empty'};
    function status(){
      const m=S.t|0,r=S.sel,clock=t12(m),ph=PHASE.find(p=>m/60<p[0])[1],day=S.weekend?'Weekend':'Weekday';
      if(view==='desk'){
        put('clock',clock);put('day',day);put('phase',ph);timeShow();
        put('tpop',two(rooms.reduce((a,x)=>a+x.agents.length,0)));put('tlit',two(rooms.filter(x=>x.lit).length)+'/'+two(rooms.length));
      }else if(r){
        const b=r.biz,hm=v=>t12(Math.round((((v%24)+24)%24)*60)%1440);
        put('time',clock+' / '+day+' '+ph);
        put('open',openOf(r));put('hours',b.open?hm(b.open[0])+' - '+hm(b.open[1]):'-');
        put('pop',two(r.agents.length));put('act',actOf(r));put('lit',(r.lit?'On':'Off')+(r.mode==='auto'?' / auto':''));
      }
    }

    /* ---------- the finger on the picture ---------- */
    /* a touch during the tour only takes over: it is not also a tap */
    let touch=null,woke=false;
    wrap.addEventListener('pointerdown',()=>{idle=performance.now();woke=touring;if(touring){touring=false;look()}},true);
    stage.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||touch)return;
      try{stage.setPointerCapture(e.pointerId)}catch{}
      touch={id:e.pointerId,x:e.clientX,y:e.clientY,cam:cam(),drag:false,spent:woke};
    });
    stage.addEventListener('pointermove',e=>{
      if(!touch||e.pointerId!==touch.id||view==='unit')return;
      const dy=e.clientY-touch.y;
      if(!touch.drag&&Math.abs(dy)>10*os.scale()&&maxCam()>0)touch.drag=true;
      if(touch.drag)camTo(touch.cam+dy/cv.getBoundingClientRect().height*VH);
    });
    const lift=(e,cancelled)=>{
      if(!touch||e.pointerId!==touch.id)return;
      const was=touch;touch=null;
      if(cancelled||was.drag||was.spent||Math.hypot(e.clientX-was.x,e.clientY-was.y)>12*os.scale())return;
      if(view!=='building'){toBuilding();return}
      const b=cv.getBoundingClientRect(),r=roomAt((e.clientX-b.left)/b.width*W,(e.clientY-b.top)/b.height*VH);
      if(r)enterUnit(r);else openDesk();
    };
    stage.addEventListener('pointerup',e=>lift(e,false));
    stage.addEventListener('pointercancel',e=>lift(e,true));

    /* ---------- the loop: thirty frames a second, and only while the app is open ---------- */
    let raf=0,last=0,uiT=0,hintT=0;
    const stats={ms:0,max:0,n:0};
    function tick(now){
      raf=requestAnimationFrame(tick);
      const el=now-last;if(el<30)return;
      last=now;const dt=Math.min(.1,el/1000),t0=performance.now();
      S.t=(S.t+S.speed*dt)%1440;
      step(dt);
      /* left alone, look in on a unit with somebody in it, then step back, as the original's kiosk does */
      if(touring&&now>=tourEnd)toBuilding();
      else if(view==='building'&&S.tour&&!touch&&now-idle>TOUR_IDLE&&now>=tourNext){
        const o=rooms.filter(r=>r.agents.length);
        if(o.length){enterUnit(pick(o),true);tourEnd=now+TOUR_STAY}else tourNext=now+3000;
      }
      if(!picking)draw(dt);
      uiT-=dt;if(uiT<=0){uiT=.25;status()}
      const ms=performance.now()-t0;stats.ms+=(ms-stats.ms)*.05;stats.max=Math.max(stats.max*.995,ms);stats.n++;
    }

    layout(rows0,cols0);settle();look();repaint();step(0);draw(0);
    root.building={S,stats,get rooms(){return rooms},get view(){return view},enterUnit,toBuilding,openDesk,layout,repaint,resyncAll,get running(){return !!raf}};   /* for the console */

    return {
      show(){
        idle=last=performance.now();tourNext=0;cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);
        clearTimeout(hintT);
        if(!(seen.unit&&seen.desk)){hinting=true;look();hintT=setTimeout(()=>{hinting=false;look()},7000)}
      },
      hide(){
        cancelAnimationFrame(raf);raf=0;clearTimeout(hintT);hinting=false;
        if(touring||picking)toBuilding();else{look();draw(0)}
        save();
      },
    };
  },
};
