/* ===========================================================================
   CHESS — a second game beside Ghost Academy, for people with game:"chess" in config.js.
   One piece of work = one player's session in a game, scored by accuracy. The rules are in
   chess-live.js, the players and tournaments in data/chess.js, and every session is a Ghost
   Academy entry, so its time counts there too. The look follows lichess.org's game page.
   =========================================================================== */
"use strict";
(function(){
const L=window.ChessLive,q=(s,r)=>(r||document).querySelector(s),U=()=>window.GAUI||{},G=()=>U().GA;
const e=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let DATA=null,D=null,err="";
const S={scr:"play",game:null,player:null,tour:null,casual:null,ply:null,pick:false,ca:null,cb:null};
const F={cat:"",mins:0,acc:"",topic:"",courage:"",courage_what:"",output:"",output_what:"",more:false,todo:null};
const TIMES=[5,10,15,25,30,45,60,90,120],MOUSE=matchMedia("(hover:hover)").matches;
let DONE=null;                                       // the session just saved: {id, line, state, err}

/* ---- pieces: Colin M.L. Burnett's set (the one Lichess and Wikipedia use; BSD / GPL / CC BY-SA 3.0) ---- */
const PIECE={
 P:'<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/>',
 N:'<path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/><path class="i" d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z"/>',
 B:'<path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z"/><path class="l" d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5"/>',
 R:'<path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3"/><path d="M31 17v12.5H14V17"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/><path class="l" d="M11 14h23M12 35.5h21M13 31.5h19M14 29.5h17M14 16.5h17"/>',
 Q:'<path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1 2.5-1 2.5-1.5 1.5 0 2.5 0 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/><path class="l" d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0"/><circle cx="6" cy="12" r="2"/><circle cx="14" cy="9" r="2"/><circle cx="22.5" cy="8" r="2"/><circle cx="31" cy="9" r="2"/><circle cx="39" cy="12" r="2"/>',
 K:'<path class="n" d="M22.5 11.63V6M20 8h5"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/><path class="l" d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0"/>',
};
const pieceSvg=c=>`<g class="p ${c===c.toUpperCase()?"w":"b"}">${PIECE[c.toUpperCase()]}</g>`;
const mini=c=>`<svg class="ch-mini" viewBox="0 0 45 45" aria-hidden="true">${pieceSvg(c)}</svg>`;
function board(p,slide){
  let s="";
  for(let i=0;i<64;i++){const x=i%8*45,y=(i>>3)*45,dark=(i%8+(i>>3))%2;
    s+=`<rect x="${x}" y="${y}" width="45" height="45" class="${dark?"d":"t"}"/>`;
    if(i===p.from||i===p.to)s+=`<rect x="${x}" y="${y}" width="45" height="45" class="hl"/>`;
    if(L.inCheck(p.b,p.w)&&p.b[i]===(p.w?"K":"k"))s+=`<circle cx="${x+22.5}" cy="${y+22.5}" r="22" fill="url(#chCheck)"/>`;}
  for(let i=0;i<8;i++)s+=`<text x="${i*45+3}" y="357" class="${i%2?"d":"t"}">${"abcdefgh"[i]}</text><text x="357" y="${i*45+9}" text-anchor="end" class="${i%2?"d":"t"}">${8-i}</text>`;
  p.b.forEach((c,i)=>{if(c!==".")s+=`<g transform="translate(${i%8*45} ${(i>>3)*45})">${slide&&i===p.to&&p.from>=0?`<g class="mv" style="--x:${(p.from%8-i%8)*45}px;--y:${((p.from>>3)-(i>>3))*45}px">${pieceSvg(c)}</g>`:pieceSvg(c)}</g>`;});
  return `<svg class="ch-board" viewBox="0 0 360 360" role="img" aria-label="Chess board"><defs><radialGradient id="chCheck"><stop offset="0" stop-color="#f00"/><stop offset=".4" stop-color="#e70000" stop-opacity=".8"/><stop offset="1" stop-color="#a90000" stop-opacity="0"/></radialGradient></defs>${s}</svg>`;
}

/* ---- the clock: counts down from the minutes picked, then up as "+1:05". Saving never needs it. ---- */
let CLK=null,bell=null,ticker=0,alarm=null,native=false;       // CLK: {mins, used, from (0 = paused), rung}
const keep=()=>{try{CLK?localStorage.setItem("ga.chess",JSON.stringify({CLK,F,casual:S.casual,game:S.game})):localStorage.removeItem("ga.chess");}catch(x){}};
const left=()=>CLK.mins*60000-CLK.used-(CLK.from?Date.now()-CLK.from:0);
const face=ms=>{const s=ms>0?Math.ceil(ms/1000):Math.floor(-ms/1000),p=n=>String(n).padStart(2,"0"),h=Math.floor(s/3600),m=Math.floor(s/60)%60;return (ms>0?"":"+")+(h?h+":":"")+p(m)+":"+p(s%60);};
const wake=()=>{try{bell=bell||new AudioContext();bell.resume();}catch(x){}};
function tick(){
  if(!CLK||!CLK.from){clearInterval(ticker);ticker=0;return;}
  if(!ticker)ticker=setInterval(tick,500);
  const c=q("#chessApp [data-clock]"),up=left()<=0;
  if(c){c.textContent=face(left());c.classList.toggle("up",up);const b=q("#chessApp .ch-bar i");if(b)b.style.width=Math.max(0,left()/CLK.mins/600)+"%";
    if(S.ply==null&&q("#chessApp .ch-live")){const g=game(),n=plyOf(g);if(n!==shownPly)paintBoard(g);}}
  if(up&&!CLK.rung){CLK.rung=true;keep();ring();}
}
function arm(){
  const h=window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.ga;if(!h)return;
  h.postMessage({op:"alarm",at:CLK&&CLK.from&&left()>0?Date.now()+left():0}).then(()=>{native=true;},()=>{native=false;});
}
function ring(){
  if(native){alarm={at:Date.now(),native};return;}
  if(!bell)return;hush();bell.resume();
  const o=bell.createOscillator(),g=bell.createGain(),t=bell.currentTime+.05;o.type="square";o.frequency.value=1600;o.connect(g).connect(bell.destination);g.gain.value=0;
  for(let n=0;n<20;n++)for(let b=0;b<3;b++){const a=t+n+b*.16;g.gain.setValueAtTime(0,a);g.gain.linearRampToValueAtTime(.4,a+.004);g.gain.setValueAtTime(.4,a+.09);g.gain.linearRampToValueAtTime(0,a+.095);}
  const me=alarm={o,at:Date.now()};o.onended=()=>{if(alarm===me)alarm=null;};o.start(t);o.stop(t+20);
}
function hush(){const a=alarm;alarm=null;if(a){if(a.native)arm();else try{a.o.stop();}catch(x){}}}
const heard=()=>{if(alarm&&Date.now()-alarm.at>900)hush();};
/* a wooden piece set down on the board */
function tok(){
  if(!bell)return;try{const t=bell.currentTime,n=bell.sampleRate*.06|0,b=bell.createBuffer(1,n,bell.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/n*9);
    const s=bell.createBufferSource(),f=bell.createBiquadFilter(),g=bell.createGain();f.type="bandpass";f.frequency.value=900;f.Q.value=1.4;g.gain.value=.9;s.buffer=b;s.connect(f).connect(g).connect(bell.destination);s.start(t);}catch(x){}
}
function time(k){
  hush();const g=game();
  if(k==="start"){wake();tok();CLK=CLK||{mins:defaults(g).mins,used:0,from:0,rung:false};if(!CLK.from)CLK.from=Date.now();}
  else if(k==="pause"){if(CLK.from)CLK.used+=Date.now()-CLK.from;CLK.from=0;}
  else{F.mins=CLK.mins;CLK=null;}
  keep();render();tick();arm();
}

/* ---- which game is on ---- */
const why=()=>{const k=U().Host&&U().Host.kind;return !k||k==="browser"?"Open Ghost Academy to play.":!U().loaded?"Loading your entries":"";};
function game(){
  if(S.game)return D.by.get(S.game)||null;
  if(S.casual){const id=S.casual.id,g=D.by.get(id);return g||{id,tour:null,stage:"Casual",white:S.casual.w,black:S.casual.b,side:"w",n:1,s:[],w:null,b:null,casual:true};}
  return D.current;
}
const isCasual=g=>!g.tour,elo=n=>{const p=D.players.get(n);return p?Math.round(p.elo):"";},half=x=>x===.5?"½":Number.isInteger(x)?String(x):Math.floor(x)?Math.floor(x)+"½":"½";
const score=g=>g.res===.5?"½–½":g.res?"1–0":"0–1";
const verdict=g=>!g.done?"":g.res===.5&&!g.winner?`Draw. ${g.w} and ${g.b} are within ${D.within}`:g.toss?`${g.w} v ${g.b} is a draw. ${g.winner} wins the toss`:`${g.winner} wins, ${Math.max(g.w,g.b)} to ${Math.min(g.w,g.b)}`;
/* what the player whose turn it is has to do, in plain words */
function needs(g){
  const W=D.within,w=g.s.filter(x=>x.side==="w"),b=g.s.filter(x=>x.side==="b"),on=g.side==="w"?g.white:g.black,k=g.n;
  if(!g.s.length)return `${k>1?k+" turns":"One turn"} each. The higher ${k>1?"average":"score"} wins; within ${W} is a ${g.ko?"draw, decided by a toss":"draw"}.`;
  if(g.side==="w"||b.length<k-1)return `${g.white} ${g.w}%, ${g.black} ${g.b==null?"yet to play":g.b+"%"}. ${k} turns each.`;
  const had=b.reduce((t,x)=>t+x.acc,0),at=x=>Math.round((had+x)/k*10)/10-g.w,A=[...Array(101).keys()],win=A.find(x=>at(x)>W+1e-9),dr=A.find(x=>Math.abs(at(x))<=W+1e-9),top=win==null?100:win-1;
  const d=dr==null?"":dr===top?`${dr}%`:`${dr} to ${top}%`;
  return [win!=null?`${win}% or more wins`:"",d?`${d} ${g.ko?"goes to a toss":"is a draw"}`:"",dr==null&&win==null?"can no longer catch up":""].filter(Boolean).join(", ")+".";
}
const tourOf=g=>D.tours.find(t=>t.id===g.tour);
const refName=r=>{const m=/^([WLT]):(.+)$/.exec(r);if(!m)return r;if(m[1]==="T"){const [s,n]=m[2].split(":");return `No. ${n} in ${s}`;}const g=D.by.get(m[2]);return (m[1]==="W"?"Winner of ":"Loser of ")+(g&&g.white&&g.black?`${g.white.split(" ").pop()} – ${g.black.split(" ").pop()}`:m[2].split("-").pop());};
/* how far the famous game has got: with every session, and with the clock while it runs */
function plyOf(g){
  const P=L.positions(L.famousFor(D,g)),all=g.n*2,run=CLK&&!g.done?Math.min(1,Math.max(0,1-left()/(CLK.mins*60000))):0;
  return g.done?P.length-1:Math.min(P.length-1,Math.round((P.length-1)*Math.min(.98,(Math.min(g.s.length,all-.02)+run)/all)));
}
const rowsGA=()=>U().loaded&&G()?G().allRows():[];
const task=()=>F.todo?rowsGA().find(x=>x.id===F.todo&&!x.gone)||null:null;
const taskName=t=>t.note||t.courage_what||t.output_what||t.category||"this to-do";
const tm=h=>h>0&&h<1?Math.round(h*60)+"m":+h.toFixed(2)+"h";
const soFar=t=>{const p=G().plannedOf(t),s=G().spentOf(t.id);return p?`${s?tm(s):"0m"} of ${tm(p)}`:s?tm(s):"";};
function defaults(){
  const ss=D.sessions,used=[...new Set(ss.slice().reverse().map(s=>s.cat))],cats=[...new Set([...used,...(G()?G().SUB_LIST:[])])],t=task();
  if(t&&t.category&&!cats.includes(t.category))cats.unshift(t.category);
  const cat=F.cat||(t&&t.category)||cats[0]||"Others",prev=ss.filter(s=>s.cat===cat).pop();
  return {cats,cat,mins:CLK?CLK.mins:F.mins||(prev&&TIMES.includes(prev.mins)?prev.mins:25)};
}

/* ---- screens ---- */
let shownPly=-1;
function paintBoard(g){
  const i=L.famousFor(D,g),P=L.positions(i),was=shownPly,n=shownPly=S.ply==null?plyOf(g):Math.max(0,Math.min(P.length-1,S.ply)),b=q("#chessApp .ch-bd");if(!b)return;
  b.innerHTML=board(P[n],n>was);
  const m=q("#chessApp .ch-moves");if(m){let h="";for(let k=1;k<P.length&&k<=Math.max(n,plyOf(g));k+=2)h+=`<i>${(k+1)/2}</i>${[k,k+1].map(j=>j<P.length&&j<=Math.max(n,plyOf(g))?`<button data-ply="${j}"${j===n?' class="on"':""}>${P[j].san}</button>`:"<span></span>").join("")}`;
    m.innerHTML=h||`<p>The pieces move as the work gets done.</p>`;m.querySelectorAll("[data-ply]").forEach(x=>x.onclick=()=>{const j=+x.dataset.ply;S.ply=j===plyOf(g)?null:j;paintBoard(g);});
    const on=q(".on",m);m.scrollTop=on?on.offsetTop-m.clientHeight/2:0;}
}
const ICON={start:"M6 4l10 6-10 6z",pause:"M6 4h3v12H6zM11 4h3v12h-3z",stop:"M5 5h10v10H5z"};
const tbtn=(k,t)=>`<button data-time="${k}" title="${t}" aria-label="${t}"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="${ICON[k]}"/></svg></button>`;
const field=(k,ph,x)=>`<input data-f="${k}" value="${e(F[k])}" placeholder="${ph}" aria-label="${ph}" autocomplete="off" ${x||""}>`;
const pick=(k,label,opts,on)=>`<label class="ch-pick"><select data-pick="${k}" aria-label="${label}">${opts.map(([v,t])=>`<option value="${e(v)}"${String(v)===String(on)?" selected":""}>${e(t)}</option>`).join("")}</select></label>`;
const okAcc=()=>/^\d{1,3}$/.test(F.acc)&&+F.acc<=100;
const link=n=>`<button class="ch-name" data-player="${e(n)}">${e(n)}</button>`;
function side(g,s,ready){
  const n=s==="w"?g.white:g.black,acc=s==="w"?g.w:g.b,on=!g.done&&g.side===s&&ready,c=on&&CLK,last=g.s.filter(x=>x.side===s).pop(),m=on||!last?defaults().mins:last.mins;
  const ch=g.change?g.change[s==="w"?0:1]:null,won=g.done&&(g.winner===n),pt=g.done?(s==="w"?g.res:1-g.res):null;
  return `<div class="ch-side ${s}${on?" on":""}"><div class="ch-clock"><b${c?" data-clock":""}${c&&left()<=0?' class="up"':""}>${c?face(left()):m?face(m*60000):"–"}</b></div>
    ${on?`<div class="ch-bar"><i style="width:${c?Math.max(0,left()/CLK.mins/600):100}%"></i></div>`:""}
    <div class="ch-who"><i class="${s}"></i>${link(n)}<em>${g.elo?Math.round(g.elo[s==="w"?0:1]+ch):elo(n)}${ch!=null?` <span class="${ch>=0?"up":"dn"}">${ch>=0?"+":"−"}${Math.abs(ch)}</span>`:""}</em>${acc!=null?`<b class="${won?"won":""}">${acc}%</b>`:pt!=null?`<b>${half(pt)}</b>`:""}</div></div>`;
}
function entry(g){
  const d=defaults(),t=task(),n=g.side==="w"?g.white:g.black;
  return `<div class="ch-entry"><p class="ch-turn"><b>${e(n)}’s turn</b>${e(needs(g))}</p>
    <div class="ch-line">${pick("cat","Work",d.cats.map(c=>[c,c]),d.cat)}<label class="ch-acc">${field("acc","Accuracy",'inputmode="numeric" maxlength="3" enterkeyhint="done"')}<span>%</span></label></div>
    ${F.more?`<div class="ch-more">${field("topic","What you did")}${field("courage","Courage",'inputmode="decimal" title="0.25 to 5"')+field("courage_what","The scary thing")+field("output","Output",'inputmode="decimal" title="0.25 to 5"')+field("output_what","What went out")}</div>`:""}
    ${t?`<p class="ch-for"><span>For <b>${e(taskName(t))}</b></span>${soFar(t)?`<span>${soFar(t)}</span>`:""}<button data-unlink title="Play this without the to-do">Unlink</button></p>`:""}
    <div class="ch-acts">${pick("mins","Minutes",TIMES.map(m=>[m,`${m} min · ${L.control(m)}`]),d.mins)}<span class="ch-time">${CLK&&CLK.from?tbtn("pause","Pause clock"):tbtn("start",CLK?"Resume clock":"Start clock")}${CLK?tbtn("stop","Stop and reset clock"):""}</span><button data-more>${F.more?"Less":"Add detail"}</button><button data-save${okAcc()?' class="on"':""}>Save</button></div></div>`;
}
function after(){
  if(!DONE)return "";
  const can=!DONE.err&&DONE.id&&U().mine&&U().mine(DONE.id)&&rowsGA().some(r=>r.id===DONE.id);
  return `<p class="ch-done${DONE.err?" bad":""}" role="status">${e(DONE.err||DONE.line)}${DONE.state?`<small>${e(DONE.state)}</small>`:""}${can?`<button data-undo>Undo</button>`:""}</p>`;
}
function playView(){
  const wait=why(),g=S.pick?null:game();
  if(!g)return casualView();
  const t=tourOf(g),h=L.headToHead(D,g.white,g.black),end=t&&t.champion&&D.games.filter(x=>x.tour===t.id).pop()===g;
  return `<div class="ch-live"><div class="ch-left"><div class="ch-bdw"><div class="ch-bd"></div></div></div>
    <div class="ch-right"><p class="ch-head">${t?`<button data-tour="${e(t.id)}">${e(t.name)}</button> · ${e(g.stage)}`:"Casual game"}${h[0]+h[1]>(g.done?1:0)?` · head to head ${half(h[0])}–${half(h[1])}`:""}</p>
      ${side(g,"b",!wait)}<div class="ch-moves" tabindex="-1"></div>${g.done?`<p class="ch-res"><b>${score(g)}</b>${g.toss?`<span class="ch-coin${DONE&&DONE.id?" flip":""}">${mini(g.winner===g.white?"K":"k")}</span>`:""}${e(verdict(g))}${end?`. ${e(t.champion)} wins the ${e(t.name)}`:""}</p>`:""}${side(g,"w",!wait)}
      ${wait?`<p class="ch-quiet">${wait}</p>`:g.done?`<div class="ch-next"><button data-nextgame>${D.current?"Next game":"New game"}</button></div>`:entry(g)}${after()}</div></div>
    ${g.s.length?`<table class="ch-t ch-ss"><tbody>${g.s.map(s=>`<tr><td><i class="ch-dot ${s.side}"></i>${e(s.player)}</td><td>${e(s.topic)}</td><td class="sm">${e(s.cat)}</td><td class="sm">${s.mins} min</td><td>${s.acc}%</td></tr>`).join("")}</tbody></table>`:""}
    <p class="ch-foot">${g.done||isCasual(g)&&g.s.length?"":`<button data-newcasual>Play a casual game instead</button>`}${D.extra.length?`<span>${D.extra.length} session${D.extra.length>1?"s":""} saved after a game had ended ${D.extra.length>1?"don't":"doesn't"} count here; the time still does.</span>`:""}</p>`;
}
/* any two players, any time */
function casualView(){
  const names=L.ranking(D).map(p=>p.name),me=G()&&G().ME&&names.includes(G().ME.name)?G().ME.name:names[0],a=S.ca||me,b=S.cb&&S.cb!==a?S.cb:names[Math.max(0,names.indexOf(a)-1)]===a?names[1]:names[Math.max(0,names.indexOf(a)-1)];
  S.ca=a;S.cb=b;const opt=names.map(n=>[n,`${n}  ${elo(n)}`]);
  return `<div class="ch-new"><h2>Casual game</h2><div class="ch-vs">${mini("K")}${pick("ca","White",opt,a)}<button data-swap title="Swap sides" aria-label="Swap sides">⇄</button>${mini("k")}${pick("cb","Black",opt,b)}</div><p>One session each. The better accuracy wins; within ${D.within} is a draw.</p><button class="ch-go" data-begin>Play</button>${D.current?`<button data-nocasual>Back to ${e(D.current.white)} – ${e(D.current.black)}</button>`:""}</div>`;
}
const gameRow=g=>{const ok=g.white&&g.black,nm=(n,r,c)=>n?`<span class="${g.winner===n?"won":""}">${e(n)}</span>`:`<span class="tbd">${e(refName(r))}</span>`;
  return `<tr${ok?` class="go" tabindex="0" data-game="${e(g.id)}"`:""}><td class="sm">${e(g.stage)}</td><td>${nm(g.white,g.refW)}</td><td class="mid">${g.done?score(g):g.s.length?"on":"–"}</td><td>${nm(g.black,g.refB)}</td><td class="sm">${g.done?`${g.w}% – ${g.b}%${g.toss?" · toss":""}`:""}</td></tr>`;};
function toursView(){
  const T=D.tours,t=T.find(t=>t.id===S.tour)||T.find(t=>!t.champion)||T[T.length-1],cas=D.games.filter(g=>!g.tour);let h="";
  if(t){
    const gs=D.games.filter(g=>g.tour===t.id),next=T.length>1?`<div class="ch-pickt">${pick("tour","Tournament",T.map(x=>[x.id,x.name]),t.id)}</div>`:`<h2>${e(t.name)}</h2>`;
    h+=next+`<p class="ch-sub">${{knockout:"Knockout",league:"League",match:"Match"}[t.kind]||e(t.kind)} · ${t.champion?`${e(t.champion)} ${t.champion==="Drawn"?"":"is champion"}`:`${gs.filter(g=>g.done).length} of ${gs.length} games played`}</p>`;
    if(t.kind!=="knockout"){const st=[...new Set(gs.map(g=>g.stage))];(t.kind==="match"?[null]:st).forEach(s=>{const tb=L.table(D,t.id,s);if(tb.length)h+=`<table class="ch-t ch-tab"><thead><tr><th>${e(s||"Score")}</th><th>P</th><th>W</th><th>D</th><th>L</th><th class="sm">Accuracy</th><th>Points</th></tr></thead><tbody>${tb.map((r,i)=>`<tr class="go" tabindex="0" data-player="${e(r.name)}"><td><i class="no">${i+1}</i>${e(r.name)}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td class="sm">${r.p?r.avg+"%":"–"}</td><td><b>${half(r.pts)}</b></td></tr>`).join("")}</tbody></table>`;});}
    h+=`<table class="ch-t ch-games"><tbody>${gs.map(gameRow).join("")}</tbody></table>`;
  }
  if(cas.length)h+=`<h2>Casual games</h2><table class="ch-t ch-games"><tbody>${cas.slice().reverse().map(gameRow).join("")}</tbody></table>`;
  return h||`<p class="ch-quiet">No tournaments yet.</p>`;
}
const formHtml=f=>f?`<span class="ch-form">${[...f].map(c=>`<i class="${c}">${c==="W"?"1":c==="D"?"½":"0"}</i>`).join("")}</span>`:"";
function ratingsView(){
  if(S.player)return profile(S.player);
  return `<table class="ch-t ch-rank"><thead><tr><th></th><th>Player</th><th>Rating</th><th class="sm">Change</th><th>Games</th><th class="sm">Accuracy</th><th class="sm">Form</th></tr></thead><tbody>${L.ranking(D).map((p,i)=>{const c=L.career(D,p.name);
    return `<tr class="go${G()&&G().ME&&G().ME.name===p.name?" me":""}" tabindex="0" data-player="${e(p.name)}"><td><i class="no">${i+1}</i></td><td>${e(p.name)}</td><td><b>${c.elo}</b></td><td class="sm">${c.games?`<span class="${c.up>=0?"up":"dn"}">${c.up>=0?"+":"−"}${Math.abs(c.up)}</span>`:""}</td><td>${c.games||""}</td><td class="sm">${c.acc!=null?c.acc+"%":""}</td><td class="sm">${formHtml(c.form)}</td></tr>`;}).join("")}</tbody></table>`;
}
function graph(h){
  if(h.length<2)return "";const lo=Math.min(...h)-4,hi=Math.max(...h)+4,X=i=>i/(h.length-1)*600,Y=v=>118-(v-lo)/(hi-lo)*110,pts=h.map((v,i)=>`${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join("L");
  return `<div class="ch-graph"><svg viewBox="0 0 600 124" preserveAspectRatio="none" role="img" aria-label="Rating after each game"><path class="a" d="M0 124L${pts}L600 124Z"/><path class="ln" d="M${pts}"/></svg><span>${Math.max(...h)}</span><span>${Math.min(...h)}</span></div>`;
}
function profile(n){
  const c=L.career(D,n),pc=([a,b])=>b?`${half(a)} of ${b}`:"–",st=(l,v)=>`<div><dt>${l}</dt><dd>${v}</dd></div>`;
  return `<div class="ch-prof"><h2>${e(n)}</h2><p class="ch-sub">${e(c.about)}</p>
    <dl>${st("Rating",c.elo)+st("Peak",c.peak)+st("Won",c.w)+st("Drawn",c.d)+st("Lost",c.l)+st("Accuracy",c.acc!=null?c.acc+"%":"–")+st("Best",c.best!=null?c.best+"%":"–")+st("With White",pc(c.white))+st("With Black",pc(c.black))}</dl>${graph(c.hist)}
    ${c.work.length?`<table class="ch-t"><thead><tr><th>Best at</th><th>Sessions</th><th>Accuracy</th></tr></thead><tbody>${c.work.map(w=>`<tr><td>${e(w.cat)}</td><td>${w.n}</td><td>${w.acc}%</td></tr>`).join("")}</tbody></table>`:""}
    ${c.list.length?`<table class="ch-t ch-games"><tbody>${c.list.map(gameRow).join("")}</tbody></table>`:`<p class="ch-quiet">No games yet.</p>`}<p class="ch-foot"><button data-allplayers>All players</button></p></div>`;
}
function recordsView(){
  const done=D.games.filter(g=>g.done),ss=D.games.flatMap(g=>g.s.map(s=>Object.assign({g},s)));if(!ss.length)return `<p class="ch-quiet">Records start with the first game.</p>`;
  const row=(a,b,v,id)=>`<tr${id?` class="go" tabindex="0" data-game="${e(id)}"`:""}><td>${e(a)}</td><td class="sm2">${e(b)}</td><td>${v}</td></tr>`,sec=(t,r)=>r.length?`<h2>${t}</h2><table class="ch-t ch-rec"><tbody>${r.join("")}</tbody></table>`:"";
  const ups=done.filter(g=>g.res!==.5).map(g=>{const w=g.res===1;return {g,by:(w?g.elo[1]-g.elo[0]:g.elo[0]-g.elo[1])};}).filter(u=>u.by>0).sort((a,b)=>b.by-a.by).slice(0,5);
  const wk={};ss.forEach(s=>(wk[s.cat]=wk[s.cat]||[]).push(s.acc));const ctl={};ss.forEach(s=>{const c=L.control(s.mins);(ctl[c]=ctl[c]||[]).push(s.acc);});const avg=a=>Math.round(a.reduce((x,y)=>x+y,0)/a.length*10)/10;
  const runs=[...D.players.keys()].map(n=>{let b=0,c=0;for(const g of L.career(D,n).list.slice().reverse()){const s=g.white===n?g.res:1-g.res;c=s>0?c+1:0;b=Math.max(b,c);}return [n,b];}).filter(x=>x[1]>1).sort((a,b)=>b[1]-a[1]).slice(0,5);
  return sec("Most accurate",ss.slice().sort((a,b)=>b.acc-a.acc).slice(0,5).map(s=>row(s.player,s.topic,s.acc+"%",s.g.id)))
    +sec("Biggest upsets",ups.map(u=>row(u.g.winner,"beat "+(u.g.winner===u.g.white?u.g.black:u.g.white),`${u.by} points`,u.g.id)))
    +sec("Longest unbeaten",runs.map(r=>row(r[0],"",r[1]+" games")))
    +sec("By kind of work",Object.entries(wk).sort((a,b)=>avg(b[1])-avg(a[1])).map(([c,a])=>row(c,`${a.length} session${a.length>1?"s":""}`,avg(a)+"%")))
    +sec("By time control",["Classical","Rapid","Blitz"].filter(c=>ctl[c]).map(c=>row(c,`${ctl[c].length} session${ctl[c].length>1?"s":""}`,avg(ctl[c])+"%")));
}
const VIEW={play:playView,tours:toursView,ratings:ratingsView,records:recordsView},NAV=[["play","Play"],["tours","Tournaments"],["ratings","Ratings"],["records","Records"]];

function go(scr,o){Object.assign(S,{player:null,ply:null},o||{},{scr});render();scrollTo(0,0);}
function render(){
  const root=q("#chessApp"),act=document.activeElement,held=act&&act.dataset&&act.dataset.f&&root.contains(act)?[act.dataset.f,act.selectionStart]:null;
  root.innerHTML=`<nav class="ch-nav" aria-label="Chess">${NAV.map(([k,t])=>`<button data-go="${k}"${S.scr===k?' aria-current="page"':""}>${t}</button>`).join("")}</nav><div class="ch-in ch-${S.scr}">${D?VIEW[S.scr]():`<p class="ch-quiet">${err?e(err):"Loading"}</p>`}</div>`;
  if(!D)return;
  const on=(s,f)=>root.querySelectorAll(s).forEach(b=>{b.onclick=ev=>{ev.stopPropagation();f(b);};if(b.tagName==="TR")b.onkeydown=ev=>{if(ev.key==="Enter"){ev.preventDefault();f(b);}};});
  on("[data-go]",b=>go(b.dataset.go));on("[data-player]",b=>go("ratings",{player:b.dataset.player}));on("[data-allplayers]",()=>go("ratings"));
  on("[data-tour]",b=>go("tours",{tour:b.dataset.tour}));
  on("tr[data-game]",b=>{S.pick=false;DONE=null;const g=D.by.get(b.dataset.game);go("play",{game:g.id});});
  on("[data-time]",b=>time(b.dataset.time));on("[data-save]",save);on("[data-undo]",undo);
  on("[data-more]",()=>{F.more=!F.more;render();if(F.more)q('#chessApp [data-f="topic"]').focus();});on("[data-unlink]",()=>{F.todo=null;F.cat="";render();});
  on("[data-nextgame]",()=>{DONE=null;S.pick=!D.current;go("play",{game:null,casual:null});});
  on("[data-newcasual]",()=>{S.pick=true;DONE=null;render();});on("[data-nocasual]",()=>{S.pick=false;go("play",{game:null,casual:null});});
  on("[data-swap]",()=>{[S.ca,S.cb]=[S.cb,S.ca];render();});on("[data-begin]",()=>{S.pick=false;go("play",{game:null,casual:{id:L.casualId(D),w:S.ca,b:S.cb}});});
  root.querySelectorAll("[data-pick]").forEach(x=>x.onchange=()=>{const k=x.dataset.pick,v=x.value;
    if(k==="tour")S.tour=v;else if(k==="ca"||k==="cb"){const o=k==="ca"?"cb":"ca";if(S[o]===v)S[o]=S[k];S[k]=v;}
    else if(k==="mins"){F.mins=+v;if(CLK){CLK.mins=+v;CLK.rung=left()<=0;arm();}}else{F.cat=v;F.mins=0;}
    if(CLK)keep();render();const a=q('#chessApp [data-f="acc"]');if(a&&MOUSE&&(k==="cat"||k==="mins"))a.focus();});
  root.querySelectorAll("[data-f]").forEach(i=>i.oninput=()=>{if(i.dataset.f==="acc"){const c=i.value.replace(/\D/g,"");if(c!==i.value)i.value=c;F.acc=c;q("#chessApp [data-save]").classList.toggle("on",okAcc());}else F[i.dataset.f]=i.value;if(CLK)keep();});
  if(q("#chessApp .ch-bd"))paintBoard(game());
  if(held){const i=q(`#chessApp [data-f="${held[0]}"]`);if(i){i.focus();try{i.setSelectionRange(held[1],held[1]);}catch(x){}}}
  else{const a=q('#chessApp [data-f="acc"]');if(a&&MOUSE&&isOn()&&q("#scrim").hidden)a.focus({preventScroll:true});}
}
/* ---- saving a session ---- */
function save(){
  const g=S.scr==="play"&&!S.pick&&D?game():null,A=q('#chessApp [data-f="acc"]');if(!g||g.done||why())return;
  if(!okAcc()){if(A)A.focus();if(F.acc){DONE={err:"Accuracy is 0 to 100."};render();}return;}
  const gg=G(),d=defaults(),t=task(),player=g.side==="w"?g.white:g.black,acc=+F.acc,bad=m=>{DONE={err:m};render();};
  const o={player,acc,topic:F.topic.trim()||(t?taskName(t):d.cat),game:g.id,mins:d.mins,side:g.side,casual:isCasual(g)?[g.white,g.black]:null};
  const v={date:gg.TODAY_S,hours:L.hours(d.mins),category:d.cat,courage:F.courage.trim(),courage_what:F.courage_what.trim(),output:F.output.trim(),output_what:F.output_what.trim(),note:L.noteOf(o)};
  const ck=gg.checkEntry(v,null,[]);if(ck.errs.length)return bad(ck.errs[0]);
  const id="gs"+gg.newEntryId().slice(1),row=Object.assign({},v,{id,courage:gg.levelsOf(v.courage),output:gg.levelsOf(v.output),logged_at:gg.stampNow(),todo:false,parent:t?t.id:"",plan:"",gone:false});
  wake();tok();DONE={id,line:`${player} ${acc}%`,state:"Saving"};
  Object.assign(F,{acc:"",topic:"",courage:"",courage_what:"",output:"",output_what:"",more:false,todo:null,cat:t?"":d.cat,mins:t?0:d.mins});
  if(!S.casual)S.game=g.id;S.ply=null;CLK=null;keep();hush();arm();
  let job;try{job=U().commit(all=>all.concat([Object.assign({},row)]),`GA: chess ${v.date} · ${player} ${acc}% · ${o.topic}`,id,"Session saved");}catch(x){return bad(String(x&&x.message||x));}
  finish(job,t?`${tm(v.hours)} added to ${taskName(t)}, now ${soFar(t)}`:`${tm(v.hours)} added to Ghost Academy`);
}
function finish(job,ok){const mine=DONE;sync();render();job.then(x=>{if(DONE!==mine)return;if(x)DONE={err:"Not saved: "+x};else DONE.state=ok;render();});}
function undo(){
  const id=DONE&&DONE.id;if(!id)return;DONE={line:DONE.line+" taken back",state:""};S.ply=null;
  finish(U().commit(all=>all.filter(x=>x.id!==id),"GA: chess session undone",[],"Undone"),"");
}
/* Play on a to-do */
function play(id){
  Object.assign(F,{todo:id,cat:"",mins:0,acc:"",topic:"",courage:"",courage_what:"",output:"",output_what:"",more:false});DONE=null;
  if(S.game&&D&&(D.by.get(S.game)||{}).done)S.game=null;if(S.casual&&D&&(D.by.get(S.casual.id)||{}).done)S.casual=null;
  Object.assign(S,{scr:"play",player:null,pick:false,ply:null});show();scrollTo(0,0);
}

/* ---- loading, and moving between the two games ---- */
async function load(){
  const H=U().Host;
  if(H&&H.kind==="github"){const w={},t=(await U().GH.read(U().GH.settings(),"data/chess.js")).text;if(!t)throw new Error("data/chess.js isn't in the repo yet.");new Function("window",t)(w);return w.CHESS;}
  if(!window.CHESS)await new Promise((ok,no)=>{const s=document.createElement("script");s.src="../data/chess.js";s.onload=ok;s.onerror=()=>no(new Error("Can't find data/chess.js."));document.head.appendChild(s);});
  return window.CHESS;
}
let shown="";
function sync(){                                      // entries changed: here, on another device, or in Ghost Academy
  if(!DATA||!U().loaded)return;const r=rowsGA().filter(x=>/^gs/.test(x.id)),s=JSON.stringify(r);
  if(s===shown&&D)return;shown=s;D=L.build(DATA,r);if(S.game&&!D.by.get(S.game))S.game=null;if(isOn())render();
}
async function open(){try{DATA=DATA||await load();err="";sync();}catch(x){err="Couldn't load the chess data. "+(x&&x.message||x);if(isOn())render();}}
const isOn=()=>document.body.classList.contains("chess");
const mark=w=>{document.querySelectorAll(".games [data-game]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.game===w)));try{localStorage.setItem("ga.game",w);}catch(x){}};
function show(){document.body.classList.add("chess");q("#chessApp").hidden=false;mark("chess");q('meta[name="theme-color"]').content="#161512";render();open();tick();}
function off(){if(!isOn())return;document.body.classList.remove("chess");q("#chessApp").hidden=true;mark("ghosts");q('meta[name="theme-color"]').content="#0b0807";if(U().loaded)U().showTab("today");}
try{const o=JSON.parse(localStorage.getItem("ga.chess"));if(o&&o.CLK&&o.CLK.mins>0){CLK=o.CLK;for(const k in F)if(o.F&&k in o.F)F[k]=o.F[k];S.casual=o.casual||null;S.game=o.game||null;if(left()<=0)CLK.rung=true;}}catch(x){}
document.addEventListener("pointerdown",()=>{heard();if(CLK&&CLK.from&&!bell)wake();});document.addEventListener("keydown",heard,true);
document.addEventListener("keydown",ev=>{
  if(!isOn()||!D||ev.metaKey||ev.ctrlKey||ev.altKey||!q("#scrim").hidden)return;const el=ev.target,inp=el.matches&&el.matches("input"),a=q('#chessApp [data-f="acc"]');
  if(inp&&ev.key==="Enter"){ev.preventDefault();save();return;}
  if(el.matches&&el.matches("select"))return;
  if(/^Arrow(Left|Right)$/.test(ev.key)&&q("#chessApp .ch-bd")&&(!inp||!el.value)){ev.preventDefault();const g=game();S.ply=Math.max(0,Math.min(plyOf(g),(S.ply==null?plyOf(g):S.ply)+(ev.key==="ArrowRight"?1:-1)));if(S.ply===plyOf(g))S.ply=null;paintBoard(g);return;}
  if(!inp&&a&&/^\d$/.test(ev.key))a.focus();
});
document.querySelectorAll(".games [data-game=chess]").forEach(b=>b.onclick=show);
/* ui.js calls this once it knows who is playing and their entries are in */
function ready(){let w="";try{w=localStorage.getItem("ga.game")||"";}catch(x){}if(w==="chess"||(CLK&&CLK.from))show();else open();if(CLK){tick();arm();}}
window.CH={play,show,off,ready,sync,go,save,get D(){return D},S,F};
if(U().loaded&&U().GA&&U().GA.ME.game==="chess")ready();
})();
