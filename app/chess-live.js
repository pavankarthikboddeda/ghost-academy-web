/* Chess, the rules: turns her entries and data/chess.js into games, tables and ratings. No page code here.
   A piece of work is one player's session in a game, scored by accuracy (0-100). It is stored as a Ghost Academy
   entry with an id "gs..." whose note ends in a tag: [game minutes w|b] or, for a casual game, [game minutes w|b White/Black]. */
"use strict";
(function(root){
const TAG=/^Chess: (.+?) (\d{1,3})% · (.*) \[(\S+) (\d+)m ([wb])(?: ([^/\]]+)\/([^/\]]+))?\]$/;
const clean=s=>String(s||"").replace(/[\[\]]/g,"").replace(/\s+/g," ").trim();
const noteOf=o=>`Chess: ${o.player} ${o.acc}% · ${clean(o.topic)} [${o.game} ${o.mins}m ${o.side}${o.casual?` ${o.casual[0]}/${o.casual[1]}`:""}]`;
function parse(row){
  const x=/^gs/.test(row.id||"")&&!row.todo&&!row.gone&&TAG.exec(row.note||"");
  return x&&+x[2]<=100?{ga:row.id,date:row.date,at:String(row.logged_at||""),cat:row.category||"Others",player:x[1],acc:+x[2],topic:x[3],game:x[4],mins:+x[5],side:x[6],casual:x[7]?[x[7],x[8]]:null}:null;
}
const hours=m=>Math.round(m/60*100)/100;
const control=m=>m>=60?"Classical":m>10?"Rapid":"Blitz";
const K=20,mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,r1=x=>Math.round(x*10)/10;
const expected=(a,b)=>1/(1+Math.pow(10,(b-a)/400));

function build(data,rows){
  const D={within:data.within==null?5:+data.within,players:new Map(),tours:[],games:[],extra:[]},by=new Map();
  const add=(name,elo,about)=>{const p={name,start:elo,elo,about:about||"",peak:elo,hist:[{elo}]};D.players.set(name,p);return p;};
  data.players.forEach(p=>add(...p));
  for(const t of data.tours||[]){
    D.tours.push(t);
    for(const [id,stage,w,b,n] of t.games){const g={id,tour:t.id,stage,refW:w,refB:b,n:Math.max(1,n||t.sessions||1),ko:t.kind==="knockout",s:[]};D.games.push(g);by.set(id,g);}
  }
  const S=rows.map(parse).filter(Boolean).sort((a,b)=>a.at.localeCompare(b.at)||a.ga.localeCompare(b.ga));
  settle(D);
  for(const s of S){
    let g=by.get(s.game);
    if(!g&&s.casual){g={id:s.game,tour:null,stage:"Casual",refW:s.casual[0],refB:s.casual[1],n:1,ko:false,s:[]};D.games.push(g);by.set(g.id,g);s.casual.forEach(p=>D.players.has(p)||add(p,1800));settle(D);}
    if(!g||g.done||s.player!==(s.side==="w"?g.white:g.black)){D.extra.push(s);continue;}
    g.s.push(s);state(D,g);
    if(g.done){rate(D,g);settle(D);}
  }
  D.sessions=S;D.by=by;
  D.live=D.games.filter(g=>g.white&&g.black&&!g.done);
  /* the game to show first: the one she was last playing, else the next one ready */
  D.current=D.live.filter(g=>g.s.length).sort((a,b)=>b.s[b.s.length-1].at.localeCompare(a.s[a.s.length-1].at))[0]||D.live[0]||null;
  D.tours.forEach(t=>{t.champion=champion(D,t);});
  return D;
}
/* names for W:, L: and T: once they are known */
function settle(D){
  for(const g of D.games){g.white=g.white||name(D,g.refW,g.tour);g.black=g.black||name(D,g.refB,g.tour);if(!g.side)state(D,g);}
}
function name(D,ref,tour){
  const m=/^([WLT]):(.+)$/.exec(ref);if(!m)return ref;
  if(m[1]==="T"){const [stage,pos]=m[2].split(":"),gs=D.games.filter(g=>g.tour===tour&&g.stage===stage);return gs.length&&gs.every(g=>g.done)?(table(D,tour,stage)[pos-1]||{}).name||null:null;}
  const g=D.games.find(g=>g.id===m[2]);if(!g||!g.winner)return null;return m[1]==="W"?g.winner:g.winner===g.white?g.black:g.white;
}
const coin=t=>{let h=2166136261;for(const c of t)h=Math.imul(h^c.charCodeAt(0),16777619);h^=h>>>15;h=Math.imul(h,2246822507);h^=h>>>13;return (h>>>0)%2===0;};
/* where a game stands. White plays first, then they alternate. */
function state(D,g){
  const w=g.s.filter(x=>x.side==="w"),b=g.s.filter(x=>x.side==="b"),n=g.n;
  g.w=w.length?r1(mean(w.slice(0,n).map(x=>x.acc))):null;g.b=b.length?r1(mean(b.slice(0,n).map(x=>x.acc))):null;
  g.side=w.length<=b.length?"w":"b";g.done=false;g.winner=null;g.res=null;g.toss=false;
  if(w.length<n||b.length<n)return;
  const d=g.w-g.b;g.res=Math.abs(d)<=D.within+1e-9?.5:d>0?1:0;            // from White's side
  if(g.res!==.5){g.done=true;g.winner=g.res?g.white:g.black;return;}
  if(!g.ko){g.done=true;return;}
  /* a drawn knockout game goes to a toss. The coin is fixed by White's turn, so every device sees the same side and undoing Black's turn can't flip it. */
  g.done=g.toss=true;g.winner=coin(g.id+w[n-1].ga)?g.white:g.black;
}
function rate(D,g){                                                        // a game won on the toss counts as a draw for ratings
  const p=D.players.get(g.white),q=D.players.get(g.black),x=K*(g.res-expected(p.elo,q.elo)),last=g.s[g.s.length-1];
  g.elo=[Math.round(p.elo),Math.round(q.elo)];g.change=[r1(x),r1(-x)];g.date=last.date;g.at=last.at+last.ga;
  [[p,x],[q,-x]].forEach(([a,d])=>{a.elo+=d;a.peak=Math.max(a.peak,a.elo);a.hist.push({elo:a.elo,game:g.id,date:g.date});});
}
function table(D,tour,stage){
  const R=new Map(),gs=D.games.filter(g=>g.tour===tour&&(!stage||g.stage===stage)&&g.white&&g.black),row=n=>{if(!R.has(n))R.set(n,{name:n,p:0,w:0,d:0,l:0,pts:0,acc:[],beat:{}});return R.get(n);};
  for(const g of gs){const a=row(g.white),b=row(g.black);if(!g.done)continue;
    for(const [x,y,s,c] of [[a,b,g.res,g.w],[b,a,1-g.res,g.b]]){x.p++;x.pts+=s;x.acc.push(c);x[s===1?"w":s?"d":"l"]++;x.beat[y.name]=(x.beat[y.name]||0)+s;}}
  const L=[...R.values()];L.forEach(r=>{r.avg=r1(mean(r.acc));r.h2h=L.filter(o=>o!==r&&o.pts===r.pts).reduce((t,o)=>t+(r.beat[o.name]||0),0);});
  return L.sort((a,b)=>b.pts-a.pts||b.h2h-a.h2h||b.w-a.w||b.avg-a.avg||a.name.localeCompare(b.name));
}
function champion(D,t){
  const gs=D.games.filter(g=>g.tour===t.id);if(!gs.length||gs.some(g=>!g.done))return null;
  if(t.kind==="knockout")return gs[gs.length-1].winner;
  const L=table(D,t.id);return t.kind==="match"&&L.length>1&&L[0].pts===L[1].pts?"Drawn":L[0].name;
}
/* everything about one player */
function career(D,name){
  const p=D.players.get(name),gs=D.games.filter(g=>g.done&&(g.white===name||g.black===name)).sort((a,b)=>a.at.localeCompare(b.at)),ss=D.games.flatMap(g=>g.s).filter(s=>s.player===name);
  const r={name,about:p.about,elo:Math.round(p.elo),peak:Math.round(p.peak),up:r1(p.elo-p.start),hist:p.hist.map(h=>Math.round(h.elo)),games:gs.length,w:0,d:0,l:0,white:[0,0],black:[0,0],form:"",list:gs.slice().reverse()};
  for(const g of gs){const wh=g.white===name,s=wh?g.res:1-g.res,c=wh?r.white:r.black;r[s===1?"w":s?"d":"l"]++;c[0]+=s;c[1]++;r.form+=s===1?"W":s?"D":"L";}
  r.form=r.form.slice(-5);r.acc=ss.length?r1(mean(ss.map(s=>s.acc))):null;r.best=ss.length?Math.max(...ss.map(s=>s.acc)):null;r.sessions=ss.length;
  const c={};ss.forEach(s=>(c[s.cat]=c[s.cat]||[]).push(s.acc));
  r.work=Object.entries(c).map(([cat,a])=>({cat,n:a.length,acc:r1(mean(a))})).sort((a,b)=>b.acc-a.acc||b.n-a.n);
  return r;
}
const ranking=D=>[...D.players.values()].sort((a,b)=>b.elo-a.elo||b.start-a.start);
function headToHead(D,a,b){let x=0,y=0;for(const g of D.games)if(g.done&&((g.white===a&&g.black===b)||(g.white===b&&g.black===a))){const s=g.white===a?g.res:1-g.res;x+=s;y+=1-s;}return [x,y];}
const casualId=D=>"c"+(Math.max(0,...D.games.filter(g=>!g.tour).map(g=>+g.id.slice(1)||0))+1);

/* ---- a small board: plays through a recorded game, checking every move is legal ---- */
const START="rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR";      // a8 first
const isW=c=>c>="A"&&c<="Z",sq=s=>(8-+s[1])*8+"abcdefgh".indexOf(s[0]);
function attacks(B,f,t){
  const c=B[f],k=c.toUpperCase(),dx=(t%8)-(f%8),dy=(t>>3)-(f>>3),ax=Math.abs(dx),ay=Math.abs(dy);if(f===t)return false;
  if(k==="N")return ax*ay===2;if(k==="K")return ax<2&&ay<2;if(k==="P")return ax===1&&dy===(isW(c)?-1:1);
  if(!((k!=="B"&&(!dx||!dy))||(k!=="R"&&ax===ay)))return false;
  const s=Math.sign(dx)+8*Math.sign(dy);for(let i=f+s;i!==t;i+=s)if(B[i]!==".")return false;return true;
}
const inCheck=(B,w)=>{const k=B.indexOf(w?"K":"k");return B.some((c,i)=>c!=="."&&isW(c)!==w&&attacks(B,i,k));};
function moveSan(P,san){
  const B=P.b.slice(),w=P.w,s=san.replace(/[+#]/g,""),put=(f,t,c)=>{B[t]=c||B[f];B[f]=".";};let from,to;
  if(/^O-O/.test(s)){const r=w?56:0,long=s==="O-O-O";from=r+4;to=long?r+2:r+6;if(B[from]!==(w?"K":"k")||B[long?r:r+7]!==(w?"R":"r"))throw new Error("castling "+san);put(from,to);put(long?r:r+7,long?r+3:r+5);}
  else{
    const m=/^([NBRQK]?)([a-h]?)([1-8]?)(x?)([a-h][1-8])(?:=([NBRQ]))?$/.exec(s);if(!m)throw new Error("can't read "+san);
    const kind=m[1]||"P";to=sq(m[5]);const ep=kind==="P"&&!!m[4]&&B[to]===".";if(!!m[4]!==(B[to]!=="."||ep)||(ep&&to!==P.ep))throw new Error("capture "+san);
    const can=[];B.forEach((c,f)=>{if(c===(w?kind:kind.toLowerCase())&&(!m[2]||"abcdefgh"[f%8]===m[2])&&(!m[3]||8-(f>>3)===+m[3])){
      const d=w?-8:8;let ok=kind!=="P"||m[4]?attacks(B,f,to):f+d===to||(f+2*d===to&&(f>>3)===(w?6:1)&&B[f+d]===".");
      if(ok){const T=B.slice();T[to]=T[f];T[f]=".";if(ep)T[to+(w?8:-8)]=".";ok=!inCheck(T,w);}
      if(ok)can.push(f);}});
    if(can.length!==1)throw new Error(can.length+" pieces can play "+san);
    from=can[0];if(ep)B[to+(w?8:-8)]=".";put(from,to,m[6]?(w?m[6]:m[6].toLowerCase()):null);
  }
  if(inCheck(B,w))throw new Error("illegal "+san);if(/[+#]/.test(san)!==inCheck(B,!w))throw new Error("check sign on "+san);
  return {b:B,w:!w,from,to,san,ep:B[to].toUpperCase()==="P"&&Math.abs(to-from)===16?(to+from)/2:-1};
}
/* famous games, shown a little further with every session: [name, moves, result from White's side] */
const FAMOUS=[
 ["Morphy’s Opera Game, Paris 1858","e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#",1],
 ["The Immortal Game, London 1851","e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5 Nd5 Qxb2 Bd6 Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8 Qf6+ Nxf6 Be7#",1],
 ["The Evergreen Game, Berlin 1852","e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#",1],
 ["Fischer’s Game of the Century, New York 1956","Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5 Qb3 dxc4 Qxc4 c6 e4 Nbd7 Rd1 Nb6 Qc5 Bg4 Bg5 Na4 Qa3 Nxc3 bxc3 Nxe4 Bxe7 Qb6 Bc4 Nxc3 Bc5 Rfe8+ Kf1 Be6 Bxb6 Bxc4+ Kg1 Ne2+ Kf1 Nxd4+ Kg1 Ne2+ Kf1 Nc3+ Kg1 axb6 Qb4 Ra4 Qxb6 Nxd1 h3 Rxa2 Kh2 Nxf2 Re1 Rxe1 Qd8+ Bf8 Nxe1 Bd5 Nf3 Ne4 Qb8 b5 h4 h5 Ne5 Kg7 Kg1 Bc5+ Kf1 Ng3+ Ke1 Bb4+ Kd1 Bb3+ Kc1 Ne2+ Kb1 Nc3+ Kc1 Rc2#",0],
 ["Kasparov’s Immortal, Wijk aan Zee 1999","e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 c6 f3 b5 Nge2 Nbd7 Bh6 Bxh6 Qxh6 Bb7 a3 e5 O-O-O Qe7 Kb1 a6 Nc1 O-O-O Nb3 exd4 Rxd4 c5 Rd1 Nb6 g3 Kb8 Na5 Ba8 Bh3 d5 Qf4+ Ka7 Rhe1 d4 Nd5 Nbxd5 exd5 Qd6 Rxd4 cxd4 Re7+ Kb6 Qxd4+ Kxa5 b4+ Ka4 Qc3 Qxd5 Ra7 Bb7 Rxb7 Qc4 Qxf6 Kxa3 Qxa6+ Kxb4 c3+ Kxc3 Qa1+ Kd2 Qb2+ Kd1 Bf1 Rd2 Rd7 Rxd7 Bxc4 bxc4 Qxh8 Rd3 Qa8 c3 Qa4+ Ke1 f4 f5 Kc1 Rd2 Qa7",1],
 ["Rubinstein’s Immortal, Łódź 1907","d4 d5 Nf3 e6 e3 c5 c4 Nc6 Nc3 Nf6 dxc5 Bxc5 a3 a6 b4 Bd6 Bb2 O-O Qd2 Qe7 Bd3 dxc4 Bxc4 b5 Bd3 Rd8 Qe2 Bb7 O-O Ne5 Nxe5 Bxe5 f4 Bc7 e4 Rac8 e5 Bb6+ Kh1 Ng4 Be4 Qh4 g3 Rxc3 gxh4 Rd2 Qxd2 Bxe4+ Qg2 Rh3",0],
 ["The Immortal Draw, Vienna 1872","e4 e5 Nc3 Bc5 Na4 Bxf2+ Kxf2 Qh4+ Ke3 Qf4+ Kd3 d5 Kc3 Qxe4 Kb3 Na6 a3 Qxa4+ Kxa4 Nc5+ Kb4 a5+ Kxc5 Ne7 Bb5+ Kd8 Bc6 b6+ Kb5 Nxc6 Kxc6 Bb7+ Kb5 Ba6+ Kc6 Bb7+",.5],
];
const POS=[];
function positions(i){if(!POS[i]){const L=[{b:[...START],w:true,from:-1,to:-1,san:"",ep:-1}];FAMOUS[i][1].split(" ").forEach(s=>L.push(moveSan(L[L.length-1],s)));POS[i]=L;}return POS[i];}
/* which famous game goes with which game: in turn, so a new one comes up each time. A finished game shows one that ended the same way. */
function famousFor(D,g){
  const n=g.tour?D.games.filter(x=>x.tour).indexOf(g):+g.id.slice(1)+1,i=n%FAMOUS.length;
  if(!g.done||FAMOUS[i][2]===g.res)return i;const same=FAMOUS.map((f,k)=>k).filter(k=>FAMOUS[k][2]===g.res);return same[n%same.length];
}

const api={coin,build,parse,noteOf,hours,control,expected,table,career,ranking,headToHead,casualId,positions,famousFor,FAMOUS,inCheck};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ChessLive=api;
})(typeof window!=="undefined"?window:globalThis);
