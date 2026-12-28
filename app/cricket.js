/* Gamify Cricket: the second game on this page. Its own look, its own data.
   Reads data/cricket.js (made by tournaments/gamify/engine.py) and plays the
   overs entered here on top of it (cricket-live.js). An over is entered on the
   match page and saved as a Ghost Academy entry, so its hours count there and
   it reaches every device the same way. */
"use strict";
(function(){
const q=s=>document.querySelector(s);
const e=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const FULL={AUS:"Australia",SA:"South Africa",NZ:"New Zealand",SL:"Sri Lanka",PAK:"Pakistan",ENG:"England",WI:"West Indies",IND:"India"};
const FLAG={AUS:"🇦🇺",SA:"🇿🇦",NZ:"🇳🇿",SL:"🇱🇰",PAK:"🇵🇰",ENG:"🏴󠁧󠁢󠁥󠁮󠁧󠁿",WI:"🌴",IND:"🇮🇳",BAN:"🇧🇩",AFG:"🇦🇫",IRE:"🇮🇪",ZIM:"🇿🇼",NED:"🇳🇱",SCO:"🏴󠁧󠁢󠁳󠁣󠁴󠁿",NEP:"🇳🇵",USA:"🇺🇸",UAE:"🇦🇪",KEN:"🇰🇪",CAN:"🇨🇦",NAM:"🇳🇦",OMA:"🇴🇲"};
const full=t=>FULL[t]||((D&&D.teams.find(x=>x.id===t))||{}).name||t||"To be decided",flag=t=>FLAG[t]||"🏏";
const STAGE={QF:"Quarter-final",SF:"Semi-final",Final:"Final",exhibition:"Exhibition",R16:"Round of 16"};
const sum=a=>a.reduce((x,y)=>x+y,0),f1=x=>x.toFixed(1),f2=x=>x.toFixed(2);
const day=s=>new Date(s+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short"});
const last=n=>String(n).trim().split(/\s+/).pop();
const how=m=>String(m.margin).replace(/^chasing \d+ with (\d+) over\(s\) to spare$/,(_,n)=>n==="0"?"off the last over":`with ${n} over${n==="1"?"":"s"} to spare`).replace(/^by 1 runs$/,"by 1 run");
const MENU=[["match","Play now","The match in progress: enter an over, scorecard, worm"],["fixtures","Tournament","The draw and every result"],["upcoming","Upcoming","One tournament a month: what is planned"],["players","Player stats","Career figures for everyone who has batted"],
  ["teams","Teams","World rankings, form and squads"],["records","Records","The record book"]];
let D=null,err="";
const S={scr:"match",sel:0,match:null,mp:0,player:null,pp:0,rival:null,sort:0,team:null,rec:0,fx:null,tp:0};

/* ---- numbers ---- */
const fx=id=>D.fixtures.find(m=>m.id===id);
const kept=()=>D.overs.filter(o=>!o.dropped);
const inns=(m,i)=>D.overs.filter(o=>o.match===m.id&&o.inn===i);
const opp=o=>{const m=fx(o.match);return m?(m.a===o.team?m.b:m.a):null;};
function career(name){
  const p=D.players.find(x=>x.name===name),ov=kept().filter(o=>o.player===name),by={};
  ov.forEach(o=>(by[o.match]=by[o.match]||[]).push(o.runs));
  const scores=Object.values(by).map(sum),runs=sum(ov.map(o=>o.runs)),balls=ov.flatMap(o=>o.balls);
  return {name,team:p.team,rating:p.rating,ov,m:scores.length,overs:ov.length,runs,avg:ov.length?runs/ov.length:0,
    sr:ov.length?runs/(ov.length*6)*100:0,best:ov.length?Math.max(...ov.map(o=>o.runs)):0,hs:scores.length?Math.max(...scores):0,
    big:ov.filter(o=>o.runs>=10).length,low:ov.filter(o=>o.runs<=3).length,
    balls:balls.length,fours:balls.filter(b=>b===4).length,sixes:balls.filter(b=>b===6).length};
}
const squad=t=>D.players.filter(p=>p.team===t).map(p=>career(p.name));
function teamLine(t){
  const ms=D.fixtures.filter(m=>m.status==="complete"&&(m.a===t||m.b===t)),w=ms.filter(m=>m.winner===t).length;
  let rf=0,of=0,ra=0,oa=0;
  ms.forEach(m=>kept().filter(o=>o.match===m.id&&o.inn<=2).forEach(o=>{if(o.team===t){rf+=o.runs;of++;}else{ra+=o.runs;oa++;}}));
  return {t,m:ms.length,w,l:ms.length-w,rr:of?rf/of:0,nrr:(of?rf/of:0)-(oa?ra/oa:0)};
}
const cat=o=>e(D.cats[o.cat]||o.cat);
const wrap=(i,n)=>((i%n)+n)%n;

/* ---- pieces: the game's own vocabulary ---- */
const cyc=(key,label)=>`<div class="ck-cyc"><button data-cyc="${key}" data-by="-1" aria-label="Previous"></button><span>${label}</span><button data-cyc="${key}" data-by="1" aria-label="Next"></button></div>`;
const attrs=rows=>`<dl class="ck-attr">${rows.map(r=>`<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join("")}</dl>`;
const pbtn=n=>`<button class="ck-name" data-player="${e(n)}">${e(n)}</button>`;
const balls=o=>o.balls.length?`<div class="ck-balls">${o.balls.map(b=>`<b class="b${b}">${b}</b>`).join("")}</div>`:"";
const overRow=(o,a,b)=>`<details class="ck-over${o.dropped?" off":""}"><summary><span>${a}</span><span>${b}</span><em>${cat(o)}${o.dropped?" · dropped":""}</em><b>${o.runs}</b></summary>${balls(o)}<p>${e(o.topic)}</p></details>`;
const bars=(ov,lbl,alt)=>{const mx=Math.max(1,...ov.map(o=>o.runs));return `<div class="ck-man">${ov.map(o=>`<div class="${alt&&alt(o)?"alt":""}"><b>${o.runs}</b><i style="height:${Math.max(3,Math.max(0,o.runs)/mx*150)}px"></i><span>${e(lbl(o))}</span></div>`).join("")}</div>`;};

/* ---- graphs: bars, the worm and the spider, all on the game's black panel ---- */
const plural=(n,w)=>`${n} ${w}${n===1?"":"s"}`;
const graph=(h,cap)=>`<div class="ck-panel ck-graph">${h}</div>${cap?`<p class="ck-said">${cap}</p>`:""}`;
/* lines: [{v:[numbers],alt}], drawn against a step per number; zero=false fits the scale to the values */
function lines(L,{labels=[],zero=true,mark=null,say=""}={}){
  const all=L.flatMap(l=>l.v),W=640,H=270,n=Math.max(...L.map(l=>l.v.length))-1||1;
  let lo=zero?Math.min(0,...all):Math.min(...all),hi=Math.max(...all);
  if(mark!=null){lo=Math.min(lo,mark);hi=Math.max(hi,mark);}
  const raw=(hi-lo||1)/4,p=10**Math.floor(Math.log10(raw)),stp=Math.max(1,[1,2,5,10].map(k=>k*p).find(k=>k>=raw));
  lo=Math.floor(lo/stp)*stp;hi=Math.max(lo+stp,Math.ceil(hi/stp)*stp);
  const x=i=>52+i/n*(W-72),y=v=>H-28-(v-lo)/(hi-lo)*(H-44),ticks=[];for(let v=lo;v<=hi+1e-9;v+=stp)ticks.push(v);
  const every=Math.ceil(n/10);
  return `<svg viewBox="0 0 ${W} ${H}" class="ck-worm" role="img" aria-label="${e(say)}">${ticks.map(v=>`<line x1="52" x2="${W-20}" y1="${y(v)}" y2="${y(v)}"/><text x="42" y="${y(v)+4}" text-anchor="end">${v}</text>`).join("")}
    ${mark!=null?`<line class="mark" x1="52" x2="${W-20}" y1="${y(mark)}" y2="${y(mark)}"/>`:""}
    ${Array.from({length:n+1},(_,i)=>i&&i%every===0?`<text x="${x(i)}" y="${H-6}" text-anchor="middle">${e(labels[i]==null?i:labels[i])}</text>`:"").join("")}
    ${L.map(l=>`<g class="${l.alt?"alt":""}"><polyline points="${l.v.map((v,i)=>x(i)+","+y(v)).join(" ")}"/>${l.v.length>24?"":l.v.slice(1).map((v,i)=>`<circle cx="${x(i+1)}" cy="${y(v)}" r="${l.alt?4:6}"/>`).join("")}</g>`).join("")}</svg>`;
}
/* the spider: one line an over, pointing at the kind of work, as long as its runs (inner ring 6, rope 12) */
function spider(ov){
  const by={};ov.forEach(o=>(by[o.cat]=by[o.cat]||[]).push(o));
  const ks=Object.keys(D.cats).filter(k=>by[k]),R=168,X=300,Y=200,P=(a,r)=>[X+Math.sin(a)*r,Y-Math.cos(a)*r].map(v=>v.toFixed(1)),seg=2*Math.PI/ks.length;
  return `<svg viewBox="0 0 600 400" class="ck-spider" role="img" aria-label="Runs in each over by kind of work"><defs><radialGradient id="ckf"><stop offset="0" stop-color="#3f8a35"/><stop offset=".7" stop-color="#256423"/><stop offset="1" stop-color="#164716"/></radialGradient></defs>
    <circle cx="${X}" cy="${Y}" r="${R+9}" class="turf"/><circle cx="${X}" cy="${Y}" r="${R}" class="rope"/><circle cx="${X}" cy="${Y}" r="${R/2}" class="ring"/>
    ${ks.length>1?ks.map((_,i)=>{const [x,y]=P(i*seg,R);return `<line class="sec" x1="${X}" y1="${Y}" x2="${x}" y2="${y}"/>`;}).join(""):""}<rect class="pitch" x="${X-5}" y="${Y-17}" width="10" height="34"/>
    ${ks.map((k,i)=>by[k].map((o,j)=>{const a=i*seg+seg*(j+1)/(by[k].length+1),[x,y]=P(a,Math.max(5,Math.min(13,o.runs)/12*R));return `<line class="shot ${o.runs>=10?"hi":o.runs>=6?"mid":"lo"}" x1="${X}" y1="${Y}" x2="${x}" y2="${y}"><title>${e(o.player)} ${o.runs}, ${cat(o)}</title></line>`;}).join("")).join("")}
    ${ks.map((k,i)=>{const a=i*seg+seg/2,c=Math.sin(a),[x,y]=P(a,R+20);return `<text x="${x}" y="${+y+(Math.cos(a)<-.9?10:4)}" text-anchor="${Math.abs(c)<.2?"middle":c>0?"start":"end"}">${e(D.cats[k])}</text>`;}).join("")}</svg>
    <div class="ck-key"><span class="lo">0 to 5</span><span>6 to 9</span><span class="alt">10 or more</span></div>`;
}
const spiderPage=ov=>graph(spider(ov),"Each line is an over. The ring is 6 runs, the rope is 12.");

/* ---- match ---- */
const theMatch=()=>fx(S.match)||fx(D.current)||D.fixtures.filter(x=>x.status==="complete").pop();
const situation=m=>{
  if(m.status==="complete")return `${full(m.winner)} won ${how(m)}`;
  if(!m.batting)return "";
  const n=m.innings>2?1:m.overs,left=n-m.over+1;
  return m.target?`${full(m.batting)} need ${m.target-(m.totals[m.innings]||0)} from ${left===1?"the last over":left+" overs"}`:`${full(m.batting)} batting, over ${m.over} of ${n}`;};
function hud(m){
  let t=m.batting||m.winner,right="";
  if(m.status==="complete")right=`${e(full(m.winner))} won ${e(how(m))}`;
  else if(m.target){const left=(m.innings>2?1:m.overs)-m.over+1,need=m.target-(m.totals[m.innings]||0);right=`Need ${need} from ${left} over${left===1?"":"s"}`;}
  else if(m.batting)right=`Over ${m.over} of ${m.innings>2?1:m.overs}`;
  else return "";
  const inn=m.status==="complete"?(m.winner===m.first?1:2):m.innings;
  return `<div class="ck-hud"><b>${flag(t)} ${e(t)} <span>${m.totals[inn]||0}</span></b><div>${m.next&&m.status!=="complete"?`<em>${e(m.next)}</em>`:""}<span>${right}</span></div></div>`;
}
function matchPages(m){
  const p=[["Scorecard",()=>card(m)]];
  const ov=[...inns(m,1),...inns(m,2)].filter(o=>!o.dropped);
  if(ov.length){p.push(["Runs per over",()=>graph(bars(ov,o=>last(o.player),o=>o.team===m.second)+key(m))]);p.push(["Worm",()=>graph(worm(m)+key(m))]);p.push(["Spider",()=>spiderPage(ov)]);}
  if(D.reports[m.id])p.push(["Match report",()=>`<div class="ck-text">${(D.reports[m.id].split(/\n\s*\n/).slice(1).join("\n\n")||D.reports[m.id]).split(/\n\s*\n/).map(x=>`<p>${e(x)}</p>`).join("")}</div>`]);
  return p;
}
const key=m=>`<div class="ck-key"><span>${e(full(m.first))}</span><span class="alt">${e(full(m.second))}</span></div>`;
/* both innings on one page. The next over is simply the next line of the side that is batting. */
function card(m){
  const live=m.id===D.current&&!!m.batting,ready=live&&!why();
  const side=(t,i)=>{
    const all=t?D.overs.filter(o=>o.match===m.id&&o.team===t):[],ov=all.filter(o=>!o.dropped&&o.inn<3),bat=live&&m.batting===t;let n=0;
    const no=o=>o.inn>2?"SO":o.replay?"R":++n,rows=all.map(o=>`<details class="ck-line${o.dropped?" off":""}"><summary><i>${no(o)}</i><span>${e(o.player)}</span><em>${forTask(o)?e(o.topic):cat(o)}</em><b>${o.runs}</b></summary>${balls(o)}<p>${forTask(o)?cat(o)+". ":""}${o.replay?`Replay of over ${o.replay}. `:""}${o.dropped?"Not counted. ":""}${e(o.topic)}</p></details>`).join("");
    const by=[...new Set(ov.map(o=>o.player))].map(p=>`<button data-player="${e(p)}">${e(p)} <b>${sum(ov.filter(o=>o.player===p).map(o=>o.runs))}</b></button>`).join("");
    return `<section class="${bat?"bat":""}"><div class="ck-hd"><i>${t?flag(t):""}</i><h3>${e(full(t))}</h3><b class="${m.winner&&m.winner!==t?"lost":""}">${m.totals[i]==null?"":m.totals[i]}</b></div>
      ${rows}${bat?(ready?(PICK?picks(m):entry(m)):`<p class="ck-quiet">${why()}</p>`)+(PICK?"":after()):rows?"":`<p class="ck-quiet">Yet to bat</p>`}
      ${by?`<div class="ck-ft">${by}<span>Run rate ${f1(sum(ov.map(o=>o.runs))/ov.length)}</span></div>`:""}</section>`;};
  const body=()=>`<div class="ck-card${D.overs.filter(o=>o.match===m.id).length>10?" long":""}">${side(m.first||m.a,1)}${side(m.second||m.b,2)}</div>`;
  if(PICK&&ready)return `<div class="ck-sit"><p>Who bats for ${e(taskName(task()))}?</p><small><button data-nopick>Cancel</button></small></div>${body()}`;
  return `<div class="ck-sit"><p>${e(situation(m))}</p><small>${e(D.tours[m.tour]||m.tour)}, ${e(STAGE[m.stage]||m.stage)}</small></div>${body()}${live?unplaced():""}`;
}
function worm(m){
  const L=[1,2].map(i=>{let t=0;return {v:[0].concat(inns(m,i).filter(o=>!o.dropped).map(o=>t+=o.runs)),alt:i===2};}).filter(l=>l.v.length>1);
  return lines(L,{say:"Runs after each over"});
}
function matchView(){
  const m=theMatch();if(!m)return {t:"Play now",h:`<p class="ck-text">No match scheduled.</p>`};
  const P=matchPages(m);S.mp=wrap(S.mp,P.length);
  const live=m.id===D.current&&!S.mp,done=!D.current&&!S.mp&&!S.match;
  return {t:S.mp?"Scorecard":"Match",h:cyc("mp",P[S.mp][0])+P[S.mp][1]()+(done?after()+`<p class="ck-said">No match is on. Paste your next fixtures in chat to start one.</p>`:""),hud:S.mp?hud(m):"",live};
}

/* ---- entering an over: batter, work and time are filled in from last time; type the runs, Enter or Save ---- */
const F={cat:null,mins:null,topic:"",who:null,fresh:"",courage:"",courage_what:"",output:"",output_what:"",replay:false,more:false,typed:"",todo:null,rated:""};
/* the over's clock: counts down from the minutes picked, then up as "+1:05". Only a clock: saving never needs it, and
   the over is logged with the minutes picked. Kept with the row's other choices, so a reload doesn't lose a running over. */
let CLK=null;                                      // {mins, used: ms before the last pause, from: when it last started, 0 = paused, rung}
let bell=null,ticker=0;
const keep=()=>{try{CLK?localStorage.setItem("ga.over",JSON.stringify({CLK,F})):localStorage.removeItem("ga.over");}catch(x){}};
const left=()=>CLK.mins*60000-CLK.used-(CLK.from?Date.now()-CLK.from:0);
function clock(){
  const ms=left(),s=ms>0?Math.ceil(ms/1000):Math.floor(-ms/1000),p=n=>String(n).padStart(2,"0"),h=Math.floor(s/3600),m=Math.floor(s/60)%60;
  return (ms>0?"":"+")+(h?h+":"+p(m):m)+":"+p(s%60);
}
function tick(){
  if(!CLK||!CLK.from){clearInterval(ticker);ticker=0;return;}
  if(!ticker)ticker=setInterval(tick,500);
  const c=q("[data-clock]"),over=left()<=0;if(c){c.textContent=clock();c.classList.toggle("up",over);}
  if(over&&!CLK.rung){CLK.rung=true;keep();ring();}
}
const wake=()=>{try{bell=bell||new AudioContext();bell.resume();}catch(x){}};      // sound is only allowed after a click
/* the alarm: four sharp beeps a second, for 20 seconds or until you click or press a key in the app. */
let alarm=null,native=false;                         // native: the Mac app keeps the time and makes the sound, so it rings with the window hidden too
function arm(){
  if(window.TRAX)TRAX.hold(!!(CLK&&CLK.from));                 // no music while the over is on
  const h=window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.ga;if(!h)return;
  const at=CLK&&CLK.from&&left()>0?Date.now()+left():0;
  h.postMessage({op:"alarm",at}).then(()=>{native=true;},()=>{native=false;});      // an older copy of the app doesn't know it: the page rings
}
function ring(){
  if(window.CALL)CALL.hush();
  if(native){alarm={at:Date.now(),native};return;}
  if(!bell)return;hush();bell.resume();
  const o=bell.createOscillator(),g=bell.createGain(),t=bell.currentTime+.05;o.type="square";o.frequency.value=2000;o.connect(g).connect(bell.destination);g.gain.value=0;
  for(let n=0;n<20;n++)for(let b=0;b<4;b++){const a=t+n+b*.14;g.gain.setValueAtTime(0,a);g.gain.linearRampToValueAtTime(.5,a+.004);g.gain.setValueAtTime(.5,a+.08);g.gain.linearRampToValueAtTime(0,a+.085);}
  const me=alarm={o,at:Date.now()};o.onended=()=>{if(alarm===me)hush();};o.start(t);o.stop(t+20);
}
function hush(){const a=alarm;alarm=null;if(a){if(a.native)arm();else try{a.o.stop();}catch(x){}}}
const heard=()=>{if(alarm&&Date.now()-alarm.at>900)hush();};          // a key pressed just as it starts doesn't swallow it
/* what the commentators need to know about a match */
const facts=m=>{const N=m.innings>2?1:m.overs,n=D.overs.filter(o=>o.match===m.id),o=n[n.length-1];
  return {live:!!m.batting,innings:m.innings,over:m.over,left:N-m.over+1,need:m.target?m.target-(m.totals[m.innings]||0):0,superOver:m.innings>2,final:m.stage==="Final",fresh:!n.length,
    away:o&&U().GA?Math.round((Date.parse(U().GA.TODAY_S)-Date.parse(o.date))/864e5):0};};
let hello=0;try{hello=+localStorage.getItem("ga.hello")||0;}catch(x){}
function greet(){                                  // on landing, at most once in ten minutes, never over a running over
  if(!window.CALL||!D||!isOn()||PICK||(CLK&&CLK.from)||why()==="Loading your entries"||Date.now()-hello<6e5)return;
  hello=Date.now();try{localStorage.setItem("ga.hello",hello);}catch(x){}
  const m=fx(D.current);CALL.call("open",m?facts(m):{});render();
}
function callStart(){
  const m=fx(D.current);if(!window.CALL||!m||!m.batting)return;
  const d=defaults(m),player=F.fresh.trim()||d.who;
  CALL.call("start",{...facts(m),player,replay:F.replay&&LV.canReplay(D,m),newbat:!D.overs.some(o=>o.match===m.id&&o.player===player)});
}
function callEnd(b,now,player,runs){               // b: how things stood before the over
  if(!window.CALL)return;const inf=D.info[now.tour]||{},done=now.status==="complete",nx=done?0:now.innings,tie=nx>2&&nx%2===1&&nx>b.innings;
  CALL.call("end",{runs,player,best:b.best!=null&&runs>b.best,superOver:b.innings>2,done,winner:now.winner,champion:done&&now.tour!=="EXH"&&inf.champion===now.winner&&inf.kind!=="exhibition",
    upset:done&&b.elo[now.winner]+100<=b.elo[now.winner===now.first?now.second:now.first],margin:+((/by (\d+) run/.exec(now.margin||"")||[])[1]||0),chased:now.winner===now.second,tie,innEnd:!done&&!tie&&b.innings===1&&nx===2});
}
function time(k,mins){
  hush();if(window.CALL)CALL.hush();const fresh=k==="start"&&!CLK;
  if(k==="start"){wake();CLK=CLK||{mins,used:0,from:0,rung:false};if(!CLK.from)CLK.from=Date.now();}
  else if(k==="pause"){if(CLK.from)CLK.used+=Date.now()-CLK.from;CLK.from=0;}
  else{F.mins=CLK.mins;CLK=null;}
  if(fresh)callStart();
  keep();render();tick();arm();
}
const ICON={start:"M6 4l10 6-10 6z",pause:"M6 4h3v12H6zM11 4h3v12h-3z",stop:"M5 5h10v10H5z"};
const tbtn=(k,t)=>`<button data-time="${k}" title="${t}" aria-label="${t}"><svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="${ICON[k]}"/></svg></button>`;
const timer=()=>`<span class="ck-time">${CLK?`<b data-clock role="timer" aria-live="off"${left()<=0?' class="up"':""}>${clock()}</b>`:""}${CLK&&CLK.from?tbtn("pause","Pause timer"):tbtn("start",CLK?"Resume timer":"Start timer")}${CLK?tbtn("stop","Stop and reset timer"):""}</span>`;
try{const o=JSON.parse(localStorage.getItem("ga.over"));if(o&&o.CLK&&o.CLK.mins>0){CLK=o.CLK;for(const k in F)if(o.F&&k in o.F)F[k]=o.F[k];if(left()<=0)CLK.rung=true;setTimeout(()=>{tick();arm();},0);}}catch(x){}
let PICK=false;                                    // choosing who bats, after Play on a to-do
const TIMES=[15,30,45,60,90,120];
const MOUSE=matchMedia("(hover:hover)").matches;
let DONE=null;                                     // the over just played: {id, line, state, err}
const U=()=>window.GAUI||{};
const why=()=>{const k=U().Host&&U().Host.kind;return !k||k==="browser"?"Open the Ghost Academy app to enter an over.":!U().loaded?"Loading your entries":"";};
function defaults(m){
  const ov=D.overs,seen=[...new Set(ov.slice().reverse().map(o=>o.cat))],cats=[...seen,...Object.keys(D.cats).filter(c=>!seen.includes(c))];
  const t=task(),cat=F.cat||(t?kindOf(t):cats[0]),prev=ov.filter(o=>o.cat===cat&&+o.mins).pop(),near=n=>TIMES.reduce((a,b)=>Math.abs(b-n)<Math.abs(a-n)?b:a);
  const list=LV.batters(D,m),who=F.fresh?"":F.who&&list.includes(F.who)?F.who:m.next||list[0]||"";
  return {cats,cat,mins:CLK?CLK.mins:F.mins||(prev?near(+prev.mins):45),list,who};
}
const LV=window.CricketLive;
/* the Ghost Academy to-do this over is for */
const rowsGA=()=>U().loaded&&U().GA?U().GA.allRows():[];
const task=()=>F.todo?rowsGA().find(x=>x.id===F.todo&&!x.gone)||null:null;
const taskName=t=>t?t.note||t.courage_what||t.output_what||t.category||"this to-do":"this over";
const forTask=o=>{const r=o.ga&&rowsGA().find(x=>x.id===o.ga);return !!(r&&r.parent);};
const tm=h=>h>0&&h<1?Math.round(h*60)+"m":+h.toFixed(2)+"h";
const soFar=t=>{const G=U().GA,p=G.plannedOf(t),s=G.spentOf(t.id);return p?`${s?tm(s):"0m"} of ${tm(p)}`:s?tm(s):"";};
/* which kind of work a to-do is: the same as its last over, else the kind that logs to its category (the one played last), else Other */
function kindOf(t){
  const G=U().GA,n=x=>String(x||"").trim().toLowerCase(),last=G.kids(t.id,true).map(LV.parse).filter(Boolean).pop();
  if(last&&D.cats[last.cat])return last.cat;
  const L=Object.keys(D.cats).filter(c=>n(D.gaCats[c])===n(t.category)||n(D.cats[c])===n(t.category));
  return D.overs.slice().reverse().map(o=>o.cat).find(c=>L.includes(c))||L[0]||(D.cats.other?"other":Object.keys(D.cats)[0]);
}
/* two choices: the batter who faced the last over stays on, or someone new comes in */
function options(m){
  const list=LV.batters(D,m),inn=D.overs.filter(o=>o.match===m.id&&o.inn===m.innings&&!o.dropped),was=inn.length?inn[inn.length-1].player:"",stay=was||m.next||list[0]||"";
  const next=list.find(p=>p!==stay&&!inn.some(o=>o.player===p))||"",fixed=!!(D.squads[m.tour+"|"+m.batting]||D.squads["all|"+m.batting]);
  return {stay,was,next,open:!fixed||!!next};
}
function picks(m){
  const o=options(m),row=(k,no,name,sub)=>`<button class="ck-now" data-bat="${k}"><i>${no}</i><span>${name}</span><em>${sub}</em></button>`,no=m.innings>2?"SO":m.over;
  return `<div class="ck-picks">${o.stay?row("stay",no,e(o.stay),o.was?"stays on":"opens"):""}${o.open?row("new",o.stay?"":no,"New batter",o.next?e(o.next)+" is next":""):""}</div>`;
}
function choose(k){
  const m=fx(D.current),o=options(m);PICK=false;
  F.who=k==="stay"?o.stay:o.next||null;F.fresh=k==="new"&&!o.next?" ":"";render();
  if(F.fresh){const i=q('[data-f="fresh"]');if(i)i.focus();}
}
function play(id){
  Object.assign(F,{todo:id,cat:null,mins:null,topic:"",who:null,fresh:"",courage:"",courage_what:"",output:"",output_what:"",rated:"",replay:false,more:false,typed:""});
  DONE=null;PICK=true;PAST.length=0;Object.assign(S,{scr:"match",match:null,mp:0});game("cricket");scrollTo(0,0);
}
const unlink=()=>{if(F.todo)Object.assign(F,{courage:"",courage_what:"",output:"",output_what:"",rated:""});F.todo=null;F.cat=null;F.mins=null;PICK=false;};
/* on an over for a to-do, courage and output are the to-do's own: shown from it, changed on it, counted once, when it's done */
const RATED=["courage","courage_what","output","output_what"];
const ofTask=(t,k)=>Array.isArray(t[k])?t[k].join(" "):t[k]||"";
/* F.rated: which of the two were typed here ("courage output"); the other is left exactly as the to-do has it */
const axis=k=>k.split("_")[0],typedHere=k=>F.rated.includes(axis(k));
const same=(t,m)=>Object.keys(m).every(k=>ofTask(t,k)===ofTask(m,k));
const val1=k=>{const t=RATED.includes(k)&&!typedHere(k)&&task();return t?ofTask(t,k):F[k];};
const field=(k,ph,extra)=>`<input data-f="${k}" value="${e(val1(k))}" placeholder="${ph}" aria-label="${ph}" autocomplete="off" ${extra||""}>`;
const pick=(k,label,opts,on)=>`<label class="ck-pick"><select data-pick="${k}" aria-label="${label}">${opts.map(([v,t])=>`<option value="${e(v)}"${String(v)===String(on)?" selected":""}>${e(t)}</option>`).join("")}</select></label>`;
const okRuns=()=>/^-?\d{1,2}$/.test(F.typed);
function after(){
  if(!DONE)return "";
  const o=D.overs[D.overs.length-1],can=o&&o.ga===DONE.id&&U().mine&&U().mine(DONE.id)&&!DONE.err;
  return `<p class="ck-done${DONE.err?" bad":""}" role="status">${e(DONE.err||DONE.line)}${!DONE.err&&DONE.state?`<small>${e(DONE.state)}</small>`:""}${DONE.todo&&D.current?`<button data-again>Another over</button>`:""}${can?`<button data-undo>Undo</button>`:""}</p>`;
}
const unplaced=()=>D.unplaced&&D.unplaced.length?`<p class="ck-said">Not counted: ${D.unplaced.map(o=>`${e(o.player)} ${o.runs} (${e(o.why)})`).join(", ")}</p>`:"";
function entry(m){
  const d=defaults(m),sq=D.squads[m.tour+"|"+m.batting]||D.squads["all|"+m.batting],fresh=!sq&&(F.fresh||!d.who),t=task();
  return `<div class="ck-entry"><div class="ck-now"><i>${m.innings>2?"SO":F.replay&&LV.canReplay(D,m)?"R":m.over}</i>
      ${fresh?field("fresh","New batter"):pick("who","Batter",d.list.map(p=>[p,p]).concat(sq?[]:[["+","New batter"]]),d.who)}
      ${pick("cat","Work",d.cats.map(c=>[c,D.cats[c]]),d.cat)}
      ${field("typed","Runs",'inputmode="numeric" maxlength="3" enterkeyhint="done"')}</div>
    ${F.more?`<div class="ck-more">${field("topic","What you did")}
      ${field("courage","Courage",'inputmode="decimal" title="0.25 to 5"')+field("courage_what","The scary thing")
      +field("output","Output",'inputmode="decimal" title="0.25 to 5"')+field("output_what","What went out")}${t?`<small>Courage and output belong to the to-do. They count once, when you mark it done.</small>`:""}</div>`:""}
    ${t?`<p class="ck-for"><span>For <b>${e(taskName(t))}</b></span>${soFar(t)?`<span>${soFar(t)}</span>`:""}<button data-unlink title="Play this over without the to-do">Unlink</button></p>`:""}
    <div class="ck-acts">${pick("mins","Minutes",TIMES.map(t=>[t,t+" min"]),d.mins)}${timer()}${fresh&&d.list.length?`<button data-list>Batters</button>`:""}<button data-set="more">${F.more?"Less":"Add detail"}</button>${LV.canReplay(D,m)?`<button data-set="replay" aria-pressed="${F.replay}" title="Bat over ${m.over-1} again and keep the better score">Replay over ${m.over-1}</button>`:""}<button data-save${okRuns()?' class="on"':""}>Save</button></div></div>`;
}
function playOver(runs){
  const G=U().GA,m=fx(D.current);if(!m||why()||!Number.isInteger(runs))return;
  const d=defaults(m),player=(F.fresh.trim()||d.who).replace(/\s+/g," ").replace(/[,;·\[\]]/g,"");
  const bad=t=>{DONE={err:t};render();const b=q(".ck-done");if(b)b.scrollIntoView({block:"nearest"});};
  if(!player)return bad("Type the new batter's name.");
  if(!LV.mayBat(D,m,player))return bad(`${player} plays for another side in this tournament.`);
  const t=task(),o={player,runs,topic:F.topic.trim()||(t?taskName(t):D.cats[d.cat]),cat:d.cat,mins:d.mins,match:m.id,toss:m.appToss||null,replay:F.replay&&LV.canReplay(D,m)};
  const lv=t=>U().GA.levelsOf(t),v={date:G.TODAY_S,hours:LV.hours(d.mins),category:t&&t.category||D.gaCats[d.cat]||"Others",...(t?{courage:"",courage_what:"",output:"",output_what:""}:{courage:F.courage,courage_what:F.courage_what.trim(),output:F.output,output_what:F.output_what.trim()}),note:LV.noteOf(o)};
  const ck=G.checkEntry(v,null,[]);if(ck.errs.length)return bad(ck.errs[0]);
  let marks=null;const old={};
  if(t&&F.rated){
    marks=Object.fromEntries(RATED.filter(typedHere).map(k=>[k,k.endsWith("_what")?F[k].trim():F[k]]));
    const c=t.todo?G.checkTodo({...t,...marks}):G.checkEntry({...t,...marks,timed:true},t);if(c.errs.length)return bad(c.errs[0]);
    for(const k in marks){if(!k.endsWith("_what"))marks[k]=lv(marks[k]);old[k]=t[k];}
  }
  const id="gc"+G.newEntryId().slice(1),row={...v,id,courage:lv(v.courage),output:lv(v.output),logged_at:G.stampNow(),todo:false,parent:t?t.id:"",plan:"",gone:false};
  const was=m.id,mine=D.overs.filter(o=>o.player===player&&!o.dropped).map(o=>o.runs),b={innings:m.innings,best:mine.length>1?Math.max(...mine):null,elo:Object.fromEntries(D.teams.map(t=>[t.id,t.elo]))};
  DONE={id,line:`${player} ${runs}`,state:"Saving",todo:t?t.id:null,old,marks};
  Object.assign(F,{topic:"",who:null,fresh:"",courage:"",courage_what:"",output:"",output_what:"",rated:"",replay:false,more:false,typed:"",todo:null,cat:t?null:d.cat,mins:t?null:d.mins});
  CLK=null;keep();hush();arm();
  let job;try{job=U().commit(all=>(marks?all.map(x=>x.id===t.id?{...x,...marks}:x):all).concat([{...row}]),`GA: cricket ${v.date} · ${player} ${runs} · ${o.topic}`,id,"Over played");}catch(x){return bad(String(x&&x.message||x));}
  const now=fx(was);callEnd(b,now,player,runs);
  if(now.status==="complete")DONE.line=`${player} ${runs}. ${full(now.winner)} won ${how(now)}${D.info[now.tour].champion&&now.tour!=="EXH"?`. ${D.info[now.tour].champion==="shared"?"Series shared":full(D.info[now.tour].champion)+" are the champions"}`:""}`;
  finish(job,t?`${tm(v.hours)} added to ${taskName(t)}, now ${soFar(t)}`:`${tm(v.hours)} added to Ghost Academy`);
}
function finish(job,ok){
  const mine=DONE;S.match=null;S.mp=0;render();
  const b=q(".ck-done");if(b&&!byKey)b.scrollIntoView({block:"nearest"});
  job.then(err=>{if(DONE!==mine)return;if(err)DONE={err:"Not saved: "+err};else DONE.state=ok;render();});
}
function undo(){
  const id=DONE&&DONE.id,{todo,old,marks}=DONE||{};if(!id)return;
  if(window.CALL){CALL.hush();CALL.clear();}
  DONE={line:DONE.line.split(".")[0]+" taken back",state:""};
  finish(U().commit(all=>all.filter(x=>x.id!==id).map(x=>{
    if(!marks||x.id!==todo)return x;
    const back={...x};      // courage and output go back one at a time, and only where nothing newer was put on the to-do since
    for(const a of ["courage","output"]){const m=Object.fromEntries(Object.entries(marks).filter(([k])=>axis(k)===a)),o=Object.fromEntries(Object.entries(old).filter(([k])=>axis(k)===a));if(same(x,m))Object.assign(back,o);}
    return back;}),"GA: cricket over undone",[],"Undone"),"");
}
const ORDER=["R16","QF","SF","Final"],stg=m=>STAGE[m.stage]||m.stage;
const refName=(r,short)=>{const [k,a,b]=String(r).split(":");if(k!=="T")return (k==="L"?"Loser ":"Winner ")+String(a).split("-").pop();
  const g=a.replace("Group ","");return short?(a==="League"?"No. "+b:g+b):["","1st","2nd","3rd"][b]?["","1st","2nd","3rd"][b]+", "+a:b+"th, "+a;};
function fxPages(){
  const P=[],ids=a=>a.map(m=>m.id);
  /* newest first, exhibitions last, so the first page is the one being played */
  Object.keys(D.tours).reverse().sort((a,b)=>(a==="EXH")-(b==="EXH")).forEach(k=>{
    const ms=D.fixtures.filter(m=>m.tour===k),inf=D.info[k]||{tables:[]},name=D.tours[k];if(!ms.length)return;
    const list=(a,t,named)=>{for(let i=0;i<a.length;i+=10){const x=a.slice(i,i+10);P.push({t:name+(t?" · "+t:"")+(a.length>10?` ${i/10+1}/${Math.ceil(a.length/10)}`:""),ids:ids(x),h:()=>`<div class="ck-panel">${x.map(m=>(named?`<h4>${e(stg(m))}</h4>`:"")+box(m)).join("")}</div>`});}};
    if(inf.kind==="exhibition")return list(ms.slice().reverse());
    if(inf.kind==="tour"){P.push({t:name,ids:ids(ms),h:()=>series(inf,ms)});if(ms.length>8)list(ms,"Matches");}
    else{
      const inT=m=>inf.tables.some(t=>t.name===m.stage),g=ms.filter(inT),ko=ms.filter(m=>!inT(m)),d=draw(ko);
      if(g.length){P.push({t:name+" · "+(inf.kind==="league"?"Table":"Groups"),ids:ids(g),h:()=>tables(inf)});list(g,"Fixtures");}
      if(d)P.push({t:name+(g.length?" · Knockouts":""),ids:ids(ko),h:()=>d});else if(ko.length)list(ko,g.length?"Playoffs":"Matches",true);
      const f=ko.filter(m=>m.stage==="Final");if(d&&f.length>1)list(f,"Final");
    }
    const bat=batters(k);if(bat.length)P.push({t:name+" · Batting",ids:[],h:()=>`<div class="ck-scroll"><table class="ck-t ck-bat"><tr><th></th><th>Player</th><th>Overs</th><th>Avg</th><th>Best</th><th>Runs</th></tr>${bat.slice(0,12).map((r,i)=>`<tr class="ck-row" tabindex="0" data-player="${e(r.p)}"><td>${i+1}</td><td><small>${e(r.t)}</small>${e(r.p)}</td><td>${r.n}</td><td>${f2(r.r/r.n)}</td><td>${r.b}</td><td class="on">${r.r}</td></tr>`).join("")}</table></div>`,
      say:()=>inf.champion?`Player of the tournament: ${bat[0].p}`:`Leading run scorer: ${bat[0].p}, ${bat[0].r}`});
  });
  return P;
}
function batters(tour){
  const R={};kept().forEach(o=>{if((fx(o.match)||{}).tour!==tour)return;const k=o.player+"|"+o.team,r=R[k]=R[k]||{p:o.player,t:o.team,n:0,r:0,b:-99};r.n++;r.r+=o.runs;r.b=Math.max(r.b,o.runs);});
  return Object.values(R).sort((a,b)=>b.r-a.r||b.r/b.n-a.r/a.n||b.b-a.b);
}
const tables=inf=>`<div class="ck-groups${inf.tables.length>1?" many":""}">${inf.tables.map(g=>`<table class="ck-t"><tr><th>${e(g.name)}</th><th>P</th><th>W</th><th>L</th><th>NRR</th><th>Pts</th></tr>${g.rows.map((r,i)=>
  `<tr class="ck-row${i+1===g.through&&i+1<g.rows.length?" cut":""}" tabindex="0" data-team="${e(r.team)}"><td class="${g.through&&i>=g.through?"":"in"}">${i+1}&ensp;${flag(r.team)} <em class="l">${e(full(r.team))}</em><em class="s">${e(r.team)}</em></td><td>${r.p}</td><td>${r.w}</td><td>${r.l}</td><td>${(r.nrr>=0?"+":"")+f2(r.nrr)}</td><td class="on">${r.pts}</td></tr>`).join("")}</table>`).join("")}</div>`;
const lead=(w,done)=>{const [[a,x],[b,y]]=w,hi=x>y?a:b,s=Math.max(x,y)+"–"+Math.min(x,y);return x===y?(done?`Shared ${s}`:x?`Level at ${s}`:"Not started"):`${full(hi)} ${done?"won":"lead"} ${s}`;};
function series(inf,ms){
  const side=([t,n])=>`<div class="ck-side"><h3>${e(full(t))}</h3><div class="ck-big"><span class="fl">${flag(t)}</span><b>${n}</b></div></div>`;
  return `<div class="ck-face">${side(inf.series[0])}<i>V</i>${side(inf.series[1])}</div><p class="ck-cap">${e(lead(inf.series,!!inf.champion))} · ${ms.length} matches</p>${ms.length>8?"":`<div class="ck-panel">${ms.map(m=>box(m)).join("")}</div>`}`;
}
const box=(m,c,i)=>{const side=(t,r)=>{const v=t?m.totals[m.first===t?1:2]:null;return `<span class="${t&&m.winner===t?"won":""}">${t?`<i>${flag(t)}</i><em class="l">${e(full(t))}</em><em class="s">${e(t)}</em>`:`<em class="l">${e(refName(r))}</em><em class="s">${e(refName(r,true))}</em>`}<b>${v==null?"":v}</b></span>`;};
  return `<button class="ck-row ck-box${m.id===D.current||m.now?" now":""}${m.status==="not needed"?" off":""}" data-match="${e(m.id)}"${c==null?"":` data-c="${c}" data-r="${i}"`}>${side(m.a,m.refA)}${side(m.b,m.refB)}</button>`;};
function draw(ms){
  /* each round follows the order the next round draws its winners from; anything that isn't a clean bracket is listed instead */
  const fin=ms.filter(m=>m.stage==="Final");if(!fin.length||ms.some(m=>!ORDER.includes(m.stage)))return "";
  let top=fin[0];
  if(fin.length>1){const wins=t=>fin.filter(m=>m.winner===t).length,done=fin.every(m=>/complete|not needed/.test(m.status)),A=wins(top.a),B=wins(top.b),open=fin.find(m=>!/complete|not needed/.test(m.status))||fin.filter(m=>m.status==="complete").pop();
    top={...top,id:open.id,first:top.a,totals:top.a&&top.b?{1:A,2:B}:{},winner:done?(A>B?top.a:top.b):null,now:fin.some(m=>m.id===D.current)};}
  let cols=[],cur=[top],seen=0;
  while(cur.length){cols.unshift(cur);seen+=cur.length;cur=cur.flatMap(m=>[m.refA,m.refB]).map(r=>ms.find(x=>"W:"+x.id===r)).filter(Boolean);}
  if(seen!==ms.length-fin.length+1)return "";
  return `<div class="ck-draw ck-panel n${cols.length}">${cols.map((c,k)=>`<section><h4>${e(STAGE[c[0].stage])}${k===cols.length-1&&fin.length>1?", best of "+fin.length:""}</h4><div>${c.map((m,i)=>`<div class="ck-slot">${box(m,k,i)}</div>`).join("")}</div></section>`).join("")}</div>`;
}
function said(m){
  const st=stg(m)+": ",n=t=>t?full(t):"";
  if(m.status==="complete"){const by={};D.overs.filter(o=>o.match===m.id&&!o.dropped&&o.innings<3).forEach(o=>by[o.player]=(by[o.player]||0)+o.runs);const top=Object.entries(by).sort((a,b)=>b[1]-a[1])[0];
    return st+`${n(m.winner)} won ${how(m)}.${top?` Top score ${top[0]} ${top[1]}.`:""}`;}
  return st+(m.a&&m.b?`${n(m.a)} v ${n(m.b)}, `:"")+(m.status==="in progress"?"in play.":m.id===D.current?"up next.":m.status==="not needed"?"not needed.":"to come.");
}
function fixturesView(){
  const P=fxPages();if(!P.length)return {t:"Tournament",h:`<p class="ck-text">No matches yet.</p>`};
  if(S.fx==null)S.fx=Math.max(0,P.findIndex(p=>p.ids.includes(D.current)));
  S.fx=wrap(S.fx,P.length);const g=P[S.fx],m=fx(g.ids.includes(D.current)?D.current:g.ids[g.ids.length-1]),c=(D.info[(m||{}).tour]||{}).champion;
  return {t:"Tournament",h:(P.length>1?cyc("fx",e(g.t)):`<div class="ck-cyc one"><span>${e(g.t)}</span></div>`)+g.h()+`<p class="ck-said" id="ckSaid">${e(g.say?g.say():c?(c==="shared"?"Series shared":full(c)+(D.info[m.tour].kind==="tour"?" won the series":" are the champions")):said(m))}</p>`};
}

/* ---- players ---- */
const COLS=[["Rating",r=>r.rating],["Mat",r=>r.m],["Overs",r=>r.overs],["Runs",r=>r.runs],["Avg",r=>r.avg,f2],["S/R",r=>r.sr,f1],["Best",r=>r.best],["HS",r=>r.hs],["10+",r=>r.big]];
const LONG=["Rating","Matches","Overs","Runs","Average","Strike rate","Best over","High score","10+ overs"];
const val=(c,r)=>(COLS[c][2]||String)(COLS[c][1](r));
const ranked=()=>D.players.map(p=>career(p.name)).sort((a,b)=>COLS[S.sort][1](b)-COLS[S.sort][1](a)||b.rating-a.rating);
function playersView(){
  if(S.player&&D.players.some(p=>p.name===S.player))return profile(S.player);
  return {t:"Player stats",h:cyc("sort",LONG[S.sort])+`<div class="ck-scroll"><table class="ck-t"><tr><th></th><th>Player</th>${COLS.map((c,i)=>`<th><button data-sort="${i}" class="${i===S.sort?"on":""}" title="${LONG[i]}">${c[0]}</button></th>`).join("")}</tr>${ranked().map((r,i)=>
    `<tr class="ck-row" tabindex="0" data-player="${e(r.name)}"><td>${i+1}</td><td><small>${e(r.team)}</small>${e(r.name)}</td>${COLS.map((c,k)=>`<td class="${k===S.sort?"on":""}">${val(k,r)}</td>`).join("")}</tr>`).join("")}</table></div>`,
    note:"Average is runs per over"};
}
const path=n=>(D.players.find(p=>p.name===n)||{}).path||[];
const runUp=c=>{let t=0;return [0,...c.ov.map(o=>t+=o.runs)];};
function profile(name){
  const c=career(name),order=D.players.slice().sort((a,b)=>b.rating-a.rating),rank=order.findIndex(p=>p.name===name)+1;
  const skills=Object.keys(D.cats).map(k=>[k,c.ov.filter(o=>o.cat===k).map(o=>o.runs)]).filter(x=>x[1].length).sort((a,b)=>b[1].length-a[1].length);
  const riv=S.rival&&S.rival!==name?career(S.rival):career((order.find(p=>p.name!==name)||order[0]).name);
  const P=[["Career",()=>attrs(COLS.map((_,i)=>[LONG[i],val(i,c)]).concat(c.balls?[["Fours",c.fours],["Sixes",c.sixes]]:[]))],
    ["By skill",()=>`<table class="ck-t ck-by"><tr><th>Skill</th><th>Overs</th><th>Best</th><th>Avg</th></tr>${skills.map(([k,r])=>`<tr><td>${e(D.cats[k])}</td><td>${r.length}</td><td>${Math.max(...r)}</td><td class="on">${f1(sum(r)/r.length)}</td></tr>`).join("")}</table>`],
    ["Spider",()=>spiderPage(c.ov)],
    ["Form",()=>{const l=c.ov.slice(-12);return graph(bars(l,o=>"v "+(opp(o)||""),o=>o.runs>=10),`Last ${plural(l.length,"over")}, average ${f1(sum(l.map(o=>o.runs))/(l.length||1))}. Red is 10 or more.`);}],
    ["Rating",()=>graph(lines([{v:[1500,...path(name)]}],{zero:false,mark:1500,say:"Rating after each over"}),`Rating after each over. Peak ${Math.max(1500,...path(name))}, now ${c.rating}.`)],
    ["Every over",()=>`<div class="ck-overs">${c.ov.slice().reverse().map(o=>overRow(o,day(o.date),"v "+e(opp(o)||""))).join("")}</div>`],
    ["Compare",()=>cyc("rival",e(riv.name))+graph(lines([{v:runUp(c)},{v:runUp(riv),alt:true}],{say:"Career runs after each over"})+`<div class="ck-key"><span>${e(name)}</span><span class="alt">${e(riv.name)}</span></div>`,"Career runs, over by over")+`<table class="ck-t ck-cmp">${COLS.map((k,i)=>{const a=k[1](c),b=k[1](riv);return `<tr><td class="${a>b?"on":""}">${val(i,c)}</td><th>${LONG[i]}</th><td class="${b>a?"on":""}">${val(i,riv)}</td></tr>`;}).join("")}</table>`]];
  S.pp=wrap(S.pp,P.length);S.rival=riv.name;
  return {t:"Player attributes",h:`<div class="ck-prof"><div>${cyc("player",e(name))}${cyc("pp",P[S.pp][0])}${P[S.pp][1]()}</div>
    <aside><span class="fl">${flag(c.team)}</span><h3>${e(name)}</h3><p>${e(full(c.team))}</p><b>${c.rating}</b><small>Rated ${rank} of ${D.players.length}</small></aside></div>`};
}

/* ---- teams and records ---- */
const teamOrder=()=>D.teams.slice().sort((a,b)=>b.elo-a.elo);
function teamsView(){
  const ts=teamOrder(),t=ts.find(x=>x.id===S.team)||ts[0],l=teamLine(t.id),has=n=>D.players.some(p=>p.name===n),sq=(t.squad&&t.squad.length?t.squad:D.players.filter(p=>p.team===t.id).map(p=>p.name)).map(n=>has(n)?career(n):{name:n});S.team=t.id;
  const ov=kept().filter(o=>o.team===t.id),ms=D.fixtures.filter(m=>m.status==="complete"&&(m.a===t.id||m.b===t.id)),elo=[t.base,...(t.path||[])];
  const P=[["Overview",()=>attrs([["World ranking",ts.indexOf(t)+1],["Elo",`${t.elo} (${t.elo>=t.base?"+":""}${t.elo-t.base})`],["Played",l.m],["Won",l.w],["Lost",l.l],["Run rate",f2(l.rr)],["Net run rate",(l.nrr>=0?"+":"")+f2(l.nrr)]])+
      `<table class="ck-t ck-sq"><tr><th>Squad</th><th>Runs</th><th>Avg</th></tr>${sq.map(p=>!p.overs?`<tr><td>${e(p.name)}</td><td>–</td><td>–</td></tr>`:`<tr class="ck-row" tabindex="0" data-player="${e(p.name)}"><td>${e(p.name)}</td><td>${p.runs}</td><td>${f2(p.avg)}</td></tr>`).join("")}</table>`]];
  if(ms.length){P.push(["Totals",()=>graph(bars(ms.slice(-10).flatMap(m=>{const o=m.a===t.id?m.b:m.a,k=x=>m.totals[m.first===x?1:2]||0;return [{runs:k(t.id),l:t.id},{runs:k(o),l:o,alt:1}];}),o=>o.l,o=>o.alt)+`<div class="ck-key"><span>${e(full(t.id))}</span><span class="alt">Opponents</span></div>`,"Match by match")]);
    P.push(["Elo",()=>graph(lines([{v:elo}],{zero:false,mark:t.base,say:"Elo after each match"}),`Elo after each match. Started at ${t.base}, now ${t.elo}.`)]);}
  if(ov.length)P.push(["Spider",()=>spiderPage(ov)]);
  S.tp=wrap(S.tp,P.length);
  return {t:"Teams",h:`<div class="ck-prof"><div>${cyc("team",e(full(t.id)))}${cyc("tp",P[S.tp][0])}${P[S.tp][1]()}</div>
    <aside class="ck-list"><h4>World rankings</h4>${ts.map((x,i)=>`<button class="ck-row${x.id===t.id?" sel":""}" data-team="${x.id}"><span>${i+1}</span>${flag(x.id)} ${e(full(x.id))}<b>${x.elo}</b></button>`).join("")}</aside></div>`};
}
function recordsView(){
  const ov=kept(),ps=D.players.map(p=>career(p.name)),done=D.fixtures.filter(m=>m.status==="complete"),inn={};
  ov.forEach(o=>{const k=o.match+"|"+o.player;(inn[k]=inn[k]||{p:o.player,o,r:0}).r+=o.runs;});
  const by=(a,f)=>a.slice().sort((x,y)=>f(y)-f(x)).slice(0,10);
  const R=[["Most runs",by(ps,p=>p.runs).map(p=>[p.name,`${p.overs} overs`,p.runs,p.name])],
    ["Biggest overs",by(ov,o=>o.runs).map(o=>[o.player,`${D.cats[o.cat]||o.cat} v ${opp(o)||""}, ${day(o.date)}`,o.runs,o.player])],
    ["Highest match scores",by(Object.values(inn),x=>x.r).map(x=>[x.p,`v ${opp(x.o)||""}, ${stg(fx(x.o.match)).toLowerCase()}`,x.r,x.p])],
    ["Best averages",by(ps.filter(p=>p.overs>=2),p=>p.avg).map(p=>[p.name,`${p.overs} overs`,f2(p.avg),p.name])],
    ["Highest totals",by(done.flatMap(m=>[[m.first,m.totals[1],m],[m.second,m.totals[2],m]]).filter(x=>x[1]!=null),x=>x[1]).map(x=>[full(x[0]),stg(x[2])+" v "+(x[2].first===x[0]?x[2].second:x[2].first),x[1]])],
    ["By skill",Object.keys(D.cats).map(k=>{const r=ov.filter(o=>o.cat===k).map(o=>o.runs);return r.length?[D.cats[k],`${r.length} overs, best ${Math.max(...r)}, average ${f1(sum(r)/r.length)}`,sum(r)]:null;}).filter(Boolean).sort((a,b)=>b[2]-a[2])]];
  const wk={};ov.forEach(o=>{const d=new Date(o.date+"T12:00:00");d.setDate(d.getDate()-(d.getDay()+6)%7);const k=d.toLocaleDateString("en-CA");(wk[k]=wk[k]||[]).push(o.runs);});
  const top=Math.max(12,...ov.map(o=>o.runs)),n=r=>ov.filter(o=>Math.max(0,o.runs)===r).length,wks=Object.keys(wk).sort().slice(-12);
  const G=!ov.length?[]:[["Spider",()=>spiderPage(ov)],
    ["Runs each week",()=>graph(bars(wks.map(k=>({runs:sum(wk[k]),k})),o=>day(o.k)),"Weeks starting Monday. "+plural(ov.length,"over")+", "+sum(ov.map(o=>o.runs))+" runs in all.")],
    ["How overs score",()=>graph(bars(Array.from({length:top+1},(_,r)=>({runs:n(r),r})),o=>o.r,o=>o.r>=10),`Overs at each score. The average over is ${f1(sum(ov.map(o=>o.runs))/ov.length)}.`)]];
  S.rec=wrap(S.rec,R.length+G.length);
  if(S.rec>=R.length)return {t:"Records",h:cyc("rec",G[S.rec-R.length][0])+G[S.rec-R.length][1]()};
  return {t:"Records",h:cyc("rec",R[S.rec][0])+`<div class="ck-scroll"><table class="ck-t ck-rec">${R[S.rec][1].map((r,i)=>`<tr class="ck-row"${r[3]?` tabindex="0" data-player="${e(r[3])}"`:""}><td>${i+1}</td><td>${e(r[0])}</td><td>${e(r[1])}</td><td class="on">${r[2]}</td></tr>`).join("")}</table></div>`};
}

/* ---- the front menu ---- */
const GLYPH={C:"M34 10H13L6 17V53L13 60H34",R:"M6 60V10H29L36 17V28L29 35H6M23 36L35 60",I:"M6 10V60",K:"M6 10V60M34 11L14 35L35 59",E:"M34 10H6V60H34M7 35H28",T:"M4 10H36M20 10V60",A:"M6 60V17L13 10H29L36 17V60M7 38H35",S:"M35 10H13L6 17V28L13 35H29L36 42V53L29 60H7",P:"M6 60V10H29L36 17V31L29 38H7",O:"M13 10H29L36 17V53L29 60H13L6 53V17Z",0:"M13 10H29L36 17V53L29 60H13L6 53V17Z",7:"M6 10H36L19 60"," ":""};
const LOGO=(()=>{let x=8;const w={I:27,T:51,R:56,C:52,K:54,E:52," ":20},put=(t,c)=>[...t].map(k=>{const g=`<path transform="translate(${k==="I"?x+1:x} 6)" d="${GLYPH[k]}"/>`;x+=w[k]||55;return g;}).join("");
  const a=put("EA SPORTS"),b=(x+=10,put("07")),lay=(g,k)=>[21,16,11].map((n,i)=>`<g class="${k}${i}" stroke-width="${n}">${g}</g>`).join("");
  return `<div class="ck-logo"><small>Gamify Cup</small><svg viewBox="0 0 ${x+2} 84" role="img" aria-label="EA Sports 07"><defs><linearGradient id="ckl" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="76"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#8f978f"/><stop offset="1" stop-color="#eef1ee"/></linearGradient><linearGradient id="ckr" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="76"><stop offset="0" stop-color="#ef3a35"/><stop offset="1" stop-color="#a50b10"/></linearGradient></defs><g fill="none" stroke-miterlimit="6" stroke-linecap="square">${lay(a,"w")}${lay(b,"r")}</g></svg></div>`;})();
const BALL=`<img class="ck-ball" src="ball.jpg" alt="">`;
/* ---- the calendar: one tournament a month ---- */
function upcomingView(){
  const t=U().GA?U().GA.TODAY_S:new Date().toISOString().slice(0,10),[y,mo]=t.split("-").map(Number),plan=D.calendar||[],on=fx(D.current),live=on&&on.tour!=="EXH"?D.tours[on.tour]:"";
  const M=Array.from({length:7},(_,i)=>{const d=new Date(Date.UTC(y,mo-1+i,1));return {id:d.toISOString().slice(0,7),name:d.toLocaleString("en",{month:"long",year:"numeric",timeZone:"UTC"})};});
  const later=plan.filter(p=>p.month>M[6].id).map(p=>({id:p.month,name:new Date(p.month+"-01T00:00Z").toLocaleString("en",{month:"long",year:"numeric",timeZone:"UTC"})}));
  const row=(m,i)=>{const p=plan.filter(p=>p.month===m.id),L=[...(!i&&live?[{name:live,format:"In play",go:1}]:[]),...p];
    return `<tr class="ck-row${!i&&live?" now":""}"${!i&&live?' tabindex="0" data-match="'+e(D.current)+'"':""}><td>${m.name}</td><td>${L.length?L.map(x=>e(x.name)).join("<br>"):`<i>Open</i>`}</td><td>${L.map(x=>e(x.format||"")).join("<br>")}</td></tr>`;};
  return {t:"Upcoming",h:`<table class="ck-t ck-cal"><tr><th>Month</th><th>Tournament</th><th>Format</th></tr>${M.concat(later).map(row).join("")}</table>${plan.length?"":`<p class="ck-said">Nothing planned yet. One tournament a month goes here.</p>`}`};
}
/* ---- the front menu ---- */
function menuView(){
  return {t:"",tick:MENU[S.sel][2],h:`<div class="ck-front">${LOGO}<nav>${MENU.map((m,i)=>`<button class="ck-row${i===S.sel?" sel":""}" data-go="${m[0]}" data-i="${i}">${m[1]}</button>`).join("")}</nav></div>${BALL}`,hud:D.current?hud(fx(D.current)):""};
}

/* ---- shell ---- */
const VIEW={menu:menuView,match:matchView,fixtures:fixturesView,upcoming:upcomingView,players:playersView,teams:teamsView,records:recordsView};
const PAST=[];let byKey=false,shown="";
const rowsOf=()=>[...document.querySelectorAll("#cricketApp .ck-row[tabindex],#cricketApp button.ck-row")];
function back(){const p=PAST.pop();if(p){Object.assign(S,p.s);render();if(byKey&&rowsOf()[p.at])rowsOf()[p.at].focus();}else{S.scr="menu";render();}scrollTo(0,0);}
function go(scr,o){PAST.push({s:{...S},at:rowsOf().indexOf(document.activeElement)});Object.assign(S,{player:null,match:null,mp:0,pp:0,fx:null,tp:0},o||{},{scr});render();scrollTo(0,0);if(byKey&&scr!=="match"){const r=rowsOf();(r.find(x=>x.matches(".now,.sel"))||r[0]||document.body).focus();}}
function step(k,by){
  if(k==="sort")S.sort=wrap(S.sort+by,COLS.length);
  else if(k==="player"||k==="rival"){const l=D.players.slice().sort((a,b)=>b.rating-a.rating).map(p=>p.name).filter(n=>k==="player"||n!==S.player);S[k]=l[wrap(l.indexOf(S[k])+by,l.length)];}
  else if(k==="team"){const l=teamOrder().map(t=>t.id);S.team=l[wrap(l.indexOf(S.team)+by,l.length)];}
  else S[k]=(S[k]||0)+by;
  const at=rowsOf().indexOf(document.activeElement);render();
  if(byKey&&rowsOf()[at])rowsOf()[at].focus();
}
const q0=h=>/data-bat=/.test(h);
const leave=()=>{unlink();document.body.classList.remove("picking");game("ghosts");};
function render(){
  const root=q("#cricketApp"),act=document.activeElement,held=act&&act.dataset&&act.dataset.f&&root.contains(act)?[act.dataset.f,act.selectionStart]:null,v=D?VIEW[S.scr]():{t:"",h:`<p class="ck-text">${err?e(err):"Loading"}</p>`};
  const picking=PICK&&v.live&&!!q0(v.h);root.className="ck-"+S.scr+(v.live?" ck-live":"")+(picking?" ck-picking":"");document.body.classList.toggle("picking",picking);
  root.innerHTML=`<div class="ck-top"><h1>${v.t||"Main menu"}</h1>${v.tick?`<p id="ckTick">${e(v.tick)}</p>`:v.live&&window.CALL&&CALL.text().length?`<p class="ck-call" aria-live="polite"><button data-call title="Hear it again">${CALL.text().map(l=>`<span class="${l.who}">${e(l.text)}</span>`).join(" ")}</button></p>`:""}</div>
    <div class="ck-mid" data-ghost="${e(v.t||"EA Sports 07")}"><div class="ck-in">${v.h}</div></div>
    ${v.hud||""}<div class="ck-foot"><span>${v.note?e(v.note):""}</span>${S.scr==="menu"?"<span>Arrows to choose, Enter to select</span>":`<button data-back>Back</button>`}</div>`;
  if(window.TRAX)TRAX.mount(q(".ck-foot"));
  const on=(s,f)=>root.querySelectorAll(s).forEach(b=>b.addEventListener("click",ev=>f(b,ev)));
  on("[data-go]",b=>go(b.dataset.go));
  root.querySelectorAll("[data-go]").forEach(b=>{const f=()=>{S.sel=+b.dataset.i;root.querySelectorAll("[data-go]").forEach(x=>x.classList.toggle("sel",x===b));q("#ckTick").textContent=MENU[S.sel][2];};b.onmouseenter=f;b.onfocus=f;});
  on("[data-player]",b=>go("players",{player:b.dataset.player}));
  on("[data-match]",b=>go("match",{match:b.dataset.match}));
  on("[data-team]",b=>S.scr==="teams"?(S.team=b.dataset.team,render()):go("teams",{team:b.dataset.team}));
  on("[data-sort]",b=>{S.sort=+b.dataset.sort;render();});
  on("[data-cyc]",b=>step(b.dataset.cyc,+b.dataset.by));
  on("[data-back]",back);
  on("[data-time]",b=>time(b.dataset.time,defaults(fx(D.current)).mins));if(CLK)keep();
  on("[data-call]",()=>CALL.again());
  on("[data-save]",save);on("[data-bat]",b=>choose(b.dataset.bat));on("[data-nopick]",leave);on("[data-unlink]",()=>{unlink();render();});on("[data-again]",()=>play(DONE.todo));
  root.querySelectorAll("[data-bat]").forEach(b=>b.onmouseenter=()=>b.focus({preventScroll:true}));
  on("[data-list]",()=>{F.fresh="";DONE=null;render();});on("[data-undo]",undo);
  on("[data-set]",b=>{F[b.dataset.set]=!F[b.dataset.set];render();if(F.more&&b.dataset.set==="more")q('[data-f="topic"]').focus();});
  root.querySelectorAll("[data-pick]").forEach(x=>x.onchange=()=>{const k=x.dataset.pick,v=x.value;
    if(k==="who"){F.who=v==="+"?null:v;F.fresh=v==="+"?" ":"";}else F[k]=k==="mins"?+v:v;
    if(k==="cat")F.mins=null;
    if(k==="mins"&&CLK){CLK.mins=+v;CLK.rung=left()<=0;arm();}
    render();const to=q(v==="+"?'[data-f="fresh"]':'[data-f="typed"]');if(to&&(v==="+"||MOUSE))to.focus();});
  root.querySelectorAll("[data-f]").forEach(i=>{i.oninput=()=>{if(RATED.includes(i.dataset.f)&&!typedHere(i.dataset.f)){const t=task(),a=axis(i.dataset.f);if(t)[a,a+"_what"].forEach(k=>F[k]=ofTask(t,k));F.rated+=" "+a;}F[i.dataset.f]=i.value;if(i.dataset.f==="fresh"&&!i.value)F.fresh=" ";
    if(i.dataset.f==="typed"){const c=i.value.replace(/[^\d-]/g,"").replace(/(.)-/g,"$1");if(c!==i.value)i.value=c;F.typed=c;q("[data-save]").classList.toggle("on",okRuns());}if(CLK)keep();};if(i.dataset.f==="fresh")i.value=i.value.trimStart();});
  if(held){const i=q(`[data-f="${held[0]}"]`);if(i){i.focus();try{i.setSelectionRange(held[1],held[1]);}catch(x){}}}
  const first=q("[data-bat]");if(first&&MOUSE&&isOn()&&!root.contains(document.activeElement))first.focus({preventScroll:true});
  const runs=q('[data-f="typed"]');if(runs&&MOUSE&&isOn()&&q("#scrim").hidden&&!root.contains(document.activeElement))runs.focus({preventScroll:true});
  root.querySelectorAll("[data-match]").forEach(b=>b.onmouseenter=b.onfocus=()=>{const t=q("#ckSaid");if(t)t.textContent=said(fx(b.dataset.match));});
  const box=root.querySelector(".ck-scroll"),col=box&&box.querySelector("th button.on");
  if(col&&box.scrollWidth>box.clientWidth)box.scrollLeft=Math.max(0,col.parentNode.offsetLeft+col.parentNode.offsetWidth-box.clientWidth);
}
/* Arrows move the grey bar. Right flips to the next page; left flips back, and from the first page leaves the screen.
   Shift+Left or Esc always leaves. */
const atStart=k=>k==="team"?teamOrder()[0].id===S.team:!S[k];
document.addEventListener("keydown",ev=>{
  if(!isOn()||!D||ev.metaKey||ev.ctrlKey||ev.altKey||!q("#scrim").hidden)return;
  const bats=[...document.querySelectorAll("[data-bat]")];
  if(bats.length){                        // choosing who bats
    if(ev.key==="Escape"){ev.preventDefault();leave();}
    else if(/^Arrow(Up|Down|Left|Right)$/.test(ev.key)){ev.preventDefault();bats[wrap(bats.indexOf(document.activeElement)+(/Up|Left/.test(ev.key)?-1:1),bats.length)].focus();}
    return;
  }
  const K=ev.key,el0=ev.target,runs=q('[data-f="typed"]');
  if(el0&&el0.matches&&el0.matches("select")){if(K==="Escape")el0.blur();return;}
  if(el0&&el0.matches&&el0.matches("input")){       // an empty runs field lets the arrows and Esc through
    if(K==="Enter"){ev.preventDefault();byKey=true;save();return;}
    if(K==="Escape"&&el0.dataset.f==="fresh"){ev.preventDefault();F.fresh="";render();return;}
    if(K==="Escape"&&el0.value){ev.preventDefault();el0.value="";el0.oninput();return;}
    if(el0!==runs||el0.value||!/^(Arrow(Left|Right)|Escape)$/.test(K))return;
  }else if(runs&&/^[\d-]$/.test(K)){runs.focus();return;}
  if(!/^(Arrow(Up|Down|Left|Right)|Escape|Enter)$/.test(K))return;
  byKey=true;const rows=rowsOf(),el=document.activeElement,i=rows.indexOf(el),menu=S.scr==="menu";
  const cs=[...document.querySelectorAll("#cricketApp [data-cyc]")].map(x=>x.dataset.cyc),page=cs.includes("pp")?"pp":cs.includes("tp")?"tp":cs[0];
  const cell=(c,r)=>document.querySelector(`#cricketApp [data-c="${c}"][data-r="${r}"]`),c=el.dataset&&el.dataset.c!=null?+el.dataset.c:null,r=c==null?0:+el.dataset.r;
  if(K==="Enter"){if(i>=0&&rows[i].tagName==="TR")rows[i].click();else if(i<0&&menu&&el===document.body)go(MENU[S.sel][0]);return;}
  ev.preventDefault();
  if(K==="Escape"||(K==="ArrowLeft"&&ev.shiftKey)){if(!menu)back();return;}
  if(K==="ArrowUp"||K==="ArrowDown"){const d=K==="ArrowDown"?1:-1;
    if(c!=null){(cell(c,r+d)||el).focus();return;}
    if(!rows.length){if(S.scr==="players"&&S.player)step("player",d);return;}
    rows[wrap(i<0?(menu?S.sel+d:d>0?0:-1):i+d,rows.length)].focus();return;}
  const right=K==="ArrowRight";
  if(menu){if(right)go(MENU[S.sel][0]);return;}
  if(c!=null){const to=right?cell(c+1,r>>1):cell(c-1,r*2);if(to){to.focus();return;}}
  if(page&&(right||!atStart(page)))step(page,right?1:-1);else if(!right)back();
});
function save(){if(okRuns())playOver(+F.typed);else{const r=q('[data-f="typed"]');if(r)r.focus();}}
document.addEventListener("pointerdown",()=>{byKey=false;heard();if(CLK&&CLK.from&&!bell)wake();});
document.addEventListener("keydown",heard,true);
/* the phone reads the file from your repo; the Mac loads it as a script (file:// can't fetch) */
async function load(){
  const H=window.GAUI&&window.GAUI.Host;
  if(H&&H.kind==="github"){
    const t=(await window.GAUI.GH.read(window.GAUI.GH.settings(),"data/cricket.js")).text,i=t.indexOf("window.CRICKET=");
    if(i<0)throw new Error("No cricket data in your repo yet.");
    return JSON.parse(t.slice(i+15).trim().replace(/;$/,""));
  }
  await new Promise((ok,no)=>{const s=document.createElement("script");s.src="../data/cricket.js?"+Date.now();s.onload=()=>{s.remove();ok();};s.onerror=()=>{s.remove();no(new Error("Can't find data/cricket.js."));};document.head.appendChild(s);});
  return window.CRICKET;
}
let raw="",RAW=null;
/* the file's data plus the overs entered in the app, from the entries as they are now */
function sync(){
  if(!RAW)return;
  const G=U().loaded&&U().GA,d=LV.merge(RAW,G?G.allRows():RAW.overs.filter(o=>o.ga).map(o=>({id:o.ga}))),t=G&&task(),s=JSON.stringify(d)+(why()?0:1)+(t?JSON.stringify(RATED.map(k=>ofTask(t,k))):"");      // the open over also shows its to-do's ratings
  if(s===shown&&D)return;
  shown=s;D=d;if(isOn()){render();greet();}
}
async function refresh(){
  try{const d=await load(),s=JSON.stringify(d);err="";if(s!==raw){raw=s;RAW=d;}}catch(x){err="Couldn't load the cricket data. "+(x&&x.message||x);if(D)return;render();return;}
  sync();
}
const isOn=()=>document.body.classList.contains("cricket");
function game(which){
  const c=which==="cricket";
  if(!c){PICK=false;document.body.classList.remove("picking");}
  document.body.classList.toggle("cricket",c);q("#cricketApp").hidden=!c;
  document.querySelectorAll("[data-game]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.game===which)));
  q('meta[name="theme-color"]').content=c?"#000000":"#0b0807";
  try{localStorage.setItem("ga.game",which);}catch(x){}
  if(c){render();refresh();}
  if(window.CALL&&!c)CALL.hush();
  if(window.TRAX)c?TRAX.open():TRAX.sync();
  if(c)greet();
}
document.querySelectorAll("[data-game]").forEach(b=>b.onclick=()=>game(b.dataset.game));
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&isOn())refresh();});
window.CK={play,game,refresh,go,step,sync};
let was="";try{was=localStorage.getItem("ga.game")||"";}catch(x){}
const H=window.GAUI&&window.GAUI.Host;
if(was==="cricket"&&!(H&&H.kind==="github"&&!H.ready()))game("cricket");
})();
