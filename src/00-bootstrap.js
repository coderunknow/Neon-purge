
"use strict";

// Compatibility hardening: provide a tiny CustomEvent fallback.
// The boot resize path dispatches a custom event immediately, so older or
// embedded browsers must not be allowed to crash here.
if (typeof window.CustomEvent !== 'function') {
  function CustomEvent(event, params) {
    params = params || { bubbles: false, cancelable: false, detail: null };
    const evt = document.createEvent('CustomEvent');
    evt.initCustomEvent(event, !!params.bubbles, !!params.cancelable, params.detail);
    return evt;
  }
  window.CustomEvent = CustomEvent;
  globalThis.CustomEvent = CustomEvent;
}

// Expose hoisted game functions to window early. Several handlers call
// window.foo() before the later export block runs; without this the boot script
// throws (e.g. window.applySettingsVisuals is not a function) and the loading
// screen never closes.
(function exposeHoistedGameFunctions(){

window.setTextIf=function setTextIf(id,value){const el=document.getElementById(id);if(el)el.textContent=value;return el;};
window.setHtmlIf=function setHtmlIf(id,value){const el=document.getElementById(id);if(el)el.innerHTML=value;return el;};
window.setDisplayIf=function setDisplayIf(id,value){const el=document.getElementById(id);if(el)el.style.display=value;return el;};
window.setClassToggle=function setClassToggle(elOrId,className,enabled){const el=typeof elOrId==='string'?document.getElementById(elOrId):elOrId;if(el)el.classList.toggle(className,!!enabled);return el;};
window.applyToSelectors=function applyToSelectors(selectors,fn){for(const sel of selectors){const el=sel[0]==='#'?document.getElementById(sel.slice(1)):document.querySelector(sel);if(el)fn(el,sel);} };
window.exportFunctionsToWindow=function exportFunctionsToWindow(names){for(const n of names){try{if(typeof globalThis[n]==='function')window[n]=globalThis[n];}catch(_){}}};
window.setUIAvailability=function setUIAvailability(selectors,opacity,pointerEvents){applyToSelectors(selectors,(el)=>{el.style.opacity=opacity;el.style.pointerEvents=pointerEvents;});};
// `cdCache` / `letterCache` are optional pre-resolved children so the per-frame
// mobile HUD path does not re-run querySelector for static nodes. Every DOM
// write is guarded by a value comparison: the cooldown text changes ~10x/s, not
// 60x/s, so most frames now do zero DOM work here.
window.updateMobileCooldownButton=function updateMobileCooldownButton(btn,ready,ratio,label,canUse=true,manaLabel='NO MANA',cdCache,stateMirror){
  if(!btn)return;
  const usable = !!ready && !!canUse;
  const isNomana = !!ready && !canUse;
  if(!stateMirror||stateMirror.ready!==usable){
    btn.classList.toggle('ready', usable);
    if(stateMirror)stateMirror.ready=usable;
  }
  if(!stateMirror||stateMirror.nomana!==isNomana){
    btn.classList.toggle('nomana', isNomana);
    if(stateMirror)stateMirror.nomana=isNomana;
  }
  const cd=cdCache||btn.querySelector('.mCd');
  const safeRatio = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  if(cd){
    // FIX #4: use top-to-bottom clip-path reveal instead of scaleY, keep icon size fixed
    // When usable (ready) => overlay hidden => clip 100% from top
    // When cooling (ratio=1 => full overlay) => clip 0% => fully visible
    const topClip = usable ? 100 : (1 - safeRatio) * 100;
    // Quantise to 0.1% and cache on the node: composing this CSS string for
    // five buttons + dash every mobile frame was pure churn. A smaller delta
    // is invisible, and the ready state pins a single shared value.
    const clipQ = Math.round(topClip * 10) / 10;
    if(cd.style.transform!=='none')cd.style.transform = 'none';
    if(cd.__npClipTop!==clipQ){
      const clip = `inset(${clipQ.toFixed(1)}% 0 0 0)`;
      cd.__npClipTop = clipQ;
      if(cd.style.clipPath!==clip)cd.style.clipPath = clip;
      // Fallback for older browsers that use -webkit-clip-path
      if(cd.style.webkitClipPath!==clip)cd.style.webkitClipPath = clip;
    }
  }
  let cdAttr = null;
  if(usable)cdAttr=null;
  else if(isNomana)cdAttr=manaLabel;
  else cdAttr=label;
  if(cdAttr===null){
    if(btn.hasAttribute('data-cd'))btn.removeAttribute('data-cd');
  }else if(btn.getAttribute('data-cd')!==cdAttr){
    btn.setAttribute('data-cd', cdAttr);
  }
};
  try{if(typeof resize==='function')window.resize=resize;}catch(_){}
  try{if(typeof updateMobileLayoutVars==='function')window.updateMobileLayoutVars=updateMobileLayoutVars;}catch(_){}
  try{if(typeof resizeRainCanvas==='function')window.resizeRainCanvas=resizeRainCanvas;}catch(_){}
  try{if(typeof initAudio==='function')window.initAudio=initAudio;}catch(_){}
  try{if(typeof applyLang==='function')window.applyLang=applyLang;}catch(_){}
  try{if(typeof applySettingsVisuals==='function')window.applySettingsVisuals=applySettingsVisuals;}catch(_){}
  try{if(typeof updateSettingsButtons==='function')window.updateSettingsButtons=updateSettingsButtons;}catch(_){}
  try{if(typeof saveSettings==='function')window.saveSettings=saveSettings;}catch(_){}
  try{if(typeof setMobileMode==='function')window.setMobileMode=setMobileMode;}catch(_){}
  try{if(typeof toggleMusic==='function')window.toggleMusic=toggleMusic;}catch(_){}
  try{if(typeof setMusicMode==='function')window.setMusicMode=setMusicMode;}catch(_){}
  try{if(typeof newGame==='function')window.newGame=newGame;}catch(_){}
  try{if(typeof pauseGame==='function')window.pauseGame=pauseGame;}catch(_){}
  try{if(typeof resumeGame==='function')window.resumeGame=resumeGame;}catch(_){}
  try{if(typeof backToMenu==='function')window.backToMenu=backToMenu;}catch(_){}
  try{if(typeof openShopFromGame==='function')window.openShopFromGame=openShopFromGame;}catch(_){}
  try{if(typeof renderShop==='function')window.renderShop=renderShop;}catch(_){}
  try{if(typeof doReroll==='function')window.doReroll=doReroll;}catch(_){}
  try{if(typeof openCraftPanel==='function')window.openCraftPanel=openCraftPanel;}catch(_){}
  try{if(typeof closeCraftPanel==='function')window.closeCraftPanel=closeCraftPanel;}catch(_){}
  try{if(typeof openStatPanel==='function')window.openStatPanel=openStatPanel;}catch(_){}
  try{if(typeof closeStatPanel==='function')window.closeStatPanel=closeStatPanel;}catch(_){}
  try{if(typeof restartRunFromPause==='function')window.restartRunFromPause=restartRunFromPause;}catch(_){}
  try{if(typeof startFreshRun==='function')window.startFreshRun=startFreshRun;}catch(_){}
  try{if(typeof setWeapon==='function')window.setWeapon=setWeapon;}catch(_){}
  try{if(typeof setQuestPanelOpen==='function')window.setQuestPanelOpen=setQuestPanelOpen;}catch(_){}
  try{if(typeof openTutorial==='function')window.openTutorial=openTutorial;}catch(_){}
  try{if(typeof closeTutorial==='function')window.closeTutorial=closeTutorial;}catch(_){}
  try{if(typeof toggleSplashStats==='function')window.toggleSplashStats=toggleSplashStats;}catch(_){}
  try{if(typeof toggleRunArchive==='function')window.toggleRunArchive=toggleRunArchive;}catch(_){}
  try{if(typeof clearAllGameData==='function')window.clearAllGameData=clearAllGameData;}catch(_){}
  try{if(typeof die==='function')window.die=die;}catch(_){}
})();

/* ═══════════════════════════════════════════════════════
   SATA STATE VARIABLES
   ═══════════════════════════════════════════════════════ */
let _prevHpPct = 1;
let __hpRecoverVignetteTimer = 0;

/* ═══════════════════════════════════════════════════════
   CUSTOM CONFIRM DIALOG — replaces browser confirm()
   which is blocked in cross-origin iframes (BUG #004 fix)
   ═══════════════════════════════════════════════════════ */
(function installConfirmDialog() {
  let _pendingCallback = null;
  const overlay = document.getElementById('npConfirmOverlay');
  const msgEl   = document.getElementById('npConfirmMsg');
  const yesBtn  = document.getElementById('npConfirmYes');
  const noBtn   = document.getElementById('npConfirmNo');
  if (!overlay || !yesBtn || !noBtn) return;

  let _keydownListener = null;
  function closeDialog() {
    overlay.classList.remove('show');
    _pendingCallback = null;
    if (_keydownListener) {
      document.removeEventListener('keydown', _keydownListener);
      _keydownListener = null;
    }
  }
  _keydownListener = (e) => {
    if (!overlay.classList.contains('show')) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); yesBtn.click(); }
    if (e.key === 'Escape') { e.preventDefault(); closeDialog(); }
  };
  document.addEventListener('keydown', _keydownListener);
  yesBtn.addEventListener('click', () => {
    const cb = _pendingCallback;
    closeDialog();
    if (cb) cb();
  });
  noBtn.addEventListener('click', closeDialog);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeDialog(); });

  window.showConfirmDialog = function(msg, onConfirm, opts) {
    if (!overlay) { if (onConfirm) onConfirm(); return; }
    opts = opts || {};
    if (msgEl) msgEl.textContent = msg;
    if (yesBtn) yesBtn.textContent = opts.yesLabel || L('YES');
    if (noBtn)  noBtn.textContent  = opts.noLabel  || L('NO');
    _pendingCallback = onConfirm || null;
    overlay.classList.add('show');
    // Re-add keydown listener (removed by closeDialog) so Enter/Escape work
    // on every dialog open, not just the first.
    if (!_keydownListener) {
      _keydownListener = (e) => {
        if (!overlay.classList.contains('show')) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); yesBtn.click(); }
        if (e.key === 'Escape') { e.preventDefault(); closeDialog(); }
      };
      document.addEventListener('keydown', _keydownListener);
    }
    setTimeout(() => { try { yesBtn.focus(); } catch(_) {} }, 50);
  };
})();

/* ═══════════════════════════════════════════════════════
   ADBLOCK WARNING TOAST (BUG #005 fix)
   ═══════════════════════════════════════════════════════ */
(function installAdblockToast() {
  let _adblockToastTimer = null;
  window.showAdblockWarning = function() {
    const el = document.getElementById('npAdblockToast');
    if (!el) return;
    const msg = (typeof currentLang !== 'undefined' && currentLang === 'vi')
      ? 'CẢNH BÁO: Vui lòng tắt Adblocker để ủng hộ developer và mở khóa tính năng Hồi Sinh!'
      : 'WARNING: Please disable your Adblocker to support the developer and unlock the Revive feature!';
    el.textContent = msg;
    el.classList.add('show');
    if (_adblockToastTimer) clearTimeout(_adblockToastTimer);
    _adblockToastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 7000);
  };
})();
const cv=document.getElementById('game');
const ctx=cv ? cv.getContext('2d',{alpha:true}) : null;
const bgcv=document.getElementById('bg');const bgx=bgcv ? bgcv.getContext('2d') : null;
const __npNullClassList={add(){},remove(){},toggle(){return false;},contains(){return false;}};
const __npNullEl={classList:__npNullClassList,style:{},setAttribute(){},removeAttribute(){},appendChild(){},remove(){},addEventListener(){},querySelector(){return null;},querySelectorAll(){return [];},get innerHTML(){return '';},set innerHTML(_){},get textContent(){return '';},set textContent(_){}};

// [NEW] Transition Canvas to cover HTML UI
