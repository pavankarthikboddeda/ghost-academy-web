/* The music box on the EA Sports 07 tab, after the "EA Trax" box in the game's menus.
   Songs come from two places:
     1. ghost-academy/music/ on the Mac: any audio files you own. They play in full. The
        folder is not in git, so nothing in it is ever pushed or published.
     On a phone: files added with "Add songs". They are kept on that phone only (IndexedDB) and never uploaded.
     2. for songs from the game that aren't in the folder, Apple's own 30-second preview,
        streamed from Apple's store and never saved. */
"use strict";
(function(){
const P="https://audio-ssl.itunes.apple.com/itunes-assets/",M="https://music.apple.com/in/album/";
const SONGS=[
  ["The Cycle","Trap 6","The Cycle","AudioPreview211/v4/89/dd/de/89ddde36-5e08-f5aa-50c4-3f1444d4868d/mzaf_9865029978456237416.plus.aac.p.m4a","the-cycle/1745917215?i=1745917459"],
  ["Long White Cross","Pluto","Pipeline Under the Ocean","AudioPreview221/v4/d9/e6/43/d9e643b5-d5cf-1fab-afbf-839bfdc83d0c/mzaf_14875968831332597686.plus.aac.p.m4a","long-white-cross/1774420060?i=1774420411"],
  ["Problems","Push to Talk","Push to Talk","AudioPreview112/v4/73/d2/1a/73d21ab7-d238-1c22-69e4-bc46663e8ea8/mzaf_14623359005125206092.plus.aac.p.m4a","problems/1648195236?i=1648195656"],
  ["Walls","Now It's Overhead","Dark Light Daybreak","AudioPreview211/v4/43/7b/9a/437b9a66-ec82-effb-4f80-be46a9da496c/mzaf_15194520958572176759.plus.aac.p.m4a","walls-2026-remaster/177993475?i=177995290"],
  ["Funky Fire","The Aggrolites","The Aggrolites","AudioPreview211/v4/2e/a0/4f/2ea04f7a-86d2-68f6-41b7-4b4a0c5a935d/mzaf_6266205689283055949.plus.aac.p.m4a","funky-fire/1485051231?i=1485051234"],
  ["Love Generation","Maximus Dan","Goodwill Messengers","AudioPreview115/v4/e0/05/9c/e0059c85-98d1-de73-d4bc-af33d1d01099/mzaf_9122028408535068799.plus.aac.p.m4a","love-generation/328233301?i=328233416"],
  ["Toura Toura","Cheb i Sabbah","The Nav Deep Remix","AudioPreview115/v4/27/ea/f3/27eaf38c-22c7-1cc0-9590-2c4db26521d4/mzaf_12305137936574618229.plus.aac.p.m4a","toura-toura-the-nav-deep-remix/215759286?i=215759294"],
].map(([title,artist,album,src,buy])=>({title,artist,album,src:P+src,buy:M+buy}));
const MAC=!!(window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.ga);
const plain=s=>s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
let held=false;                                      // an over is being played: no music until its timer is paused, stopped or saved
const seen=()=>MAC||document.visibilityState==="visible";      // the Mac app plays on behind other windows, like any music player; a phone or browser tab goes quiet
let quiet=false;                                     // an iPhone won't let a page set the volume, so there the music stops while the commentators speak
const here=()=>!held&&!quiet&&document.body.classList.contains("cricket")&&seen();
let on=MAC,list=SONGS.slice(),at=0,fails=0,waiting=false,scanned=false;
try{const v=localStorage.getItem("ga.trax");if(v)on=v==="on";}catch(e){}         // starts by itself on the Mac only
const au=new Audio();au.preload="none";au.volume=.45;const fixed=Math.abs(au.volume-.45)>.01;

const DB=!MAC&&!!window.indexedDB&&location.protocol!=="file:"||!!window.TRAXTEST;
const box=document.createElement("div");box.className="ck-trax";
box.innerHTML=`<button type="button" class="tx-mute"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path class="sp" d="M3 7.5h3L10.5 4v12L6 12.5H3z"/><path class="wv" d="M13 7.2a4 4 0 0 1 0 5.6M15.2 5a7 7 0 0 1 0 10"/><path class="x" d="M13 7.5l5 5M18 7.5l-5 5"/></svg></button>
  <button type="button" class="tx-song" title="Next song"><b></b><span></span><i>TRAX</i></button><a class="tx-buy" target="_blank" rel="noopener noreferrer">Full song</a><button type="button" class="tx-buy tx-add" hidden>Add songs</button><button type="button" class="tx-buy tx-del" hidden>Remove</button><input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac,.flac" multiple hidden>`;
const $=s=>box.querySelector(s);
function show(){
  const s=list[at];box.classList.toggle("off",!on);
  $(".tx-mute").title=on?"Mute music and commentary":"Play music and commentary";$(".tx-mute").setAttribute("aria-label",$(".tx-mute").title);$(".tx-mute").setAttribute("aria-pressed",String(!on));
  $("b").textContent=s.title;$("span").textContent=fails>=list.length?"Can't reach the music":held&&on?"Paused for the over":s.artist;
  $(".tx-buy").hidden=!s.buy||s.mine;if(s.buy)$(".tx-buy").href=s.buy;$(".tx-buy").title="This is Apple's 30-second preview";
  $(".tx-add").hidden=!DB;$(".tx-del").hidden=!s.key;
}
function play(){
  const gone=e=>{if(e&&e.name==="NotAllowedError")waiting=true;};
  const s=list[at];if(au.dataset.src!==s.src){au.dataset.src=s.src;au.src=s.src;}
  au.play().then(()=>{waiting=false;fails=0;show();}).catch(gone);     // blocked until the first click: try again then
}
function sync(){if(on&&here()&&fails<list.length)play();else au.pause();show();}
function next(){at=(at+1)%list.length;sync();}
au.onended=()=>{fails=0;next();};
au.onerror=()=>{if(!au.dataset.src)return;fails++;if(fails<list.length)next();else show();};
$(".tx-mute").onclick=()=>{on=!on;fails=0;try{localStorage.setItem("ga.trax",on?"on":"off");}catch(e){}if(window.CALL)on?CALL.woken():CALL.hush();sync();};
$(".tx-song").onclick=()=>{fails=0;if(!on)$(".tx-mute").onclick();else next();};
for(const t of ["pointerdown","touchend","click","keydown"])document.addEventListener(t,()=>{if(waiting&&on&&here())play();},true);
document.addEventListener("visibilitychange",sync);

/* your own files: named like the song, they replace its preview; anything else joins the list */
function mix(files){
  const now=list[at].title,own=files.map(f=>typeof f==="string"?{src:"../music/"+encodeURIComponent(f),name:f}:f).map(f=>({...f,name:f.name.replace(/\.[^.]+$/,"").replace(/^[\d\s.\-_]+(?=\D)/,"")}));
  const used=new Set(),L=SONGS.map(s=>{const o=own.find(o=>!used.has(o)&&(" "+plain(o.name)+" ").includes(" "+plain(s.title)+" "));if(!o)return s;used.add(o);return {...s,src:o.src,key:o.key,mine:true};});
  own.filter(o=>!used.has(o)).forEach(o=>{const [a,t]=o.name.split(" - ");L.push({title:t||a,artist:t?a:"",album:"",src:o.src,key:o.key,mine:true});});
  L.sort((x,y)=>(y.mine?1:0)-(x.mine?1:0));          // full songs first, then the previews
  list=L;at=Math.max(0,L.findIndex(s=>s.title===now));
}
/* songs added on this phone */
const store=(how,run)=>new Promise((ok,no)=>{const o=indexedDB.open("ga-songs",1);o.onupgradeneeded=()=>o.result.createObjectStore("songs",{autoIncrement:true});o.onerror=()=>no(o.error);
  o.onsuccess=()=>{const db=o.result,t=db.transaction("songs",how),s=t.objectStore("songs"),out=run(s);t.oncomplete=()=>{db.close();ok(out);};t.onerror=t.onabort=()=>{db.close();no(t.error);};};});
let urls=[];
async function mine(){
  const L=[];await store("readonly",s=>{s.openCursor().onsuccess=e=>{const c=e.target.result;if(c){L.push({key:c.key,name:c.value.name,blob:c.value.blob});c.continue();}};});
  const old=urls;urls=[];mix(L.map(x=>{const src=URL.createObjectURL(x.blob);urls.push(src);return {key:x.key,name:x.name,src};}));
  setTimeout(()=>old.forEach(u=>URL.revokeObjectURL(u)),1000);
}
async function add(files){
  if(!files.length)return;
  try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();      // ask the phone not to clear them
    const had=new Set(list.filter(s=>s.key).map(s=>s.key));await store("readwrite",s=>files.forEach(f=>s.add({name:f.name,blob:f})));await mine();
    const i=list.findIndex(s=>s.key&&!had.has(s.key));if(i>=0)at=i;fails=0;on=true;try{localStorage.setItem("ga.trax","on");}catch(e){}sync();}
  catch(e){show();$("span").textContent="Couldn't save it on this phone";}
}
$(".tx-add").onclick=()=>$("input").click();
$("input").onchange=()=>{const f=[...$("input").files];$("input").value="";add(f);};
$(".tx-del").onclick=async()=>{const s=list[at];if(!s.key||!confirm(`Remove "${s.title}" from this phone?`))return;au.pause();await store("readwrite",d=>{d.delete(s.key);});await mine();sync();};
let loaded=false;
async function open(){               // the tab was opened
  if(MAC){try{const r=await window.webkit.messageHandlers.ga.postMessage({op:"music"});mix((r&&r.files)||[]);}catch(e){}}
  else if(DB&&!loaded){loaded=true;try{await mine();}catch(e){}}
  sync();
}
window.TRAX={voice:()=>on,seen,duck:y=>{if(fixed){if(quiet!==y){quiet=y;sync();}}else au.volume=y?.12:.45;},hold:y=>{if(y!==held){held=y;sync();}},open,sync,add,mount:foot=>{if(foot)foot.prepend(box);show();},mix,state:()=>({on,at,list,waiting,fails,src:au.dataset.src,paused:au.paused,time:au.currentTime})};
})();
