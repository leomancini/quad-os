// Building Simulator: the state every part reads. One room is RW x RH units behind a WALL-thick facade.
export const RW=104,RH=56,WALL=8,FY=55,DOORX=91,STREET=48;
/* Six versions per tenant: 0 is the original room; 1-5 are named concepts (BIZ[type].vars). */
export const NV=6;
const NOW=new Date();
/* t: minutes since midnight. speed: simulated minutes per second. sel: the unit being inspected. */
export const S={t:NOW.getHours()*60+NOW.getMinutes(),speed:10,weekend:NOW.getDay()%6===0,weather:'clear',style:'brick',tour:false,sel:null};
export const env={day:1,rawDay:1,over:0,cloud:.2,rain:0,snow:0,fog:0,cover:0,wet:0,flash:0,flow:1,nightA:0};
export const WX={
  clear:{label:'Clear',cloud:.2,over:0,rain:0,snow:0,fog:0,flow:1},
  cloudy:{label:'Cloudy',cloud:.7,over:.55,rain:0,snow:0,fog:0,flow:1},
  rain:{label:'Rain',cloud:.9,over:.75,rain:.55,snow:0,fog:0,flow:.8},
  storm:{label:'Storm',cloud:1,over:.93,rain:1,snow:0,fog:0,flow:.5},
  snow:{label:'Snow',cloud:.85,over:.7,rain:0,snow:1,fog:0,flow:.6},
  fog:{label:'Fog',cloud:.5,over:.6,rain:0,snow:0,fog:1,flow:.85}
};
export const hour=()=>S.t/60;
/* The animation clock. A room's furniture is drawn once into a picture and kept (art.js); reading the
   clock, the time of day or the daylight through E marks that picture as one that moves, so only those
   are drawn again, a few times a second. */
export const E={t:0,used:false,
  get T(){this.used=true;return this.t},
  get min(){this.used=true;return S.t},
  get day(){this.used=true;return env.day}};
