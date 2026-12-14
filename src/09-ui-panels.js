const keys={};
function resetInput(){for(const k in keys)keys[k]=false;mouse.down=false;resetPlasmaTargeting();if(typeof window.__npDismantleHold!=='undefined')window.__npDismantleHold=0;if(typeof mobileInput!=='undefined'){mobileInput.moveX=0;mobileInput.moveY=0;mobileInput.aimActive=false;mobileInput.fire=false;}}
// Clear every pending boss-attack setTimeout. Called on boss death, player death,
// and right before a CrazyGames ad starts so deferred bullet/spawn calls cannot
// fire while the game is paused or the ad overlay is on screen.
function clearBossTimeouts(){
  if(window.__bossTimeouts && window.__bossTimeouts.length){
    for(const id of window.__bossTimeouts){try{clearTimeout(id);}catch(_){}}
    window.__bossTimeouts.length=0;
  }
}
// Clear every 300ms ad-resume buffer setTimeout. Used when an ad callback fires
// out of order (e.g. adError right after adStarted) so we don't double-resume.
function clearAdTimers(){
  if(window.__cgAdTimers && window.__cgAdTimers.length){
    for(const id of window.__cgAdTimers){try{clearTimeout(id);}catch(_){}}
    window.__cgAdTimers.length=0;
  }
}
addEventListener('blur', () => {
  resetInput();
  if (state === 'playing' && !window.__cgIsAdPlaying && !window.__cgAdPending && !window.__cgInputLocked) {
    if (typeof window.pauseGame === 'function') window.pauseGame();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resetInput();
    if (state === 'playing' && !window.__cgIsAdPlaying && !window.__cgAdPending && !window.__cgInputLocked) {
      if (typeof window.pauseGame === 'function') window.pauseGame();
    }
    try { if (musicEl && !musicEl.paused) { window.__npMusicWasPlayingOnHide = true; musicEl.pause(); } } catch (_) {}
    try { if (AC && AC.state === 'running') AC.suspend().catch(() => {}); } catch (_) {}
  } else {
    if (window.__cgIsAdPlaying || window.__cgAdPending || window.__cgInputLocked || window.__cgResuming) return;
    try { if (AC && AC.state === 'suspended') AC.resume().catch(() => {}); } catch (_) {}
    try { if (window.__npMusicWasPlayingOnHide && musicWanted && musicEl && musicEl.paused) { musicEl.play().catch(() => {}); } } catch (_) {}
    window.__npMusicWasPlayingOnHide = false;
    last = performance.now();
  }
});
const KEY_BY_CODE={KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',Space:' ',KeyQ:'q',KeyE:'e',KeyR:'r',KeyF:'f',KeyG:'g',KeyT:'t',KeyB:'b',KeyK:'k',KeyO:'o',KeyV:'v',Tab:'tab',Digit1:'1',Digit2:'2',Digit3:'3',Digit4:'4',Escape:'escape',ArrowUp:'arrowup',ArrowDown:'arrowdown',ArrowLeft:'arrowleft',ArrowRight:'arrowright',PageUp:'pageup',PageDown:'pagedown'};
function isEditableTarget(t){return !!(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/i.test(t.tagName||'')));}
function keyId(e){
  let code=e&&e.code;
  if(!code&&e){
    if(/^[a-z]$/i.test(e.key||''))code='Key'+e.key.toUpperCase();
    else if(/^\d$/.test(e.key||''))code='Digit'+e.key;
    else if(e.key===' ')code='Space';
  }
  if(code){
    for(const action of __npKeyBindingActions)if(keyBindings[action.id]===code)return action.key;
    if(__npKeyBindingActions.some(action=>action.defaultCode===code))return'';
  }
  return KEY_BY_CODE[code] || (e&&e.key===' ' ? ' ' : ((e&&e.key)||'').toLowerCase());
}
function __npCaptureKeyBinding(e){
  const id=__npKeybindCaptureAction;if(!id)return false;
  e.preventDefault();if(typeof e.stopImmediatePropagation==='function')e.stopImmediatePropagation();
  if(e.repeat||e.isComposing||e.key==='Process'||e.keyCode===229)return true;
  if(e.key==='Escape'||e.code==='Escape'){
    __npKeybindCaptureAction=null;__npKeyBindingStatusKey='KEY_BINDING_CANCELLED';refreshKeyBindingsUI();return true;
  }
  let code=e.code;
  if(!code&&/^[a-z]$/i.test(e.key||''))code='Key'+e.key.toUpperCase();
  else if(!code&&/^\d$/.test(e.key||''))code='Digit'+e.key;
  else if(!code&&e.key===' ')code='Space';
  if(!__npKeyBindingAllowedCodes.includes(code)){
    __npKeyBindingStatusKey='KEY_BINDING_INVALID';refreshKeyBindingsUI();return true;
  }
  if(code==='KeyR'&&id!=='skill2'){
    __npKeyBindingStatusKey='KEY_BINDING_RESERVED';refreshKeyBindingsUI();return true;
  }
  const conflict=__npKeyBindingActions.find(action=>action.id!==id&&keyBindings[action.id]===code);
  if(conflict){__npKeyBindingStatusKey='KEY_BINDING_BUSY';refreshKeyBindingsUI();return true;}
  keyBindings=Object.assign({},keyBindings,{[id]:code});__npKeybindCaptureAction=null;__npKeyBindingStatusKey='KEY_BINDING_UPDATED';
  resetInput();refreshKeyHints();refreshKeyBindingsUI();window.saveSettings();return true;
}
function isGameKey(k){return ['w','a','s','d',' ','q','e','r','f','g','t','b','k','o','v','tab','1','2','3','4','escape','arrowup','arrowdown','arrowleft','arrowright','pageup','pagedown'].includes(k);}
addEventListener('compositionstart',()=>{
  __npCompositionActive=true;
  if(state==='playing') resetInput();
});
addEventListener('compositionend',()=>{
  __npCompositionActive=false;
  if(state==='playing') resetInput();
});
// U-CRIT-3 FIX: global keydown handler that activates [role="button"] divs on
// Enter/Space — required by WCAG 4.1.2 Name, Role, Value (Level A) so keyboard
// users can operate card upgrades, shop items, weapon slots, skill slots, etc.
addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
    const t = e.target;
    if (t && t.nodeType === 1 && t.getAttribute && t.getAttribute('role') === 'button' && typeof t.click === 'function') {
      // Only trigger when the user is interacting via keyboard (focus-visible).
      if (t.matches && t.matches(':focus-visible')) {
        e.preventDefault();
        t.click();
      }
    }
  }
});
addEventListener('keydown', e => {
  if(__npKeybindCaptureAction){__npCaptureKeyBinding(e);return;}
  if (isEditableTarget(e.target)) return;
  if (e.isComposing || e.key==='Process' || e.keyCode===229 || __npCompositionActive) return;
  const k = keyId(e);
  if(e.repeat&&['q','1','2','3','4','e','r','f','g','t','b','k','o','v'].includes(k))return;
  if (window.__cgInputLocked || window.__cgIsAdPlaying || window.__cgAdPending) {
    if(k!=='escape') e.preventDefault();
    return;
  }
  if (__npTransitionGameplayHold || transitionTimer > 0) {
    // Gameplay keys stay blocked while the scene transition plays, but the UI
    // keys must still work: pauseGame()/resumeGame() and the panel openers all
    // settle the transition themselves. Without this, the first ESC/B/K/TAB
    // pressed after the HUD appears was silently dropped.
    const uiKey = k === 'escape' || k === 'b' || k === 'k' || k === 'tab';
    if(!uiKey) e.preventDefault();
    if(!uiKey) return;
  }
  if (mobileMode) return;
  if(state==='levelup'&&!e.repeat&&/^Digit[123]$/.test(e.code||'')){pickCard(Number(e.code.slice(-1))-1);return;}
  if(state==='levelup'&&!e.repeat&&['1','2','3'].includes(e.key)){pickCard(Number(e.key)-1);return;}
  if(!k)return;
  if (isGameKey(k)) e.preventDefault();
  if (k === 'escape') {
    if ((document.getElementById('statPanel')||__npNullEl).classList.contains('show')) { window.closeStatPanel(); return; }
    if ((document.getElementById('craftPanel')||__npNullEl).classList.contains('show')) { window.closeCraftPanel(); return; }
    if ((document.getElementById('shopPanel')||__npNullEl).classList.contains('show')) { (document.getElementById('shopPanel')||__npNullEl).classList.remove('show'); (document.getElementById('pause')||__npNullEl).classList.add('show'); return; }
    if (state === 'playing') window.pauseGame(); else if (state === 'paused') window.resumeGame();
    return;
  }
  keys[k] = true;
  if (k === 'tab' && (state === 'playing' || state === 'paused')) { window.openStatPanel(); return; }
  if (state === 'playing') {
    if (k === 'o') { autoFire=!autoFire;window.updateSettingsButtons();window.saveSettings();return; }
    if (k === 'v') { cycleAutoTargetMode();return; }
    if (k === 'q') toggleWeapon();
    else if (k === '1') window.setWeapon('gun');
    else if (k === '2') window.setWeapon('sword');
    else if (k === '3' && player.rocketUnlocked) window.setWeapon('rocket');
    else if (k === '4' && player.railUnlocked) window.setWeapon('rail');
    else if (k === 'e') useSkill(0);
    else if (k === 'r') useSkill(1);
    else if (k === 'f') useSkill(2);
    else if (k === 'g') useSkill(3);
    else if (k === 't') {
      const sk = player.skills[4];
      if (sk && sk.t <= 0) {
        if (player.mana < sk.cost) { SFX.nomana(); floatText(player.x, player.y - 30, 'NO MANA', '#5a8cff', false); }
        else plasmaTargeting = true;
      }
    } else if (k === 'b') window.openShopFromGame();
    else if (k === 'k') window.openCraftPanel();
  }
});
addEventListener('keyup', e => {
  if (isEditableTarget(e.target)) return;
  if (e.isComposing || e.key==='Process' || e.keyCode===229 || __npCompositionActive) return;
  const k = keyId(e);
  if (!k) return;
  keys[k] = false;
  if (window.__cgInputLocked || window.__cgIsAdPlaying || window.__cgAdPending) { e.preventDefault(); return; }
  if (mobileMode) return;
});
function updatePointerPosition(e){
  if (window.__cgInputLocked || window.__cgIsAdPlaying || window.__cgAdPending || mobileMode) return;
  const samples = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
  const p = samples && samples.length ? samples[samples.length - 1] : e;
  mouse.x = p.clientX;
  mouse.y = p.clientY;
}
const pointerMoveOpts = {passive:true};
if ('onpointerrawupdate' in window) window.addEventListener('pointerrawupdate', updatePointerPosition, pointerMoveOpts);
window.addEventListener('pointermove', updatePointerPosition, pointerMoveOpts);
window.addEventListener('mousemove', updatePointerPosition, pointerMoveOpts);
window.addEventListener('mousedown', e => {
  if (window.__cgInputLocked || window.__cgIsAdPlaying || window.__cgAdPending) { e.preventDefault(); return; }
  if (state !== 'playing') return;
  if (plasmaTargeting) {
    if (e.button === 0) {
      e.preventDefault();
      const s = player.skills[4];
      if (s && s.t <= 0 && player.mana >= s.cost) {
        player.mana -= s.cost;
        s.t = s.cd;
        SFX.skill();
        firePlasmaStorm();
      }
      plasmaTargeting = false;
      return;
    } else if (e.button === 2) {
      e.preventDefault();
      plasmaTargeting = false;
      return;
    }
  }
  if (mobileMode || e.target.closest('button,.mBtn,.menuBtn,.shopItem,.card,.gfxBtn,.togBtn,.btn,.dbtn,input')) return;
  if (e.button === 0) { mouse.down = true; window.initAudio(); }
});
window.addEventListener('mouseup', e => {
  if (e.button === 0) mouse.down = false;
});
// Keep browser/dev QA context menus available; no DevTools/context-menu blocking for CrazyGames review.
document.getElementById('slotGun').onclick=()=>window.setWeapon('gun');
document.getElementById('slotSword').onclick=()=>window.setWeapon('sword');
document.getElementById('slotRocket').onclick=()=>{if(player&&player.rocketUnlocked)window.setWeapon('rocket');};
const slotRailEl=document.getElementById('slotRail');if(slotRailEl)slotRailEl.onclick=()=>{if(player&&player.railUnlocked)window.setWeapon('rail');};
document.querySelectorAll('.dbtn').forEach(b=>b.onclick=()=>{document.querySelectorAll('.dbtn').forEach(x=>{const selected=x===b;x.classList.toggle('sel',selected);__npSetPressedState(x,selected);});difficulty=+b.dataset.d;// FEATURE: persist the chosen difficulty across sessions (see saveSettings).
if(window.__npSetDifficultyPref)window.__npSetDifficultyPref(difficulty);window.saveSettings();});
const diffCloseBtn=document.getElementById('diffCloseBtn');if(diffCloseBtn)diffCloseBtn.onclick=()=>{closeDifficultyPanel();};
const diffOkBtn=document.getElementById('diffOkBtn');if(diffOkBtn)diffOkBtn.onclick=()=>{confirmDifficultySelection();};
const startBtn=document.getElementById('startBtn');if(startBtn)startBtn.onclick=()=>{if(state==='menu'&&gameMode==='classic')openDifficultyPanel();else if(state==='menu'&&gameMode==='adventure')openAdventureMapSelect();else window.startFreshRun();};
document.querySelectorAll('.gfxBtn').forEach(b=>b.onclick=()=>{GFX=+b.dataset.g;window.updateSettingsButtons();window.saveSettings();});
document.getElementById('resumeBtn').onclick=window.resumeGame;
document.getElementById('menuBtn').onclick=()=>{(document.getElementById('pause')||__npNullEl).classList.remove('show');window.backToMenu();};
// Pause-panel shop: remember we came from pause so shopBack can return there.
document.getElementById('shopBtn').onclick=()=>{shopFrom='pause';(document.getElementById('pause')||__npNullEl).classList.remove('show');window.renderShop();(document.getElementById('shopPanel')||__npNullEl).classList.add('show');syncMobileUI();};
let shopFrom='menu';document.getElementById('shopBack').onclick=()=>{(document.getElementById('shopPanel')||__npNullEl).classList.remove('show');if(shopFrom==='game'){resumeGame();}else if(shopFrom==='pause'){(document.getElementById('pause')||__npNullEl).classList.add('show');}else if(state==='paused'){(document.getElementById('pause')||__npNullEl).classList.add('show');}else (document.getElementById('splash')||__npNullEl).classList.remove('behind');syncMobileUI();};
let settingsFrom='menu';
document.getElementById('pSettingsBtn').onclick=()=>{settingsFrom='pause';(document.getElementById('pause')||__npNullEl).classList.remove('show');(document.getElementById('settings')||__npNullEl).classList.add('show');};
document.getElementById('menuShopBtn').onclick=()=>{window.initAudio();if(!player)window.newGame();(document.getElementById('splash')||__npNullEl).classList.add('behind');window.renderShop();(document.getElementById('shopPanel')||__npNullEl).classList.add('show');settingsFrom='menu';shopFrom='menu';};
document.getElementById('menuSettingsBtn').onclick=()=>{window.initAudio();settingsFrom='menu';(document.getElementById('splash')||__npNullEl).classList.add('behind');(document.getElementById('settings')||__npNullEl).classList.add('show');};
document.getElementById('menuArtifactBtn').onclick=()=>{renderArtifacts();(document.getElementById('artifactPanel')||__npNullEl).classList.add('show');};
document.getElementById('artifactClose').onclick=()=>{(document.getElementById('artifactPanel')||__npNullEl).classList.remove('show');};
document.getElementById('gfxBack').onclick=()=>{(document.getElementById('settings')||__npNullEl).classList.remove('show');if(settingsFrom==='pause')(document.getElementById('pause')||__npNullEl).classList.add('show');else (document.getElementById('splash')||__npNullEl).classList.remove('behind');};
document.getElementById('rerollBtn').onclick=()=>window.doReroll();
const craftBack=document.getElementById('craftBack');if(craftBack)craftBack.onclick=window.closeCraftPanel;
const statClose=document.getElementById('statClose');if(statClose)statClose.onclick=window.closeStatPanel;
const statBtn=document.getElementById('statBtn');if(statBtn)statBtn.onclick=()=>window.openStatPanel();
const settingsMenuBtn=document.getElementById('settingsMenuBtn');if(settingsMenuBtn)settingsMenuBtn.onclick=()=>window.backToMenu();
const deathMenuBtn=document.getElementById('deathMenuBtn');if(deathMenuBtn)deathMenuBtn.onclick=()=>{window.initAudio();window.backToMenu();};
const pcPauseEl=document.getElementById('pcPauseBtn');if(pcPauseEl)pcPauseEl.onclick=()=>{if(window.__cgInputLocked||window.__cgIsAdPlaying||window.__cgAdPending||__npTransitionGameplayHold||transitionTimer>0)return;if(state==='playing')window.pauseGame();};
const resumeBtn=document.getElementById('resumeBtn');if(resumeBtn)resumeBtn.onclick=()=>window.resumeGame();
const restartBtn=document.getElementById('restartBtn');if(restartBtn)restartBtn.onclick=()=>window.restartRunFromPause();
const shopBtn=document.getElementById('shopBtn');if(shopBtn)shopBtn.onclick=()=>window.openShopFromGame();
const pSettingsBtn=document.getElementById('pSettingsBtn');if(pSettingsBtn)pSettingsBtn.onclick=()=>{settingsFrom='pause';(document.getElementById('pause')||__npNullEl).classList.remove('show');(document.getElementById('settings')||__npNullEl).classList.add('show');};
const pStatsBtn=document.getElementById('pStatsBtn');if(pStatsBtn)pStatsBtn.onclick=()=>window.openStatPanel();
// HUD quick buttons during gameplay. Bound once: click handles keyboard
// activation (Enter/Space on focused button) and normal mouse clicks; pointerup
// covers touch without the 300ms tap delay. Each openFn is idempotent
// (re-entrancy guards in openShopFromGame/openCraftPanel/openStatPanel), so
// double-fire from pointerup+click on the same tap is harmless.
function bindHudPanelBtn(el, openFn){
  if(!el||!openFn)return;
  const activate=(e)=>{e.preventDefault();e.stopPropagation();openFn();};
  el.addEventListener('pointerup',activate,{passive:false});
  el.addEventListener('click',activate,{passive:false});
}
bindHudPanelBtn(document.getElementById('hudShopBtn'),window.openShopFromGame);
bindHudPanelBtn(document.getElementById('hudCraftBtn'),window.openCraftPanel);
bindHudPanelBtn(document.getElementById('hudStatBtn'),window.openStatPanel);
document.getElementById('musicToggle').onclick=()=>window.toggleMusic();
document.querySelectorAll('.musicModeBtn').forEach(b=>b.onclick=()=>window.setMusicMode(b.dataset.mode));
document.getElementById('autoToggle').onclick=()=>{autoFire=!autoFire;window.updateSettingsButtons();window.saveSettings();};
const autoTargetToggle=document.getElementById('autoTargetToggle');if(autoTargetToggle)autoTargetToggle.onclick=()=>cycleAutoTargetMode();
document.getElementById('screenShakeToggle').onclick=()=>{screenShakeEnabled=!screenShakeEnabled;window.updateSettingsButtons();window.saveSettings();};
const motionToggle=document.getElementById('motionToggle');if(motionToggle)motionToggle.onclick=()=>{reduceMotion=!reduceMotion;__npReduceMotionExplicit=true;window.applySettingsVisuals();window.updateSettingsButtons();window.applyLang();window.saveSettings();};
const colorToggle=document.getElementById('colorToggle');if(colorToggle)colorToggle.onclick=()=>{colorIntensity=colorIntensity>=1.2?0.8:(colorIntensity>=1?1.2:1);window.applySettingsVisuals();window.updateSettingsButtons();window.applyLang();window.saveSettings();};
const textToggle=document.getElementById('textToggle');if(textToggle)textToggle.onclick=()=>{textScale=textScale>=1.2?0.9:(textScale>=1?1.2:1);window.applySettingsVisuals();window.updateSettingsButtons();window.applyLang();window.saveSettings();};
const highContrastToggle=document.getElementById('highContrastToggle');if(highContrastToggle)highContrastToggle.onclick=()=>{highContrast=!highContrast;window.applySettingsVisuals();window.updateSettingsButtons();window.saveSettings();};
const controlsToggle=document.getElementById('controlsToggle'),keyBindingsPanel=document.getElementById('keyBindingsPanel'),keyBindingList=document.getElementById('keyBindingList');
if(controlsToggle&&keyBindingsPanel)controlsToggle.onclick=()=>{
  const opening=keyBindingsPanel.hidden;keyBindingsPanel.hidden=!opening;
  if(!opening&&__npKeybindCaptureAction){__npKeybindCaptureAction=null;__npKeyBindingStatusKey='KEY_BINDING_CANCELLED';}
  else if(opening)__npKeyBindingStatusKey='';
  refreshKeyBindingsUI();
};
if(keyBindingList)keyBindingList.addEventListener('click',e=>{
  const button=e.target&&e.target.closest?e.target.closest('button[data-bind-action]'):null;
  if(!button)return;
  const action=__npKeyBindingActions.find(item=>item.id===button.dataset.bindAction);if(!action)return;
  __npKeybindCaptureAction=action.id;__npKeyBindingStatusKey='PRESS_A_KEY';refreshKeyBindingsUI();button.focus();
});
const resetKeyBindingsBtn=document.getElementById('resetKeyBindingsBtn');if(resetKeyBindingsBtn)resetKeyBindingsBtn.onclick=()=>{
  __npKeybindCaptureAction=null;__npKeyBindingStatusKey='KEY_BINDING_UPDATED';keyBindings=__npDefaultKeyBindings();
  resetInput();refreshKeyHints();refreshKeyBindingsUI();window.saveSettings();
};
const langToggle=document.getElementById('langToggle');if(langToggle)langToggle.onclick=()=>{currentLang=currentLang==='en'?'vi':'en';window.applyLang();window.updateSettingsButtons();window.saveSettings();};
const tutorialBtn=document.getElementById('tutorialBtn');if(tutorialBtn)tutorialBtn.onclick=()=>{window.initAudio();window.openTutorial();};
const tutorialCloseBtn=document.getElementById('tutorialCloseBtn');if(tutorialCloseBtn)tutorialCloseBtn.onclick=()=>window.closeTutorial();
const splashStatsToggle=document.getElementById('splashStatsToggle');if(splashStatsToggle)splashStatsToggle.onclick=()=>window.toggleSplashStats();
const runArchiveToggle=document.getElementById('runArchiveToggle');if(runArchiveToggle)runArchiveToggle.onclick=()=>window.toggleRunArchive();
const runShareBtn=document.getElementById('runShareBtn');if(runShareBtn)runShareBtn.onclick=()=>{void window.shareBestRun();};
document.querySelectorAll('.shipClassCard').forEach(btn=>{btn.onclick=()=>window.selectShipClass(btn.dataset.shipClass);});
const clearDataBtn=document.getElementById('clearDataBtn');if(clearDataBtn)clearDataBtn.onclick=()=>window.clearAllGameData();
document.getElementById('volSlider').oninput=e=>{vol=e.target.value/100;if(musicEl)musicEl.volume=window.__cgAudioMutedBySDK?0:vol;renderMusicControls();window.saveSettings();};
document.getElementById('sfxSlider').oninput=e=>{sfxVol=e.target.value/100;if(sfxGain)sfxGain.gain.value=window.__cgAudioMutedBySDK?0:sfxVol*0.56;window.saveSettings();};

const questToggle=document.getElementById('questToggle');
if(questToggle){window.setQuestPanelOpen(false);questToggle.onclick=()=>{const el=document.getElementById('questWidget');window.setQuestPanelOpen(!(el&&el.classList.contains('open')));};}
const mobileToggle=document.getElementById('mobileToggle');
if(mobileToggle)mobileToggle.onclick=()=>{window.setMobileMode(!mobileMode);window.updateSettingsButtons();window.saveSettings();};
const mobileLowPerfToggle=document.getElementById('mobileLowPerfToggle');
if(mobileLowPerfToggle)mobileLowPerfToggle.onclick=()=>{mobileLowPerf=!mobileLowPerf;window.resize();window.updateSettingsButtons();window.saveSettings();syncMobileUI();};
const mLeftHandToggle=document.getElementById('mLeftHandToggle');
if(mLeftHandToggle)mLeftHandToggle.onclick=()=>{leftHanded=!leftHanded;window.updateMobileLayoutVars();window.updateSettingsButtons();window.saveSettings();syncMobileUI();};
const mScaleToggle=document.getElementById('mScaleToggle');
if(mScaleToggle)mScaleToggle.onclick=()=>{if(mobileCombatScale===1.0)mobileCombatScale=1.15;else if(mobileCombatScale===1.15)mobileCombatScale=0.85;else mobileCombatScale=1.0;window.updateMobileLayoutVars();window.updateSettingsButtons();window.saveSettings();syncMobileUI();};
const mOpacityToggle=document.getElementById('mOpacityToggle');
if(mOpacityToggle)mOpacityToggle.onclick=()=>{if(mobileOpacity===0.65)mobileOpacity=0.85;else if(mobileOpacity===0.85)mobileOpacity=1.0;else if(mobileOpacity===1.0)mobileOpacity=0.45;else mobileOpacity=0.65;window.updateMobileLayoutVars();window.updateSettingsButtons();window.saveSettings();syncMobileUI();};
bindHoldButton(document.getElementById('mDash'),()=>{if(state==='playing')attemptDash(mobileInput.moveX||Math.cos(player.angle),mobileInput.moveY||Math.sin(player.angle));});
bindHoldButton(document.getElementById('mSkill1'),()=>{if(state==='playing')useSkill(0);});
bindHoldButton(document.getElementById('mSkill2'),()=>{if(state==='playing')useSkill(1);});
bindHoldButton(document.getElementById('mSkill3'),()=>{if(state==='playing')useSkill(2);});
bindHoldButton(document.getElementById('mSkill4'),()=>{if(state==='playing')useSkill(3);});

/* ===== BUG FIX #3: Plasma Storm Mobile - Hold to aim, drag to adjust, release to cast, X to cancel ===== */
(function setupMobilePlasmaStorm(){
  const btn = document.getElementById('mSkill5');
  const cancelBtn = document.getElementById('mPlasmaCancel');
  if(!btn || !cancelBtn) return;
  let isAiming = false;
  let activePointerId = null;
  let startX = 0, startY = 0;

  function getPlayerScreen(){
    try{
      return {x: w2sx(player.x), y: w2sy(player.y)};
    }catch(_){
      return {x: window.innerWidth/2, y: window.innerHeight/2};
    }
  }

  function showCancel(){
    if(!mobileMode || state!=='playing' || !isAiming || !plasmaTargeting){ hideCancel(); return; }
    cancelBtn.classList.add('show');
    cancelBtn.style.display = 'flex';
  }
  function hideCancel(){
    cancelBtn.classList.remove('show');
    cancelBtn.style.display = 'none';
    cancelBtn.style.transform = '';
    cancelBtn.style.filter = '';
  }
  hideCancel();

  function enterAiming(ev){
    if(!mobileMode){ hideCancel(); return false; }
    if(window.__cgIsAdPlaying || window.__cgAdPending || window.__cgInputLocked || window.__cgResuming){ hideCancel(); return false; }
    if(state!=='playing' || !player){ hideCancel(); return false; }
    const sk = player.skills && player.skills[4];
    if(!sk || sk.t>0){ hideCancel(); return false; }
    if(player.mana < sk.cost){
      if(typeof SFX!=='undefined' && SFX.nomana) SFX.nomana();
      if(typeof floatText!=='function'){} else floatText(player.x, player.y-30,'NO MANA','#5a8cff',false);
      hideCancel();
      return false;
    }
    isAiming = true;
    activePointerId = ev.pointerId;
    startX = ev.clientX; startY = ev.clientY;
    plasmaTargeting = true; // reuse existing preview rendering
    updateAimDirection(ev.clientX, ev.clientY);
    btn.classList.add('plasma-aiming');
    showCancel();
    try{ btn.setPointerCapture(ev.pointerId); }catch(_){}
    ev.preventDefault();
    return true;
  }

  function updateAimDirection(clientX, clientY){
    if(!player) return;
    const ps = getPlayerScreen();
    const dx = clientX - ps.x;
    const dy = clientY - ps.y;
    const mag = Math.hypot(dx,dy);
    if(mag > 5){
      const a = Math.atan2(dy, dx);
      player.angle = a;
      mobileInput.aimX = Math.cos(a);
      mobileInput.aimY = Math.sin(a);
      mobileInput.aimActive = true;
    }
  }

  function isOverCancel(clientX, clientY){
    if(!cancelBtn) return false;
    const rect = cancelBtn.getBoundingClientRect();
    // Expand hitbox slightly for easier cancel
    const pad = 12;
    return clientX >= rect.left - pad && clientX <= rect.right + pad && clientY >= rect.top - pad && clientY <= rect.bottom + pad;
  }

  function exitAiming(canceled){
    const pointerId = activePointerId;
    isAiming = false;
    activePointerId = null;
    plasmaTargeting = false;
    mobileInput.aimActive = false;
    btn.classList.remove('plasma-aiming');
    hideCancel();
    try{ if(pointerId!==null && btn.releasePointerCapture) btn.releasePointerCapture(pointerId); }catch(_){}
    if(canceled){
      // No mana cost, no cooldown, no state changes
      return;
    }
  }

  function tryCast(){
    if(!player) return;
    const sk = player.skills && player.skills[4];
    if(!sk || sk.t>0) return;
    if(player.mana < sk.cost){
      if(typeof SFX!=='undefined' && SFX.nomana) SFX.nomana();
      floatText(player.x, player.y-30,'NO MANA','#5a8cff',false);
      return;
    }
    // Use the same path as desktop: mana deduction + cooldown + fire
    // Reuse useSkill(4) which does exactly that
    try{
      useSkill(4);
    }catch(_){
      // fallback manual
      player.mana -= sk.cost;
      sk.t = sk.cd;
      if(typeof SFX!=='undefined' && SFX.skill) SFX.skill();
      if(typeof firePlasmaStorm==='function') firePlasmaStorm();
    }
  }

  btn.addEventListener('pointerdown', (ev)=>{
    if(ev.pointerType==='mouse' && ev.button!==0) return;
    // Only handle touch/pen and left mouse; but for mobile mode we want hold behavior
    // Prevent default hold from triggering old bindHoldButton if any
    if(isAiming) return;
    enterAiming(ev);
  }, {passive:false});

  btn.addEventListener('pointermove', (ev)=>{
    if(!isAiming || ev.pointerId!==activePointerId) return;
    updateAimDirection(ev.clientX, ev.clientY);
    // Visual feedback if over cancel
    if(isOverCancel(ev.clientX, ev.clientY)){
      cancelBtn.style.transform = 'scale(1.15)';
      cancelBtn.style.filter = 'brightness(1.2)';
    }else{
      cancelBtn.style.transform = '';
      cancelBtn.style.filter = '';
    }
    ev.preventDefault();
  }, {passive:false});

  const endHandler = (ev)=>{
    if(!isAiming || ev.pointerId!==activePointerId) return;
    const canceled = isOverCancel(ev.clientX, ev.clientY);
    if(canceled){
      exitAiming(true);
    }else{
      // Cast on release
      // Update final direction before cast
      updateAimDirection(ev.clientX, ev.clientY);
      exitAiming(false);
      tryCast();
    }
    ev.preventDefault();
  };
  btn.addEventListener('pointerup', endHandler, {passive:false});
  btn.addEventListener('pointercancel', (ev)=>{
    if(!isAiming || ev.pointerId!==activePointerId) return;
    exitAiming(true);
    ev.preventDefault();
  }, {passive:false});
  btn.addEventListener('lostpointercapture', ()=>{
    // If lost without explicit up, treat as cancel to avoid stuck aiming
    if(isAiming){
      // Only cancel if we didn't already cast; to be safe, cancel with no cost
      // The actual cast happens on pointerup, so lost capture means cancel
      exitAiming(true);
    }
  });

  // Also allow cancel button itself to be the drop target - if user lifts over cancel, it's already handled by isOverCancel
  // But also make cancel button directly clickable to cancel
  cancelBtn.addEventListener('pointerdown', (ev)=>{
    ev.preventDefault();
    ev.stopPropagation();
  });
  cancelBtn.addEventListener('pointerup', (ev)=>{
    if(isAiming){
      exitAiming(true);
    }
    ev.preventDefault();
    ev.stopPropagation();
  });

  // Cleanup when game pauses or dies
  document.addEventListener('pointerup', (ev)=>{
    // If user releases anywhere else while aiming and not over button, still cast (already handled)
  });

  // Extend resetInput to clear our state
  const prevResetInput = window.resetInput || resetInput;
  function wrappedResetInput(){
    if(typeof prevResetInput==='function') try{ prevResetInput(); }catch(_){}
    isAiming = false;
    activePointerId = null;
    plasmaTargeting = false;
    mobileInput.aimActive = false;
    if(btn) btn.classList.remove('plasma-aiming');
    hideCancel();
  }
  // Override global resetInput and window.resetInput
  try{
    resetInput = wrappedResetInput;
    window.resetInput = wrappedResetInput;
  }catch(_){}

})();
/* ===== END BUG FIX #3 ===== */

bindHoldButton(document.getElementById('mWeapon'),()=>{if(state==='playing')toggleWeapon();});
bindHoldButton(document.getElementById('mCraft'),()=>{if(state==='playing')window.openCraftPanel();});
bindHoldButton(document.getElementById('mMenu'),()=>{if(state==='playing')window.pauseGame();});
setupTouchStick(document.getElementById('moveJoy'),(x,y)=>{mobileInput.moveX=x;mobileInput.moveY=y;},()=>{mobileInput.moveX=0;mobileInput.moveY=0;},false);
setupTouchStick(document.getElementById('aimJoy'),(x,y,mag,active)=>{mobileInput.aimX=x;mobileInput.aimY=y;mobileInput.aimActive=active;},()=>{mobileInput.aimActive=false;mobileInput.fire=false;mobileInput.aimX=1;mobileInput.aimY=0;},true);


