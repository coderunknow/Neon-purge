const CAP_ENEMIES=160,CAP_GHOSTS=44,CAP_ORBS=280;
let dynParticleCap=400;
let lowQuality=false,lowFpsTimer=0;
function capP(){const load=Math.min(1,enemies.length/CAP_ENEMIES);return Math.round(dynParticleCap*maxParticleMul()*(1-load*0.4));}

const DIFF=[{name:'EASY',eHp:0.75,eSpd:0.85,eDmg:0.7,spawn:1.3,boss:0.9},{name:'NORMAL',eHp:1.0,eSpd:1.0,eDmg:1.0,spawn:1.0,boss:1.0},{name:'HARD',eHp:1.45,eSpd:1.18,eDmg:1.4,spawn:0.75,boss:1.5},{name:'HELL',eHp:2.0,eSpd:1.35,eDmg:1.8,spawn:0.5,boss:2.2}];
let difficulty=1;
const WAVE_LEN=35000,BOSS_EVERY=3;

let plasmaTargeting = false;
function resetPlasmaTargeting(){plasmaTargeting=false;try{const cancelBtn=document.getElementById('mPlasmaCancel');if(cancelBtn)cancelBtn.classList.remove('show');}catch(_){}}
let __npCompositionActive = false;
let __npTransitionGameplayHold = false;
let state='menu';
let particles,bullets,ebullets,enemies,orbs,ghosts,slashes,shocks,floaters,walls,tracers,hazards,pickups,turrets;
// Bumped whenever the `enemies` array is replaced or cleared. killEnemy(object)
// uses this stamp as an O(1) membership test — exactly equivalent to the old
// `enemies.indexOf(e)>=0` scan, because within one list version the only removals
// are the dead-enemy sweep (those objects fail killEnemy's `e.dead` guard first)
// and startUFOEvacuation (marks every enemy dead before clearing).
let enemyListVersion=0;
let bossLasers=[]; // thick boss laser beams rendered separately
let player,cam,camShake,hitStop,spawnTimer,gameTime,waveTime,waveNum,bgPulse;
let bossActive,bossRef,upgradeChoices,bossReward,stats,runId=0;
// Single authoritative version — kept in sync with package.json "version"
// and validated by CI on every build (scripts/build.js).
const GAME_VERSION='1.1.0';
window.GAME_VERSION=GAME_VERSION;
let streakCount,streakTimer,firstStrike,aceWindow,aceKills;
let cutscene,slowmo=1,zoom=1,isNight=true;

/* ═══════════════════════════════════════════════════════════════════════════
   🔐 GAMEPLAY SAFETY / INPUT GUARD HELPERS
   Đóng gói toàn bộ biến quan trọng (Máu, Tiền, Điểm số) vào không gian ẩn.
   Sử dụng biến vô nghĩa (_0x1a2b, _0x3c4d) và Anti-Console tampering check.
   ═══════════════════════════════════════════════════════════════════════════ */
(function _0x9f8e(){
  // S-CRIT-1 FIX: stripped the inline comments that leaked each variable's purpose.
  let _0x1a2b = 0;
  let _0x3c4d = 0;
  let _0x5e6f = 0;
  let _0x7a8b = 0;
  let _0x9c0d = 0;
  const _0x1357 = 0x7E3B9A2F;

  function _0xa(v){ return (v ^ _0x1357); }

  _0x1a2b = loadNumber(STORE.gold, 0);
  _0x7a8b = _0xa(_0x1a2b);
  _0x5e6f = loadNumber(STORE.highscore, 0);
  // S-CRIT-5 FIX: initialize shadow score so reading `score` before the first
  // setter returns 0 (instead of _0xa(0) = 0x7E3B9A2F = 2,118,186,031).
  _0x3c4d = 0;
  _0x9c0d = _0xa(0);

  // S-CRIT-2 FIX: removed dead _0xb shadow consistency check. The XOR mirror
  // adds zero real protection when value and shadow are always written together
  // (any tamper script that sets gold will set both via the setter). Keep the
  // XOR mirror only as a tamper-detection signal — see _0xaudit below.
  function _0xaudit(name, val, shadow) {
    if (_0xa(shadow) !== val) {
      // Detected external tamper — silently restore from the shadow and refuse the write.
      // Logging is intentionally suppressed to not leak detection signals.
      return _0xa(shadow);
    }
    return val;
  }

  // S-CRIT-4 FIX: sliding-window rate limit on gold increases.
  // A single write >50000 was bypassable via 20× 49999. We now also reject
  // any write sequence where the cumulative gain over the last 1s exceeds
  // 25% of the current balance (or a flat 5000, whichever is larger).
  const _0xgoldHistory = []; // {ts, delta}
  const _0xGOLD_WINDOW_MS = 1000;
  function _0xgoldRateLimited(curr, next) {
    if (next <= curr) return next; // decreases are always allowed
    const now = (typeof performance!=='undefined' && performance.now) ? performance.now() : Date.now();
    // drop expired entries
    for (let i = _0xgoldHistory.length - 1; i >= 0; i--) {
      if (now - _0xgoldHistory[i].ts > _0xGOLD_WINDOW_MS) _0xgoldHistory.splice(i, 1);
    }
    const delta = next - curr;
    const cap = Math.max(5000, curr * 0.25);
    let sum = 0;
    for (let i = 0; i < _0xgoldHistory.length; i++) sum += _0xgoldHistory[i].delta;
    if (sum + delta > cap) {
      // Rate limit exceeded — reject the entire write.
      return curr;
    }
    _0xgoldHistory.push({ ts: now, delta });
    return next;
  }

  Object.defineProperty(globalThis, 'gold', {
    get: function() { return _0xaudit('g', _0x1a2b, _0x7a8b); },
    set: function(_0xv) {
      if (!Number.isFinite(_0xv)) return; // S-CRIT-4 FIX: reject NaN/Infinity
      // BUGFIX: clamp (not reject) oversized writes. Rejecting destroyed any
      // legitimate single reward above the threshold (boss jackpot / event
      // bonus) while addGold still counted it into stats.goldEarned, so the
      // stats screen showed gold the player never received. Clamping keeps
      // the tamper rate limit intact (max +5000 per write) without silently
      // eating legitimate income.
      if (_0xv - _0x1a2b > 5000) _0xv = _0x1a2b + 5000;
      _0xv = _0xgoldRateLimited(_0x1a2b, Math.min(_0xv, 999999));
      _0x1a2b = _0xv; _0x7a8b = _0xa(_0xv);
    },
    configurable: false, enumerable: true
  });

  Object.defineProperty(globalThis, 'score', {
    get: function() { return _0xaudit('s', _0x3c4d, _0x9c0d); },
    set: function(_0xv) {
      if (!Number.isFinite(_0xv)) return;
      // BUGFIX: clamp instead of reject so a legitimate large score award is
      // not silently zeroed (same rationale as gold above).
      if (_0xv - _0x3c4d > 10000) _0xv = _0x3c4d + 10000; // S-CRIT-4 FIX: tightened from 100000
      _0xv = Math.min(_0xv, 99999999);
      _0x3c4d = _0xv; _0x9c0d = _0xa(_0xv);
    },
    configurable: false, enumerable: true
  });

  Object.defineProperty(globalThis, 'highScore', {
    get: function() { return _0x5e6f; },
    set: function(_0xv) {
      // S-CRIT-3 FIX: cap + finite check + monotonic increase (no downgrade from tamper).
      if (!Number.isFinite(_0xv)) return;
      _0xv = Math.max(0, Math.min(_0xv, 99999999));
      if (_0xv < _0x5e6f) return; // ignore downgrade attempts
      _0x5e6f = _0xv;
    },
    configurable: false, enumerable: true
  });

  const _0xorigNewGame = window.newGame;
  window.newGame = function() {
    const _0xret = _0xorigNewGame ? _0xorigNewGame.apply(this, arguments) : null;
    if (typeof player !== 'undefined' && player && !player._0xsecured) {
      player._0xsecured = true;
      let _0xhp = player.hp || 100;
      let _0xshp = _0xa(Math.floor(_0xhp));
      Object.defineProperty(player, 'hp', {
        get: function() { return _0xhp; },
        set: function(_0xv) {
          if (!Number.isFinite(_0xv)) return;
          // L-HIGH-3 FIX: tighten threshold from 5x to 1.5x maxHp — still allows
          // legitimate overheal/buff stacks but blocks console `player.hp = 9999`.
          if (player.maxHp && _0xv > player.maxHp * 1.5) _0xv = player.maxHp;
          _0xhp = _0xv; _0xshp = _0xa(Math.floor(_0xv));
        },
        configurable: false, enumerable: true
      });
    }
    return _0xret;
  };

  // DevTools blocking removed for CrazyGames QA/debug friendliness.
})();

// FPS cap — render is throttled, game logic runs full speed.
let fpsCap=Number.isFinite(savedSettings.fpsCap)?savedSettings.fpsCap:60;
let lastRenderTs=0;
let formWipe=null; // boss form-transition laser glitch wipe
let transitionTimer=0;
const SceneManager={
  nextState:null,
  onCommit:null,
  duration:0,
  transitionTo(nextState, opts={}){
    const duration=clamp(Number.isFinite(opts.duration)?opts.duration:1200,400,1500);
    this.nextState=nextState;
    this.onCommit=typeof opts.onCommit==='function'?opts.onCommit:null;
    this.duration=duration;
    transitionTimer=duration;
    __npTransitionGameplayHold=true;
    formWipe={t:0,duration:duration,lead:Math.max(150,Math.min(260,Math.round(duration*0.14))),committed:false};
  },
  commit(){
    if(typeof this.onCommit==='function'){
      const fn=this.onCommit;
      this.onCommit=null;
      try{fn();}catch(e){}
    }
    if(this.nextState){state=this.nextState;}
    this.nextState=null;
  }
};

function tickSceneTransition(dt){
  if(transitionTimer>0){
    transitionTimer=Math.max(0,transitionTimer-dt*16.67);
    if(__npTransitionGameplayHold && formWipe && !formWipe.committed && transitionTimer<=formWipe.lead){
      __npTransitionGameplayHold=false;
      formWipe.committed=true;
      SceneManager.commit();
    }else if(transitionTimer<=0){
      __npTransitionGameplayHold=false;
      SceneManager.commit();
    }
  }
  if(formWipe){
    formWipe.t+=dt*16.67;
    if(formWipe.t>=formWipe.duration)formWipe=null;
  }
}
// pending pool of boss-skill offers// pending pool of boss-skill offers
let pendingBossPool=[];
let lastOfferFromPool=[];
// reroll state
let rerollCount=0;
const REROLL_BASE_COST=30; // lowered because boss-only gold income
const STAT_LIMITS={dodge:0.85,critChance:0.9,armor:60,lifesteal:8,shieldRegen:5,manaRegen:5,engineer:3,speed:8,thorns:1.5};
function capPlayerStats(){if(!player)return;player.dodge=clamp(player.dodge||0,0,STAT_LIMITS.dodge);player.critChance=clamp(player.critChance||0,0,STAT_LIMITS.critChance);player.armor=clamp(player.armor||0,0,STAT_LIMITS.armor);player.lifesteal=clamp(player.lifesteal||0,0,STAT_LIMITS.lifesteal);player.shieldRegen=clamp(player.shieldRegen||0,0,STAT_LIMITS.shieldRegen);player.manaRegen=clamp(player.manaRegen||0,0,STAT_LIMITS.manaRegen);player.engineer=clamp(player.engineer||1,0.5,STAT_LIMITS.engineer);player.speed=clamp(player.speed||3.4,1,STAT_LIMITS.speed);player.thorns=clamp(player.thorns||0,0,STAT_LIMITS.thorns);}
function engineerEff(){return clamp(player&&player.engineer||1,0.5,STAT_LIMITS.engineer);}
let _phantomWasActive=false; // tracks Phantom Rush active state for wall push-out
let weather='clear',weatherTimer=0,lightningFlash=0;
let eliteChance=0,pendingLevelUpCount=0;

// The ARSENAL achievement deliberately requires an expanded weapon set, not only the starter pair.
const __NP_ARSENAL_ACHIEVEMENT_MIN_WEAPONS=3;
// Achievements
const ACHIEVE_LIST=[
  {id:'first_strike',name:'FIRST STRIKE',desc:'Complete your first takedown',progressSource:'kills',progressTarget:1},
  {id:'wave5',name:'SURVIVOR',desc:'Reach wave 5',progressSource:'wave',progressTarget:5},
  {id:'wave10',name:'VETERAN',desc:'Reach wave 10',progressSource:'wave',progressTarget:10},
  {id:'boss1',name:'BOSS BREAKER',desc:'Defeat your first boss',progressSource:'bossKills',progressTarget:1},
  {id:'combo10',name:'COMBO MASTER',desc:'Get a 10x combo',progressSource:'maxCombo',progressTarget:10},
  {id:'gold100',name:'WEALTHY',desc:'Earn 100 gold total',progressSource:'goldEarned',progressTarget:100},
  {id:'level10',name:'ASCENDED',desc:'Reach level 10',progressSource:'level',progressTarget:10},
  {id:'score5000',name:'HIGH SCORER',desc:'Score 5000 points',progressSource:'score',progressTarget:5000},
  {id:'rocket_unlock',name:'HEAVY ARMS',desc:'Unlock the Rocket Launcher'},
  {id:'rail_unlock',name:'LIGHTNING ROD',desc:'Unlock the Railgun'},
  {id:'no_hit_wave',name:'UNTOUCHABLE',desc:'Complete a wave without taking damage'},
  {id:'wave20',name:'IMMORTAL',desc:'Reach wave 20',progressSource:'wave',progressTarget:20},
  {id:'kills500',name:'OVERRUN',desc:'Defeat 500 enemies in one run',progressSource:'kills',progressTarget:500},
  {id:'score10000',name:'LEGENDARY',desc:'Score 10000 points',progressSource:'score',progressTarget:10000},
  {id:'all_weapons',name:'ARSENAL',desc:'Use every unlocked weapon (minimum 3) in one run',progressSource:'weapons'},
  {id:'combo20',name:'UNSTOPPABLE',desc:'Get a 20x combo',progressSource:'maxCombo',progressTarget:20},
  {id:'daily_contract',name:'DAILY DRIVER',desc:'Complete a daily contract',progressSource:'dailyContract'},
  {id:'daily_streak7',name:'DEDICATED',desc:'Complete daily contracts on 7 consecutive UTC days',progressSource:'dailyStreak',progressTarget:7},
  {id:'daily_streak30',name:'DAILY LEGEND',desc:'Complete daily contracts on 30 consecutive UTC days',progressSource:'dailyStreak',progressTarget:30},
];
// Storage is untrusted: copy only own, literal-true flags from the catalog. This
// prevents inherited __proto__ data from pre-unlocking achievements or hiding them.
function __npSanitizeAchievementFlags(raw){
  const safe=Object.create(null);
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return safe;
  for(const {id} of ACHIEVE_LIST){
    try{if(Object.getOwnPropertyDescriptor(raw,id)?.value===true)safe[id]=true;}catch(_){}
  }
  return safe;
}
const achievements=__npSanitizeAchievementFlags(loadJSON(STORE.achieve,{}));
function __npAchievementProgress(a){
  if(!a||!a.progressSource)return null;
  let value=0,target=a.progressTarget;
  try{
    switch(a.progressSource){
      case'kills':value=stats&&stats.kills;break;
      case'bossKills':value=stats&&stats.bossKills;break;
      case'maxCombo':value=stats&&stats.maxCombo;break;
      case'goldEarned':value=stats&&stats.goldEarned;break;
      case'wave':value=waveNum;break;
      case'level':value=player&&player.level;break;
      case'score':value=score;break;
      case'weapons':
        if(player){
          const available=__npAvailableWeapons(player),used=__npSanitizeWeaponsUsed(player.weaponsUsed,player);
          target=Math.max(__NP_ARSENAL_ACHIEVEMENT_MIN_WEAPONS,available.length);
          value=available.reduce((count,id)=>count+(used.has(id)?1:0),0);
        }else return null;
        break;
      case'dailyContract':
        if(dailyContract&&dailyContract.contract){target=dailyContract.contract.target;value=dailyContract.progress;}
        break;
      case'dailyStreak':
        if(dailyContract)value=__npDailyStreakCount(dailyContract.completedDates,dailyContract.date);
        break;
      default:return null;
    }
  }catch(_){return null;}
  if(!Number.isSafeInteger(target)||target<=0)return null;
  const current=Number.isFinite(value)?Math.floor(value):0;
  return{current:Math.max(0,Math.min(target,current)),target};
}
let __npAchievementLockedOnly=false;
function __npToggleAchievementGallery(){const panel=document.getElementById('achievementPanel');if(panel)panel.classList.toggle('collapsed');renderAchievementGallery();}
function __npToggleAchievementLockedOnly(){__npAchievementLockedOnly=!__npAchievementLockedOnly;renderAchievementGallery();}
function renderAchievementGallery(){
  const panel=document.getElementById('achievementPanel'),body=document.getElementById('achievementBody');
  const title=document.getElementById('achievementTitle'),toggle=document.getElementById('achievementToggle');
  const filter=document.getElementById('achievementFilterToggle');
  if(!panel||!body||!title||!toggle||!filter)return;
  const collapsed=panel.classList.contains('collapsed');
  const unlocked=ACHIEVE_LIST.reduce((count,a)=>count+(achievements[a.id]===true?1:0),0);
  title.textContent=TT('ACHIEVEMENTS')+' · '+unlocked+'/'+ACHIEVE_LIST.length;
  toggle.textContent=TT(collapsed?'VIEW':'HIDE');
  toggle.setAttribute('aria-expanded',collapsed?'false':'true');
  body.setAttribute('aria-hidden',collapsed?'true':'false');
  filter.textContent=TT(__npAchievementLockedOnly?'SHOW ALL':'LOCKED ONLY');
  filter.setAttribute('aria-label',TT(__npAchievementLockedOnly?'Show all achievements':'Show locked achievements only'));
  filter.setAttribute('aria-pressed',__npAchievementLockedOnly?'true':'false');
  toggle.onclick=__npToggleAchievementGallery;
  filter.onclick=__npToggleAchievementLockedOnly;
  if(collapsed)return;
  const visible=__npAchievementLockedOnly?ACHIEVE_LIST.filter(a=>achievements[a.id]!==true):ACHIEVE_LIST;
  const progressValues=visible.map(__npAchievementProgress);
  const renderKey=currentLang+':'+(__npAchievementLockedOnly?'locked':'all')+':'+ACHIEVE_LIST.map(a=>achievements[a.id]===true?'1':'0').join('')+':'+progressValues.map(p=>p?p.current+'/'+p.target:'-').join(',');
  if(body.dataset.renderKey===renderKey&&body.children.length===visible.length)return;
  body.textContent='';
  for(let i=0;i<visible.length;i++){
    const a=visible[i],earned=achievements[a.id]===true,row=document.createElement('div');
    row.className='achievementRow'+(earned?' earned':'');row.dataset.achievementId=a.id;
    const copy=document.createElement('div'),name=document.createElement('strong'),desc=document.createElement('span');
    copy.className='achievementCopy';name.textContent=TT(a.name);desc.textContent=TT(a.desc);
    copy.appendChild(name);copy.appendChild(desc);
    const progress=progressValues[i];
    if(progress){
      const value=earned?progress.target:progress.current,track=document.createElement('div'),fill=document.createElement('span'),label=document.createElement('span');
      track.className='achievementProgress';track.setAttribute('role','progressbar');
      track.setAttribute('aria-label',TT(a.name)+' '+TT('PROGRESS'));track.setAttribute('aria-valuemin','0');
      track.setAttribute('aria-valuemax',String(progress.target));track.setAttribute('aria-valuenow',String(value));
      fill.style.width=(value/progress.target*100)+'%';track.appendChild(fill);
      label.className='achievementProgressValue';label.textContent=TT('PROGRESS')+' · '+value+'/'+progress.target;
      copy.appendChild(track);copy.appendChild(label);
    }
    const status=document.createElement('span');status.className='achievementStatus';status.textContent=TT(earned?'UNLOCKED':'LOCKED');
    row.appendChild(copy);row.appendChild(status);body.appendChild(row);
  }
  body.dataset.renderKey=renderKey;
}
function unlockAchievement(id){
  const a=ACHIEVE_LIST.find(x=>x.id===id);
  if(!a||achievements[id]===true)return false;
  achievements[id]=true;
  try{SFX.achieve();}catch(_){}
  const el=document.getElementById('achieveToast');
  const toastText=TT(a.name)+' — '+TT(a.desc);
  if(el){el.textContent=toastText;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');}
  // The toast is animated-only; without an explicit live region a screen reader
  // never learns that anything was unlocked.
  try{if(typeof announceGameplay==='function')announceGameplay(toastText);}catch(_){}
  saveJSON(STORE.achieve,achievements);
  renderAchievementGallery();
  return true;
}
window.__npRenderAchievementGallery=renderAchievementGallery;
renderAchievementGallery();
function updateHighscoreDisplay(extra){
  const el=document.getElementById('highscoreDisplay');if(!el)return;
  if(highScore>0){el.classList.remove('hidden');el.textContent=TT('BEST SCORE')+': '+highScore+(extra||'');}
  else{el.classList.add('hidden');}
}
updateHighscoreDisplay();
function submitCrazyGamesScoreSafe(currentScore){
  try{
    // Leaderboard intentionally disabled in this build. Cloud-save high score only.
    if(window.__PLATFORM__!=='crazygames'||!window.__cgSDKReady)return;
    const sdk=window.CrazyGames&&window.CrazyGames.SDK;
    // S-HIGH-3 FIX: enforce a hard upper cap (matches the highScore setter cap) and
    // refuse NaN/Infinity. Previously a tampered `score` value (e.g. 99999999) could
    // be submitted to the CrazyGames cloud-save via this function even when the
    // anti-cheat setter had rejected the in-memory write. Now both paths share the
    // same ceiling.
    const raw=Number(currentScore);
    if(!Number.isFinite(raw))return;
    const scoreToSend=Math.max(0,Math.min(Math.floor(raw),99999999));
    if(!sdk||!sdk.data||typeof sdk.data.setItem!=='function')return;
    try{sdk.data.setItem('high_score',String(scoreToSend));}catch(_){}
  }catch(_){}
}

