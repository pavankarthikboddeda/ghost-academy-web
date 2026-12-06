/* ===========================================================================
   GHOST ACADEMY — UI
   Tabs: Today (daily hours game) · This Week (live, sealed) · Results
   (finished weeks, 360-mark paper) · My Record · Log (all entries).
   Data: data/entries.csv. On the Mac it goes through the app's bridge (local
   file + git); on the phone through the GitHub contents API (see Host).
   Only entries created since the app was opened can be edited or deleted.
   =========================================================================== */
"use strict";
const {makeEngine,entriesFromCsv,entriesToCsv,levelsOf,levelSum}=window.GAEngine;
let GA,CFG,SUBJ;                 // built in boot(), once config.js is loaded
// config.js (`const DB`) sits next to the app on the Mac; on the web it is read from GitHub
const LOCAL_DB=typeof DB!=="undefined"?DB:null;
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const fmtH=x=>String(GA.r2(x));
const fmtD=d=>d.toLocaleDateString(undefined,{day:"numeric",month:"short"});
const fmtDs=s=>GA.parseYmd(s).toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"});
const pts=n=>n+" pt"+(n===1?"":"s");
const plural=(n,w)=>n+" "+(n===1?w:(/[^aeiou]y$/.test(w)?w.slice(0,-1)+"ies":w+"s"));

/* ===========================================================================
   HOST — where config.js and entries.csv come from, and where saves go
     app     : the Mac app (WKWebView). Local file; every save is committed and
               pushed. Loads pull first.
     github  : the phone / any browser without config.js next to the page.
               Reads and writes the private repo through the GitHub contents
               API with a fine-grained token kept on this device only.
     mock    : ?mock=1 — in-memory copy for trying things out
     browser : served from the repo without ?mock — read-only
   =========================================================================== */
const SESS={get:()=>{try{return JSON.parse(sessionStorage.getItem("ga.session")||"[]")}catch(e){return []}},
            add:id=>{try{const a=SESS.get();a.push(id);sessionStorage.setItem("ga.session",JSON.stringify(a))}catch(e){}}};
class Conflict extends Error{}
function b64encode(text){
  const bytes=new TextEncoder().encode(text);let bin="";
  for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));
  return btoa(bin);
}
function b64decode(b64){return new TextDecoder().decode(Uint8Array.from(atob(String(b64).replace(/\s/g,"")),c=>c.charCodeAt(0)));}
function evalConfig(text){
  // config.js is a plain `const DB = {...}` script from your own repo
  const db=new Function(text+"\n;return typeof DB!=='undefined'?DB:null;")();
  if(!db||!db.config)throw new Error("config.js didn't define DB");
  return db;
}
const GH={
  KEY:"ga.github",
  settings(){try{return JSON.parse(localStorage.getItem(this.KEY)||"null")}catch(e){return null}},
  save(v){localStorage.setItem(this.KEY,JSON.stringify(v));},
  clear(){localStorage.removeItem(this.KEY);},
  path(s,file){return (s.dir?s.dir.replace(/^\/+|\/+$/g,"")+"/":"")+file;},
  async call(s,file,opt){
    const url="https://api.github.com/repos/"+s.repo+"/contents/"+this.path(s,file).split("/").map(encodeURIComponent).join("/");
    const r=await fetch(url+(opt&&opt.method?"":"?ref="+encodeURIComponent(s.branch)),Object.assign({cache:"no-store"},opt||{},{
      headers:{Authorization:"Bearer "+s.token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}}));
    return r;
  },
  async fail(r,what){
    let msg="";try{msg=(await r.json()).message||"";}catch(e){}
    if(r.status===401)return new Error("GitHub rejected the token (401). Check it hasn't expired.");
    if(r.status===403)return new Error("The token can't "+what+" (403"+(msg?": "+msg:"")+"). It needs Contents: read and write on this repo.");
    if(r.status===404)return new Error("Not found (404): check the repo, branch and folder, and that the token can see this repo.");
    return new Error("GitHub "+r.status+(msg?": "+msg:""));
  },
  async read(s,file){
    const r=await this.call(s,file);
    if(r.status===404&&file!=="config.js")return {text:"",sha:null};
    if(!r.ok)throw await this.fail(r,"read "+file);
    const j=await r.json();
    if(j.content==null||j.encoding!=="base64")throw new Error(file+" is too large to read through the API.");
    return {text:b64decode(j.content),sha:j.sha};
  },
};
const Host=(()=>{
  const h=window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.ga;
  if(h)return {kind:"app",
    load:force=>h.postMessage({op:"load",force:!!force}),
    save:async(csv,message,created)=>{
      const r=await h.postMessage({op:"save",csv,message,created:created||""});
      if(r&&r.conflict)throw new Conflict("entries.csv changed (synced from the other device)");
      return r;}};
  const readFile=()=>fetch("../data/entries.csv",{cache:"no-store"}).then(r=>r.ok?r.text():"").catch(()=>"");
  if(/[?&]mock=1/.test(location.search)){
    let mem=null;
    return {kind:"mock",
      load:async()=>{if(mem==null)mem=await readFile();return {csv:mem,sessionIds:SESS.get(),where:"mock (in memory)"};},
      save:async(csv,message,created)=>{mem=csv;if(created)SESS.add(created);return {ok:true,commit:"mock000",message};}};
  }
  if(!LOCAL_DB||/[?&]github=1/.test(location.search)){
    let sha=null;
    return {kind:"github",
      ready:()=>{const s=GH.settings();return !!(s&&s.token&&s.repo&&s.branch);},
      loadConfig:async()=>evalConfig((await GH.read(GH.settings(),"config.js")).text),
      load:async()=>{
        const s=GH.settings(),f=await GH.read(s,"data/entries.csv");
        sha=f.sha;
        return {csv:f.text,sessionIds:SESS.get(),branch:s.branch,where:s.repo+"@"+s.branch};
      },
      save:async(csv,message,created)=>{
        const s=GH.settings();
        const body={message:message+"\n\n(logged from "+(navigator.standalone?"the iPhone app":"the web app")+")",content:b64encode(csv),branch:s.branch};
        if(sha)body.sha=sha;
        const r=await GH.call(s,"data/entries.csv",{method:"PUT",body:JSON.stringify(body)});
        if(r.status===409||r.status===422)throw new Conflict("entries.csv changed on GitHub");
        if(!r.ok)throw await GH.fail(r,"write entries.csv");
        const j=await r.json();sha=j.content&&j.content.sha;
        if(created)SESS.add(created);
        return {ok:true,commit:j.commit&&j.commit.sha,pushed:true};
      }};
  }
  return {kind:"browser",
    load:async()=>({csv:await readFile(),sessionIds:[],where:"entries.csv"}),
    save:async()=>{throw new Error("Read-only in a browser. Open the Ghost Academy app to log.");}};
})();

let SESSION=new Set();          // ids you may edit/delete (created since the app launched)
let LAST_NEW=null;              // highlight the entry just saved
let HOST_INFO={};

async function loadEntries(force){
  const res=await Host.load(force);
  HOST_INFO=res||{};
  SESSION=new Set((res&&res.sessionIds)||[]);
  const list=entriesFromCsv((res&&res.csv)||"");
  GA.setEntries(list);
  renderSrc();
  return list;
}
function renderSrc(){
  const parts=[];
  if(Host.kind==="app"){
    parts.push("data/entries.csv"+(HOST_INFO.branch?" · "+esc(HOST_INFO.branch):""));
    if(HOST_INFO.syncError)parts.push(`<span class="ro" title="${esc(HOST_INFO.syncError)}">not synced</span>`);
  }
  else if(Host.kind==="github")parts.push("GitHub · "+esc(HOST_INFO.where||"")+` · <a href="#" id="ghOut">disconnect</a>`);
  else if(Host.kind==="mock")parts.push("mock mode · nothing is saved to disk");
  else parts.push(`<span class="ro">read-only</span> · open the app to log`);
  parts.push(plural(GA.entries().length,"entry"));
  $("#src").innerHTML=parts.join("<br>");
  const out=$("#ghOut");
  if(out)out.onclick=e=>{e.preventDefault();if(confirm("Disconnect this device from GitHub? The token is removed from this device."))disconnect();};
}
/* read the file fresh, apply the change, write it back (and commit). If the
   file changed underneath us (the other device saved), read again and retry. */
async function mutate(fn,message,created){
  for(let attempt=1;;attempt++){
    const res=await Host.load(true);
    HOST_INFO=res||{};
    SESSION=new Set((res&&res.sessionIds)||[]);
    const next=fn(entriesFromCsv((res&&res.csv)||""));
    let out;
    try{out=await Host.save(entriesToCsv(next),message,created);}
    catch(e){if(e instanceof Conflict&&attempt<3)continue;throw e;}
    if(created)SESSION.add(created);
    GA.setEntries(next);
    renderSrc();
    return out||{};
  }
}

/* ===========================================================================
   SHARED BITS
   =========================================================================== */
function nav(prevId,nextId,label,prevOk,nextOk){
  return `<div class="boardnav"><button class="navbtn" id="${prevId}" ${prevOk?"":"disabled"}>‹</button><div class="navlbl">${label}</div><button class="navbtn" id="${nextId}" ${nextOk?"":"disabled"}>›</button></div>`;
}
function scrollToYou(listSel){const list=$(listSel);if(!list)return;const you=list.querySelector(".row.you");if(you)list.scrollTop=Math.max(0,you.offsetTop-list.clientHeight/2+you.clientHeight/2);}
function paper(h,c,s){
  // h,c,s = {v: big value html, d: detail, m: marks}
  const box=(name,x,max)=>`<div class="subj"><div class="sh">${name}</div><div class="sv">${x.m}<small> / ${max}</small></div><div class="sd">${x.d}</div><div class="meter"><i style="width:${Math.round(Math.min(1,x.m/max)*100)}%"></i></div></div>`;
  return `<div class="paper">${box("Hours",h,SUBJ.hours.max)}${box("Courage",c,SUBJ.courage.max)}${box("Output",s,SUBJ.shipping.max)}</div>`;
}
function dayCells(dates,vals,drawn,opts){
  opts=opts||{};
  return `<div class="draw">${dates.map((ds,i)=>{
    const c=["dcell"];let v=fmtH(vals[i]);
    if(!GA.isGameDay(ds)){c.push("hol");v="—";}
    else if(opts.live&&GA.parseYmd(ds)>GA.ASOF){c.push("future");v="·";}
    if(drawn&&drawn.has(ds))c.push("on");
    return `<div class="${c.join(" ")}" title="${ds}"><div class="dn">${GA.dowOf(ds)}</div><div class="dv">${v}</div></div>`;
  }).join("")}</div>`;
}
const CAT_OPEN=new Set();
function tick(d){
  if(Math.abs(d)<1e-9)return `<span class="tick eq">=</span>`;
  return d>0?`<span class="tick up">▲${fmtH(d)}</span>`:`<span class="tick dn">▼${fmtH(-d)}</span>`;
}
function catSplitHtml(dates,drawn,live){
  const S=GA.catSplit(dates,drawn);
  if(!S.rows.length)return "";
  const mx=Math.max(...S.rows.map(r=>r.h))||1,withC=!!drawn;
  const vsLbl=live?"vs last wk*":"vs last wk";
  const cell=r=>`<span class="num">${fmtH(r.h)}</span>
        <span class="num pct">${S.all?Math.round(r.h/S.all*100)+"%":"—"}</span>
        <span class="num">${tick(r.d)}</span>
        ${withC?`<span class="num">${r.c?fmtH(r.c):"—"}</span>`:""}`;
  const body=S.rows.map(r=>{
    const open=CAT_OPEN.has(r.key),can=r.subs.length>0;
    const main=`<div class="crow cmain${can?" can":""}${open?" open":""}" data-cat="${esc(r.key)}"${can?` role="button" tabindex="0" aria-expanded="${open}"`:""}>
        <span class="cname"><span class="caret">${can?(open?"▾":"▸"):""}</span>${esc(r.label)}</span>
        <span class="cbar"><i style="width:${r.h?Math.max(2,Math.round(r.h/mx*100)):0}%"></i></span>
        ${cell(r)}</div>`;
    if(!open||!can)return main;
    return main+r.subs.map(s=>`<div class="crow csub">
        <span class="cname">${esc(s.label)}</span>
        <span class="cbar sub"><i style="width:${Math.max(2,Math.round(s.h/(r.h||1)*100))}%"></i></span>
        ${cell(s)}</div>`).join("");
  }).join("");
  const note=[];
  if(live)note.push("* compared with the same days last week");
  if(S.unmapped.length)note.push("unmapped → Others: "+S.unmapped.map(esc).join(", "));
  return `<div class="section-title">Hours by category</div>
    <div class="cats${withC?" withc":""}">
      <div class="crow chead"><span>Category</span><span></span><span class="num">Week</span><span class="num">%</span><span class="num"><span class="lg">${vsLbl}</span><span class="sm">Δ wk${live?"*":""}</span></span>${withC?`<span class="num">Counted</span>`:""}</div>
      ${body}
      <div class="crow ctot"><span>Total</span><span></span><span class="num">${fmtH(S.all)}</span><span class="num pct">100%</span><span class="num">${tick(S.dAll)}</span>${withC?`<span class="num">${fmtH(S.allC)}</span>`:""}</div>
    </div>${note.length?`<div class="cnote">${note.join(" · ")}</div>`:""}`;
}
function bindCats(root,rerender){
  root.querySelectorAll(".crow.cmain.can").forEach(el=>{
    const go=()=>{const k=el.dataset.cat;CAT_OPEN.has(k)?CAT_OPEN.delete(k):CAT_OPEN.add(k);rerender();};
    el.onclick=go;
    el.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();go();}};
  });
}

/* ---- entries (used by Today and Log) ---- */
function entryHtml(e){
  const bits=[];
  if(+e.hours)bits.push(`<span class="pill"><b>${fmtH(e.hours)}h</b> ${esc(e.category||"—")}</span>`);
  const cl=levelsOf(e.courage),ol=levelsOf(e.output);
  if(cl.length)bits.push(`<span class="pill c" title="${pts(levelSum(cl))}">courage <b>${cl.join(" + ")}</b></span>`);
  if(ol.length)bits.push(`<span class="pill s" title="${pts(levelSum(ol))}">output <b>${ol.join(" + ")}</b></span>`);
  const det=[];
  if(e.courage_what)det.push("Courage: "+esc(e.courage_what));
  if(e.output_what)det.push("Output: "+esc(e.output_what));
  const t=e.logged_at&&e.logged_at.length>=16?e.logged_at.slice(11,16):"";
  const can=SESSION.has(e.id);
  const acts=can?`<div class="acts"><button data-edit="${esc(e.id)}">Edit</button><button class="del" data-del="${esc(e.id)}">Delete</button></div>`
                :`<div class="lock" title="Only entries made since the app was opened can be changed">🔒 locked${t?" · "+t:""}</div>`;
  return `<div class="entry${e.id===LAST_NEW?" new":""}"><div><div class="what">${bits.join("")||"<i>empty</i>"}</div>
    ${det.length?`<div class="detail">${det.join(" · ")}</div>`:""}
    ${e.note?`<div class="note">${esc(e.note)}</div>`:""}</div>${acts}</div>`;
}
function bindEntryActions(root){
  root.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>openForm(GA.entries().find(e=>e.id===b.dataset.edit)));
  root.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>deleteEntry(b.dataset.del));
}

/* ===========================================================================
   TODAY (daily hours game)
   =========================================================================== */
let selDay=null;
function renderToday(){
  const body=$("#todayBody"),TODAY=GA.TODAY_S;
  if(TODAY<GA.SEASON_S){body.innerHTML=`<div class="empty">The season starts on ${fmtDs(GA.SEASON_S)}.</div>`;return;}
  if(!selDay||selDay>TODAY)selDay=TODAY;
  if(selDay<GA.SEASON_S)selDay=GA.SEASON_S;
  const prevOk=selDay>GA.SEASON_S,nextOk=selDay<TODAY;
  let html=nav("dPrev","dNext",fmtDs(selDay)+(selDay===TODAY?" · today":""),prevOk,nextOk);
  const dayEntries=GA.entries().filter(e=>e.date===selDay);
  const logList=dayEntries.length?`<div class="section-title">Logged ${selDay===TODAY?"today":"this day"}</div><div class="todaylog">${dayEntries.map(entryHtml).join("")}</div>`:"";
  if(!GA.isGameDay(selDay)){
    body.innerHTML=html+`<div class="empty">Holiday — no game today.</div>`+logList;bindDayNav();bindEntryActions(body);return;
  }
  const rows=GA.dayResults(selDay,null),me=rows.find(r=>r.me);
  const ghosts=rows.filter(r=>!r.me);
  const tenth=ghosts[9]?ghosts[9].v:0;
  const lctx=GA.leakCtx(),live=lctx.today===selDay;
  let gap;
  if(me.rank<=10){const below=rows[me.rank];gap=`<div class="gap">In the top 10. Cushion over #${me.rank+1}: <b>${below?fmtH(me.v-below.v):"—"}</b>h.</div>`;}
  else gap=`<div class="gap behind"><b>${fmtH(Math.max(0,tenth-me.v))}</b>h more for the top 10 today (#10 ${live?"is on":"posted"} ${tenth}).</div>`;
  const extra=[];
  if(me.c)extra.push(pts(me.c)+" courage"+(GA.myCourageRaw(selDay)>me.c?` (${GA.myCourageRaw(selDay)} logged, daily cap ${GA.C_CAP})`:""));
  if(me.s)extra.push(pts(me.s)+" output");
  html+=`<div class="period"><div class="meta">${live?`<span class="badge live">LIVE</span> <span class="live-dot"></span>ghosts ${Math.round(lctx.frac*100)}% posted`:`<span class="badge final">FINAL</span> day result`}</div></div>`;
  html+=`<div class="you-card"><div class="you-rank">#${me.rank}<small>OF ${rows.length}</small></div>
    <div class="you-mid"><div class="name">${esc(me.name)}</div>${gap}${extra.length?`<div class="gap">Also today: <b>${extra.join(" · ")}</b> (they count toward the week).</div>`:""}</div>
    <div class="you-total"><div class="n">${fmtH(me.v)}</div><div class="lbl">hours · ${GA.dayMarks(me.v)} marks</div></div></div>`;
  html+=logList;
  html+=`<div class="list-head"><span class="r-num">Rank</span><span>Name</span><span class="r-num">Hours</span></div>
    <div class="list" id="todayList">${rows.map(r=>{
      const c=["row"];if(r.me)c.push("you");if(r.rank<=3)c.push("top3");if(!r.me&&GA.isGhosted(r.id))c.push("ghosted");
      const roll=r.me?"":`<span class="id">#${String(r.id).padStart(3,"0")}</span>`;
      return `<div class="${c.join(" ")}"><span class="rank">${r.rank}</span><span class="nm">${esc(r.name)}${roll}</span><span class="tot">${fmtH(r.v)}<small class="mk">${GA.dayMarks(r.v)} marks</small></span></div>`;
    }).join("")}</div>`;
  body.innerHTML=html;bindDayNav();bindEntryActions(body);scrollToYou("#todayList");
}
function bindDayNav(){
  const p=$("#dPrev"),n=$("#dNext");
  if(p)p.onclick=()=>{selDay=GA.ymd(GA.addDays(GA.parseYmd(selDay),-1));renderToday();};
  if(n)n.onclick=()=>{selDay=GA.ymd(GA.addDays(GA.parseYmd(selDay),1));renderToday();};
}

/* ===========================================================================
   THIS WEEK (live, sealed)
   =========================================================================== */
function renderWeek(){
  const body=$("#weekBody");
  const W=GA.WEEK_LIST.find(w=>w.live);
  if(!W){body.innerHTML=`<div class="empty">The first week starts on ${fmtDs(GA.ymd(GA.mondayOf(GA.SEASON)))}.</div>`;return;}
  const vis=CFG.weeklyVisibility||"band";
  const dates=GA.weekDates(W.ws),my=dates.map(ds=>GA.isGameDay(ds)?GA.mySessions(ds,null):0);
  let html=`<div class="period"><div class="range">${fmtD(W.start)} – ${fmtD(W.end)} ${W.end.getFullYear()}</div>
    <div class="meta"><span class="badge live">LIVE</span> <span class="live-dot"></span>sealed · hours on ${GA.K_PICK} of 7 days drawn at week end · results ${fmtDs(GA.ymd(GA.addDays(W.end,1)))}</div></div>`;
  html+=dayCells(dates,my,null,{live:true});
  const pr=GA.weekProjection(W.ws);
  if(!pr){body.innerHTML=html+`<div class="empty">No game days played yet this week.</div>`;return;}
  const P=paper(
    {m:pr.hmMid,d:`${fmtH(pr.myTot)}h · avg ${fmtH(pr.myAvg)}/day`},
    {m:pr.cm,d:`${pts(pr.myC)} · ${SUBJ.courage.full} = full`},
    {m:pr.sm,d:`${pts(pr.myS)} · ${SUBJ.shipping.full} = full`});
  if(vis==="hidden"){
    html+=`<div class="you-card"><div class="you-rank">?<small>SEALED</small></div>
      <div class="you-mid"><div class="name">${esc(CFG.myName||"You")}</div><div class="gap">${fmtH(pr.myTot)}h over ${plural(pr.e,"day")} · ${pts(pr.myC)} courage · ${pts(pr.myS)} output</div></div>
      <div class="you-total"><div class="n">${pr.mid}<span class="of">/${GA.PAPER_MAX}</span></div><div class="lbl">marks so far</div></div></div>`;
    body.innerHTML=html+P+catSplitHtml(dates,null,true);bindCats(body,renderWeek);return;
  }
  const band=pr.best===pr.worst?`P${pr.best}`:`P${pr.best}–${pr.worst}`;
  html+=`<div class="you-card"><div class="you-rank">${band}<small>PROJECTED</small></div>
    <div class="you-mid"><div class="name">${esc(CFG.myName||"You")}</div>
      <div class="gap">Expected around <b>P${pr.exp}</b>. Best draw of your days so far → P${pr.best}, worst → P${pr.worst}.</div>
      <div class="gap">You're on <b>${pr.mid}</b> marks · the #10 pace so far is <b>${pr.tenth}</b>.</div></div>
    <div class="you-total"><div class="n">${pr.mid}<span class="of">/${GA.PAPER_MAX}</span></div><div class="lbl">marks so far</div></div></div>`;
  html+=P;
  html+=catSplitHtml(dates,null,true);
  if(vis==="full"){
    const rows=pr.g.map(g=>({id:g.id,me:false,name:GA.nameOf(g.id),x:g.exp}));
    rows.push({id:-1,me:true,name:CFG.myName||"You",x:pr.mid});
    rows.sort((a,b)=>b.x-a.x||(a.me?-1:b.me?1:a.id-b.id));rows.forEach((r,i)=>r.rank=i+1);
    html+=`<div class="list-head"><span class="r-num">Rank</span><span>Name (expected)</span><span class="r-num">Marks</span></div>
      <div class="list" id="weekList">${rows.map(r=>{const c=["row"];if(r.me)c.push("you");if(!r.me&&GA.isGhosted(r.id))c.push("ghosted");
        return `<div class="${c.join(" ")}"><span class="rank">${r.rank}</span><span class="nm">${esc(r.name)}</span><span class="tot">${r.x}</span></div>`;}).join("")}</div>`;
  }else{
    html+=`<div class="sealed">Ghost standings are sealed until the draw.</div>`;
  }
  body.innerHTML=html;bindCats(body,renderWeek);scrollToYou("#weekList");
}

/* ===========================================================================
   RESULTS (finished weeks)
   =========================================================================== */
let selWeek=null;
function upsets(R){
  const pool=R.rows.filter(r=>!r.me&&Math.min(r.rank,r.expRank)<=15&&Math.abs(r.rank-r.expRank)>=2&&r.total>0);
  const reason=(r,falling)=>{
    const d=R.dates,notDrawn=[],drawn=[];
    d.forEach((ds,i)=>{if(!R.game[i])return;(r.drawn.has(ds)?drawn:notDrawn).push({ds,v:r.vals[i]});});
    const mx=a=>a.reduce((b,x)=>!b||x.v>b.v?x:b,null),mn=a=>a.reduce((b,x)=>!b||x.v<b.v?x:b,null);
    if(falling){const b=mx(notDrawn),w=mn(drawn);
      if(b&&w&&b.v-(mx(drawn)||{v:0}).v>=0)return `their ${b.v}h ${GA.dowOf(b.ds)} wasn't drawn`;
      return w?`a ${w.v}h ${GA.dowOf(w.ds)} got drawn`:"";}
    const w=mn(notDrawn);return w?`their ${w.v}h ${GA.dowOf(w.ds)} wasn't drawn`:"all their big days got drawn";
  };
  const fall=pool.filter(r=>r.rank>r.expRank).sort((a,b)=>(b.rank-b.expRank)-(a.rank-a.expRank)).slice(0,2);
  const rise=pool.filter(r=>r.rank<r.expRank).sort((a,b)=>(b.expRank-b.rank)-(a.expRank-a.rank)).slice(0,2);
  return fall.map(r=>`<div><span class="down">▼ ${r.rank-r.expRank}</span> <b>${esc(r.name)}</b> fell from P${r.expRank} to P${r.rank} — ${reason(r,true)}.</div>`)
    .concat(rise.map(r=>`<div><span class="up">▲ ${r.expRank-r.rank}</span> <b>${esc(r.name)}</b> rose from P${r.expRank} to P${r.rank} — ${reason(r,false)}.</div>`)).join("");
}
function renderResults(){
  const body=$("#resultsBody"),FW=GA.FINAL_WEEKS;
  if(!FW.length){
    const WL=GA.WEEK_LIST;
    const first=WL.length?GA.ymd(GA.addDays(WL[0].end,1)):GA.ymd(GA.addDays(GA.mondayOf(GA.SEASON),7));
    body.innerHTML=`<div class="empty">No results yet. The first draw is revealed on ${fmtDs(first)}.</div>`;return;
  }
  if(selWeek==null||selWeek>FW.length-1)selWeek=FW.length-1;
  const W=FW[selWeek],R=GA.weekResults(W.ws,null),me=R.me;
  const ghosts=R.rows.filter(r=>!r.me),tenth=ghosts[9]?ghosts[9].marks:0;
  let html=nav("wPrev","wNext",esc(W.title),selWeek>0,selWeek<FW.length-1);
  html+=`<div class="period"><div class="range">${fmtD(W.start)} – ${fmtD(W.end)} ${W.end.getFullYear()}</div>
    <div class="meta"><span class="badge final">FINAL</span> hours on ${R.K} of ${R.n} days drawn · #10 cutoff ${tenth}/${GA.PAPER_MAX}</div></div>`;
  const luck=me.marks-me.expMarks;
  const gap=me.rank<=10?`<div class="gap">Top 10. Cushion over #${me.rank+1}: <b>${me.marks-R.rows[me.rank].marks}</b> marks.</div>`
    :`<div class="gap behind">Missed the top 10 by <b>${tenth-me.marks}</b> marks.</div>`;
  html+=`<div class="you-card"><div class="you-rank">#${me.rank}<small>OF ${R.rows.length}</small></div>
    <div class="you-mid"><div class="name">${esc(me.name)}</div>${gap}
      <div class="gap">Draw luck: ${luck>=0?"+":""}${luck} marks vs your average draw (would have been P${me.expRank}).</div></div>
    <div class="you-total"><div class="n">${me.marks}<span class="of">/${GA.PAPER_MAX}</span></div><div class="lbl">marks</div></div></div>`;
  html+=paper({m:me.hm,d:`${fmtH(me.score)}h on drawn days`},{m:me.cm,d:`${pts(me.courage)} of ${SUBJ.courage.full}`},{m:me.sm,d:`${pts(me.shipping)} of ${SUBJ.shipping.full}`});
  html+=`<div class="section-title">Your draw (hours)</div>`+dayCells(R.dates,me.vals,me.drawn);
  html+=catSplitHtml(R.dates,me.drawn,false);
  const reel=upsets(R);
  if(reel)html+=`<div class="section-title">Upsets</div><div class="reel">${reel}</div>`;
  html+=`<div class="list-head r7"><span class="r-num">Rank</span><span>Name</span><span class="h-dots">Drawn</span><span class="sc" title="Hours marks">H</span><span class="sc" title="Courage marks">C</span><span class="sc" title="Output marks">O</span><span class="r-num">Total</span></div>
    <div class="list" id="resList">${R.rows.map(r=>{
      const c=["row","r7"];if(r.me)c.push("you");if(r.rank<=3)c.push("top3");if(!r.me&&GA.isGhosted(r.id))c.push("ghosted");
      const roll=r.me?"":`<span class="id">#${String(r.id).padStart(3,"0")}</span>`;
      const dots=R.dates.map((ds,i)=>`<i class="dot${r.drawn.has(ds)?" on":""}${R.game[i]?"":" off"}" title="${GA.dowOf(ds)} ${fmtH(r.vals[i])}h${r.drawn.has(ds)?" · drawn":""}"></i>`).join("");
      return `<div class="${c.join(" ")}"><span class="rank">${r.rank}</span><span class="nm">${esc(r.name)}${roll}</span><span class="dots">${dots}</span>
        <span class="sc" title="${fmtH(r.score)}h drawn">${r.hm}</span><span class="sc" title="${pts(r.courage)} courage">${r.cm}</span><span class="sc" title="${pts(r.shipping)} output">${r.sm}</span>
        <span class="tot">${r.marks}<small class="mk">${fmtH(r.score)}h</small></span></div>`;
    }).join("")}</div>`;
  body.innerHTML=html;
  const p=$("#wPrev"),n=$("#wNext");
  if(p)p.onclick=()=>{selWeek--;renderResults();};
  if(n)n.onclick=()=>{selWeek++;renderResults();};
  bindCats(body,renderResults);
  scrollToYou("#resList");
}

/* ===========================================================================
   MY RECORD
   =========================================================================== */
let recCat=null;
function renderRecord(){
  const cat=recCat;
  const weeks=GA.FINAL_WEEKS.map(W=>{const R=GA.weekResults(W.ws,cat);const g=R.rows.filter(r=>!r.me);
    return {W,R,me:R.me,tenth:g[9]?g[9].marks:0};});
  let dTop=0,dPlayed=0;
  for(let d=new Date(GA.SEASON);d<=GA.ASOF;d=GA.addDays(d,1)){
    const s=GA.ymd(d);if(!GA.isGameDay(s)||(s===GA.TODAY_S&&!CFG.asOfDate))continue;
    dPlayed++;const rows=GA.dayResults(s,cat);if(rows.find(r=>r.me).rank<=10)dTop++;
  }
  const weekMap={},catTotals={};GA.CAT_ORDER.forEach(c=>catTotals[c]=0);
  let cAll=0,sAll=0;
  for(let d=new Date(GA.SEASON);d<=GA.ASOF;d=GA.addDays(d,1)){
    const s=GA.ymd(d);if(!GA.isGameDay(s))continue;
    const wk=GA.ymd(GA.mondayOf(GA.parseYmd(s)));
    weekMap[wk]=(weekMap[wk]||0)+GA.mySessions(s,cat);
    GA.CAT_ORDER.forEach(c=>catTotals[c]+=GA.mySessions(s,c));
    cAll+=GA.myCourage(s);sAll+=GA.myShipping(s);
  }
  const wkKeys=Object.keys(weekMap).sort();
  const wkMax=Math.max(1,...wkKeys.map(k=>weekMap[k]));
  const allTime=wkKeys.reduce((a,k)=>a+weekMap[k],0);
  const CO=GA.CAT_ORDER,CL=GA.CAT_LABEL;
  const chips=CO.length?`<div class="rec-controls"><label>Hours filter</label></div><div class="chips">
     <button class="chip ${!cat?"on":""}" data-cat="">All · ${fmtH(CO.reduce((a,c)=>a+catTotals[c],0))}</button>
     ${CO.map(c=>`<button class="chip ${cat===c?"on":""}" data-cat="${esc(c)}">${esc(CL[c])} · ${fmtH(catTotals[c])}</button>`).join("")}</div>
     ${cat?`<div class="cnote">Showing ${esc(CL[cat])} hours only; courage and output are unchanged.</div>`:""}`:"";
  const stat=(n,l,cls="")=>`<div class="stat"><div class="n ${cls}">${n}</div><div class="lbl">${l}</div></div>`;
  const last=weeks[weeks.length-1];
  const bestW=weeks.length?Math.min(...weeks.map(w=>w.me.rank)):null;
  const bestM=weeks.length?Math.max(...weeks.map(w=>w.me.marks)):null;
  const top10w=weeks.filter(w=>w.me.rank<=10).length;
  const head=`<div class="stats-grid">
     ${stat(last?"#"+last.me.rank:"—","Last week",last&&last.me.rank<=10?"good":"")}
     ${stat(bestW?"#"+bestW:"—","Best week",bestW&&bestW<=10?"good":"")}
     ${stat(bestM!=null?bestM:"—","Best marks")}
     ${stat(top10w+"/"+weeks.length,"Top-10 weeks")}
     ${stat(dTop+"/"+dPlayed,"Top-10 days")}
   </div><div class="stats-grid" style="margin-top:-1px">
     ${stat(fmtH(allTime),"Hours")}
     ${stat(cAll,"Courage points")}
     ${stat(sAll,"Output points")}
   </div>`;
  const wHist=`<div class="section-title">Weekly results (hours on ${GA.K_PICK} of 7 days drawn)</div><div class="hist">
     <div class="hrow r7 head"><span>Week</span><span class="num">Marks</span><span class="num sc">H</span><span class="num sc">C</span><span class="num sc">O</span><span class="num">Rank</span><span class="num">Result</span></div>
     ${weeks.length?weeks.slice().reverse().map(w=>{
       const res=w.me.rank<=10?`<span class="res in">Top 10</span>`:`<span class="res out">+${w.tenth-w.me.marks}</span>`;
       return `<div class="hrow r7"><span class="bname">${esc(w.W.title)}</span><span class="num">${w.me.marks}</span><span class="num sc">${w.me.hm}</span><span class="num sc">${w.me.cm}</span><span class="num sc">${w.me.sm}</span><span class="num">#${w.me.rank}</span><span class="num">${res}</span></div>`;
     }).join(""):`<div class="hrow"><span>No finished weeks yet.</span></div>`}</div>`;
  const weekStrip=wkKeys.length?`<div class="section-title">Hours by week</div><div class="weekspark">
     ${wkKeys.map(k=>{const v=weekMap[k];const h=Math.round(6+(v/wkMax)*46);
       return `<div class="wk"><div class="bar" style="height:${h}px" title="week of ${k}: ${fmtH(v)}"></div><div class="wlbl">${GA.parseYmd(k).toLocaleDateString(undefined,{day:"numeric",month:"short"})}</div></div>`;}).join("")}</div>`:"";
  $("#recordBody").innerHTML=head+chips+wHist+weekStrip+
    `<div class="cnote" style="margin-top:14px">The previous season (and its old boards) is in archive/ghost-academy-legacy.html.</div>`;
  document.querySelectorAll("#recordBody .chip").forEach(ch=>ch.addEventListener("click",()=>{recCat=ch.dataset.cat||null;renderRecord();}));
}

/* ===========================================================================
   LOG (all entries)
   =========================================================================== */
function renderLog(){
  const list=GA.entries().slice().sort((a,b)=>b.date.localeCompare(a.date)||String(b.logged_at).localeCompare(String(a.logged_at)));
  const mine=[...SESSION].filter(id=>list.some(e=>e.id===id)).length;
  let html=`<div class="loghint">${mine?`You can edit or delete the ${plural(mine,"entry")} made since the app was opened.`:"Entries made since the app was opened can be edited or deleted."} Older ones are locked.${Host.kind==="browser"?" <b>This browser view is read-only.</b>":""}</div>`;
  if(!list.length){$("#logBody").innerHTML=html+`<div class="empty">Nothing logged yet this season. Press <b>＋ Log</b> (or ⌘N) to add your first entry.</div>`;return;}
  const byDate={};list.forEach(e=>(byDate[e.date]=byDate[e.date]||[]).push(e));
  html+=Object.keys(byDate).sort().reverse().map(ds=>{
    const es=byDate[ds];
    const h=es.reduce((a,e)=>a+(+e.hours||0),0),c=es.reduce((a,e)=>a+levelSum(e.courage),0),s=es.reduce((a,e)=>a+levelSum(e.output),0);
    const sum=[fmtH(h)+"h"];if(c)sum.push(pts(Math.min(c,GA.C_CAP))+" courage"+(c>GA.C_CAP?" (cap)":""));if(s)sum.push(pts(s)+" output");
    return `<div class="logday"><div class="ld"><span>${fmtDs(ds)}${GA.isGameDay(ds)?"":" · holiday / off-season"}</span><span>${sum.join(" · ")}</span></div>${es.map(entryHtml).join("")}</div>`;
  }).join("");
  $("#logBody").innerHTML=html;bindEntryActions($("#logBody"));
}

/* ===========================================================================
   FORM: new / edit
   =========================================================================== */
let editing=null;
const F_IDS=["fDate","fHours","fCat","fCourageWhat","fOutputWhat","fNote"];
const FORM_LV={courage:[],output:[]};       // ratings picked in the form
function renderLevels(kind){
  const el=$(kind==="courage"?"#fCourage":"#fOutput");
  el.querySelector(".rlist").innerHTML=FORM_LV[kind].map((v,i)=>`<button type="button" class="lv" data-rm="${i}" title="remove">${v}</button>`).join("");
}
function fillCatList(){
  const seen=new Set(),opts=[];
  GA.SUB_LIST.concat(GA.CAT_ORDER.map(k=>GA.CAT_LABEL[k])).forEach(s=>{const k=s.toLowerCase();if(!seen.has(k)){seen.add(k);opts.push(s);}});
  $("#catList").innerHTML=opts.map(s=>`<option value="${esc(s)}">`).join("");
}
function openForm(entry){
  if(Host.kind==="browser"){toast("Read-only in a browser. Open the Ghost Academy app to log.",true);return;}
  editing=entry||null;
  fillCatList();
  const e=entry||{date:GA.TODAY_S,hours:"",category:"",courage:[],courage_what:"",output:[],output_what:"",note:""};
  $("#fDate").value=e.date;$("#fDate").max=GA.TODAY_S;$("#fDate").min=GA.SEASON_S;
  $("#fHours").value=e.hours||"";$("#fCat").value=e.category||"";
  FORM_LV.courage=levelsOf(e.courage);FORM_LV.output=levelsOf(e.output);renderLevels("courage");renderLevels("output");
  $("#fCourageWhat").value=e.courage_what||"";$("#fOutputWhat").value=e.output_what||"";
  $("#fNote").value=e.note||"";
  $("#formTitle").textContent=entry?"Edit entry":"Log an entry";
  $("#fSave").textContent=entry?"Save changes":"Save";
  $("#fErr").textContent="";
  validate(false);
  $("#scrim").hidden=false;
  setTimeout(()=>$(entry?"#fHours":"#fHours").focus(),30);
}
function closeForm(){$("#scrim").hidden=true;editing=null;}
function readForm(){
  const num=id=>{const v=$("#"+id).value.trim();return v===""?0:+v;};
  return {date:$("#fDate").value,hours:GA.r2(num("fHours")),category:$("#fCat").value.trim().replace(/\s+/g," "),
    courage:FORM_LV.courage.slice(),courage_what:$("#fCourageWhat").value.trim(),
    output:FORM_LV.output.slice(),output_what:$("#fOutputWhat").value.trim(),note:$("#fNote").value.trim()};
}
function validate(strict){
  const v=readForm(),ck=GA.checkEntry(v,editing),errs=ck.errs;
  const hint=(id,msg,warn)=>{const el=$("#"+id);el.textContent=msg||"";el.className="hint"+(warn?" warn":"");};
  if(/^\d{4}-\d{2}-\d{2}$/.test(v.date)){
    const wk=GA.WEEK_LIST.find(w=>w.ws===GA.ymd(GA.mondayOf(GA.parseYmd(v.date))));
    hint("hDate",v.date>GA.TODAY_S||v.date<GA.SEASON_S?"":(!GA.isGameDay(v.date)?"Holiday — this won't count.":(wk&&wk.final?"That week's results are already out; this changes them.":fmtDs(v.date))),!GA.isGameDay(v.date)||(wk&&wk.final));
  }
  hint("hHours",v.hours?`${GA.dayMarks(v.hours)} marks alone · ${fmtH(ck.dayH)}h that day`:"",ck.dayH>GA.MAXD);
  hint("hCat",v.category?(ck.mapped?"→ "+ck.main:"Not in config.js — will count under Others."):"",!ck.mapped);
  hint("hCourage",ck.cNow?`${pts(ck.cNow)} · that day ${pts(ck.cDay)}${ck.cDay>GA.C_CAP?` → counts ${GA.C_CAP} (daily cap)`:""}`:"",ck.cDay>GA.C_CAP);
  hint("hOutput",ck.oNow?`${pts(ck.oNow)} · ${SUBJ.shipping.full} in a week = full marks`:"");
  if(strict||$("#fErr").textContent)$("#fErr").textContent=errs[0]||"";
  $("#fSave").disabled=false;
  return errs.length?null:v;
}
let saving=false;
async function submitForm(ev){
  ev.preventDefault();
  if(saving)return;
  const v=validate(true);if(!v)return;
  saving=true;$("#fSave").disabled=true;$("#fSave").textContent="Saving…";
  const wasEdit=!!editing;
  try{
    let res;
    if(editing){
      const id=editing.id;
      if(!SESSION.has(id))throw new Error("That entry is locked.");
      res=await mutate(list=>{
        const i=list.findIndex(e=>e.id===id);
        if(i<0)throw new Error("That entry is no longer in the file.");
        list[i]=Object.assign({},list[i],v);return list;
      },"GA: edit "+GA.describeEntry(v));
      LAST_NEW=id;
    }else{
      const id=GA.newEntryId();
      res=await mutate(list=>{list.push(Object.assign({id},v,{logged_at:GA.stampNow()}));return list;},"GA: log "+GA.describeEntry(v),id);
      LAST_NEW=id;
    }
    closeForm();
    if(v.date!==GA.TODAY_S&&currentTab==="today")selDay=v.date;
    rerender();
    toast(savedMsg(res,wasEdit?"Updated":"Logged"));
  }catch(e){
    $("#fErr").textContent=String(e&&e.message||e);
  }finally{
    saving=false;$("#fSave").disabled=false;$("#fSave").textContent=wasEdit?"Save changes":"Save";
  }
}
function savedMsg(res,verb){
  if(res.commit&&res.pushError)return verb+" · committed "+String(res.commit).slice(0,7)+", not pushed: "+res.pushError;
  if(res.commit)return verb+" · committed "+String(res.commit).slice(0,7)+(res.pushed?" · synced":"");
  if(res.commitError)return verb+" · saved, but the commit failed: "+res.commitError;
  return verb+" · saved";
}
async function deleteEntry(id){
  const e=GA.entries().find(x=>x.id===id);if(!e)return;
  if(!SESSION.has(id)){toast("That entry is locked.",true);return;}
  if(!confirm("Delete this entry?\n\n"+GA.describeEntry(e)))return;
  try{
    const res=await mutate(list=>{const i=list.findIndex(x=>x.id===id);if(i<0)throw new Error("That entry is no longer in the file.");list.splice(i,1);return list;},"GA: delete "+GA.describeEntry(e));
    rerender();toast(savedMsg(res,"Deleted"));
  }catch(err){toast(String(err&&err.message||err),true);}
}

/* ---- toast ---- */
let toastT=null;
function toast(msg,bad){
  const t=$("#toast");t.textContent=msg;t.className="toast"+(bad?" bad":"");t.hidden=false;
  clearTimeout(toastT);toastT=setTimeout(()=>{t.hidden=true;},bad?6000:3200);
}

/* ===========================================================================
   WIRING
   =========================================================================== */
const TABS=["today","week","results","record","log"];
const RENDER={today:renderToday,week:renderWeek,results:renderResults,record:renderRecord,log:renderLog};
let currentTab="today";
function showTab(which){
  currentTab=which;
  TABS.forEach(t=>{
    $("#tab-"+t).setAttribute("aria-selected",t===which);
    $("#"+t+"View").style.display=t===which?"":"none";
  });
  RENDER[which]();
}
function rerender(){GA.refreshClock();RENDER[currentTab]();}
async function init(){
  TABS.forEach(t=>$("#tab-"+t).addEventListener("click",()=>showTab(t)));
  $("#logBtn").onclick=()=>openForm(null);
  $("#setupForm").addEventListener("submit",connect);
  if(Host.kind==="github"&&!Host.ready()){showSetup();return;}
  await boot();
}
/* GitHub setup (phone): a token kept in this device's storage, nowhere else */
async function showSetup(err){
  document.body.classList.add("setup");
  $("#setupView").hidden=false;
  const s=GH.settings()||{};
  let site={};
  try{site=await fetch("site.json",{cache:"no-store"}).then(r=>r.ok?r.json():{});}catch(e){}
  $("#gRepo").value=s.repo||site.repo||"";
  $("#gBranch").value=s.branch||site.branch||"main";
  $("#gDir").value=s.dir!=null?s.dir:(site.dir||"");
  $("#gErr").textContent=err||"";
}
async function connect(ev){
  ev.preventDefault();
  const v={token:$("#gToken").value.trim(),repo:$("#gRepo").value.trim().replace(/^https:\/\/github\.com\//,"").replace(/\.git$/,""),
           branch:$("#gBranch").value.trim()||"main",dir:$("#gDir").value.trim()};
  if(!v.token||!/^[\w.-]+\/[\w.-]+$/.test(v.repo)){$("#gErr").textContent="Paste the token and the repo as owner/name.";return;}
  $("#gGo").disabled=true;$("#gGo").textContent="Checking…";
  GH.save(v);
  try{await boot();$("#gToken").value="";}
  catch(e){GH.clear();showSetup(String(e&&e.message||e));}
  finally{$("#gGo").disabled=false;$("#gGo").textContent="Connect";}
}
function disconnect(){GH.clear();location.reload();}
let booted=false;
async function boot(){
  const db=Host.kind==="github"?await Host.loadConfig():LOCAL_DB;
  GA=makeEngine(db);CFG=GA.CFG;SUBJ=GA.SUBJ;
  if(Host.kind==="github")await loadEntries(true);    // fail here (bad token) before showing anything
  document.body.classList.remove("setup");$("#setupView").hidden=true;
  if(booted)return;booted=true;
  // targets in the form headers, from config.js
  {const C=SUBJ.courage,O=SUBJ.shipping,days=Math.round(C.full/GA.C_CAP);
   $("#sCourage").innerHTML=`rate each act 1–5 · max ${GA.C_CAP} a day · <b>${C.full} pts a week = ${C.max}</b>${Number.isFinite(GA.C_CAP)&&days*GA.C_CAP===C.full?` (${GA.C_CAP} × ${days} days)`:""}`;
   $("#sOutput").innerHTML=`rate each 1–5 · no daily cap · <b>${O.full} pts a week = ${O.max}</b> (${GA.r2(O.full/5)} a day × 5 days)`;}
  $("#fCancel").onclick=closeForm;
  $("#scrim").addEventListener("mousedown",e=>{if(e.target===$("#scrim"))closeForm();});
  $("#entryForm").addEventListener("submit",submitForm);
  F_IDS.forEach(id=>$("#"+id).addEventListener("input",()=>validate(false)));
  document.querySelectorAll(".rate").forEach(el=>el.addEventListener("click",ev=>{
    const kind=el.dataset.kind,b=ev.target.closest("button");if(!b)return;
    if(b.dataset.add){if(FORM_LV[kind].length<GA.MAX_LV)FORM_LV[kind].push(+b.dataset.add);}
    else if(b.dataset.rm!=null)FORM_LV[kind].splice(+b.dataset.rm,1);
    else return;
    renderLevels(kind);validate(false);
  }));
  document.addEventListener("keydown",e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="n"){e.preventDefault();openForm(null);}
    else if(e.key==="Escape"&&!$("#scrim").hidden){e.preventDefault();closeForm();}
    else if((e.metaKey||e.ctrlKey)&&e.key==="Enter"&&!$("#scrim").hidden){e.preventDefault();$("#entryForm").requestSubmit();}
  });
  if(Host.kind!=="github"){
    try{await loadEntries(true);}
    catch(e){toast("Couldn't read entries.csv: "+(e&&e.message||e),true);}
  }
  showTab("today");
  // refresh: every 10 min (ghosts keep posting), and when the window comes back
  if(!CFG.asOfDate)setInterval(()=>{if($("#scrim").hidden)rerender();},600000);
  document.addEventListener("visibilitychange",async()=>{
    if(document.visibilityState==="visible"&&$("#scrim").hidden){try{await loadEntries(false);}catch(e){}rerender();}
  });
  const r=GA.runFastTests();
  if(r.fail)toast("Self-tests: "+r.fail+" failed — see the console",true);
}
window.GAUI={get GA(){return GA},Host,GH,openForm,showTab};
init();
