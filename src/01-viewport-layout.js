const tcv=document.createElement('canvas');
tcv.id='transitionCanvas';
tcv.style.position='fixed';
tcv.style.top='0';
tcv.style.left='0';
tcv.style.zIndex='10000';
tcv.style.pointerEvents='none';
document.body.appendChild(tcv);
const tx=tcv.getContext('2d');
let VW=1,VH=1,DPR=1;
const BASE_VIEW_W=1920, BASE_VIEW_H=1080;
let mobileMode=false;
let mobileLowPerf=false;
let leftHanded=false;
let mobileCombatScale=1.0;
let mobileOpacity=0.65;

function getSafeAreaInsets(){
  const cs=getComputedStyle(document.documentElement);
  const px=v=>{
    const n=parseFloat(v);
    return Number.isFinite(n)?n:0;
  };
  return {
    top:px(cs.getPropertyValue('--safe-top')),
    right:px(cs.getPropertyValue('--safe-right')),
    bottom:px(cs.getPropertyValue('--safe-bottom')),
    left:px(cs.getPropertyValue('--safe-left'))
  };
}
function isLargeTabletViewport(w,h,dpr=window.devicePixelRatio||1){
  const touchLike=('ontouchstart' in window)||navigator.maxTouchPoints>0;
  if(!touchLike) return false;
  // Use logical screen size instead of physical, because high DPR phones (like S8+)
  // have massive physical resolution but are physically small and act as phones.
  // Tablets generally have a logical short edge >= 600px.
  const sw=screen.width||w, sh=screen.height||h;
  const logicalShort=Math.min(sw,sh);
  const logicalLong=Math.max(sw,sh);
  return logicalShort >= 700 && logicalLong >= 1000;
}
/* ═══════════════════════════════════════════════════════════════════
   updateMobileLayoutVars — CSS-Native Responsive (v3)
   ═══════════════════════════════════════════════════════════════════
   REPLACED: Manual scale calculation with CSS vmin-based --combat-scale.
   Joystick/button sizing is now handled entirely by CSS:
     --joy-scale: min(1, calc(85vmin / 280))
     --combat-scale: min(1, calc(85vmin / 280))
   
   This function only:
   - Sets mobileOpacity CSS variable
   - Toggles left-handed class
   - Updates data-orientation attribute (triggers CSS state changes)
═══════════════════════════════════════════════════════════════════ */
function updateMobileLayoutVars(viewW, viewH) {
  const vp = getViewportSize();
  const w = Math.max(100, viewW || VW || vp.w);
  const h = Math.max(100, viewH || VH || vp.h);
  const doc = document.documentElement;

  /* ── Mobile opacity ── */
  const opacityVal = (typeof mobileOpacity !== 'undefined') ? mobileOpacity : 0.65;
  doc.style.setProperty('--m-opacity', opacityVal.toFixed(2));

  /* ── Combat / joystick scale ──
     Root cause fix: the layout was stuck at a hardcoded 0.5 in CSS, which
     shrank the top system buttons and shifted the mobile controls left.
     We now compute the real viewport-aware scale here and publish it to CSS. */
  const safe = getSafeAreaInsets();
  const usableW = Math.max(100, w - safe.left - safe.right);
  const usableH = Math.max(100, h - safe.top - safe.bottom);
  const layoutBounds = { w: 575, h: 595 };
  const baseScale = Math.min(
    1,
    (Math.min(w, h) * 0.82) / 280,
    usableW / layoutBounds.w,
    usableH / layoutBounds.h
  );
  const userScale = Number.isFinite(mobileCombatScale) ? mobileCombatScale : 1.0;
  const fitScale = Math.min(usableW / layoutBounds.w, usableH / layoutBounds.h);
  const combatScale = Math.max(0.45, Math.min(1.35, baseScale * userScale, fitScale));
  doc.style.setProperty('--combat-scale', combatScale.toFixed(4));
  doc.style.setProperty('--joy-scale', combatScale.toFixed(4));

  /* ── Left-handed mode ── */
  if (typeof leftHanded !== 'undefined') {
    document.body.classList.toggle('left-handed', !!leftHanded);
  }

  /* ── data-orientation attribute — triggers CSS :has() and [data-orientation] rules ──
     Replaces the setTimeout orientation settle chain with a single CSS attribute. */
  const orientation = w > h ? 'landscape' : 'portrait';
  if (document.body.dataset.orientation !== orientation) {
    document.body.dataset.orientation = orientation;
    document.body.dispatchEvent(new CustomEvent('orientationchange', {
      detail: { orientation, width: w, height: h }
    }));
  }

  /* ── Tablet mode detection — for CSS targeting ── */
  const vmin = Math.min(w, h);
  const isTabletMode = vmin >= 600 && h > 400;
  document.body.classList.toggle('tablet-mode', isTabletMode);
}

/* ==========================================================
   RESIZE / RESPONSIVE CORE
   - VW/VH là kích thước logic theo CSS pixel, lấy từ window.innerWidth/innerHeight.
   - canvas.width/height là kích thước backing-store = VW/VH * DPR để nét trên Retina.
   - Game dùng Dynamic Scaling: không bóp méo tỉ lệ; khi màn hình đổi aspect, vùng nhìn
     rộng/hẹp theo VW/VH, còn world/collision/input giữ nguyên đơn vị logic CSS pixel.
   - Resize được gom bằng requestAnimationFrame để tránh layout thrashing trên mobile.
========================================================== */
function getViewportSize(){
  // Prefer visualViewport on mobile so the fixed canvas fits the actually visible area and never creates browser scrolling.
  const vv=window.visualViewport;
  const w=Math.max(1,Math.round((vv&&vv.width)||window.innerWidth||document.documentElement.clientWidth||1));
  const h=Math.max(1,Math.round((vv&&vv.height)||window.innerHeight||document.documentElement.clientHeight||1));
  return {w,h};
}
function readUserTextScale(){
  const v=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--user-text-scale'));
  return Number.isFinite(v)?v:1;
}
/* ═══════════════════════════════════════════════════════════════════
   computeUIScale — DEPRECATED
   Scaling is now handled by CSS vmin/clamp tokens.
   This function is kept for backward compatibility but no longer
   injects any CSS custom properties. It may be removed in a future
   refactor pass.
═══════════════════════════════════════════════════════════════════ */
function computeUIScale(w,h){
  // CSS handles all UI scaling via --f-hud, --f-score, --f-btn, etc.
  // This function returns 1 — no-op.
  return 1;
}
/* ═══════════════════════════════════════════════════════════════════
   applyViewportCssVars — CSS-Native Responsive
   ═══════════════════════════════════════════════════════════════════
   REMOVED: CSS var injection for --app-w, --app-h, --ui-scale, etc.
   REPLACED: Body/html dimensions are now set via CSS (100dvw/100dvh).
   
   This function now only:
   - Updates documentElement/body overflow hidden
   - No longer sets any CSS custom properties (CSS handles sizing)
═══════════════════════════════════════════════════════════════════ */
function applyViewportCssVars(w,h,updateScale){
  // Body/html are sized via CSS (100dvw/100dvh) — no JS injection needed.
  // Only ensure overflow is hidden.
  document.documentElement.style.overflow='hidden';
  document.body.style.overflow='hidden';
}
/* ═══════════════════════════════════════════════════════════════════
   resize — CSS-Native Responsive Core
   ═══════════════════════════════════════════════════════════════════
   CHANGES:
   - Removed applyViewportCssVars() call (CSS handles layout sizing)
   - Removed manual CSS var injection to --app-w/--app-h/--ui-scale
   - Canvas dimensions still updated (game logic needs VW/VH)
   - updateMobileLayoutVars still called for orientation/opacity
═══════════════════════════════════════════════════════════════════ */
function resize(force,opts){
  const vp=getViewportSize();
  const rawDPR=window.devicePixelRatio||1;
  const nextDPR=(mobileLowPerf&&mobileMode)?1:Math.min(2,Math.max(1,rawDPR));
  if(!force&&vp.w===VW&&vp.h===VH&&nextDPR===DPR){
    window.updateMobileLayoutVars(VW,VH);
    return;
  }
  const __dprChanged=(typeof DPR==='number'&&DPR!==nextDPR);
  VW=vp.w;VH=vp.h;DPR=nextDPR;
  if(__dprChanged&&typeof window.__npInvalidateMenuSky==='function'){
    // The canvas resizes below clear bgcv unconditionally; the menu background cache must
    // not survive that, or the menu draws an empty bitmap until the periodic redraw lands.
    window.__npInvalidateMenuSky();
  }
  
  // Body/html are sized via CSS (100dvw/100dvh) — no JS injection needed.
  // Only ensure overflow is hidden.
  document.documentElement.style.overflow='hidden';
  document.body.style.overflow='hidden';

  for(const c of [cv,bgcv,tcv]){
    if(!c)continue;
    const bw=Math.max(1,Math.round(VW*DPR));
    const bh=Math.max(1,Math.round(VH*DPR));
    if(c.width!==bw)c.width=bw;
    if(c.height!==bh)c.height=bh;
    c.style.width=VW+'px';
    c.style.height=VH+'px';
  }
  if(ctx)ctx.setTransform(DPR,0,0,DPR,0,0);
  if(bgx)bgx.setTransform(DPR,0,0,DPR,0,0);
  if(tx)tx.setTransform(DPR,0,0,DPR,0,0);
  window.updateMobileLayoutVars(VW,VH);
  window.dispatchEvent(new CustomEvent('game:window.resize',{detail:{w:VW,h:VH,dpr:DPR}}));
}
window.resize = resize;
window.updateMobileLayoutVars = updateMobileLayoutVars;
window.resizeRAF=0;
let settleRAF=0,settleStart=0,settleLastW=0,settleLastH=0,settleStableFrames=0;
/* ═══════════════════════════════════════════════════════════════════
   RESPONSIVE v3 — ResizeObserver-Based Orientation System
   ═══════════════════════════════════════════════════════════════════
   REPLACED: All setTimeout orientation settle chains
   REPLACED: visualViewport listeners (ResizeObserver handles all viewport changes)
   
   HOW IT WORKS:
   - ResizeObserver watches <body> — captures ALL viewport changes including
     browser chrome show/hide, orientation change, virtual keyboard
   - data-orientation attribute set synchronously — triggers CSS :has() chains
   - data-layout attribute updated from LayoutEngine (already RAF-based)
   - No more setTimeout(400/800/1400) chains — ResizeObserver is synchronous
═══════════════════════════════════════════════════════════════════ */

/* ── ResizeObserver singleton ── */
let __npResponsiveObserver = null;
let __npResponsiveRAF = 0;

function __npResponsiveFlush() {
  __npResponsiveRAF = 0;
  
  const vp = getViewportSize();
  const w = vp.w;
  const h = vp.h;
  const vmin = Math.min(w, h);
  
  /* ── Update data-orientation synchronously (no setTimeout) ── */
  const orientation = w > h ? 'landscape' : 'portrait';
  if (document.body.dataset.orientation !== orientation) {
    document.body.dataset.orientation = orientation;
    document.body.dispatchEvent(new CustomEvent('orientationchange', {
      detail: { orientation, width: w, height: h }
    }));
  }
  
  /* ── Call standard resize for canvas/game logic ── */
  if (typeof window.resize === 'function') {
    window.resize(false, { lockUIScale: false });
  }
  
  /* ── Trigger LayoutEngine to update data-layout ── */
  document.body.dispatchEvent(new CustomEvent('game:window.resize', {
    detail: { w: w, h: h, dpr: window.devicePixelRatio || 1 }
  }));
}

function __npResponsiveOnResize(entries) {
  /* Debounce via rAF — batch multiple resize events into one frame */
  if (__npResponsiveRAF) return;
  __npResponsiveRAF = requestAnimationFrame(__npResponsiveFlush);
}

function __npInstallResponsiveObserver() {
  if (__npResponsiveObserver) return;
  
  /* Watch <body> for all viewport changes */
  __npResponsiveObserver = new ResizeObserver(__npResponsiveOnResize);
  __npResponsiveObserver.observe(document.body);
  
  /* Also watch the documentElement for robustness */
  __npResponsiveObserver.observe(document.documentElement);
}

function __npResponsiveDestroy() {
  if (__npResponsiveObserver) {
    __npResponsiveObserver.disconnect();
    __npResponsiveObserver = null;
  }
  if (__npResponsiveRAF) {
    cancelAnimationFrame(__npResponsiveRAF);
    __npResponsiveRAF = 0;
  }
}

/* ── Legacy compatibility flags (no longer used but kept for add-on compatibility) ── */
let __orientTimers=[];
let __orientGen=0;
let _orientSettleActive = false;
function clearOrientTimers(){
  for(const t of __orientTimers){try{clearTimeout(t);}catch(_){}}
  __orientTimers.length=0;
}
function _triggerOrientationSettle(){
  /* No-op: ResizeObserver handles orientation now. Kept for compatibility. */
  __orientGen++;
  _orientSettleActive = false;
}

if(!window.__npViewportListenersInstalled){
  window.__npViewportListenersInstalled=true;

  /* ═══ Install ResizeObserver — single source of truth for viewport changes ═══ */
  __npInstallResponsiveObserver();

  /* ── Fullscreen + pageshow ── (ResizeObserver handles most, these are safety nets) ── */
  window.addEventListener('fullscreenchange',()=>{
    /* ResizeObserver fires on fullscreen change, but dispatch event for other listeners */
    document.body.dispatchEvent(new CustomEvent('game:window.resize', {
      detail: getViewportSize()
    }));
  },{passive:true});
  window.addEventListener('pageshow',()=>{
    window.resize(true,{lockUIScale:false});
  },{passive:true});

  /* ── Screen Orientation API (for other code that may listen) ── */
  if(screen.orientation && typeof screen.orientation.addEventListener==='function'){
    screen.orientation.addEventListener('change',()=>{
      /* ResizeObserver already catches this — but dispatch event for compatibility */
      document.body.dispatchEvent(new CustomEvent('orientationchange', {
        detail: { orientation: screen.orientation.type.includes('landscape') ? 'landscape' : 'portrait' }
      }));
    },{passive:true});
  }
  
  /* ── Visibility change ── (ResizeObserver handles this, safety net) ── */
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && typeof window.resize === 'function'){
      window.resize(true,{lockUIScale:false});
    }
  },{passive:true});
}
window.resize(true,{lockUIScale:false});

/* ═══ Expose responsive manager for external access ═══ */
window.__npResponsiveManager = {
  install: __npInstallResponsiveObserver,
  destroy: __npResponsiveDestroy,
  flush: __npResponsiveFlush
};


/*   LAYOUT ENGINE — Device-agnostic responsive system
   
   Thay vì hardcode breakpoint theo px, LayoutEngine set data-layout
   attribute dựa trên viewport HEIGHT. CSS dùng body[data-layout] 
   selector để apply structural changes.
   
   Mọi SIZING tự xử lý bởi clamp()/vmin trong CSS — JS chỉ set mode:
   - comfortable: height > 700px (desktop, tablet portrait)
   - compact:     500 < height ≤ 700 (tablet landscape, large phone)
   - tight:       400 < height ≤ 500 (phone landscape)
   - ultra-compact: height ≤ 400 (S8+ landscape, small phone landscape)
═══════════════════════════════════════════════════════════════════ */
/* ═══════════════════════════════════════════════════════════════════
   LayoutEngine v3 — ResizeObserver-driven, vmin-based
   ═══════════════════════════════════════════════════════════════════
   REPLACED: event listeners → ResizeObserver
   REPLACED: pixel breakpoints → vmin-based data-layout detection
   
   data-layout modes (based on vmin, not height alone):
   - comfortable: vmin > 600 (desktop, tablet)
   - compact:     450 < vmin ≤ 600 (large phone, tablet landscape)
   - tight:       360 < vmin ≤ 450 (phone landscape)
   - ultra-compact: vmin ≤ 360 (S8+ landscape, very small devices)
═══════════════════════════════════════════════════════════════════ */
(function installLayoutEngine() {
  'use strict';
  var MODES = ['comfortable','compact','tight','ultra-compact'];
  var currentMode = null;
  var rafId = 0;

  function getMode(vmin, w, h) {
    /* Use vmin as primary — scales correctly on any aspect ratio */
    if (vmin > 600) return MODES[0];
    if (vmin > 450) return MODES[1];
    if (vmin > 360) return MODES[2];
    return MODES[3];
  }

  function apply() {
    var vp = (typeof getViewportSize === 'function') ? getViewportSize() : { w: window.innerWidth, h: window.innerHeight };
    var w = vp.w;
    var h = vp.h;
    var vmin = Math.min(w, h);
    var vmax = Math.max(w, h);
    var aspect = vmax / Math.max(vmin, 1);
    var mode = getMode(vmin, w, h);

    if (mode !== currentMode) {
      document.body.dataset.layout = mode;
      currentMode = mode;
      try { window.dispatchEvent(new CustomEvent('layout:change', { detail: { mode: mode, w: w, h: h, vmin: vmin } })); } catch(_){}
    }

    var root = document.documentElement;
    root.style.setProperty('--vp-w', w + 'px');
    root.style.setProperty('--vp-h', h + 'px');
    root.style.setProperty('--vp-vmin', vmin + 'px');
    root.style.setProperty('--vp-vmax', vmax + 'px');
    root.style.setProperty('--vp-aspect', aspect.toFixed(3));
  }

  function requestApply() {
    if (rafId) return;
    rafId = requestAnimationFrame(function() { rafId = 0; apply(); });
  }

  /* Apply immediately — synchronous, before first paint */
  apply();

  /* ── Listen to ResizeObserver flush events from responsive manager ── */
  window.addEventListener('game:window.resize', requestApply, { passive: true });

  window.LayoutEngine = { apply: apply, getMode: getMode, MODES: MODES };
})();

