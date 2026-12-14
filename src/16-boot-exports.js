installSpringButtons();
requestAnimationFrame(loop);
// Menu is built and the render loop is running → the game is interactive.
// Mark readiness even if the SDK wrapper is defined later; the CrazyGames
// bootstrap will consume this flag after SDK init resolves.
window.__cgGameReady = true;
if (typeof window.__cgMarkGameReady === 'function') window.__cgMarkGameReady();

/* ==========================================================================
   CRAZYGAMES SDK v3 INTEGRATION
   ========================================================================== */

let __cgSDKInitialized = false;   // true ONLY after init() resolves
let __cgHasAdblock = false;       // true if adblocker is active
let __cgSDKEnv = 'unknown';       // 'local' | 'crazygames' | 'disabled'
let __cgHasRevivedThisRun = false;
let __cgAdSkipTimer = null;
let __cgGameplayActive = false;   // mirrors whether SDK thinks gameplay is running
let __cgLoadingStarted = false;
let __cgLoadingStopped = false;
let __cgPortalMute = false;
let __cgAdMute = false;
let __cgSettingsListener = null;

function __cgGetSDK(){
  try{return window.CrazyGames&&window.CrazyGames.SDK?window.CrazyGames.SDK:null;}catch(_){return null;}
}
function __cgGetGameModule(){
  try{const sdk=__cgGetSDK();return sdk&&sdk.game?sdk.game:null;}catch(_){return null;}
}
function __cgRefreshAudioMute(){
  const muted=!!(__cgPortalMute||__cgAdMute);
  window.__cgAudioMutedBySDK=muted;
  try{
    if(sfxGain)sfxGain.gain.value=muted?0:sfxVol*0.56;
  }catch(_){}
  try{
    if(musicEl){
      musicEl.volume=muted?0:vol;
      if(muted){
        if(!musicEl.paused)window.__cgMusicWasPlaying=true;
        musicEl.pause();
      }else if(window.__cgMusicWasPlaying&&musicWanted&&state==='playing'&&!window.__cgIsAdPlaying&&!window.__cgAdPending){
        musicEl.play().catch(()=>{});
      }
    }
  }catch(_){}
  if(!muted)window.__cgMusicWasPlaying=false;
}
function __cgSetPortalMute(on){__cgPortalMute=!!on;__cgRefreshAudioMute();}
function __cgSetAdMute(on){__cgAdMute=!!on;__cgRefreshAudioMute();}
function __cgApplySettings(settings){
  try{__cgSetPortalMute(!!(settings&&settings.muteAudio));}catch(_){}
}
function __cgApplyLocaleFromSystemInfo(){
  try{
    if(savedSettings && (savedSettings.lang==='vi'||savedSettings.lang==='en'))return;
    const info=window.CrazyGames&&window.CrazyGames.SDK&&window.CrazyGames.SDK.user&&window.CrazyGames.SDK.user.systemInfo;
    const loc=(info&&(info.locale||info.language))||'';
    if(String(loc).toLowerCase().startsWith('vi')&&currentLang!=='vi'){
      currentLang='vi';
      window.applyLang&&window.applyLang();
      window.updateSettingsButtons&&window.updateSettingsButtons();
      window.saveSettings&&window.saveSettings();
    }
  }catch(_){}
}

// ──────────────────────────────────────────────
// loadingStart() / loadingStop() — bracket REAL asset/init work.
//   loadingStart() is fired as soon as the SDK is ready (game still booting
//   fonts/music/canvas/save-restore); loadingStop() is fired only once the
//   playable menu is actually on screen (see __cgMarkGameReady()).
// ──────────────────────────────────────────────
function __cgLoadingStart() {
  if (__cgLoadingStarted) return;
  __cgLoadingStarted = true;
  const g=__cgGetGameModule();
  try { if (g&&typeof g.loadingStart==='function') g.loadingStart(); } catch (_) {}
}
function __cgLoadingStop() {
  if (__cgLoadingStopped) return;
  __cgLoadingStopped = true;
  const g=__cgGetGameModule();
  try { if (g&&typeof g.loadingStop==='function') g.loadingStop(); } catch (_) {}
}
// Called by the game when the menu is interactive. May run before OR after
// the SDK finishes init(); both orderings are handled.
window.__cgMarkGameReady = function() {
  window.__cgGameReady = true;
  if (__cgSDKInitialized) { __cgLoadingStart(); __cgLoadingStop(); }
  // Hide the boot loading overlay now that the menu is interactive.
  const bar = document.getElementById('loadingBar');
  if (bar) bar.style.width = '100%';
  const ls = document.getElementById('loadingScreen');
  if (ls) {
    // Stop intercepting input the moment the fade starts. The element is only
    // removed by a timer 400 ms later, and a throttled/loaded tab can delay
    // that timer indefinitely - leaving a fully transparent full-screen
    // overlay that silently swallows every menu click. pointer-events:none is
    // synchronous, so the menu is usable even if removal is late.
    ls.style.pointerEvents = 'none';
    ls.style.transition = 'opacity .35s ease';
    ls.style.opacity = '0';
    setTimeout(() => { try { ls.remove(); } catch (_) {} }, 400);
  }
};
// __cgGameReady có thể đã được set trước khi hàm này được khai báo.
// Gọi lại ngay để loading overlay chắc chắn được tắt ở cả local và CrazyGames.
if (window.__cgGameReady) window.__cgMarkGameReady();

// ──────────────────────────────────────────────
// gameplayStart() / gameplayStop() — driven centrally from the game loop
// via __cgSyncGameplayState(active) so EVERY pause path (ESC, shop, craft,
// stats, level-up, game-over, ad) is reported correctly.
// ──────────────────────────────────────────────
window.__cgSyncGameplayState = function(active) {
  // BUG #007 fix: early return on non-CG platforms to avoid per-frame overhead
  if (window.__PLATFORM__ !== 'crazygames') return;
  // During post-ad resuming buffer, don't toggle gameplay state
  if (window.__cgResuming) return;
  active = !!active;
  if (active === __cgGameplayActive) return;
  __cgGameplayActive = active;
  const g=__cgGetGameModule();
  if (!__cgSDKInitialized || !g) return;
  try {
    if (active && typeof g.gameplayStart==='function') g.gameplayStart();
    else if (!active && typeof g.gameplayStop==='function') g.gameplayStop();
  } catch (_) {}
};

// ──────────────────────────────────────────────
// 1.  ASYNC SDK INIT + ADBLOCK DETECTION + LOADING LIFE CYCLE
// ──────────────────────────────────────────────
function __cgWaitForSDK(timeoutMs) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    (function poll() {
      if (window.CrazyGames && window.CrazyGames.SDK) return resolve(window.CrazyGames.SDK);
      if (performance.now() - start >= timeoutMs) return reject(new Error('CrazyGames SDK load timeout'));
      setTimeout(poll, 50);
    })();
  });
}

(async function __cgBootstrap() {
  try {
    if (window.__PLATFORM__ !== 'crazygames') {
      __cgSDKEnv = 'disabled';
      __cgHasAdblock = false;
      return;
    }

    // The SDK script is injected asynchronously in <head>. Do not mark adblock
    // just because the inline game bundle reached this point first.
    await __cgWaitForSDK(10000);

    await window.CrazyGames.SDK.init();
    __cgSDKInitialized = true;
    window.__cgSDKReady = true;
    __cgSDKEnv = window.CrazyGames.SDK.environment || 'unknown';
    try{__cgMigrateLocalStorageToData&&__cgMigrateLocalStorageToData();reloadProfileFromCrazyGamesData&&reloadProfileFromCrazyGamesData();}catch(_){}
    try{__cgApplyLocaleFromSystemInfo&&__cgApplyLocaleFromSystemInfo();}catch(_){}

    // Official SDK v3 Game Settings. muteAudio MUST override in-game audio toggles.
    try{
      const game=__cgGetGameModule();
      if(game){
        __cgApplySettings(game.settings||{});
        if(typeof game.addSettingsChangeListener==='function'){
          __cgSettingsListener=(newSettings)=>__cgApplySettings(newSettings||{});
          game.addSettingsChangeListener(__cgSettingsListener);
        }
      }
    }catch(_){}

    // Signal loading start now; stop will fire once the menu is ready
    // (or immediately if the game already reported ready before init resolved).
    __cgLoadingStart();
    if (window.__cgGameReady) __cgLoadingStop();

    try {
      const hasAdblock = await window.CrazyGames.SDK.ad.hasAdblock();
      __cgHasAdblock = !!hasAdblock;
    } catch (adBlockErr) {
      __cgHasAdblock = true;
    }
    // CrazyGames SDK v3: do NOT manually request an interstitial on boot.
    // The portal controls preroll/initial monetization around loadingStart/loadingStop.
    // Manual `requestAd('midgame')` during bootstrap can be interpreted as an
    // interstitial outside a player-friendly break and may be rejected.
    // Mid-rolls are requested only from requestMidgameAd() at throttled wave breaks.

    // BUG #005 fix: Notify user if adblock is detected (CrazyGames policy requirement)
    if (window.CG_ADS_ENABLED !== false && __cgHasAdblock) {
      // Delay 3s so the notification appears after the loading screen fades
      setTimeout(() => {
        if (typeof window.showAdblockWarning === 'function') {
          window.showAdblockWarning();
        }
      }, 3000);
    }
  } catch (err) {
    __cgSDKInitialized = false;
    window.__cgSDKReady = false;
    __cgSDKEnv = window.__PLATFORM__ === 'crazygames' ? 'crazygames' : 'disabled';
    __cgHasAdblock = window.__PLATFORM__ === 'crazygames';
  }
})();

// ──────────────────────────────────────────────
// 2.  HOOK  window.newGame / window.backToMenu
// ──────────────────────────────────────────────
// NOTE: gameplayStart()/gameplayStop() are NOT called here directly.
// They are driven centrally every frame by __cgSyncGameplayState() (installed
// in the game loop) which inspects `state` + ad flags, so pause/shop/craft/
// stats/level-up/game-over all report correctly. These hooks only manage the
// per-run revive flag and the reward-ad UI.
const __cgOrigNewGame = window.newGame;
window.newGame = function() {
  __cgHasRevivedThisRun = false;
  hideRewardAdUI();
  return __cgOrigNewGame.apply(this, arguments);
};

const __cgOrigBackToMenu = window.backToMenu;
window.backToMenu = function() {
  __cgHasRevivedThisRun = false;
  hideRewardAdUI();
  return __cgOrigBackToMenu.apply(this, arguments);
};

// ──────────────────────────────────────────────
// 3.  REVIVE PLAYER
// ──────────────────────────────────────────────
function __cgRevivePlayer() {
  if(!player) return;
  player.revivesUsed = (player.revivesUsed || 0) + 1;
  // Audio is resumed by the rewarded-ad callback (resumeAudio) before this runs;
  // re-assert resume here defensively in case the context was still suspended.
  if (!window.__cgAudioMutedBySDK && AC && AC.state === 'suspended') AC.resume().catch(() => {});
  if (!window.__cgAudioMutedBySDK && musicWanted && musicEl) {
    // FIX I: Clear _lastSrcKey so setMusicSource forces a fresh load after ad
    if (musicEl.paused || musicEl.ended) {
      musicEl._lastSrcKey = null;
      setMusicSource(currentMusicIndex);
      musicEl.play().catch(() => {});
    }
  }

  state = 'playing';
  // A revived run is not completed: withdraw the death's provisional archive
  // row so a later death/victory records the run exactly once.
  try{__npDiscardProvisionalArchive();}catch(_){}
  hideRewardAdUI();
  hideDeathOverlay&&hideDeathOverlay();

  const sp = document.getElementById('splash');
  if (sp) sp.classList.add('hide');
  syncSplashVisibility();

  if (player) {
    player.dead = false;
    player.hp = player.maxHp || 100;
    player.shield = player.maxShield || 0;
    player.iframe = 180;
  }

  if (Array.isArray(ebullets)) { releaseEBullets(ebullets); ebullets.length = 0; }
  // L-HIGH-2 FIX: boss lasers use bl.life / bl._hit for lifecycle, NOT bl.active.
  // Setting bl.active=0 was a no-op; clear the array outright so no laser survives revive.
  if (Array.isArray(bossLasers)) bossLasers.length = 0;
  // Also cancel any pending boss timeouts so no scheduled laser/beam fires after revive.
  if (window.__bossTimeouts && window.__bossTimeouts.length) {
    for (const id of window.__bossTimeouts) { try { clearTimeout(id); } catch(_) {} }
    window.__bossTimeouts.length = 0;
  }

  if (Array.isArray(enemies) && player) {
    for (const e of enemies) {
      if (!e || e.dead) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d < 350 && d > 0.001) {
        const push = (350 - d) * 0.8;
        e.x += (dx / d) * push;
        e.y += (dy / d) * push;
      }
    }
  }

  last = performance.now();
  // Rewarded revive restores the run only; no extra gold/score bonus.
  saveProfileSoon&&saveProfileSoon();

  showBanner('REWARD REVIVE!', '#16c98a');
  if (player) {
    burst(player.x, player.y, '#ffd000', 60, 12, 100);
    ring(player.x, player.y, '#16c98a', 10, 250, 40);
  }
  // L-CRIT-1 FIX: mark revived so triggerGameOverAdUI/requestReviveAd won't offer another revive
  __cgHasRevivedThisRun = true;
  updateHUD();
  syncMobileUI();
}

// ──────────────────────────────────────────────
// 4.  HIDE  reward-ad UI
// ──────────────────────────────────────────────
function hideRewardAdUI() {
  const sec = document.getElementById('rewardAdSection');
  if (sec) { sec.classList.remove('reward-visible'); sec.style.display = 'none'; }
  const goldBtn=document.getElementById('goldReviveBtn');
  if(goldBtn){goldBtn.style.display='none';goldBtn.disabled=true;}
  if (__cgAdSkipTimer) { clearTimeout(__cgAdSkipTimer); __cgAdSkipTimer = null; }
  setUIAvailability(['.splashActionRow', '#deathMenuBtn', '#tutorialBtn', '#menuShopBtn', '#menuSettingsBtn', '#deathRetryBtn', '#deathMenuBtn2'],'1','auto');
}

// ──────────────────────────────────────────────
// 5.  SHOW  reward-ad button on Game Over screen
// ──────────────────────────────────────────────
function triggerGameOverAdUI() {
  if (__cgHasRevivedThisRun || window.__PLATFORM__ === 'itch') return;

  const sec = document.getElementById('rewardAdSection');
  const mount=document.getElementById('rewardAdMount');
  if (!sec) return;
  if(mount && sec.parentElement!==mount) mount.insertBefore(sec, mount.firstChild);

  const goldBtn=document.getElementById('goldReviveBtn');
  if(goldBtn){
    const alreadyRevived=!!(__cgHasRevivedThisRun || (player&&player.revivesUsed>=1));
    const canGold=!alreadyRevived && gold>=80;
    goldBtn.style.display='inline-block';
    goldBtn.disabled=!canGold;
    goldBtn.textContent=canGold?(currentLang==='vi'?'HỒI SINH (80 VÀNG)':'REVIVE (80 GOLD)'):(currentLang==='vi'?'CẦN 80 VÀNG':'NEED 80 GOLD');
  }

  if(window.CG_ADS_ENABLED === false){
    sec.classList.remove('reward-visible');
    sec.style.display='none';
    const txtNoAds=document.getElementById('adLoadingText');
    if(txtNoAds){txtNoAds.style.display='none';txtNoAds.textContent='';}
    setUIAvailability(['#deathRetryBtn','#deathMenuBtn2','#goldReviveBtn'],'1','auto');
    return;
  }

  const onCrazyGames = window.__PLATFORM__ === 'crazygames' || __cgSDKEnv === 'crazygames';
  const isAdblocked = onCrazyGames && (!__cgSDKInitialized || __cgHasAdblock);
  const canOfferAd = __cgCanOfferReviveAd();
  const btnTxt = document.getElementById('rewardReviveBtnTxt');
  const btn = document.getElementById('rewardReviveBtn');
  const bar  = document.getElementById('adLoadingBar');
  const wrap = document.getElementById('adLoadingBarWrap');
  const txt  = document.getElementById('adLoadingText');

  // On non-CrazyGames platforms and during revive-ad cooldown, keep only the gold/retry alternatives visible.
  if(!onCrazyGames || !canOfferAd){
    sec.classList.remove('reward-visible');
    sec.style.display='none';
    if(txt){txt.style.display='block';txt.style.color='#b8b8b8';txt.textContent=canOfferAd?'':(currentLang==='vi'?'Hồi sinh bằng quảng cáo sẽ xuất hiện sau.':'Ad revive will be available later.');}
    return;
  }

  sec.classList.add('reward-visible');
  sec.style.cssText = 'display:flex!important;visibility:visible!important;opacity:1!important;z-index:1000!important;pointer-events:auto!important;flex-direction:column;align-items:center;margin:18px 0 10px;width:100%;';

  if (isAdblocked) {
    if (btnTxt) btnTxt.textContent = currentLang === 'vi' ? 'KHÓA HỒI SINH (TẮT ADBLOCK)' : 'REVIVE LOCKED (DISABLE ADBLOCK)';
    if (btn) btn.style.cssText = 'display:flex;opacity:0.6;cursor:not-allowed;pointer-events:auto;';
    if (wrap) wrap.style.display = 'none';
    if (txt) {txt.style.display='block';txt.style.color='#ff5555';txt.textContent=currentLang==='vi'?'Vui lòng tắt Adblocker để dùng tính năng này.':'Please disable Adblocker to use this feature.';}
  } else {
    if (btnTxt) btnTxt.textContent = currentLang === 'vi' ? 'XEM QUẢNG CÁO ĐỂ HỒI SINH' : 'WATCH AD TO REVIVE';
    if (btn) btn.style.cssText = 'display:flex;opacity:1;cursor:pointer;pointer-events:auto;';
    if (wrap) wrap.style.display = 'none';
    if (txt) {txt.style.display='block';txt.style.color='#b8b8b8';txt.textContent=currentLang==='vi'?'Tùy chọn · Bạn cũng có thể thử lại hoặc dùng vàng.':'Optional · You can also retry or use gold.';}
    if (bar) {bar.style.transition='none';bar.style.width='0%';}
  }
  setUIAvailability(['#deathRetryBtn','#deathMenuBtn2','#goldReviveBtn'],'1','auto');
}

// ──────────────────────────────────────────────
// 6.  REQUEST REWARDED AD
// ──────────────────────────────────────────────
// requestReviveAd: định nghĩa thật là AdFlow ở cuối file (single source of truth).
// Khối này đã được gỡ để tránh chồng lớp ad manager.

// ──────────────────────────────────────────────
// 7.  REQUEST MIDGAME AD (MID-ROLL)
// ──────────────────────────────────────────────
// Frequency policy for mid-roll ads: CrazyGames requires a healthy gap between
// interstitials. We self-throttle so wave transitions never spam ads:
//   • never before wave 3,
//   • at most once every MIN_MIDGAME_GAP_MS (180s),
//   • and only on every 3rd wave boundary.
// If a request is skipped, the wave transition still proceeds immediately.
const MIN_MIDGAME_GAP_MS = 180000;
let __cgLastMidgameAdTs = -Infinity;
const REVIVE_AD_COOLDOWN_MS=10*60*1000;
let __cgNextReviveAdTs=loadNumber('np_next_revive_ad_ts',0);
function __cgCanOfferReviveAd(){return Date.now()>=__cgNextReviveAdTs && (typeof waveNum==='undefined'||waveNum>=3);}
function __cgMarkReviveAdCooldown(){__cgNextReviveAdTs=Date.now()+REVIVE_AD_COOLDOWN_MS;__cgSetUserData('np_next_revive_ad_ts',String(__cgNextReviveAdTs));}

function __cgShowAdRequestOverlay(){
  let ov=document.getElementById('npAdRequestOverlay');
  if(!ov){
    ov=document.createElement('div');ov.id='npAdRequestOverlay';
    ov.setAttribute('role','status');ov.setAttribute('aria-live','polite');
    ov.style.cssText='position:fixed;inset:0;z-index:99996;display:none;align-items:center;justify-content:center;flex-direction:column;background:rgba(2,1,10,.72);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);color:#ffd000;font-weight:900;letter-spacing:3px;text-align:center;pointer-events:auto;';
    ov.innerHTML='<div style="padding:18px 28px;border:1.5px solid rgba(255,208,0,.55);border-radius:12px;background:rgba(15,10,35,.92);box-shadow:0 0 24px rgba(255,208,0,.22)">LOADING AD…</div>';
    document.body.appendChild(ov);
  }
  ov.style.display='flex';
  const box=ov.firstElementChild;if(box)box.textContent=currentLang==='vi'?'ĐANG TẢI QUẢNG CÁO…':'LOADING AD…';
}
function __cgHideAdRequestOverlay(){const ov=document.getElementById('npAdRequestOverlay');if(ov)ov.style.display='none';}
function __cgPauseForAd(){
  window.__cgAdPending=true;window.__cgInputLocked=true;window.__cgIsAdPlaying=false;window.__cgResuming=false;
  try{resetInput();clearBossTimeouts();}catch(_){}
  __cgShowAdRequestOverlay();
  // Lock/pause immediately, but mute audio only after adStarted per CrazyGames policy.
  try{if(typeof window.__cgSyncGameplayState==='function')window.__cgSyncGameplayState(false);}catch(_){}
}
function __cgResumeAfterAd(cb){
  window.__cgAdPending=false;window.__cgIsAdPlaying=false;window.__cgResuming=true;
  const tid=setTimeout(()=>{
    // M-HIGH-2 FIX: splice this tid from __cgAdTimers so the array doesn't grow
    // across long sessions (was push-only, +1 tid per ad resume).
    if(window.__cgAdTimers){const idx=window.__cgAdTimers.indexOf(tid);if(idx>=0)window.__cgAdTimers.splice(idx,1);}
    window.__cgInputLocked=false;window.__cgResuming=false;
    __cgHideAdRequestOverlay();
    try{resetInput();}catch(_){}
    try{if(!window.__cgAudioMutedBySDK&&AC&&AC.state==='suspended')AC.resume().catch(()=>{});}catch(_){}
    __cgSetAdMute(false);
    last=performance.now();
    try{if(typeof cb==='function')cb();}catch(_){}
  },220);
  if(window.__cgAdTimers)window.__cgAdTimers.push(tid);
}
function __cgRequestAdSafe(kind,onSuccess,onFail){
  const sdk=__cgGetSDK();
  if(window.CG_ADS_ENABLED === false||(kind!=='midgame'&&kind!=='rewarded')||window.__PLATFORM__!=='crazygames'||!__cgSDKInitialized||__cgHasAdblock||!sdk||!sdk.ad||typeof sdk.ad.requestAd!=='function'){
    if(typeof onFail==='function')onFail({code:'sdkUnavailable',message:'CrazyGames SDK ad module unavailable'});return;
  }
  let settled=false;__cgPauseForAd();
  const finish=(ok,error)=>{if(settled)return;settled=true;clearTimeout(timeout);__cgResumeAfterAd(()=>{if(ok){if(typeof onSuccess==='function')onSuccess();}else if(typeof onFail==='function')onFail(error);});};
  const timeout=setTimeout(()=>finish(false,{code:'timeout',message:'Ad callback timeout'}),15000);
  try{
    sdk.ad.requestAd(kind,{
      adStarted:()=>{window.__cgAdPending=false;window.__cgIsAdPlaying=true;window.__cgInputLocked=true;__cgSetAdMute(true);try{if(AC&&AC.state==='running')AC.suspend().catch(()=>{});}catch(_){}},
      adFinished:()=>finish(true),
      adError:(error)=>finish(false,error||{code:'other',message:'Ad error'})
    });
  }catch(error){finish(false,error);}
}
window.requestReviveAd=function(){
  if(window.CG_ADS_ENABLED === false)return;
  if(__cgHasRevivedThisRun||window.__PLATFORM__==='itch')return;
  if(window.__PLATFORM__!=='crazygames'){return;}
  if(!__cgCanOfferReviveAd()) { hideRewardAdUI(); triggerGameOverAdUI(); return; }
  if(!__cgSDKInitialized||__cgHasAdblock){if(typeof window.showAdblockWarning==='function')window.showAdblockWarning();return;}
  __cgMarkReviveAdCooldown();__cgRequestAdSafe('rewarded',()=>__cgRevivePlayer(),()=>{if(typeof window.showAdblockWarning==='function')window.showAdblockWarning();});
};
window.requestMidgameAd=function(onComplete){
  const done=()=>{if(typeof onComplete==='function')onComplete();};
  if(window.CG_ADS_ENABLED === false){done();return;}
  if(window.__PLATFORM__!=='crazygames'||!__cgSDKInitialized||__cgHasAdblock||bossActive){done();return;}
  const nowTs=performance.now();
  if(waveNum<4||((waveNum-1)%3!==0)||(nowTs-__cgLastMidgameAdTs)<MIN_MIDGAME_GAP_MS||__cgHasRevivedThisRun){done();return;}
  __cgLastMidgameAdTs=nowTs;
  __cgRequestAdSafe('midgame',done,done);
};
const SHOP_REWARD_AD_MIN_GAP_MS=120000;
let __cgShopRewardNextTs=loadNumber('np_shop_reward_next_ts',0);
let __cgShopRewardTicker=0;
function updateShopRewardAdButton(){const btn=document.getElementById('shopRewardAdBtn');if(!btn)return;if(window.CG_ADS_ENABLED === false){btn.style.display='none';btn.disabled=true;return;}const isLocal=location.protocol==='file:'||/^(localhost|127\.0\.0\.1)$/i.test(location.hostname||'');const canShow=isLocal||(window.__PLATFORM__==='crazygames'&&__cgSDKInitialized&&!__cgHasAdblock);btn.style.display=canShow?'inline-block':'none';if(!canShow){btn.disabled=true;btn.textContent=currentLang==='vi'?'QC KHÔNG KHẢ DỤNG':'AD UNAVAILABLE';return;}const rem=Math.max(0,__cgShopRewardNextTs-Date.now());const ready=rem<=0&&!window.__cgAdPending&&!window.__cgIsAdPlaying;btn.disabled=!ready;if(ready)btn.textContent=currentLang==='vi'?'XEM QC · +25-50 VÀNG':'WATCH AD · +25-50 GOLD';else btn.textContent=(currentLang==='vi'?'QC VÀNG: ':'GOLD AD: ')+Math.ceil(rem/1000)+'s';}
function grantShopRewardGold(){if(Date.now()<__cgShopRewardNextTs)return;const amount=randi(25,51);addGold(amount); // routes through the tamper-guarded setter (clamp + rate limit) instead of a raw global write
saveProfileSoon&&saveProfileSoon();__cgShopRewardNextTs=Date.now()+randi(SHOP_REWARD_AD_MIN_GAP_MS,300001);try{__cgSetUserData('np_shop_reward_next_ts',String(__cgShopRewardNextTs));}catch(_){ }if(typeof player!=='undefined'&&player)floatText(player.x,player.y-44,'+'+amount+' GOLD','#ffd000',true);SFX.coin();window.renderShop&&window.renderShop();if(typeof player!=='undefined'&&player&&typeof updateHUD==='function')updateHUD();updateShopRewardAdButton();}
function requestShopRewardAd(){if(window.CG_ADS_ENABLED === false)return updateShopRewardAdButton();if(Date.now()<__cgShopRewardNextTs)return updateShopRewardAdButton();const isLocal=location.protocol==='file:'||/^(localhost|127\.0\.0\.1)$/i.test(location.hostname||'');if(window.__PLATFORM__!=='crazygames'){if(isLocal){grantShopRewardGold();}return;}if(!__cgSDKInitialized||__cgHasAdblock){if(typeof window.showAdblockWarning==='function')window.showAdblockWarning();return;}__cgRequestAdSafe('rewarded',grantShopRewardGold,()=>{if(typeof window.showAdblockWarning==='function')window.showAdblockWarning();updateShopRewardAdButton();});}
const __shopRewardBtn=document.getElementById('shopRewardAdBtn');if(__shopRewardBtn)__shopRewardBtn.onclick=(e)=>{e.preventDefault();requestShopRewardAd();};if(window.__shopRewardInterval){try{clearInterval(window.__shopRewardInterval);}catch(_){}window.__shopRewardInterval=null;}window.__shopRewardInterval=setInterval(()=>{try{updateShopRewardAdButton();}catch(_){ }},1000);updateShopRewardAdButton();

try{
  if(window.CG_ADS_ENABLED === false){
    ['rewardAdSection','rewardReviveBtn','adSkipContainer','shopRewardAdBtn'].forEach(id=>{const el=document.getElementById(id);if(el){el.style.display='none';el.setAttribute('aria-hidden','true');el.disabled=true;}});
  }
}catch(_){}

const __rewardBtn=document.getElementById('rewardReviveBtn');
if(__rewardBtn)__rewardBtn.onclick=()=>window.requestReviveAd();

const __deathRetryBtn=document.getElementById('deathRetryBtn');if(__deathRetryBtn)__deathRetryBtn.onclick=()=>{hideDeathOverlay&&hideDeathOverlay();hideRewardAdUI&&hideRewardAdUI();window.startFreshRun();};
// FEATURE: instant retry from the death screen with R. The RETRY button already
// exists; keyboard users had to tab to it. Guarded so an ad, a confirm dialog,
// an unfinished scene wipe, or a hard-data-wipe reload cannot start a run from
// a stale keypress. R is a skill key during play, so this only arms at death.
function __npRetryFromDeath(){
  if(state!=='dead')return false;
  if(window.__cgInputLocked||window.__cgIsAdPlaying||window.__cgAdPending||window.__cgResuming)return false;
  if(__npTransitionGameplayHold||transitionTimer>0)return false;
  if(__npSuppressAutoSave)return false;
  // Adventure victory also uses state='dead' but shows the splash summary, not
  // the death screen; R must not discard those results.
  const ov=document.getElementById('deathOverlay');
  if(!ov||!ov.classList.contains('show'))return false;
  const dlg=document.getElementById('npConfirmOverlay');
  if(dlg&&dlg.classList.contains('show'))return false;
  hideDeathOverlay&&hideDeathOverlay();hideRewardAdUI&&hideRewardAdUI();
  window.startFreshRun();
  return true;
}
window.__npRetryFromDeath=__npRetryFromDeath;
addEventListener('keydown',e=>{
  if(e.repeat||e.isComposing||e.key==='Process'||e.keyCode===229)return;
  if(isEditableTarget(e.target)||state!=='dead'||e.code!=='KeyR')return;
  if(__npRetryFromDeath())e.preventDefault();
});

const __deathMenuBtn2=document.getElementById('deathMenuBtn2');if(__deathMenuBtn2)__deathMenuBtn2.onclick=()=>{hideDeathOverlay&&hideDeathOverlay();hideRewardAdUI&&hideRewardAdUI();window.backToMenu();};
const __goldRewardBtn=document.getElementById('goldReviveBtn');
if(__goldRewardBtn)__goldRewardBtn.onclick=()=>{
  if(gold < 80) return;
  if(player && player.revivesUsed >= 1) return;
  if(__cgHasRevivedThisRun) return; // L-CRIT-1 FIX: gold path also consumes the one-time revive
  gold -= 80;
  // L-HIGH-6 FIX: reuse __cgRevivePlayer so ebullets/bossLasers/enemies are cleared consistently.
  // Override hp fraction first (gold revive = 70% vs ad revive = 100%).
  if(player){
    player.dead = false;
    player.hp = player.maxHp * 0.7;
    player.shield = player.maxShield || 0;
    player.iframe = 180;
    player.revivesUsed = (player.revivesUsed || 0) + 1;
  }
  state = 'playing';
  try{__npDiscardProvisionalArchive();}catch(_){}
  hideRewardAdUI();
  hideDeathOverlay&&hideDeathOverlay();
  const __spGold=document.getElementById('splash');if(__spGold)__spGold.classList.add('hide');
  syncSplashVisibility();
  // Clear combat threats so gold-revive isn't instantly re-killed by pending boss laser / enemy bullets.
  if (Array.isArray(ebullets)) { releaseEBullets(ebullets); ebullets.length = 0; }
  if (Array.isArray(bossLasers)) bossLasers.length = 0; // L-HIGH-2 FIX: clear by value (active=0 was a no-op)
  if (window.__bossTimeouts && window.__bossTimeouts.length) {
    for (const id of window.__bossTimeouts) { try { clearTimeout(id); } catch(_) {} }
    window.__bossTimeouts.length = 0;
  }
  if (Array.isArray(enemies) && player) {
    for (const e of enemies) {
      if (!e || e.dead) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d < 350 && d > 0.001) {
        const push = (350 - d) * 0.8;
        e.x += (dx / d) * push;
        e.y += (dy / d) * push;
      }
    }
  }
  showBanner('GOLD REVIVE!', '#ffd000');
  if(player){
    burst(player.x,player.y,'#ffd000',60,12,100);
    ring(player.x,player.y,'#ffd000',10,250,40);
  }
  // L-CRIT-1 FIX: gold revive also consumes the per-run revive allotment
  __cgHasRevivedThisRun = true;
  updateHUD();
  syncMobileUI();
  saveProfileSoon&&saveProfileSoon();
  last = performance.now();
};

window.__cgCleanup = function() {
  try { clearBossTimeouts(); } catch (_) {}
  try { clearAdTimers(); } catch (_) {}
  if (window.__cgSpringInterval) {
    try { clearInterval(window.__cgSpringInterval); } catch (_) {}
    window.__cgSpringInterval = null;
  }
  if (window.__shopRewardInterval) {
    try { clearInterval(window.__shopRewardInterval); } catch (_) {}
    window.__shopRewardInterval = null;
  }
  if (__cgAdSkipTimer) { try { clearTimeout(__cgAdSkipTimer); } catch (_) {} __cgAdSkipTimer = null; }
  try{const g=__cgGetGameModule();if(g&&__cgSettingsListener&&typeof g.removeSettingsChangeListener==='function')g.removeSettingsChangeListener(__cgSettingsListener);}catch(_){}
  __cgSettingsListener=null;
  window.__cgAdPending = false;
  window.__cgIsAdPlaying = false;
  window.__cgInputLocked = false;
  __cgSetAdMute(false);
  try{__cgHideAdRequestOverlay();}catch(_){}
};

// ──────────────────────────────────────────────
// BUG #002 FIX: happyTime() — Must call when the player achieves
// something great (boss kill, level-up, wave clear). This is a
// CrazyGames SDK v3 requirement for monetization optimization.
// ──────────────────────────────────────────────
let __cgLastHappyTs=0;
const HAPPY_MIN_GAP_MS=60000; // Tối đa 1 lần/phút

window.__cgHappyTime = function() {
  if (window.__PLATFORM__ !== 'crazygames') return;
  const now=performance.now();
  if(now-__cgLastHappyTs<HAPPY_MIN_GAP_MS)return;
  __cgLastHappyTs=now;
  const g=__cgGetGameModule();
  if (!__cgSDKInitialized || !g) return;
  try { if (typeof g.happytime === 'function') g.happytime(); } catch (_) {}
};

// BUG #014 FIX: pagehide covers iframe teardown; unload is blocked by some host
// Permissions Policies and only adds a console violation in those documents.
try {
  window.addEventListener('pagehide', () => { if (typeof window.__cgCleanup === 'function') window.__cgCleanup(); });
} catch (_) {}


  // Export core gameplay functions so later patch layers can safely reference them
  // across IIFE boundaries without causing ReferenceError.
  // Skill click/tap help tooltip (PC + mobile safe)
(function installSkillTooltip(){const box=document.getElementById('npSkillTooltip');if(!box)return;const names=['TIME FRACTURE','NOVA BURST','PHANTOM RUSH','ORBITAL SHIELD','PLASMA STORM'],info=['Freezes nearby enemies in place for 4 seconds.','Radial explosion / ultimate effect around your ship.','Invulnerable rush. Now collides with walls and pushes out safely.','Summons orbiting shields that damage enemies and block bullets.','Hold/aim a wide energy beam. More kills increase its resonance damage.'];let timer=0;function show(i){const description=info[i];if(!description)return;const binding=__npKeyBindingLabel('skill'+(i+1));box.innerHTML='<b>'+binding+' · '+names[i]+'</b><br>'+description;box.classList.add('show');box.setAttribute('aria-hidden','false');clearTimeout(timer);timer=setTimeout(()=>{box.classList.remove('show');box.setAttribute('aria-hidden','true');},4200);}for(let i=0;i<5;i++){const el=document.getElementById('sk'+i);if(!el)continue;el.addEventListener('click',e=>{if(state==='playing'||state==='paused'||state==='levelup'){show(i);e.preventDefault();}},true);el.addEventListener('pointerenter',()=>show(i));}})();

  // S-HIGH-1 FIX: do NOT export __cgRevivePlayer to window scope. Previously a user
  // could open DevTools and call window.__cgRevivePlayer() to revive instantly —
  // bypassing the rewarded-ad flow, the gold cost, AND the (now-fixed) per-run
  // __cgHasRevivedThisRun guard. Internal callers use the local __cgRevivePlayer
  // reference directly, so the export is unnecessary.
  // (die / hideDeathOverlay / hideRewardAdUI / triggerGameOverAdUI are still
  // exported because the later hardening patches reference them via window.)
  if (typeof hideDeathOverlay === 'function') window.hideDeathOverlay = hideDeathOverlay;
  // Export local CrazyGames UI helpers for the later hardening patches.
  // Without these, the patches outside this IIFE throw ReferenceError and boot stops.
  if (typeof hideRewardAdUI === 'function') window.hideRewardAdUI = hideRewardAdUI;
  if (typeof triggerGameOverAdUI === 'function') window.triggerGameOverAdUI = triggerGameOverAdUI;

  // QA/test hooks — no gameplay effect. They let the automated test suite drive
  // and observe the single-file build without reaching into IIFE scope.
  try{
    window.__npQA={
      getMode(){return gameMode;},
      // Adventure boss-encounter state, for tests of the resume/defeat bookkeeping.
      getAdvBoss(){return {
        b1Spawned:!!window.__advBoss1Spawned, b2Spawned:!!window.__advBoss2Spawned,
        b1Defeated:!!window.__advBoss1Defeated, b2Defeated:!!window.__advBoss2Defeated,
        resume:window.__npResumeBoss||0,
        pendingTimers:(window.__bossTimeouts||[]).length,
        bosses:enemies.filter(e=>e&&e.type==='boss').map(e=>({enc:e.advEncounter,r:e.r})),
      };},
      startBossWave(enc){startBossWave(enc);},
      // Start a boss-death cutscene (the only runtime path that changes zoom).
      // Used to prove the cached world->screen transform tracks zoom, not just
      // camera panning.
      startCutscene(){
        if(!player)return false;
        cutscene={t:4000,x:player.x+300,y:player.y+300};
        return true;
      },
      // Spawn a boss synchronously, as the 1.4s warning timer would, so tests can
      // observe the entity without waiting on jsdom timers.
      spawnBossNow(enc){return typeof spawnBoss==='function'?spawnBoss(BOSS_VARIANTS[0].id,enc):null;},
      refreshBossBarForTest(e){if(typeof refreshBossBar!=='function')return false;refreshBossBar(e);return true;},
      startBossWaveForTest(enc){if(typeof startBossWave==='function')startBossWave(enc);},
      getEnemyCount(){return (enemies||[]).length;},
      // Drops every enemy and rebuilds the grid: the only way to prove a spawn SUCCEEDS
      // in the same run where the cap refused it (positive control).
      clearEnemiesForTest(){if(Array.isArray(enemies)){enemies.length=0;rebuildEnemyGrid();}},
      rebuildEnemyGridForTest(){rebuildEnemyGrid();},
      // Fill the enemy list to the cap with live (non-dead) entries so a boss spawn is
      // refused exactly as it is in a crowded late-game frame. Returns how many it added.
      fillEnemiesToCap(){
        let added=0;
        while(Array.isArray(enemies)&&enemies.length<CAP_ENEMIES){
          const e=spawnAt('grunt',player?player.x:0,player?player.y:0);
          if(!e)break;e.spd=0;added++;
        }
        return added;
      },
      spawnMiniBossForTest(){if(typeof spawnMiniBoss!=='function')return false;spawnMiniBoss();return true;},
      getMap(){return selectedAdventureMap;},
      getWeather(){return typeof weather==='string'?weather:'';},
      // Test/bench hook: pin the weather so a measurement window has a known
      // draw workload. Rain streaks alone are ~400 canvas operations per frame,
      // so an unpinned window measures the weather lottery instead of the code.
      setWeather(w){if(typeof w!=='string'||!w)return null;weather=w;_prevWeather=w;weatherTimer=Infinity;return weather;},
      // Quality/auto-scaling state, so tests can assert the render path they are
      // measuring (glow and particle caps change the draw-call profile entirely).
      getQuality(){return {GFX:typeof GFX==='number'?GFX:-1,lowQuality:!!lowQuality,mobileLowPerf:!!mobileLowPerf,mobileMode:!!mobileMode,fpsCap:typeof fpsCap==='number'?fpsCap:0,displayFps:typeof displayFps==='number'?displayFps:0,dynParticleCap:typeof dynParticleCap==='number'?dynParticleCap:0};},
      reloadProfileFromCrazyGamesDataForTest(){reloadProfileFromCrazyGamesData();},
      getState(){return state;},
      getPlayerX(){return player&&Number.isFinite(player.x)?player.x:null;},
      getPlayerY(){return player&&Number.isFinite(player.y)?player.y:null;},
      getMobile(){return mobileMode?mobileInput:null;},
      getQuest(){return questSystem?{mainCompleted:!!(questSystem.main&&questSystem.main.completed),side:(Array.isArray(questSystem.side)?questSystem.side.length:0),mainId:questSystem.main?questSystem.main.id:null,mainProgress:questSystem.main&&Number.isFinite(questSystem.main.progress)?questSystem.main.progress:0,mainTotal:questSystem.main&&Number.isFinite(questSystem.main.total)?questSystem.main.total:0}:null;},
      // Install a fixed quest (as main or first side slot) so quest-progress
      // regression tests do not depend on the random quest roll. Same shape as
      // setComboQuestProbe, generalized to any quest type/target.
      installQuestProbe(id,type,target,total,main){
        if(!questSystem||typeof id!=='string'||typeof type!=='string'||typeof target!=='string'||!Number.isSafeInteger(total)||total<2)return false;
        const q={id,type,target,title:id.toUpperCase(),total,progress:0,completed:false,main:!!main,reward:{xp:0,mats:{}}};
        if(main){questSystem.main=q;}
        else{if(!Array.isArray(questSystem.side))questSystem.side=[];if(questSystem.side.length)questSystem.side[0]=q;else questSystem.side.push(q);}
        updateQuestUI();return true;
      },
      // Drive the real dash entry point (the same function the SPACE key and the
      // mobile DASH button call) for the dash-quest counting regression.
      attemptDashForTest(x,y){if(typeof attemptDash!=='function')return false;return !!attemptDash(Number(x)||0,Number(y)||0);},
      // The exact gameplay-text translator floatText uses — lets i18n tests
      // assert a translated string without digging floaters out of the render.
      trForTest(s){return typeof trGameplayText==='function'?trGameplayText(s):s;},
      // Banner translation + live-region announcement, so the i18n/accessibility
      // regressions assert the rendered DOM instead of re-implementing the lookup.
      bannerTextForTest(txt){if(typeof showBanner!=='function')return null;showBanner(txt,'#ffffff');const el=document.getElementById('banner');return el?el.textContent:null;},
      // Spoken content: the zero-width re-announce marker is stripped, because tests
      // assert what an assistive-tech user hears, not the mutation trick itself.
      announceTextForTest(){const el=document.getElementById('npAnnouncer');return el?el.textContent.replace(/\u200B/g,''):null;},
      // The raw live-region string, so a test can prove a repeated announcement is an
      // actual text mutation rather than a same-value write.
      announceRawForTest(){const el=document.getElementById('npAnnouncer');return el?el.textContent:null;},
      announceForTest(txt,now){return announceGameplay(txt,now);},
      questLabelForTest(id){return typeof __npQuestLabel==='function'?__npQuestLabel({id,title:id}):null;},
      streakStripForTest(){const el=document.getElementById('dailyContractStreakStrip');if(!el)return null;return Array.from(el.children).map(c=>({date:c.dataset.date,done:c.classList.contains('done'),today:c.classList.contains('today'),label:c.getAttribute('aria-label')}));},
      poolClearProbe(){return typeof window.__npPoolSizes==='function'?window.__npPoolSizes():null;},
      // Re-render the reroll cost label and read it back (i18n regression for
      // the raw 'GOLD' that used to leak into the vi UI).
      rerollCostLabelForTest(){if(typeof updRerollBtn==='function')updRerollBtn();const el=document.getElementById('rerollCost');return el?el.textContent:'';},
      getDifficulty(){return difficulty;},
      // Drive the combo/quest hot path in regression tests without changing
      // production controls or relying on a simulated enemy kill.
      tickCombo(dt){if(typeof tickCombo==='function')tickCombo(dt);},
      setComboState(count,timer){if(!Number.isFinite(count)||!Number.isFinite(timer))return false;comboState.count=Math.max(0,Math.floor(count));comboState.timer=Math.max(0,timer);return true;},
      // The second side slot is pinned to a non-combo quest: QUEST_POOL can roll
      // 'combo_reach' for it, and then the test cannot tell its probe card apart
      // from an unrelated identically-titled card. That collision made the combo
      // regression intermittently fail on roughly one run in five.
      setComboQuestProbe(total){if(!questSystem||!Array.isArray(questSystem.side)||!Number.isSafeInteger(total)||total<2)return false;const q={id:'combo_reach',type:'combo',target:'reach',title:'COMBO CHAIN',total,progress:0,completed:false,main:false,reward:{xp:0,mats:{}}};const filler={id:'pickup_mat',type:'pickup',target:'material',title:'MATERIAL SCAVENGER',total:999,progress:0,completed:false,main:false,reward:{xp:0,mats:{}}};questSystem.side=[q,filler];updateQuestUI();return true;},
      getPlayer(){return player;},
      // Controlled input for HUD regression tests; no gameplay code uses this.
      setKillCountForTest(kills){if(!stats||!Number.isSafeInteger(kills)||kills<0)return false;stats.kills=kills;return true;},
      refreshHudForTest(){if(typeof updateHUD!=='function')return false;updateHUD();return true;},
      // Entity census for benchmarks/tests. Read-only, no gameplay effect.
      getCounts(){return {enemies:enemies?enemies.length:0,bullets:bullets?bullets.length:0,particles:particles?particles.length:0,orbs:orbs?orbs.length:0,turrets:turrets?turrets.length:0,ebullets:ebullets?ebullets.length:0,walls:walls?walls.length:0};},
      // Spatial-grid integrity: every live enemy must be findable exactly once.
      checkGridIntegrity(){const listed=new Set();let entries=0,dupes=0;for(let i=0;i<spatialGrid.length;i++){let e=spatialGrid[i];while(e){entries++;if(listed.has(e))dupes++;listed.add(e);e=e._gnext;}}const alive=(enemies||[]).filter(function(e){return e&&e.hp>0&&!(e.dive&&e.under);});return {entries:entries,unique:listed.size,dupes:dupes,alive:alive.length,missing:alive.filter(function(e){return !listed.has(e);}).length};},
      getCellInfo(){return {CELL:CELL,GRID_W:GRID_W,cells:spatialGrid.length};},
      gridQueryLen(x,y,r){return gridQuery(x,y,r).length;},
      gridQueryInto(x,y,r,out){return gridQuery(x,y,r,out);},
      // Hot-path allocation probes. gridQueryNoOut returns the SHARED pooled
      // buffer (read-only observation: tests must not keep long-lived
      // references to it). gridQueryAllocCount is the number of queries that
      // ran with the pool exhausted — 0 in normal play; a non-zero value means
      // a caller holds a query result across more than 16 nested queries.
      gridQueryNoOut(x,y,r){return gridQuery(x,y,r);},
      // The ring length, so a test can pin the documented wrap distance instead of
      // hardcoding 16 and passing by coincidence if the pool is shrunk.
      gridQueryPoolSize(){return __NP_QUERY_BUFS;},
      // Dedicated-out form: proves the index-writing loop also truncates a
      // caller buffer that was longer than the new result.
      gridQueryWithOut(x,y,r,out){return gridQuery(x,y,r,out);},
      gridQueryAllocCount(){return typeof __npQueryAllocs==='number'?__npQueryAllocs:-1;},
      // Wall index parity probes: the indexed wall queries must agree with a
      // brute-force scan over `walls` (the test keeps its own reference copy).
      wallsForTest(){return (walls||[]).map(function(w,i){return {x:w.x,y:w.y,w:w.w,h:w.h,wi:i};});},
      ptInWallForTest(x,y){return ptInWall(x,y);},
      circleVsWallsForTest(x,y,r){const c=circleVsWalls(x,y,r,false);return {x:c.x,y:c.y};},
      wallContainingPointForTest(x,y){const w=wallContainingPoint(x,y);return w?{x:w.x,y:w.y,w:w.w,h:w.h,wi:w._wi}:null;},
      wallIndexVersion(){return wallIndexVersion;},
      // O(1) kill path and its membership stamp, for regression tests.
      killEnemyForTest(eOrIdx){if(typeof killEnemy!=='function')return false;killEnemy(eOrIdx);return true;},
      enemyListVersionForTest(){return enemyListVersion;},
      getKillCountForTest(){return stats&&Number.isFinite(stats.kills)?stats.kills:-1;},
      // Material-pity counter (wrapped killEnemy path) — regression coverage for
      // the object-form kill path.
      getMaterialPityKills(){return typeof __npMaterialPityKills==='number'?__npMaterialPityKills:-1;},
      enemyIndexOfForTest(e){return enemies?enemies.indexOf(e):-1;},
      // Ghost/ebullet pool probes (reuse counters are in poolStats()).
      spawnGhostForTest(col){if(typeof spawnPlayerGhost!=='function')return null;return spawnPlayerGhost(col||'#1fb6c9');},
      ghostCount(){return ghosts?ghosts.length:0;},
      getGhostForTest(){return typeof getGhost==='function'?getGhost():null;},
      freeGhostForTest(g){if(typeof freeGhost!=='function')return;freeGhost(g);},
      enemyShotForTest(x,y,a,spd,dmg,col,r){if(typeof enemyShot!=='function')return false;enemyShot(x,y,a,spd,dmg,col,r);return true;},
      getEBulletsLen(){return ebullets?ebullets.length:0;},
      getEBulletForTest(){return typeof getEBullet==='function'?getEBullet():null;},
      freeEBulletForTest(b){if(typeof freeEBullet!=='function')return;freeEBullet(b);},
      releaseEBulletsForTest(){if(typeof releaseEBullets!=='function')return;releaseEBullets(ebullets);ebullets.length=0;},
      rollDmgForTest(base){if(typeof rollDmg!=='function')return null;const{d,crit}=rollDmg(base);return {d,crit};},
      nearestEnemyForTest(x,y,exclude,radius){return nearestEnemy(x,y,exclude,radius);},
      spawnEnemyForTest(type,x,y){const e=spawnAt(type,x,y);if(e){e.spawnT=0;rebuildEnemyGrid();}return e;},
      // Enemy-cap contract: spawnAt() owns the cap and returns null past it, and
      // CAP_ENEMIES is exposed so a test asserts the real constant, not a copy.
      getCapEnemies(){return CAP_ENEMIES;},
      // Death-path invariant: die() floors hp at 0. Leavers subtract without
      // clamping, so a lethal overkill used to leave a negative hull on the corpse
      // for every later reader (death stats, revive maths) to trip over.
      damagePlayerForTest(d,cause){if(typeof damagePlayer!=='function')return false;damagePlayer(d,cause);return true;},
      dieForTest(){if(typeof die!=='function')return false;die();return true;},
      getHp(){return player&&Number.isFinite(player.hp)?player.hp:null;},
      setHpForTest(v){if(!player||!Number.isFinite(v))return false;player.hp=v;return true;},
      // Spatial-grid freshness probe: after a full update() the grid must describe
      // exactly the live list. spawnWaveBatch runs AFTER the mid-update rebuild, so
      // without the end-of-update rebuild a fresh spawn is invisible to queries.
      gridMembers(){const out=[];for(let gy=0;gy<GRID_W;gy++)for(let gx=0;gx<GRID_W;gx++){let e=spatialGrid[gy*GRID_W+gx];while(e){out.push(e);e=e._gnext;}}return out;},
      // Damage provenance + death-screen surfaces (see __npNoteDamage / __npKillerRowHtml).
      getDmgByCause(){return stats&&stats.dmgByCause?Object.assign({},stats.dmgByCause):null;},
      getStatsDmgTaken(){return stats&&Number.isFinite(stats.dmgTaken)?stats.dmgTaken:-1;},
      topDamageCause(){return typeof __npTopDamageCause==='function'?__npTopDamageCause():null;},
      getBestDelta(){return typeof __npBestDelta==='function'?__npBestDelta():null;},
      setScoreForTest(v){if(!Number.isFinite(v))return false;score=v;return true;},
      setHighScoreForTest(v){if(!Number.isFinite(v)||v<0)return false;highScore=v;return true;},
      normalizePlayerAfterLoadForTest(){if(typeof normalizePlayerAfterLoad==='function')normalizePlayerAfterLoad();return true;},
      // Live enemy list (not a copy): tests need a real entity to kill through the
      // genuine kill path rather than a stub.
      getEnemiesForTest(){return enemies?enemies.slice():[];},
      // Live orb records (not a copy): XP-orb pooling tests need the real objects.
      getOrbsForTest(){return orbs?orbs.slice():[];},
      // Rain/snow opacity buckets, for the batching invariant (one stroke per band).
      weatherGroupForTest(){return typeof window.__npWeatherGroup==='function'?window.__npWeatherGroup():null;},
      // Glow/particle multipliers for the CURRENT GFX level. The hoisted lookup
      // tables must produce exactly the values the old inline literals did.
      getGfxMuls(){return {gfx:GFX,lowPerf:!!(mobileLowPerf&&mobileMode),glow:glowAlphaMul(),particles:maxParticleMul()};},
      // All four GFX levels, both platform branches: GFX is a mutable setting, so
      // the hook walks it and restores it. Lets a test pin the WHOLE table rather
      // than only the level the boot happens to select.
      gfxMulsTable(){const saved=GFX,rows=[];for(let g=0;g<4;g++){GFX=g;rows.push([glowAlphaMul(),maxParticleMul()]);}GFX=saved;return rows;},
      tickParasiticMagnetForTest(dt){if(typeof updateParasiticMagnet==='function')updateParasiticMagnet(dt);},
      offscreenArrowsForTest(){updateOffscreenArrows();return offscreenArrows.slice(0,__npOffscreenArrowCount);},
      arrowPointsForTest(sz,a){const pts=__npArrowPts(sz,Math.cos(a),Math.sin(a));
        return pts.map(p=>({x:p[0],y:p[1]}));},
      // Test/bench hook: kill the player through the real damage path so the
      // death screen can be exercised without simulating combat.
      finishPlayer(){if(typeof player==='undefined'||!player)return false;if(typeof damagePlayer==='function'){damagePlayer(player.maxHp*2+1);}return state==='dead';},
      // Vignette mirror state, so tests can assert the per-frame class cache
      // never goes stale relative to the element's real class list.
      getVignetteState(){return {red:__npVignetteRed,green:__npVignetteGreen,slow:__npSlowVignetteOn,cls:__npLowHpVignette?__npLowHpVignette.className:null};},
      getBossLasersLen(){return bossLasers?bossLasers.length:0;},
      getDpsWindowLen(){return dpsWindowCount;},
      getDpsWindowEntry(i){return dpsWindowAt(i);},
      calcDpsForTest(){return calcDPS();},
      getBossActive(){return bossActive;},
      // True once the entry transition has released gameplay input. startFreshRun()
      // flips data-state to 'playing' at frame 0 of a 1200 ms wipe, so waiting on
      // data-state alone returns while keys are still being discarded. E2E uses
      // this to wait for genuine input readiness instead of guessing.
      isInputReady(){return state==='playing'&&!__npTransitionGameplayHold&&!(typeof transitionTimer==='number'&&transitionTimer>0);},
      // Exposes the wipe state so browser E2E can wait on the game's own clock
      // instead of a wall-clock guess (software-rendered WebKit is ~2 fps).
      getTransitionState(){return {timer:transitionTimer,hold:__npTransitionGameplayHold,nextState:SceneManager.nextState,state:state};},
      // World->screen transform, for equivalence tests against the reference
      // formula. Returns the cached coefficients alongside the mapping.
      w2s(x,y){return {x:w2sx(x),y:w2sy(y),z:__npW2Sx,ox:__npW2Sox,oy:__npW2Soy};},
      w2sCoeffs(){return {z:__npW2Sx,ox:__npW2Sox,oz:__npW2Sy,oy:__npW2Soy,camX:cam?cam.x:0,camY:cam?cam.y:0,zoom:zoom,shx:frameShakeX,shy:frameShakeY,VW:VW,VH:VH,viewL:__npViewL,viewR:__npViewR,viewT:__npViewT,viewB:__npViewB};},
      // On-screen test, for tests of the cached viewport bounds.
      vis(x,y,m){return vis(x,y,m);},
      // Entity-shaped on-screen test used by the simulation (culling, offscreen
      // despawn, separation). Exposed so tests can prove it agrees with vis()
      // and with the original uncached formula while the camera moves.
      onScreen(x,y,m){return isOnScreen({x:x,y:y},m);},
      // Live projectile trail points, as the SAME objects the renderer iterates.
      // Lets a test assert no two bullets share a pooled point (a pool that hands
      // out the same record twice would tear one bullet's trail into another's).
      trailPoints(){const out=[];for(const b of (bullets||[])){if(b&&Array.isArray(b.trail))for(const p of b.trail)out.push(p);}return out;},
      liveBullets(){return (bullets||[]).slice();},
      bulletTrailLens(){return (bullets||[]).map(b=>b&&Array.isArray(b.trail)?b.trail.length:-1);},
      // Upgrade rarity: expose the lookup plus the catalogue it must honour, so
      // the suite can assert every catalogued upgrade resolves as intended
      // (a duplicate definition once silently shadowed this and mislabelled 59
      // of 67 upgrades).
      // Save/restore round-trip helpers. buildRunSnapshot() is the exact
      // serialization used by the real save path; restoreRunSnapshot() is the
      // exact deserialization used by CONTINUE. Exposing both lets the suite
      // prove a save survives a reload without hand-building snapshots.
      buildRunSnapshot(){return typeof buildRunSnapshot==='function'?buildRunSnapshot():null;},
      restoreRunSnapshot(snap){return typeof restoreRunSnapshot==='function'?restoreRunSnapshot(snap):false;},
      getSelectedMap(){return selectedAdventureMap;},
      setSelectedMap(m){selectedAdventureMap=m;},
      getUpgradeRarity(u){return typeof getUpgradeRarity==='function'?getUpgradeRarity(u):null;},
      getUpgradeRarityMap(){return typeof UPGRADE_RARITY_MAP!=='undefined'?UPGRADE_RARITY_MAP:null;},
      getUpgradePool(){return typeof POOL!=='undefined'&&POOL?POOL.map(function(u){return {id:u.id,rarity:u.rarity||null,maxLevel:u.maxLevel||0};}):[];},
      startUFOEvacuation(){if(typeof startUFOEvacuation==='function')startUFOEvacuation();},
      trackDPS(v){if(typeof trackDPS==='function')trackDPS(v);},
      applyShopToPlayer(){if(typeof applyOwnedShopToPlayer==='function')applyOwnedShopToPlayer();},
      fireGun(){if(typeof fireGun==='function')fireGun();},
      // Cursor-trail ring: the renderer reuses 8 preallocated slots, so the observable
      // contract is the ORDER of their contents, not object identity.
      getCursorTrail(){
        const tr=mouse.trail;if(!tr.slots||!tr.len)return [];
        const out=[];const start=__npCursorTrailStart(tr);
        for(let i=0;i<tr.len;i++){const p=tr.slots[(start+i)%8];out.push({x:p.x,y:p.y});}
        return out;
      },
      setCursorForTest(x,y){mouse.x=x;mouse.y=y;},
      // Release hooks for the pool-idempotence test: a double release is the only way
      // to reach the aliasing bug the __pooled guard prevents.
      // Returns whether the call completed WITHOUT throwing — a hole in the bullet list
      // (freeBullet(undefined)) used to raise a TypeError from inside the release.
      releaseBullet(b){if(typeof freeBullet!=='function')return false;freeBullet(b);return true;},
      poolAliasing(){return typeof window.__npPoolAliasing==='function'?window.__npPoolAliasing():null;},
      poolOverlap(){return typeof window.__npPoolLiveOverlap==='function'?window.__npPoolLiveOverlap():null;},
      poolSizes(){return typeof window.__npPoolSizes==='function'?window.__npPoolSizes():null;},
      // XP-orb producer for pool-release regressions: the only in-game orb source
      // is a kill, which makes a deterministic "live orbs at save time" fixture
      // otherwise depend on the spawn/drop RNG.
      // Quest-event driver: a kill burst has to be reproducible without spawning
      // and killing real enemies, which would tie the assertion to the spawn RNG.
      trackQuestEventForTest(type,payload){if(typeof trackQuestEvent!=='function')return false;trackQuestEvent(type,payload);return true;},
      // Daily-contract state probes for the streak-history regression.
      dailyContractId(){return dailyContract&&dailyContract.contract?dailyContract.contract.id:null;},
      reloadDailyContract(){dailyContract=__npReadDailyContract();return dailyContract?{date:dailyContract.date,id:dailyContract.contract.id,progress:dailyContract.progress,complete:dailyContract.complete,days:dailyContract.completedDates.length}:null;},
      renderDailyContract(){if(typeof renderDailyContract==='function')renderDailyContract();return true;},
      spawnOrbForTest(x,y,val){if(typeof getOrb!=='function'||!Array.isArray(orbs))return null;const o=getOrb();o.x=x;o.y=y;o.val=Number(val)||1;orbs.push(o);return o;},
      poolStats(){return typeof window.__npPoolStats==='function'?window.__npPoolStats():null;},
      poolStatsReset(){return typeof window.__npPoolStatsReset==='function'?window.__npPoolStatsReset():null;},
      checkQuestComplete(q){if(typeof checkQuestComplete==='function')checkQuestComplete(q);},
      forceSave(){return saveRunState({force:true});},
      snapshot(){return typeof buildRunSnapshot==='function'?buildRunSnapshot():null;},
      restore(snap){return typeof restoreRunSnapshot==='function'?!!restoreRunSnapshot(snap):false;},
      // Boot-time settings guard + HUD hot-path counters (deterministic probes).
      getSettingsForTest(){return {gfx:GFX,fpsCap,colorIntensity,textScale,highContrast,keyBindings:Object.assign({},keyBindings),mobileCombatScale,mobileOpacity,vol,sfxVol,musicWanted,autoFire,autoTargetMode,lang:currentLang,shipClass};},
      getAchievementCatalogForTest(){return ACHIEVE_LIST.map(a=>({id:a.id,name:a.name,desc:a.desc,unlocked:achievements[a.id]===true}));},
      getAchievementProgressForTest(id){const a=ACHIEVE_LIST.find(x=>x.id===id);return a?__npAchievementProgress(a):null;},
      getAchievementsForTest(){return Object.assign({},achievements);},
      unlockAchievementForTest(id){return unlockAchievement(id);},
      dailyContractForDateForTest(date){if(!__npIsUTCDateKey(date))return null;const c=__npDailyContractForDate(date);return{id:c.id,title:c.title,description:c.description,target:c.target,metric:c.metric};},
      getDailyContractForTest(){return{date:dailyContract.date,id:dailyContract.contract.id,title:dailyContract.contract.title,description:dailyContract.contract.description,target:dailyContract.contract.target,metric:dailyContract.contract.metric,progress:dailyContract.progress,complete:dailyContract.complete,completedDates:dailyContract.completedDates.slice(),streak:__npDailyStreakCount(dailyContract.completedDates,dailyContract.date)};},
      trackDailyContractForTest(metric,value){return __npTrackDailyContract(metric,value);},
      dailyStreakForTest(dates,today){return __npDailyStreakCount(__npSanitizeCompletedDates(dates),today);},
      getDailySaveDirtyForTest(){return __npDailySaveDirty;},
      refreshDailyContractDateForTest(now){return __npRefreshDailyContractDate(now);},
      setDailyContractForTest(progress,completedDates=[]){if(!Number.isFinite(progress)||progress<0||!Array.isArray(completedDates))return false;dailyContract.progress=Math.min(dailyContract.contract.target,Math.floor(progress));dailyContract.complete=dailyContract.progress>=dailyContract.contract.target;dailyContract.completedDates=__npSanitizeCompletedDates(completedDates);if(dailyContract.complete&&!dailyContract.completedDates.includes(dailyContract.date))dailyContract.completedDates=__npSanitizeCompletedDates(dailyContract.completedDates.concat(dailyContract.date));__npDailySaveDirty=true;__npPersistDailyContract();renderDailyContract();return true;},
      resetDailyContractForTest(){dailyContract=__npReadDailyContract();dailyContract.progress=0;dailyContract.complete=false;dailyContract.completedDates=[];__npDailySaveDirty=true;__npPersistDailyContract();renderDailyContract();return true;},
      sanitizeAchievementsForTest(raw){return Object.assign({},__npSanitizeAchievementFlags(raw));},
      renderAchievementGalleryForTest(){renderAchievementGallery();return document.querySelectorAll('#achievementBody .achievementRow').length;},
      dailyResetCountdownForTest(now){return __npDailyResetCountdown(now);},
      renderDailyContractForTest(){renderDailyContract();return document.getElementById('dailyContractProgress')?.textContent||'';},

      setAutoTargetModeForTest(mode){if(!['nearest','elite','boss'].includes(mode))return false;autoTargetMode=mode;return true;},
      getAutoFireTargetForTest(){const e=player?autoFireTarget(player.x,player.y):null;return e?{type:e.type,elite:!!e.elite,x:e.x,y:e.y}:null;},
      cycleAutoTargetModeForTest(){return cycleAutoTargetMode();},
      getHudFormatCount(){return __npHudFormatCount;},
      // Run archive: exact storage path, no synthetic state. setRunArchiveForTest
      // writes the REAL key and drops the cache, so hostile-blob tests exercise
      // the same load/sanitize path a corrupt save would hit on boot.
      getRunArchive(){return __npLoadRunArchive().map(r=>Object.assign({},r));},
      recordRunForTest(run){return __npRecordCompletedRun(run);},
      setRunArchiveForTest(v){__cgSetUserData(__npRunArchiveKey,typeof v==='string'?v:JSON.stringify(v));__npRunArchiveCache=null;renderRunArchive();return true;},
      clearRunArchiveForTest(){__npClearRunArchive();return true;},
      discardProvisionalArchiveForTest(){return __npDiscardProvisionalArchive();},
      hasProvisionalArchiveForTest(){return !!__npProvisionalArchiveEntry;},
      winAdventureModeForTest(){if(typeof winAdventureMode==='function')winAdventureMode();},
      getLastRunRank(){return __npLastRunRank;}
    };
  }catch(_){}
