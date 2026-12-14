const _weatherOverlay=document.getElementById('weatherOverlay');
const _slowVignette=document.getElementById('slowVignette');
// Mirror of _slowVignette's 'on' class, kept next to the node it shadows.
// Only __npSetSlowVignette may write the class, for the same reason as the
// low-HP vignette above.
let __npSlowVignetteOn=null;
function __npSetSlowVignette(on){
  on=!!on;
  if(__npSlowVignetteOn===on)return;
  _slowVignette.classList.toggle('on',on);
  __npSlowVignetteOn=on;
}
let _prevWeather='';
const WEATHER_NAMES={clear:'WEATHER CLEAR',rain:'NEON RAIN',fog:'DENSE FOG',storm:'ION STORM',meteor:'METEOR STORM',snow:'SNOWFALL',blizzard:'BLIZZARD',thunderstorm:'THUNDERSTORM',acidrain:'ACID RAIN'};
function weatherColor(w){return w==='acidrain'?'#7bd13a':(w==='snow'||w==='blizzard'?'#bff7ff':(w==='thunderstorm'||w==='storm'?'#8dfcff':'#1fb6c9'));}
function weatherDamage(amount){if(!player||amount<=0)return;if(player.shield>0){const a=Math.min(player.shield,amount);player.shield-=a;amount-=a;}if(amount>0){player.hp-=amount;stats.dmgTaken+=amount;waveDmgTaken+=amount;__npNoteDamage('weather',amount);if(player.hp<=0)die();}}
function weatherLightningStrike(x,y){x=clamp(x,60,WORLD-60);y=clamp(y,60,WORLD-60);lightningFlash=Math.max(lightningFlash,0.75);flashScreen('#dff8ff',0.22,0.04);ring(x,y,'#8dfcff',10,145,22);burst(x,y,'#8dfcff',28,10,36);tracers.push({x1:x,y1:Math.max(0,y-700),a:PI/2,len:700,life:180,maxLife:180,col:'rgba(210,250,255,.95)',width:7});shake(11);SFX.rail();
  if(!player)return; // defensive null guard — skip damage logic without player
  if(dist2(player.x,player.y,x,y)<115*115&&player.iframe<=0)damagePlayer(16,'lightning');
  for(const e of enemies){if(!e||e.dead||e.hp<=0||(e.dive&&e.under))continue;if(dist2(e.x,e.y,x,y)<150*150){hurtEnemy(e,player.dmg*1.6,0,0,false);if(e.dead||e.hp<=0)killEnemy(e);}}}
function updateWeather(dt){
  weatherTimer-=dt*16.67;if(lightningFlash>0)lightningFlash=Math.max(0,lightningFlash-dt*0.06);
  if(selectedAdventureMap==='sahara'){
    weather='sandstorm';
    weatherTimer=Infinity;
    if(weather!==_prevWeather){_prevWeather=weather;_weatherOverlay.className='';_weatherOverlay.classList.add('sandstorm');if(player)setPhase();}
    if(player&&state==='playing'){player.x=clamp(player.x-dt*1.2,player.r,WORLD-player.r);}
    return;
  }
  if(weatherTimer<=0){
    const r=Math.random();
    if(r<0.22)weather='clear';
    else if(r<0.38)weather='rain';
    else if(r<0.50)weather='fog';
    else if(r<0.62)weather='snow';
    else if(r<0.73)weather='storm';
    else if(r<0.82)weather='thunderstorm';
    else if(r<0.90)weather='blizzard';
    else if(r<0.96)weather='acidrain';
    else weather='meteor';
    weatherTimer=rand(22000,52000);
  }
  if(weather!==_prevWeather){_prevWeather=weather;_weatherOverlay.className='';
    if(['rain','storm','thunderstorm','acidrain','snow','blizzard','fog'].includes(weather))_weatherOverlay.classList.add(weather);
    if(state==='playing'&&weather!=='clear')showBanner(TT(WEATHER_NAMES[weather]||'ANOMALY'),weatherColor(weather));if(player)setPhase();}
  if(player&&weather==='thunderstorm'&&Math.random()<0.0022*dt){const a=rand(0,TAU),r=rand(80,460);weatherLightningStrike(player.x+cos(a)*r,player.y+sin(a)*r);} 
  // P-HIGH-2 FIX: use getParticle() pool instead of pushing a new object literal each tick.
  if(player&&weather==='acidrain'&&state==='playing'){weatherDamage(0.012*dt);if(Math.random()<0.02*dt&&particles.length<capP()){const p=getParticle();p.x=player.x+rand(-18,18);p.y=player.y-rand(6,28);p.vx=rand(-.4,.4);p.vy=rand(.2,1);p.life=18;p.maxLife=18;p.color='#7bd13a';p.r=2;p.spark=true;particles.push(p);}}
}

/* ===== RANDOM WAVE EVENTS ===== */
let eventType='none',eventTimer=0,eventCooldown=25000;
const EVENT_NAMES={meteor:'METEOR STORM',loot:'LOOT RUSH',frenzy:'FRENZY WAVE',dark:'DARK ZONE',elite:'ELITE SURGE'};
function startEvent(type){eventType=type;eventTimer=rand(16000,24000);showBanner(TT(EVENT_NAMES[type]||'ANOMALY'),'#ffd000');flashScreen(type==='dark'?'#100020':'#ffd000',0.12,0.02);if(type==='dark')weather='fog';if(type==='elite')eliteChance=Math.min(0.38,eliteChance+0.12);}
function spawnMeteor(x,y,hostile=true){if(hazards.length>8)return;hazards.push({x:clamp(x,80,WORLD-80),y:clamp(y,80,WORLD-80),r:rand(70,120),type:'meteor',life:1450,delay:950,pulse:0,hostile});}
function updateWaveEvent(dt){const ms=dt*16.67;if(eventTimer>0){eventTimer-=ms;if(eventType==='dark')weather='fog';if(player&&eventType==='meteor'&&Math.random()<0.026*dt)spawnMeteor(player.x+rand(-520,520),player.y+rand(-360,360),true);if(player&&eventType==='loot'&&Math.random()<0.006*dt)spawnPickup(player.x+rand(-450,450),player.y+rand(-320,320));if(eventTimer<=0){showBanner(TT('EVENT CLEARED'),'#16c98a');eventType='none';eventCooldown=rand(42000,65000);}}
  else if(!bossActive){eventCooldown-=ms;if(eventCooldown<=0){const pool=['meteor','loot','frenzy','dark','elite'];startEvent(pool[randi(0,pool.length)]);}}}

// Hazard zones
function spawnHazard(){
  if(hazards.length>5)return;
  const x=rand(200,WORLD-200),y=rand(200,WORLD-200);
  hazards.push({x,y,r:rand(60,120),type:Math.random()<0.5?'fire':'electric',life:rand(8000,15000),pulse:0});
}

// Pickup items
function spawnPickup(x,y){
  if(pickups.length>8)return;
  const types=['health','mana','shield','speed','damage'];
  const type=types[randi(0,types.length)];
  pickups.push({x,y,type,life:12000,pulse:0});
}


/* ===== QUEST SYSTEM ===== */
const QUEST_POOL={
  kill_any:{id:'kill_any',type:'kill',target:'any',base:8,scale:1.35,main:true},
  kill_gun:{id:'kill_gun',type:'kill',target:'gun',base:5,scale:1.25,req:()=>true,main:true},
  kill_sword:{id:'kill_sword',type:'kill',target:'sword',base:5,scale:1.25,req:()=>true,main:true},
  kill_rocket:{id:'kill_rocket',type:'kill',target:'rocket',base:4,scale:1.2,req:()=>player&&player.rocketUnlocked,main:true},
  kill_rail:{id:'kill_rail',type:'kill',target:'rail',base:4,scale:1.2,req:()=>player&&player.railUnlocked,main:true},
  kill_elite:{id:'kill_elite',type:'kill',target:'elite',base:2,scale:1.15,req:()=>waveNum>=3,main:false},
  kill_miniboss:{id:'kill_miniboss',type:'kill',target:'miniboss',base:1,scale:1.1,req:()=>waveNum>=4,main:false},
  kill_boss:{id:'kill_boss',type:'kill',target:'boss',base:1,scale:1.0,req:()=>waveNum>=3,main:true},
  kill_skill:{id:'kill_skill',type:'kill',target:'skill',base:3,scale:1.2,main:false},
  dash_use:{id:'dash_use',type:'dash',target:'use',base:5,scale:1.3,main:false},
  dash_hit:{id:'dash_hit',type:'dash',target:'hit',base:3,scale:1.2,req:()=>player&&player.dashDmg,main:false},
  skill_use:{id:'skill_use',type:'skill_use',target:'any',base:4,scale:1.25,main:false},
  pickup_mat:{id:'pickup_mat',type:'pickup',target:'material',base:5,scale:1.3,main:false},
  craft_turret:{id:'craft_turret',type:'craft',target:'turret',base:2,scale:1.2,main:false},
  craft_mine:{id:'craft_mine',type:'craft',target:'mine',base:2,scale:1.2,main:false},
  survive_wave:{id:'survive_wave',type:'survive',target:'wave',base:1,scale:1.0,main:true},
  combo_reach:{id:'combo_reach',type:'combo',target:'reach',base:5,scale:1.35,main:false},
};
let questSystem={main:null,side:[],completed:0,nextId:0};
function questDiffScale(){const D=DIFF[difficulty]||DIFF[1];const base=1+(waveNum-1)*0.12+(gameTime/60000)*0.08+questSystem.completed*0.05;return base*D.spawn;}
function calcQuestCount(q){return Math.max(1,Math.floor(q.base*questDiffScale()*q.scale));}
function generateQuest(){const pool=Object.values(QUEST_POOL).filter(q=>!q.req||q.req());const mainPool=pool.filter(q=>q.main);if(!mainPool.length)return null;const pick=(arr)=>{const q=arr[randi(0,arr.length)];return{id:q.id,type:q.type,target:q.target,total:calcQuestCount(q),progress:0,main:q.main,title:questTitle(q.id),reward:questReward(q)};};
  return pick(mainPool);}
function generateSideQuest(){const pool=Object.values(QUEST_POOL).filter(q=>!q.main&&(!q.req||q.req()));if(!pool.length)return null;return generateSideQuestFrom(pool);}
function generateSideQuestFrom(pool){const q=pool[randi(0,pool.length)];return{id:q.id,type:q.type,target:q.target,total:calcQuestCount(q),progress:0,main:false,title:questTitle(q.id),reward:questReward(q)};}
// Quest names live in the LANG tables (Q_<id>) so the widget follows the
// language toggle instead of being frozen in English at generation time.
function questTitle(id){const t={'kill_any':'EXTERMINATION','kill_gun':'GUN TRAINING','kill_sword':'BLADE DANCE','kill_rocket':'ROCKET HAIL','kill_rail':'RAIL BREAKTHROUGH','kill_elite':'ELITE HUNT','kill_miniboss':'MINIBOSS SLAYER','kill_boss':'BOSS HUNT','kill_skill':'ABILITY TAKEDOWN','dash_use':'DASH TRAINING','dash_hit':'DASH IMPACT','skill_use':'ABILITY SPAM','pickup_mat':'MATERIAL SCAVENGER','craft_turret':'TURRET ENGINEER','craft_mine':'MINEFIELD','survive_wave':'SURVIVOR','combo_reach':'COMBO CHAIN'};return t[id]||'MISSION';}
// Rendered label for a quest: the localized table entry when the id is a known
// contract, otherwise the (English) catalog fallback. Unknown ids reach this path
// only through a restored/installed probe quest, never through QUEST_POOL.
function __npQuestLabel(q){
  if(!q)return L('MISSION');
  const key='Q_'+q.id;
  if(LANG[currentLang]&&LANG[currentLang][key])return LANG[currentLang][key];
  if(LANG.en&&LANG.en[key])return LANG.en[key];
  return typeof q.title==='string'&&q.title?q.title:L('MISSION');
}
function questReward(q){const scale=questDiffScale();const xp=Math.round((q.main?25:12)*scale*(1+questSystem.completed*0.1));let mats={};if(scale>=1.5||questSystem.completed>=3){const tier=Math.random()<0.3?'rare':'common';if(tier==='rare'){const id=MAT_RARE[randi(0,MAT_RARE.length)];mats[id]=1;}else{const id=MAT_COMMON[randi(0,MAT_COMMON.length)];mats[id]=Math.max(1,Math.floor(scale*0.8));}}return{xp,mats};}
const __NP_QUEST_RESTORE_LIMITS={completed:10000,nextId:1000000,total:10000,xp:1000000,material:1000};
function __npRestoreNumber(value,fallback=NaN){
  if(typeof value==='number')return Number.isFinite(value)?value:fallback;
  if(typeof value!=='string'||value.trim()==='')return fallback;
  const number=Number(value);return Number.isFinite(number)?number:fallback;
}
function __npCleanRestoredQuest(saved,main){
  if(!saved||typeof saved!=='object'||Array.isArray(saved)||typeof saved.id!=='string'||!Object.prototype.hasOwnProperty.call(QUEST_POOL,saved.id))return null;
  const def=QUEST_POOL[saved.id];if(!!def.main!==main)return null;
  const requestedTotal=__npRestoreNumber(saved.total),calculatedTotal=calcQuestCount(def);
  const fallbackTotal=Number.isFinite(calculatedTotal)&&calculatedTotal>0?Math.floor(calculatedTotal):1;
  const total=Math.max(1,Math.min(__NP_QUEST_RESTORE_LIMITS.total,Math.floor(Number.isFinite(requestedTotal)&&requestedTotal>0?requestedTotal:fallbackTotal)));
  const requestedProgress=__npRestoreNumber(saved.progress),progress=Number.isFinite(requestedProgress)?Math.max(0,Math.min(total,Math.floor(requestedProgress))):0;
  const rewardRaw=saved.reward&&typeof saved.reward==='object'&&!Array.isArray(saved.reward)?saved.reward:{};
  const rewardScale=questDiffScale(),safeScale=Number.isFinite(rewardScale)&&rewardScale>0?rewardScale:1;
  const fallbackXpRaw=(def.main?25:12)*safeScale*(1+questSystem.completed*0.1);
  const fallbackXp=Number.isFinite(fallbackXpRaw)?Math.min(__NP_QUEST_RESTORE_LIMITS.xp,Math.max(0,Math.floor(fallbackXpRaw))):__NP_QUEST_RESTORE_LIMITS.xp;
  const requestedXp=__npRestoreNumber(rewardRaw.xp),xp=Number.isFinite(requestedXp)&&requestedXp>=0?Math.min(__NP_QUEST_RESTORE_LIMITS.xp,Math.floor(requestedXp)):fallbackXp;
  const sourceMats=rewardRaw.mats&&typeof rewardRaw.mats==='object'&&!Array.isArray(rewardRaw.mats)?rewardRaw.mats:{},mats={};
  for(const id of Object.keys(MATERIALS||{})){const amount=__npRestoreNumber(sourceMats[id]);if(Number.isFinite(amount)&&amount>0){const bounded=Math.min(__NP_QUEST_RESTORE_LIMITS.material,Math.floor(amount));if(bounded>0)mats[id]=bounded;}}
  return{id:def.id,type:def.type,target:def.target,total,progress,completed:saved.completed===true,main,title:questTitle(def.id),reward:{xp,mats}};
}
function __npRestoreQuestSystem(raw){
  const source=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  const completed=__npRestoreNumber(source.completed,0),nextId=__npRestoreNumber(source.nextId,0);
  questSystem={main:null,side:[],completed:Number.isFinite(completed)?Math.max(0,Math.min(__NP_QUEST_RESTORE_LIMITS.completed,Math.floor(completed))):0,nextId:Number.isFinite(nextId)?Math.max(0,Math.min(__NP_QUEST_RESTORE_LIMITS.nextId,Math.floor(nextId))):0};
  questSystem.main=__npCleanRestoredQuest(source.main,true)||__npCleanRestoredQuest(generateQuest(),true);
  const savedSide=Array.isArray(source.side)?source.side.slice(0,2):[];
  questSystem.side=savedSide.map(q=>__npCleanRestoredQuest(q,false)).filter(Boolean);
  while(questSystem.side.length<2){const side=__npCleanRestoredQuest(generateSideQuest(),false);if(!side)break;questSystem.side.push(side);}
  return questSystem;
}
function trackQuestEvent(type,payload){
  if(!questSystem)return;
  payload=payload||{};
  let changed=false;
  const advance=q=>{
    if(!q||q.completed||q.type!==type)return;
    const previousProgress=q.progress,previousCompleted=q.completed;
    if(type==='kill'){
      if(q.target==='any'||q.target===(payload.source||'any'))q.progress++;
      else if(q.target==='elite'&&payload.elite)q.progress++;
      else if(q.target==='miniboss'&&payload.miniboss)q.progress++;
      else if(q.target==='boss'&&payload.boss)q.progress++;
      else if(q.target==='skill'&&payload.skill)q.progress++;
    }else if(type==='dash'){
      if(q.target==='use'&&payload.use)q.progress++;
      if(q.target==='hit'&&payload.hit)q.progress++;
    }else if(type==='skill_use'&&q.target==='any')q.progress+=payload.count||1;
    else if(type==='pickup'&&q.target==='material'&&payload.material)q.progress++;
    else if(type==='craft'&&q.target===payload.recipe)q.progress++;
    else if(type==='survive'&&q.target==='wave'&&payload.wave)q.progress++;
    else if(type==='combo'&&q.target==='reach'&&payload.reach>=q.total)q.progress=q.total;
    checkQuestComplete(q);
    if(q.progress!==previousProgress||q.completed!==previousCompleted)changed=true;
  };
  if(questSystem.main)advance(questSystem.main);
  if(Array.isArray(questSystem.side))questSystem.side.forEach(advance);
  if(changed)updateQuestUI();
}
const __npQuestTimers=new Set();
function __npClearQuestTimers(){for(const t of __npQuestTimers)clearTimeout(t);__npQuestTimers.clear();}
function checkQuestComplete(q){if(!player)return;if(q.progress>=q.total&&!q.completed){q.completed=true;const r=q.reward;player.xp+=r.xp*(player.xpMul||1);const matNames=[];for(const[id,n] of Object.entries(r.mats)){if(n>0){ensureMaterials()[id]+=n;matNames.push(TT(MATERIALS[id].name)+' +'+n);}}floatText(player.x,player.y-60,__npQuestLabel(q)+' '+L('QUEST_COMPLETE'),'#ffd000',true);SFX.achieve();if(r.xp>0)floatText(player.x,player.y-44,'+'+Math.round(r.xp)+' XP','#16c98a',true);if(matNames.length)floatText(player.x,player.y-28,matNames.join(' '),'#9ff4ff',true);while(player.xp>=player.xpNext){player.xp-=player.xpNext;player.level++;player.xpNext=Math.floor(player.xpNext*1.4+5);if(player.level>=10)unlockAchievement('level10');pendingLevelUpCount++;}if(pendingLevelUpCount>0&&state==='playing'){pendingLevelUpCount--;triggerLevelUp(false);}questSystem.completed++;const tid=setTimeout(()=>{__npQuestTimers.delete(tid);__npReplaceCompletedQuest(q);},1200);__npQuestTimers.add(tid);}}
// Replace a finished quest with a fresh one and refill the side-quest slots.
// Extracted so restoreRunSnapshot() can finish a replacement that was still
// pending when the run was saved - the rewards were already granted inside
// checkQuestComplete(), so this must never re-award them.
function __npReplaceCompletedQuest(q){
  if(!questSystem)return;
  if(q&&q.main)questSystem.main=__npCleanRestoredQuest(generateQuest(),true);
  else if(q)questSystem.side=questSystem.side.filter(x=>x!==q);
  if(questSystem.side.length<2){const sq=__npCleanRestoredQuest(generateSideQuest(),false);if(sq)questSystem.side.push(sq);}
  updateQuestUI();
}
// The quest widget used to tear down and rebuild ~18 DOM nodes on EVERY kill that
// advanced a quest. killEnemy() -> trackQuestEvent() -> updateQuestUI() runs once
// per enemy death, so a chain-lightning or nova burst that cleared a dozen
// enemies paid a dozen full subtree rebuilds inside a single frame.
//
// The renderer now (a) keeps one persistent card per slot and writes only the
// fields whose computed signature changed, and (b) returns without touching the
// DOM at all when nothing about the visible quests changed (the common case for
// the second and later kills of a burst, which only move one progress number).
// Cards are reused, never re-created, while the quest list length is stable.
const __npQuestCardPool=[];
let __npQuestRenderSignature='';
function __npQuestCardSignature(q){
  const total=Number(q.total)||1;
  const progress=Math.max(0,Math.min(total,Number(q.progress)||0));
  const reward=q.reward&&typeof q.reward==='object'?q.reward:{};
  const xp=Number.isFinite(Number(reward.xp))?Math.round(Number(reward.xp)):0;
  const mats=reward.mats&&typeof reward.mats==='object'&&!Array.isArray(reward.mats)?reward.mats:{};
  let matText='';
  for(const id of Object.keys(MATERIALS)){const amount=Number(mats[id]);if(Object.prototype.hasOwnProperty.call(mats,id)&&Number.isFinite(amount)&&amount>0)matText+='|'+id+':'+amount;}
  return[q.id,q.main?'M':'S',__npQuestLabel(q),progress,total,Math.round(Math.max(0,Math.min(100,progress/total*100))),xp,matText].join('~');
}
function __npAcquireQuestCard(slot){
  let card=__npQuestCardPool[slot];
  if(card)return card;
  const root=document.createElement('div');
  const title=document.createElement('div');title.className='qTitle';
  const meta=document.createTextNode('');
  const bar=document.createElement('div');bar.className='qBarWrap';
  const fill=document.createElement('div');fill.className='qBarFill';bar.appendChild(fill);
  const reward=document.createElement('div');reward.className='qReward';
  root.appendChild(title);root.appendChild(meta);root.appendChild(bar);root.appendChild(reward);
  card={root,title,meta,bar,fill,reward,key:'',rewardShown:false};
  __npQuestCardPool[slot]=card;
  return card;
}
function __npQuestRewardText(q){
  const reward=q.reward&&typeof q.reward==='object'?q.reward:{},mats=reward.mats&&typeof reward.mats==='object'&&!Array.isArray(reward.mats)?reward.mats:{};
  const parts=[];const xp=Number(reward.xp);
  if(Number.isFinite(xp)&&xp>0)parts.push('+'+Math.round(xp)+' XP');
  for(const id of Object.keys(MATERIALS)){
    if(!Object.prototype.hasOwnProperty.call(mats,id))continue;
    const amount=Number(mats[id]);
    if(Number.isFinite(amount)&&amount>0)parts.push(TT(MATERIALS[id].name)+' +'+amount);
  }
  return parts.join(' \u00b7 ');
}
function updateQuestUI(){
  const el=document.getElementById('questWidget');if(!el)return;
  const items=[];
  if(questSystem.main)items.push(questSystem.main);
  if(Array.isArray(questSystem.side))for(const q of questSystem.side)items.push(q);
  const visible=items.filter(q=>q&&!q.completed);
  // Language changes alter every label without changing any progress value, so
  // the current locale is part of the signature rather than a separate flag.
  const signature=currentLang+'|'+visible.map(__npQuestCardSignature).join(';');
  if(signature===__npQuestRenderSignature)return;
  __npQuestRenderSignature=signature;
  // Drop stale cards first so ordering stays main, side[0], side[1].
  while(el.childNodes.length>visible.length)el.removeChild(el.lastChild);
  for(let i=0;i<visible.length;i++){
    const q=visible[i],card=__npAcquireQuestCard(i);
    if(card.root.parentNode!==el){
      if(el.childNodes.length>i&&el.childNodes[i]!==card.root)el.insertBefore(card.root,el.childNodes[i]);
      else el.appendChild(card.root);
    }
    const cls='questCard'+(q.main?' main':'');
    if(card.root.className!==cls)card.root.className=cls;
    const label=__npQuestLabel(q);
    if(card.title.textContent!==label)card.title.textContent=label;
    const progress=Math.max(0,Math.min(Number(q.total)||1,Number(q.progress)||0));
    const metaText=(q.main?L('QUEST_MAIN'):L('QUEST_SIDE'))+' \u00b7 '+progress+'/'+(Number(q.total)||1);
    if(card.meta.nodeValue!==metaText){
      if(!card.meta.parentNode)card.root.insertBefore(card.meta,card.bar);
      card.meta.nodeValue=metaText;
    }else if(!card.meta.parentNode)card.root.insertBefore(card.meta,card.bar);
    const pct=Math.max(0,Math.min(100,(progress/(Number(q.total)||1))*100));
    const width=pct+'%';
    if(card.fill.style.width!==width)card.fill.style.width=width;
    const rewardText=__npQuestRewardText(q);
    if(rewardText){
      if(!card.rewardShown){card.root.appendChild(card.reward);card.rewardShown=true;}
      if(card.reward.textContent!==rewardText)card.reward.textContent=rewardText;
    }else if(card.rewardShown){card.root.removeChild(card.reward);card.rewardShown=false;}
  }
}
function setQuestPanelOpen(open){const el=document.getElementById('questWidget'),btn=document.getElementById('questToggle');if(!el||!btn)return;el.classList.toggle('open',!!open);btn.textContent=open?'>':'<';btn.setAttribute('aria-expanded',open?'true':'false');}
// A new run may roll the same quest ids/progress as the run it replaces, which
// would match the cached render signature and leave the widget showing stale
// reward copy. Invalidate the signature and empty the widget on every reset.
function __npResetQuestRender(){
  __npQuestRenderSignature='';
  const el=document.getElementById('questWidget');
  if(el)el.textContent='';
}
function initQuestSystem(){__npClearQuestTimers();__npResetQuestRender();questSystem={main:generateQuest(),side:[generateSideQuest(),generateSideQuest()].filter(Boolean),completed:0,nextId:0};updateQuestUI();}

const ARTIFACTS_DATA = {
  mutated: { id: 'mutated', nameKey: 'ART_MUTATED_NAME', descKey: 'ART_MUTATED_DESC', icon: '\u2623\ufe0f', buff: p => { p.maxHp *= 1.15; p.hp = p.maxHp; } },
  sahara: { id: 'sahara', nameKey: 'ART_SAHARA_NAME', descKey: 'ART_SAHARA_DESC', icon: '\u{1F3DC}\ufe0f', buff: p => { p.speed *= 1.15; } }
};
// Kept for any caller that still reads a fixed-locale name; the panel and the
// unlock banner render through __npArtifactName/__npArtifactDesc instead so the
// artifact codex follows the language toggle like the rest of the meta UI.
function __npArtifactName(art){return art&&art.nameKey?L(art.nameKey):'';}
function __npArtifactDesc(art){return art&&art.descKey?L(art.descKey):'';}
function __npSanitizeUnlockedArtifacts(raw){
  if(!Array.isArray(raw))return[];
  const ids=Object.keys(ARTIFACTS_DATA),unlocked=[];
  // A valid profile has at most two IDs; cap the scan so a corrupt oversized array cannot stall run creation.
  for(let i=0;i<Math.min(raw.length,256)&&unlocked.length<ids.length;i++){
    const id=raw[i];
    if(typeof id==='string'&&Object.prototype.hasOwnProperty.call(ARTIFACTS_DATA,id)&&!unlocked.includes(id))unlocked.push(id);
  }
  return unlocked;
}
function getUnlockedArtifacts(){
  return __npSanitizeUnlockedArtifacts(loadJSON('np_artifacts', []));
}

function unlockArtifact(mapId){
  const art=Object.prototype.hasOwnProperty.call(ARTIFACTS_DATA,mapId)?ARTIFACTS_DATA[mapId]:null;
  if(!art)return false;
  const unlocked = getUnlockedArtifacts();
  if(!unlocked.includes(mapId)){
    unlocked.push(mapId);
    saveJSON('np_artifacts', unlocked);
    showBanner(L('ART_UNLOCK_BANNER')+': '+__npArtifactName(art)+' '+__npArtifactDesc(art), '#ffd000');
    return true;
  }
  return false;
}

function applyArtifacts(){
  if(!player) return;
  const unlocked = getUnlockedArtifacts();
  unlocked.forEach(id => {
    const art = ARTIFACTS_DATA[id];
    if(art) art.buff(player);
  });
}

function renderArtifacts(){
  const grid = document.getElementById('artifactGrid');
  if(!grid) return;
  const unlocked = getUnlockedArtifacts();
  const list=Object.values(ARTIFACTS_DATA);
  // textContent-only rebuild: the previous implementation interpolated the
  // catalog strings into innerHTML, which meant any future artifact copy sourced
  // from storage or a remote profile became an injection sink.
  grid.textContent='';
  const header=document.getElementById('artifactProgress');
  if(header){const text=unlocked.length+'/'+list.length;const label=L('ART_PROGRESS').replace('{0}',String(unlocked.length)).replace('{1}',String(list.length));const next=label+' \u00b7 '+text;if(header.textContent!==next)header.textContent=next;}
  for(const art of list){
    const isUnlocked = unlocked.includes(art.id);
    const card = document.createElement('div');
    card.className = 'artifactCard'+(isUnlocked ? '' : ' locked');
    card.dataset.artifactId = art.id;
    const ico=document.createElement('span');ico.className='artIco';ico.textContent=art.icon;
    const name=document.createElement('div');name.className='artNm';name.textContent=__npArtifactName(art);
    const desc=document.createElement('div');desc.className='artDs';desc.textContent=__npArtifactDesc(art);
    const state=document.createElement('div');state.className='artState';state.textContent=TT(isUnlocked?'OWNED':'LOCKED');
    card.appendChild(ico);card.appendChild(name);card.appendChild(desc);card.appendChild(state);
    grid.appendChild(card);
  }
}
