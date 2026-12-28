/* Gamify Cricket, live: plays overs entered in the app on top of the exported
   data (data/cricket.js), so the match, ratings and tables move at once on any
   device. An over is stored as a Ghost Academy entry (id "gc...") whose note
   ends in a tag; tournaments/gamify/engine.py reads the same entries into
   overs.csv the next time it runs. The rules here mirror engine.py
   (match_state, ratings, standings): change both, and tests/cricket-live.js
   checks they agree. No page code in this file. */
"use strict";
(function(root){
const TAG=/^Cricket: (.+?) (-?\d+) · (.*) \[([\w-]+) (\d+)m ([\w-]+)(?: (\w+)\/(\w+))?( replay)?\]$/;
const clean=s=>String(s||"").replace(/,/g,";").replace(/\s+/g," ").trim();
const noteOf=o=>`Cricket: ${o.player} ${o.runs} · ${clean(o.topic)} [${o.cat} ${o.mins}m ${o.match}${o.toss?" "+o.toss.join("/"):""}${o.replay?" replay":""}]`;
function parse(row){
  const x=/^gc/.test(row.id||"")&&!row.todo&&TAG.exec(row.note||"");
  return x?{ga:row.id,date:row.date,player:x[1],runs:+x[2],topic:x[3],cat:x[4],mins:x[5],match:x[6],toss:x[7]?[x[7],x[8]]:null,replay:!!x[9]}:null;
}
const fx=(D,id)=>D.fixtures.find(m=>m.id===id);
const kind=(D,t)=>D.info[t].struct.split(" ")[0];
const add=a=>a.reduce((x,y)=>x+y,0);

function team(D,ref,tour){
  const k=ref.slice(0,2);
  if(k==="W:"||k==="L:"){const m=fx(D,ref.slice(2));if(!m||!m.winner)return null;return k==="W:"?m.winner:m.winner===m.a?m.b:m.a;}
  if(k==="T:"){const [,stage,pos]=ref.split(":"),ms=D.fixtures.filter(m=>m.tour===tour&&m.stage===stage);
    if(!ms.length||ms.some(m=>m.status!=="complete"))return null;return standings(D,tour,stage)[pos-1].team;}
  return ref;
}
function standings(D,tour,stage){
  const R=new Map(),beat=[];
  for(const m of D.fixtures.filter(m=>m.tour===tour&&m.stage===stage)){
    for(const ref of [m.refA,m.refB]){const t=team(D,ref,tour);if(t&&!R.has(t))R.set(t,{team:t,p:0,w:0,l:0,pts:0,rf:0,of:0,ra:0,oa:0});}
    if(m.status!=="complete")continue;
    for(const [t,o] of [[m.a,m.b],[m.b,m.a]]){
      const r=R.get(t);r.p++;if(m.winner===t){r.w++;r.pts+=m.pts;beat.push([t,o]);}else r.l++;
      for(const x of D.overs)if(x.match===m.id&&x.inn<=2&&!x.dropped){if(x.team===t){r.rf+=x.runs;r.of++;}else{r.ra+=x.runs;r.oa++;}}
    }
  }
  const L=[...R.values()];
  L.forEach(r=>r.nrr=+((r.of?r.rf/r.of:0)-(r.oa?r.ra/r.oa:0)).toFixed(3));
  L.forEach(r=>{const level=L.filter(x=>x.pts===r.pts&&x.nrr===r.nrr).map(x=>x.team);
    r.key=[-r.pts,-r.nrr,-beat.filter(([a,b])=>a===r.team&&level.includes(b)).length,r.p?(D.info[tour].tie||{})[r.team]||0:0];});
  return L.sort((a,b)=>{for(let i=0;i<4;i++)if(a.key[i]!==b.key[i])return a.key[i]-b.key[i];return 0;});
}
function series(D,tour,final){
  const w=new Map(final?[]:D.info[tour].teams.map(t=>[t,0]));
  D.fixtures.forEach(m=>{if(m.tour===tour&&m.winner&&(!final||m.stage==="Final"))w.set(m.winner,(w.get(m.winner)||0)+1);});
  return w;
}
function champion(D,tour){
  const ms=D.fixtures.filter(m=>m.tour===tour);
  if(tour==="EXH"||!ms.length||ms.some(m=>m.status!=="complete"&&m.status!=="not needed"))return "";
  const top=w=>[...w].reduce((a,b)=>b[1]>a[1]?b:a)[0];
  if(kind(D,tour)==="tour"){const [[a,x],[b,y]]=[...series(D,tour)];return x===y?"shared":x>y?a:b;}
  const fin=series(D,tour,true);if(fin.size)return top(fin);
  const tb=D.info[tour].tables;return tb.length?standings(D,tour,tb[tb.length-1].name)[0].team:ms[ms.length-1].winner;
}
function state(D,m){
  const N=m.overs,ov=D.overs.filter(o=>o.match===m.id),inn=i=>ov.filter(o=>o.inn===i),reg=i=>inn(i).filter(o=>!o.replay),tot=i=>add(inn(i).filter(o=>!o.dropped).map(o=>o.runs));
  Object.assign(m,{winner:null,margin:"",batting:null,innings:null,over:null,target:null,totals:{},a:team(D,m.refA,m.tour),b:team(D,m.refB,m.tour)});delete m.elo;delete m.next;
  const set=(status,o)=>Object.assign(m,{status},o);
  if(!m.a||!m.b)return set("awaiting teams",{first:null,second:null});
  if(!ov.length){
    const fin=m.stage==="Final",stop=D.info[m.tour].struct.includes("stop-when-won");
    if(fin||stop){const n=D.fixtures.filter(x=>x.tour===m.tour&&(stop||x.stage==="Final")).length;
      if(Math.max(0,...series(D,m.tour,fin).values())*2>n)return set("not needed",{first:null,second:null});}
  }
  if(!m.tossed||![m.a,m.b].includes(m.first))m.first=m.a;
  m.second=m.first===m.a?m.b:m.a;
  ov.forEach(o=>m.totals[o.inn]=tot(o.inn));
  const on=(i,t,target)=>set(ov.length?"in progress":"next up",{batting:t,innings:i,over:reg(i).length+1,target:target==null?null:target});
  if(reg(1).length<N)return on(1,m.first);
  const t1=tot(1),t2=tot(2);
  if(reg(2).length<N&&t2<=t1)return on(2,m.second,t1+1);
  if(t1!==t2)return t2>t1?set("complete",{winner:m.second,margin:`chasing ${t1+1} with ${N-reg(2).length} over(s) to spare`}):set("complete",{winner:m.first,margin:`by ${t1-t2} runs`});
  for(let k=3;;k+=2){                       // super overs: the side batting second bats first
    if(!inn(k).length)return on(k,m.second);
    if(!inn(k+1).length)return on(k+1,m.first,tot(k)+1);
    if(tot(k)!==tot(k+1))return set("complete",{winner:tot(k)>tot(k+1)?m.second:m.first,margin:"in the super over"});
  }
}
const squad=(D,tour,t)=>D.squads[tour+"|"+t]||D.squads["all|"+t]||null;
function order(D,m){
  const sq=squad(D,m.tour,m.batting);let l=sq?sq.slice():[...new Set(D.overs.filter(o=>o.team===m.batting).map(o=>o.player))].filter(p=>D.players.find(x=>x.name===p).team===m.batting);
  l=m.nb?l.slice(0,m.nb):sq?l:l.slice(0,2);
  if(!sq&&l.length<(m.nb||2))l=[];
  return l.slice(0,m.overs);
}
/* everything that follows from the overs */
function compute(D){
  const by={};D.overs.forEach(o=>(by[o.match]=by[o.match]||[]).push(o));
  D.overs.forEach(o=>o.dropped=false);
  for(const k in by)by[k].filter(o=>o.replay).forEach(r=>{const g=by[k].filter(o=>o.inn===r.inn&&!o.replay)[r.replay-1];(r.runs>g.runs?g:r).dropped=true;});
  const was=new Map(D.players.map(p=>[p.name,p])),P=new Map();
  D.overs.forEach(o=>{if(!P.has(o.player))P.set(o.player,{name:o.player,team:o.team,r:1500,path:[]});});
  for(const k in D.squads){const [t,tm]=k.split("|");if(t==="all")D.squads[k].forEach(p=>{if(P.has(p))P.get(p).team=tm;});}
  D.overs.filter(o=>!o.dropped).forEach(o=>{const p=P.get(o.player),x=1/(1+10**((1500-p.r)/400));p.r+=24*(Math.min(Math.max(o.runs/12,0),1)-x);p.path.push(Math.round(p.r));});
  D.players=[...P.values()].map(p=>({name:p.name,team:p.team,rating:Math.round(p.r),path:p.path}));
  D.fixtures.forEach(m=>state(D,m));
  const E={};D.teams.forEach(t=>{E[t.id]=t.base;t.path=[];});
  const lastOf=m=>Math.max(...by[m.id].map(o=>o.id));
  D.fixtures.filter(m=>m.status==="complete").sort((x,y)=>lastOf(x)-lastOf(y)).forEach(m=>{
    const a=m.first,b=m.second,d=m.k*((m.winner===a?1:0)-1/(1+10**((E[b]-E[a])/400)));E[a]+=d;E[b]-=d;
    D.teams.forEach(t=>{if(t.id===a||t.id===b)t.path.push(Math.round(E[t.id]));});m.elo=[a,Math.round(d),b,Math.round(-d)];});
  D.teams.forEach(t=>t.elo=Math.round(E[t.id]));
  for(const t in D.info){const f=D.info[t];f.tables.forEach(g=>g.rows=standings(D,t,g.name).map(({team,p,w,l,pts,nrr})=>({team,p,w,l,pts,nrr})));
    if(f.kind==="tour")f.series=[...series(D,t)];f.champion=champion(D,t);}
  const nx=D.fixtures.filter(m=>m.status==="next up"),c=D.fixtures.find(m=>m.status==="in progress")||nx.find(m=>m.tour==="EXH")||nx[0];
  D.current=c?c.id:null;
  if(c){if(!c.tossed)toss(D,c,E);const o=order(D,c),done=D.overs.filter(x=>x.match===c.id&&x.team===c.batting&&!x.dropped).length;
    if(o.length)c.next=o[Math.min(Math.floor(done*o.length/c.overs),o.length-1)];}
  return D;
}
/* a fair toss for who bats, an Elo-weighted one for the replay. Seeded, so every device tosses the same way. */
function toss(D,m,E){
  let h=2166136261;for(const ch of m.id+"|"+D.overs.length)h=Math.imul(h^ch.charCodeAt(0),16777619);
  const rnd=()=>{h=h+0x6D2B79F5|0;let t=Math.imul(h^h>>>15,1|h);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  const first=rnd()<.5?m.a:m.b,bias=m.rp===false?"none":rnd()<1/(1+10**((E[m.b]-E[m.a])/400))?m.a:m.b;
  setToss(m,[first,bias]);m.batting=m.first;
}
function setToss(m,[first,bias]){m.first=first;m.second=first===m.a?m.b:m.a;m.bias=bias;m.tossed=true;m.appToss=[first,bias];}

/* who may bat for a side: his squad, or anyone who isn't already playing for another side */
function sideOf(D,m,player){
  const o=m.tour!=="EXH"&&D.overs.find(o=>o.player===player&&fx(D,o.match).tour===m.tour);if(o)return o.team;
  const p=D.players.find(p=>p.name===player),T=D.info[m.tour].teams;
  return p&&(T.length?T:[m.a,m.b]).includes(p.team)?p.team:null;
}
function mayBat(D,m,player){const sq=squad(D,m.tour,m.batting);if(sq)return sq.includes(player);const s=sideOf(D,m,player);return !s||s===m.batting;}
const batters=(D,m)=>squad(D,m.tour,m.batting)||D.players.filter(p=>p.team===m.batting&&mayBat(D,m,p.name)||sideOf(D,m,p.name)===m.batting).map(p=>p.name);
function canReplay(D,m){return m.innings<=2&&m.batting===m.bias&&m.over>1&&!D.overs.some(o=>o.match===m.id&&o.replay&&o.team===m.batting);}

/* play one over; returns what's wrong, or "" */
function place(D,o){
  const m=fx(D,D.current);
  if(!m)return "no match is on";
  if(o.match!==m.id)return `it was for ${o.match}, but ${m.id} is on`;
  if(o.toss&&!D.overs.some(x=>x.match===m.id)&&[m.a,m.b].includes(o.toss[0])){setToss(m,o.toss);m.batting=m.first;}
  if(!mayBat(D,m,o.player))return `${o.player} can't bat for ${m.batting}`;
  if(o.replay&&!canReplay(D,m))return "no replay is available";
  if(!D.cats[o.cat])return `unknown category ${o.cat}`;
  D.overs.push({id:D.overs.length+1,date:o.date,match:m.id,inn:m.innings,team:m.batting,player:o.player,cat:o.cat,topic:clean(o.topic),mode:o.cat==="leetcode"?"grind":"task",
    diff:"",mins:String(o.mins),runs:o.runs,replay:o.replay?String(m.over-1):"",dropped:false,design:"",balls:[],ga:o.ga});
  compute(D);return "";
}
/* the exported data plus every over entered in the app that it doesn't have yet */
function merge(raw,rows){
  const D=JSON.parse(JSON.stringify(raw)),have=new Set(D.overs.map(o=>o.ga).filter(Boolean)),ids=new Set(rows.map(r=>r.id));
  D.unplaced=[];let n=D.overs.length;
  while(D.overs.length&&D.overs[D.overs.length-1].ga&&!ids.has(D.overs[D.overs.length-1].ga))D.overs.pop();   // undone after it was read in
  const L=rows.map(r=>[r,parse(r)]).filter(x=>x[1]&&!have.has(x[0].id)).sort((x,y)=>x[0].logged_at<y[0].logged_at?-1:x[0].logged_at>y[0].logged_at?1:x[0].id<y[0].id?-1:1);
  const cur=fx(D,D.current);
  if(L.length||D.overs.length!==n||(cur&&!cur.tossed))compute(D);
  for(const [,o] of L){const why=place(D,o);if(why)D.unplaced.push({...o,why});}
  return D;
}
const api={merge,compute,place,parse,noteOf,batters,mayBat,canReplay,standings,hours:m=>Math.max(1,Math.floor(m/15+.5))/4};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.CricketLive=api;
})(typeof window!=="undefined"?window:globalThis);
