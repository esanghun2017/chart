/* 차트 코치 engine: reads live weekly, daily and current prices from the public price sheet and builds weekly bars.
   Same method as tools/build.py. Public market prices only. */
(()=>{
"use strict";
const SHEET="1mP8AxzshboBGkwrdUWOzBJtaHJd2HW9_e9v12g5WLQQ",TAB="Chart";
const NAMES={AEM:"Agnico Eagle",AMZN:"Amazon",ATRL:"AtkinsRéalis",CNQ:"Canadian Natural",CNR:"CN Rail",COST:"Costco",ENB:"Enbridge",GOOGL:"Alphabet",JNJ:"Johnson & Johnson",JPM:"JPMorgan Chase",LIN:"Linde",LLY:"Eli Lilly",MSFT:"Microsoft",NVDA:"NVIDIA",RY:"Royal Bank",TRI:"Thomson Reuters",TSLA:"Tesla",V:"Visa",WPM:"Wheaton Precious Metals"};
const p2=n=>String(n).padStart(2,"0"),iso=d=>d.toISOString().slice(0,10),utc=s=>new Date(s+"T00:00:00Z"),plus=(d,n)=>new Date(+d+n*864e5);
const monday=s=>{const d=utc(s);return iso(plus(d,-((d.getUTCDay()+6)%7)))};
/* any date form the sheet gives: 2026-12-29 15:31, Date(2026,11,29,...), 12/29/2026 16:00:00 */
const day=v=>{const s=String(v??"");let m;
  if(m=s.match(/^(20\d\d)-(\d\d)-(\d\d)/))return m[0];
  if(m=s.match(/^Date\((\d+),(\d+),(\d+)/))return `${m[1]}-${p2(+m[2]+1)}-${p2(m[3])}`;
  if(m=s.match(/^(\d{1,2})\/(\d{1,2})\/(20\d\d)/))return `${m[3]}-${p2(m[1])}-${p2(m[2])}`;
  return ""};
const num=v=>typeof v=="number"?v:v==null||v===""?null:(x=>isFinite(x)?x:null)(+String(v).replace(/,/g,""));
/* weekends and the holidays when New York and Toronto are both closed */
function closed(d){
  const w=d.getUTCDay();if(w==0||w==6)return true;
  const y=d.getUTCFullYear(),M=d.getUTCMonth()+1,D=d.getUTCDate(),q=Math.floor;
  const a=y%19,b=q(y/100),c=y%100,e=q(b/4),f=b%4,g=q((8*b+13)/25),h=(19*a+b-e-g+15)%30,i=q(c/4),k=c%4,l=(32+2*f+2*i-h-k)%7,m=q((a+11*h+22*l)/451),t=h+l-7*m+114;
  if(iso(d)===iso(plus(new Date(Date.UTC(y,q(t/31)-1,t%31+1)),-2)))return true;
  if(w==1&&((M==2&&q((D-1)/7)==2)||(M==9&&D<=7)))return true;
  if((M==1&&D==1)||(M==12&&D==25))return true;
  return w==1&&((M==1&&D==2)||(M==12&&D==26));
}
const ny=t=>{const o={};for(const x of new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(t))o[x.type]=x.value;return {d:`${o.year}-${o.month}-${o.day}`,m:+o.hour*60+ +o.minute}};
/* V = rows of 23 cells: weekly, blank, daily, blank, live. old = last good data, used for a stock that fails a check */
function build(V,o={}){
  const now=o.now||new Date(),N=ny(now),today=N.d,W=new Map(),Dd=new Map(),L=new Map();
  const put=(m,x,c)=>{const t=String(x[c]??""),d=day(x[c+1]),v=[2,3,4,5,6].map(i=>num(x[c+i]));if(t.includes(":")&&d&&v.slice(0,4).every(q=>q)){if(!m.has(t))m.set(t,{});m.get(t)[d]=v}};
  for(const x of V){put(W,x,0);put(Dd,x,8);put(L,x,16)}
  if(!W.size)throw new Error("empty");
  const keep=Object.fromEntries(((o.old&&o.old.stocks)||[]).map(s=>[s.t,s])),stocks=[],bad=[];
  for(const [t,wk] of W){
    const sym=t.split(":")[1],days={...(Dd.get(t)||{})},lv=L.get(t)||{};
    for(const d in lv)if(d<=today&&!(d in days))days[d]=[...lv[d].slice(0,4),null];
    let bars=Object.keys(wk).sort().map(d=>[d,...wk[d]]),end=bars.map(b=>monday(b[0])).sort().pop();
    const add=new Map();for(const d of Object.keys(days).sort()){const m=monday(d);if(m>end){if(!add.has(m))add.set(m,[]);add.get(m).push([d,days[d]])}}
    for(const ds of add.values())bars.push([ds[ds.length-1][0],ds[0][1][0],Math.max(...ds.map(x=>x[1][1])),Math.min(...ds.map(x=>x[1][2])),ds[ds.length-1][1][3],ds.reduce((a,x)=>a+(x[1][4]||0),0)]);
    const r=x=>Math.round(x*100)/100;
    bars=bars.map(b=>[b[0],r(b[1]),r(b[2]),r(b[3]),r(b[4]),r((b[5]||0)/1e6)]).slice(-144);
    const ok=bars.length>=45&&bars.every((b,i)=>b[3]<=Math.min(b[1],b[4])+.011&&b[2]>=Math.max(b[1],b[4])-.011&&(!i||Math.abs(b[4]/bars[i-1][4]-1)<.45));
    if(ok)stocks.push({t:sym,n:NAMES[sym]||sym,c:t.startsWith("TSE:")?"CA$":"US$",w:bars});
    else{bad.push(sym);if(keep[sym])stocks.push(keep[sym])}
  }
  if(!stocks.length)throw new Error("empty");
  stocks.sort((a,b)=>a.t<b.t?-1:1);
  const asOf=stocks.map(s=>s.w[s.w.length-1][0]).sort().pop();
  let next=plus(utc(asOf),1);while(closed(next))next=plus(next,1);next=iso(next);
  const open=asOf===today&&N.m<965;                       /* 4:05 pm New York: the day's close is in */
  return {asOf,next,open,part:open||monday(next)===monday(asOf),at:+now,bad,stocks};
}
let n=0;
/* the sheet answers with a small script, so no key is needed */
function sheet(){return new Promise((res,rej)=>{
  const cb="__ccl"+(++n),s=document.createElement("script"),done=()=>{clearTimeout(t);s.remove();window[cb]=()=>{}},t=setTimeout(()=>{done();rej(new Error("timeout"))},25000);
  window[cb]=r=>{done();r&&r.table?res(r.table.rows.map(x=>(x.c||[]).map(c=>c?c.v:null))):rej(new Error("sheet"))};
  s.onerror=()=>{done();rej(new Error("network"))};
  s.src=`https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:json;responseHandler:${cb}&sheet=${TAB}&headers=0&t=${Date.now()}`;document.head.appendChild(s)})}
window.CCL={SHEET,TAB,build,sheet,load:async old=>build(await sheet(),{old})};
})();
