// Building: Building Simulator (building-simulator.leo.gd) made for this panel. A building seen
// through its windows: twenty-six kinds of tenant, each with six versions, people who keep their
// hours, a sky, weather and a street. The original is one page for a desk: the picture on the left,
// an instrument panel on the right, a mouse. Here the picture is the whole square (three windows
// wide, four floors high, the original's twelve units restacked), and one finger does the rest:
//   tap a window        the view closes in on that unit, with who is in and what they are doing underneath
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
import {HOLD_MS,TAP_SLOP} from '../lib/nav.js';
import {rooms,ALL,homeType,setVar,setType,restore,resyncAll} from './sim.js';
import {W,VH,FSTY,layout,settle,step,frame,cam,camTo,maxCam,reveal,restY,inView,roomAt,size} from './scene.js';

const ZOOM=3,UX=48,UY=48;      /* looking into a unit: three times the size, its window at (48,48) on the panel */
const TOUR_IDLE=40000,TOUR_STAY=10000;
const t12=m=>{const h=m/60|0;return (h%12||12)+':'+String(m%60).padStart(2,'0')+(h<12?' AM':' PM')};
/* the original's pixel arrow */
/* The two icons, drawn on the same 7 x 7 grid at 4 px a square: the same size on the panel. */
const CROSS='<svg viewBox="0 0 7 7" width="28" height="28" shape-rendering="crispEdges" aria-hidden="true"><path d="M1 1h1v1H1zM5 1h1v1H5zM2 2h1v1H2zM4 2h1v1H4zM3 3h1v1H3zM2 4h1v1H2zM4 4h1v1H4zM1 5h1v1H1zM5 5h1v1H5z"/></svg>';
const ARROW='<svg viewBox="0 0 7 7" width="28" height="28" shape-rendering="crispEdges" aria-hidden="true"><path d="M2 1h1v1H2zM1 2h1v1H1zM0 3h7v1H0zM1 4h1v1H1zM2 5h1v1H2z"/></svg>';

export default {
  id:'building',
  name:'Building Simulator',
  color:'#ffd75e',

  mount(root,os){
    root.innerHTML=`<div class="bs is-building">
      <div class="bs-stage"><canvas class="bs-cv" width="${W*2}" height="${VH*2}"></canvas></div>
      <p class="bs-hint" data-f="hint"></p>
      <section class="bs-unit">
        <b class="bs-name" data-f="name"></b>
        <p class="bs-dim" data-f="kind"></p>
        <p class="bs-fact" data-f="open"></p>
        <p class="bs-fact" data-f="pop"></p>
        <div class="bs-bar"><button data-b="back" aria-label="Close">${CROSS}</button><button data-b="tenant">Tenant</button><button data-b="version">Version</button><button data-b="light"></button></div>
      </section>
      <section class="bs-desk">
        <div class="bs-panel" data-on="time">
          <div class="bs-tab" data-tab="time">
            <div class="bs-when"><b class="bs-clock" data-f="clock"></b><div class="bs-sl bs-t24" data-s="time"><i></i></div></div>
            <div class="bs-seg" data-g="speed"></div>
            <div class="bs-seg" data-g="day"></div>
          </div>
          <div class="bs-tab" data-tab="weather"><div class="bs-grid" data-g="weather"></div></div>
          <div class="bs-tab" data-tab="building">
            <div class="bs-line"><p class="bs-dim">Floors</p><div class="bs-seg" data-g="floors"></div></div>
            <div class="bs-line"><p class="bs-dim">Per floor</p><div class="bs-seg" data-g="cols"></div></div>
            <div class="bs-seg"><button data-b="shuffle">Shuffle tenants</button></div>
          </div>
          <div class="bs-tab" data-tab="style"><div class="bs-grid" data-g="style"></div></div>
        </div>
        <div class="bs-seg bs-tabs" data-g="tabs"></div>
      </section>
      <section class="bs-pick"><div class="bs-four" data-g="biz"></div></section>
    </div>`;
    const wrap=root.firstChild,q=s=>wrap.querySelector(s),F={};
    for(const el of wrap.querySelectorAll('[data-f]'))F[el.dataset.f]=el;
    const put=(k,t)=>{const el=F[k];if(el._t!==t){el._t=t;el.textContent=t}};
    const stage=q('.bs-stage'),cv=q('.bs-cv'),ctx=cv.getContext('2d');
    ctx.imageSmoothingEnabled=false;

    /* ---------- what was kept from last time ---------- */
    const saved=os.store.get('state',null);
    let rows0=4,cols0=2;
    if(saved){
      if(WX[saved.weather])S.weather=saved.weather;if(FSTY[saved.style])S.style=saved.style;
      if([0,1,10,60].includes(saved.speed))S.speed=saved.speed;
      if(typeof saved.weekend==='boolean')S.weekend=saved.weekend;
      if(saved.floors>=1&&saved.floors<=4)rows0=saved.floors|0;if(saved.cols===2||saved.cols===3)cols0=saved.cols;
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
      /* back from a unit: marked, so its panel fades out as the picture zooms out (app.css) */
      const fromUnit=view==='building'&&/is-unit|from-unit/.test(wrap.className);
      wrap.className='bs is-'+view+(fromUnit?' from-unit':'')+(picking?' is-pick':'')+(touring?' is-tour':'')+(hinting?' is-hint':'');
      const r=S.sel;
      cv.style.transform=view==='unit'&&r?`translate(${UX-ZOOM*r.x*2}px,${UY-ZOOM*(r.y-restY())*2}px) scale(${ZOOM})`:view==='desk'?'translate(343px,17px) scale(.5)':'';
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
    seg('floors',[[1,'1'],[2,'2'],[3,'3'],[4,'4']],()=>size().rows,v=>{if(v!==size().rows){layout(v,size().cols);repaint()}});
    seg('cols',[[2,'2'],[3,'3']],()=>size().cols,v=>layout(size().rows,v));
    seg('style',Object.keys(FSTY).map(k=>[k,FSTY[k].name]),()=>S.style,v=>{S.style=v;layout()});
    seg('tabs',[['time','Time'],['weather','Weather'],['building','Building'],['style','Style']],()=>q('.bs-panel').dataset.on,v=>{q('.bs-panel').dataset.on=v});
    seg('biz',TYPES.map(k=>[k,BIZ[k].name]),()=>S.sel&&S.sel.type,v=>{const r=S.sel;if(r&&r.type!==v){setType(r,v);setVar(r,Math.random()*NV|0)}picking=false;look()});
    /* the way out without choosing: bottom left, where Back is in the other views */
    {const g=q('[data-g="biz"]'),b=document.createElement('button');b.innerHTML=ARROW;b.dataset.b='pickback';b.setAttribute('aria-label','Back');tap(b,()=>{picking=false;look()});g.insertBefore(b,g.children[(Math.ceil((TYPES.length+1)/4)-1)*4]||null)}
    const B=n=>q(`[data-b="${n}"]`);
    /* The buttons in a box's four corners are rounded to sit inside its outline (app.css): mark them. */
    for(const el of wrap.querySelectorAll('.bs-seg,.bs-grid,.bs-bar,.bs-four')){
      const n=el.children.length,cols=el.classList.contains('bs-tabs')?1:el.classList.contains('bs-grid')?3:el.classList.contains('bs-four')?4:n;
      if(!n)continue;
      el.children[0].classList.add('c-tl');el.children[Math.min(cols,n)-1].classList.add('c-tr');
      el.children[Math.floor((n-1)/cols)*cols].classList.add('c-bl');if(n%cols===0)el.children[n-1].classList.add('c-br');
    }
    tap(B('back'),toBuilding);
    tap(B('tenant'),()=>{if(S.sel){picking=true;look();repaint()}});
    tap(B('version'),()=>{const r=S.sel;if(r){setVar(r,(r.v+1)%NV);repaint();save()}});
    tap(B('light'),()=>{const r=S.sel;if(r){r.mode={auto:'on',on:'off',off:'auto'}[r.mode];repaint();save()}});
    tap(B('shuffle'),()=>{rooms.forEach(r=>{setType(r,pick(TYPES.filter(t=>t!=='vacant'||Math.random()<.3)));setVar(r,Math.random()*NV|0)});repaint();save()});
    paints.push(()=>{const r=S.sel;if(!r)return;B('light').textContent='Light';
      const n=rname(r);put('name',n);F.name.classList.toggle('is-long',n.length>27);put('kind',r.biz.name+(r.v?' / '+vname(r):''))});

    /* ---------- readouts ---------- */
    /* a business says when it next opens or shuts; a home or an office has no hours to give */
    const hm=v=>t12(Math.round((((v%24)+24)%24)*60)%1440);
    const openOf=r=>{const o=r.biz.open;return o?(inSpan(hour(),o[0],o[1])?'Open until '+hm(o[1]):'Closed until '+hm(o[0])):''};
    const actOf=r=>{const c={},sp=isSpin(r);for(const a of r.agents){const p=a.state==='at'?a.spot.pose:'walk',v=sp&&RIDES[p]?'Cycling':VERB[p]||'Standing';c[v]=(c[v]||0)+1}
      const ks=Object.keys(c),still=ks.filter(k=>k!=='Walking');return (still.length?still:ks).sort((a,b)=>c[b]-c[a]||(a<b?-1:1))[0]};
    function status(){
      const r=S.sel;
      if(view==='desk'){
        put('clock',t12(S.t|0));timeShow();
      }else if(r){
        const n=r.agents.length;
        put('open',openOf(r));put('pop',n?n+(n>1?' people / ':' person / ')+actOf(r):'Nobody in');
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
      /* a long press on the building brings up its controls (held as long as in every app: lib/nav.js) */
      if(view==='building'&&!woke){const t=touch;t.hold=setTimeout(()=>{if(touch===t&&!t.drag){t.spent=true;openDesk()}},HOLD_MS)}
    });
    stage.addEventListener('pointermove',e=>{
      if(!touch||e.pointerId!==touch.id||view==='unit')return;
      const dy=e.clientY-touch.y;
      if(Math.hypot(e.clientX-touch.x,dy)>TAP_SLOP*os.scale())clearTimeout(touch.hold);
      if(!touch.drag&&Math.abs(dy)>10*os.scale()&&maxCam()>0)touch.drag=true;
      if(touch.drag)camTo(touch.cam+dy/cv.getBoundingClientRect().height*VH);
    });
    const lift=(e,cancelled)=>{
      if(!touch||e.pointerId!==touch.id)return;
      const was=touch;touch=null;clearTimeout(was.hold);
      if(cancelled||was.drag||was.spent||Math.hypot(e.clientX-was.x,e.clientY-was.y)>12*os.scale())return;
      if(view!=='building'){toBuilding();return}
      const b=cv.getBoundingClientRect(),r=roomAt((e.clientX-b.left)/b.width*W,(e.clientY-b.top)/b.height*VH);
      if(r)enterUnit(r);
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
        /* one thing at a time, and only until it has been done once */
      },
      hide(){
        cancelAnimationFrame(raf);raf=0;clearTimeout(hintT);hinting=false;
        if(touring||picking)toBuilding();else{look();draw(0)}
        save();
      },
    };
  },
};
