function newGame(opts){
  runId++;
  window.__advTwisters = undefined;
  // L-HIGH-8 + M-HIGH-3 FIX: clear transition / pending-save / adv-spawn state
  // that previously leaked across runs when newGame was called from
  // clearAllGameData / restoreRunSnapshot / boot. Without these, a stale
  // transitionTimer could block pause/shop panels on the next run, and a
  // pending save could fire after the new run started.
  transitionTimer=0;__npTransitionGameplayHold=false;formWipe=null;
  if(typeof SceneManager!=='undefined'){SceneManager.nextState=null;SceneManager.onCommit=null;SceneManager.duration=0;}
  if(window.__bossTimeouts&&window.__bossTimeouts.length){for(const id of window.__bossTimeouts){try{clearTimeout(id);}catch(_){}}window.__bossTimeouts.length=0;}
  if(window.__cgAdTimers&&window.__cgAdTimers.length){for(const id of window.__cgAdTimers){try{clearTimeout(id);}catch(_){}}window.__cgAdTimers.length=0;}
  // Clear quest-completion timers so they don't fire into the new run (cross-run leak fix)
  __npClearQuestTimers();
  // Reset adventure-mode spawn flags so bosses don't carry over between runs.
  window.__advBoss1Spawned=false;
  window.__advBoss2Spawned=false;
  // Drop any boss-resume request left over from a previous save. If the player
  // continues an unfinished Adventure boss, pauses before the next gameplay
  // update, and then starts a fresh run, the request would otherwise still be
  // queued and the new run's first update would spawn a boss immediately -
  // before it has progressed far enough to deserve one. restoreRunSnapshot()
  // re-arms this after newGame() returns, so Continue still works.
  window.__npResumeBoss=0;
  window.__advUFOActive=false;
  window.__advUFOState=null;
  // Reset pity-counter state used by material drop balancing.
  if(typeof __npMaterialPityKills!=='undefined')__npMaterialPityKills=0;
  if(typeof __npMaterialPityAcc!=='undefined')__npMaterialPityAcc=0;
  try{if(typeof __npSaveIdleId!=='undefined'&&__npSaveIdleId!=null&&'cancelIdleCallback'in window)cancelIdleCallback(__npSaveIdleId);if(typeof __npSaveTimeoutId!=='undefined'&&__npSaveTimeoutId!=null)clearTimeout(__npSaveTimeoutId);if(typeof __npSaveQueued!=='undefined')__npSaveQueued=false;}catch(_){}
  // Cancel any pending cross-cutting timers so they cannot fire into the new run.
  if(typeof __npChromaTimer!=='undefined'&&window.__npChromaTimer){try{clearTimeout(window.__npChromaTimer);}catch(_){}window.__npChromaTimer=null;}
  if(typeof __orientTimers!=='undefined'&&__orientTimers.length){for(const t of __orientTimers){try{clearTimeout(t);}catch(_){}}__orientTimers.length=0;}
  if(typeof _profileSaveTimer!=='undefined'&&_profileSaveTimer){try{clearTimeout(_profileSaveTimer);}catch(_){}_profileSaveTimer=0;}
  initQuestSystem();
  particles=[];bullets=[];ebullets=[];enemies=[];orbs=[];ghosts=[];slashes=[];shocks=[];floaters=[];tracers=[];hazards=[];pickups=[];turrets=[];bossLasers=[];enemyListVersion++;
  // Clear object pools to avoid carrying stale references / heavy state across runs
  // — all five of them. ebulletPool and ghostPool were missed, so a peak-sized
  // enemy-bullet/afterimage allocation (measured: 30 objects) was retained by the
  // menu-to-menu boundary forever instead of being released with the run. The
  // reused objects are safe either way (enemyShot() writes every field it owns),
  // so this is a memory/hygiene fix, not a correctness one.
  bulletPool.length=0;particlePool.length=0;orbPool.length=0;ebulletPool.length=0;ghostPool.length=0;
  // enemies=[] drops the entity list but spatialGrid still links the old objects
  // through _gnext, so gridQuery()/nearestEnemy() would report enemies that are
  // not in this run until the first update() rebuilds it — and update() is
  // skipped entirely while an ad interstitial is up. Verified before the fix:
  // checkGridIntegrity() reported entries>0 with alive=0 after newGame().
  clearGrid();
  // Reset boss-skill pending pool and reroll counter for new run.
  pendingBossPool=[];lastOfferFromPool=[];rerollCount=0;
  // Clear any active form wipe.
  formWipe=null;
  comboState.count=0;comboState.timer=0;comboState.flash=0;comboState.display=0;comboState.shownBanners.clear();resetDpsWindow();screenFlash.alpha=0;resetInput&&resetInput();updateComboUI();
  buildWalls();
  gold=loadNumber(STORE.gold,gold);shopOwned=__npSanitizeShopOwned(loadJSON(STORE.shop,shopOwned));eliteChance=0;weather='clear';weatherTimer=5000;eventType='none';eventTimer=0;eventCooldown=rand(22000,38000);waveDmgTaken=0;
  if (selectedAdventureMap === 'sahara') { weather = 'sandstorm'; weatherTimer = Infinity; }
  player={x:WORLD/2,y:WORLD/2,r:14,speed:3.4,angle:0,hp:100,maxHp:100,mana:100,maxMana:100,manaRegen:0.32,
    shield:0,maxShield:0,shieldRegen:0.08,
    gunRate:230,swordRate:520,rocketRate:1100,railRate:760,fireTimer:0,swordCd:0,rocketCd:0,railCd:0,swingAnim:0,swingDir:1,
    dmg:24,range:1,critChance:0,critMult:2,pierce:0,bounce:0,swordArc:1.6,swordScale:1,whirl:false,poison:0,sunder:0,bleed:0,
    xp:0,xpNext:8,level:1,dashCd:0,dashTime:0,dashDir:{x:0,y:0},multishot:1,lifesteal:0,iframe:0,weapon:'gun',bob:0,dmgFlash:0,thrust:0,
    rocketUnlocked:false,railUnlocked:false,extraLife:false,magnetRange:170,
    speedBuff:0,slowTimer:0,dmgBuff:0,lastMoveMag:0,chainRange:0,chainDmg:0,thorns:0,momentum:0,xpMul:1,dashDmg:false,autoCollect:false,luckyCharm:false,weaponsUsed:new Set(['gun']),orbitalShields:0,orbitalAngle:0,goldMul:1,
    rocketDmgMul:1,rocketRadiusMul:1,rocketCluster:0,railDmgMul:1,railExtraHits:0,railRangeMul:1,
    materials:{bolt:0,screw:0,feather:0,crystal:0,chip:0},passives:{},dashCount:0,engineer:1,revivesUsed:0,
    dodge:0,chill:0,execute:0,adrenaline:0,plasmaDmgMul:1,plasmaAreaMul:1,
    skills:[{name:'TIME FRACTURE',cd:24000,t:0,active:0,cost:MANA_COST.sk0},{name:'NOVA BURST',cd:30000,t:0,cost:MANA_COST.sk1},{name:'PHANTOM RUSH',cd:20000,t:0,active:0,cost:MANA_COST.sk2},{name:'ORBITAL SHIELD',cd:28000,t:0,active:0,cost:MANA_COST.sk3},{name:'PLASMA STORM',cd:35000,t:0,active:0,cost:MANA_COST.sk4}],ultimates:{},ult:null};
  const runClass=opts&&typeof opts==='object'&&__npHasShipClass(opts.shipClass)?opts.shipClass:shipClass;
  __npApplyShipClass(player,runClass);
  cam={x:WORLD/2,y:WORLD/2};camShake=0;hitStop=0;bgPulse=0;spawnTimer=0;gameTime=0;waveTime=0;score=0;waveNum=1;
  bossActive=false;bossRef=null;upgradeChoices=[];bossReward=false;cutscene=null;slowmo=1;zoom=1;
  // zoom and the camera were just reset; if this newGame() ran in the middle of a frame
  // (a player death inside update()), the shared w2s/vis cache still holds the boss
  // cutscene's zoom=1.5. Re-mark it so the next transform call refreshes it.
  __npW2SDirty=true;
  _phantomWasActive=false;
  streakCount=0;streakTimer=0;firstStrike=false;aceWindow=0;aceKills=0;
  // dmgByCause is allocated up front (12 numeric keys) so the stats panel and the death
  // screen can read a fixed shape without a null branch, and the serialiser never has to
  // invent it. __npDmgTable() lives beside the damage path.
  stats={dmgDealt:0,dmgTaken:0,kills:0,bossKills:0,upgrades:{},goldEarned:0,maxCombo:0,dmgByCause:__npDmgTable()};
  pendingLevelUpCount=0;
  (document.getElementById('slotRocket')||__npNullEl).classList.add('locked');const sr=document.getElementById('slotRail');if(sr)sr.classList.add('locked');applyOwnedShopToPlayer();
  if(typeof advBadges!=='undefined'){
    if(advBadges.mutated>0){player.maxHp*=(1+advBadges.mutated*0.15);player.hp=player.maxHp;player.dmg*=(1+advBadges.mutated*0.15);}
    if(advBadges.sahara>0){player.speed*=(1+advBadges.sahara*0.15);player.dodge=clamp((player.dodge||0)+advBadges.sahara*0.15,0,STAT_LIMITS.dodge);}
  }
  // Apply unlocked artifact buffs (mutated core, sahara eye) to the fresh player.
  // BUG FIX: applyArtifacts was defined but never called — artifact buffs never took effect.
  try{applyArtifacts();}catch(_){}
  // Persistent badge/artifact multipliers are applied after shop upgrades; re-enforce the shared stat limits last.
  capPlayerStats();
  player.hp=min(player.hp,player.maxHp);
  window.setWeapon('gun');setPhase();(document.getElementById('bossBar')||__npNullEl).classList.remove('show');
}

let frameShakeX=0,frameShakeY=0;
// World -> screen transform.
//
// These are the hottest functions in the renderer: they are called for every
// enemy, ghost, bullet, particle and HUD marker - several hundred times per
// frame in a busy wave. The previous implementation re-derived the same four
// constants (cam.x, cam.y, zoom, frameShake) on EVERY call, each guarded by its
// own Number.isFinite, and wrapped the whole thing in try/catch. Profiling put
// w2sx+w2sy at ~12.5% of total combat time.
//
// The camera, zoom and shake are written during update(), then used by both the
// game logic and the renderer, so the coefficients are refreshed once at the
// start of each frame (__npW2SDirty is set in tickGame) and every transform
// afterwards is two multiplies and two adds. The finite guards still run, but
// once per frame instead of once per call.
let __npW2Sx=1,__npW2Sox=VW/2,__npW2Sy=1,__npW2Soy=VH/2;
// Viewport bounds in world units, derived from cam/zoom/VW/VH. Used by vis()
// (called per enemy/particle every frame) so those calls stop re-deriving them.
let __npViewL=-Infinity,__npViewR=Infinity,__npViewT=-Infinity,__npViewB=Infinity;
// Invalidation flag. cam/zoom/VW/VH are module-level and written from many
// places, so instead of hunting every writer we recompute at most once per
// frame: tickGame() sets __npW2SDirty=true and the first transform call in the
// frame refreshes the cache. Subsequent calls are pure arithmetic. (An earlier
// version compared all five inputs on every call - that cost more than the work
// it saved and profiling showed it at 11% of frame time.)
let __npW2SDirty=true;
function __npViewRefresh(){
  const z=Number.isFinite(zoom)?zoom:1;
  const cx=cam&&Number.isFinite(cam.x)?cam.x:0;
  const cy=cam&&Number.isFinite(cam.y)?cam.y:0;
  const sx=Number.isFinite(frameShakeX)?frameShakeX:0;
  const sy=Number.isFinite(frameShakeY)?frameShakeY:0;
  __npW2Sx=z;__npW2Sox=VW/2-cx*z+sx;
  __npW2Sy=z;__npW2Soy=VH/2-cy*z+sy;
  // The viewport bounds need a strictly positive zoom: the visible half-width is
  // VW/2/z, so z===0 would make it Infinity and vis() would call everything
  // on-screen. w2s() historically accepted any finite zoom while vis() required
  // a positive one; keep that distinction rather than quietly loosening vis().
  const zv=z>0?z:1;
  const hw=VW/2/zv, hh=VH/2/zv;
  __npViewL=cx-hw;__npViewR=cx+hw;__npViewT=cy-hh;__npViewB=cy+hh;
  __npW2SDirty=false;
}
__npViewRefresh();
// QA view of the shared transform cache: `dirty` is the invalidation flag, bounds are the
// cached viewport. Used to prove that mid-frame camera/zoom writers (die(), newGame())
// actually invalidate it instead of leaving one frame drawn with stale coefficients.
window.__npViewCacheInfo=function(){return {dirty:__npW2SDirty,zoom:zoom,camX:cam&&cam.x,camY:cam&&cam.y,l:__npViewL,r:__npViewR,t:__npViewT,b:__npViewB};};
function w2sx(x){
  if(__npW2SDirty)__npViewRefresh();
  const v=Number.isFinite(x)?x:0;
  const out=v*__npW2Sx+__npW2Sox;
  return out>=0||out<0?out:VW/2; // NaN-safe: both comparisons false for NaN
}
function w2sy(y){
  if(__npW2SDirty)__npViewRefresh();
  const v=Number.isFinite(y)?y:0;
  const out=v*__npW2Sy+__npW2Soy;
  return out>=0||out<0?out:VH/2;
}
const mouse={x:VW/2,y:VH/2,down:false,trail:[]};

const minimapCv=document.getElementById('minimap');
const minimapCtx=minimapCv ? minimapCv.getContext('2d') : null;
mobileLowPerf=typeof savedSettings.mobileLowPerf==='boolean'?savedSettings.mobileLowPerf:false;
mobileMode=typeof savedSettings.mobileMode==='boolean'?savedSettings.mobileMode:(matchMedia('(pointer: coarse)').matches||('ontouchstart' in window));
leftHanded=!!savedSettings.leftHanded;
mobileCombatScale=Number.isFinite(savedSettings.mobileCombatScale)?savedSettings.mobileCombatScale:1.0;
mobileOpacity=Number.isFinite(savedSettings.mobileOpacity)?savedSettings.mobileOpacity:0.65;
const mobileInput={moveX:0,moveY:0,aimX:1,aimY:0,aimActive:false,fire:false};
const comboState={count:0,timer:0,flash:0,display:0,shownBanners:new Set()};
let waveDmgTaken=0;
let currentHowtoMode='';
let __npKeybindCaptureAction=null,__npKeyBindingStatusKey='';

function __npKeyBindingLabel(id){
  const action=__npKeyBindingActions.find(item=>item.id===id),code=action&&keyBindings[action.id];
  if(code==='Space')return'SPACE';
  if(code==='ArrowUp')return'↑';if(code==='ArrowDown')return'↓';if(code==='ArrowLeft')return'←';if(code==='ArrowRight')return'→';
  if(code&&code.startsWith('Key'))return code.slice(3);
  if(code&&code.startsWith('Digit'))return code.slice(5);
  return'';
}
function __npFormatKeyHintHtml(html){
  if(typeof html!=='string')return'';
  const label=id=>__npKeyBindingLabel(id);
  const move=['moveUp','moveLeft','moveDown','moveRight'].map(label).join('/');
  const weapons=['weaponToggle','weapon1','weapon2','weapon3','weapon4'].map(label).join('/');
  const skills=['skill1','skill2','skill3','skill4','skill5'].map(label).join('/');
  const replace=(text,value)=>{html=html.split('<b>'+text+'</b>').join('<b>'+value+'</b>');};
  replace('WASD/Arrows',move+'/Arrows');replace('WASD/Mũi tên',move+'/Mũi tên');replace('WASD',move);replace('SPACE',label('dash'));
  replace('Q/1-4',weapons);replace('Q/1/2/3/4',weapons);replace('E/R/F/G/T',skills);
  for(const [id,old] of [['autoFire','O'],['autoTarget','V'],['skill1','E'],['skill2','R'],['skill3','F'],['skill4','G'],['skill5','T'],['shop','B'],['craft','K']])replace(old,label(id));
  for(const [id,name] of [['skill1','TIME FRACTURE'],['skill2','NOVA BURST'],['skill3','PHANTOM RUSH'],['skill4','ORBITAL SHIELD'],['skill5','PLASMA STORM']]){
    html=html.replace(new RegExp('<b>[^<]* · '+name+'</b>','g'),'<b>'+label(id)+' · '+name+'</b>');
  }
  html=html.replace(/<b>[^<]* · SHOP<\/b>/g,'<b>'+label('shop')+' · SHOP</b>');
  html=html.replace(/<b>[^<]* · CRAFT<\/b>/g,'<b>'+label('craft')+' · CRAFT</b>');
  return html;
}
function __npBuildKeyHints(){
  const key=id=>'<b>'+__npKeyBindingLabel(id)+'</b>',move=['moveUp','moveLeft','moveDown','moveRight'].map(__npKeyBindingLabel).join('/');
  const weapons=['weaponToggle','weapon1','weapon2','weapon3','weapon4'].map(__npKeyBindingLabel).join('/');
  const skills=['skill1','skill2','skill3','skill4','skill5'].map(__npKeyBindingLabel);
  if(currentLang==='vi')return'<span class="hint">'+key('moveUp')+'/'+key('moveLeft')+'/'+key('moveDown')+'/'+key('moveRight')+' Di chuyển</span><span class="hint"><b>LMB</b> Bắn</span><span class="hint"><b>'+__npKeyBindingLabel('dash')+'</b> Dash</span><span class="hint"><b>'+weapons+'</b> Vũ khí</span><span class="hint sk"><b>'+skills[0]+'</b> Time Fracture</span><span class="hint sk"><b>'+skills[1]+'</b> Nova Burst</span><span class="hint sk"><b>'+skills[2]+'</b> Phantom Rush</span><span class="hint sk"><b>'+skills[3]+'</b> Orbital Shield</span><span class="hint sk"><b>'+skills[4]+'</b> Plasma Storm</span><span class="hint"><b>'+__npKeyBindingLabel('shop')+'</b> Shop</span><span class="hint"><b>'+__npKeyBindingLabel('craft')+'</b> Chế tạo</span><span class="hint"><b>TAB</b> Chỉ số</span><span class="hint"><b>ESC</b> Tạm dừng</span>';
  return'<span class="hint"><b>'+move+'</b> Move</span><span class="hint"><b>LMB</b> Attack</span><span class="hint"><b>'+__npKeyBindingLabel('dash')+'</b> Dash</span><span class="hint"><b>'+weapons+'</b> Weapon</span><span class="hint sk"><b>'+skills[0]+'</b> Time Fracture</span><span class="hint sk"><b>'+skills[1]+'</b> Nova Burst</span><span class="hint sk"><b>'+skills[2]+'</b> Phantom Rush</span><span class="hint sk"><b>'+skills[3]+'</b> Orbital Shield</span><span class="hint sk"><b>'+skills[4]+'</b> Plasma Storm</span><span class="hint"><b>'+__npKeyBindingLabel('shop')+'</b> Shop</span><span class="hint"><b>'+__npKeyBindingLabel('craft')+'</b> Craft</span><span class="hint"><b>TAB</b> Stats</span><span class="hint"><b>ESC</b> Pause</span>';
}
function refreshKeyHints(){
  const howto=document.getElementById('howto');
  if(howto){const next=mobileMode?L('HINT_MOBILE'):__npFormatKeyHintHtml(L('HINT_PC'));if(howto.innerHTML!==next)howto.innerHTML=next;currentHowtoMode=next;}
  const hints=document.getElementById('hints'),hintHtml=__npBuildKeyHints();if(hints&&hints.innerHTML!==hintHtml)hints.innerHTML=hintHtml;
  const skillInfo=document.getElementById('skillInfo');if(skillInfo&&skillInfo.innerHTML){const next=__npFormatKeyHintHtml(skillInfo.innerHTML);if(skillInfo.innerHTML!==next)skillInfo.innerHTML=next;}
  for(let i=0;i<5;i++){
    const el=document.getElementById('sk'+i);if(!el)continue;
    const id='skill'+(i+1),label=__npKeyBindingLabel(id),skillName=['TIME FRACTURE','NOVA BURST','PHANTOM RUSH','ORBITAL SHIELD','PLASMA STORM'][i],title=skillName+' ('+label+')',aria=L('CONTROL_SKILL_'+(i+1))+' ('+label+')';
    const kb=el.querySelector('.kb');if(kb&&kb.textContent!==label)kb.textContent=label;
    if(el.title!==title)el.title=title;if(el.getAttribute('aria-label')!==aria)el.setAttribute('aria-label',aria);
  }
  const slots=[['slotGun','weapon1','GUN'],['slotSword','weapon2','SWORD'],['slotRocket','weapon3','ROCKET LAUNCHER'],['slotRail','weapon4','RAILGUN']];
  for(const [id,bind,name] of slots){const el=document.getElementById(id);if(!el)continue;const key=__npKeyBindingLabel(bind),k=el.querySelector('.k'),aria='Equip '+name+' (slot '+key+')';if(k&&k.textContent!==key)k.textContent=key;if(el.getAttribute('aria-label')!==aria)el.setAttribute('aria-label',aria);}
  const tut=document.getElementById('tutorialPanel');if(tut&&tut.classList.contains('show')&&typeof renderTutorialPanel==='function')renderTutorialPanel();
}
function refreshHowto(){refreshKeyHints();}
function refreshKeyBindingsUI(){
  const list=document.getElementById('keyBindingList');if(!list)return;
  const panel=document.getElementById('keyBindingsPanel'),toggle=document.getElementById('controlsToggle');
  // Keep the settings menu light at boot: the 19 binding rows are only needed
  // after the user opens the disclosure. Labels and disclosure state below are
  // still synchronized while closed; opening it builds the rows once.
  if(list.dataset.built!=='1'&&(!panel||!panel.hidden)){
    const fragment=document.createDocumentFragment();
    for(const action of __npKeyBindingActions){
      const row=document.createElement('div');row.className='keyBindingRow';row.dataset.bindingRow=action.id;
      const label=document.createElement('span');label.className='keyBindingLabel';label.textContent=L(action.label);
      const button=document.createElement('button');button.type='button';button.className='togBtn keyBindingButton';button.dataset.bindAction=action.id;
      row.appendChild(label);row.appendChild(button);fragment.appendChild(row);
    }
    list.replaceChildren(fragment);list.dataset.built='1';
  }
  if(list.dataset.built==='1')for(const action of __npKeyBindingActions){
    const row=list.querySelector('[data-binding-row="'+action.id+'"]'),button=row&&row.querySelector('button'),label=row&&row.querySelector('.keyBindingLabel');if(!button)continue;
    if(label&&label.textContent!==L(action.label))label.textContent=L(action.label);
    const capturing=__npKeybindCaptureAction===action.id,key=capturing?L('PRESS_A_KEY'):__npKeyBindingLabel(action.id);
    const accessible=L(action.label)+': '+key;
    if(button.textContent!==key)button.textContent=key;
    if(button.getAttribute('aria-label')!==accessible)button.setAttribute('aria-label',accessible);
    __npSetPressedState(button,capturing);row.classList.toggle('capturing',capturing);
  }
  const title=document.getElementById('keyBindingTitle');if(title)title.textContent=L('KEYBOARD_CONTROLS');
  const help=document.getElementById('keyBindingHelp');if(help)help.textContent=L('KEY_BINDING_HELP');
  const fixed=document.getElementById('fixedControlsHint');if(fixed)fixed.textContent=L('FIXED_KEYS');
  const reset=document.getElementById('resetKeyBindingsBtn');if(reset)reset.textContent=L('RESTORE_DEFAULTS');
  const status=document.getElementById('keyBindingStatus');if(status)status.textContent=__npKeyBindingStatusKey?L(__npKeyBindingStatusKey):'';
  if(toggle){toggle.textContent=L('EDIT_CONTROLS');toggle.setAttribute('aria-expanded',panel&&!panel.hidden?'true':'false');}
}
function __npSetPressedState(el,pressed){if(!el)return;const value=pressed?'true':'false';if(el.getAttribute('aria-pressed')!==value)el.setAttribute('aria-pressed',value);}
function updateMobileLabel(){const b=document.getElementById('mobileToggle');if(b){b.textContent=TT(mobileMode?'MOBILE ON':'MOBILE OFF');b.classList.toggle('on',mobileMode);__npSetPressedState(b,mobileMode);}}
function syncElementDisplays() {
  const ui=document.getElementById('mobileUI');
  let panelOpen = false;
  if (typeof __npPanels !== 'undefined') {
    for (let i = 0; i < __npPanels.length; i++) {
      if (__npPanels[i].classList.contains('show')) { panelOpen = true; break; }
    }
  }
  const showMobile = mobileMode && state === 'playing' && !panelOpen;
  if(ui){
    ui.style.display = showMobile ? 'block' : 'none';
    // Keep aria-hidden in sync with what is actually reachable. It was
    // hard-coded to "true" in the markup and never cleared, so assistive tech
    // (and Playwright's visibility check) treated the visible in-game mobile
    // controls as hidden.
    const ariaHidden = showMobile ? 'false' : 'true';
    if(ui.getAttribute('aria-hidden') !== ariaHidden) ui.setAttribute('aria-hidden', ariaHidden);
  }
  
  const hud = document.getElementById('hud');
  const bars = document.getElementById('bars');
  const weapon = document.getElementById('weapon');
  const skills = document.getElementById('skills');
  const hints = document.getElementById('hints');
  const weaponCD = document.getElementById('weaponCD');
  const dpsMeter = document.getElementById('dpsMeter');
  const killCounter = document.getElementById('killCounter');
  const upgradeList = document.getElementById('upgradeList');
  const minimap = document.getElementById('minimap');
  
  const showHUD = (state === 'playing' || state === 'levelup') && !panelOpen;
  
  if (hud) hud.style.display = showHUD ? 'block' : 'none';
  if (bars) bars.style.display = showHUD ? 'block' : 'none';
  if (weaponCD) weaponCD.style.display = showHUD ? 'block' : 'none';
  if (dpsMeter) dpsMeter.style.display = showHUD ? 'block' : 'none';
  if (killCounter) killCounter.style.display = showHUD ? 'flex' : 'none';
  if (upgradeList) upgradeList.style.display = showHUD ? 'flex' : 'none';
  if (minimap) minimap.style.display = showHUD ? 'block' : 'none';
  
  if (!mobileMode) {
    if (weapon) weapon.style.display = showHUD ? 'flex' : 'none';
    if (skills) skills.style.display = showHUD ? 'flex' : 'none';
    if (hints) hints.style.display = showHUD ? 'flex' : 'none';
  } else {
    if (weapon) weapon.style.display = 'none';
    if (skills) skills.style.display = 'none';
    if (hints) hints.style.display = 'none';
  }
}
function syncPlatformButtons(){
  // Clean submission build: leaderboard UI is removed until CrazyGames enables it.
}

// Cached once; called from syncUIState() every frame. Previously 1 DOM query +
// 1 classList + 2 attribute/style writes per frame with unchanged values.
const __npSplashEl=document.getElementById('splash');
let __npSplashActive=null;
function syncSplashVisibility(){
  const splash=__npSplashEl;
  if(!splash) return;
  const active = state === 'menu';
  if(active===__npSplashActive) return;
  __npSplashActive=active;
  splash.classList.toggle('hide', !active);
  splash.setAttribute('aria-hidden', active ? 'false' : 'true');
  splash.style.pointerEvents = active ? '' : 'none';
  if(!active) splash.classList.remove('behind');
  else{renderDailyContract();renderAchievementGallery();}
}

function openLeaderboardSafe(){
  // Leaderboard intentionally disabled in this build.
  return false;
}

// P-CRIT-1 FIX: cache the panel elements queried every frame. The previous
// implementation ran document.querySelector with an 8-class compound selector
// every frame, plus document.getElementById('mobileUI') and getAttribute('data-state').
// We now resolve the panel references once and do a cheap .classList.contains check.
const __npPanels = (function(){
  const ids = ['pause','settings','shopPanel','craftPanel','statPanel','overlay','tutorialPanel','deathOverlay'];
  const arr = [];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) arr.push(el);
  }
  return arr;
})();
const __npMobileUI = document.getElementById('mobileUI');
let __npLastDataState = null;
let __npLastPanelOpen = false;
// syncUIState() runs on EVERY frame. classList.toggle/setAttribute are DOM
// mutations even when the resulting state is identical, and each one dirties
// style recalculation for the whole document — the most expensive per-frame
// work in this game outside of canvas painting. Guard on the observed value so
// a steady frame performs zero mutations.
let __npLastGameCursor=null,__npLastPanelOpenClass=null,__npLastMobileOverlayHidden=null;
// Panel visibility cache. Scanning 8 panels with classList.contains() on every
// frame cost 8 DOM calls/frame forever. Panels only change on user input, so we
// rescan when recorded state changes (see notePanelVisibility below) and expose
// a forced rescan for tests.
let __npPanelOpenCached = false;
function __npRescanPanelVisibility(){
  let open = false;
  for (let i = 0; i < __npPanels.length; i++) {
    if (__npPanels[i].classList.contains('show')) { open = true; break; }
  }
  __npPanelOpenCached = open;
  return open;
}
// Panels are opened/closed through classList in ~40 places, so the cache is
// kept exact with a MutationObserver on the `class` attribute of the tracked
// panels. Observer callbacks run as a microtask at the end of the task that
// mutated the DOM, which is always before the next animation frame — so the
// next syncUIState() sees the correct value without scanning every frame.
(function observePanelVisibility(){
  const targets = __npPanels.slice();
  if (typeof MutationObserver === 'function') {
    const obs = new MutationObserver(function (records) {
      for (let i = 0; i < records.length; i++) {
        if (records[i].attributeName === 'class') { __npRescanPanelVisibility(); return; }
      }
    });
    for (const el of targets) obs.observe(el, { attributes: true, attributeFilter: ['class'] });
  }
  __npRescanPanelVisibility();
})();
function syncUIState(){
  const panelOpen = __npPanelOpenCached;
  const body=document.body;
  const wantCursor=!mobileMode&&state==='playing'&&!panelOpen;
  if(wantCursor!==__npLastGameCursor){body.classList.toggle('game-cursor',wantCursor);__npLastGameCursor=wantCursor;}
  const wantPanelOpen=panelOpen||state==='paused';
  if(wantPanelOpen!==__npLastPanelOpenClass){body.classList.toggle('panel-open',wantPanelOpen);__npLastPanelOpenClass=wantPanelOpen;}
  if(__npMobileUI){
    if(panelOpen!==__npLastMobileOverlayHidden){
      __npMobileUI.style.opacity=panelOpen?'0':'';
      __npMobileUI.style.pointerEvents=panelOpen?'none':'';
      __npLastMobileOverlayHidden=panelOpen;
    }
  }
  if(body.getAttribute('data-state')!==state)body.setAttribute('data-state',state);
  syncSplashVisibility();
  if(__npLastDataState!==state || __npLastPanelOpen!==panelOpen){
    __npLastDataState=state;
    __npLastPanelOpen=panelOpen;
    syncElementDisplays();
  }
  syncPlatformButtons();
}

function syncMobileUI(){
  document.body.classList.toggle('mobile-mode',mobileMode);
  if(typeof leftHanded!=='undefined')document.body.classList.toggle('left-handed',leftHanded);
  syncUIState();
  syncElementDisplays();
  if(minimapCv&&(state==='menu'))minimapCv.style.display='none';
  syncPlatformButtons();
  updateMobileLabel();
  refreshHowto();
  if(typeof window.updateMobileLayoutVars==='function')window.updateMobileLayoutVars();
}
function setMobileMode(on){mobileMode=!!on;syncMobileUI();window.resize();if(!mobileMode){mobileInput.moveX=mobileInput.moveY=0;mobileInput.aimActive=false;mobileInput.fire=false;}}
syncMobileUI();

function normalizeDecorativeEmoji(root=document){
  const selector='.mIco,.wslot>span:first-child,.skill>span:first-child,.card .ico,.shopItem .sIco,.recipe .rIco,.artIco';
  const nodes=(root.matches&&root.matches(selector))?[root]:Array.from(root.querySelectorAll?root.querySelectorAll(selector):[]);
  for(const el of nodes){
    if(el.dataset&&el.dataset.emojiNormalized==='1')continue;
    for(const n of Array.from(el.childNodes)){
      if(n.nodeType!==Node.TEXT_NODE)continue;
      n.nodeValue=n.nodeValue.replace(/([\u2600-\u27BF]|[\u{1F000}-\u{1FAFF}])(?!\uFE0F)/gu,'$1\uFE0F');
    }
    if(el.dataset)el.dataset.emojiNormalized='1';
  }
}
normalizeDecorativeEmoji();
new MutationObserver(muts=>{for(const m of muts){for(const n of m.addedNodes){if(n.nodeType===1)normalizeDecorativeEmoji(n);}}}).observe(document.body,{childList:true,subtree:true});

// FEATURE: the player's difficulty CHOICE for persistence (see saveSettings).
// Separate from the run's live `difficulty` because startFreshRun() overrides
// that to NORMAL for Adventure runs. Only the difficulty buttons and the
// validated boot restore write this.
let __npDifficultyPref=1;
window.__npSetDifficultyPref=function(d){if(Number.isInteger(d)&&d>=0)__npDifficultyPref=d;};
function cycleAutoTargetMode(){
  const modes=['nearest','elite','boss'];
  autoTargetMode=modes[(modes.indexOf(autoTargetMode)+1)%modes.length];
  window.updateSettingsButtons();
  window.saveSettings();
  return autoTargetMode;
}
function saveSettings(){
  if(__npSuppressAutoSave) return;
  const settings={gfx:GFX,shake:screenShakeEnabled,colorIntensity,textScale,highContrast,keyBindings:Object.assign({},keyBindings),vol,sfxVol,autoFire,autoTargetMode,musicWanted,musicMode,musicIndex:currentMusicIndex,mobileMode,mobileLowPerf,fpsCap,lang:currentLang,leftHanded,mobileCombatScale,mobileOpacity,shipClass};
  // FEATURE: remember the last-chosen difficulty and game mode across sessions.
  // The difficulty CHOICE is tracked separately from the active run difficulty:
  // startFreshRun() forces NORMAL for Adventure, and saving the run value would
  // silently erase a HELL preference the player never changed
  // (__npDifficultyPref is only written by the difficulty buttons and the
  // boot-time restoreSessionPrefs in src/15, which re-validates on load).
  settings.difficulty=__npDifficultyPref;
  settings.gameMode=gameMode;
  // Keep the OS default dynamic across reloads until the player explicitly chooses a motion setting.
  if(__npReduceMotionExplicit) settings.reduceMotion=reduceMotion;
  saveJSON(STORE.settings,settings);
}
function setFpsCap(v){
  fpsCap=[30,60,90,120].includes(v)?v:60;
  lastRenderTs=0;
  updateFpsCapButtons();
  window.saveSettings();
}
function updateFpsCapButtons(){
  for(const v of [30,60,90,120]){
    const b=document.getElementById('fpsCap'+v);if(!b)continue;
    b.classList.toggle('on',fpsCap===v);
    b.classList.toggle('sel',fpsCap===v);
    __npSetPressedState(b,fpsCap===v);
  }
}
for(const v of [30,60,90,120]){
  const b=document.getElementById('fpsCap'+v);if(!b)continue;
  b.onclick=()=>setFpsCap(v);
}
function applySettingsVisuals(){document.body.classList.toggle('reduced-motion',reduceMotion);document.body.classList.toggle('high-contrast',highContrast);document.documentElement.style.setProperty('--user-text-scale',String(clamp(textScale,0.85,1.25)));try{if(typeof requestResize==='function')requestResize();}catch(_){}/* native Chrome embedded-sizing API; throws outside an embedded context */const sat=clamp(colorIntensity,0.75,1.25);document.documentElement.style.setProperty('--color-intensity',String(sat));document.body.style.filter=Math.abs(sat-1)>0.01?'saturate('+sat+')':'';}
function updateSettingsButtons(){
  const lpBtn=document.getElementById('mobileLowPerfToggle');if(lpBtn){lpBtn.textContent=TT(mobileLowPerf?'LOW PERF ON':'LOW PERF OFF');lpBtn.classList.toggle('on',mobileLowPerf);lpBtn.style.display=mobileMode?'inline-block':'none';__npSetPressedState(lpBtn,mobileLowPerf);}
  const mS=document.getElementById('mCombatSettingsRow');if(mS){mS.style.display=mobileMode?'flex':'none';}
  const mlh=document.getElementById('mLeftHandToggle');if(mlh){mlh.textContent=TT(leftHanded?'LEFT-HANDED ON':'LEFT-HANDED OFF');mlh.classList.toggle('on',leftHanded);__npSetPressedState(mlh,leftHanded);}
  const msc=document.getElementById('mScaleToggle');if(msc){msc.textContent=TT('SCALE')+': '+Math.round(mobileCombatScale*100)+'%';msc.classList.toggle('on',mobileCombatScale!==1.0);}
  const mop=document.getElementById('mOpacityToggle');if(mop){mop.textContent=TT('OPACITY')+': '+Math.round(mobileOpacity*100)+'%';mop.classList.toggle('on',mobileOpacity!==0.65);}
  document.querySelectorAll('.gfxBtn').forEach(x=>{const selected=+x.dataset.g===GFX;x.classList.toggle('sel',selected);__npSetPressedState(x,selected);});
  const at=document.getElementById('autoToggle');if(at){at.textContent=TT(autoFire?'AUTO-FIRE ON':'AUTO-FIRE OFF');at.classList.toggle('on',autoFire);__npSetPressedState(at,autoFire);}
  const targetToggle=document.getElementById('autoTargetToggle');if(targetToggle){targetToggle.textContent=TT('TARGET: '+autoTargetMode.toUpperCase());targetToggle.classList.toggle('on',autoTargetMode!=='nearest');}
  const st=document.getElementById('screenShakeToggle');if(st){st.textContent=TT(screenShakeEnabled?'SHAKE ON':'SHAKE OFF');st.classList.toggle('on',screenShakeEnabled);__npSetPressedState(st,screenShakeEnabled);}
  const mt=document.getElementById('motionToggle');if(mt){mt.textContent=TT(reduceMotion?'MOTION REDUCED':'MOTION ON');mt.classList.toggle('on',!reduceMotion);__npSetPressedState(mt,reduceMotion);}
  const hc=document.getElementById('highContrastToggle');if(hc){hc.textContent=L(highContrast?'HIGH_CONTRAST_ON':'HIGH_CONTRAST_OFF');hc.classList.toggle('on',highContrast);__npSetPressedState(hc,highContrast);}
  const ct=document.getElementById('colorToggle');if(ct){ct.textContent=TT('COLOR')+' '+Math.round(colorIntensity*100)+'%';ct.classList.toggle('on',colorIntensity>=1);}
  const tt=document.getElementById('textToggle');if(tt){tt.textContent=TT('TEXT')+' '+Math.round(textScale*100)+'%';tt.classList.toggle('on',textScale>1);}
  const lb=document.getElementById('langToggle');if(lb){lb.textContent=''+currentLang.toUpperCase();lb.classList.toggle('on',currentLang==='vi');__npSetPressedState(lb,currentLang==='vi');}
  const vs=document.getElementById('volSlider');if(vs)vs.value=Math.round(vol*100);const ss=document.getElementById('sfxSlider');if(ss)ss.value=Math.round(sfxVol*100);updMusicBtn();renderMusicControls();updateMobileLabel();
  updateFpsCapButtons();refreshKeyBindingsUI();
}
window.applySettingsVisuals();window.updateSettingsButtons();window.applyLang();

// Cached once: previously this ran 4 getElementById calls + 2 classList writes +
// 2 style writes on EVERY frame of every run, even with no combo active.
const __npComboWidget=document.getElementById('comboWidget');
const __npComboTxt=document.getElementById('comboTxt');
const __npComboFill=document.getElementById('comboFill');
let __npComboShown=false,__npComboText=null,__npComboColor=null,__npComboTransform=null;
let __npComboWidgetHasShow=false; // mirror of __npComboWidget.classList.contains('show')
function updateComboUI(){
  const w=__npComboWidget,t=__npComboTxt,f=__npComboFill;
  if(!w||!t||!f)return;
  if(comboState.count<=0){
    if(__npComboShown){w.classList.remove('show');__npComboShown=false;__npComboWidgetHasShow=false;}
    comboState.display=0;return;
  }
  if(!__npComboShown){w.classList.add('show');__npComboShown=true;__npComboWidgetHasShow=true;}
  const txt='COMBO x'+comboState.count;
  if(txt!==__npComboText){t.textContent=txt;__npComboText=txt;}
  const col=comboState.count>=10?'#ff2b2b':(comboState.count>=5?'#ff7b00':'#ffd000');
  if(col!==__npComboColor){t.style.color=col;__npComboColor=col;}
  const tr='scaleX('+clamp(comboState.timer/5000,0,1).toFixed(3)+')';
  if(tr!==__npComboTransform){f.style.transform=tr;__npComboTransform=tr;}}
function registerComboKill(){if(comboState.timer>0){comboState.count++;}else{comboState.count=1;comboState.shownBanners.clear();}
  comboState.timer=5000;comboState.flash=900;comboState.display=1000;
  if(comboState.count>stats.maxCombo)stats.maxCombo=comboState.count;
  __npTrackDailyContract('combo',comboState.count);
  if(comboState.count>=10)unlockAchievement('combo10');
  // Combo mana/XP bonus (gold removed to prevent inflation; boss kills are main income).
  if(comboState.count>0&&comboState.count%10===0){const cxp=Math.ceil(comboState.count*1.5);player.xp+=cxp*(player.xpMul||1);floatText(player.x,player.y-40,'✦ +' + cxp + ' XP','#16c98a',true);SFX.coin();}
  if(comboState.count===5&&!comboState.shownBanners.has(5)){comboState.shownBanners.add(5);player.mana=min(player.maxMana,player.mana+12);showBanner('CHAIN BONUS · MANA','#ffd000');}
  if(comboState.count===10&&!comboState.shownBanners.has(10)){comboState.shownBanners.add(10);player.dmgBuff=Math.max(player.dmgBuff,3500);showBanner('OVERCHARGE · DAMAGE','#ff7b00');flashScreen('#ff7b00',0.12,0.025);}
  if(comboState.count===20&&!comboState.shownBanners.has(20)){comboState.shownBanners.add(20);player.speedBuff=Math.max(player.speedBuff,4500);player.mana=min(player.maxMana,player.mana+25);showBanner('NEON GODLIKE','#ff2bff');ring(player.x,player.y,'#ff2bff',10,420,34);}
  updateComboUI();}
function tickCombo(dt){if(comboState.count<=0)return;trackQuestEvent('combo',{reach:comboState.count});
  if(comboState.timer>0){comboState.timer-=dt*16.67;if(comboState.timer<=0){comboState.timer=0;comboState.count=0;comboState.flash=0;comboState.display=0;comboState.shownBanners.clear();updateComboUI();return;}}
  if(comboState.flash>0){comboState.flash-=dt*16.67;if(comboState.flash<=0)comboState.display=0;}
  if(comboState.display>0){comboState.display-=dt*16.67;if(comboState.display<0)comboState.display=0;}
  updateComboUI();}
function attemptDash(dirX,dirY){if(!player)return false;if(player.dashCd>0)return false;
  // QUEST FIX: the 'DASH TRAINING' quest used to advance BEFORE the direction
  // and mana checks, so spamming dash with no energy (or with no direction)
  // completed the quest without ever dashing. Count only dashes that pay the
  // mana cost and actually start.
  if(!(dirX||dirY))return false;
  if(player.mana<MANA_COST.dash){SFX.nomana();player.dashCd=200;return false;}
  const DASH_SPD=11, DASH_FRAMES=7;
  const dashLen=DASH_SPD*DASH_FRAMES*(player.dashSpeed||1);
  player.mana-=MANA_COST.dash;trackQuestEvent('dash',{use:true});player.dashTime=DASH_FRAMES;player.dashCd=650;player.dashDir={x:dirX,y:dirY};player.iframe=Math.max(player.iframe,14);player.dashCount=(player.dashCount||0)+1;
  if(player.passives&&player.passives.grind_spd&&player.dashCount%5===0){player.speed+=0.05;floatText(player.x,player.y-42,'+0.05 SPD','#16c98a',false);}
  if(player.dashSiphon>0){
    const lv=player.dashSiphon;
    const heal=2+Math.floor(lv/2);
    const manaGain=4+lv*2;
    player.hp=Math.min(player.maxHp,player.hp+heal);
    player.mana=Math.min(player.maxMana,player.mana+manaGain);
    if(lv>=5){player.shield=Math.min(player.maxShield,(player.shield||0)+4);ring(player.x,player.y,'#e0418a',12,44,12);}
    floatText(player.x,player.y-42,'+'+heal+' HP / +'+manaGain+' MP','#e0418a',false);
  }
  burst(player.x,player.y,'#1fb6c9',14,6,28);return true;}
function setupTouchStick(el, onChange, onRelease, fireStick){
  const ui=document.getElementById('mobileUI'),root=document.body;if(!el||!ui||!root)return;const knob=el.querySelector('.knob');
  const stick={id:null,cx:0,cy:0,r:42,homeX:0,homeY:0,floatX:0,floatY:0};
  const side=fireStick?'right':'left';
  // Vị trí gốc (neo theo CSS) của joystick, dùng làm điểm quy chiếu để tính offset "động".
  const syncHome=()=>{
    const rect=el.getBoundingClientRect();
    stick.homeX=rect.left+rect.width*0.5;
    stick.homeY=rect.top+rect.height*0.5;
  };
  const syncBase=()=>{
    const rect=el.getBoundingClientRect();
    const cw=rect.width||el.offsetWidth||132;
    const ch=rect.height||el.offsetHeight||132;
    stick.cx=rect.left + cw*0.5;
    stick.cy=rect.top + ch*0.5;
  };
  const resetBase=()=>{
    knob.style.transform='translate(0px,0px)';
    el.classList.remove('active');
    el.classList.remove('floating');
    // Trả joystick về vị trí neo gốc một cách mượt (CSS transition trên el đảm nhiệm).
    el.style.transform='translate(0px,0px)';
    stick.floatX=0;stick.floatY=0;
    syncBase();
  };
  const apply=(clientX,clientY)=>{
    const dx=clientX-stick.cx,dy=clientY-stick.cy;
    const d=Math.hypot(dx,dy);
    const maxRadius=Math.max(20,stick.r);
    const dead=maxRadius*0.14;
    let nx=0,ny=0,ox=0,oy=0;
    if(d>0.1){
      nx=dx/d;
      ny=dy/d;
    }
    if(d<=maxRadius){
      ox=dx;
      oy=dy;
    }else{
      ox=nx*maxRadius;
      oy=ny*maxRadius;
    }
    knob.style.transform='translate('+Math.round(ox)+'px,'+Math.round(oy)+'px)';
    onChange(nx,ny,Math.min(d/maxRadius,1),d>dead);
  };
  const validTarget=ev=>{const t=ev.target;if(!t||!t.closest)return true;return !t.closest('#overlay.show,#pause.show,#settings.show,#shopPanel.show,#craftPanel.show,#statPanel.show,#cards,button,.mBtn,.menuBtn,.shopItem,.recipe,.card,.gfxBtn,.togBtn,.btn,.dbtn,input,canvas#statPreview');};
  root.addEventListener('pointerdown',ev=>{if(!mobileMode||stick.id!==null||!validTarget(ev)||state!=='playing'||window.__cgIsAdPlaying||window.__cgAdPending||window.__cgInputLocked||window.__cgResuming)return;
    const isTouchOnLeftHalf=ev.clientX<VW*0.5;
    const expectedLeft=typeof leftHanded!=='undefined'&&leftHanded?(side==='right'):(side==='left');
    if(expectedLeft!==isTouchOnLeftHalf)return;
    stick.id=ev.pointerId;
    stick.r=Math.min(el.offsetWidth||132,el.offsetHeight||132)*0.34*(typeof mobileCombatScale!=='undefined'?mobileCombatScale:1)||42;
    syncHome();
    // Joystick động: dời cả base sang vị trí chạm (giới hạn để không lệch quá xa vùng gốc,
    // tránh che nút khác hoặc tràn ra ngoài màn hình).
    const maxFloat=Math.min(VW,VH)*0.22;
    let fx=clamp(ev.clientX-stick.homeX,-maxFloat,maxFloat);
    let fy=clamp(ev.clientY-stick.homeY,-maxFloat,maxFloat);
    stick.floatX=fx;stick.floatY=fy;
    el.style.transform='translate('+Math.round(fx)+'px,'+Math.round(fy)+'px)';
    el.classList.add('floating');
    syncBase();
    el.classList.add('active');
    try{root.setPointerCapture(ev.pointerId);}catch(e){}
    apply(ev.clientX,ev.clientY);
    if(fireStick)mobileInput.fire=true;
    ev.preventDefault();},{passive:false});
  root.addEventListener('pointermove',ev=>{if(ev.pointerId!==stick.id)return;apply(ev.clientX,ev.clientY);ev.preventDefault();},{passive:false});
  const up=ev=>{if(ev.pointerId!==stick.id)return;stick.id=null;resetBase();onRelease&&onRelease();if(fireStick)mobileInput.fire=false;try{root.releasePointerCapture(ev.pointerId);}catch(e){}ev.preventDefault();};
  root.addEventListener('pointerup',up,{passive:false});root.addEventListener('pointercancel',up,{passive:false});window.addEventListener('game:window.resize',()=>{
    stick.r=Math.min(el.offsetWidth||132,el.offsetHeight||132)*0.34*(typeof mobileCombatScale!=='undefined'?mobileCombatScale:1)||42;
    syncBase();
  },{passive:true});
}
function bindHoldButton(el, fn){let down=false, pid=null;const fire=(ev)=>{if(!mobileMode||window.__cgIsAdPlaying||window.__cgAdPending||window.__cgInputLocked||window.__cgResuming||state!=='playing')return;if(down)return;down=true;pid=ev.pointerId;el.setPointerCapture(ev.pointerId);fn();ev.preventDefault();};
  el.addEventListener('pointerdown',fire);const up=(ev)=>{if(ev.pointerId!==pid)return;try{el.releasePointerCapture(ev.pointerId);}catch(_){}down=false;pid=null;ev.preventDefault();};
  el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('lostpointercapture',()=>{down=false;pid=null;});}
let minimapFrame=0;
// ── Minimap static layer ────────────────────────────────────────────────────
// The arena walls never move during a run (buildWalls() runs once per run) and
// the minimap scale only depends on its size, yet every minimap frame re-drew
// all 39 wall rectangles: ~80 canvas operations per frame for pixels that are
// identical to the previous frame. Those pixels are now baked into one small
// offscreen canvas, keyed on size + run + wall count, and blitted. The dynamic
// dots (enemies, pickups, hazards, player) still draw every frame.
//
// Style writes on this context go through mmFill/mmStroke/mmWidth: the same
// colour is reused by many entities in a row, and each redundant assignment is
// a state change the rasteriser has to consider. drawMinimap owns this context
// exclusively and never calls save/restore, so the cache cannot go stale.
let __npMinimapBake=null,__npMinimapBakeKey='';
let __npMmFill=null,__npMmStroke=null,__npMmWidth=null;
function mmFill(m,col){if(__npMmFill!==col){m.fillStyle=col;__npMmFill=col;}}
function mmStroke(m,col){if(__npMmStroke!==col){m.strokeStyle=col;__npMmStroke=col;}}
function mmWidth(m,v){if(__npMmWidth!==v){m.lineWidth=v;__npMmWidth=v;}}
function getMinimapBake(size,pad,scale){
  // arenaVersion, not just walls.length: a restored run regenerates the arena under the
  // SAME runId, and the wall count is constant, so the old key could not tell two
  // different arenas apart and the minimap kept the previous level baked.
  const key=size+'|'+pad+'|'+scale+'|'+runId+'|'+arenaVersion+'|'+(walls?walls.length:-1);
  if(__npMinimapBake&&__npMinimapBakeKey===key)return __npMinimapBake;
  let cv=__npMinimapBake?__npMinimapBake.cv:null;
  if(!cv){cv=document.createElement('canvas');}
  // Reuse the one bake canvas and resize it in place: allocating a fresh element
  // every time the minimap switches size (mobile portrait <-> desktop) would put
  // the churn back where we removed it.
  if(cv.width!==size)cv.width=size;
  if(cv.height!==size)cv.height=size;
  const g=cv.getContext('2d');
  const iw=size-pad*2,ih=size-pad*2;
  g.clearRect(0,0,size,size);
  g.fillStyle='rgba(4,2,12,.82)';g.fillRect(0,0,size,size);
  g.strokeStyle='rgba(255,255,255,.11)';g.lineWidth=1;g.strokeRect(.5,.5,size-1,size-1);
  g.fillStyle='rgba(255,255,255,.05)';g.fillRect(pad,pad,iw,ih);
  if(Array.isArray(walls))for(const w of walls){g.fillStyle=w.crate?'rgba(90,138,255,.35)':'rgba(140,111,214,.24)';g.fillRect(pad+w.x*scale,pad+w.y*scale,w.w*scale,w.h*scale);}
  __npMinimapBake={cv:cv};__npMinimapBakeKey=key;
  return __npMinimapBake;
}
// Probe for tests/benchmarks. Calls the bake resolver directly, so it reports
// the key the NEXT draw would use even when drawMinimap is being throttled or
// suppressed by lowQuality — otherwise a test would be measuring frame timing
// instead of cache invalidation.
window.__npMinimapBakeInfo=function(){
  const size=mobileMode&&VW<860?60:156,pad=6,iw=size-pad*2,ih=size-pad*2,scale=Math.min(iw/WORLD,ih/WORLD);
  const b=getMinimapBake(size,pad,scale);
  // geo is a cheap geometry signature. Test 73 needs it to prove the interesting case:
  // two arenas with the SAME wall count but different rectangles, which the old key could
  // not tell apart.
  let geo=0;
  for(let i=0;i<(walls?walls.length:0);i++){const w=walls[i];geo=(geo*31+((w.x|0)^((w.y|0)*7)^((w.w|0)*13)^((w.h|0)*3)))>>>0;}
  return {key:__npMinimapBakeKey,size:size,baked:!!b,walls:walls?walls.length:0,runId:runId,arenaVersion:typeof arenaVersion==='number'?arenaVersion:-1,geo:geo};
};
function drawMinimap(){const c=minimapCv;if(!c||!minimapCtx)return;
  if(state!=='playing'){
    if(lowQuality||mobileLowPerf){c.style.display='none';return;}
    if(++minimapFrame%5!==0)return;
  }else if(mobileLowPerf&&mobileMode&&++minimapFrame%12!==0)return; // update minimap every 12 frames (~5 fps) to save CPU
  const size=mobileMode&&VW<860?60:156;
  if(c.width!==size||c.height!==size){c.width=size;c.height=size;c.style.width=size+'px';c.style.height=size+'px';}const m=minimapCtx;const pad=6,iw=size-pad*2,ih=size-pad*2,scale=Math.min(iw/WORLD,ih/WORLD);
  const show=state!=='menu'&&state!=='dead';c.style.display=show?'block':'none';if(!show){m.clearRect(0,0,size,size);return;}
  const bake=getMinimapBake(size,pad,scale);
  // A fresh (possibly resized) target canvas starts at default state, so the
  // style cache must not claim anything is already applied.
  __npMmFill=null;__npMmStroke=null;__npMmWidth=null;
  m.clearRect(0,0,size,size);m.drawImage(bake.cv,0,0);
  for(const h of hazards){mmFill(m,h.type==='fire'?'rgba(255,80,0,.4)':'rgba(90,140,255,.4)');m.beginPath();m.arc(pad+h.x*scale,pad+h.y*scale,h.r*scale,0,TAU);m.fill();}
  // Pickups on minimap
  for(const p of pickups){mmFill(m,p.type==='material'?'#9ff4ff':'#ffd000');m.fillRect(pad+p.x*scale-1,pad+p.y*scale-1,3,3);}
  if(turrets)for(const t of turrets){const x=pad+t.x*scale,y=pad+t.y*scale;const col=t.type==='heal'?'#16c98a':(t.type==='laser'?'#ff2b2b':(t.type==='rapid'?'#3aa0ff':'#ffd000'));mmFill(m,col);m.fillRect(x-1.5,y-1.5,3,3);}
  for(const e of enemies){if(e.dive&&e.under)continue;const x=pad+e.x*scale,y=pad+e.y*scale;let col='#ff2b2b';if(e.type==='boss')col=e.col||'#ff7b00';else if(e.type==='miniboss')col='#ff5500';else if(e.type==='sniper')col='#5a8cff';else if(e.type==='mole')col='#9b6b3a';else if(e.type==='summoner')col='#b06bff';else if(e.type==='fast')col='#ffd000';else if(e.type==='tank')col='#44aa66';else if(e.type==='healer')col='#00ff88';else if(e.type==='teleporter')col='#cc44ff';else if(e.type==='laser')col='#ff0066';else if(e.type==='splitter')col='#44cccc';else if(e.type==='warden')col='#5a8cff';
    if(e.elite)col='#ffd000';
    mmFill(m,col);m.fillRect(x-1,y-1,e.type==='boss'||e.type==='miniboss'?4:2,e.type==='boss'||e.type==='miniboss'?4:2);}
  if(player){const x=pad+player.x*scale,y=pad+player.y*scale;const wc=player.weapon==='gun'?'#1fb6c9':(player.weapon==='rocket'?'#ff7b00':(player.weapon==='rail'?'#8dfcff':'#16c98a'));mmFill(m,wc);m.fillRect(x-2,y-2,4,4);mmStroke(m,wc);mmWidth(m,2);m.beginPath();m.moveTo(x,y);m.lineTo(x+Math.cos(player.angle)*8*scale*12,y+Math.sin(player.angle)*8*scale*12);m.stroke();}
  mmStroke(m,'rgba(31,182,201,.7)');m.strokeRect(pad,pad,iw,ih);}

function mouseWorldX(){return (mouse.x-VW/2)/zoom+cam.x;}
function mouseWorldY(){return (mouse.y-VH/2)/zoom+cam.y;}

