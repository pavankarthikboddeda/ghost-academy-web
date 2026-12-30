/* ===========================================================================
   GHOST ACADEMY — UI
   Tabs: Today (daily hours game) · This Week (live, sealed) · Results
   (finished weeks, 360-mark paper) · My Record · Log (all entries)
   · Siri (Mac: notes from the Reminders list "Logs", waiting for numbers).
   Data: data/entries.csv. On the Mac it goes through the app's bridge (local
   file + git); on the phone through the GitHub contents API (see Host).
   Only entries created since the app was opened can be edited or deleted.
   =========================================================================== */
"use strict";
const {makeEngine,peopleOf,entriesFromCsv,entriesToCsv,levelsOf,levelSum}=window.GAEngine;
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
/* WHO is playing on this device: asked once, then kept in this browser's storage */
const WHO={KEY:"ga.who",get:()=>{try{return localStorage.getItem(WHO.KEY)||""}catch(e){return ""}},
  set:id=>{try{localStorage.setItem(WHO.KEY,id);}catch(e){}try{navigator.storage.persist().catch(()=>{});}catch(e){}},      // persist: ask the browser not to clear it
  clear:()=>{try{localStorage.removeItem(WHO.KEY);}catch(e){}}};
let FILE="entries.csv",OTHERS=[];      // this person's file, and the other people [{id,file}]; set in boot()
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
    load:async force=>{
      const r=await h.postMessage({op:"load",force:!!force,file:FILE,others:OTHERS.map(o=>o.file).join(",")});
      if(FILE!=="entries.csv"&&(!r||r.file!==FILE))throw new Error("This Mac app is an older build that only knows one player. Quit it and open it again (or rebuild it).");
      return r;},
    save:async(csv,message,created)=>{
      const r=await h.postMessage({op:"save",file:FILE,csv,message,created:[].concat(created||[]).join(",")});
      if(r&&r.conflict)throw new Conflict("entries.csv changed (synced from the other device)");
      return r;},
    notes:async()=>(await h.postMessage({op:"notes"})).notes,tick:ids=>h.postMessage({op:"tick",ids})};
  const readFile=f=>fetch("../data/"+(f||FILE),{cache:"no-store"}).then(r=>r.ok?r.text():"").catch(()=>"");
  const readOthers=async()=>{const o={};for(const p of OTHERS)o[p.file]=await readFile(p.file);return o;};
  if(/[?&]mock=1/.test(location.search)){
    let mem=null,notes=[["m1","Add talk to the washing machine guy",36e5],["m2","sang for 30 minutes",864e5]].map(([id,text,ago])=>({id,text,at:Date.now()-ago}));
    return {kind:"mock",notes:async()=>notes,tick:async ids=>{notes=notes.filter(n=>!ids.includes(n.id));},
      load:async()=>{if(mem==null)mem=await readFile();return {csv:mem,sessionIds:SESS.get(),where:"mock (in memory)",others:await readOthers()};},
      save:async(csv,message,created)=>{mem=csv;[].concat(created||[]).forEach(SESS.add);return {ok:true,commit:"mock000",message};}};
  }
  if(!LOCAL_DB||/[?&]github=1/.test(location.search)){
    let sha=null;
    return {kind:"github",
      ready:()=>{const s=GH.settings();return !!(s&&s.token&&s.repo&&s.branch);},
      loadConfig:async()=>evalConfig((await GH.read(GH.settings(),"config.js")).text),
      load:async(force,mineOnly)=>{
        const s=GH.settings(),others={};
        const [f]=await Promise.all([GH.read(s,"data/"+FILE)].concat(mineOnly?[]:OTHERS.map(o=>GH.read(s,"data/"+o.file).then(r=>{others[o.file]=r.text;}).catch(e=>console.warn(o.file,e)))));
        sha=f.sha;
        return {csv:f.text,others,sessionIds:SESS.get(),branch:s.branch,where:s.repo+"@"+s.branch};
      },
      save:async(csv,message,created)=>{
        const s=GH.settings();
        const body={message:message+"\n\n(logged from "+(navigator.standalone?"the iPhone app":"the web app")+")",content:b64encode(csv),branch:s.branch};
        if(sha)body.sha=sha;
        const r=await GH.call(s,"data/"+FILE,{method:"PUT",body:JSON.stringify(body)});
        if(r.status===409||r.status===422)throw new Conflict("entries.csv changed on GitHub");
        if(!r.ok)throw await GH.fail(r,"write "+FILE);
        const j=await r.json();sha=j.content&&j.content.sha;
        [].concat(created||[]).forEach(SESS.add);
        return {ok:true,commit:j.commit&&j.commit.sha,pushed:true};
      }};
  }
  return {kind:"browser",
    load:async()=>({csv:await readFile(),sessionIds:[],where:FILE,others:await readOthers()}),
    save:async()=>{throw new Error("Read-only in a browser. Open the Ghost Academy app to log.");}};
})();

let SESSION=new Set();          // ids you may edit/delete (created since the app launched)
let LAST_NEW=[];                // highlight the entries just saved
let HOST_INFO={};
let LOADED=false;                // entries.csv has been read at least once

async function loadEntries(force){
  const res=await Host.load(force);
  HOST_INFO=res||{};
  SESSION=new Set((res&&res.sessionIds)||[]);
  const list=entriesFromCsv((res&&res.csv)||"");
  GA.setEntries(list);LOADED=true;setOthers(res);
  renderSrc();
  return list;
}
/* the other people's entries, for the boards; one that couldn't be read keeps what was there */
const OTHER_CSV={};
function setOthers(res){
  const o=res&&res.others;if(!o)return;
  for(const p of OTHERS)if(o[p.file]!=null)OTHER_CSV[p.id]=o[p.file];
  GA.setRivals(Object.fromEntries(Object.entries(OTHER_CSV).map(([id,t])=>[id,entriesFromCsv(t)])));
}
function renderSrc(){
  const parts=[];
  if(Host.kind==="app"){
    parts.push("data/"+FILE+(HOST_INFO.branch?" · "+esc(HOST_INFO.branch):""));
    if(HOST_INFO.syncError)parts.push(`<span class="ro" title="${esc(HOST_INFO.syncError)}">not synced</span>`);
    else if(HOST_INFO.syncing)parts.push("syncing…");
  }
  else if(Host.kind==="github")parts.push("GitHub · "+esc(HOST_INFO.where||"")+` · <a href="#" id="ghOut">disconnect</a>`);
  else if(Host.kind==="mock")parts.push("mock mode · nothing is saved to disk");
  else parts.push(`<span class="ro">read-only</span> · open the app to log`);
  if(PEND.length)parts.push("saving…");
  parts.push(plural(GA.entries().length,"entry"));
  if(LOADED&&window.CK&&GA.ME.game==="cricket")window.CK.sync();if(LOADED&&window.CH&&GA.ME.game==="chess")window.CH.sync();       // the Cricket tab reads its overs from the same entries
  $("#src").innerHTML=parts.join("<br>");
  const out=$("#ghOut");
  if(out)out.onclick=e=>{e.preventDefault();if(confirm("Disconnect this device from GitHub? The token is removed from this device."))disconnect();};
}
/* read the file fresh, apply the change, write it back (and commit). If the
   file changed underneath us (the other device saved), read again and retry. */
async function mutate(fn,message,created){
  for(let attempt=1;;attempt++){
    const res=await Host.load(true,true);
    HOST_INFO=res||{};
    SESSION=new Set((res&&res.sessionIds)||[]);
    const next=fn(entriesFromCsv((res&&res.csv)||""));
    let out;
    try{out=await Host.save(entriesToCsv(next),message,created);}
    catch(e){if(e instanceof Conflict&&attempt<3)continue;throw e;}
    [].concat(created||[]).forEach(id=>SESSION.add(id));
    GA.setEntries(next);
    renderSrc();
    return out||{};
  }
}

/* Saves feel instant: the change shows here at once, then it's written in
   the background, one save at a time (fn is re-run on the fresh file, so the
   other device's entries are kept). On failure the file is re-read. */
let PEND=[],saveQ=Promise.resolve();
function commit(fn,message,created,verb){
  const local=fn(GA.allRows().map(e=>Object.assign({},e)));   // throws on a bad change: nothing happens
  if(GA.ME!==GA.PEOPLE[0])message=message.replace(/^GA:/,"GA "+GA.ME.name+":");
  const job={fn};PEND.push(job);
  [].concat(created||[]).forEach(id=>SESSION.add(id));
  GA.setEntries(local);renderSrc();rerender();toast(verb+" · saving…");
  return saveQ=saveQ.then(async()=>{
    let failed="";
    try{const res=await mutate(fn,message,created);PEND.splice(PEND.indexOf(job),1);applyPending();if(!PEND.length)toast(savedMsg(res,verb));}
    catch(e){failed=String(e&&e.message||e);PEND.splice(PEND.indexOf(job),1);toast("Not saved: "+String(e&&e.message||e),true);try{await loadEntries(true);}catch(_){}applyPending();}
    renderSrc();rerender();
    return failed;                 // "" when it was saved
  });
}
function applyPending(){
  if(!PEND.length)return;
  let l=GA.allRows().map(e=>Object.assign({},e));
  for(const j of PEND){try{l=j.fn(l);}catch(e){}}
  GA.setEntries(l);
}

/* ===========================================================================
   SHARED BITS
   =========================================================================== */
function nav(prevId,nextId,label,prevOk,nextOk){
  return `<div class="boardnav"><button class="navbtn" id="${prevId}" ${prevOk?"":"disabled"}>‹</button><div class="navlbl">${label}</div><button class="navbtn" id="${nextId}" ${nextOk?"":"disabled"}>›</button></div>`;
}
/* the board: the top 10 and the players around you; the rest open on a click */
let ALL_ROWS=false;
function foldList(sel){
  const list=$(sel);if(!list)return;
  const draw=()=>{
    list.querySelectorAll(".rest").forEach(x=>x.remove());
    const rows=[...list.querySelectorAll(".row")],me=rows.findIndex(r=>r.classList.contains("you"));let from=-1;
    const more=(a,b)=>`<button type="button" class="rest">${a===b?"#"+a:`#${a} to #${b}`}</button>`;
    rows.forEach((r,i)=>{
      const keep=ALL_ROWS||i<10||r.classList.contains("rival")||Math.abs(i-me)<=3||r.getAttribute("aria-expanded")==="true";r.classList.toggle("off",!keep);
      if(!keep&&from<0)from=i;if(keep&&from>=0){r.insertAdjacentHTML("beforebegin",more(from+1,i));from=-1;}
    });
    if(from>=0)list.insertAdjacentHTML("beforeend",more(from+1,rows.length));
    if(ALL_ROWS&&rows.length>10)list.insertAdjacentHTML("beforeend",`<button type="button" class="rest">Show fewer</button>`);
    list.querySelectorAll(".rest").forEach(b=>b.onclick=()=>{ALL_ROWS=!ALL_ROWS;draw();if(!ALL_ROWS)list.previousElementSibling.scrollIntoView({block:"start"});});
  };
  draw();
}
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
/* one line, like a to-do: click it to edit, untick it to send it back to the to-do list */
function entryHtml(e){
  const can=SESSION.has(e.id)&&Host.kind!=="browser",over=GA.isOver(e)?overOf(e):null,cl=levelsOf(e.courage),ol=levelsOf(e.output),m=[];
  const title=over?over.topic:titleOf(e),t=e.logged_at&&e.logged_at.length>=16?e.logged_at.slice(11,16):"",what=w=>w&&w!==title?" "+esc(w):"";
  if(over)m.push(esc(over.who));
  if(e.category&&e.category!==title)m.push(esc(e.category));
  if(cl.length)m.push(`<span class="c">courage ${cl.join(" + ")}</span>`+what(e.courage_what));
  if(ol.length)m.push(`<span class="o">output ${ol.join(" + ")}</span>`+what(e.output_what));
  const inner=`<span class="ttl">${esc(title)}</span><span class="tmeta">${m.join(" · ")}</span>`;
  return `<div class="task done log${LAST_NEW.includes(e.id)?" new":""}">
    ${can&&!over?`<button type="button" class="tcheck on" data-undo="${esc(e.id)}" title="Not done: move it back to the to-do list" aria-label="Not done" aria-pressed="true"></button>`:`<i class="tcheck on still"></i>`}
    ${can?`<button type="button" class="tmain" data-edit="${esc(e.id)}" title="Edit">${inner}</button>`:`<div class="tmain" title="${esc([e.courage_what,e.output_what].filter(w=>w&&w!==title).join(" · "))}${e.courage_what||e.output_what?"\n":""}Locked${t?" · logged at "+t:""}. Only entries made since the app was opened can be changed.">${inner}</div>`}
    <span class="ttime">${+e.hours?`<b>${fmtT(+e.hours)}</b>`:""}</span>
    ${can?`<button type="button" class="tdel" data-del="${esc(e.id)}" title="Delete" aria-label="Delete ${esc(title)}">×</button>`:"<span></span>"}</div>`;
}
/* a to-do: tick it, then Save turns the ticked ones into real entries; always editable */
const TICKED=new Map();          // id -> the day it was ticked on: a late to-do counts there, not on the day it was planned for
/* 15m, 1h, 1.5h */
const fmtT=h=>h>0&&h<1?Math.round(h*60)+"m":fmtH(h)+"h";
const titleOf=e=>e.note||e.courage_what||e.output_what||e.category||"to-do";
/* "Cricket: McCullum 8 · topic [tag]" -> what to show for an over */
const overOf=e=>{const m=/^(?:Cricket|Chess): (.+? -?\d+%?) · (.*?)(?: \[[^\]]*\])?$/.exec(e.note||"");return m?{who:m[1],topic:m[2]}:null;};
const kidLabel=e=>{const o=overOf(e);return o?o.who:e.note||(e.id.endsWith(GA.OWN)?"Logged when done":"Time");};
const OPEN=new Set();              // to-dos whose time entries are showing
/* one line per to-do, open or finished; click it to edit */
function todoHtml(e){
  const done=!e.todo,title=titleOf(e),plan=GA.plannedOf(e),kids=GA.kids(e.id),spent=GA.spentOf(e.id),ro=Host.kind==="browser",open=OPEN.has(e.id)&&kids.length;
  const got=GA.tallyOf(e.id),own=done&&kids.length===1&&kids[0].id===e.id+GA.OWN,late=!done&&e.date<GA.TODAY_S,ahead=!done&&e.date>GA.TODAY_S,on=done||TICKED.has(e.id);
  const m=[];
  if(late)m.push(`<span class="late">${fmtD(GA.parseYmd(e.date))}</span>`);
  if(e.category&&e.category!==title)m.push(esc(e.category));
  /* with entries: what they add up to / the plan, like the time; without: the plan */
  for(const [k,c,n] of [["courage","c",got.c],["output","o",got.o]]){
    const l=levelsOf(e[k]),p=levelSum(l),w=e[k+"_what"],num=!kids.length||(own&&n===p)?l.join(" + "):n||p?n+(p?" / "+p:""):"";
    if(num||w)m.push(`<span class="${c}">${k}${num?" "+num:""}</span>`+(w&&w!==title?" "+esc(w):""));
  }
  const time=kids.length?`<b>${spent?fmtT(spent):"0m"}</b>${plan&&!(own&&spent===plan)?" / "+fmtT(plan):""}`:plan?fmtT(plan):"";
  return `<div class="task${done?" done":TICKED.has(e.id)?" ticked":""}${LAST_NEW.includes(e.id)?" new":""}">
    <button type="button" class="tcheck${on?" on":""}" ${done?`data-undo="${esc(e.id)}" title="Move it back to the to-do list" aria-label="Not done"`:`data-done="${esc(e.id)}" title="${ahead?"Planned for a later day":kids.length?"Done: its entries are already counted":"Tick it, then press Log it"}" aria-label="Done"`} aria-pressed="${on}"${ahead||ro?" disabled":""}></button>
    <button type="button" class="tmain" data-edit="${esc(e.id)}" title="Edit"><span class="ttl">${esc(title)}</span><span class="tmeta">${m.join(" · ")}</span></button>
    ${kids.length?`<button type="button" class="ttime" data-open="${esc(e.id)}" aria-expanded="${!!open}" title="${plural(kids.length,"entry")}">${time}</button>`:`<span class="ttime">${time}</span>`}
    ${done||ro?"<span></span>":`<button type="button" class="tplay" data-play="${esc(e.id)}" title="${GA.ME.game==="chess"?"Play a game with this":"Play an over for this"}" aria-label="Play: ${esc(title)}"${GA.ME.game?"":" hidden"}></button>`}
    ${open?`<div class="tkids">${kids.map(k=>`<div><span>${fmtD(GA.parseYmd(k.date))}</span><span>${[esc(kidLabel(k)),...rated(k)].join(" · ")}</span><span>${+k.hours?fmtT(+k.hours):""}</span></div>`).join("")}</div>`:""}</div>`;
}
/* an entry's own courage and output */
const rated=e=>[["courage","c"],["output","o"]].filter(([k])=>levelSum(e[k])).map(([k,c])=>`<span class="${c}">${k} ${levelsOf(e[k]).join(" + ")}</span>`+(e[k+"_what"]?" "+esc(e[k+"_what"]):""));
/* time spent on a to-do that isn't on the same page: one line, opens the to-do */
function kidHtml(e){
  const p=GA.allRows().find(x=>x.id===e.parent),live=p&&!p.gone;
  return `<div class="task kid"><i></i><${live?`button type="button" data-edit="${esc(p.id)}" title="Edit"`:"div"} class="tmain"><span class="ttl">${esc(p?titleOf(p):kidLabel(e))}</span><span class="tmeta">${[p?kidLabel(e):"",e.category].filter(Boolean).map(esc).concat(rated(e)).join(" · ")}</span></${live?"button":"div"}><span class="ttime">${+e.hours?`<b>${fmtT(+e.hours)}</b>`:""}</span><span></span></div>`;
}
/* logged rows for a day; time whose to-do is among `shown` is already inside it */
function dayHtml(list,shown){
  const ids=new Set(shown.concat(list).map(e=>e.id));
  return list.filter(e=>!(e.parent&&ids.has(e.parent))).map(e=>GA.isTask(e)?todoHtml(e):e.parent?kidHtml(e):entryHtml(e)).join("");
}
function bindEntryActions(root){
  root.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>{const id=b.dataset.open;OPEN.has(id)?OPEN.delete(id):OPEN.add(id);RENDER[currentTab]();});
  root.querySelectorAll("[data-play]").forEach(b=>b.onclick=()=>{const g=GA.ME.game==="chess"?window.CH:window.CK;if(g)g.play(b.dataset.play);});
  root.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>openForm(GA.allRows().find(e=>e.id===b.dataset.edit)));
  root.querySelectorAll("[data-done]").forEach(b=>b.onclick=()=>{const id=b.dataset.done,day=currentTab==="today"&&selDay?selDay:GA.TODAY_S;
    if(GA.kids(id).length){saveTicked(new Map([[id,day]]));return;}      // its time is already logged, so there is nothing to check: done at once
    TICKED.has(id)?TICKED.delete(id):TICKED.set(id,day);
    b.classList.toggle("on",TICKED.has(id));b.setAttribute("aria-pressed",String(TICKED.has(id)));b.closest(".task").classList.toggle("ticked",TICKED.has(id));updateDoneBar();});
  root.querySelectorAll("[data-undo]").forEach(b=>b.onclick=()=>undoDone(b.dataset.undo));
  root.querySelectorAll("[data-addtodo]").forEach(b=>b.onclick=()=>openForm(null,"todo",b.dataset.addtodo));
  root.querySelectorAll("[data-addlog]").forEach(b=>b.onclick=()=>openForm(null,"log",b.dataset.addlog));
  root.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>deleteEntry(b.dataset.del));
}

/* ===========================================================================
   TODAY (daily hours game)
   =========================================================================== */
/* goals from config.js, by main category; only https links are made clickable */
let GOALS={};
function renderGoals(){$("#goalsBody").innerHTML=goalsHtml()||`<div class="empty">No goals yet. Add them under <b>goals</b> in config.js.</div>`;}
function goalsHtml(){
  const cats=Object.keys(GOALS).filter(c=>Array.isArray(GOALS[c])&&GOALS[c].length);
  if(!cats.length)return "";
  return `<div class="goals">${cats.map(c=>`<div class="goal"><span class="gcat">${esc(c)}</span><div>${GOALS[c].map(g=>
    `<div class="gname">${esc(g.name)}${/^https:\/\//.test(g.link||"")?` <a href="${esc(g.link)}" target="_blank" rel="noopener noreferrer">${esc(new URL(g.link).hostname.replace(/^www\./,""))} ↗</a>`:""}</div>`).join("")}</div></div>`).join("")}</div>`;
}
let selDay=null;
function renderToday(){
  const body=$("#todayBody"),TODAY=GA.TODAY_S;
  if(TODAY<GA.SEASON_S){body.innerHTML=`<div class="empty">The season starts on ${fmtDs(GA.SEASON_S)}.</div>`;return;}
  if(!selDay||selDay>TODAY)selDay=TODAY;
  if(selDay<GA.SEASON_S)selDay=GA.SEASON_S;
  const prevOk=selDay>GA.SEASON_S,nextOk=selDay<TODAY;
  let html=nav("dPrev","dNext",fmtDs(selDay)+(selDay===TODAY?" · today":""),prevOk,nextOk);
  const dayEntries=GA.entries().filter(e=>e.date===selDay);
  const dayTodos=GA.todos().filter(e=>e.date===selDay||(selDay===TODAY&&e.date<TODAY)).sort((a,b)=>a.date.localeCompare(b.date)||String(a.logged_at).localeCompare(String(b.logged_at)));
  const todoList=`<div class="section-title tsec"><span>To-do${dayTodos.length?" · "+dayTodos.length:""}</span>${Host.kind==="browser"?"":`<span class="tbtns"><button type="button" class="tadd" data-addtodo="${selDay}">＋ to-do</button></span>`}</div>`+
    (dayTodos.length?`<div class="todaylog">${dayTodos.map(todoHtml).join("")}</div>`:`<div class="tnone">Nothing planned. Plan the day, then tick things off as you do them.</div>`);
  const logged=dayHtml(dayEntries,dayTodos);
  const logList=todoList+`<div class="section-title tsec"><span>Logged ${selDay===TODAY?"today":"this day"}</span>${Host.kind==="browser"?"":`<span class="tbtns"><button type="button" class="tadd tlog" data-addlog="${selDay}">＋ log</button></span>`}</div>`+
    (logged?`<div class="todaylog">${logged}</div>`:`<div class="tnone">Nothing logged yet.</div>`);
  if(!GA.isGameDay(selDay)){
    body.innerHTML=html+`<div class="empty">Holiday — no game today.</div>`+dareHtml(selDay)+logList;bindDayNav();bindEntryActions(body);return;
  }
  const rows=GA.dayResults(selDay,null,new Date()),me=rows.find(r=>r.me);
  const ghosts=rows.filter(r=>!r.me);
  const tenth=ghosts[9]?ghosts[9].marks:0;
  const now=new Date(),live=!GA.isDayOver(selDay,now);
  let gap;
  if(me.rank<=10){const below=rows[me.rank];gap=`<div class="gap">In the top 10. Cushion over #${me.rank+1}: <b>${below?me.marks-below.marks:"—"}</b> marks.</div>`;}
  else gap=`<div class="gap behind"><b>${Math.max(0,tenth-me.marks)}</b> marks more for the top 10 today (#10 ${live?"is on":"posted"} ${tenth}/${GA.PAPER_MAX}).</div>`;
  const raw=GA.myCourageRaw(selDay);
  const capNote=raw>me.c?`<div class="gap">${raw} courage pts logged; ${GA.C_CAP} count (daily cap).</div>`:"";
  html+=`<div class="period"><div class="meta">${live?`<span class="badge live">LIVE</span> <span class="live-dot"></span>ghosts ${Math.round(GA.postedShare(selDay,now)*100)}% posted · final at ${GA.fmtClock(GA.LATEST_END)}`:`<span class="badge final">FINAL</span> day result`}</div></div>`;
  html+=`<div class="you-card"><div class="you-rank">#${me.rank}<small>OF ${rows.length}</small></div>
    <div class="you-mid"><div class="name">${esc(me.name)}</div>${gap}${capNote}</div>
    <div class="you-total"><div class="n">${me.marks}<span class="of">/${GA.PAPER_MAX}</span></div><div class="lbl">marks today</div></div></div>`;
  html+=paper({m:me.hm,d:`${fmtH(me.v)}h of ${SUBJ.hours.fullDay}`},{m:me.cm,d:`${pts(me.c)} of ${GA.r2(SUBJ.courage.day)}`},{m:me.sm,d:`${pts(me.s)} of ${GA.r2(SUBJ.shipping.day)}`});
  html+=dareHtml(selDay)+logList+fieldBestHtml(selDay,now);
  html+=`<div class="list-head r6"><span class="r-num">Rank</span><span>Name</span><span class="sc" title="Hours marks">H</span><span class="sc" title="Courage marks">C</span><span class="sc" title="Output marks">O</span><span class="r-num">Total</span></div>
    <div class="list" id="todayList">${rows.map(r=>{
      const c=["row","r6"];if(r.me)c.push("you");if(r.rank<=3)c.push("top3");if(r.rival)c.push("rival");else if(!r.me&&GA.isGhosted(r.id,selDay))c.push("ghosted");
      const roll=r.me||r.rival?"":`<span class="id">#${String(r.id).padStart(3,"0")}</span>`;
      return `<div class="${c.join(" ")}"${r.me?"":` data-g="${r.id}" data-n="${esc(r.name)}"`}><span class="rank">${r.rank}</span><span class="nm">${esc(r.name)}${roll}</span>
        <span class="sc" title="${fmtH(r.v)}h">${r.hm}</span><span class="sc" title="${pts(r.c)} courage">${r.cm}</span><span class="sc" title="${pts(r.s)} output">${r.sm}</span>
        <span class="tot">${r.marks}<small class="mk">${fmtH(r.v)}h</small></span></div>`;
    }).join("")}</div>`;
  body.innerHTML=html;bindDayNav();bindEntryActions(body);bindGhostRows("#todayList",id=>typeof id==="string"?rivalHtml(id,[selDay]):ghostDayHtml(id,selDay,new Date()));foldList("#todayList");
}
/* ===========================================================================
   WHAT THE OTHERS DID — entries from data/ghosts.js, under their row
   =========================================================================== */
let BEST_OPEN=false;
let LIB=null,openRow=null;       // openRow: the player whose day is open
async function loadGhosts(){
  try{
    if(Host.kind==="github"){
      const f=await GH.read(GH.settings(),"data/ghosts.js");if(!f.text)return;
      const w={};new Function("window",f.text)(w);LIB=w.GHOSTS||null;
    }else await new Promise((ok,no)=>{const s=document.createElement("script");s.src="../data/ghosts.js";s.onload=()=>{LIB=window.GHOSTS||null;ok();};s.onerror=no;document.head.appendChild(s);});
    if(LIB&&$("#scrim").hidden)rerender();
  }catch(e){console.warn("ghosts.js",e);}
}
const actHtml=(a,name)=>`<div class="act"><span class="ax">${a.k==="o"?"output":"courage"}</span><span>${name?`<b>${esc(name)}</b> `:""}${esc(a.t)}${a.real?` <i>true story</i>`:""}</span><span class="ap">${a.of?`<i>in progress</i> ${GA.r2(a.pt)} of ${GA.r2(a.of)}`:pts(a.pt)}</span></div>`;
function ghostDayHtml(id,ds,now){
  const a=GA.ghostActsSeen(id,ds,LIB,now);if(!a)return "";
  const g=GA.ghostSeen(id,ds,now),k=GA.ghostDetail(id,ds).value?g.h/GA.ghostDetail(id,ds).value:0;
  const hrs=k>=1?a.hours.map(([w,v])=>`${esc(w)} ${fmtH(v)}h`).join(" · "):a.hours.map(([w])=>esc(w)).join(" · ");
  const big=a.acts.slice().sort((x,y)=>y.pt-x.pt);
  let yest="";      // while today is still filling up, the day before is there too
  if(k<1){const y=GA.ymd(GA.addDays(GA.parseYmd(ds),-1)),b=GA.isGameDay(y)&&GA.ghostActs(id,y,LIB);
    if(b&&b.acts.length)yest=`<p class="when">Yesterday</p>${b.acts.slice().sort((p,q)=>q.pt-p.pt).map(x=>actHtml(x)).join("")}<p class="hrs">${b.hours.map(([w,v])=>`${esc(w)} ${fmtH(v)}h`).join(" · ")}</p>`;}
  return `<div class="gday"><p class="who">${esc(a.who)}</p>${yest?`<p class="when">Today so far</p>`:""}${big.map(x=>actHtml(x)).join("")||`<p class="who">Nothing yet ${ds===GA.TODAY_S?"today":"this day"}.</p>`}
    <p class="hrs">${hrs}</p>${yest}<p class="mind">${esc(a.mind)}</p></div>`;
}
/* what the other person logged on these days */
function rivalHtml(key,dates){
  const list=dates.flatMap(ds=>GA.isGameDay(ds)?GA.rivalActs(key,ds).list:[]),hrs={};
  for(const e of list)if(+e.hours){const c=e.category||"Others";hrs[c]=(hrs[c]||0)+(+e.hours);}
  const acts=list.flatMap(e=>[["o","output"],["c","courage"]].filter(([,k])=>levelSum(e[k])).map(([k,n])=>({k,pt:levelSum(e[n]),t:e[n+"_what"]||e.note||e.category||""}))).sort((a,b)=>b.pt-a.pt).slice(0,8);
  return `<div class="gday">${acts.map(x=>actHtml(x)).join("")}<p class="hrs">${Object.entries(hrs).sort((a,b)=>b[1]-a[1]).map(([w,v])=>`${esc(w)} ${fmtH(v)}h`).join(" · ")||(acts.length?"":"Nothing logged yet.")}</p></div>`;
}
function ghostWeekHtml(id,dates){
  const all=dates.map(ds=>GA.isGameDay(ds)?GA.ghostActs(id,ds,LIB):null).filter(Boolean);if(!all.length)return "";
  const top=all.flatMap(d=>d.acts).sort((a,b)=>b.pt-a.pt).slice(0,8);
  return `<div class="gday"><p class="who">${esc(all[0].who)}</p>${top.map(x=>actHtml(x)).join("")}<p class="mind">${esc(all[all.length-1].mind)}</p></div>`;
}
/* ===========================================================================
   DARE OF THE DAY — one dare, whose idea it was, and a playlist video, from data/dares.js
   =========================================================================== */
let DARES=null;
async function loadDares(){
  try{
    if(Host.kind==="github"){
      const f=await GH.read(GH.settings(),"data/dares.js");if(!f.text)return;
      const w={};new Function("window",f.text)(w);DARES=w.DARES||null;
    }else await new Promise((ok,no)=>{const s=document.createElement("script");s.src="../data/dares.js";s.onload=()=>{DARES=window.DARES||null;ok();};s.onerror=no;document.head.appendChild(s);});
    if(DARES&&$("#scrim").hidden)rerender();
  }catch(e){console.warn("dares.js",e);}
}
/* the next dare each day, round and round; no skipping */
function dareOf(ds){
  const L=DARES&&DARES.list;if(!L||!L.length||ds<DARES.from)return null;
  const n=Math.round((GA.parseYmd(ds)-GA.parseYmd(DARES.from))/864e5);
  return L[n%L.length];
}
let DARE_OPEN=false;             // closed each time the app opens
function dareHtml(ds){
  const d=dareOf(ds);if(!d)return "";
  const link=(u,t)=>`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)} ↗</a>`,own=d.from.startsWith("Video: ");
  const meta=d.min?fmtT(d.min/60):"no set time";
  return `<div class="section-title"><button type="button" class="fold dfold" id="dareFold" aria-expanded="${DARE_OPEN}"><span>Dare ${ds===GA.TODAY_S?"of the day":"that day"}</span><span class="dpeek">${esc(d.name)}</span></button></div>
    <div class="dare"${DARE_OPEN?"":" hidden"}><p class="dname">${esc(d.name)}</p><p class="ddo">${esc(d.do)}</p><p class="dsm"><i>You win if:</i> ${esc(d.win)}</p><p class="dsm"><i>Small version:</i> ${esc(d.small)}</p>
    ${own?"":`<p class="dfrom">Idea from: ${d.url?link(d.url,d.from):esc(d.from)}</p>`}<p class="dfrom">Today's video: ${own?link(d.url,d.from.slice(7)):link("https://www.youtube.com/watch?v="+d.v,d.vt)}</p>
    <p class="dmeta"><span>${meta}</span>${Host.kind==="browser"||ds!==GA.TODAY_S?"":`<button type="button" data-dare="do">Take it</button><button type="button" data-dare="small">Take smaller</button>`}</p></div>`;
}
function bindDare(){
  const f=$("#dareFold");if(f)f.onclick=()=>{DARE_OPEN=!DARE_OPEN;f.setAttribute("aria-expanded",DARE_OPEN);$(".dare").hidden=!DARE_OPEN;};
  document.querySelectorAll("[data-dare]").forEach(b=>b.onclick=()=>{
    const ds=selDay,d=dareOf(ds);if(!d)return;const small=b.dataset.dare==="small";
    openForm(null,"todo",ds);           // filled in like a to-do; nothing is saved until you press save
    const set=(k,v)=>{const i=$(`#fRows [data-k="${k}"]`);if(i&&v){i.value=v;i.dispatchEvent(new Event("input",{bubbles:true}));}};
    set("note",d.name+": "+(small?d.small:d.do));set("category",d.area);set("hours",small||!d.min?"":GA.r2(Math.max(.25,Math.round(d.min/15)/4)));
  });
}
/* the best of the day so far: the players with the most courage + output on the board, with the same marks as the board and their two biggest acts */
function fieldBest(ds,now){
  return GA.dayResults(ds,null,now).filter(r=>!r.me&&r.id<20&&r.cm+r.sm>0).map(r=>{const a=GA.ghostActsSeen(r.id,ds,LIB,now);return {r,acts:a?a.acts.slice().sort((p,q)=>q.pt-p.pt).slice(0,2):[]};})
    .filter(b=>b.acts.length).sort((a,b)=>(b.r.cm+b.r.sm)-(a.r.cm+a.r.sm)||a.r.rank-b.r.rank);
}
function fieldBestHtml(ds,now){
  if(!LIB)return "";
  let best=fieldBest(ds,now),when=ds===GA.TODAY_S?"today":"this day";
  if(ds===GA.TODAY_S&&now&&best.filter(b=>b.r.cm+b.r.sm>=20).length<5){      // early in the day little is done: show yesterday's until five players have something
    const y=GA.ymd(GA.addDays(GA.parseYmd(ds),-1));if(GA.isGameDay(y)&&GA.ghostActs(0,y,LIB)){best=fieldBest(y,now);when="yesterday";}
  }
  const row=({r,acts})=>`<div class="act best"><span><b>${esc(r.name)}</b> ${acts.map(x=>esc(x.t)+(x.of?` <i>(in progress)</i>`:"")).join(" · ")}</span><span class="ap">${[r.cm?`<span class="c">courage ${r.cm}</span>`:"",r.sm?`<span class="o">output ${r.sm}</span>`:""].filter(Boolean).join(" · ")}</span></div>`;
  return best.length?`<div class="section-title"><button type="button" class="fold" id="bestFold" aria-expanded="${BEST_OPEN}">Best of the others ${when}</button></div><div class="fbest"${BEST_OPEN?"":" hidden"}>${best.slice(0,5).map(row).join("")}</div>`:"";
}
/* rows open and close on click; html(id) gives what goes under the row */
function bindGhostRows(sel,html){
  const list=$(sel);if(!list)return;
  list.querySelectorAll(".row[data-g]").forEach(row=>{
    const riv=row.classList.contains("rival"),id=riv?row.dataset.g:+row.dataset.g,inner=()=>html(id);
    if(!riv&&!(LIB&&LIB.players[GA.realNameOf(id)])||!inner())return;
    row.classList.add("opens");row.tabIndex=0;row.setAttribute("role","button");
    const set=on=>{const nx=row.nextElementSibling;if(nx&&nx.classList.contains("gday"))nx.remove();row.setAttribute("aria-expanded",on);if(on)row.insertAdjacentHTML("afterend",inner());};
    const flip=()=>{const on=row.getAttribute("aria-expanded")!=="true";if(on)list.querySelectorAll('.row[aria-expanded="true"]').forEach(r=>{r.setAttribute("aria-expanded",false);const n=r.nextElementSibling;if(n&&n.classList.contains("gday"))n.remove();});openRow=on?id:null;set(on);};
    row.onclick=flip;row.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();flip();}};
    set(openRow===id);
  });
}
function bindDayNav(){
  bindDare();
  const f=$("#bestFold");if(f)f.onclick=()=>{BEST_OPEN=!BEST_OPEN;f.setAttribute("aria-expanded",BEST_OPEN);$(".fbest").hidden=!BEST_OPEN;};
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
    <div class="meta"><span class="badge live">LIVE</span> <span class="live-dot"></span>sealed · hours on ${Math.min(GA.K_PICK,dates.filter(GA.isGameDay).length)} of ${dates.filter(GA.isGameDay).length} days drawn at week end · results ${resultsAt(W.end)}</div></div>`;
  html+=dayCells(dates,my,null,{live:true});
  const pr=GA.weekProjection(W.ws);
  if(!pr){body.innerHTML=html+`<div class="empty">No game days played yet this week.</div>`;return;}
  const P=paper(
    {m:pr.hmMid,d:`${fmtH(pr.myTot)}h · avg ${fmtH(pr.myAvg)}/day`},
    {m:pr.cm,d:`${pts(pr.myC)} · ${GA.r2(GA.courageFull(pr.n,pr.ws))} = full`},
    {m:pr.sm,d:`${pts(pr.myS)} · ${GA.r2(GA.outputFull(pr.n,pr.ws))} = full`});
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
      <div class="gap">You're on <b>${pr.mid}</b> marks · the #10 pace so far is <b>${pr.tenth}</b>.</div>${pr.g.filter(g=>g.rival).map(g=>`<div class="gap">${esc(g.name)} is on <b>${g.exp}</b>${pr.mid===g.exp?": level":`: you're ${Math.abs(pr.mid-g.exp)} ${pr.mid>g.exp?"ahead":"behind"}`}.</div>`).join("")}</div>
    <div class="you-total"><div class="n">${pr.mid}<span class="of">/${GA.PAPER_MAX}</span></div><div class="lbl">marks so far</div></div></div>`;
  html+=P;
  html+=catSplitHtml(dates,null,true);
  if(vis==="full"){
    const rows=pr.g.map(g=>({id:g.id,me:false,rival:g.rival,name:g.rival?g.name:GA.nameOf(g.id),x:g.exp}));
    rows.push({id:-1,me:true,name:CFG.myName||"You",x:pr.mid});
    rows.sort((a,b)=>b.x-a.x||(a.me?-1:b.me?1:a.id-b.id));rows.forEach((r,i)=>r.rank=i+1);
    html+=`<div class="list-head"><span class="r-num">Rank</span><span>Name (expected)</span><span class="r-num">Marks</span></div>
      <div class="list" id="weekList">${rows.map(r=>{const c=["row"];if(r.me)c.push("you");if(r.rival)c.push("rival");else if(!r.me&&GA.isGhosted(r.id))c.push("ghosted");
        return `<div class="${c.join(" ")}"><span class="rank">${r.rank}</span><span class="nm">${esc(r.name)}</span><span class="tot">${r.x}</span></div>`;}).join("")}</div>`;
  }else{
    html+=`<div class="sealed">Ghost standings are sealed until the draw.</div>`;
  }
  body.innerHTML=html;bindCats(body,renderWeek);foldList("#weekList");
}

/* ===========================================================================
   RESULTS (finished weeks)
   =========================================================================== */
let selWeek=null;
/* when a week ending on `end` goes final: the latest ghost window closing (Mon 4AM) */
function resultsAt(end){return fmtDs(GA.ymd(GA.addDays(end,Math.floor(GA.LATEST_END/24))))+" at "+GA.fmtClock(GA.LATEST_END);}
function renderResults(){
  const body=$("#resultsBody"),FW=GA.FINAL_WEEKS;
  if(!FW.length){
    const WL=GA.WEEK_LIST;
    const lastEnd=WL.length?WL[0].end:GA.addDays(GA.mondayOf(GA.SEASON),6);
    body.innerHTML=`<div class="empty">No results yet. The first draw is revealed on ${resultsAt(lastEnd)}.</div>`;return;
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
  html+=paper({m:me.hm,d:`${fmtH(me.score)}h on drawn days`},{m:me.cm,d:`${pts(me.courage)} of ${GA.r2(GA.courageFull(R.n,R.ws))}`},{m:me.sm,d:`${pts(me.shipping)} of ${GA.r2(GA.outputFull(R.n,R.ws))}`});
  html+=`<div class="section-title">Your draw (hours)</div>`+dayCells(R.dates,me.vals,me.drawn);
  html+=catSplitHtml(R.dates,me.drawn,false);
  html+=`<div class="list-head r7"><span class="r-num">Rank</span><span>Name</span><span class="h-dots">Drawn</span><span class="sc" title="Hours marks">H</span><span class="sc" title="Courage marks">C</span><span class="sc" title="Output marks">O</span><span class="r-num">Total</span></div>
    <div class="list" id="resList">${R.rows.map(r=>{
      const c=["row","r7"];if(r.me)c.push("you");if(r.rank<=3)c.push("top3");if(r.rival)c.push("rival");else if(!r.me&&GA.isGhosted(r.id,W.ws))c.push("ghosted");
      const roll=r.me||r.rival?"":`<span class="id">#${String(r.id).padStart(3,"0")}</span>`;
      const dots=R.dates.map((ds,i)=>`<i class="dot${r.drawn.has(ds)?" on":""}${R.game[i]?"":" off"}" title="${GA.dowOf(ds)} ${fmtH(r.vals[i])}h${r.drawn.has(ds)?" · drawn":""}"></i>`).join("");
      return `<div class="${c.join(" ")}"${r.me?"":` data-g="${r.id}" data-n="${esc(r.name)}"`}><span class="rank">${r.rank}</span><span class="nm">${esc(r.name)}${roll}</span><span class="dots">${dots}</span>
        <span class="sc" title="${fmtH(r.score)}h drawn">${r.hm}</span><span class="sc" title="${pts(r.courage)} courage">${r.cm}</span><span class="sc" title="${pts(r.shipping)} output">${r.sm}</span>
        <span class="tot">${r.marks}<small class="mk">${fmtH(r.score)}h</small></span></div>`;
    }).join("")}</div>`;
  body.innerHTML=html;
  const p=$("#wPrev"),n=$("#wNext");
  if(p)p.onclick=()=>{selWeek--;renderResults();};
  if(n)n.onclick=()=>{selWeek++;renderResults();};
  bindCats(body,renderResults);
  bindGhostRows("#resList",id=>typeof id==="string"?rivalHtml(id,R.dates):ghostWeekHtml(id,R.dates));
  foldList("#resList");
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
    const s=GA.ymd(d);if(!GA.isGameDay(s)||!GA.isDayOver(s))continue;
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
  let html=`<div class="loghint">${mine?`You can edit or delete the ${plural(mine,"entry")} made since the app was opened.`:"Entries made since the app was opened can be edited or deleted."} Older ones are locked. To-dos can always be changed, finished ones too.${Host.kind==="browser"?" <b>This browser view is read-only.</b>":""}</div>`;
  const todos=GA.todos();
  if(!list.length&&!todos.length){$("#logBody").innerHTML=html+`<div class="empty">Nothing logged yet this season. Press <b>＋ Log</b> ${/Mac|iPhone|iPad/.test(navigator.platform)?" (or ⌘N)":""} to add your first entry.</div>`;return;}
  const byDate={},tByDate={};list.forEach(e=>(byDate[e.date]=byDate[e.date]||[]).push(e));
  todos.forEach(e=>{(tByDate[e.date]=tByDate[e.date]||[]).push(e);byDate[e.date]=byDate[e.date]||[];});
  html+=Object.keys(byDate).sort().reverse().map(ds=>{
    const es=byDate[ds],ts=tByDate[ds]||[];
    const real=es.filter(e=>!GA.isTask(e)),h=real.reduce((a,e)=>a+(+e.hours||0),0),c=real.reduce((a,e)=>a+levelSum(e.courage),0),s=real.reduce((a,e)=>a+levelSum(e.output),0);
    const sum=[fmtH(h)+"h"];if(c)sum.push(pts(Math.min(c,GA.C_CAP))+" courage"+(c>GA.C_CAP?" (cap)":""));if(s)sum.push(pts(s)+" output");
    if(ts.length)sum.push(plural(ts.length,"to-do"));
    return `<div class="logday"><div class="ld"><span>${fmtDs(ds)}${GA.isGameDay(ds)?"":" · holiday / off-season"}</span><span>${sum.join(" · ")}</span></div>${ts.map(todoHtml).join("")}${dayHtml(es,ts)}</div>`;
  }).join("");
  $("#logBody").innerHTML=html;bindEntryActions($("#logBody"));
}

/* ===========================================================================
   FORM: new / edit
   =========================================================================== */
let subject=null;                 // the to-do (open or finished) being edited, with its time entries
let editing=null;                 // the entry being edited (edit = one row), or null
let formMode="log";               // "log" = real entries, "todo" = planned items
const todoMax=()=>GA.ymd(GA.addDays(GA.parseYmd(GA.TODAY_S),60));
function fillCatList(){
  const seen=new Set(),opts=[];
  GA.SUB_LIST.concat(GA.CAT_ORDER.map(k=>GA.CAT_LABEL[k])).forEach(s=>{const k=s.toLowerCase();if(!seen.has(k)){seen.add(k);opts.push(s);}});
  $("#catList").innerHTML=opts.map(s=>`<option value="${esc(s)}">`).join("");
}
const ROW_KEYS=["date","hours","category","note","courage","courage_what","output","output_what"];
function rowHtml(e){
  const v=k=>esc(e[k]==null?"":String(e[k]));
  return `<div class="erow" data-id="${esc(e.id||"")}">
    <div class="eline">
      <input type="date" data-k="date" value="${v("date")}" min="${GA.SEASON_S}" max="${formMode==="todo"?todoMax():GA.TODAY_S}" aria-label="Date" />
      <input type="number" data-k="hours" value="${+e.hours?v("hours"):""}" min="0" max="${GA.MAXD}" step="0.25" inputmode="decimal" placeholder="hours" aria-label="Hours" />
      <input type="text" data-k="category" value="${v("category")}" list="catList" placeholder="category" aria-label="Category" />
      <input type="text" data-k="note" value="${v("note")}" placeholder="${formMode==="todo"||GA.isTask(e)?"to-do":"note"}" aria-label="${formMode==="todo"?"To-do":"Note"}" class="enote"${GA.isOver(e)?" readonly":""} />
      <button type="button" class="erm" title="Remove this entry" aria-label="Remove">×</button>
    </div>
    <div class="eline">
      <span class="etag c" title="Courage">C</span><input type="text" data-k="courage" class="pts" value="${levelsOf(e.courage).join(" ")}" placeholder="pts" aria-label="Courage ratings" autocapitalize="off" spellcheck="false" />
      <input type="text" data-k="courage_what" value="${v("courage_what")}" placeholder="what was scary?" aria-label="What was scary" />
      <span class="etag o" title="Output">O</span><input type="text" data-k="output" class="pts" value="${levelsOf(e.output).join(" ")}" placeholder="pts" aria-label="Output ratings" autocapitalize="off" spellcheck="false" />
      <input type="text" data-k="output_what" value="${v("output_what")}" placeholder="what went out?" aria-label="What went out" />
    </div>
    <div class="ehint"></div>
  </div>`;
}
/* the entries of the to-do being edited, each with its own courage and output: change it, add some, or take some out (it can be put back) */
function subHtml(e){
  const over=GA.isOver(e),gone=!!e.gone,has=levelSum(e.courage)||levelSum(e.output),pt=(k,tag,ph)=>`<span class="etag ${tag}">${tag.toUpperCase()}</span><input type="text" data-s="${k}" class="pts" value="${levelsOf(e[k]).join(" ")}" placeholder="pts" aria-label="${k==="courage"?"Courage":"Output"} of this entry" autocapitalize="off" spellcheck="false" /><input type="text" data-s="${k}_what" value="${esc(e[k+"_what"]||"")}" placeholder="${ph}" aria-label="${ph}" />`;
  return `<div class="sub${gone?" gone":""}" data-sub="${esc(e.id||"")}">
    <input type="date" data-s="date" value="${esc(e.date)}" min="${GA.SEASON_S}" max="${GA.TODAY_S}" aria-label="Date" />
    <input type="number" data-s="hours" value="${gone?+e.plan||"":+e.hours||""}" min="0" max="${GA.MAXD}" step="0.25" inputmode="decimal" placeholder="hours" aria-label="Hours" />
    ${over?`<span>${esc(kidLabel(e))}</span>`:`<input type="text" data-s="note" value="${esc(e.note||"")}" placeholder="${e.id&&e.id.endsWith(GA.OWN)?"logged when done":"what"}" aria-label="What" />`}
    <button type="button" class="srm" title="${gone?"Put it back":"Take it out"}" aria-label="${gone?"Put it back":"Take it out"}">${gone?"↺":"×"}</button>
    ${has?"":`<button type="button" class="srate">＋ courage, output</button>`}<div class="srow"${has?"":" hidden"}>${pt("courage","c","what was scary?")}${pt("output","o","what went out?")}</div></div>`;
}
function bindSub(el){
  el.querySelector(".srm").onclick=()=>{
    if(!el.dataset.sub)el.remove();
    else{const g=el.classList.toggle("gone"),b=el.querySelector(".srm");b.textContent=g?"↺":"×";b.title=g?"Put it back":"Take it out";b.setAttribute("aria-label",b.title);}
    validate(false);};
  const r=el.querySelector(".srate");if(r)r.onclick=()=>{r.remove();const l=el.querySelector(".srow");l.hidden=false;l.querySelector("input").focus();};
  el.addEventListener("input",()=>validate(false));
}
function showSubs(e){
  $("#fRows").insertAdjacentHTML("beforeend",`<div class="subs"><div class="subh"><span id="subSum"></span><button type="button" id="subAdd">＋ entry</button></div>${GA.kids(e.id,true).sort((a,b)=>a.date.localeCompare(b.date)||String(a.logged_at).localeCompare(String(b.logged_at))).map(subHtml).join("")}</div>`);
  document.querySelectorAll("#fRows .sub").forEach(bindSub);
  $("#subAdd").onclick=()=>{$("#fRows .subs").insertAdjacentHTML("beforeend",subHtml({id:"",date:GA.TODAY_S,hours:0}));const l=[...document.querySelectorAll("#fRows .sub")].pop();bindSub(l);l.querySelector('[data-s="hours"]').focus();validate(false);};
}
/* -> {subs, err}: the entries as they stand in the form */
function readSubs(category){
  const byId=new Map(GA.kids(subject.id,true).map(e=>[e.id,e])),subs=[],day={};let err="";
  document.querySelectorAll("#fRows .sub").forEach(el=>{
    const g=k=>{const i=el.querySelector(`[data-s="${k}"]`);return i?i.value.trim().replace(/\s+/g," "):null;},id=el.dataset.sub,old=byId.get(id),gone=el.classList.contains("gone");
    const s={id,date:g("date"),hours:GA.r2(+g("hours")||0),note:g("note"),gone,courage:g("courage"),courage_what:g("courage_what"),output:g("output"),output_what:g("output_what")};
    if(!id&&!s.hours&&!s.note&&!s.courage&&!s.courage_what&&!s.output&&!s.output_what)return;
    if(!id)s.add=true;
    if(old){s.moved=s.date!==old.date;if(!old.gone)day[old.date]=(day[old.date]||0)-(+old.hours||0);}
    subs.push(s);if(gone)return;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(s.date)||s.date>GA.TODAY_S||s.date<GA.SEASON_S)err=err||"Pick a day for the entry, up to today.";
    else{const ck=GA.checkEntry({date:s.date,hours:0,category,courage:s.courage,courage_what:s.courage_what,output:s.output,output_what:s.output_what,timed:true},null,[]);
      if(ck.errs.length)err=err||ck.errs[0];
      else if(!(s.hours>0)&&!s.courage&&!s.output)err=err||"Put in hours, courage or output, or take that line out.";}
    if(s.add&&s.hours&&!category)err=err||"Pick a category for the hours.";
    day[s.date]=(day[s.date]||0)+s.hours;
  });
  for(const d in day)if(!err&&day[d]>0&&GA.mySessions(d,null)+day[d]>GA.MAXD)err=`That makes ${fmtH(GA.mySessions(d,null)+day[d])}h in one day.`;
  return {subs,err};
}
const rowEls=()=>[...document.querySelectorAll("#fRows .erow")];
function addRow(e,focus){
  const last=rowEls().pop();
  const d=e||{date:last?last.querySelector('[data-k="date"]').value:GA.TODAY_S};
  $("#fRows").insertAdjacentHTML("beforeend",rowHtml(d));
  const el=rowEls().pop();
  el.addEventListener("input",()=>validate(false));
  el.querySelector(".erm").onclick=()=>{
    if(rowEls().length>1)el.remove();else el.querySelectorAll("input").forEach(i=>{if(i.dataset.k!=="date")i.value="";});
    validate(false);
  };
  if(focus)setTimeout(()=>el.querySelector('[data-k="hours"]').focus(),30);
  validate(false);
}
function readRow(el){
  const g=k=>el.querySelector(`[data-k="${k}"]`).value.trim().replace(/\s+/g," ");
  const h=g("hours");
  return {date:g("date"),hours:h===""?0:GA.r2(+h),category:g("category"),courage:g("courage"),courage_what:g("courage_what"),
    output:g("output"),output_what:g("output_what"),note:g("note"),rowId:el.dataset.id||""};
}
const blankRow=v=>!(+v.hours)&&!v.category&&!v.courage&&!v.courage_what&&!v.output&&!v.output_what&&!v.note;
/* openForm(null) = new entries; openForm(null,"todo",date) = new to-dos;
   openForm(entry) = edit it (a to-do stays a to-do); openFinish = log ticked to-dos */
function openForm(entry,mode,date){
  if(Host.kind==="browser"){toast("Read-only in a browser. Open the Ghost Academy app to log.",true);return;}
  editing=entry||null;finishing=null;$("#entryForm").classList.remove("finishing");
  formMode=mode||(entry&&entry.todo?"todo":"log");
  fillCatList();
  $("#fRows").innerHTML="";
  subject=entry&&(entry.todo||GA.isTask(entry))?entry:null;
  addRow(entry?Object.assign({},entry,subject?{hours:GA.plannedOf(entry)}:{}):date?{date}:null,!subject);
  if(subject){showSubs(subject);const h=$('#fRows [data-k="hours"]');h.placeholder="planned";h.title="Planned hours";}
  $("#fDelete").hidden=!subject;
  $("#entryForm").classList.toggle("editing",!!entry);
  $("#entryForm").classList.toggle("todomode",formMode==="todo");
  $("#fAdd").textContent=formMode==="todo"?"＋ another to-do":"＋ another entry";
  $("#fMode").querySelectorAll("button").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.m===formMode)));
  $("#formTitle").textContent=!entry?(formMode==="todo"?"Plan":"Log"):subject?"Edit to-do":"Edit entry";
  $("#fErr").textContent="";
  validate(false);
  $("#scrim").hidden=false;
}
/* switch Log ⇄ To-do while adding (rows are kept) */
function setFormMode(m){
  if(editing||m===formMode)return;
  formMode=m;
  $("#entryForm").classList.toggle("todomode",m==="todo");
  $("#fAdd").textContent=m==="todo"?"＋ another to-do":"＋ another entry";
  $("#fMode").querySelectorAll("button").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.m===m)));
  $("#formTitle").textContent=m==="todo"?"Plan":"Log";
  rowEls().forEach(el=>{
    const d=el.querySelector('[data-k="date"]'),n=el.querySelector('[data-k="note"]');
    d.max=m==="todo"?todoMax():GA.TODAY_S;
    n.placeholder=m==="todo"?"to-do":"note";n.setAttribute("aria-label",m==="todo"?"To-do":"Note");
  });
  $("#fErr").textContent="";validate(false);
}
/* the bar at the bottom while to-dos are ticked */
function updateDoneBar(){
  const open=new Set(GA.todos().map(e=>e.id));
  [...TICKED.keys()].forEach(id=>{if(!open.has(id))TICKED.delete(id);});
  const n=TICKED.size;$("#doneBar").hidden=!n;
  if(n){$("#doneN").textContent=plural(n,"to-do")+" ticked";$("#doneSave").textContent=n>1?`Log ${n}`:"Log it";}
}
/* a to-do with entries is a folder: ticking it moves it to Logged at once and adds nothing */
const doneLine=t=>GA.kids(t.id).length?GA.describeTodo(t):GA.describeEntry(t);
/* Save: log the ticked to-dos in one commit; if any without entries still needs hours or a
   rating, open those in the form to fill in first (the others are closed along with them) */
function saveTicked(which){
  const set=which||TICKED,ts=GA.todos().filter(e=>set.has(e.id)&&e.date<=GA.TODAY_S).sort((a,b)=>a.date.localeCompare(b.date))
    .map(e=>{const on=set.get(e.id);return on>e.date?Object.assign({},e,{date:on}):e;}),on=Object.fromEntries(ts.map(t=>[t.id,t.date]));
  if(!ts.length){toast("Those are planned for later days.",true);return;}
  const pend=[];let bad=false;
  const plain=ts.filter(t=>!GA.kids(t.id).length);
  for(const t of plain){const v=Object.assign({},t,{todo:false});if(GA.checkEntry(v,null,pend).errs.length)bad=true;pend.push(v);}
  if(bad){openFinish(plain,ts.filter(t=>!plain.includes(t)));return;}
  const ids=ts.map(t=>t.id),stamp=GA.stampNow();
  try{
    commit(all=>{ids.forEach(id=>{const i=all.findIndex(e=>e.id===id);if(i<0||!all[i].todo)throw new Error("A to-do is no longer open.");
      GA.finishTask(all,id,{date:on[id]},stamp);});return all;},
      ids.length===1?"GA: done "+doneLine(ts[0]):`GA: done ${ids.length} to-dos · `+ts.map(doneLine).join(" | "),ids,plain.length?"Logged"+(ids.length>1?" "+ids.length:""):"Done");
    LAST_NEW=ids;ids.forEach(id=>TICKED.delete(id));updateDoneBar();rerender();
  }catch(e){toast(String(e&&e.message||e),true);}
}
let finishing=null;               // ids of to-dos being finished in the form
let closing=[];                   // ticked to-dos with entries, closed in the same save
function openFinish(ts,folders){
  openForm(null,"log");
  finishing=ts.map(t=>t.id);closing=folders||[];
  $("#fRows").innerHTML="";ts.forEach(t=>addRow(Object.assign({},t),false));
  $("#entryForm").classList.add("finishing");
  $("#formTitle").textContent=ts.length>1?`Done: log ${ts.length}`:"Done: log it";
  validate(true);
}
/* a done entry back onto the to-do list (ticked by mistake) */
function undoDone(id){
  const e=GA.entries().find(x=>x.id===id);if(!e)return;
  try{
    commit(all=>{return GA.reopenTask(all,id);},
      "GA: not done "+GA.describeTodo(Object.assign({},e,{hours:GA.isTask(e)?+e.plan:e.hours})),[],"Back on the to-do list");
  }catch(err){toast(String(err&&err.message||err),true);}
}
function closeForm(){$("#scrim").hidden=true;editing=null;subject=null;finishing=null;$("#entryForm").classList.remove("finishing");}
/* check every row; rows logged earlier in the batch count toward a day's
   hours and courage cap. Returns the entries to save, or null. */
function validate(strict){
  const out=[],errs=[],pend=[];
  rowEls().forEach((el,i)=>{
    const v=readRow(el),hintEl=el.querySelector(".ehint");
    if(blankRow(v)&&rowEls().length>1){hintEl.textContent="";hintEl.className="ehint";return;}
    if(formMode==="todo"){
      const ck=GA.checkTodo(v),bits=[];
      if(v.category)bits.push(ck.mapped?"→ "+ck.main:"not in config.js: counts under Others");
      if(ck.errs.length){errs.push((rowEls().length>1?`To-do ${i+1}: `:"")+ck.errs[0]);bits.unshift(ck.errs[0]);}
      hintEl.textContent=bits.join(" · ");hintEl.className="ehint"+(ck.errs.length||!ck.mapped?" warn":"");
      out.push(Object.assign({},v,{courage:levelsOf(v.courage),output:levelsOf(v.output)}));return;
    }
    const timed=editing&&GA.isTask(editing);     // a finished to-do: this line is its plan, not time
    const cv=timed?Object.assign({},v,{hours:0,timed:true}):v,ck=GA.checkEntry(cv,editing&&!editing.todo?editing:null,pend),bits=[];let warn=false;
    if(timed&&!ck.errs.length&&!(+v.hours>=0&&+v.hours<=GA.MAXD))ck.errs.push("Planned hours look off.");
    if(/^\d{4}-\d{2}-\d{2}$/.test(v.date)&&v.date<=GA.TODAY_S&&v.date>=GA.SEASON_S){
      const wk=GA.WEEK_LIST.find(w=>w.ws===GA.ymd(GA.mondayOf(GA.parseYmd(v.date))));
      if(!GA.isGameDay(v.date)){bits.push("holiday: won't count");warn=true;}
      else if(wk&&wk.final){bits.push("that week's results are out; this changes them");warn=true;}
    }
    if(v.category){bits.push(ck.mapped?"→ "+ck.main:"not in config.js: counts under Others");if(!ck.mapped)warn=true;}
    if(+cv.hours)bits.push(`${fmtH(ck.dayH)}h that day`);
    pend.push(cv);
    if(ck.cNow&&!timed)bits.push(`courage ${pts(ck.cNow)}, that day ${pts(ck.cDay)}${ck.cDay>GA.C_CAP?` → ${GA.C_CAP} count`:""}`);
    if(ck.oNow&&!timed)bits.push(`output ${pts(ck.oNow)}`);
    if(ck.cDay>GA.C_CAP&&!timed)warn=true;
    if(ck.errs.length){errs.push((rowEls().length>1?`Entry ${i+1}: `:"")+ck.errs[0]);bits.unshift(ck.errs[0]);warn=true;}
    hintEl.textContent=bits.join(" · ");hintEl.className="ehint"+(warn?" warn":"");
    out.push(Object.assign({},v,{courage:levelsOf(v.courage),output:levelsOf(v.output)}));
  });
  if(subject&&out.length&&$("#subSum")){
    const {subs,err}=readSubs(out[0].category);out[0].subs=subs;if(err)errs.push(err);
    const on=subs.filter(s=>!s.gone),add=f=>GA.r2(on.reduce((a,s)=>a+f(s),0)),spent=add(s=>s.hours),c=add(s=>levelSum(s.courage)),o=add(s=>levelSum(s.output));
    $("#subSum").textContent=on.length?`Counts: ${spent?fmtT(spent):"0m"}${+out[0].hours?" of "+fmtT(+out[0].hours):""}${c?` · courage ${c}`:""}${o?` · output ${o}`:""}. The line above is the plan.`:subject.todo?"No entries yet: ticking it logs the plan":"No entries: nothing counted";
  }
  const n=out.length;
  const todo=formMode==="todo";
  $("#fSave").textContent=finishing?(n>1?`Log ${n}`:"Log it"):editing?"Save changes":todo?(n>1?`Add ${n} to-dos`:"Add to-do"):(n>1?`Save ${n} entries`:"Save");
  if(strict||$("#fErr").textContent)$("#fErr").textContent=errs[0]||"";
  return errs.length||!n?null:out;
}
function submitForm(ev){
  ev.preventDefault();
  const list=validate(true);if(!list)return;
  list.forEach(v=>{if(!finishing)delete v.rowId;});
  const todo=formMode==="todo",stamp=GA.stampNow();
  try{
    if(finishing){
      const ids=list.map(v=>v.rowId),shut=closing;      // the save runs again after the form has closed
      const rows=list.map(v=>{const o=Object.assign({},v);delete o.rowId;return o;});
      commit(all=>{rows.forEach((v,k)=>{const i=all.findIndex(e=>e.id===ids[k]);if(i<0||!all[i].todo)throw new Error("A to-do is no longer open.");
        GA.finishTask(all,ids[k],v,stamp);});
        shut.forEach(t=>{const x=all.find(e=>e.id===t.id);if(x&&x.todo)GA.finishTask(all,t.id,{date:t.date},stamp);});return all;},
        rows.length===1?"GA: done "+GA.describeEntry(rows[0]):`GA: done ${rows.length} to-dos · `+rows.map(GA.describeEntry).join(" | "),ids,rows.length>1?`Logged ${rows.length}`:"Logged");
      ids.concat(shut.map(t=>t.id)).forEach(id=>TICKED.delete(id));LAST_NEW=ids;
    }else if(editing){
      const id=editing.id,v=list[0],wasTodo=!!editing.todo,isSub=!!subject,subs=v.subs;delete v.subs;   // the save runs again after the form has closed: keep nothing from it
      if(subject)(subs||[]).forEach((s,i)=>{if(s.add)s.id=GA.newEntryId()+i.toString(36);});
      if(!subject&&!SESSION.has(id))throw new Error("That entry is locked.");
      commit(all=>{const i=all.findIndex(e=>e.id===id);if(i<0||(wasTodo&&!all[i].todo))throw new Error("That "+(wasTodo?"to-do":"entry")+" is no longer in the file.");
        if(isSub)return GA.editTask(all,id,v,subs,stamp);
        all[i]=Object.assign({},all[i],v);return all;},
        subject?"GA: edit to-do "+GA.describeTodo(v):"GA: edit "+GA.describeEntry(v),[],subject?"To-do updated":"Updated");
      LAST_NEW=[id];
    }else{
      const rows=list.map(v=>Object.assign({id:GA.newEntryId()},v,{logged_at:stamp},todo?{todo:true}:{}));
      rows.forEach((r,i)=>{if(rows.findIndex(x=>x.id===r.id)!==i)r.id+=i.toString(36);});   // unique even in the same millisecond
      const msg=todo?(rows.length===1?"GA: plan "+GA.describeTodo(rows[0]):`GA: plan ${rows.length} to-dos · `+rows.map(GA.describeTodo).join(" | "))
                    :rows.length===1?"GA: log "+GA.describeEntry(rows[0]):`GA: log ${rows.length} entries · `+rows.map(GA.describeEntry).join(" | ");
      commit(all=>all.concat(rows.map(r=>Object.assign({},r))),msg,rows.map(r=>r.id),todo?(rows.length>1?`Added ${rows.length} to-dos`:"To-do added"):(rows.length>1?`Logged ${rows.length} entries`:"Logged"));
      LAST_NEW=rows.map(r=>r.id);
    }
  }catch(e){$("#fErr").textContent=String(e&&e.message||e);return;}
  const d=list[list.length-1].date;
  closeForm();
  if(d!==GA.TODAY_S&&d<=GA.TODAY_S&&currentTab==="today")selDay=d;
  rerender();
}
function savedMsg(res,verb){
  if(res.commit&&res.pushError)return verb+" · committed "+String(res.commit).slice(0,7)+", not pushed: "+res.pushError;
  if(res.commit)return verb+" · committed "+String(res.commit).slice(0,7)+(res.pushed?" · synced":res.syncing?" · syncing in the background":"");
  if(res.commitError)return verb+" · saved, but the commit failed: "+res.commitError;
  return verb+" · saved";
}
function deleteEntry(id){            // true when it went ahead
  const e=GA.allRows().find(x=>x.id===id);if(!e)return;
  const task=e.todo||GA.isTask(e),rest=task?GA.kids(id).filter(k=>k.id!==id+GA.OWN):[],over=GA.isOver(e);
  if(!task&&!SESSION.has(id)){toast("That entry is locked.",true);return;}
  if(!confirm(task?"Delete this to-do?\n\n"+titleOf(e)+(rest.length?`\n\nThe ${fmtT(GA.r2(rest.reduce((a,k)=>a+(+k.hours||0),0)))} already spent on it stays logged.`:""):over?(/^gs/.test(id)?"Delete this session? It comes out of its game and Ghost Academy.":"Take this time out of Ghost Academy? The over stays in its match."):"Delete this entry?\n\n"+GA.describeEntry(e)))return;
  try{
    commit(list=>GA.dropRow(list,id),
      task?"GA: delete to-do "+GA.describeTodo(e):"GA: delete "+GA.describeEntry(e),[],"Deleted");return true;
  }catch(err){toast(String(err&&err.message||err),true);}
}

/* ---- toast ---- */
let toastT=null;
function toast(msg,bad){
  const t=$("#toast");t.textContent=msg;t.className="toast"+(bad?" bad":"");t.hidden=false;
  clearTimeout(toastT);toastT=setTimeout(()=>{t.hidden=true;},bad?6000:3200);
}

/* ===========================================================================
   SIRI — open notes in the Reminders list "Logs" (Mac app only). You fill in the
   numbers; Save makes the filled ones entries and ticks those notes off.
   =========================================================================== */
let NOTES=null,NOTE_ERR="",NDRAFT={},noteBusy=false;           // NDRAFT: what you typed, kept when the list refreshes
const noteSaved=()=>{try{return JSON.parse(localStorage.getItem("ga-siri")||"[]");}catch(_){return [];}};   // never shown again, even if ticking off failed
const noteFilled=n=>{const d=NDRAFT[n.id];return !!(d&&(d.hours.trim()||d.courage.trim()||d.output.trim()));};
const noteDay=ms=>GA.gameDate(new Date(ms));
function renderSiri(){if(NOTES===null&&!NOTE_ERR)$("#siriBody").innerHTML=`<div class="empty">Reading your Logs list…</div>`;loadNotes();}
async function loadNotes(){
  if(noteBusy)return;
  let list=[],err="";
  try{const gone=new Set(noteSaved());list=(await Host.notes()).filter(n=>!gone.has(n.id));}
  catch(e){err=String(e&&e.message||e);if(/unknown op/.test(err))err="Quit Ghost Academy and open it again to turn this on.";}
  if(noteBusy)return;
  const key=l=>l.map(n=>n.id+n.text).join("|"),same=NOTES&&key(NOTES)===key(list)&&err===NOTE_ERR;
  NOTES=list;NOTE_ERR=err;if(!same)drawNotes();              // leave it alone while you type
}
function countNotes(){const b=$("#nSave");if(!b)return;const k=NOTES.filter(noteFilled).length;b.disabled=noteBusy||!k;b.textContent=noteBusy?"Saving…":k?`Save ${k}`:"Save";}
function drawNotes(msg){
  const box=$("#siriBody");
  if(NOTE_ERR||!NOTES.length){box.innerHTML=`<div class="empty">${NOTE_ERR?esc(NOTE_ERR):"Nothing waiting. Say “Hey Siri, add … to my Logs list”."}</div>`;return;}
  const cats=Object.values(LOCAL_DB.categories||{}).flat();
  box.innerHTML=`<div class="section-title tsec"><span>From Siri · ${NOTES.length}</span><span class="tbtns"><button type="button" class="tadd tlog" id="nSave">Save</button></span></div><p class="nerr" id="nErr" role="status">${esc(msg||"")}</p>`+NOTES.map(n=>{
    const t=n.text.trim().replace(/^add\s+/i,""),d=NDRAFT[n.id]=NDRAFT[n.id]||{note:t.charAt(0).toUpperCase()+t.slice(1),date:noteDay(n.at),category:"Others",hours:"",courage:"",output:""};
    const num=(k,c)=>`<label class="${c}">${k}<input class="n" inputmode="decimal" data-n="${k}" value="${esc(d[k])}"></label>`;
    return `<div class="nrow" data-id="${esc(n.id)}"><div class="na"><input data-n="note" aria-label="What you did" value="${esc(d.note)}"><button type="button" data-skip title="Tick it off in Reminders without logging it">Don't log</button></div>
      <div class="nb"><span>${esc(new Date(n.at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}))}</span><input type="date" data-n="date" aria-label="Day" value="${esc(d.date)}"><select data-n="category" aria-label="Category">${cats.map(c=>`<option${c===d.category?" selected":""}>${esc(c)}</option>`).join("")}</select>${num("hours","")}${num("courage","c")}${num("output","o")}</div></div>`;}).join("");
  box.querySelectorAll("[data-n]").forEach(i=>{i.oninput=()=>{NDRAFT[i.closest(".nrow").dataset.id][i.dataset.n]=i.value;countNotes();};if(i.tagName==="INPUT")i.onkeydown=e=>{if(e.key==="Enter")saveNotes();};});
  box.querySelectorAll("[data-skip]").forEach(b=>b.onclick=async()=>{if(noteBusy)return;const id=b.closest(".nrow").dataset.id;
    try{await Host.tick([id]);NOTES=NOTES.filter(n=>n.id!==id);delete NDRAFT[id];drawNotes();}catch(e){toast("Couldn't tick it off: "+String(e&&e.message||e),true);}});
  $("#nSave").onclick=saveNotes;countNotes();
}
async function saveNotes(){
  const take=NOTES.filter(noteFilled);if(noteBusy||!take.length)return;
  const rows=[],pad=x=>String(x).padStart(2,"0");
  for(const n of take){
    const d=NDRAFT[n.id],w=d.note.trim(),f=k=>d[k].trim().replace(/(\d),(\d)/g,"$1.$2"),at=new Date(n.at),v={date:d.date,hours:+(f("hours")||0),category:d.category,courage:f("courage"),courage_what:f("courage")?w:"",output:f("output"),output_what:f("output")?w:"",note:w};
    const ck=GA.checkEntry(v,null,rows);if(!w)ck.errs.unshift("Say what you did.");
    if(ck.errs.length){$("#nErr").textContent=(w?`“${w}”: `:"")+ck.errs[0];return;}
    rows.push(Object.assign({id:GA.newEntryId()+"s"+rows.length.toString(36)},v,{courage:levelsOf(v.courage),output:levelsOf(v.output),logged_at:`${GA.ymd(at)}T${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`}));
  }
  noteBusy=true;countNotes();$("#nErr").textContent="";let failed="";
  try{failed=await commit(all=>all.concat(rows.map(r=>Object.assign({},r))),rows.length===1?"GA: log "+GA.describeEntry(rows[0]):`GA: log ${rows.length} entries · `+rows.map(GA.describeEntry).join(" | "),rows.map(r=>r.id),rows.length>1?`Logged ${rows.length} entries`:"Logged");}
  catch(e){failed=String(e&&e.message||e);}
  noteBusy=false;
  if(failed){countNotes();$("#nErr").textContent="Not saved: "+failed;return;}
  const ids=take.map(n=>n.id);try{localStorage.setItem("ga-siri",JSON.stringify(noteSaved().concat(ids).slice(-500)));}catch(_){}
  NOTES=NOTES.filter(n=>!ids.includes(n.id));ids.forEach(id=>delete NDRAFT[id]);drawNotes();
  try{await Host.tick(ids);}catch(e){toast("Logged, but not ticked off in Reminders: "+String(e&&e.message||e),true);}
}

/* ===========================================================================
   WIRING
   =========================================================================== */
const TABS=["today","week","results","record","goals","log","siri"];
const RENDER={today:renderToday,week:renderWeek,results:renderResults,record:renderRecord,goals:renderGoals,log:renderLog,siri:renderSiri};
let currentTab="today";
function showTab(which){
  currentTab=which;
  TABS.forEach(t=>{
    $("#tab-"+t).setAttribute("aria-selected",t===which);
    $("#"+t+"View").style.display=t===which?"":"none";
  });
  RENDER[which]();
}
function rerender(){
  const was=GA.TODAY_S;GA.refreshClock();
  if(GA.TODAY_S!==was&&selDay===was)selDay=GA.TODAY_S;     // a new game day started (4AM)
  RENDER[currentTab]();
  updateDoneBar();
}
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
function disconnect(){GH.clear();WHO.clear();location.reload();}
/* "Who's playing?": once per device. Read-only and mock pages don't ask (?who=<id> picks). */
function askWho(people){
  if(window.CK)window.CK.game("ghosts");
  document.body.classList.add("setup");$("#setupView").hidden=true;$("#whoView").hidden=false;
  $("#whoList").innerHTML=people.map(p=>`<button type="button" data-who="${esc(p.id)}">${esc(p.name)}</button>`).join("");
  return new Promise(ok=>document.querySelectorAll("[data-who]").forEach(b=>b.onclick=()=>{WHO.set(b.dataset.who);$("#whoView").hidden=true;document.body.classList.remove("setup");ok(b.dataset.who);}));
}
async function whoPlays(people){
  const url=(/[?&]who=([\w-]+)/.exec(location.search)||[])[1],known=id=>people.some(p=>p.id===id);
  if(Host.kind==="mock"||Host.kind==="browser")return known(url)?url:people[0].id;
  if(people.length<2)return people[0].id;
  return known(WHO.get())?WHO.get():askWho(people);
}
function switchWho(){
  if(PEND.length){toast("Still saving. Try again in a moment.",true);return;}
  WHO.clear();location.reload();
}
let booted=false;
async function boot(){
  const db=Host.kind==="github"?await Host.loadConfig():LOCAL_DB;
  const people=peopleOf(db),who=people.length>1?await whoPlays(people):people[0].id;
  GA=makeEngine(db,who);CFG=GA.CFG;SUBJ=GA.SUBJ;GOALS=GA.ME.goals||db.goals||{};
  FILE=GA.ME.file;OTHERS=GA.RIVALS.map(p=>({id:p.id,file:p.file}));
  if(people.length<2&&!GA.ME.game)GA.ME.game="cricket";
  document.body.classList.add(GA.ME.game?"g-"+GA.ME.game:"nogame");
  if(document.body.classList.contains("cricket")&&GA.ME.game!=="cricket"&&window.CK)window.CK.game("ghosts");
  $("#tab-siri").hidden=!Host.notes||GA.ME!==people[0];          // only the Mac app can read Reminders, and they're the first person's
  {const w=$("#whoBtn");w.hidden=people.length<2;w.textContent=CFG.myName;w.onclick=switchWho;}
  if(Host.kind==="github")await loadEntries(true);    // fail here (bad token) before showing anything
  document.body.classList.remove("setup");$("#setupView").hidden=true;
  if(booted)return;booted=true;
  // the rules, once, at the top of the form (targets from config.js)
  {const C=SUBJ.courage,O=SUBJ.shipping;
   $("#fLegend").innerHTML=`<b>C</b> courage · <b>O</b> output: type a rating per act, 0.25–5 (e.g. <code>5 0.5</code>). `+
     `Full marks: <b>${C.day}</b> courage and <b>${O.day}</b> output a day; your week is the average of its days.`;}
  $("#fCancel").onclick=closeForm;
  $("#fDelete").onclick=()=>{const id=subject&&subject.id;if(id&&deleteEntry(id))closeForm();};
  $("#fAdd").onclick=()=>addRow(null,true);
  $("#fMode").querySelectorAll("button").forEach(b=>b.onclick=()=>setFormMode(b.dataset.m));
  $("#doneSave").onclick=()=>saveTicked();
  $("#doneClear").onclick=()=>{TICKED.clear();updateDoneBar();rerender();};
  $("#scrim").addEventListener("mousedown",e=>{if(e.target===$("#scrim"))closeForm();});
  $("#entryForm").addEventListener("submit",submitForm);
  document.addEventListener("keydown",e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="n"){e.preventDefault();openForm(null);}
    else if(e.key==="Escape"&&!$("#scrim").hidden){e.preventDefault();closeForm();}
    else if((e.metaKey||e.ctrlKey)&&e.key==="Enter"&&!$("#scrim").hidden){e.preventDefault();$("#entryForm").requestSubmit();}
  });
  if(Host.kind!=="github"){
    try{await loadEntries(true);}
    catch(e){toast("Couldn't read "+FILE+": "+(e&&e.message||e),true);}
  }
  showTab("today");loadGhosts();loadDares();if(GA.ME.game==="chess"&&window.CH)window.CH.ready();
  // refresh: every 10 min (ghosts keep posting), and when the window comes back
  if(!CFG.asOfDate)setInterval(()=>{if($("#scrim").hidden)rerender();},600000);
  setInterval(()=>{if(document.visibilityState==="visible")refreshFromHost(true);},120000);      // what the other one logged shows up by itself
  document.addEventListener("visibilitychange",async()=>{
    if(document.visibilityState==="visible"&&$("#scrim").hidden&&!PEND.length){try{await loadEntries(false);}catch(e){}rerender();}
  });
  const r=GA.runFastTests();
  if(r.fail)toast("Self-tests: "+r.fail+" failed — see the console",true);
}
/* the Mac app calls this after a background sync changed entries.csv */
async function refreshFromHost(onlyIfNew){
  if(!booted||!$("#scrim").hidden||PEND.length)return;
  const now=()=>JSON.stringify([GA.allRows(),OTHER_CSV]),was=now();
  try{await loadEntries(false);}catch(e){}
  if(PEND.length){applyPending();return;}
  if(onlyIfNew!==true||now()!==was)rerender();
}
window.GAUI={get GA(){return GA},get loaded(){return LOADED},commit,mine:id=>SESSION.has(id),Host,GH,openForm,showTab,refresh:refreshFromHost,siri:()=>{if(booted&&currentTab==="siri")loadNotes();}};
init();
