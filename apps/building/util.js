// Building Simulator: small maths and colour helpers shared by every part.
export const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
export const lerp=(a,b,t)=>a+(b-a)*t;
export const sstep=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
export const bump=(h,c,w)=>Math.exp(-(((h-c)/w)**2));
export const hash=n=>{const s=Math.sin(n*127.1+311.7)*43758.5453;return s-Math.floor(s)};
export const rnd=(a,b)=>a+Math.random()*(b-a);
export const pick=a=>a[Math.random()*a.length|0];
export const hex=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
export const mix=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
export const css=(c,a=1)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
/* Coordinates are in "units"; everything is drawn at two device pixels per unit, so .5 is one fine pixel. */
export const fl=v=>Math.floor(v*2)/2;
export const inSpan=(h,a,b)=>a<=b?(h>=a&&h<b):(h>=a||h<b);
