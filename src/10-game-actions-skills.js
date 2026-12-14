// Dedicated query buffers for loops that consume a result while issuing further
// queries (blast/sword/nova kills chain into killEnemy → gridQuery; the freeze
// cast fires the rail beam). The shared pool rotates per query and can wrap onto
// a buffer such a loop is still iterating, so these sites pass their own array.
const __npBlastNeighbors=[],__npSwordReachNeighbors=[],__npNovaNeighbors=[],__npSwordArcNeighbors=[],__npFreezeNeighbors=[];
const __NP_WEAPON_SETS=Object.freeze({
  starter:Object.freeze(['gun','sword']),rocket:Object.freeze(['gun','sword','rocket']),
  rail:Object.freeze(['gun','sword','rail']),all:Object.freeze(['gun','sword','rocket','rail']),
});
function __npAvailableWeapons(p){const rocket=!!(p&&p.rocketUnlocked),rail=!!(p&&p.railUnlocked);return rocket?(rail?__NP_WEAPON_SETS.all:__NP_WEAPON_SETS.rocket):(rail?__NP_WEAPON_SETS.rail:__NP_WEAPON_SETS.starter);}
function __npSanitizeWeaponsUsed(raw,p){
  const allowed=__npAvailableWeapons(p);
  if(raw instanceof Set&&raw.has('gun')&&raw.size<=allowed.length){let valid=true;for(const id of raw)if(!allowed.includes(id)){valid=false;break;}if(valid)return raw;}
  const entries=Array.isArray(raw)?raw:[],used=new Set(['gun']);
  for(const id of entries)if(allowed.includes(id))used.add(id);
  return used;
}
function setWeapon(w){if(!player)return;const available=__npAvailableWeapons(player);player.weaponsUsed=__npSanitizeWeaponsUsed(player.weaponsUsed,player);if(!available.includes(w))return;player.weapon=w;player.weaponsUsed.add(w);
  if(available.length>=__NP_ARSENAL_ACHIEVEMENT_MIN_WEAPONS&&player.weaponsUsed.size>=available.length)unlockAchievement('all_weapons');
  try{const sg=document.getElementById('slotGun');if(sg)sg.classList.toggle('active',w==='gun');}catch(_){}
  try{const ss=document.getElementById('slotSword');if(ss)ss.classList.toggle('active',w==='sword');}catch(_){}
  try{const srk=document.getElementById('slotRocket');if(srk)srk.classList.toggle('active',w==='rocket');}catch(_){}
  try{const sr=document.getElementById('slotRail');if(sr)sr.classList.toggle('active',w==='rail');}catch(_){}}
function toggleWeapon(){if(!player)return;const weapons=['gun','sword'];
  if(player.rocketUnlocked)weapons.push('rocket');if(player.railUnlocked)weapons.push('rail');
  const idx=(weapons.indexOf(player.weapon)+1)%weapons.length;
  window.setWeapon(weapons[idx]);}
function openShopFromGame(){if(!__npCanOpenGameplayPanel())return;const sp=document.getElementById('shopPanel');if(state==='paused'&&sp&&sp.classList.contains('show')&&shopFrom==='game')return; // already open from gameplay — one interaction, one action
shopFrom='game';state='paused';resetInput();(document.getElementById('pause')||__npNullEl).classList.remove('show');window.renderShop();(document.getElementById('shopPanel')||__npNullEl).classList.add('show');syncMobileUI();}
// A run enters state 'playing' at the START of its entry transition, so the HUD
// is interactive while __npTransitionGameplayHold/transitionTimer are still set.
// Panel openers used to bail out for that whole window, silently dropping the
// first tap (the Playwright "HUD panels open once per tap" spec hit this).
// Settle the transition instead of ignoring the input.
function __npSettleTransitionForUI(){
  if(__npTransitionGameplayHold||transitionTimer>0){transitionTimer=0;__npTransitionGameplayHold=false;formWipe=null;SceneManager.commit();}
}
function __npCanOpenGameplayPanel(){
  if(window.__cgInputLocked||window.__cgIsAdPlaying||window.__cgAdPending)return false;
  if(!player||state==='levelup'||state==='dead'||state==='menu')return false;
  __npSettleTransitionForUI();
  return true;
}
function pauseGame(){
  if(window.__cgInputLocked||window.__cgIsAdPlaying||window.__cgAdPending)return;
  if(!player)return;
  // A run starts in state 'playing' while its 1200 ms entry transition is still
  // playing. Input was previously ignored for that window, so pressing ESC right
  // after the HUD appeared did nothing at all. Finish the entry transition
  // instead of dropping the keypress.
  __npSettleTransitionForUI();
  state='paused';mouse.down=false;resetInput();const s=Math.floor(gameTime/1000);document.getElementById('pauseStats').innerHTML=`${L('WAVE')} <span>${waveNum}</span> · ${TT('TIME')} <span>${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}</span><br>${TT('SCORE')} <span>${score}</span> · ${TT('LEVEL')} <span>${player.level}</span> · ${TT('KILLS')} <span>${stats.kills}</span> · ${TT('GOLD')} <span>${gold}</span>`;
  const detailedStatsEl = document.getElementById('pauseDetailedStats');
  if (detailedStatsEl) {
    detailedStatsEl.innerHTML = `
      <div style="font-weight:bold;color:#1fb6c9;grid-column: span 2;text-align:center;border-bottom:1px solid rgba(31,182,201,0.2);padding-bottom:4px;margin-bottom:4px;">${TT('PLAYER STATISTICS')}</div>
      <div><b>HP:</b> ${Math.round(player.hp)} / ${Math.round(player.maxHp)}</div>
      <div><b>${TT('Shield')}:</b> ${Math.round(player.shield)} / ${Math.round(player.maxShield)}</div>
      <div><b>${TT('Damage')}:</b> ${Math.round(player.dmg)}</div>
      <div><b>${TT('Speed')}:</b> ${player.speed.toFixed(1)}</div>
      <div><b>${TT('Weapon')}:</b> ${player.weapon.toUpperCase()}</div>
      <div><b>${TT('KILLS')}:</b> ${stats.kills}</div>
      <div><b>${L('WAVE')}:</b> ${waveNum}</div>
      <div><b>${TT('GOLD')}:</b> ${gold}</div>
    `;
  }
  saveRunState();(document.getElementById('pause')||__npNullEl).classList.add('show');syncMobileUI();}
function resumeGame(){
  // Mirror of pauseGame(): resolving a pause during a transition window must
  // also settle the transition so the HUD cannot be left mid-wipe.
  __npSettleTransitionForUI();
  (document.getElementById('pause')||__npNullEl).classList.remove('show');(document.getElementById('settings')||__npNullEl).classList.remove('show');(document.getElementById('shopPanel')||__npNullEl).classList.remove('show');(document.getElementById('craftPanel')||__npNullEl).classList.remove('show');(document.getElementById('statPanel')||__npNullEl).classList.remove('show');resetInput();state='playing';last=performance.now();syncSplashVisibility();syncMobileUI();}
function backToMenu(){const d=1200;formWipe={t:0,duration:d,lead:Math.max(150,Math.min(260,Math.round(d*0.14))),committed:false};transitionTimer=d;SceneManager.duration=d;/* Discard any *pending* transition from the run we are leaving. It sets these directly instead of calling SceneManager.transitionTo(), so a stale nextState/onCommit (e.g. 'playing' from the start-run wipe) used to survive and fire when THIS menu transition committed - silently throwing the player back into gameplay 1.2s after they chose the menu. */SceneManager.nextState=null;SceneManager.onCommit=null;if(state==='playing'||state==='paused')saveRunState({force:true});else if(state==='dead')clearRunSave(); // leaving a run always checkpoints it, even on short runs (saveRunState is otherwise throttled to 15s)
// Clear all pending timers so no quest/boss/ad callbacks fire while in menu state.
try{__npClearQuestTimers();}catch(_){}
try{clearBossTimeouts();}catch(_){}
try{clearAdTimers();}catch(_){}
state='menu';saveProfile();resetInput();(document.getElementById('pause')||__npNullEl).classList.remove('show');(document.getElementById('settings')||__npNullEl).classList.remove('show');(document.getElementById('shopPanel')||__npNullEl).classList.remove('show');(document.getElementById('craftPanel')||__npNullEl).classList.remove('show');(document.getElementById('statPanel')||__npNullEl).classList.remove('show');window.closeTutorial();hideDeathOverlay&&hideDeathOverlay();hideRewardAdUI&&hideRewardAdUI();hideSplashStatsPanel();(document.getElementById('splash')||__npNullEl).classList.remove('hide');(document.getElementById('splash')||__npNullEl).classList.remove('behind');closeDifficultyPanel();__npSetAdventureMapOpen(false);__npSetAdventureMapDetailOpen(false);document.getElementById('title').textContent='NEON PURGE';const titleBack=document.getElementById('title');if(titleBack)titleBack.style.animation='';const subtitleBack=document.getElementById('subtitle');if(subtitleBack)subtitleBack.textContent='';const startBack=document.getElementById('startBtn');if(startBack)startBack.textContent=TT('INITIATE');const dmb=document.getElementById('deathMenuBtn');if(dmb)dmb.style.display='none';const msb=document.getElementById('menuShopBtn');if(msb)msb.style.display='inline-block';const mst=document.getElementById('menuSettingsBtn');if(mst)mst.style.display='inline-block';updateHighscoreDisplay();refreshHowto();syncSplashVisibility();syncMobileUI();(document.getElementById('bossBar')||__npNullEl).classList.remove('show');const mm=document.getElementById('minimap');if(mm)mm.style.display='none';
// BUG #013 FIX: Clear glow cache when returning to menu to free memory
for(const k in glowCache){delete glowCache[k];}_glowCacheCount=0;}

function burst(x,y,color,count,spd=5,life=40){
  if(reduceMotion)count*=0.5;
  const currP=particles.length, maxP=lowQuality?100:200;
  if(currP>=maxP)return;
  count=Math.min(Math.round(count*maxParticleMul()*(currP>120?0.4:1.0)), maxP-currP);
  const heavy=currP>100;
  for(let i=0;i<count;i++){
    const a=rand(0,TAU),s=rand(spd*0.3,spd),p=getParticle();
    p.x=x;p.y=y;p.vx=cos(a)*s;p.vy=sin(a)*s;
    p.life=heavy?rand(life*0.3,life*0.5):rand(life*0.6,life);
    p.maxLife=p.life;p.color=color;p.r=heavy?rand(1.2,2.5):rand(1.5,3.5);
    p.spark=heavy?true:Math.random()<0.3;p.trail=heavy?false:Math.random()<0.15;
    particles.push(p);
  }
}
function burstDirectional(x,y,angle,spread,color,count,spd,life){
  if(reduceMotion)count*=0.5;
  const currP=particles.length, maxP=lowQuality?100:200;
  if(currP>=maxP)return;
  count=Math.min(Math.round(count*maxParticleMul()*(currP>120?0.4:1.0)), maxP-currP);
  const heavy=currP>100;
  for(let i=0;i<count;i++){
    const a=angle+rand(-spread,spread),s=rand(spd*0.4,spd),p=getParticle();
    p.x=x;p.y=y;p.vx=cos(a)*s;p.vy=sin(a)*s;
    p.life=heavy?rand(life*0.3,life*0.5):rand(life*0.5,life);
    p.maxLife=p.life;p.color=color;p.r=heavy?rand(1.2,2.5):rand(1.5,4);
    p.spark=true;p.trail=false;
    particles.push(p);
  }
}
function sparkLine(x1,y1,x2,y2,color,count){
  const currP=particles.length, maxP=lowQuality?100:200;
  if(currP>=maxP)return;
  count=Math.min(count, maxP-currP);
  for(let i=0;i<count;i++){
    const t=rand(0,1),p=getParticle();
    p.x=lerp(x1,x2,t);p.y=lerp(y1,y2,t);p.vx=rand(-1,1);p.vy=rand(-2,-0.5);
    p.life=rand(10,18);p.maxLife=18;p.color=color;p.r=rand(1,2);
    p.spark=true;p.trail=false;
    particles.push(p);
  }
}
function ring(x,y,color,r0,r1,life){shocks.push({x,y,color,r0,r1,r:r0,life,maxLife:life});}
function floatText(x,y,txt,color,big){
  txt=trGameplayText(txt);
  if(typeof txt==='number'||!isNaN(Number(txt))){
    const num=Number(txt),rad=110;
    for(const f of floaters){
      if((typeof f._val==='number')&&dist2(x,y,f.x,f.y)<rad*rad&&(f.color===color||f.big===big)){
        f._val+=num;f.txt=(f.big?'✸ ':'')+Math.round(f._val);
        f.life=Math.max(f.life, f.maxLife*0.8);f.scale=Math.min(2.0, (f.scale||1.0)+0.15);
        return;
      }
    }
    if(floaters.length>=8){
      let worst=0,minL=999;
      for(let i=0;i<floaters.length;i++){if(floaters[i].life<minL){minL=floaters[i].life;worst=i;}}
      floaters.splice(worst,1);
    }
    floaters.push({x,y,txt:(big?'✸ ':'')+Math.round(num),_val:num,color,life:big?48:32,maxLife:big?48:32,big,scale:big?1.3:1.0});
    return;
  }
  if(floaters.length>=8){
    let worst=0,minL=999;
    for(let i=0;i<floaters.length;i++){if(floaters[i].life<minL){minL=floaters[i].life;worst=i;}}
    floaters.splice(worst,1);
  }
  floaters.push({x,y,txt,color,life:big?48:32,maxLife:big?48:32,big,scale:big?1.2:1.0});
}
function shake(a){if(screenShakeEnabled&&!reduceMotion&&!lowQuality&&!mobileLowPerf)camShake=Math.min(18,Math.max(camShake,a*0.65));}
// Shared damage-roll record. All six callers destructure {d,crit} immediately
// (the values are primitives, copied out before any nested rollDmg can run), so
// one allocation per damage roll — every bullet hit, blast tick and beam hit —
// is avoided.
const __npDmgRoll={d:0,crit:false};
function rollDmg(base){if(!player){__npDmgRoll.d=base;__npDmgRoll.crit=false;return __npDmgRoll;}
  let d=base*(player.dmgBuff>0?1.35:1);
  // Momentum bonus
  if(player.momentum>0){const spd=player.lastMoveMag||0;if(spd>0.1)d*=(1+player.momentum*clamp(spd,0,1));}
  if(player&&player._stasisReady&&player._stasisMult>1)d*=player._stasisMult;
  let crit=false;if(Math.random()<player.critChance){d*=player.critMult;crit=true;}
  __npDmgRoll.d=d;__npDmgRoll.crit=crit;return __npDmgRoll;}
function hurtEnemy(e,dmg,kx,ky,crit,source){if(!player)return;if(player.sunder>0)dmg*=(1+player.sunder);
  // Backward-compatible source tracking for quest system
  if(source)e.lastHitSource=source;else if(!e.lastHitSource)e.lastHitSource='unknown';
  // EXECUTIONER upgrade: bonus damage to low-health enemies (works for every weapon & skill).
  if(player.execute>0&&e.maxHp>0&&(e.hp/e.maxHp)<0.25)dmg*=(1+player.execute);
  if(e.elite)dmg*=0.7; // elites take less damage
  if(e.guard>0){dmg*=0.72;if(!e._guardFx||gameTime-e._guardFx>160){e._guardFx=gameTime;ring(e.x,e.y,'#5a8cff',e.r,e.r+18,12);}}
  e.hp-=dmg;e.flash=8;stats.dmgDealt+=dmg;const kbRes=(e.type==='boss')?0.15:1;e.kx+=kx*kbRes;e.ky+=ky*kbRes;
  if(player.poison>0&&!e.poison){e.poison=player.poison;e.poisonT=2400;}
  if(player.bleed>0&&!e.bleed){e.bleed=player.bleed;e.bleedT=2000;}
  // CRYO ROUNDS upgrade: hits slow the enemy (refreshes duration). Boss/miniboss less affected.
  if(player.chill>0){const boss=(e.type==='boss'||e.type==='miniboss');e.chillT=Math.max(e.chillT||0,boss?900:1600);e.chillFactor=clamp(1-player.chill*(boss?0.5:1),boss?0.6:0.35,0.95);}
  floatText(e.x,e.y-e.r-(crit?6:0),Math.round(dmg),crit?'#ffd000':'#bfe',crit);SFX.hit();}

const ETYPE={grunt:{r:15,hp:32,spd:1.0,col:'#e0418a',dmg:12,xp:3,keep:0},fast:{r:10,hp:18,spd:2.2,col:'#d8b42c',dmg:8,xp:3,keep:0},sniper:{r:13,hp:26,spd:0.55,col:'#5a8cff',dmg:22,xp:6,keep:380},mole:{r:14,hp:46,spd:1.6,col:'#9b6b3a',dmg:16,xp:7,keep:0},summoner:{r:18,hp:80,spd:0.6,col:'#b06bff',dmg:10,xp:12,keep:440},skeleton:{r:9,hp:10,spd:2.0,col:'#cfe0e8',dmg:6,xp:1,keep:0},tank:{r:22,hp:120,spd:0.5,col:'#44aa66',dmg:20,xp:10,keep:0},healer:{r:12,hp:40,spd:0.7,col:'#00ff88',dmg:6,xp:8,keep:500},bomber:{r:11,hp:20,spd:1.8,col:'#ff6622',dmg:30,xp:5,keep:0},teleporter:{r:12,hp:35,spd:0.8,col:'#cc44ff',dmg:14,xp:8,keep:600},laser:{r:16,hp:55,spd:0.4,col:'#ff0066',dmg:18,xp:9,keep:700},splitter:{r:17,hp:60,spd:1.1,col:'#44cccc',dmg:14,xp:8,keep:0},warden:{r:19,hp:95,spd:0.75,col:'#5a8cff',dmg:12,xp:11,keep:420}};
function spawnAt(type,x,y){
  // The cap lives HERE, not at each call site. Two call sites enforced it and
  // two did not: the splitter death branch (2 children per splitter, forever)
  // and the death sweep's summoner clones spawned straight past CAP_ENEMIES.
  // Measured on the pre-fix bundle: six splitter generations took the live list
  // to 434 enemies against a 160 cap, which multiplies every subsequent O(n)
  // scan (separation, grid rebuild, render) by the overflow. Returning null lets
  // every existing caller (they all null-guard or ignore the result) stay valid.
  if(!Array.isArray(enemies)||enemies.length>=CAP_ENEMIES)return null;
  const D=DIFF[difficulty]||DIFF[1];const t=ETYPE[type]||ETYPE.grunt;const scale=1+gameTime/130000;
  x=Number.isFinite(x)?clamp(x,80,WORLD-80):WORLD/2;y=Number.isFinite(y)?clamp(y,80,WORLD-80):WORLD/2;
  for(let attempt=0;attempt<10&&typeof ptInWall==='function'&&ptInWall(x,y);attempt++){const a=rand(0,TAU),r=rand(80,420);x=clamp((player?player.x:WORLD/2)+Math.cos(a)*r,80,WORLD-80);y=clamp((player?player.y:WORLD/2)+Math.sin(a)*r,80,WORLD-80);}
  if(typeof ptInWall==='function'&&ptInWall(x,y)){x=WORLD/2;y=WORLD/2;}
  const safePos=typeof circleVsWalls==='function'?circleVsWalls(x,y,(t.r||15)+4,false):{x,y};x=safePos.x;y=safePos.y;
  const hpMul=isNight?1:1.3, dmgMul=isNight?1.3:1;
  const e={x,y,r:t.r,hp:t.hp*scale*D.eHp*hpMul,maxHp:t.hp*scale*D.eHp*hpMul,spd:t.spd*(1+gameTime/240000)*D.eSpd,col:t.col,dmg:t.dmg*D.eDmg*dmgMul,xp:t.xp,keep:t.keep,type,kx:0,ky:0,wob:rand(0,TAU),flash:0,skillT:rand(2500,6000),poison:0,poisonT:0,bleed:0,bleedT:0,pulse:rand(0,TAU),spin:rand(0,TAU),dissolve:0,elite:false,healT:0,guard:0};
  // Elite enemies
  if(Math.random()<eliteChance&&type!=='skeleton'&&type!=='boss'){
    e.elite=true;e.hp*=2.5;e.maxHp*=2.5;e.dmg*=1.5;e.xp*=3;e.r*=1.2;e.spd*=0.9;
  }
  if (selectedAdventureMap === 'mutated') { e.r *= 1.5; e.hp *= 1.25; e.maxHp *= 1.25; }
  if(type==='mole'){e.dive=true;e.under=true;}if(type==='sniper'){e.aim=0;}
  e.spawnT=12;e._elistV=enemyListVersion;enemies.push(e);return e;}
function pickSpawnType(){const t=gameTime,roll=Math.random();
  if(t>250000&&roll<0.03)return'splitter';
  if(t>220000&&roll<0.04)return'laser';
  if(t>200000&&roll<0.08)return'teleporter';
  if(t>180000&&roll<0.06)return'bomber';
  if(t>150000&&roll<0.12)return'healer';
  if(t>90000&&roll<0.10)return'warden';
  if(t>100000&&roll<0.18)return'tank';
  if(t>120000&&roll<0.10)return'summoner';
  if(t>70000&&roll<0.22)return'mole';
  if(t>40000&&roll<0.36)return'sniper';
  if(roll<0.30)return'fast';return'grunt';}
function spawnWaveBatch(n){if(!player)return;for(let i=0;i<n&&enemies.length<CAP_ENEMIES;i++){const ang=rand(0,TAU),rad=rand(620,900);let x=clamp(player.x+Math.cos(ang)*rad,80,WORLD-80),y=clamp(player.y+Math.sin(ang)*rad,80,WORLD-80);spawnAt(pickSpawnType(),x,y);}}

function spawnBoss(variantId,encounterOverride){
  // The Adventure mode is capped at two deliberate boss encounters. Remember
  // which one this entity is, so its death records the defeat against the boss
  // that actually died: the *Spawned flags say "an encounter has begun", and the
  // second one can begin while the first is still alive (it spawns on a timer at
  // the four-minute mark), so inferring identity from them at kill time blamed
  // the wrong encounter.
  //
  // The restore path passes an explicit number, because it sets the *Spawned flag
  // immediately before requesting the spawn - by the time the boss appears, the
  // flags alone no longer say which encounter is being resumed.
  const __advEncounter = (gameMode==='adventure' && Number.isFinite(encounterOverride) && encounterOverride>0) ? encounterOverride
    : (gameMode==='adventure' && window.__advBoss1Spawned && !window.__advBoss1Defeated) ? 1
    : (gameMode==='adventure' && window.__advBoss2Spawned && !window.__advBoss2Defeated) ? 2 : 0;
  if(!player)return null;const v=BOSS_VARIANTS.find(x=>x.id===variantId)||BOSS_VARIANTS[0];
  const D=DIFF[difficulty];const scale=1+waveNum*0.18;
  // spawnAt returns null at the enemy cap, so this deref can fail. Dead enemies
  // are only compacted at the END of update(), so when the list is full of live
  // enemies the correct action is to decline the spawn rather than mutate the
  // list under the caller. A full list can still contain corpses (kills earlier
  // in the same frame, before the compaction step): O(n) single pass, in place,
  // no allocation — that is the only way to make room without touching a fresh
  // boss's position or id.
  let e=spawnAt('grunt',player.x,player.y-700);
  if(!e&&Array.isArray(enemies)){
    let w=0;for(let i=0;i<enemies.length;i++){const en=enemies[i];if(!en.dead){if(w!==i)enemies[w]=en;w++;}}
    enemies.length=w;
    if(w<CAP_ENEMIES){e=spawnAt('grunt',player.x,player.y-700);}
  }
  if(!e)return null;
  Object.assign(e,{type:'boss',advEncounter:__advEncounter,r:50,
    hp:1500*scale*D.boss*v.hpMul,
    maxHp:1500*scale*D.boss*v.hpMul,
    spd:0.85*D.eSpd*v.spdMul,
    col:v.col,dmg:30*D.eDmg*v.dmgMul,
    xp:120,phase:0,skillT:4000,keep:300,elite:false,
    bossVariant:v.id,bossState:{}});
  e.currentPhase=1;
  bossActive=true;SFX.boss();
  // Boss-bar label: set here (not in startBossWave's warning callback) so every
  // spawn path — scheduler, mid-fight resume, QA — gets a name and the HP %.
  __npBossNameBase='DANGER '+v.name+' · WAVE '+waveNum;
  __npBossPctShown=null;
  refreshBossBar(e);
  return e;
}
function spawnMiniBoss(){if(!player)return;const D=DIFF[difficulty];const scale=1+waveNum*0.12;const ang=rand(0,TAU),rad=600;const x=clamp(player.x+Math.cos(ang)*rad,100,WORLD-100),y=clamp(player.y+Math.sin(ang)*rad,100,WORLD-100);
  const e=spawnAt('grunt',x,y);
  if(!e)return; // enemy cap reached: no miniboss slot, and nothing else to clean up
  Object.assign(e,{type:'miniboss',r:35,hp:600*scale*D.boss,maxHp:600*scale*D.boss,spd:1.1*D.eSpd,col:'#ff5500',dmg:20*D.eDmg,xp:60,phase:0,skillT:3000,keep:250,elite:false});
  showBanner('MINI-BOSS APPEARED!','#ff5500');SFX.boss();}

function enemyShot(x,y,a,spd,dmg,col,r){if(!Array.isArray(ebullets))ebullets=[];if(ebullets.length>200)return;const aa=Number.isFinite(a)?a:0,ss=Number.isFinite(spd)?spd:0;const b=getEBullet();b.x=Number.isFinite(x)?x:0;b.y=Number.isFinite(y)?y:0;b.vx=Math.cos(aa)*ss;b.vy=Math.sin(aa)*ss;b.r=r||6;b.dmg=Number.isFinite(dmg)?dmg:0;b.life=200;b.col=col;ebullets.push(b);}

function fireGun(){if(!player)return;player.fireTimer=Number.isFinite(player.gunRate)?player.gunRate:230;player.thrust=1;SFX.gun();const baseA=Number.isFinite(player.angle)?player.angle:0,n=Math.max(1,Math.floor(player.multishot||1)),spread=0.3;
  for(let i=0;i<n;i++){const off=n===1?0:lerp(-spread,spread,i/(n-1));const a=baseA+off;const b=getBullet();
    b.x=player.x+Math.cos(a)*18;b.y=player.y+Math.sin(a)*18;b.vx=Math.cos(a)*12;b.vy=Math.sin(a)*12;b.r=5;b.dmg=player.dmg;b.life=Math.round(70*player.range);b.maxLife=b.life;b.tx=b.x;b.ty=b.y;b.pierce=player.pierce;b.bounce=player.bounce;b.hit=b.hit||new Set();b.hit.clear();b.trail=b.trail||[];b.trail.length=0;b.trailCap=getProjectileTrailCap(b);b.homing=false;b.col=null;b.explosive=false;b.source='gun';bullets.push(b);}
  burst(player.x+Math.cos(baseA)*20,player.y+Math.sin(baseA)*20,'#1fb6c9',5,4,12);shake(3);}
function fireRocket(){if(!player)return;player.rocketCd=Number.isFinite(player.rocketRate)?player.rocketRate:1100;player.thrust=1.5;SFX.rocket();const a=Number.isFinite(player.angle)?player.angle:0;
  // Adaptive upgrades so NO upgrade is dead on the rocket:
  //  - MULTISHOT -> extra rockets (every 2 levels, +1; capped by multishot cap of 6 => max +2 extra)
  //  - BOUNCE    -> extra cluster bomblets on detonation
  //  - PIERCE    -> handled as bonus blast radius below
  const extra=Math.floor(Math.max(0,(player.multishot||1)-1)/2);
  const n=1+extra,spread=0.16;
  const clusterBonus=(player.rocketCluster||0)+(player.bounce||0);
  const radiusFromPierce=1+(player.pierce||0)*0.08;
  for(let k=0;k<n;k++){const off=n===1?0:lerp(-spread,spread,k/(n-1));const ang=a+off;const b=getBullet();
    b.x=player.x+Math.cos(ang)*22;b.y=player.y+Math.sin(ang)*22;b.vx=Math.cos(ang)*7;b.vy=Math.sin(ang)*7;b.r=10;b.dmg=player.dmg*1.8*(player.rocketDmgMul||1);b.life=100;b.maxLife=100;b.tx=b.x;b.ty=b.y;b.pierce=0;b.bounce=0;b.hit=b.hit||new Set();b.hit.clear();b.trail=b.trail||[];b.trail.length=0;b.trailCap=getProjectileTrailCap(b);b.homing=false;b.col='#ff7b00';b.explosive=true;b.cluster=clusterBonus;b.radiusBonus=radiusFromPierce;b.source='rocket';bullets.push(b);}
  burst(player.x+Math.cos(a)*24,player.y+Math.sin(a)*24,'#ff7b00',8,5,16);shake(6);}
function explodeRocketBullet(b,dmgScale){const dmgScaleV=dmgScale==null?1:dmgScale;
  // Route rocket damage through rollDmg so crit / damage-buff / momentum upgrades affect rockets too.
  const {d,crit}=rollDmg(b.dmg*dmgScaleV);
  // EXTENDED REACH widens rocket blast; PIERCE adds a little radius too (via b.radiusBonus).
  const radius=110*(player.rocketRadiusMul||1)*(1+(player.range-1)*0.35)*(b.radiusBonus||1);
  rocketExplode(b.x,b.y,d,radius,crit);
  if(b.cluster>0)spawnClusterBomblets(b.x,b.y,b.dmg*0.4,b.cluster);}
function spawnClusterBomblets(x,y,dmg,n){for(let i=0;i<n&&bullets.length<260;i++){const a=rand(0,TAU);const cb=getBullet();
    cb.x=x;cb.y=y;cb.vx=Math.cos(a)*rand(4,7);cb.vy=Math.sin(a)*rand(4,7);cb.r=6;cb.dmg=dmg;cb.life=26;cb.maxLife=26;cb.tx=cb.x;cb.ty=cb.y;cb.pierce=0;cb.bounce=0;cb.hit=cb.hit||new Set();cb.hit.clear();cb.trail=cb.trail||[];cb.trail.length=0;cb.trailCap=getProjectileTrailCap(cb);cb.homing=false;cb.col='#ffd000';cb.explosive=true;cb.cluster=0;bullets.push(cb);}}

function railBeam(a,dmgFactor,beamWidth,beamLife){
  const railDmgMul=player.railDmgMul||1,railRangeMul=player.railRangeMul||1,railExtra=player.railExtraHits||0;
  let len=820*player.range*railRangeMul; const ox=player.x+cos(a)*18,oy=player.y+sin(a)*18;
  const candidates=gridQuery(player.x,player.y,len+120).filter(e=>!(e.dive&&e.under)&&e.hp>0).map(e=>{const dx=e.x-ox,dy=e.y-oy,t=dx*cos(a)+dy*sin(a);const px=ox+cos(a)*t,py=oy+sin(a)*t;return{e,t,perp:dist2(e.x,e.y,px,py)};}).filter(h=>h.t>0&&h.t<len&&h.perp<(h.e.r+10)*(h.e.r+10)).sort((u,v)=>u.t-v.t);
  let hits=0,maxHits=2+player.pierce+railExtra+(player.bounce||0);
  for(const h of candidates){
    if(hits>=maxHits){ len=h.t; break; }
    const fall=1-h.t/len*0.28;const {d,crit}=rollDmg(player.dmg*dmgFactor*railDmgMul*fall);
    hurtEnemy(h.e,d,cos(a)*7,sin(a)*7,crit,'rail');burst(h.e.x,h.e.y,'#8dfcff',7,6,22);
    hits++;if(h.e.dead||h.e.hp<=0)killEnemy(h.e);
  }
  tracers.push({x1:ox,y1:oy,a,len,life:beamLife,maxLife:beamLife,col:'rgba(140,245,255,.86)',width:beamWidth});
  sparkLine(ox,oy,ox+cos(a)*Math.min(len,420),oy+sin(a)*Math.min(len,420),'#8dfcff',Math.round(beamWidth*1.6));
  if(hits===0)burst(ox+cos(a)*180,oy+sin(a)*180,'#8dfcff',5,4,16);
  return hits;}
function fireRail(synergy=false){if(!player)return;player.railCd=synergy?Math.min((player.railRate||760)*0.45,player.railCd||0):(player.railRate||760);player.thrust=1.2;SFX.rail();
  const a=player.angle;
  railBeam(a,synergy?2.55:2.05,synergy?7:5,synergy?260:180);
  // MULTISHOT on rail -> additional angled beams (every 2 levels, +1) so the upgrade isn't wasted.
  const extraBeams=Math.floor(Math.max(0,(player.multishot||1)-1)/2);
  for(let k=1;k<=extraBeams;k++){const off=0.12*k;railBeam(a+off,(synergy?2.55:2.05)*0.7,synergy?6:4,synergy?260:180);railBeam(a-off,(synergy?2.55:2.05)*0.7,synergy?6:4,synergy?260:180);}
  shake(synergy?8:5);
}

function rocketExplode(x,y,dmg,radius,crit){const R=Number.isFinite(radius)&&radius>0?radius:110;x=Number.isFinite(x)?x:0;y=Number.isFinite(y)?y:0;dmg=Number.isFinite(dmg)?dmg:0;
  SFX.explosion();burst(x,y,'#ff7b00',40,12,60);burst(x,y,'#ffd000',25,8,45);ring(x,y,'#ff7b00',10,R,24);ring(x,y,'#ffd000',10,R*0.62,18);shake(12);
  const nearby=gridQuery(x,y,R+70,__npBlastNeighbors);for(const e of nearby){if(e.dive&&e.under)continue;
    if(dist2(e.x,e.y,x,y)<R**2){const ea=Math.atan2(e.y-y,e.x-x);const d=Math.sqrt(dist2(e.x,e.y,x,y));const falloff=1-d/R;
      hurtEnemy(e,dmg*falloff,Math.cos(ea)*12*falloff,Math.sin(ea)*12*falloff,!!crit,'rocket');
      if(e.dead||e.hp<=0)killEnemy(e);}}}
function swingSword(){if(!player)return;player.swordCd=Number.isFinite(player.swordRate)?player.swordRate:520;player.swingAnim=1;SFX.sword();
  // Adaptive upgrades for the sword (so no upgrade is wasted):
  //  - MULTISHOT -> heavier swing (+12% dmg/level)
  //  - PIERCE    -> extra reach
  //  - BOUNCE    -> chained slash damage to one extra nearby foe
  const swordDmgMul=1+(Math.max(0,(player.multishot||1)-1))*0.12;
  const reach=(62+player.dmg*0.25)*player.range*player.swordScale*(1+(player.pierce||0)*0.06),a=player.angle;const full=player.whirl;const arc=full?TAU:player.swordArc;
  slashes.push({x:player.x,y:player.y,angle:a,reach,life:14,maxLife:14,arc,full});player.swingDir*=-1;
  const hitList=[];
  const nearby=gridQuery(player.x,player.y,reach+70,__npSwordReachNeighbors);for(const e of nearby){if(e.dive&&e.under)continue;
    if(dist2(player.x,player.y,e.x,e.y)<(reach+e.r)**2){const ea=Math.atan2(e.y-player.y,e.x-player.x);let da=Math.abs((ea-a)%TAU);if(da>Math.PI)da=TAU-da;
      if(full||da<arc){const{d,crit}=rollDmg(player.dmg*1.7*swordDmgMul);hurtEnemy(e,d,Math.cos(ea)*10,Math.sin(ea)*10,crit,'sword');burst(e.x,e.y,e.col,8,5,18);hitStop=Math.max(hitStop,3);hitList.push(e);
        if(e.dead||e.hp<=0)killEnemy(e);}}}
  // BOUNCE on sword: chain a slash to one nearby enemy that was NOT already hit.
  if(player.bounce>0&&hitList.length){const src=hitList[0];const exclude=new Set(hitList);const ct=nearestEnemy(src.x,src.y,exclude,player.bounce*90+90);
    if(ct){const{d,crit}=rollDmg(player.dmg*1.7*swordDmgMul*0.6);hurtEnemy(ct,d,0,0,crit);sparkLine(src.x,src.y,ct.x,ct.y,'#16c98a',6);burst(ct.x,ct.y,'#16c98a',6,4,16);
      if(ct.hp<=0)killEnemy(ct);}}
  shake(full?7:5);}

function useSkill(i){if(!player||!Array.isArray(player.skills))return;const s=player.skills[i];if(!s||s.t>0)return;trackQuestEvent('skill_use',{count:1});if(player.mana<s.cost){SFX.nomana();floatText(player.x,player.y-30,'NO MANA','#5a8cff',false);return;}
  player.mana-=s.cost;s.t=s.cd;SFX.skill();
  if(i===0){s.active=4000;const freezeR=430;const __fz=gridQuery(player.x,player.y,freezeR+90,__npFreezeNeighbors);for(const e of __fz){if(e&&e.hp>0&&!e.dead&&!(e.dive&&e.under)&&dist2(e.x,e.y,player.x,player.y)<freezeR*freezeR){e.timeFreeze=Math.max(e.timeFreeze||0,s.active);e.kx=0;e.ky=0;e.aim=0;e._prepped=false;}}for(let k=0;k<3;k++)ring(player.x,player.y,'#8c6fd6',10,300+k*90,40+k*6);burst(player.x,player.y,'#8c6fd6',50,11,70);floatText(player.x,player.y-42,'TIME FREEZE','#8dfcff',true);if(player.weapon==='rail'&&player.railUnlocked){fireRail(true);floatText(player.x,player.y-62,'TEMPORAL LANCE','#8dfcff',true);}shake(10);}
  else if(i===1){SFX.nova();player._novaCenter={x:player.x,y:player.y};for(let k=0;k<4;k++)ring(player.x,player.y,k%2?'#ffd000':'#ff7b00',10,260+k*70,30+k*4);burst(player.x,player.y,'#ff7b00',80,14,80);shake(20);
    const nearby=gridQuery(player.x,player.y,450,__npNovaNeighbors);for(const e of nearby){if(dist2(e.x,e.y,player.x,player.y)<380**2){const ea=Math.atan2(e.y-player.y,e.x-player.x);hurtEnemy(e,player.dmg*5,Math.cos(ea)*18,Math.sin(ea)*18,true,'skill');
      if(e.dead||e.hp<=0)killEnemy(e);}}}
  else if(i===2){s.active=2500;player.iframe=Math.max(player.iframe,150);for(let k=0;k<2;k++)ring(player.x,player.y,'#1fb6c9',10,180+k*60,26);burst(player.x,player.y,'#1fb6c9',40,11,55);}
  else if(i===3){s.active=6000;player.iframe=Math.max(player.iframe,8);
    for(let k=0;k<5;k++)ring(player.x,player.y,'#b06bff',10,80+k*40,30+k*3);
    burst(player.x,player.y,'#b06bff',35,9,50);shake(8);
    // Create orbiting shields
    player.orbitalShields=5;player.orbitalAngle=0;}
  else if(i===4){firePlasmaStorm();}}

// ===== PLASMA STORM (skill slot 5) =====
// A massive wide energy beam. It RESONATES with total kills this run: the more you kill,
// the higher the damage and the redder the beam (capped at deep red, but damage keeps scaling).
// Affected by upgrades: damage runs through rollDmg (crit/dmg-buff/momentum), CRYO/poison/bleed via hurtEnemy,
// EXTENDED REACH widens & lengthens it, plus dedicated PLASMA upgrades (plasmaDmgMul / plasmaAreaMul).
const PLASMA_KILL_CAP=200; // kills needed to reach full deep-red (damage still grows past this)
function plasmaResonance(){return clamp((stats?stats.kills:0)/PLASMA_KILL_CAP,0,1);}
function plasmaColor(reso){
  // Blue (58,160,255) -> deep red (139,0,0)
  const r=Math.round(lerp(58,139,reso)),g=Math.round(lerp(160,0,reso)),b=Math.round(lerp(255,0,reso));
  return {r,g,b,css:'rgb('+r+','+g+','+b+')'};}
function firePlasmaStorm(){
  const reso=plasmaResonance();const col=plasmaColor(reso);
  const a=player.angle;
  // Damage scales with resonance and keeps growing beyond the cap (kills/CAP can exceed 1 for the bonus term).
  const growth=(stats?stats.kills:0)/PLASMA_KILL_CAP; // uncapped for damage
  const dmgFactor=4.5*(1+reso*1.5+growth*0.6)*(player.plasmaDmgMul||1);
  // Wide beam: half-angle of the cone + length, widened by range & plasma area upgrades.
  const areaMul=(player.plasmaAreaMul||1)*(1+(player.range-1)*0.4);
  const halfArc=(0.32+reso*0.12)*areaMul; // wider when more resonant / upgraded
  const len=900*areaMul;
  const ox=player.x,oy=player.y;
  player.thrust=1.4;shake(14+reso*8);SFX.nova();SFX.rail();
  flashScreen(col.css,0.18+reso*0.12,0.02);
  // Visual: layered cone beams + rings
  for(let w=0;w<5;w++){const off=(w-2)*halfArc*0.5;tracers.push({x1:ox+cos(a+off)*16,y1:oy+sin(a+off)*16,a:a+off,len,life:220,maxLife:220,col:'rgba('+col.r+','+col.g+','+col.b+',0.85)',width:7+reso*5});}
  for(let k=0;k<3;k++)ring(ox,oy,col.css,20,260+k*120,30+k*5);
  burst(ox,oy,col.css,60,14,70);
  // Hit detection: cone in front of the player.
  const nearby=gridQuery(ox,oy,len+140,__npSwordArcNeighbors);let hitCount=0;
  for(const e of nearby){if(e.dive&&e.under||e.hp<=0)continue;
    const dx=e.x-ox,dy=e.y-oy;const dd=Math.hypot(dx,dy);if(dd>len+e.r)continue;
    const ea=Math.atan2(dy,dx);let da=Math.abs((ea-a)%TAU);if(da>Math.PI)da=TAU-da;
    if(dd<60||da<halfArc){const fall=1-clamp(dd/len,0,1)*0.25;const {d,crit}=rollDmg(player.dmg*dmgFactor*fall);
      hurtEnemy(e,d,cos(a)*10,sin(a)*10,crit,'skill');burst(e.x,e.y,col.css,10,6,24);hitCount++;
      if(e.dead||e.hp<=0)killEnemy(e);}}
  floatText(ox,oy-50,'PLASMA STORM!','#ff4444',true);}

const STREAK_NAMES=['','','DOUBLE KILL','TRIPLE KILL','QUADRA KILL','PENTA KILL','MEGA KILL','ULTRA KILL','GODLIKE'];
const STREAK_COLORS=['','','#1fb6c9','#16c98a','#ffd000','#ff7b00','#ff2b2b','#ff00ff','#fff'];
function showStreak(){const idx=Math.min(streakCount,8);if(idx<3)return;const name=STREAK_NAMES[idx]||'GODLIKE',col=STREAK_COLORS[idx]||'#fff';const el=__npStreakEl;if(el){el.textContent=name;el.style.color=col;el.style.fontSize=(28+idx*9)+'px';el.style.textShadow=`0 0 ${8+idx*5}px ${col},0 0 ${20+idx*8}px ${col}`;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');}SFX.streak(idx-2);shake(3+idx*2);if(idx>=8){burst(player.x,player.y,'#ff00ff',60,14,80);ring(player.x,player.y,'#ff00ff',10,400,35);streakCount=0;streakTimer=0;}}
// showBanner() used to paint its argument verbatim, so unlike floatText() it
// bypassed the Vietnamese table entirely: 11 hardcoded banners ('MINI-BOSS
// APPEARED!', 'NANO REVIVE!', the combo reward trio, …) rendered in English in a
// vi session. Call sites that already pass TT(x) are unaffected because VI_TEXT
// is keyed on English source strings, so a second lookup is a miss.
function showBanner(txt,col){
  txt=trBannerText(txt);
  const el=__npBannerEl;
  if(el){el.textContent=txt;el.style.color=col;el.style.textShadow=`0 0 12px ${col},0 0 28px ${col}`;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');}
  // The animated banner is not exposed to assistive tech; mirror it into the
  // polite live region so a non-visual player still hears wave/boss/revive cues.
  try{if(typeof announceGameplay==='function')announceGameplay(txt);}catch(_){}
  SFX.banner();shake(6);
}
function addStreak(){streakCount++;streakTimer=1200;aceWindow=500;aceKills++;if(aceKills>10){showBanner('A C E  ·  S W E E P','#ff2b2b');aceKills=0;burst(player.x,player.y,'#ff2b2b',40,10,60);}showStreak();}

function dim(s){return Math.pow(0.72,s);}
const POOL=[
  {id:'multishot',rarity:'rare',ico:'⫶',nm:'MULTISHOT',col:'#1fb6c9',tag:'+1 SHOT',ds:'Fire one more projectile per shot.',maxLevel:5,apply:(p,s)=>{p.multishot++;if(p.multishot>=5){p.ultimates=p.ultimates||{};p.ultimates.multishot=true;}}},
  {id:'bounce',rarity:'uncommon',ico:'⤴',nm:'RICOCHET',col:'#ffd000',tag:'+1 BOUNCE',ds:'Bullets ricochet to a nearby enemy.',maxLevel:5,apply:(p,s)=>{p.bounce++;if(p.bounce>=5){p.ultimates=p.ultimates||{};p.ultimates.bounce=true;}}},
  {id:'pierce',ico:'⇶',nm:'PIERCE',col:'#1fb6c9',tag:'+1 PIERCE',ds:'Bullets pass through one extra enemy.',maxLevel:5,apply:(p,s)=>{p.pierce++;if(p.pierce>=5){p.ultimates=p.ultimates||{};p.ultimates.pierce=true;}}},
  {id:'overdrive',ico:'⚡',nm:'OVERDRIVE',col:'#d8b42c',tag:'ATK+MOVE',ds:'Faster attacks and movement.',apply:(p,s)=>{const f=1-0.18*dim(s);p.gunRate*=f;p.swordRate*=f;p.rocketRate*=f;p.railRate*=f;p.speed*=(1+0.12*dim(s));}},
  {id:'caliber',ico:'✦',nm:'HIGH CALIBER',col:'#16c98a',tag:'+DMG',ds:'Increase all damage.',apply:(p,s)=>p.dmg*=(1+0.32*dim(s))},
  {id:'range',ico:'➹',nm:'EXTENDED REACH',col:'#5a8cff',tag:'+RANGE',ds:'Longer bullet range & wider sword.',apply:(p,s)=>p.range*=(1+0.2*dim(s))},
  {id:'cooldown',ico:'⟳',nm:'RAPID CYCLE',col:'#e0418a',tag:'-CD',ds:'Lower weapon & skill cooldowns.',apply:(p,s)=>{const f=1-0.14*dim(s);p.gunRate*=f;p.swordRate*=f;p.rocketRate*=f;p.railRate*=f;p.skills.forEach(k=>k.cd*=(1-0.08*dim(s)));}},
  {id:'crit',ico:'✸',nm:'OVERCLOCK',col:'#ffd000',tag:'+CRIT',ds:'Add crit chance (x2 damage).',apply:(p,s)=>p.critChance=clamp(p.critChance+0.1*dim(s),0,0.6)},
  {id:'swift',ico:'💨',nm:'SWIFTBLADE',col:'#16c98a',tag:'SWORD SPEED',ds:'Sword swings 22% faster.',apply:(p,s)=>p.swordRate*=(1-0.22*dim(s))},
  {id:'cleave',ico:'🌊',nm:'CLEAVE',col:'#1fb6c9',tag:'SWORD AREA',ds:'Sword reach & arc greatly increased.',apply:(p,s)=>{p.swordScale*=(1+0.25*dim(s));p.swordArc=Math.min(2.8,p.swordArc+0.3*dim(s));}},
  {id:'sunder',ico:'🛡',nm:'SUNDER',col:'#ff7b00',tag:'ARMOR PEN',ds:'All hits deal +25% bonus damage.',apply:(p,s)=>p.sunder+=0.25*dim(s)},
  {id:'rend',ico:'🩸',nm:'REND',col:'#ff2b2b',tag:'BLEED',ds:'Hits cause bleeding damage over time.',apply:(p,s)=>p.bleed+=2.5*dim(s)+1},
  {id:'whirl',ico:'🌀',nm:'WHIRLWIND',col:'#1fb6c9',tag:'360° SLASH',ds:'Sword slashes a full circle.',maxLevel:3,apply:(p,s)=>{p.whirl=true;p.ultimates=p.ultimates||{};p.ultimates.whirl=true;}},
  {id:'poison',ico:'☣',nm:'TOXIN COAT',col:'#7bd13a',tag:'POISON',ds:'Hits poison enemies (DoT).',apply:(p,s)=>p.poison+=2*dim(s)+1},
  {id:'manaflow',ico:'🜂',nm:'MANA FLOW',col:'#3aa0ff',tag:'+MANA',ds:'+25 max mana, faster regen.',apply:(p,s)=>{p.maxMana+=25;p.mana+=25;p.manaRegen*=(1+0.2*dim(s));}},
  {id:'lifesteal',ico:'❤',nm:'VAMPIRIC',col:'#e0418a',tag:'LIFESTEAL',ds:'Drain HP near foes. +10 max hull.',apply:(p,s)=>{p.lifesteal+=0.22*dim(s);p.maxHp+=10;p.hp+=10;}},
  {id:'vitality',ico:'✚',nm:'VITALITY',col:'#16c98a',tag:'+MAX HP',ds:'+25 max hull, heal 25.',apply:(p,s)=>{p.maxHp+=25;p.hp=Math.min(p.maxHp,p.hp+25);}},
  {id:'greed',ico:'📚',nm:'XP HARVEST',col:'#16c98a',tag:'+XP',ds:'Gain 25% more XP from all sources.',apply:(p,s)=>{p.xpMul=(p.xpMul||1)*1.25;}},
  {id:'shieldUp',ico:'🔷',nm:'FORCE FIELD',col:'#5a8cff',tag:'+SHIELD',ds:'+20 shield, faster regen.',apply:(p,s)=>{p.maxShield+=20;p.shield=min(p.maxShield,p.shield+20);p.shieldRegen*=1.4;}},
  {id:'chain',ico:'⚡',nm:'CHAIN LIGHTNING',col:'#88ddff',tag:'CHAIN',ds:'Kills zap nearby enemies for 30% dmg.',apply:(p,s)=>{p.chainRange=(p.chainRange||0)+120;p.chainDmg=(p.chainDmg||0)+0.3;}},
  {id:'thorns',ico:'🦔',nm:'THORN SHIELD',col:'#ff4488',tag:'THORNS',ds:'Reflect 20% damage back to attackers.',apply:(p,s)=>{p.thorns=(p.thorns||0)+0.2;}},
  {id:'momentum',ico:'🏃',nm:'MOMENTUM',col:'#44ddaa',tag:'SPEED=DMG',ds:'Moving fast increases damage up to +40%.',apply:(p,s)=>{p.momentum=(p.momentum||0)+0.4;}},
  // ===== NEW WEAPON UPGRADES (Rocket Launcher / Railgun) =====
  {id:'rocket_warhead',req:'rocket',ico:'🚀',nm:'HEAVY WARHEAD',col:'#ff7b00',tag:'ROCKET DMG',ds:'Rocket explosions deal +35% damage.',apply:(p,s)=>{p.rocketDmgMul=(p.rocketDmgMul||1)*(1+0.35*dim(s));}},
  {id:'rocket_blast',req:'rocket',ico:'💥',nm:'BLAST RADIUS',col:'#ff5500',tag:'ROCKET AREA',ds:'Rocket blast radius +30%.',apply:(p,s)=>{p.rocketRadiusMul=(p.rocketRadiusMul||1)*(1+0.3*dim(s));}},
  {id:'rocket_cluster',req:'rocket',ico:'🎆',nm:'CLUSTER MUNITIONS',col:'#ffd000',tag:'ROCKET SPLIT',ds:'Rockets scatter +3 explosive bomblets on impact.',apply:(p,s)=>{p.rocketCluster=(p.rocketCluster||0)+3;}},
  {id:'rail_charge',req:'rail',ico:'⚡',nm:'OVERCHARGED COIL',col:'#8dfcff',tag:'RAIL DMG',ds:'Railgun beam deals +30% damage.',apply:(p,s)=>{p.railDmgMul=(p.railDmgMul||1)*(1+0.3*dim(s));}},
  {id:'rail_split',req:'rail',ico:'⫻',nm:'SPLIT CAPACITOR',col:'#5ad6ff',tag:'RAIL TARGETS',ds:'Railgun hits +2 extra targets per shot.',apply:(p,s)=>{p.railExtraHits=(p.railExtraHits||0)+2;}},
  {id:'rail_focus',req:'rail',ico:'➳',nm:'FOCUSING LENS',col:'#bff7ff',tag:'RAIL RANGE',ds:'Railgun beam reaches +35% farther.',apply:(p,s)=>{p.railRangeMul=(p.railRangeMul||1)*(1+0.35*dim(s));}},
  {id:'rail_charge_spd',req:'rail',ico:'⚡',nm:'HYPER CHARGER',col:'#8dfcff',tag:'RAIL SPEED',ds:'Railgun charge time -30%.',apply:(p,s)=>{p.railRate*=0.7;}},
  {id:'rail_pierce_add',req:'rail',ico:'⇶',nm:'NEON PIERCER',col:'#5ad6ff',tag:'RAIL PIERCE',ds:'Railgun beam pierces 2 more enemies.',apply:(p,s)=>{p.railExtraHits=(p.railExtraHits||0)+2;}},
  {id:'rail_crit_add',req:'rail',ico:'🎯',nm:'TARGETING SYS',col:'#bff7ff',tag:'RAIL CRIT',ds:'+15% critical hit chance.',apply:(p,s)=>{p.critChance=(p.critChance||0)+0.15;}},
  // ===== NEW UTILITY / SURVIVAL UPGRADES (distinct from existing ones) =====
  {id:'evasion',ico:'🌀',nm:'EVASION',col:'#8dfcff',tag:'+DODGE',ds:'Chance to fully dodge an incoming hit.',apply:(p,s)=>{p.dodge=clamp((p.dodge||0)+0.10*dim(s),0,STAT_LIMITS.dodge);}},
  {id:'cryo',ico:'❄',nm:'CRYO ROUNDS',col:'#5ad6ff',tag:'SLOW',ds:'Your hits chill enemies, slowing them.',apply:(p,s)=>{p.chill=clamp((p.chill||0)+0.25*dim(s),0,0.65);}},
  {id:'executioner',ico:'☠',nm:'EXECUTIONER',col:'#ff2b2b',tag:'EXECUTE',ds:'+60% damage to enemies below 25% HP.',apply:(p,s)=>{p.execute=(p.execute||0)+0.6*dim(s);}},
  {id:'adrenaline',ico:'💉',nm:'ADRENALINE',col:'#16c98a',tag:'DODGE HEAL',ds:'Dodging a hit restores some hull. Pairs with EVASION.',apply:(p,s)=>{p.adrenaline=(p.adrenaline||0)+4*dim(s)+2;if(!p.dodge)p.dodge=clamp((p.dodge||0)+0.05,0,STAT_LIMITS.dodge);}},
  // Plasma Storm dedicated upgrades
  {id:'plasma_power',ico:'🌩',nm:'STORM CORE',col:'#ff5500',tag:'PLASMA DMG',ds:'Plasma Storm deals +30% damage.',apply:(p,s)=>{p.plasmaDmgMul=(p.plasmaDmgMul||1)*(1+0.3*dim(s));}},
  {id:'plasma_area',ico:'📡',nm:'STORM SPREAD',col:'#3aa0ff',tag:'PLASMA AREA',ds:'Plasma Storm is wider & longer.',apply:(p,s)=>{p.plasmaAreaMul=(p.plasmaAreaMul||1)*(1+0.25*dim(s));}},
  {id:'armor_gen',ico:'🛡',nm:'NANO PLATING',col:'#ff5550',tag:'+ARMOR',ds:'+3 flat damage reduction per hit.',apply:(p,s)=>{p.armor=(p.armor||0)+3;}},
  {id:'movespeed_gen',ico:'🏃',nm:'KINETIC BOOTS',col:'#ffd000',tag:'+MOVE SPD',ds:'+15% movement speed.',apply:(p,s)=>{p.speed*=1.15;}},
  {id:'pickup_gen',ico:'🌀',nm:'GRAVITY COIL',col:'#8dfcff',tag:'+MAGNET',ds:'+40% pickup magnet range.',apply:(p,s)=>{p.magnetRange=(p.magnetRange||170)*1.4;}},
  {id:'engineer_gen',ico:'🛠',nm:'ENGINEER',col:'#ffd000',tag:'TURRET+',ds:'+15% turret efficiency and turret durability.',apply:(p,s)=>{p.engineer=clamp((p.engineer||1)*1.15,0.5,STAT_LIMITS.engineer);}},
  {id:'xp_gen',ico:'📚',nm:'DATA STORAGE',col:'#16c98a',tag:'+XP GAIN',ds:'+25% XP gain from all sources.',apply:(p,s)=>{p.xpMul=(p.xpMul||1)*1.25;}},
  {id:'shield_regen_gen',ico:'🔷',nm:'SHIELD CORE',col:'#5a8cff',tag:'+REGEN',ds:'+50% shield regeneration rate.',apply:(p,s)=>{p.shieldRegen=(p.shieldRegen||0.08)*1.5;}},
  {id:'global_atk_spd',ico:'⏱',nm:'TEMPORAL GEAR',col:'#e0418a',tag:'+ATK SPD',ds:'+15% weapon attack speed.',apply:(p,s)=>{p.gunRate*=0.85;p.swordRate*=0.85;p.rocketRate*=0.85;p.railRate*=0.85;}},
  {id:'on_kill_explode',ico:'💥',nm:'COMBUSTION SYS',col:'#ff7b00',tag:'ON-KILL',ds:'Kills trigger a small area explosion.',apply:(p,s)=>{p.killExplode=(p.killExplode||0)+1;}},
  {id:'grind_dmg',ico:'🔥',nm:'KILL STREAK DMG',col:'#ffd000',tag:'PASSIVE',ds:'Every 10 kills: +0.1 DMG forever.',maxLevel:1,infinite:true,apply:(p,s)=>{p.passives=p.passives||{};p.passives.grind_dmg=true;}},
  {id:'grind_spd',ico:'💨',nm:'MOMENTUM',col:'#16c98a',tag:'PASSIVE',ds:'Every 5 dashes: +0.05 SPD forever.',maxLevel:1,infinite:true,apply:(p,s)=>{p.passives=p.passives||{};p.passives.grind_spd=true;}},
  {id:'grind_hp',ico:'✚',nm:'BATTLE HARDENED',col:'#e0418a',tag:'PASSIVE',ds:'Every survived wave: +2 Max HP forever.',maxLevel:1,infinite:true,apply:(p,s)=>{p.passives=p.passives||{};p.passives.grind_hp=true;}},

    {id:'phase_battery',ico:'↯',nm:'PHASE BATTERY',col:'#8c6fd6',tag:'DASH+',ds:'Dash recovers faster and carries a little further.',apply:(p,s)=>{p.dashCd*=0.85;p.dashSpeed=(p.dashSpeed||1)*1.1;}},
  {id:'vortex_coil',ico:'🧲',nm:'VORTEX COIL',col:'#1fb6c9',tag:'MAGNET+',ds:'Pickup magnet reaches farther and XP drifts in faster.',apply:(p,s)=>{p.magnetRange=(p.magnetRange||1)*1.35;p.xpMul=(p.xpMul||1)*1.1;}},
  {id:'stabilizer_core',ico:'◎',nm:'STABILIZER CORE',col:'#ffd000',tag:'CONTROL',ds:'Improves projectile control, range and crit reliability.',apply:(p,s)=>{p.range*=(1+0.15*dim(s));p.critChance=clamp((p.critChance||0)+0.08*dim(s),0,0.9);}},
{id:'math_matrix',ico:'∑',nm:'MATH MATRIX',col:'#ffd000',tag:'AUTO SHOT',ds:'Every 5s, auto-scan and fire at the densest nearby cluster. Lv1: 1 shot, Lv3: 3 shots, Lv5: 5 shots.',maxLevel:5,apply:(p,s)=>{p.matrixLevel=(p.matrixLevel||0)+1;p.matrixCd=0;}},
  {id:'parasitic_magnet',ico:'☣',nm:'PARASITIC MAGNET',col:'#16c98a',tag:'ZOMBIE PULSE',ds:'Nearby enemies can be parasitically infected, pulled together and detonated. Higher levels boost range, duration and blast.',maxLevel:3,apply:(p,s)=>{p.parasiticLevel=(p.parasiticLevel||0)+1;p.parasiticCd=0;}},
  {id:'target_ricochet',ico:'➲',nm:'TARGET RICOCHET',col:'#8dfcff',tag:'LOCK & POP',ds:'Gun shots have a growing chance to retarget dense clusters and explode. Higher levels increase chance and blast radius.',maxLevel:5,apply:(p,s)=>{p.ricochetLevel=(p.ricochetLevel||0)+1;}},
  {id:'overdrive_core',ico:'⚡',nm:'OVERDRIVE CORE',col:'#ff7b00',tag:'FULL MANA+',ds:'When mana is full: +20% move and attack speed per level (up to +60%).',maxLevel:3,apply:(p,s)=>{p.overdriveLevel=(p.overdriveLevel||0)+1;}},

  {id:'reflective_aegis',ico:'🛡',nm:'REFLECTIVE AEGIS',col:'#8dfcff',tag:'REFLECT',ds:'Gain thorns, shield and a retaliatory burst when hit. Max level unlocks an overcharged mirror burst.',maxLevel:5,apply:(p,s)=>{p.reflectiveAegis=(p.reflectiveAegis||0)+1;p.thorns=(p.thorns||0)+0.12;p.maxShield=(p.maxShield||0)+12;p.shield=Math.min(p.maxShield,(p.shield||0)+12);p.shieldRegen=(p.shieldRegen||0.08)+0.02;if(p.reflectiveAegis>=5){p.ultimates=p.ultimates||{};p.ultimates.reflective_aegis=true;}}},
  {id:'drone_swarm',ico:'🤖',nm:'DRONE SWARM',col:'#16c98a',tag:'AUTO DRONES',ds:'Summon homing helper drones that fire at nearby enemies. Level 5 adds an extra drone and stronger shots.',maxLevel:5,apply:(p,s)=>{p.droneSwarm=(p.droneSwarm||0)+1;p.droneCd=0;if(p.droneSwarm>=5){p.ultimates=p.ultimates||{};p.ultimates.drone_swarm=true;}}},
  {id:'stasis_core',ico:'⏸',nm:'STASIS CORE',col:'#ff7b00',tag:'STILL BONUS',ds:'Stand still to ramp damage and crit. Max level boosts the bonus dramatically.',maxLevel:5,apply:(p,s)=>{p.stasisCore=(p.stasisCore||0)+1;p._stasisHold=0;}},
  {id:'dash_siphon',ico:'↯',nm:'DASH SIPHON',col:'#e0418a',tag:'DASH HEAL',ds:'Dashing restores HP and mana. Higher levels increase the refund and grant a small shield burst.',maxLevel:5,apply:(p,s)=>{p.dashSiphon=(p.dashSiphon||0)+1;}},
  {id:'prismatic_shell',ico:'✦',nm:'PRISMATIC SHELL',col:'#5a8cff',tag:'SHELL UP',ds:'Gain armor, max shield and shield regen. Higher levels push the shell harder.',maxLevel:5,apply:(p,s)=>{p.maxShield=(p.maxShield||0)+10;p.shield=Math.min(p.maxShield,(p.shield||0)+10);p.shieldRegen=(p.shieldRegen||0.08)*(1+0.1*dim(s));p.armor=(p.armor||0)+1;}},
  {id:'chrono_cache',ico:'⌛',nm:'CHRONO CACHE',col:'#ffd000',tag:'FAST RECOVER',ds:'Reduce all skill cooldowns and improve mana regen. Higher levels stack harder.',maxLevel:5,apply:(p,s)=>{p.manaRegen=(p.manaRegen||0.32)*(1+0.15*dim(s));p.skills.forEach(k=>k.cd*=0.92);}},
  {id:'lethal_edge',ico:'⚔',nm:'LETHAL EDGE',col:'#ff2b2b',tag:'CRIT DMG',ds:'Increase critical hit multiplier by +0.5x.',rarity:'rare',apply:(p,s)=>{p.critMult=(p.critMult||2)+0.5;}},
  {id:'vortex_shield',ico:'🌀',nm:'VORTEX SHIELD',col:'#5a8cff',tag:'REGEN+',ds:'+50% shield regen and +20 max shield.',rarity:'uncommon',apply:(p,s)=>{p.maxShield+=20;p.shieldRegen*=1.5;}},
];


function fmtNum(v,d=0){
  if(!Number.isFinite(v)) return '0';
  const n=Math.abs(d)>0?Number(v.toFixed(d)):Math.round(v);
  let s=String(n);
  if(d>0) s=Number(v).toFixed(d).replace(/\.0+$/,'').replace(/(\.\d*?[1-9])0+$/,'$1');
  return s;
}
function fmtPct(v,d=0){return fmtNum(v*100,d)+'%';}
function fmtMul(v,d=2){return fmtNum(v,d)+'x';}
function fmtMs(v){return Math.round(v)+'ms';}
function fmtDelta(a,b,fmt){const d=b-a;return `(${d>=0?'+':''}${fmt(d)})`;}
function statLine(label,a,b,fmt=fmtNum){return `${label}: ${fmt(a)} -> ${fmt(b)} ${fmtDelta(a,b,fmt)}`;}

function pct(v){return fmtPct(v);}
function upgradePreviewText(u,p,stk){
  if(!u||!p) return '';
  const s=stk||0;
  const d=dim(s);
  const levelMap={
    math_matrix:'matrixLevel',
    parasitic_magnet:'parasiticLevel',
    target_ricochet:'ricochetLevel',
    overdrive_core:'overdriveLevel',
    reflective_aegis:'reflectiveAegis',
    drone_swarm:'droneSwarm',
    stasis_core:'stasisCore',
    dash_siphon:'dashSiphon'
  };
  const lvlKey=levelMap[u.id]||null;
  const lvl=(lvlKey&&typeof p[lvlKey]==='number') ? p[lvlKey] : s;
  const curLevel=Math.max(0,Number.isFinite(lvl)?lvl:0);
  switch(u.id){
    case 'multishot': return statLine('SHOT', p.multishot||1, (p.multishot||1)+1, fmtNum);
    case 'bounce': return statLine('BOUNCE', p.bounce||0, (p.bounce||0)+1, fmtNum);
    case 'pierce': return statLine('PIERCE', p.pierce||0, (p.pierce||0)+1, fmtNum);
    case 'overdrive': return statLine('MOVE SPD', p.speed||0, (p.speed||0)*(1+0.12*d), v=>fmtNum(v,2));
    case 'caliber': return statLine('DMG', p.dmg||0, (p.dmg||0)*(1+0.32*d), v=>fmtNum(v,0));
    case 'range': return statLine('RANGE', p.range||1, (p.range||1)*(1+0.2*d), v=>fmtNum(v,2));
    case 'cooldown': return statLine('ALL CD', p.gunRate||230, (p.gunRate||230)*(1-0.14*d), fmtMs);
    case 'crit': return statLine('CRIT', p.critChance||0, clamp((p.critChance||0)+0.1*d,0,0.6), fmtPct);
    case 'swift': return statLine('SWORD CD', p.swordRate||520, (p.swordRate||520)*(1-0.22*d), fmtMs);
    case 'cleave': return statLine('SWORD AREA', p.swordScale||1, (p.swordScale||1)*(1+0.25*d), v=>fmtNum(v,2));
    case 'sunder': return statLine('ARMOR PEN', p.sunder||0, (p.sunder||0)+0.25*d, v=>fmtNum(v,2));
    case 'rend': return statLine('BLEED', p.bleed||0, (p.bleed||0)+((2.5*d)+1), v=>fmtNum(v,1));
    case 'whirl': return `WHIRL: ${p.whirl?'ON':'OFF'} -> ON (+1)`;
    case 'poison': return statLine('POISON', p.poison||0, (p.poison||0)+(2*d)+1, v=>fmtNum(v,1));
    case 'manaflow': return statLine('MANA', p.maxMana||100, (p.maxMana||100)+25, v=>fmtNum(v,0))+'<br>'+statLine('REGEN', p.manaRegen||0.32, (p.manaRegen||0.32)*(1+0.2*d), v=>fmtNum(v,2));
    case 'lifesteal': return statLine('LIFESTEAL', p.lifesteal||0, (p.lifesteal||0)+0.22*d, v=>fmtPct(v));
    case 'vitality': return statLine('HP', p.maxHp||100, (p.maxHp||100)+25, v=>fmtNum(v,0));
    case 'greed': return statLine('XP MULT', p.xpMul||1, (p.xpMul||1)*1.25, v=>fmtMul(v,2));
    case 'shieldUp': return statLine('SHIELD', p.maxShield||0, (p.maxShield||0)+20, v=>fmtNum(v,0))+'<br>'+statLine('REGEN', p.shieldRegen||0.08, (p.shieldRegen||0.08)*1.4, v=>fmtNum(v,2));
    case 'chain': return statLine('CHAIN RANGE', p.chainRange||0, (p.chainRange||0)+120, v=>fmtNum(v,0));
    case 'thorns': return statLine('THORNS', p.thorns||0, (p.thorns||0)+0.2, v=>fmtNum(v,2));
    case 'momentum': return statLine('MOMENTUM', p.momentum||0, (p.momentum||0)+0.4, v=>fmtNum(v,2));
    case 'rocket_warhead': return statLine('ROCKET DMG', p.rocketDmgMul||1, (p.rocketDmgMul||1)*(1+0.35*d), v=>fmtMul(v,2));
    case 'rocket_blast': return statLine('ROCKET AREA', p.rocketRadiusMul||1, (p.rocketRadiusMul||1)*(1+0.3*d), v=>fmtMul(v,2));
    case 'rocket_cluster': return statLine('ROCKET SPLIT', p.rocketCluster||0, (p.rocketCluster||0)+3, fmtNum);
    case 'rail_charge': return statLine('RAIL DMG', p.railDmgMul||1, (p.railDmgMul||1)*(1+0.3*d), v=>fmtMul(v,2));
    case 'rail_split': return statLine('RAIL HITS', p.railExtraHits||0, (p.railExtraHits||0)+2, fmtNum);
    case 'rail_focus': return statLine('RAIL RANGE', p.railRangeMul||1, (p.railRangeMul||1)*(1+0.35*d), v=>fmtMul(v,2));
    case 'rail_charge_spd': return statLine('RAIL CD', p.railRate||760, (p.railRate||760)*0.7, fmtMs);
    case 'rail_pierce_add': return statLine('RAIL HITS', p.railExtraHits||0, (p.railExtraHits||0)+2, fmtNum);
    case 'rail_crit_add': return statLine('CRIT', p.critChance||0, clamp((p.critChance||0)+0.15,0,0.6), fmtPct);
    case 'evasion': return statLine('DODGE', p.dodge||0, clamp((p.dodge||0)+0.10*d,0,STAT_LIMITS.dodge), fmtPct);
    case 'cryo': return statLine('SLOW', p.chill||0, clamp((p.chill||0)+0.25*d,0,0.65), fmtPct);
    case 'executioner': return statLine('EXECUTE', p.execute||0, (p.execute||0)+0.6*d, v=>fmtNum(v,2));
    case 'adrenaline': return statLine('ADRENALINE', p.adrenaline||0, (p.adrenaline||0)+4*d+2, v=>fmtNum(v,0));
    case 'plasma_power': return statLine('PLASMA DMG', p.plasmaDmgMul||1, (p.plasmaDmgMul||1)*(1+0.3*d), v=>fmtMul(v,2));
    case 'plasma_area': return statLine('PLASMA AREA', p.plasmaAreaMul||1, (p.plasmaAreaMul||1)*(1+0.25*d), v=>fmtMul(v,2));
    case 'armor_gen': return statLine('ARMOR', p.armor||0, (p.armor||0)+3, fmtNum);
    case 'movespeed_gen': return statLine('MOVE SPD', p.speed||0, (p.speed||0)*1.15, v=>fmtNum(v,2));
    case 'pickup_gen': return statLine('MAGNET', p.magnetRange||170, (p.magnetRange||170)*1.4, fmtNum);
    case 'engineer_gen': return statLine('ENGINEER', p.engineer||1, clamp((p.engineer||1)*1.15,0.5,STAT_LIMITS.engineer), v=>fmtNum(v,2));
    case 'xp_gen': return statLine('XP MULT', p.xpMul||1, (p.xpMul||1)*1.25, v=>fmtMul(v,2));
    case 'shield_regen_gen': return statLine('SHIELD REGEN', p.shieldRegen||0.08, (p.shieldRegen||0.08)*1.5, v=>fmtNum(v,2));
    case 'global_atk_spd': return statLine('ALL CD', p.gunRate||230, (p.gunRate||230)*0.85, fmtMs);
    case 'on_kill_explode': return statLine('ON-KILL', p.killExplode||0, (p.killExplode||0)+1, fmtNum);
    case 'grind_dmg': return `PASSIVE: ${(p.passives&&p.passives.grind_dmg)?'ON':'OFF'} -> ON (+1)`;
    case 'grind_spd': return `PASSIVE: ${(p.passives&&p.passives.grind_spd)?'ON':'OFF'} -> ON (+1)`;
    case 'grind_hp': return `PASSIVE: ${(p.passives&&p.passives.grind_hp)?'ON':'OFF'} -> ON (+1)`;
    case 'math_matrix': return statLine('SHOTS', Math.min(1+curLevel,5), Math.min(1+curLevel+1,5), fmtNum)+'<br>'+statLine('CD', Math.max(900,5000-350*curLevel), Math.max(900,5000-350*(curLevel+1)), fmtMs);
    case 'parasitic_magnet': return statLine('PULL RANGE', 180+curLevel*30, 180+(curLevel+1)*30, fmtNum)+'<br>'+statLine('CD', Math.max(1200,12000-800*curLevel), Math.max(1200,12000-800*(curLevel+1)), fmtMs);
    case 'target_ricochet': return statLine('PROC CHANCE', 0.25+0.08*Math.max(0,curLevel-1), 0.25+0.08*Math.max(0,curLevel), v=>fmtPct(v))+'<br>'+statLine('EXPLOSION', 1+curLevel, 1+curLevel+1, fmtNum);
    case 'overdrive_core': return statLine('FULL MANA BONUS', 1+0.2*Math.max(1,curLevel), 1+0.2*Math.max(1,curLevel+1), v=>fmtMul(v,2))+'<br>'+statLine('MOVE/ATK SPD', 1+0.2*Math.max(1,curLevel), 1+0.2*Math.max(1,curLevel+1), v=>fmtMul(v,2));

    case 'reflective_aegis': return statLine('THORNS', p.thorns||0, (p.thorns||0)+0.12, v=>fmtNum(v,2))+'<br>'+statLine('SHIELD', p.maxShield||0, (p.maxShield||0)+12, fmtNum)+'<br>'+statLine('REGEN', p.shieldRegen||0.08, (p.shieldRegen||0.08)+0.02, v=>fmtNum(v,2));
    case 'drone_swarm': return statLine('DRONES', 1+Math.floor(curLevel/2), 1+Math.floor((curLevel+1)/2), fmtNum)+'<br>'+statLine('SHOT POWER', 1+curLevel*0.12, 1+(curLevel+1)*0.12, v=>fmtMul(v,2));
    case 'stasis_core': return statLine('STILL BONUS', p._stasisMult||1, (1+0.06*(curLevel+1))+((curLevel+1)>=5?0.08:0), v=>fmtMul(v,2))+'<br>'+statLine('CRIT BONUS', 1+0.04*curLevel, 1+0.04*(curLevel+1), v=>fmtMul(v,2));
    case 'dash_siphon': return statLine('HP', 2+Math.floor(curLevel/2), 2+Math.floor((curLevel+1)/2), v=>fmtNum(v,0)+' HP')+'<br>'+statLine('MANA', 4+curLevel*2, 4+(curLevel+1)*2, v=>fmtNum(v,0)+' MP')+(curLevel+1>=5?'<br>'+statLine('SHIELD', 0, 4, v=>fmtNum(v,0)+' ON DODGE'):'');
    case 'prismatic_shell': return statLine('SHIELD', p.maxShield||0, (p.maxShield||0)+10, fmtNum);
    case 'chrono_cache': return statLine('MANA REGEN', p.manaRegen||0.32, (p.manaRegen||0.32)*(1+0.15*d), v=>fmtNum(v,2));

    case 'void_shield': return statLine('SHIELD', p.maxShield||0, (p.maxShield||0)+25, fmtNum);
    case 'overcharge': return statLine('ALL CD', p.gunRate||230, (p.gunRate||230)*0.88, fmtMs);
    case 'crimson_rite': return statLine('CRIT', p.critChance||0, Math.min(0.6,(p.critChance||0)+0.08), fmtPct);
    case 'phase_walk': return statLine('DODGE', p.dodge||0, Math.min(STAT_LIMITS.dodge,(p.dodge||0)+0.08), fmtPct);
    case 'quantum_core': return statLine('MANA', p.maxMana||100, (p.maxMana||100)+25, fmtNum);
    case 'soul_press': return statLine('DMG', p.dmg||0, (p.dmg||0)*(curLevel>1?1.18:1.25), v=>fmtNum(v,0));
    case 'quantum_lens': return statLine('XP MULT', p.xpMul||1, (p.xpMul||1)*1.2, v=>fmtMul(v,2));
    case 'armor_plating': return statLine('ARMOR', p.armor||0, (p.armor||0)+4, fmtNum);
    case 'gold_magnet': return statLine('MAGNET', p.magnetRange||170, (p.magnetRange||170)*1.2, fmtNum);
    case 'echo_strike': return statLine('CHAIN RANGE', p.chainRange||0, (p.chainRange||0)+30, fmtNum);
    case 'void_resonance': return statLine('PLASMA DMG', p.plasmaDmgMul||1, (p.plasmaDmgMul||1)*1.15, v=>fmtMul(v,2));
    case 'photon_lance': return statLine('RAIL DMG', p.railDmgMul||1, (p.railDmgMul||1)*1.25, v=>fmtMul(v,2));
    default: return '';
  }
}
for(const u of POOL){if(!u.preview)u.preview=(p,stk)=>upgradePreviewText(u,p,stk);}
// Persistent Boss Skill Pool — skills level up on repeat picks.
const BOSS_SKILL_POOL=[
  {id:'void_shield',  ico:'🛡',nm:'VOID SHIELD',   col:'#5a8cff',ds:'+25 max shield & +8% shield regen per level.',maxLevel:5,tag:'+SHIELD',apply:(p,lvl)=>{p.maxShield+=25;p.shield=Math.min(p.maxShield,p.shield+25);p.shieldRegen*=(lvl>1?1.08:1.05);}},
  {id:'overcharge',   ico:'⚡',nm:'OVERCHARGE',    col:'#d8b42c',ds:'-12% weapon cooldown per level.',          maxLevel:5,tag:'-CD',     apply:(p,lvl)=>{p.gunRate*=0.88;p.swordRate*=0.88;p.rocketRate*=0.88;p.railRate*=0.88;}},
  {id:'crimson_rite',   ico:'🩸',nm:'CRIMSON RITE',     col:'#ff2b2b',ds:'+8% crit chance & +0.25x crit dmg per level.',maxLevel:5,tag:'+CRIT',apply:(p,lvl)=>{p.critChance=Math.min(0.6,(p.critChance||0)+0.08);p.critMult=(p.critMult||2)+0.25;}},
  {id:'phase_walk',   ico:'🌀',nm:'PHASE WALK',     col:'#8dfcff',ds:'+8% dodge chance per level.',              maxLevel:5,tag:'+DODGE',  apply:(p,lvl)=>{p.dodge=Math.min(STAT_LIMITS.dodge,(p.dodge||0)+0.08);}},
  {id:'quantum_core', ico:'🔷',nm:'QUANTUM CORE',   col:'#3aa0ff',ds:'+25 max mana & +15% mana regen per level.',maxLevel:5,tag:'+MANA',   apply:(p,lvl)=>{p.maxMana+=25;p.mana=Math.min(p.maxMana,p.mana+25);p.manaRegen*=(lvl>1?1.15:1.10);}},
  {id:'soul_press',   ico:'☠',nm:'SOUL PRESS',     col:'#16c98a',ds:'+18% damage & +6% execute threshold per level.',maxLevel:5,tag:'+DMG',apply:(p,lvl)=>{p.dmg*=(lvl>1?1.18:1.25);p.execute=(p.execute||0)+0.06;}},
  {id:'quantum_lens', ico:'🔮',nm:'QUANTUM LENS',   col:'#b06bff',ds:'+20% XP gain per level.',                  maxLevel:5,tag:'+XP',     apply:(p,lvl)=>{p.xpMul=(p.xpMul||1)*1.2;}},
  {id:'armor_plating',ico:'🛡',nm:'NANO PLATING',   col:'#ff5550',ds:'+4 flat damage reduction per level.',      maxLevel:5,tag:'+ARMOR',  apply:(p,lvl)=>{p.armor=(p.armor||0)+4;}},
  {id:'gold_magnet',  ico:'📚',nm:'KNOWLEDGE CORE', col:'#16c98a',ds:'+20% XP gain & +20% pickup range per level.',maxLevel:5,tag:'+XP',apply:(p,lvl)=>{p.xpMul=(p.xpMul||1)*1.2;p.magnetRange=(p.magnetRange||170)*1.2;}},
  {id:'echo_strike',  ico:'⚡',nm:'ECHO STRIKE',    col:'#1fb6c9',ds:'+30 chain range & +0.15 chain dmg per level.',maxLevel:5,tag:'+CHAIN',apply:(p,lvl)=>{p.chainRange=(p.chainRange||0)+30;p.chainDmg=(p.chainDmg||0)+0.15;}},
  {id:'void_resonance',ico:'⊛',nm:'VOID RESONANCE', col:'#5a8cff',ds:'+15% plasma damage & +10% plasma area per level.',maxLevel:5,tag:'+PLASMA',apply:(p,lvl)=>{p.plasmaDmgMul=(p.plasmaDmgMul||1)*1.15;p.plasmaAreaMul=(p.plasmaAreaMul||1)*1.10;}},
  {id:'photon_lance', ico:'➳',nm:'PHOTON LANCE',   col:'#8dfcff',ds:'+25% rail damage & +1 rail target per level.',maxLevel:5,tag:'+RAIL',apply:(p,lvl)=>{p.railDmgMul=(p.railDmgMul||1)*1.25;p.railExtraHits=(p.railExtraHits||0)+1;}},
];
for(const u of BOSS_SKILL_POOL){if(!u.preview)u.preview=(p,stk)=>upgradePreviewText(u,p,stk);}
const UPGRADE_RARITY_COLORS={Common:'#FFFFFF',Uncommon:'#16C98A',Rare:'#1FB6C9',Epic:'#8C6FD6',Legendary:'#FFD000',Mythos:'#FF2B2B'};
const UPGRADE_RARITY_MAP={
  multishot:'Common',bounce:'Common',pierce:'Common',
  caliber:'Uncommon',range:'Uncommon',cooldown:'Uncommon',crit:'Uncommon',swift:'Uncommon',
  manaflow:'Common',lifesteal:'Rare',vitality:'Common',greed:'Uncommon',shieldUp:'Uncommon',
  chain:'Rare',thorns:'Rare',momentum:'Uncommon',
  rocket_warhead:'Rare',rocket_blast:'Rare',rocket_cluster:'Epic',
  rail_charge:'Rare',rail_split:'Rare',rail_focus:'Rare',rail_charge_spd:'Uncommon',rail_pierce_add:'Rare',rail_crit_add:'Rare',
  evasion:'Rare',cryo:'Rare',executioner:'Epic',adrenaline:'Epic',
  plasma_power:'Epic',plasma_area:'Epic',armor_gen:'Common',movespeed_gen:'Common',pickup_gen:'Common',
  engineer_gen:'Uncommon',xp_gen:'Uncommon',shield_regen_gen:'Uncommon',global_atk_spd:'Rare',on_kill_explode:'Rare',
  grind_dmg:'Legendary',grind_spd:'Legendary',grind_hp:'Legendary',
  phase_battery:'Rare',vortex_coil:'Uncommon',stabilizer_core:'Epic',
  math_matrix:'Mythos',parasitic_magnet:'Epic',target_ricochet:'Epic',overdrive_core:'Legendary',
  reflective_aegis:'Legendary',drone_swarm:'Legendary',stasis_core:'Legendary',dash_siphon:'Epic',
  prismatic_shell:'Epic',chrono_cache:'Legendary',
  void_shield:'Epic',overcharge:'Rare',crimson_rite:'Epic',phase_walk:'Rare',quantum_core:'Epic',
  soul_press:'Epic',quantum_lens:'Rare',armor_plating:'Common',gold_magnet:'Uncommon',echo_strike:'Epic',
  void_resonance:'Legendary',photon_lance:'Legendary'
};
// getUpgradeRarity() is defined once, further down (next to the card
// renderer that consumes it). It reads UPGRADE_RARITY_MAP above.
const BOSS_ULTS=BOSS_SKILL_POOL; // legacy alias kept so stats.upgrades display still resolves names.

function regularEligiblePool(){return [...POOL].filter(u=>{const stk=(stats.upgrades[u.id]||0);const maxed=(u.maxLevel&&stk>=u.maxLevel);return !maxed&&!(u.id==='whirl'&&player.whirl)&&!(u.id==='multishot'&&player.multishot>=6)&&!(u.id==='crit'&&player.critChance>=0.6)&&!(u.id==='pierce'&&player.pierce>=5)&&!(u.id==='bounce'&&player.bounce>=4)&&!(u.req==='rocket'&&!player.rocketUnlocked)&&!(u.req==='rail'&&!player.railUnlocked)&&!(u.infinite&&player.passives&&player.passives[u.id]);});}
function buildRegularOffer(prevIds){
  const wrap=document.getElementById('cards');if(wrap)wrap.innerHTML='';const ot=document.getElementById('ovTitle');
  if(ot){ot.textContent=L('LEVEL_UP');ot.style.color='#1fb6c9';}
  document.getElementById('ovSub').textContent='SELECT A BOON · 1-3';
  let eligible=regularEligiblePool();
  if(!eligible||eligible.length===0){eligible=POOL.filter(u=>!(u.req==='rocket'&&!player.rocketUnlocked)&&!(u.req==='rail'&&!player.railUnlocked)).slice(0,10);}
  upgradeChoices=[];
  const rarities = { common: 80, uncommon: 45, rare: 22, epic: 10, legendary: 4, mythos: 1.2 };
  const getWeight = (u) => {
    const r = String(getUpgradeRarity(u)||u.rarity||'Common').toLowerCase();
    return rarities[r] || 80;
  };
  for (let i = 0; i < 3 && eligible.length; i++) {
    let totalWeight = eligible.reduce((acc, u) => acc + getWeight(u), 0);
    let roll = Math.random() * totalWeight;
    let acc = 0;
    for (let j = 0; j < eligible.length; j++) {
      acc += getWeight(eligible[j]);
      if (roll <= acc) {
        upgradeChoices.push(eligible.splice(j, 1)[0]);
        break;
      }
    }
  }
  if(prevIds&&prevIds.length){const overlap=upgradeChoices.filter(u=>u&&prevIds.includes(u.id)).length;if(overlap>2){let pool=regularEligiblePool().filter(u=>!upgradeChoices.filter(c=>c).some(c=>c.id===u.id)&&!prevIds.includes(u.id));let repl=0;for(let i=0;i<upgradeChoices.length&&repl<overlap-2&&pool.length;i++){if(upgradeChoices[i]&&prevIds.includes(upgradeChoices[i].id)){upgradeChoices[i]=pool.splice(randi(0,pool.length),1)[0];repl++;}}}}
  rerenderUpgradeCards();
}

function triggerLevelUp(boss){state='levelup';bossReward=!!boss;SFX.level();resetInput();syncSplashVisibility();syncMobileUI();
  // BUG #002 FIX: happyTime on level-up
  if(typeof window.__cgHappyTime==='function')window.__cgHappyTime();
  const lf=document.getElementById('lvlFlash');lf.classList.remove('show');void lf.offsetWidth;lf.classList.add('show');
  flashScreen(boss?'#ff7b00':'#16c98a',0.2,0.02);
  // Update upgrade list display
  updateUpgradeList();
  // reset reroll counter at the start of a new offer
  rerollCount=0;
  if(boss){
    // Boss reward — pending pool prioritized, then fill with fresh skills.
    buildBossOffer();
  }else{
    // Regular level-up uses the standard POOL.
    buildRegularOffer();
  }
  // Reroll is available on both regular level-ups and boss rewards.
  const rb=document.getElementById('rerollBtn');
  if(rb){rb.style.display='inline-block';updRerollBtn();}
  (document.getElementById('overlay')||__npNullEl).classList.add('show');}

// Build boss reward offer — priorize pending pool, then fill with new skills.
function buildBossOffer(){
  const wrap=document.getElementById('cards');if(!wrap)return;wrap.innerHTML='';
  const ot=document.getElementById('ovTitle');ot.textContent='OVERMIND CORE';ot.style.color='#ff7b00';
  document.getElementById('ovSub').textContent='BOSS REWARD · SUPER SKILL';
  let pool=[...BOSS_SKILL_POOL];
  upgradeChoices=[];
  // Add saved pending boss items first (up to 3).
  for(const pid of pendingBossPool){
    if(upgradeChoices.length>=3)break;
    const item=pool.find(u=>u.id===pid);
    if(item)upgradeChoices.push(item);
  }
  // Fill remaining slots with random boss skills not yet offered or maxed.
  while(upgradeChoices.length<3&&pool.length){
    const pick=pool.splice(randi(0,pool.length),1)[0];
    const prevLvl=(player.bossSkills&&player.bossSkills[pick.id])||0;
    if(prevLvl<pick.maxLevel&&!upgradeChoices.some(u=>u.id===pick.id)){
      upgradeChoices.push(pick);
    }
  }
  // If pool ran out (all maxed), fall back to regular upgrades.
  if(upgradeChoices.length<3){
    const reg=regularEligiblePool();
    while(upgradeChoices.length<3&&reg.length){
      upgradeChoices.push(reg.splice(randi(0,reg.length),1)[0]);
    }
  }
  // Record current offer IDs so unchosen items can be retained for next time.
  lastOfferFromPool=upgradeChoices.filter(Boolean).map(u=>u.id);
  rerenderUpgradeCards();
}

// Single source of truth for an upgrade's displayed rarity.
//
// There used to be TWO definitions of this function. The second (this one)
// overwrote the first at parse time, and it ignored UPGRADE_RARITY_MAP
// entirely - so 59 of the 67 catalogued upgrades were displayed with the
// wrong rarity (e.g. ROCKET CLUSTER is Epic but showed Common, and every
// Legendary showed Common). It also ignored the `rarity` field that the
// pool data itself declares.
//
// Precedence, most specific first:
//   1. u.rarity          - explicit per-entry override in the upgrade data
//   2. UPGRADE_RARITY_MAP - the catalogued rarity for that upgrade id
//   3. maxLevel fallback - structural inference for uncatalogued upgrades
function getUpgradeRarity(u) {
  if (!u) return 'Common';
  if (u.rarity) return u.rarity;
  const mapped = UPGRADE_RARITY_MAP[u.id];
  if (mapped) return mapped;
  if ((u.maxLevel || 0) >= 5) return 'Legendary';
  return u.maxLevel === 1 ? 'Common' : 'Rare';
}

function rerenderUpgradeCards(){
  const wrap=document.getElementById('cards');if(!wrap)return;wrap.innerHTML='';
  const rarColors = { common: '#a0a0b0', uncommon: '#16c98a', rare: '#1fb6c9', epic: '#e0418a', legendary: '#ffd000', mythos: '#ff2b2b' };
  upgradeChoices.forEach((u,i)=>{if(!u)return;
    const c=document.createElement('div');c.className='card'+(bossReward?' boss':'');
    const rarity = getUpgradeRarity(u);
    const rCol = rarColors[String(rarity).toLowerCase()] || '#a0a0b0';
    if(bossReward){
      const lvl=(player.bossSkills&&player.bossSkills[u.id])||0;const isMax=lvl>=u.maxLevel;
      const prev=(u.preview&&u.preview(player,lvl))||'';
      c.innerHTML=`<div class="rarity" style="color:${rCol}">${TT(rarity)}</div><div class="key">[${i+1}]</div><div class="ico">${u.ico}</div><div class="nm neon" style="color:${u.col}">${u.nm}</div><div class="ds">${TT(u.ds)}</div>${prev?`<div class="prev">${prev}</div>`:''}<div class="lvl">${isMax?('MAX · ULTIMATE'):('LVL '+(lvl+1)+' / '+u.maxLevel+(lvl>0?' · '+TT('upgrade'):' · '+TT('new skill')))}</div><div class="tag">${isMax?'ULTIMATE':TT(u.tag||'SUPER')}</div>`;
    }else{
      const stk=stats.upgrades[u.id]||0;const isMax=u.maxLevel&&stk>=u.maxLevel;const prev=(u.preview&&u.preview(player,stk))||'';
      c.innerHTML=`<div class="rarity" style="color:${rCol}">${TT(rarity)}</div><div class="key">[${i+1}]</div><div class="ico">${u.ico}</div><div class="nm neon" style="color:${u.col}">${u.nm}</div><div class="ds">${TT(u.ds)}</div>${prev?`<div class="prev">${prev}</div>`:''}<div class="lvl">${isMax?'MAX · ULTIMATE':''}</div><div class="tag">${isMax?'ULTIMATE':TT(u.tag||'UPGRADE')}</div>`;
    }
    c.onclick=()=>pickCard(i);c.classList.add('enter');wrap.appendChild(c);
  });
}

function pickCard(i){if(state!=='levelup'||!upgradeChoices[i])return;const u=upgradeChoices[i];
  // MAX safety: if already maxed, do not allow picking again.
  if(u.maxLevel&&((stats.upgrades[u.id]||0)>=u.maxLevel||(player.bossSkills&&player.bossSkills[u.id]>=u.maxLevel)))return;
  const prevLvl=(player.bossSkills&&player.bossSkills[u.id])||0;
  // Persistent boss skill — apply level scaling.
  if(bossReward){
    if(prevLvl>=u.maxLevel){
      // Already maxed: convert to a small one-time bonus, but do not increment level.
      player.dmg*=(1+0.03*u.maxLevel);
      floatText(player.x,player.y-50,'MAX · +DMG','#ffd000',true);
    }else{
      u.apply(player,prevLvl+1);
      if(!player.bossSkills)player.bossSkills={};
      player.bossSkills[u.id]=prevLvl+1;
      stats.bossSkillUpgrades=stats.bossSkillUpgrades||{};
      stats.bossSkillUpgrades[u.id]=prevLvl+1;
      floatText(player.x,player.y-50,u.nm+' · LVL '+(prevLvl+1),u.col,true);
    }
    // Save unchosen items (minus picked) for the next offer.
    const pickedId=u.id;
    const fromPoolIds=new Set(lastOfferFromPool);
    const newPool=[];
    for(const uc of upgradeChoices){
      if(uc.id===pickedId)continue;
      // Items that came from the previous pool and are still unchosen EXPIRE (one round retention).
      // Items that are NEW this round are added to the next pool.
      if(!fromPoolIds.has(uc.id))newPool.push(uc.id);
    }
    pendingBossPool=newPool;
    burst(player.x,player.y,'#ff7b00',30,8,55);
    bossReward=false;
  }else{
    const stk=stats.upgrades[u.id]||0;u.apply(player,stk);stats.upgrades[u.id]=stk+1;
    burst(player.x,player.y,'#16c98a',30,8,55);
  }
  capPlayerStats();if(pendingLevelUpCount>0){pendingLevelUpCount--;triggerLevelUp(false);}else{(document.getElementById('overlay')||__npNullEl).classList.remove('show');state='playing';last=performance.now();resetInput();syncSplashVisibility();syncMobileUI();}
}

// Reroll — costs gold (escalating), guarantees 1-2 skills different from previous roll.
function rerollCost(){return Math.min(REROLL_BASE_COST*Math.pow(1.8,rerollCount), 300);}
function updRerollBtn(){
  const rb=document.getElementById('rerollBtn');if(!rb)return;
  const cost=rerollCost();
  // I18N FIX: the reroll cost label used raw 'GOLD' — untranslated in the vi UI
  // (the shop cost label was fixed, this site was missed). Route through TT().
  const rc=document.getElementById('rerollCost');if(rc)rc.textContent=TT('GOLD')+' '+cost;
  const canAfford=gold>=cost;
  rb.classList.toggle('cant',!canAfford);
}
function doReroll(){
  if(state!=='levelup')return;
  const cost=rerollCost();
  if(!spendGold(cost)){SFX.nomana();floatText(player.x,player.y-30,'NOT ENOUGH GOLD','#ffd000',false);return;}
  rerollCount++;
  const prevIds=(upgradeChoices||[]).filter(u=>u).map(u=>u.id);
  if(bossReward){
    // Build a fresh boss offer normally (uses current pending pool too).
    buildBossOffer();
    // Guarantee at least 1-2 different from prevIds — if more than 2 overlap, replace some.
    const overlapCount=upgradeChoices.filter(u=>u&&prevIds.includes(u.id)).length;
    if(overlapCount>2){
      const eligible=BOSS_SKILL_POOL.filter(s=>!(player.bossSkills&&player.bossSkills[s.id]>=s.maxLevel)&&!upgradeChoices.filter(u=>u).some(u=>u.id===s.id)&&!prevIds.includes(s.id));
      let replaced=0,needToReplace=overlapCount-2;
      for(let i=0;i<upgradeChoices.length&&replaced<needToReplace&&eligible.length>0;i++){
        if(upgradeChoices[i] && prevIds.includes(upgradeChoices[i].id)){
          const idx=randi(0,eligible.length);
          upgradeChoices[i]=eligible.splice(idx,1)[0];
          replaced++;
        }
      }
      rerenderUpgradeCards();
    }
  }else{
    buildRegularOffer(prevIds);
  }
  updRerollBtn();
  SFX.shop();
  floatText(player.x,player.y-30,'REROLLED · GOLD -'+cost,'#ffd000',false);
}
