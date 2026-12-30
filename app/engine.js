/* ===========================================================================
   GHOST ACADEMY — engine (pure logic, no DOM)
   makeEngine(DB) -> GA. Your entries come in through GA.setEntries(list).
   Nothing about ghosts is stored anywhere: every ghost value is a pure
   function of config + player id + date (string-seeded RNG).
   Works in the app (window.makeEngine) and in node (module.exports).
   =========================================================================== */
(function (root) {
"use strict";

/* ---- deterministic RNG ---- */
function xmur3(s){let h=1779033703^s.length;for(let i=0;i<s.length;i++){h=Math.imul(h^s.charCodeAt(i),3432918353);h=h<<13|h>>>19}return()=>{h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);h^=h>>>16;return h>>>0}}
function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function rngFor(s){return mulberry32(xmur3(s)())}
function clamp01(x){x=+x||0;return x<0?0:(x>1?1:x)}

/* ---- dates (local noon avoids DST edges) ---- */
function ymd(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function parseYmd(s){const[y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d,12,0,0)}
function addDays(d,n){const r=new Date(d);r.setDate(r.getDate()+n);return r}
function mondayOf(d){const r=new Date(d);const off=(r.getDay()+6)%7;return addDays(r,-off)}
const EPOCH=parseYmd("2020-01-06");
function dayIndex(s){return Math.round((parseYmd(s)-EPOCH)/86400000)}
const DOW=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
function dowOf(s){return DOW[(parseYmd(s).getDay()+6)%7]}
function r2(x){return Math.round(x*100)/100}

/* ---- CSV (RFC 4180-ish: quotes, doubled quotes, newlines in quotes) ---- */
/* todo=1: a planned item, not counted until it is checked done.
   parent: this row is time spent on that to-do (an over, or time added by hand).
   plan: a finished to-do's planned hours. gone=1: removed, kept as a tombstone.
   Every hour sits in exactly one row: a finished to-do and a tombstone always
   have hours 0 (the old number moves to plan), so adding up `hours` over the
   rows that aren't to-dos is right even for a reader that ignores these columns. */
const CSV_COLS=["id","date","hours","category","courage","courage_what","output","output_what","note","logged_at","todo","parent","plan","gone"];
function parseCsv(text){
  const rows=[];let row=[],f="",q=false,i=0;
  text=String(text||"").replace(/^﻿/,"");
  while(i<text.length){
    const c=text[i];
    if(q){
      if(c==='"'){if(text[i+1]==='"'){f+='"';i+=2;continue;}q=false;i++;continue;}
      f+=c;i++;continue;
    }
    if(c==='"'){q=true;i++;continue;}
    if(c===","){row.push(f);f="";i++;continue;}
    if(c==="\r"){i++;continue;}
    if(c==="\n"){row.push(f);rows.push(row);row=[];f="";i++;continue;}
    f+=c;i++;
  }
  if(f!==""||row.length){row.push(f);rows.push(row);}
  return rows.filter(r=>!(r.length===1&&r[0]===""));
}
/* courage / output: a list of ratings, one per act or item, each 0.25–5 in
   quarter steps, stored as "5 0.5". Typed lists may use spaces, commas, +. */
function parseRatings(v){
  const toks=Array.isArray(v)?v.map(String):String(v==null?"":v).split(/[\s,;+]+/).filter(Boolean);
  const levels=[],bad=[];
  for(const t of toks){const n=+t;if(n>0&&n<=5&&Number.isInteger(n*4))levels.push(n);else bad.push(t);}
  return {levels,bad};
}
function levelsOf(v){return parseRatings(v).levels;}
function levelSum(v){return levelsOf(v).reduce((a,b)=>a+b,0)}
function csvField(v){const s=v==null?"":String(v);return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
function entriesFromCsv(text){
  const rows=parseCsv(text);if(!rows.length)return [];
  // a union merge can leave an old, shorter header in front of the new one; columns are only ever added at the end
  const head=rows.filter(r=>r[0].trim().toLowerCase()==="id").reduce((a,b)=>b.length>a.length?b:a,rows[0]).map(h=>h.trim().toLowerCase());
  const at=k=>head.indexOf(k);
  const list=rows.slice(1).map(r=>{
    const g=k=>{const j=at(k);return j<0||j>=r.length?"":r[j];};
    return {id:g("id"),date:g("date").trim(),hours:+g("hours")||0,category:g("category").trim(),
      courage:levelsOf(g("courage")),courage_what:g("courage_what"),
      output:levelsOf(g("output")),output_what:g("output_what"),
      note:g("note"),logged_at:g("logged_at"),todo:g("todo").trim()==="1",
      parent:g("parent").trim(),plan:g("plan").trim(),gone:g("gone").trim()==="1"};
  }).filter(e=>/^\d{4}-\d{2}-\d{2}$/.test(e.date));
  // the same id twice (one row changed on two devices, then merged) must not count twice: the later save wins
  const at2=new Map();list.forEach((e,i)=>{const j=at2.get(e.id);if(e.id&&(j==null||String(e.logged_at)>=String(list[j].logged_at)))at2.set(e.id,i);});
  return list.filter((e,i)=>!e.id||at2.get(e.id)===i);
}

/* ---- to-dos and their entries (all of these change `list` in place) ----
   What a to-do row says (hours, courage, output) is only ever the plan. What counts is its entries: overs, or lines added
   by hand, each on its own day with its own ratings. Ticking a to-do that has entries just closes it; ticking one that has
   none logs the plan as one entry (id + OWN) on the day it is ticked. */
const isTask=e=>!!e&&!e.todo&&!e.gone&&!e.parent&&e.plan!=null&&e.plan!=="";      // a finished to-do
const isOver=e=>/^g[cs]/.test(e.id||"");                                          // an over from the Cricket tab (gc) or a chess session (gs)
const plannedOf=e=>e.todo?+e.hours||0:+e.plan||0;
const kidsOf=(list,id,all)=>list.filter(e=>e.parent===id&&(all||!e.gone));
const spentOn=(list,id)=>r2(kidsOf(list,id).reduce((a,e)=>a+(+e.hours||0),0));
const tallyOf=(list,id)=>kidsOf(list,id).reduce((a,e)=>({h:r2(a.h+(+e.hours||0)),c:r2(a.c+levelSum(e.courage)),o:r2(a.o+levelSum(e.output))}),{h:0,c:0,o:0});
const OWN="-d";                                   // id suffix: the plan, logged when a to-do with no entries is finished
function bury(e){return Object.assign({},e,{hours:0,plan:String(r2(+e.hours||0)),todo:false,gone:true});}
function unbury(e){return Object.assign({},e,{hours:+e.plan||0,plan:"",gone:false});}
/* v = last changes to the plan */
function finishTask(list,id,v,stamp){
  const i=list.findIndex(e=>e.id===id);if(i<0||!list[i].todo)throw new Error("A to-do is no longer open.");
  const t=Object.assign({},list[i],v||{}),plan=r2(+t.hours||0),timed=kidsOf(list,id).length>0;
  list[i]=Object.assign(t,{todo:false,hours:0,plan:String(plan),logged_at:stamp});
  if(!timed&&(plan>0||levelSum(t.courage)||levelSum(t.output))){
    const row={id:id+OWN,date:t.date,hours:plan,category:t.category,courage:levelsOf(t.courage),courage_what:t.courage_what||"",output:levelsOf(t.output),output_what:t.output_what||"",note:"",logged_at:stamp,todo:false,parent:id,plan:"",gone:false};
    const k=list.findIndex(e=>e.id===row.id);if(k<0)list.push(row);else list[k]=row;
  }
  return list;
}
function reopenTask(list,id){
  const i=list.findIndex(e=>e.id===id);if(i<0)throw new Error("That entry is no longer in the file.");
  const task=isTask(list[i]);
  list[i]=Object.assign({},list[i],{todo:true},task?{hours:+list[i].plan||0,plan:""}:{});
  const k=task?list.findIndex(e=>e.id===id+OWN):-1;if(k>=0)list.splice(k,1);
  return list;
}
/* v = new fields (the plan); subs = [{id,date,hours,note,gone, and courage, output with their whats}], new ones with add:true. Entries not named in subs are left alone. */
function editTask(list,id,v,subs,stamp){
  const i=list.findIndex(e=>e.id===id);if(i<0||!(list[i].todo||isTask(list[i])))throw new Error("That to-do is no longer in the file.");
  const was=list[i],now=Object.assign({},was,v);
  if(!was.todo){now.hours=0;now.plan=String(r2(+v.hours||0));}
  list[i]=now;
  list.forEach((e,k)=>{if(e.parent!==id)return;const c={};       // the time stays; a corrected category or day carries over to what took it from here
    if(e.category===was.category&&now.category)c.category=now.category;
    if(e.id===id+OWN&&e.date===was.date)c.date=now.date;
    list[k]=Object.assign({},e,c);});
  for(const s of subs||[]){
    const r={};for(const k of ["courage","output"]){if(s[k]!=null)r[k]=levelsOf(s[k]);if(s[k+"_what"]!=null)r[k+"_what"]=s[k+"_what"];}
    if(s.add){if(!s.gone&&!list.some(e=>e.id===s.id))list.push({id:s.id,date:s.date,hours:s.hours,category:now.category,courage:[],courage_what:"",output:[],output_what:"",note:s.note||"",logged_at:stamp,todo:false,parent:id,plan:"",gone:false,...r});continue;}
    const k=list.findIndex(e=>e.id===s.id);if(k<0)continue;
    if(s.gone){if(!list[k].gone)list[k]=bury(list[k]);continue;}
    list[k]=Object.assign({},list[k].gone?unbury(list[k]):list[k],{hours:s.hours},r,s.moved?{date:s.date}:{},isOver(list[k])||s.note==null?{}:{note:s.note});
  }
  return list;
}
/* delete a row. An over stays in its match and a to-do's other entries stay counted, so those leave a tombstone. */
function dropRow(list,id){
  const i=list.findIndex(e=>e.id===id);if(i<0)throw new Error("That entry is no longer in the file.");
  if(isOver(list[i])||list[i].parent){list[i]=bury(list[i]);return list;}
  const own=list.findIndex(e=>e.id===id+OWN);if(own>=0)list.splice(own,1);
  const j=list.findIndex(e=>e.id===id);
  if(kidsOf(list,id,true).length)list[j]=bury(list[j]);else list.splice(j,1);
  return list;
}
function entriesToCsv(list){
  const sorted=list.slice().sort((a,b)=>a.date.localeCompare(b.date)||String(a.logged_at).localeCompare(String(b.logged_at))||String(a.id).localeCompare(String(b.id)));
  return CSV_COLS.join(",")+"\n"+sorted.map(e=>CSV_COLS.map(k=>csvField(k==="todo"||k==="gone"?(e[k]?"1":""):k==="hours"?r2(+e[k]||0):(k==="courage"||k==="output")?levelsOf(e[k]).join(" "):e[k])).join(",")).join("\n")+(sorted.length?"\n":"");
}

/* the people who log here (config.people). The first one keeps the original file and draw. */
function peopleOf(DB){
  const c=DB.config||{},L=(DB.people||[]).filter(p=>p&&p.id&&p.file);
  return L.length?L:[{id:"me",name:c.myName||"You",file:"entries.csv"}];
}
/* who = the id of the person playing on this device: "me" in everything below. The others are
   rivals: on the same boards, with the entries from their own files (setRivals). */
function makeEngine(DB,who){
const PEOPLE=peopleOf(DB),ME=PEOPLE.find(p=>p.id===who)||PEOPLE[0],RIVALS=PEOPLE.filter(p=>p!==ME);
const CFG=Object.assign({},DB.config,{myName:ME.name});
const drawKey=p=>p===PEOPLE[0]?"me":"person:"+p.id;      // the same draw whichever device looks at it
const F=DB.field||{};
const TOTAL_PLAYERS=Math.max(1,Math.round(+CFG.players||294));
const SUBJ_IN=CFG.subjects||{};
const SUBJ={
  hours:   Object.assign({fullDay:14,max:120},SUBJ_IN.hours),
  courage: Object.assign({dailyCap:10,day:10,max:120},SUBJ_IN.courage),
  shipping:Object.assign({day:5,max:120},SUBJ_IN.output||SUBJ_IN.shipping),
};
const C_CAP=+SUBJ.courage.dailyCap>0?+SUBJ.courage.dailyCap:Infinity;
const capC=p=>Math.min(C_CAP,p);
const PAPER_MAX=SUBJ.hours.max+SUBJ.courage.max+SUBJ.shipping.max;

/* roster overrides: [id, name, persona] */
/* BEFORE: the levels and roster that finished weeks were played with (field.before,
   used for days before before.until), so changing today's never rewrites them */
const BEFORE=(DB.field||{}).before||null,isOld=ds=>!!(BEFORE&&ds&&ds<BEFORE.until);
const mkRoster=list=>{const name={},persona={};(list||[]).forEach(row=>{if(!row)return;const id=row[0],nm=row[1],ps=row[2];if(nm)name[id]=nm;if(ps)persona[id]=ps});return {name,persona}};
const ROSTER=mkRoster(DB.roster),ROSTER_OLD=BEFORE&&BEFORE.roster?mkRoster(BEFORE.roster):ROSTER;
function realNameOf(id,ds){return (isOld(ds)?ROSTER_OLD:ROSTER).name[id]||("Player "+id)}
/* what ME calls the players: people[].names, in roster order; a blank keeps the roster's name. Same player underneath. */
function nameOf(id,ds){return (ME.names||[])[id]||realNameOf(id,ds)}

/* ---- clock: recomputed by refreshClock() so the app survives midnight ---- */
const SEASON_S=CFG.seasonStart||ymd(new Date());
const START_S=ME.from&&ME.from>SEASON_S?ME.from:SEASON_S,SEASON=parseYmd(START_S);      // START_S: ME's own first day (people[].from)
const HOL=new Set(DB.holidays||[]);
let ASOF,TODAY_S,WEEK_LIST,FINAL_WEEKS,CLOCK_NOW;
/* the game day runs dayStartHour -> dayStartHour (4AM -> 4AM): before 4AM it's
   still the previous date, so after-midnight work belongs to the day before */
const DAY_START=Math.max(0,Math.min(12,CFG.dayStartHour==null?4:+CFG.dayStartHour));
function gameDate(now){return ymd(new Date((now||new Date()).getTime()-DAY_START*3600000));}
function refreshClock(now){
  now=now||new Date();
  CLOCK_NOW=now;ASOF=CFG.asOfDate?parseYmd(CFG.asOfDate):parseYmd(gameDate(now));
  TODAY_S=ymd(ASOF);
  WEEK_LIST=buildWeeks();FINAL_WEEKS=WEEK_LIST.filter(w=>w.final);
}

/* ---- quarter-hour reveal: what part of a full day has been posted ---- */
function leak(full,f){
  if(f>=1)return full;
  if(f<=0)return 0;
  return Math.floor(full*4*f+1e-9)/4;        // revealed in quarter-hour steps
}
/* ---- when ghosts work: a per-ghost day window, all stateless ----
   chronotype u: 0 = early bird (early start, early finish), 1 = night owl.
   Hours above 24 are the next morning (28 = 4AM). shape < 1 front-loads the
   day, > 1 back-loads it. */
const RW=Object.assign({startEarliest:6,startLatest:11,endEarliest:18,endLatest:28,shapeMin:0.6,shapeMax:1.7},F.revealWindow||{});
const LATEST_END=Math.min(24+DAY_START,Math.max(+RW.endLatest,+RW.startLatest+1));   // ghosts finish by the end of the game day
const WIN_CACHE={};
function ghostWindow(id){
  if(WIN_CACHE[id])return WIN_CACHE[id];
  const r=rngFor("tod|"+id);
  const u=r(),js=(r()-0.5)*0.3,je=(r()-0.5)*0.3,sp=r();
  const lerp=(a,b,t)=>a+(b-a)*Math.min(1,Math.max(0,t));
  const start=lerp(+RW.startEarliest,+RW.startLatest,u+js);
  const end=Math.min(LATEST_END,Math.max(start+1,lerp(+RW.endEarliest,LATEST_END,u+je)));
  const lo=Math.log(+RW.shapeMin),hi=Math.log(+RW.shapeMax);
  return WIN_CACHE[id]={start,end,shape:Math.exp(lo+(hi-lo)*sp)};
}
/* hours since 00:00 of date ds (can exceed 24: 26 = 2AM the next day) */
function hoursInto(ds,now){const[y,m,d]=ds.split("-").map(Number);return ((now||new Date())-new Date(y,m-1,d,0,0,0))/3600000;}
/* fraction of ghost id's day ds posted at time now (1 = all of it) */
function ghostFrac(id,ds,now){
  if(CFG.asOfDate)return parseYmd(ds)<=ASOF?1:0;      // a snapshot shows full days
  const W=ghostWindow(id),t=hoursInto(ds,now);
  if(t<=W.start)return 0;if(t>=W.end)return 1;
  return Math.pow((t-W.start)/(W.end-W.start),W.shape);
}
/* a day is final for everyone once the latest ghost window has closed */
function isDayOver(ds,now){
  if(CFG.asOfDate)return parseYmd(ds)<=ASOF;
  return hoursInto(ds,now)>=LATEST_END;
}
function fmtClock(h){const hh=((Math.floor(h)%24)+24)%24,mm=Math.round((h-Math.floor(h))*60);const ap=hh<12?"AM":"PM",h12=hh%12||12;return h12+(mm?":"+String(mm).padStart(2,"0"):"")+ap;}

/* ---- categories: sub (what you pick) -> main, with aliases merged ---- */
const normCat=s=>String(s==null?"":s).trim().replace(/\s+/g," ").toLowerCase();
const MAIN_ORDER=[],SUB_MAIN={},SUB_CANON_LABEL={},ALIAS={},SUB_LIST=[];
(function(){
  const cats=ME.categories||DB.categories||{};
  for(const main in cats){MAIN_ORDER.push(main);for(const s of cats[main]){SUB_MAIN[normCat(s)]=main;SUB_CANON_LABEL[normCat(s)]=String(s).trim();SUB_LIST.push(String(s).trim());}}
  if(MAIN_ORDER.indexOf("Others")<0)MAIN_ORDER.push("Others");
  const al=ME.aliases||DB.aliases||{};
  for(const a in al)ALIAS[normCat(a)]=normCat(al[a]);
})();
const FALLBACK_MAIN="Others";
function canonSub(raw){const k=normCat(raw);return ALIAS[k]||k;}
function mainOf(subKey){return SUB_MAIN[subKey]||FALLBACK_MAIN;}
function isMapped(subKey){return subKey in SUB_MAIN;}

/* ---- your entries -> per-date indexes (rebuilt by setEntries) ---- */
let ALL_ROWS=[],TODOS=[],ENTRIES=[],MY_BY_DATE={},MY_BY_DATE_CAT={},MY_COUR={},MY_SHIP={},CAT_LABEL={},CAT_ORDER=[];
function setEntries(list){
  ALL_ROWS=(list||[]).slice();
  ENTRIES=ALL_ROWS.filter(e=>e&&!e.todo&&!e.gone);TODOS=ALL_ROWS.filter(e=>e&&e.todo&&!e.gone);
  MY_BY_DATE={};MY_BY_DATE_CAT={};MY_COUR={};MY_SHIP={};CAT_LABEL={};CAT_ORDER=[];
  const sorted=ENTRIES.slice().sort((a,b)=>a.date.localeCompare(b.date));
  for(const e of sorted){
    if(!e||!e.date)continue;
    const n=+e.hours||0;
    MY_BY_DATE[e.date]=(MY_BY_DATE[e.date]||0)+n;
    if(isTask(e))continue;                        // a finished to-do is only a plan; its entries count
    MY_COUR[e.date]=(MY_COUR[e.date]||0)+levelSum(e.courage);
    MY_SHIP[e.date]=(MY_SHIP[e.date]||0)+levelSum(e.output);
    const catRaw=(e.category==null?"":String(e.category)).trim();
    if(catRaw&&n){
      const k=canonSub(catRaw);
      if(!(k in CAT_LABEL)){CAT_LABEL[k]=SUB_CANON_LABEL[k]||catRaw;CAT_ORDER.push(k);}
      (MY_BY_DATE_CAT[e.date]=MY_BY_DATE_CAT[e.date]||{});
      MY_BY_DATE_CAT[e.date][k]=(MY_BY_DATE_CAT[e.date][k]||0)+n;
    }
  }
}
/* the other people: id -> per-date hours, courage, output. Counted exactly like yours. */
let RIV={};
function setRivals(lists){
  RIV={};
  for(const p of RIVALS){
    const d={};
    for(const e of (lists&&lists[p.id])||[]){
      if(!e||e.todo||e.gone||!e.date)continue;
      const x=d[e.date]=d[e.date]||{h:0,c:0,s:0,list:[]};x.h+=+e.hours||0;
      if(isTask(e))continue;
      x.c+=levelSum(e.courage);x.s+=levelSum(e.output);x.list.push(e);
    }
    RIV[p.id]=d;
  }
}
const rivalKey=p=>"p:"+p.id;
const rivalsOn=ds=>RIVALS.filter(p=>!p.from||ds>=p.from);
function rivalDay(p,ds){const x=(RIV[p.id]||{})[ds];return x?{h:x.h,c:capC(x.c),s:x.s,list:x.list}:{h:0,c:0,s:0,list:[]};}
const rivalActs=(key,ds)=>{const p=RIVALS.find(p=>rivalKey(p)===key);return p?rivalDay(p,ds):null;};
function mySessions(ds,catKey){
  if(!catKey)return MY_BY_DATE[ds]||0;
  const m=MY_BY_DATE_CAT[ds];return m?(m[catKey]||0):0;
}
/* courage points that day, after the daily cap; myCourageRaw is before it */
function myCourage(ds){return capC(MY_COUR[ds]||0)}
function myCourageRaw(ds){return MY_COUR[ds]||0}
function myShipping(ds){return MY_SHIP[ds]||0}

/* ===========================================================================
   GHOSTS
   A ghost-day (hours) = curve mean × calibration × (1 + form + streak)
                         × weekday × episode depth × heater × jitter,
   capped at maxDaily and stochastically rounded to 0.25h (unbiased).
   Courage acts and output items are Poisson counts (each rated 1–5) around
   the ghost's weekly points, sharing its form and its lapse/slump days.
   =========================================================================== */
const MAXD=+F.maxDaily||14;
const EPMAX=Math.max(1,Math.round(+F.episodeMaxDays||6));
const LAPSE_D=F.lapseDepth||[0,0.15], SLUMP_D=F.slumpDepth||[0.4,0.7];
function mkCurve(c,fallback){return (c&&c.length?c:fallback).map(p=>[+p[0],+p[1]]).sort((a,b)=>a[0]-b[0]);}
const OLD=BEFORE||{};
const CURVE=mkCurve(F.curve,[[1,12],[TOTAL_PLAYERS,0]]),CURVE_OLD=OLD.curve?mkCurve(OLD.curve):CURVE;
/* rating mix (weights for 1..5) of a ghost's courage acts and output items */
function mkLevels(w,fb){w=(w&&w.length===5?w:fb).map(x=>Math.max(0,+x||0));const t=w.reduce((a,b)=>a+b,0)||1;
  const p=w.map(x=>x/t);let acc=0;const cum=p.map(x=>acc+=x);return {cum,mean:p.reduce((a,x,i)=>a+x*(i+1),0)};}
/* courageLevels / outputLevels: one mix [w1..w5] for everyone, or a table
   [[rank,[w1..w5]],...] interpolated by rank (top players do bigger things) */
function levelsTable(t,fb){
  if(!(t&&t.length&&Array.isArray(t[0])&&Array.isArray(t[0][1])))return null;
  return t.map(r=>[+r[0],r[1].map(x=>Math.max(0,+x||0))]).sort((a,b)=>a[0]-b[0]);
}
function levelsAt(T,flat,rank){
  if(!T)return flat;
  let w=T[T.length-1][1];
  if(rank<=T[0][0])w=T[0][1];
  else for(let i=1;i<T.length;i++){const[a,wa]=T[i-1],[b,wb]=T[i];if(rank<=b){const f=b===a?1:(rank-a)/(b-a);w=wa.map((x,j)=>x+(wb[j]-x)*f);break;}}
  return mkLevels(w);
}
const C_LV_T=levelsTable(F.courageLevels),S_LV_T=levelsTable(F.outputLevels);
const C_LV=mkLevels(C_LV_T?null:F.courageLevels,[30,25,20,15,10]);
const S_LV=mkLevels(S_LV_T?null:F.outputLevels,[45,20,20,8,7]);
function pickLevel(LV,u){for(let i=0;i<5;i++)if(u<LV.cum[i])return i+1;return 5;}
const C_CURVE=mkCurve(F.courageCurve,[[1,5],[TOTAL_PLAYERS,0]]),C_CURVE_OLD=OLD.courageCurve?mkCurve(OLD.courageCurve):C_CURVE;
const RATING_JIT=Math.max(0,Math.min(1,F.ratingLuck==null?0.3:+F.ratingLuck));
const CO_SWING=Math.max(0,Math.min(1,F.courageOutputSwing==null?0.5:+F.courageOutputSwing));
const PEAK=Object.assign({ranks:0,chance:0,hours:1,points:1},F.peakDays);
const EVEN_FROM=F.evenFrom||"0000",EVEN_LUCK=F.evenLuck==null?0.12:+F.evenLuck;
const BIG=Math.max(0,Math.min(1,F.bigDays==null?1:+F.bigDays)),PAIR=(SUBJ.shipping.max/SUBJ.shipping.day)/(SUBJ.courage.max/SUBJ.courage.day);
const STR_TILT=Math.max(0,Math.min(0.5,F.strengthTilt==null?0.12:+F.strengthTilt));
const S_CURVE=mkCurve(F.shippingCurve,[[1,3],[TOTAL_PLAYERS,0]]),S_CURVE_OLD=OLD.shippingCurve?mkCurve(OLD.shippingCurve):S_CURVE;
function curveAt(C,rank){
  if(rank<=C[0][0])return C[0][1];
  for(let i=1;i<C.length;i++){
    const[a,va]=C[i-1],[b,vb]=C[i];
    if(rank<=b)return b===a?vb:va+(vb-va)*(rank-a)/(b-a);
  }
  return C[C.length-1][1];
}
function curveMean(rank,ds){return curveAt(isOld(ds)?CURVE_OLD:CURVE,rank)}
function ghostMean(id,ds){const s=F.scale==null?1:+F.scale;return Math.max(0,curveMean(id+1,ds)*s);}
const mkLv=l=>(l&&l.length?l:[{min:0,lapse:1,noise:1}]).slice().sort((a,b)=>b.min-a.min);
const LEVELS=mkLv(F.levels),LEVELS_OLD=OLD.levels?mkLv(OLD.levels):LEVELS;
function levelOf(m,ds){const T=isOld(ds)?LEVELS_OLD:LEVELS;for(const L of T)if(m>=L.min)return L;return T[T.length-1];}
const SHAPES={};
(function(){
  const src=F.weekShapes||{};
  for(const k in src){const a=src[k].map(Number);const m=a.reduce((x,y)=>x+y,0)/a.length||1;SHAPES[k]=a.map(v=>v/m);}
  if(!SHAPES.steady)SHAPES.steady=[1,1,1,1,1,1,1];
})();
const P2=(DB.personas||[]);
const P2_BY_NAME={};P2.forEach(p=>{P2_BY_NAME[String(p.name).toLowerCase()]=p});
const P2_WT=P2.reduce((a,p)=>a+(p.weight||1),0)||1;
const P2_FALLBACK={name:"Default",formAmp:0.08,formWeeks:4,streakAmp:0.1,streakDays:5,lapseRate:1,lapseLen:1.5,slumpShare:0.5,heaterRate:0.04,heaterBoost:1.4,jitter:0.1,shape:"steady"};
function persona2Of(id,ds){
  const ov=(isOld(ds)?ROSTER_OLD:ROSTER).persona[id];
  if(ov&&P2_BY_NAME[String(ov).toLowerCase()])return P2_BY_NAME[String(ov).toLowerCase()];
  let r=rngFor("persona|"+id)()*P2_WT,acc=0;
  for(const p of P2){acc+=(p.weight||1);if(r<acc)return p}
  return P2[P2.length-1]||P2_FALLBACK;
}
const GP_CACHE={};
function ghostParams(id,ds){
  const old=isOld(ds),ck=(old?"o":"")+id;
  if(GP_CACHE[ck])return GP_CACHE[ck];
  const P=Object.assign({},P2_FALLBACK,persona2Of(id,ds));
  const mean=ghostMean(id,ds), L=levelOf(mean,ds);
  const p=Math.min(0.9,Math.max(0,(+P.lapseRate||0)*(L.lapse==null?1:+L.lapse)/30));
  const q=(+P.lapseLen>1)?1-1/(+P.lapseLen):0;
  let none=1;for(let k=0;k<EPMAX;k++)none*=1-p*Math.pow(q,k);
  const pEp=1-none;
  const ss=clamp01(P.slumpShare);
  const eDepth=ss*(SLUMP_D[0]+SLUMP_D[1])/2+(1-ss)*(LAPSE_D[0]+LAPSE_D[1])/2;
  const boost=Math.max(1.25,+P.heaterBoost||1.25);
  const hot=L.heat==null?1:+L.heat;      // how big this level's hot days are (1 = the persona's own size)
  const eHeat=1+(1-pEp)*(+P.heaterRate||0)*((1.25+boost)/2-1)*hot;
  const epCorr=1/(1-pEp*(1-eDepth));
  const epCorrCO=1/(1-pEp*(1-eDepth)*CO_SWING);
  const corr=epCorr/eHeat;
  // strengths: each ghost leans a little toward courage or toward output
  // (+a on one, -a on the other), so its overall level and rank stay put
  const tilt=(rngFor("str|"+id)()*2-1)*STR_TILT;
  const ro=rngFor("cnt|"+id);
  return GP_CACHE[ck]={P,mean,L,p,q,pEp,boost,hot,corr,epCorr,shape:SHAPES[P.shape]||SHAPES.steady,tilt,cOff:ro(),sOff:ro(),epCorrCO,
    cLV:levelsAt(C_LV_T,C_LV,id+1),sLV:levelsAt(S_LV_T,S_LV,id+1),
    cWeek:Math.max(0,curveAt(old?C_CURVE_OLD:C_CURVE,id+1)*(1+tilt)),sWeek:Math.max(0,curveAt(old?S_CURVE_OLD:S_CURVE,id+1)*(1-tilt))};
}
function vnoise(key,di,wl){
  wl=Math.max(1,wl);
  const t=di/wl,i=Math.floor(t),f=t-i;
  const a=rngFor(key+"|"+i)()*2-1,b=rngFor(key+"|"+(i+1))()*2-1,u=f*f*(3-2*f);
  return a+(b-a)*u;
}
function episodeAt(id,di,G){
  if(G.p<=0)return null;
  for(let k=0;k<EPMAX;k++){
    const r=rngFor("ep|"+id+"|"+(di-k));
    if(r()>=G.p)continue;
    const u=r();
    const len=G.q>0?Math.min(EPMAX,1+Math.floor(Math.log(1-u)/Math.log(G.q))):1;
    if(k>=len)continue;
    const slump=r()<clamp01(G.P.slumpShare);
    const D=slump?SLUMP_D:LAPSE_D;
    return {kind:slump?"slump":"lapse",depth:D[0]+r()*(D[1]-D[0]),start:di-k,len};
  }
  return null;
}
function poisson(lambda,r){
  if(!(lambda>0))return 0;
  const L=Math.exp(-lambda);let k=0,p=1;
  do{k++;p*=r();}while(p>L&&k<50);
  return k-1;
}
/* how many acts on day di: a running total that carries the rounding from day
   to day, so the week lands on the ghost's level; dayMult (form, bad days)
   still moves the day itself */
function steadyCount(base,dayMult,di,off){
  if(!(base>0))return 0;
  const before=off+di*base;
  return Math.max(0,Math.floor(before+base*dayMult)-Math.floor(before));
}
/* Big days: within a week, pairs of days trade output for courage at the paper's
   own rate (1 output point = 2 courage points), so a player can finish something
   big on one day and do the scary things on another. The week's points and each
   day's marks stay the same, so ranks stay with the roster order. */
function ghostDayDetail(id,ds){
  const d=baseDay(id,ds);
  if(!d.even||!BIG)return d;
  const mon=ymd(mondayOf(parseYmd(ds))),R=rngFor("big|"+id+"|"+mon),o=[0,1,2,3,4,5,6];
  for(let i=6;i>0;i--){const j=Math.floor(R()*(i+1));[o[i],o[j]]=[o[j],o[i]];}
  const sz=[1,0.3+0.6*R(),0.1+0.5*R()],me=(parseYmd(ds).getDay()+6)%7,k=o.indexOf(me);
  if(k>5)return d;
  const mate=ymd(addDays(parseYmd(mon),o[k^1]));
  if(isOld(mate)||HOL.has(mate)||HOL.has(ds))return d;
  const m=baseDay(id,mate);if(d.ep||m.ep)return d;      // no big things on a lapse day
  const up=k%2===0,ship=up?d:m,brave=up?m:d;      // ship: gains output, gives courage
  const x=Math.max(0,Math.floor(Math.min(ship.courage/PAIR,brave.shipping,(Math.min(C_CAP,Math.max(SUBJ.courage.day,brave.courage))-brave.courage)/PAIR,5.25-ship.shipping)*sz[k>>1]*BIG*4)/4);
  if(x>0){d.shipping+=up?x:-x;d.courage+=(up?-x:x)*PAIR;}
  return d;
}
function baseDay(id,ds){
  const G=ghostParams(id,ds),P=G.P,di=dayIndex(ds);
  const form=vnoise("f|"+id,di,(+P.formWeeks||4)*7)*(+P.formAmp||0);
  const streak=vnoise("s|"+id,di,+P.streakDays||5)*(+P.streakAmp||0);
  const mult=Math.max(0.2,1+form+streak);
  const wd=G.shape[(parseYmd(ds).getDay()+6)%7];
  const ep=episodeAt(id,di,G);
  const r=rngFor("d2|"+id+"|"+ds);
  const hu=r(),hb=r(),u1=r(),u2=r(),ur=r();
  const heat=(!ep&&hu<(+P.heaterRate||0))?1+(0.25+hb*(G.boost-1.25))*G.hot:1;
  const sd=(+P.jitter||0)*(G.L.noise==null?1:+G.L.noise);
  const z=Math.sqrt(-2*Math.log(1-u1))*Math.cos(2*Math.PI*u2);
  const jit=Math.exp(sd*z-sd*sd/2);
  const peak=ds>=EVEN_FROM&&id<PEAK.ranks&&!ep&&rngFor("pk|"+id+"|"+ds)()<PEAK.chance;      // the few who can have a 300 day
  let x=G.mean>0?G.mean*G.corr*mult*wd*(ep?ep.depth:1)*heat*jit*(peak?PEAK.hours:1):0;
  if(!(x>0))x=0;if(x>MAXD)x=MAXD;
  const value=Math.min(MAXD,Math.floor(x*4+ur)/4);
  if(ds>=EVEN_FROM){      // courage and output spread over the week: about a seventh of the ghost's weekly points, a bit more on a good day
    const er=rngFor("co|"+id+"|"+ds),hot=h=>1+(h-1)*0.35,avgHot=1+(1-G.pEp)*(+P.heaterRate||0)*(hot(1+((1.25+G.boost)/2-1)*G.hot)-1);
    const day=(1+form*CO_SWING)*(ep?1-(1-ep.depth)*CO_SWING:1)*G.epCorrCO*hot(heat)/avgHot*(peak?PEAK.points:1)/(id<PEAK.ranks?1+PEAK.chance*(PEAK.points-1):1);
    const pt=w=>{const s=EVEN_LUCK,n=Math.sqrt(-2*Math.log(1-er()))*Math.cos(2*Math.PI*er());return Math.floor(w/7*day*Math.exp(s*n-s*s/2)*4+er())/4;};
    return {value,raw:x,ep,heater:heat>1,form,streak,courage:capC(pt(G.cWeek)),shipping:pt(G.sWeek),even:true};
  }
  // before that: courage acts + output items: daily Poisson counts around weekly points/7
  // (÷ the mean rating), each rated 1–5, sharing form and episodes.
  const cr=rngFor("cs|"+id+"|"+ds);
  const dayMult=(1+form*CO_SWING)*(ep?1-(1-ep.depth)*CO_SWING:1)*G.epCorrCO;   // form and bad days, softened for courage/output
  // steady counts: the expected number, rounded up or down at random (a
  // ghost's week stays close to its level; ratings and form give the spread)
  const nC=steadyCount(G.cWeek/7/G.cLV.mean,dayMult,di,G.cOff);
  const nS=steadyCount(G.sWeek/7/G.sLV.mean,dayMult,di,G.sOff);
  const cActs=[],sActs=[];
  // ratings: spread evenly over the weeks (a low-discrepancy walk per ghost),
  // so a ghost's mix of 1s..5s holds week to week; RATING_JIT adds luck
  const off=rngFor("lv|"+id)(),lvU=(i,k)=>{const x=off+di*0.6180339887+i*0.4142135624+k*0.5+RATING_JIT*(cr()-0.5);return x-Math.floor(x);};
  for(let i=0;i<nC;i++)cActs.push({lv:pickLevel(G.cLV,lvU(i,0)),t:cr()});
  for(let i=0;i<nS;i++)sActs.push({lv:pickLevel(G.sLV,lvU(i,1)),t:cr()});
  const courage=capC(cActs.reduce((a,x)=>a+x.lv,0));
  const shipping=sActs.reduce((a,x)=>a+x.lv,0);
  return {value,raw:x,ep,heater:heat>1,form,streak,courage,shipping,cActs,sActs};
}
const GD_CACHE=new Map();
function ghostDetail(id,ds){
  const key=id+"|"+ds;
  let v=GD_CACHE.get(key);
  if(v===undefined){v=ghostDayDetail(id,ds);GD_CACHE.set(key,v);}
  return v;
}
function ghostDay(id,ds){return ghostDetail(id,ds).value}
/* a ghost's day as posted at time now (hours in quarters, acts one by one,
   each inside the ghost's own work window) */
function ghostSeen(id,ds,now){
  const d=ghostDetail(id,ds),f=ghostFrac(id,ds,now);
  if(f>=1)return {h:d.value,c:d.courage,s:d.shipping};
  if(d.even){const h=leak(d.value,f),k=d.value>0?h/d.value:f,part=p=>Math.floor(p*k*4+1e-9)/4;return {h,c:part(d.courage),s:part(d.shipping)};}      // in step with its hours
  const seen=a=>a.reduce((s,x)=>s+(x.t<=f?x.lv:0),0);
  return {h:leak(d.value,f),c:capC(seen(d.cActs)),s:seen(d.sActs)};
}
/* What a named player did on a day, picked from data/ghosts.js (lib) so the entries
   add up exactly to the day's points. An entry can be worth a little more than its
   usual rating (a 2 can be a 2.5). No entry comes back until that player's others
   at the same rating have been used. */
const ACT_TOP={0.25:0.25,0.5:0.5,1:1.25,2:2.5,3:3.5,4:4.5,5:5.25},ACT_W={0.25:2,0.5:5,1:9,2:7,3:4,4:1.5,5:0.8};
const ACTS=new Map();
function ghostActs(id,ds,lib){
  const nm=realNameOf(id,ds),p=lib&&lib.players&&lib.players[nm];
  if(!p||isOld(ds)||ds<EVEN_FROM||ds<SEASON_S)return null;
  // worked out in blocks of 8 weeks, so opening a day stays quick however long the season runs
  const from=EVEN_FROM>SEASON_S?EVEN_FROM:SEASON_S,blk=Math.floor((dayIndex(ds)-dayIndex(from))/56),ak=id+"|"+blk;
  let st=ACTS.get(ak);
  if(!st||st.lib!==lib){
    const lists={o:{},c:{}},shared=(lib.shared&&lib.shared[p.from])||[];
    for(const k of ["o","c"])for(const lv of [0.25,0.5,1,2,3,4,5]){
      const own=p.list.filter(x=>x.k===k&&x.lv===lv),all=own.length<4?own.concat(shared.filter(x=>x.k===k&&x.lv===lv)):own;
      if(all.length)lists[k][lv]=all;}
    st={lib,lists,used:{},order:{},days:new Map(),next:ymd(addDays(parseYmd(from),blk*56))};ACTS.set(ak,st);
  }
  const next=(k,lv)=>{
    const key=k+lv,L=st.lists[k][lv],n=st.used[key]||0,i=n%L.length;st.used[key]=n+1;
    if(i===0){const R=rngFor("act|"+nm+"|"+key+"|"+n+(blk?"|"+blk:"")),o=L.slice(),old=st.order[key]||[],late=new Set(old.slice(old.length-Math.floor(old.length/2)));
      for(let a=o.length-1;a>0;a--){const b=Math.floor(R()*(a+1));[o[a],o[b]]=[o[b],o[a]];}
      st.order[key]=o.filter(x=>!late.has(x)).concat(o.filter(x=>late.has(x)));}      // the ones used last come back last
    return st.order[key][i];
  };
  const take=(k,lv,today)=>{let a;for(let i=0;i<=2*st.lists[k][lv].length;i++){a=next(k,lv);if(!today.has(a.t))break;}today.add(a.t);return a;};      // never twice in one day
  const fill=(k,total,R)=>{let o;for(let i=0;i<20;i++){o=split(k,total,R);if([...new Set(o.map(x=>x.lv))].every(l=>o.filter(x=>x.lv===l).length<=st.lists[k][l].length))break;}return o;};
  const split=(k,total,R)=>{      // split the day's points into ratings, then find an entry for each
    const lvs=Object.keys(st.lists[k]).map(Number),out=[];let rem=Math.round(total*4)/4;
    while(rem>0){
      const last=out[out.length-1],fit=out.find(x=>x.lv>=1&&x.pt+rem<=ACT_TOP[x.lv]);
      if(last&&fit&&rem<=0.5){fit.pt+=rem;break;}
      let can=lvs.filter(l=>l<=rem&&out.filter(x=>x.lv===l).length<st.lists[k][l].length);if(!can.length)can=lvs.filter(l=>l<=rem);if(!can.length)break;
      const best=Math.max(...can);let lv=best;
      if(out.length<4&&R()>(k==="o"&&best>=2?0.7:0.12)){const W=l=>l<1&&total>=2.5?0.6:ACT_W[l];let u=R()*can.reduce((a,l)=>a+W(l),0);for(const l of can){u-=W(l);if(u<0){lv=l;break;}}}
      out.push({k,lv,pt:lv});rem-=lv;
    }
    return out;
  };
  while(st.next<=ds){
    const day=st.next,d=ghostDetail(id,day),R=rngFor("acts|"+nm+"|"+day);
    const today=new Set(),acts=[...fill("o",d.shipping,R),...fill("c",d.courage,R)].map(x=>{const a=take(x.k,x.lv,today);return Object.assign(x,{t:a.t,real:a.real,at:R()+x.lv*0.15});}).sort((a,b)=>a.at-b.at);
    // hours: big days touch everything they do, short days one or two things
    const n=d.value<1?1:d.value<3?2:p.h.length,pick=p.h.map(([w,s])=>({w,x:s*(0.6+0.8*R())})).sort((a,b)=>b.x-a.x).slice(0,n),sum=pick.reduce((a,h)=>a+h.x,0)||1;
    let left=d.value;const hours=[];
    pick.forEach((h,i)=>{const v=i===pick.length-1?left:Math.min(left,Math.round(d.value*h.x/sum*4)/4);left-=v;if(v>0)hours.push([h.w,v]);});
    st.days.set(day,{acts,hours,mind:p.mind[Math.floor(R()*p.mind.length)]});
    st.next=ymd(addDays(parseYmd(day),1));
  }
  return Object.assign({who:p.who},st.days.get(ds));
}
/* the entries at now: finished ones, and the one in progress (of = its full points) with
   what it has earned so far, so the entries always add up to the board */
function ghostActsSeen(id,ds,lib,now){
  const a=ghostActs(id,ds,lib);if(!a)return null;
  const g=ghostSeen(id,ds,now),run={o:0,c:0},got={o:g.s,c:g.c};
  const acts=[];
  for(const x of a.acts){const left=got[x.k]-run[x.k];run[x.k]+=x.pt;if(left>=x.pt-1e-9)acts.push(x);else if(left>1e-9)acts.push(Object.assign({},x,{pt:left,of:x.pt}));}
  return Object.assign({},a,{acts,more:a.acts.length-acts.length});
}
/* share of all ghost hours for day ds already posted at now */
function postedShare(ds,now){
  let s=0,f=0;
  for(let id=0;id<TOTAL_PLAYERS;id++){f+=ghostDay(id,ds);s+=ghostSeen(id,ds,now).h;}
  return f?s/f:1;
}
function isGhosted(id,ds){return isOld(ds)?ghostMean(id,ds)<4:id>=(+F.ghostedFrom||80)-1}

/* ===========================================================================
   MARKS — the weekly paper (3 subjects × 120)
   =========================================================================== */
const K_PICK=Math.max(1,Math.min(7,Math.round(CFG.pickDays==null?5:+CFG.pickDays)));
function hoursMarks(sum,K){if(!K)return 0;return Math.min(SUBJ.hours.max,Math.round(sum/K/SUBJ.hours.fullDay*SUBJ.hours.max));}
function dayMarks(h){return hoursMarks(h,1)}
/* courage / output: weekly points (courage already capped per day) → marks */
/* a day's full marks are subjects.*.day (10 courage, 5 output) and a week is the
   average of its days, so its full marks are day × n (70 and 35 for 7 days).
   n = the week's game days (fewer in the season's first week or with holidays).
   Weeks from before field.before.until keep the targets they were played with:
   5 days' worth (50 and 25), whatever the number of days. */
const weekFull=(S,n,ws)=>S.day*(isOld(ws)?Math.min(K_PICK,n==null?7:n):n==null?7:n);
const ptMarks=(S,p,f)=>f>0?Math.min(S.max,Math.round(p/f*S.max)):0;
const courageFull=(n,ws)=>weekFull(SUBJ.courage,n,ws),outputFull=(n,ws)=>weekFull(SUBJ.shipping,n,ws);
function courageMarks(p,n,ws){return ptMarks(SUBJ.courage,p,courageFull(n,ws));}
function shippingMarks(p,n,ws){return ptMarks(SUBJ.shipping,p,outputFull(n,ws));}
/* one day's paper out of 360 */
function dayPaper(h,c,s){const hm=hoursMarks(h,1),cm=courageMarks(c,1),sm=shippingMarks(s,1);return {hm,cm,sm,marks:hm+cm+sm};}

/* ===========================================================================
   DAYS, WEEKS, THE DRAW
   =========================================================================== */
function isGameDay(ds){return ds>=SEASON_S&&!HOL.has(ds);}
function weekDates(ws){const d0=parseYmd(ws),out=[];for(let i=0;i<7;i++)out.push(ymd(addDays(d0,i)));return out;}
function drawFor(pid,ws,pred){
  pred=pred||isGameDay;
  const dates=weekDates(ws);
  const r=rngFor("draw|"+(CFG.drawSalt||"")+"|"+pid+"|"+ws);
  const o=[0,1,2,3,4,5,6];
  for(let i=6;i>0;i--){const j=Math.floor(r()*(i+1));const t=o[i];o[i]=o[j];o[j]=t;}
  const picked=new Set();
  for(const i of o){if(picked.size>=K_PICK)break;if(pred(dates[i]))picked.add(dates[i]);}
  return picked;
}
function buildWeeks(){
  const w0=mondayOf(SEASON),weeks=[];       // SEASON = your own first day
  for(let k=0;;k++){
    const start=addDays(w0,7*k);
    if(start>ASOF)break;
    const end=addDays(start,6);
    weeks.push({ws:ymd(start),start,end,final:CFG.asOfDate?ASOF>end:isDayOver(ymd(end),CLOCK_NOW),live:start<=ASOF&&ASOF<=end,
      title:"Week of "+start.toLocaleDateString(undefined,{day:"numeric",month:"short"})});
  }
  return weeks;
}
function sortRows(rows,key,tie){
  rows.sort((a,b)=>b[key]-a[key]||(tie?b[tie]-a[tie]:0)||(a.me?-1:b.me?1:a.rival?-1:b.rival?1:a.id-b.id));
  rows.forEach((r,i)=>r.rank=i+1);
  return rows;
}
/* a finished week: hours on drawn days + courage + shipping over the week */
function weekResults(ws,catKey){
  const dates=weekDates(ws),game=dates.map(isGameDay);
  const n=game.filter(Boolean).length,K=Math.min(K_PICK,n);
  const mk=(id,me,vals,cour,ship,dr)=>{
    let score=0,total=0;vals.forEach((v,i)=>{total+=v;if(dr.has(dates[i]))score+=v;});
    const hm=hoursMarks(score,K),cm=courageMarks(cour,n,ws),sm=shippingMarks(ship,n,ws);
    const expH=n?total*K/n:0;
    return {id,me,name:me?(CFG.myName||"You"):nameOf(id,ws),vals,drawn:dr,score,total,
      courage:cour,shipping:ship,hm,cm,sm,marks:hm+cm+sm,expH,expMarks:hoursMarks(expH,K)+cm+sm};
  };
  const rows=[];
  for(let id=0;id<TOTAL_PLAYERS;id++){
    let c=0,s=0;const vals=dates.map((ds,i)=>{if(!game[i])return 0;const d=ghostDetail(id,ds);c+=d.courage;s+=d.shipping;return d.value;});
    rows.push(mk(id,false,vals,c,s,drawFor(id,ws)));
  }
  {let c=0,s=0;const vals=dates.map((ds,i)=>{if(!game[i])return 0;c+=myCourage(ds);s+=myShipping(ds);return mySessions(ds,catKey);});
   rows.push(mk(-1,true,vals,c,s,drawFor(drawKey(ME),ws)));}
  for(const p of rivalsOn(ws)){
    let c=0,s=0;const vals=dates.map((ds,i)=>{if(!game[i])return 0;const d=rivalDay(p,ds);c+=d.c;s+=d.s;return d.h;});
    rows.push(Object.assign(mk(rivalKey(p),false,vals,c,s,drawFor(drawKey(p),ws)),{rival:true,name:p.name}));
  }
  const byExp=rows.slice();sortRows(byExp,"expMarks","expH");byExp.forEach(r=>r.expRank=r.rank);
  sortRows(rows,"marks","score");
  return {ws,dates,game,n,K,rows,me:rows.find(r=>r.me)};
}
/* one day's game: a paper out of 360 (hours + courage + output that day) */
function dayResults(ds,catKey,now){
  const rows=[];
  for(let id=0;id<TOTAL_PLAYERS;id++){
    const g=ghostSeen(id,ds,now);
    rows.push(Object.assign({id,me:false,name:nameOf(id,ds),v:g.h,c:g.c,s:g.s},dayPaper(g.h,g.c,g.s)));
  }
  const h=mySessions(ds,catKey),c=myCourage(ds),sh=myShipping(ds);
  rows.push(Object.assign({id:-1,me:true,name:CFG.myName||"You",v:h,c,s:sh},dayPaper(h,c,sh)));
  for(const p of rivalsOn(ds)){const d=rivalDay(p,ds);rows.push(Object.assign({id:rivalKey(p),me:false,rival:true,name:p.name,v:d.h,c:d.c,s:d.s},dayPaper(d.h,d.c,d.s)));}
  sortRows(rows,"marks","v");
  return rows;
}
function fracSum(sortedVals,k){
  let s=0;const w=Math.floor(k);
  for(let i=0;i<w&&i<sortedVals.length;i++)s+=sortedVals[i];
  if(w<sortedVals.length)s+=(k-w)*sortedVals[w];
  return s;
}
/* live-week projection in marks. Ghost standings stay sealed; you get a band:
   your worst / best draw of the days so far (hours) + courage + shipping so
   far, against every ghost's expected hours marks + their courage + shipping
   so far. */
function weekProjection(ws,now){
  const dates=weekDates(ws);
  const n=dates.filter(isGameDay).length,K=Math.min(K_PICK,n);
  const el=dates.filter(ds=>isGameDay(ds)&&parseYmd(ds)<=ASOF),e=el.length;
  if(!e||!n)return null;
  const kE=K*e/n;
  const g=[];
  for(let id=0;id<TOTAL_PLAYERS;id++){
    let t=0,c=0,s=0;
    for(const ds of el){const v=ghostSeen(id,ds,now);t+=v.h;c+=v.c;s+=v.s;}
    const exp=hoursMarks(t/e,1)+courageMarks(c,n,ws)+shippingMarks(s,n,ws);
    g.push({id,t,c,s,exp});
  }
  for(const p of rivalsOn(ws)){
    let t=0,c=0,s=0;for(const ds of el){const d=rivalDay(p,ds);t+=d.h;c+=d.c;s+=d.s;}
    g.push({id:rivalKey(p),rival:true,name:p.name,t,c,s,exp:hoursMarks(t/e,1)+courageMarks(c,n,ws)+shippingMarks(s,n,ws)});
  }
  const my=el.map(ds=>mySessions(ds,null));
  const myTot=my.reduce((a,b)=>a+b,0);
  const myC=el.reduce((a,ds)=>a+myCourage(ds),0),myS=el.reduce((a,ds)=>a+myShipping(ds),0);
  const asc=my.slice().sort((a,b)=>a-b),desc=asc.slice().reverse();
  const loH=kE?fracSum(asc,kE)/kE:0,hiH=kE?fracSum(desc,kE)/kE:0,midH=myTot/e;
  const cs=courageMarks(myC,n,ws)+shippingMarks(myS,n,ws);
  const lo=hoursMarks(loH,1)+cs,hi=hoursMarks(hiH,1)+cs,mid=hoursMarks(midH,1)+cs;
  const rankAt=x=>1+g.filter(v=>v.exp>x).length;
  const sortedExp=g.map(v=>v.exp).sort((a,b)=>b-a);
  return {ws,n,K,e,el,lo,hi,mid,best:rankAt(hi),worst:rankAt(lo),exp:rankAt(mid),
    myTot,myAvg:myTot/e,myC,myS,hmMid:hoursMarks(midH,1),cm:courageMarks(myC,n,ws),sm:shippingMarks(myS,n,ws),
    tenth:sortedExp[9]||0,g};
}

/* ===========================================================================
   CATEGORY SPLIT (hours)
   =========================================================================== */
function splitDays(days,drawn){
  const M={};let all=0,allC=0;const unmapped=new Set();
  const add=(main,sub,label,h,c)=>{
    const m=M[main]=M[main]||{key:main,label:main,h:0,c:0,subs:{}};
    m.h+=h;m.c+=c;
    const s=m.subs[sub]=m.subs[sub]||{key:sub,label,h:0,c:0};
    s.h+=h;s.c+=c;
  };
  for(const ds of days){
    if(!isGameDay(ds)||parseYmd(ds)>ASOF)continue;
    const mp=MY_BY_DATE_CAT[ds]||{},inDraw=!!(drawn&&drawn.has(ds));
    let catSum=0;
    for(const k in mp){
      const v=mp[k];catSum+=v;if(!isMapped(k)&&v>0)unmapped.add(CAT_LABEL[k]);
      add(mainOf(k),k,CAT_LABEL[k],v,inDraw?v:0);
    }
    const rest=mySessions(ds,null)-catSum;
    if(rest>1e-9){add(FALLBACK_MAIN,"","Uncategorized",rest,inDraw?rest:0);unmapped.add("(blank)");}
    all+=mySessions(ds,null);if(inDraw)allC+=mySessions(ds,null);
  }
  return {M,all,allC,unmapped:[...unmapped]};
}
function prevWeekDays(days){
  return days.filter(ds=>!HOL.has(ds)&&parseYmd(ds)<=ASOF).map(ds=>ymd(addDays(parseYmd(ds),-7)));
}
function catSplit(dates,drawn){
  const cur=splitDays(dates,drawn),prev=splitDays(prevWeekDays(dates),null);
  const sortH=(a,b)=>b.h-a.h||a.label.localeCompare(b.label);
  const rows=Object.values(cur.M).filter(m=>m.h>1e-9).map(m=>{
    const pm=prev.M[m.key];
    return Object.assign({},m,{d:m.h-(pm?pm.h:0),
      subs:Object.values(m.subs).filter(s=>s.h>1e-9).map(s=>{const ps=pm&&pm.subs[s.key];return Object.assign({},s,{d:s.h-(ps?ps.h:0)});}).sort(sortH)});
  });
  for(const k in prev.M){if(!cur.M[k]&&prev.M[k].h>1e-9)rows.push({key:k,label:k,h:0,c:0,d:-prev.M[k].h,subs:[]});}
  rows.sort(sortH);
  return {rows,all:cur.all,allC:cur.allC,dAll:cur.all-prev.all,unmapped:cur.unmapped,prevAll:prev.all};
}

/* ===========================================================================
   ENTRY RULES: shared by the app's form and the command line (cli/ga.js)
   =========================================================================== */
const MAX_LV=10;                                   // ratings per entry
/* v = {date,hours,category,courage,courage_what,output,output_what,note};
   old = the entry v replaces (an edit), or null; pending = entries logged in
   the same batch before v (they count toward the day's hours and courage).
   v.timed: its time is in entries of its own, so no hours are needed here. */
function checkEntry(v,old,pending){
  const errs=[],cl=levelsOf(v.courage),ol=levelsOf(v.output),h=+v.hours||0;
  const okDate=/^\d{4}-\d{2}-\d{2}$/.test(v.date||"");
  if(!okDate)errs.push("Pick a date.");
  else if(v.date>TODAY_S)errs.push("That date is in the future.");
  else if(v.date<START_S)errs.push("That's before the season started ("+START_S+").");
  if(isNaN(+v.hours)||h<0)errs.push("Hours must be a number.");
  else if(h>MAXD)errs.push("Hours look too high (max "+MAXD+").");
  const same=!!(old&&old.date===v.date);
  const pend=(pending||[]).filter(p=>p.date===v.date);
  const dayH=(okDate?mySessions(v.date,null)-(same?(+old.hours||0):0):0)+pend.reduce((a,p)=>a+(+p.hours||0),0)+h;
  if(dayH>MAXD)errs.push("That makes "+r2(dayH)+"h in one day.");
  if(h>0&&!v.category)errs.push("Pick a category for the hours.");
  const catKey=v.category?canonSub(v.category):null;
  const cNow=levelSum(cl),cDay=(okDate?myCourageRaw(v.date):0)+(v.timed?0:pend.reduce((a,p)=>a+levelSum(p.courage),0)+cNow-(same?levelSum(old.courage):0));      // timed: a plan, adds nothing
  if(parseRatings(v.courage).bad.length)errs.push("Courage ratings are 0.25 to 5, in quarter steps (e.g. 5 or 0.5).");
  if(parseRatings(v.output).bad.length)errs.push("Output ratings are 0.25 to 5, in quarter steps (e.g. 3 or 0.25).");
  if(cl.length>MAX_LV)errs.push("That's a lot of courage acts for one entry (max "+MAX_LV+").");
  if(ol.length>MAX_LV)errs.push("That's a lot of output for one entry (max "+MAX_LV+").");
  if(cl.length&&!v.courage_what)errs.push("Say what the scary thing was.");
  if(ol.length&&!v.output_what)errs.push("Say what went out.");
  if(v.courage_what&&!cl.length)errs.push("Rate the scary thing (0.25 to 5).");
  if(v.output_what&&!ol.length)errs.push("Rate what went out (0.25 to 5).");
  if(!errs.length&&!v.timed&&!(h>0)&&!cl.length&&!ol.length)errs.push("Add some hours, a courage act or some output.");
  return {errs,dayH,cNow,cDay,oNow:levelSum(ol),catKey,mapped:catKey?isMapped(catKey):true,main:catKey?mainOf(catKey):null};
}
/* a to-do: anything planned for a day (today, a past day or up to 60 days
   ahead). Ratings and hours are optional; checkEntry runs when it's done. */
function checkTodo(v){
  const errs=[],h=+v.hours||0;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v.date||""))errs.push("Pick a date.");
  else if(v.date<START_S)errs.push("That's before the season started ("+START_S+").");
  else if(v.date>ymd(addDays(parseYmd(TODAY_S),60)))errs.push("That's more than 60 days ahead.");
  if(isNaN(+v.hours)||h<0)errs.push("Hours must be a number.");
  else if(h>MAXD)errs.push("Hours look too high (max "+MAXD+").");
  if(parseRatings(v.courage).bad.length)errs.push("Courage ratings are 0.25 to 5, in quarter steps (e.g. 5 or 0.5).");
  if(parseRatings(v.output).bad.length)errs.push("Output ratings are 0.25 to 5, in quarter steps (e.g. 3 or 0.25).");
  if(!errs.length&&!v.note&&!v.category&&!v.courage_what&&!v.output_what)errs.push("Write the to-do (in the note, a category or a what).");
  const catKey=v.category?canonSub(v.category):null;
  return {errs,catKey,mapped:catKey?isMapped(catKey):true,main:catKey?mainOf(catKey):null};
}
function describeTodo(v){
  const p=[v.note||v.courage_what||v.output_what||v.category||"to-do"];
  if(+v.hours)p.push(r2(+v.hours)+"h "+(v.category||""));
  return v.date+" · "+p.join(" · ").trim();
}
function newEntryId(){return "e"+Date.now().toString(36)+Math.floor(Math.random()*1296).toString(36).padStart(2,"0");}
function stampNow(){const d=new Date();return ymd(d)+"T"+[d.getHours(),d.getMinutes(),d.getSeconds()].map(x=>String(x).padStart(2,"0")).join(":");}
function describeEntry(v){
  const p=[],cl=levelsOf(v.courage),ol=levelsOf(v.output);
  if(+v.hours)p.push(r2(+v.hours)+"h "+v.category);if(cl.length)p.push("courage "+cl.join("+"));if(ol.length)p.push("output "+ol.join("+"));
  return v.date+" · "+p.join(" · ");
}

refreshClock();

/* ===========================================================================
   TESTS (fast): run in the app on every load and by tests/run-tests.js
   =========================================================================== */
function makeTester(label){
  let pass=0,fail=0;const fails=[];
  const ok=(c,m)=>{if(c)pass++;else{fail++;fails.push(m);if(typeof console!=="undefined")console.error(label+" FAIL:",m);}};
  const eq=(a,b,m)=>ok(a===b,m+" (got "+a+", want "+b+")");
  const done=()=>{if(typeof console!=="undefined")console.log(label+": "+pass+" passed"+(fail?", "+fail+" FAILED":""));return {pass,fail,fails};};
  return {ok,eq,done};
}
function runFastTests(){
  const T=makeTester("Ghost Academy self-tests");const {ok,eq}=T;
  // leak: quarter steps, monotonic, bounded
  {let good=true;
   for(let N=0;N<=MAXD&&good;N+=0.25){let prev=-1;for(let f=0;f<=1.0001;f+=0.02){const v=leak(N,f);if(v<prev||v<0||v>N+1e-9||!Number.isInteger(v*4))good=false;prev=v;}}
   ok(good,"leak quarter-steps+monotonic+bounded for all N");}
  // game day runs dayStartHour -> dayStartHour
  eq(gameDate(new Date(2026,9,2,DAY_START,0,0)),"2026-10-02","at dayStartHour the new day begins");
  eq(gameDate(new Date(2026,9,2,Math.max(0,DAY_START-1),59,0)),DAY_START>0?"2026-10-01":"2026-10-02","just before dayStartHour it's still the previous day");
  eq(gameDate(new Date(2026,9,1,23,30,0)),"2026-10-01","late night belongs to the same day");
  ok(LATEST_END<=24+DAY_START,"ghosts finish posting by the end of the game day");
  // time-of-day windows (skipped for an asOfDate snapshot, where every day is full)
  if(!CFG.asOfDate){
    const ds="2026-10-14",[y,m,d]=ds.split("-").map(Number);
    const at=h=>new Date(new Date(y,m-1,d,0,0,0).getTime()+h*3600000);
    let inside=true,mono=true,ends=true,quarter=true,cmono=true,owls=0,birds=0;
    for(let id=0;id<TOTAL_PLAYERS;id++){
      const W=ghostWindow(id);
      if(W.start<RW.startEarliest-1e-9||W.start>RW.startLatest+1e-9||W.end>LATEST_END+1e-9||W.end<=W.start)inside=false;
      if(W.end>24)owls++;if(W.start<8)birds++;
      let prev=-1,pc=-1;
      for(let h=0;h<=LATEST_END+1;h+=0.5){
        const f=ghostFrac(id,ds,at(h));if(f<prev-1e-12)mono=false;prev=f;
        const g=ghostSeen(id,ds,at(h));if(!Number.isInteger(g.h*4)||g.h>ghostDay(id,ds)+1e-9)quarter=false;
        if(g.c<pc)cmono=false;pc=g.c;
      }
      const g0=ghostSeen(id,ds,at(W.start-0.01)),g1=ghostSeen(id,ds,at(W.end+1/3600)),full=ghostDetail(id,ds);
      if(g0.h!==0||g0.c!==0||g0.s!==0||g1.h!==full.value||g1.c!==full.courage||g1.s!==full.shipping)ends=false;
    }
    ok(inside,"every ghost window sits inside revealWindow");ok(mono,"reveal never goes backwards");ok(cmono,"courage reveals monotonically");
    ok(ends,"nothing before a ghost starts, everything once it ends");ok(quarter,"shown hours are quarter steps and never above the day");
    ok(owls>10&&birds>10,"there are both early birds and night owls ("+birds+" / "+owls+")");
    ok(!isDayOver(ds,at(LATEST_END-0.01))&&isDayOver(ds,at(LATEST_END)),"day is final exactly when the latest window closes");
    const owl=[...Array(TOTAL_PLAYERS).keys()].find(id=>ghostWindow(id).end>26&&ghostDay(id,ds)>=4);
    if(owl!=null)ok(ghostFrac(owl,ds,at(25))<1,"a night owl is still posting after midnight");
    const sh=postedShare(ds,at(14));ok(sh>0&&sh<1,"mid-afternoon: part of the day is posted ("+Math.round(sh*100)+"%)");
    eq(postedShare(ds,at(LATEST_END)),1,"after the latest window everything is posted");
    eq(fmtClock(28),"4AM","clock label for 28h");eq(fmtClock(21.5),"9:30PM","clock label 21.5h");
  }
  // marks
  eq(hoursMarks(SUBJ.hours.fullDay*K_PICK,K_PICK),SUBJ.hours.max,"a full day on every drawn day = full hours marks");
  eq(hoursMarks(99,K_PICK),SUBJ.hours.max,"hours marks capped");
  eq(hoursMarks(0,K_PICK),0,"no hours = 0");
  eq(courageMarks(courageFull()),SUBJ.courage.max,"courage: full points = full marks");
  eq(courageMarks(courageFull()*3),SUBJ.courage.max,"courage marks capped");
  eq(shippingMarks(outputFull()),SUBJ.shipping.max,"output: full points = full marks");
  eq(shippingMarks(outputFull()*3),SUBJ.shipping.max,"output marks capped");
  ok(Number.isInteger(courageMarks(7))&&Number.isInteger(shippingMarks(7)),"marks are whole numbers");
  if(K_PICK===5&&SUBJ.hours.fullDay===14&&SUBJ.hours.max===120)eq(hoursMarks(70,5),120,"70h on 5 drawn days = 120");
  {const d=[3,6,4,5,5,7,7],sum=d.reduce((a,x)=>a+x,0),avg=d.reduce((a,x)=>a+x/SUBJ.courage.day*SUBJ.courage.max/7,0);
   ok(Math.abs(courageMarks(sum)-avg)<=.5,"a week's courage marks = the average of its days");}
  eq(courageFull(1),SUBJ.courage.day,"one day: the day's target");eq(outputFull(2),2*SUBJ.shipping.day,"two-day week: twice the day's target");
  if(BEFORE&&K_PICK===5&&SUBJ.courage.day===10&&SUBJ.shipping.day===5){eq(courageFull(7,"2026-12-14"),50,"old weeks keep 50 courage");eq(outputFull(7,"2026-12-14"),25,"old weeks keep 25 output");}
  {const p=dayPaper(SUBJ.hours.fullDay,SUBJ.courage.day,SUBJ.shipping.day);eq(p.marks,PAPER_MAX,"a perfect day = full paper");}
  eq(levelSum("5 3 1"),9,"levels sum");eq(levelsOf("5, 7, 0, 2").join(),"5,2","only ratings up to 5 are kept");
  eq(levelsOf("0.5 2.25+5").join(),"0.5,2.25,5","quarter-step ratings");eq(parseRatings("0.3 6 x 1").bad.join(),"0.3,6,x","off-step or out-of-range ratings are flagged");
  eq(levelSum("0.25 0.5 5"),5.75,"fractional sums");
  eq(PAPER_MAX,SUBJ.hours.max+SUBJ.courage.max+SUBJ.shipping.max,"paper total");
  // curve
  let mono=true;for(let r=2;r<=TOTAL_PLAYERS;r++)if(curveMean(r)>curveMean(r-1)+1e-9)mono=false;
  ok(mono,"hours curve non-increasing with rank");
  // ghost days: pure, bounded, order-independent
  const ids=[0,1,5,9,14,40,120,250,TOTAL_PLAYERS-1].filter(i=>i<TOTAL_PLAYERS);
  const ds0=["2027-01-04","2027-01-05","2027-01-10","2027-02-14","2027-06-30"];
  const sig=d=>[d.value,d.courage,d.shipping].join("/");
  const first=ids.map(id=>ds0.map(ds=>sig(ghostDayDetail(id,ds))));
  const second=ids.slice().reverse().map(id=>ds0.slice().reverse().map(ds=>sig(ghostDayDetail(id,ds))).reverse()).reverse();
  ok(JSON.stringify(first)===JSON.stringify(second),"ghost days are order-independent and pure");
  ok(ids.every(id=>ds0.every(ds=>{const d=ghostDayDetail(id,ds);return Number.isInteger(d.value*4)&&d.value>=0&&d.value<=MAXD&&Number.isInteger(d.courage*4)&&d.courage>=0&&d.courage<=C_CAP&&Number.isInteger(d.shipping*4)&&d.shipping>=0&&(d.even||d.cActs.every(a=>a.lv>=1&&a.lv<=5));})),"ghost days bounded, courage within the daily cap, ratings 1–5");
  // the draw
  const ws0=ymd(mondayOf(parseYmd("2027-01-04")));
  let drawOk=true,stable=true,inWeek=true;
  for(let w=0;w<30;w++){
    const ws=ymd(addDays(parseYmd(ws0),7*w)),dates=weekDates(ws);
    const n=dates.filter(isGameDay).length;
    for(const pid of [0,7,123,"me"]){
      const d=drawFor(pid,ws);
      if(d.size!==Math.min(K_PICK,n))drawOk=false;
      for(const x of d){if(dates.indexOf(x)<0||!isGameDay(x))inWeek=false;}
      const d2=drawFor(pid,ws);if([...d].join()!==[...d2].join())stable=false;
    }
  }
  ok(drawOk,"draw size = min(pickDays, game days)");ok(inWeek,"draw stays inside its week, never a holiday");ok(stable,"draw is deterministic");
  const sigs=new Set();for(let id=0;id<40;id++)sigs.add([...drawFor(id,ws0,()=>true)].sort().join());
  ok(sigs.size>5,"draws are independent across players");
  eq(drawFor("me",ws0,ds=>ds===ws0).size,1,"one game day in a week -> it counts");
  ok(!isGameDay(ymd(addDays(parseYmd(SEASON_S),-1)))&&isGameDay(SEASON_S)===!HOL.has(SEASON_S)||START_S>SEASON_S,"season start is the first game day");
  // scoring (on a week of real-season dates, so it uses whatever entries are loaded)
  const R=weekResults(ymd(mondayOf(SEASON)),null);
  ok(R.rows.every(r=>Math.abs(r.score-R.dates.reduce((s,ds,i)=>s+(r.drawn.has(ds)?r.vals[i]:0),0))<1e-9),"hours score = sum of drawn days");
  ok(R.rows.every(r=>r.marks===r.hm+r.cm+r.sm&&r.marks<=PAPER_MAX),"marks = hours + courage + shipping, within the paper");
  ok(R.rows.every((r,i)=>i===0||R.rows[i-1].marks>=r.marks),"week results sorted by marks");
  // categories
  eq(canonSub("  listen "),"listening","alias Listen -> Listening");
  eq(mainOf(canonSub("Chore")),"Chores","Chore -> Chores");
  eq(mainOf(canonSub("Mumble")),"Music","Mumble -> Music");
  eq(mainOf("never-seen-before"),"Others","unmapped -> Others");
  // CSV round trip
  const sample=[{id:"a",date:"2027-01-05",hours:2.25,category:"Engg",courage:[5,3],courage_what:'asked "why", then, waited',output:[],output_what:"",note:"line1\nline2",logged_at:"2027-01-05T10:00:00"}];
  const back=entriesFromCsv(entriesToCsv(sample));
  ok(back.length===1&&back[0].courage_what===sample[0].courage_what&&back[0].note===sample[0].note&&back[0].hours===2.25,"CSV round-trips quotes, commas and newlines");
  ok(back[0].courage.join()==="5,3"&&back[0].output.length===0,"CSV round-trips ratings");
  eq(entriesFromCsv(CSV_COLS.join(",")+"\n").length,0,"header-only CSV = no entries");
  {const t=entriesFromCsv(entriesToCsv([Object.assign({},sample[0],{id:"b",todo:true})]));ok(t[0].todo===true,"CSV round-trips a to-do");
   const old=entriesFromCsv("id,date,hours,category,courage,courage_what,output,output_what,note,logged_at\nx,2027-01-05,1,Engg,,,,,,\n");ok(old.length===1&&old[0].todo===false,"an old CSV (no todo column) reads as done entries");
   ok(entriesFromCsv("id,date,hours\nz,2027-01-05,1\n"+CSV_COLS.join(",")+"\ny,2027-01-05,0,,,,,,,,,z,1,1\n").some(e=>e.gone&&e.parent==="z"),"an old header merged in front doesn't hide the new columns");
   ok(entriesFromCsv(entriesToCsv(sample)+CSV_COLS.join(",")+"\n").length===1,"a repeated header line (union merge) is skipped");}
  return T.done();
}

return {
  // data
  setEntries,entries:()=>ENTRIES,todos:()=>TODOS,allRows:()=>ALL_ROWS,checkTodo,describeTodo,entriesFromCsv,entriesToCsv,CSV_COLS,
  // clock
  refreshClock,get ASOF(){return ASOF},get TODAY_S(){return TODAY_S},get WEEK_LIST(){return WEEK_LIST},get FINAL_WEEKS(){return FINAL_WEEKS},
  SEASON_S:START_S,SEASON,HOL,CFG,PEOPLE,ME,RIVALS,setRivals,rivalActs,realNameOf,SUBJ,PAPER_MAX,TOTAL_PLAYERS,K_PICK,MAXD,
  // helpers
  ymd,parseYmd,addDays,mondayOf,dowOf,r2,nameOf,isGhosted,isGameDay,weekDates,gameDate,ghostWindow,ghostFrac,isDayOver,postedShare,fmtClock,LATEST_END,DAY_START,
  canonSub,mainOf,isMapped,SUB_LIST,MAIN_ORDER,
  get CAT_ORDER(){return CAT_ORDER},get CAT_LABEL(){return CAT_LABEL},
  mySessions,myCourage,myCourageRaw,myShipping,levelsOf,levelSum,C_CAP,
  // engine
  ghostDay,ghostDetail,ghostActs,ghostActsSeen,ghostDayDetail,ghostSeen,ghostMean,ghostParams,curveMean,drawFor,
  weekResults,dayResults,weekProjection,catSplit,splitDays,prevWeekDays,
  hoursMarks,dayMarks,courageMarks,shippingMarks,dayPaper,courageFull,outputFull,
  // entries
  isTask,isOver,plannedOf,spentOf:id=>spentOn(ALL_ROWS,id),tallyOf:id=>tallyOf(ALL_ROWS,id),kids:(id,all)=>kidsOf(ALL_ROWS,id,all),finishTask,reopenTask,editTask,dropRow,OWN,
  checkEntry,newEntryId,stampNow,describeEntry,MAX_LV,
  runFastTests,
};
}

const api={makeEngine,peopleOf,parseCsv,entriesFromCsv,entriesToCsv,CSV_COLS,levelsOf,levelSum,parseRatings};
if(typeof module!=="undefined"&&module.exports)module.exports=api;
else root.GAEngine=api;
})(typeof window!=="undefined"?window:globalThis);
