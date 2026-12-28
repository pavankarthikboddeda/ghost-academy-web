/* The commentary box for the EA Sports 07 tab.
   LINES is the script: every line has a fixed id (its situation + its place in the list), and voice/clips/<id>.m4a is the
   recording of it. So only ever ADD lines at the end of a list; to drop one, replace it with "".
   A call is built from up to three clips: a name or number, then a line. With no recordings the words still show. */
"use strict";
(function(root){
const LINES={
  /* landing on the page */
  open:["Good evening, and welcome to the Gamify Cup!","The floodlights are on, and this crowd is ready.","What a night for cricket. Let's get straight to the middle.","Full house tonight. You can feel the noise from up here.","Welcome back to the commentary box. We have a game on our hands!","The players are out, and the stage is set.","Here we go again. Settle in, this one's going to be good.","It's a beautiful surface, and somebody is about to enjoy it."],
  openClose:["This match is on a knife edge!","One over left. One! Don't you dare look away.","It all comes down to the last over!","Nobody in this ground is sitting down.","You could not write a finish like this!","Hold on to your hats, this is going to the wire."],
  openAway:["Welcome back! The crowd never left.","The covers are off, and we are ready to resume!","Right where we left it. The game is still alive!","They've kept the lights on for you.","After a break in play, here comes the good part."],
  openIdle:["The ground is quiet tonight. Something big is coming.","No match on today, but the pitch is being rolled.","The trophy is polished. All we need now is a fixture."],
  openFinal:["It's the final! This is what they all came for.","Two teams, one trophy, and one very loud crowd."],
  /* an over starts */
  match:["And we are under way!","Brand new match. The score says nothing, and anything can happen.","The openers are out there. Here comes the first over!","New ball, green pitch, big crowd. Let's play!"],
  chase:["The chase is on!","They know exactly what they need. Now go and get it.","Second innings. The target's on the board!","Out come the batters, and the crowd is already singing.","Let's see if they've got the nerve for this."],
  start:["Takes guard. Looks around the field. Ready.","In comes the bowler!","Big over coming up. I can feel it.","The field is up. There are gaps everywhere!","Eyes on the ball now. Here we go!","This is a good time to cash in.","Quiet in the ground. Here comes the run up.","Settle in, and play it on its merits.","A few big hits here would change everything.","Head still, bat down. Let's play!"],
  last:["Last over! It's now or never!","This is it. Six balls for the match!","Hearts are thumping all around this ground!","Somebody is about to be a hero!","Last roll of the dice. Go big!"],
  newbat:["A new batter comes to the crease!","Listen to that roar as the new batter walks out!","Fresh pair of hands. Let's see what we've got.","This is the one the crowd paid to see!"],
  replay:["They're going again! A second bite at it.","We'll have that over once more. Make it count!"],
  super:["It's a super over! Can you believe it?","One over to settle it all!"],
  /* an over ends */
  minus:["Oh dear. That's gone backwards!","Well, that is one to forget in a hurry.","They've actually lost runs. You don't see that often!"],
  poor:["Tight over. The bowler wins that one.","Couldn't get it away. It happens to the best of them.","Nothing on offer there at all.","Beaten all ends up! Shake it off, go again.","A quiet one, but still standing. That matters.","The bowler is smiling. That won't last."],
  fair:["Tidy over. Keeps the board ticking.","Nudged around nicely. Smart cricket.","Good honest runs, those.","Nothing flashy, but the job gets done.","That'll do. The platform's there now.","Busy at the crease, and the runs keep coming."],
  good:["Lovely batting! Right out of the middle.","That's a cracking over!","Racing away to the fence! Beautifully timed.","The bowler is looking for somewhere to hide.","Now we're cooking!","Pure class. You could watch that all day."],
  big:["Up it goes, and it's out of here!","That is huge! Into the second tier!","Carnage out there! Absolute carnage!","The captain has no idea where to put a fielder!","Bang! Bang! Bang! What an over!","They are dancing in the stands!","Take a bow! That was magnificent!"],
  huge:["I have never seen anything like it!","Call the police, there's been a robbery out there!","That ball is in the car park! It's in the next town!","One of the great overs! Remember where you were!"],
  best:["And that is a personal best!","Never batted better. That's a career best over!"],
  /* the innings and the match */
  close:["And that's the end of the innings!","The innings is done. Now then, is it enough?","They walk off to a big hand. That's a proper total.","Roller on, breathe out. We'll be back for the chase."],
  won:["They've done it! They have won it!","Game over! What a chase that was!","That's the winning hit! Listen to this place!","Home and dry! Now that was a statement!"],
  held:["They've held on! What a defence!","The chase falls short, and the celebrations begin!","Too many in the end. A fine win!"],
  tight:["By the skin of their teeth! Unbelievable!","You will not see a closer game this year!","My heart can't take this! What a finish!"],
  upset:["That is an upset! Nobody saw that coming!","The giants have fallen!"],
  tie:["It's a tie! We can't separate them!","Scores level! Clear the evening, we're going again!"],
  champs:["Champions! Lift that trophy high!","It's all over, and we have our champions!","Confetti, fireworks, the lot! What a tournament!"],
};
/* The big moments, talked over by the two of them: the caller and the expert take turns, caller first.
   Ids are duo-<situation>-<place><a|b|c>. The same rule as above: only add at the end, "" to drop one. */
const DUO={
  openClose:[["One over left, and I can't feel my hands.","You? Think of the poor batter!"],["What would you do from here?","Me? Hit it hard and pray!"],["Have you ever seen a finish set up like this?","Once. I didn't sleep for a week."]],
  openFinal:[["It's final night! How are the nerves?","Mine? Terrible. Theirs should be worse!"],["There's the trophy, shining away.","Don't look at it. Never look at it before the game!"]],
  chase:[["Can they chase this down?","On this pitch? I'd fancy it myself!"],["The target's up. What do they need?","A cool head, and one crazy over."]],
  last:[["Last over! What's going through that batter's mind?","Nothing, I hope. Just watch the ball!"],["This is what you play the game for!","This is what you lose your hair for!"],["All or nothing now!","I'll take all, thank you very much."]],
  super:[["A super over! Have you got plans tonight?","I had. I've just cancelled them!"],["One over each. Who blinks first?","Me. I haven't blinked since six o'clock."]],
  big:[["That's gone all the way!","Gone? It's got a passport stamp on it!"],["What an over! How do you bowl to that?","You don't. You fake an injury."],["Oh, that is a monster hit!","I felt that one from here!"],["They're tearing the bowling apart!","Somebody hide the scoreboard!"],["Right out of the screws!","Lovely sound, that. Play it again!"],["The crowd's gone wild!","So have I. Somebody hold my tea!"]],
  huge:[["I'm lost for words!","Twenty years I've waited for that!"],["Tell me you saw that!","I saw it. I still don't believe it!"],["Is that even legal?","It shouldn't be! Again, again!"],["That is outrageous batting!","Frame it. Put it in a museum!"]],
  best:[["That's a career best!","And did you see the smile? You can't coach that."],["Never batted better!","All those hours nobody saw. There they are."]],
  won:[["They've won it! They have won it!","I told you! Didn't I tell you?","You said they had no chance!"],["That's the game! What a chase!","Cool as you like. Ice in the veins!"],["Listen to that noise!","That's what winning sounds like, my friend."]],
  held:[["They've defended it!","Bowlers win you matches. Write that down!"],["It's all over. Too many to get!","They'll be dreaming about that chase tonight."]],
  tight:[["By a whisker! By a whisker!","I need a chair. And a doctor!"],["How close was that?","Any closer and we'd still be playing!"],["I've aged ten years!","It suits you!"]],
  upset:[["Did you see that coming?","No. And neither did anybody else, whatever they tell you!"],["The underdogs have done it!","That's why we love this game!"]],
  tie:[["It's a tie! It is a tie!","You're joking. Tell me you're joking!"],["Nothing between them! Now what?","Super over! Put the kettle on!"]],
  champs:[["Champions! They are the champions!","Remember where they started? Look at them now.","Lift it high! You've earned it!"],["It's all over! What a tournament!","I don't want to go home!","Then stay. We'll do it all again!"]],
};
/* how often the two of them take a moment, against a single line */
const CHAT={big:.6,openClose:.6,last:.6,chase:.4,best:.6,won:.8,held:.7,huge:.85,openFinal:.7,super:.7,tight:.9,upset:.9,tie:.9,champs:1};
const N=["Zero","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen"];
const range=(a,b,f)=>Object.fromEntries(Array.from({length:b-a+1},(_,i)=>[a+i,f(a+i)]));
/* the short pieces that go in front of a line */
const BITS={
  need:range(1,15,n=>`${N[n]} to win!`),
  runs:range(0,16,n=>n?`${N[n]} off the over!`:"Not a single run!"),
  name:Object.fromEntries("Ross Taylor,McCullum,Jayasuriya,Sangakkara,Hayden,Andrew Symonds,Shoaib Malik,Misbah,Ian Bell,Flintoff,Chris Gayle,Brian Lara,Graeme Smith,AB de Villiers,Sachin,Dravid,Dhoni,Sehwag,Yuvraj,Ganguly,Ponting,Gilchrist,Pietersen,Afridi,Inzamam,Jayawardene,Kallis,Sarwan,Vettori,Virat Kohli,Rohit Sharma".split(",").map(n=>[n,n+"!"])),
  team:{NZ:"New Zealand!",AUS:"Australia!",IND:"India!",ENG:"England!",PAK:"Pakistan!",SL:"Sri Lanka!",WI:"West Indies!",SA:"South Africa!"},
};
const slug=s=>String(s).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
/* every line there is, with who says it: "lead" or "expert" */
const duo=()=>Object.entries(DUO).flatMap(([k,l])=>l.flatMap((x,i)=>(x||[]).map((t,j)=>({id:`duo-${k}-${i+1}${"abc"[j]}`,text:t,who:j%2?"expert":"lead"}))));
const all=()=>[...Object.entries(LINES).flatMap(([k,l])=>l.map((t,i)=>({id:k+"-"+(i+1),text:t}))),...Object.entries(BITS).flatMap(([k,o])=>Object.entries(o).map(([n,t])=>({id:k+"-"+slug(n),text:t})))].filter(x=>x.text).map(x=>({...x,who:"lead"}));

/* what to say. Facts in, pieces out: [[kind,key] or situation, ...] */
function plan(ev,f){
  if(ev==="open"){
    if(!f.live)return ["openIdle"];
    if(f.need&&f.left===1)return ["openClose",["need",f.need]];
    if(f.away>=4)return ["openAway"];
    return [f.final&&f.fresh?"openFinal":"open"];
  }
  if(ev==="start"){
    if(f.superOver)return [["name",f.player],"super"];
    if(f.replay)return [["name",f.player],"replay"];
    if(f.over===1)return f.innings===1?["match"]:["chase",...(f.need<=15?[["need",f.need]]:[])];
    if(f.left===1&&f.need)return ["last",["need",f.need]];
    return [["name",f.player],f.newbat?"newbat":"start"];
  }
  if(ev==="end"){
    const r=f.runs,tier=r<0?"minus":r<4?"poor":r<7?"fair":r<10?"good":r<13?"big":"huge",out=[...(r<0?[]:[["runs",r]]),f.best&&r>=7?"best":tier];
    if(f.done){
      if(f.champion)return [...out,["team",f.winner],"champs"];
      return [...out,["team",f.winner],f.upset?"upset":f.margin&&f.margin<=3||f.superOver?"tight":f.chased?"won":"held"];
    }
    return f.tie?[...out,"tie"]:f.innEnd?[...out,"close"]:out;
  }
  return [];
}
const api={LINES,BITS,DUO,CHAT,all,duo,plan,slug};
if(typeof module!=="undefined"&&module.exports){module.exports=api;return;}

/* ---- the page side: pick, show, play ---- */
let have=new Set(),said=[],ids=[],seen={},line=0;const mouth=new Audio();mouth.preload="auto";
try{seen=JSON.parse(localStorage.getItem("ga.said"))||{};}catch(e){}
function deal(k,all){                // go through a list in a shuffled order before repeating any
  const L=all.map((t,i)=>t?i:-1).filter(i=>i>=0);let left=(seen[k]||[]).filter(i=>L.includes(i));
  if(!left.length){const was=seen["_"+k];left=L.slice();for(let i=left.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[left[i],left[j]]=[left[j],left[i]];}if(left.length>1&&left[left.length-1]===was)left.unshift(left.pop());}
  const i=left.pop();seen[k]=left;seen["_"+k]=i;return i;
}
const pick=k=>{const i=deal(k,LINES[k]);return {id:k+"-"+(i+1),text:LINES[k][i],who:"lead"};};
/* the two of them, if this moment is theirs and both voices are recorded (with no recordings at all, as words) */
function chat(k){
  if(!DUO[k]||Math.random()>=CHAT[k])return null;
  const g=deal("duo-"+k,DUO[k]),x=DUO[k][g].map((t,j)=>({id:`duo-${k}-${g+1}${"abc"[j]}`,text:t,who:j%2?"expert":"lead"}));
  return have.size&&!x.every(l=>have.has(l.id))?null:x;
}
function piece(p,talk){
  if(typeof p==="string")return talk&&chat(p)||pick(p);
  const [k,key]=p;if(key==null||key==="")return null;
  if(k==="name"){const short=String(key),full=Object.keys(BITS.name).find(n=>n===short||n.split(" ").pop()===short.split(" ").pop());return {id:"name-"+slug(full||short),text:short+"!"};}
  const t=BITS[k][key];return t?{id:k+"-"+slug(key),text:t}:k==="team"?{id:"team-"+slug(key),text:key+"!"}:k==="runs"?{id:"runs-"+key,text:key+" off the over!"}:null;
}
function hush(){line++;blocked=null;mouth.pause();if(root.TRAX)TRAX.duck(false);}
/* Off the Mac: a call's clips are fetched together before it starts, so there are no gaps, and are kept for next time. */
const FAR=location.protocol!=="file:";
async function fetchClip(id){
  const u="../voice/clips/"+id+".m4a";
  try{
    const shelf=root.caches?await caches.open("ga-voice-"+(root.VOICEV||"")):null;let r=shelf&&await shelf.match(u);
    if(!r){r=await fetch(u);if(!r.ok)return null;if(shelf)await shelf.put(u,r.clone());}
    return URL.createObjectURL(await r.blob());
  }catch(e){return null;}
}
/* A phone plays sound only once the page has been tapped: the first tap opens the way, and a call it blocked is spoken then. */
let free=!FAR,blocked=null;
const NOTHING="data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
function unlock(){
  if(free||!root.TRAX||!TRAX.voice()||!mouth.paused)return;
  mouth.onended=mouth.onerror=null;mouth.src=NOTHING;const go=()=>{free=true;const b=blocked;blocked=null;if(b)speak(b);};
  mouth.play().then(go).catch(e=>{if(e&&e.name!=="NotAllowedError")go();});
}
if(FAR)for(const t of ["touchend","click","keydown"])document.addEventListener(t,unlock);
async function speak(ids){
  const me=++line,q=ids.filter(id=>have.has(id));if(!q.length||!root.TRAX||!TRAX.voice())return;
  if(!free){blocked=ids;return;}
  const src={};if(FAR){await Promise.all(q.map(async id=>{src[id]=await fetchClip(id);}));if(me!==line)return;}
  const next=()=>{if(me!==line)return;if(FAR&&mouth.src.startsWith("blob:"))URL.revokeObjectURL(mouth.src);let id=q.shift();while(FAR&&id&&!src[id])id=q.shift();if(!id||!TRAX.seen()&&!root.CALLTEST){TRAX.duck(false);return;}
    mouth.src=FAR?src[id]:"../voice/clips/"+id+".m4a";mouth.play().catch(()=>{if(me===line)TRAX.duck(false);});};
  mouth.onended=next;mouth.onerror=next;TRAX.duck(true);next();
}
function call(ev,f){
  const p=plan(ev,f),top=p.map(x=>typeof x==="string").lastIndexOf(true);      // one conversation at most: about the biggest thing, which comes last
  const P=p.flatMap((x,i)=>piece(x,i===top)).filter(Boolean);if(!P.length)return said;
  try{localStorage.setItem("ga.said",JSON.stringify(seen));}catch(e){}
  said=[];for(const p of P){const w=p.who||"lead",l=said[said.length-1];if(l&&l.who===w)l.text+=" "+p.text;else said.push({who:w,text:p.text});}ids=P.map(p=>p.id);speak(ids);return said;
}
{const s=document.createElement("script");s.src="../voice/index.js";s.onload=()=>{have=new Set(root.VOICE||[]);s.remove();if(FAR&&root.caches)caches.keys().then(l=>l.forEach(k=>{if(k.startsWith("ga-voice-")&&k!=="ga-voice-"+(root.VOICEV||""))caches.delete(k);})).catch(()=>{});if(ids.length&&FAR)speak(ids);};s.onerror=()=>s.remove();document.head.appendChild(s);}   // no recordings: the words show on their own
root.CALL=Object.assign(api,{call,hush,woken:()=>{if(ids.length)speak(ids);},again:()=>speak(ids),text:()=>said,clear:()=>{said=[];},clips:()=>have.size});
})(typeof window!=="undefined"?window:globalThis);
