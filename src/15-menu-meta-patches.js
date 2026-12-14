function pickMenuSkyState(force){
  const roll=Math.random();
  if(force){
    __npSky.target=roll<0.52?'day':roll<0.78?'sunset':'night';
  }else{
    const pool=['day','sunset','night'];
    let next=pool[randi(0,pool.length)];
    if(next===__npSky.state) next=pool[(pool.indexOf(next)+1)%pool.length];
    __npSky.target=next;
  }
  __npSky.elapsed=0;
  __npSky.transition=0;
}
function tickMenuSky(dt){
  if(state!=='menu') return;
  __npSky.elapsed+=dt*16.67;
  __npSky.transition=Math.min(1,__npSky.transition+dt*0.045);
  if(__npSky.transition>=1){__npSky.state=__npSky.target;}
  if(__npSky.elapsed>=20000){
    __npSky.elapsed=0;
    if(Math.random()<0.72) pickMenuSkyState(false);
  }
}
// Star buckets: 3 colours × 10 alpha levels, allocated once and reused every
// frame. Each entry holds a flat [x,y,x,y,…] list of star positions.
const MENU_STAR_COLORS=['#fff','#9ff4ff','#c8a6ff'];
const MENU_STAR_LEVELS=10;
const __npStarBuckets=new Array(3*MENU_STAR_LEVELS);
for(let i=0;i<__npStarBuckets.length;i++)__npStarBuckets[i]=[];
window.__npMenuStarBuckets=function(){const out=[];for(let i=0;i<__npStarBuckets.length;i++)out.push(__npStarBuckets[i].length/2);return out;};
function drawMenuSky(){
  if(!bgx)return;
  const s1=__npSkyStates[__npSky.state]||__npSkyStates.day;
  const s2=__npSkyStates[__npSky.target]||s1;
  const t=clamp01(__npSky.transition);
  const top=lerpColor(s1.top,s2.top,t);
  const mid=lerpColor(s1.mid,s2.mid,t);
  const bottom=lerpColor(s1.bottom,s2.bottom,t);
  const sun=lerpColor(s1.sun,s2.sun,t);
  const glow=lerpColor(s1.glow,s2.glow,t);
  const stars=s1.stars+(s2.stars-s1.stars)*t;
  bgx.clearRect(0,0,VW,VH);
  const g=bgx.createLinearGradient(0,0,0,VH);
  g.addColorStop(0,top);
  g.addColorStop(0.52,mid);
  g.addColorStop(1,bottom);
  bgx.fillStyle=g;
  bgx.fillRect(0,0,VW,VH);
  const horizon=VH*0.58;
  const cx=VW*0.5;
  const cy=VH*(0.34+0.03*Math.sin(__npSky.elapsed*0.0008));
  const orbR=Math.min(VW,VH)*0.11;
  bgx.save();
  bgx.globalCompositeOperation='lighter';
  bgx.shadowBlur=28;
  bgx.shadowColor=glow;
  const orbGradient=bgx.createRadialGradient(cx,cy,0,cx,cy,orbR*2.5);
  orbGradient.addColorStop(0, sun);
  orbGradient.addColorStop(0.35, glow);
  orbGradient.addColorStop(1, 'rgba(255,255,255,0)');
  bgx.fillStyle=orbGradient;
  bgx.beginPath();
  bgx.arc(cx,cy,orbR*1.2,0,TAU);
  bgx.fill();
  bgx.shadowBlur=0;
  bgx.fillStyle=sun;
  bgx.beginPath();
  bgx.arc(cx,cy,orbR,0,TAU);
  bgx.fill();
  if(s2.moon){
    bgx.fillStyle='rgba(255,255,255,.18)';
    bgx.beginPath();
    bgx.arc(cx+orbR*0.22,cy-orbR*0.1,orbR*0.82,0,TAU);
    bgx.fill();
    bgx.globalCompositeOperation='source-over';
    bgx.fillStyle='rgba(6,8,18,.9)';
    bgx.beginPath();
    bgx.arc(cx+orbR*0.36,cy-orbR*0.12,orbR*0.82,0,TAU);
    bgx.fill();
  }else{
    bgx.globalCompositeOperation='source-over';
  }
  bgx.restore();
  bgx.save();
  bgx.globalCompositeOperation='lighter';
  const starCount=Math.floor(90+stars*130);
  // Stars twinkle by changing their alpha every frame, which used to mean one
  // globalAlpha write + one fillStyle write + one fillRect per star (~360 canvas
  // operations per frame at the main menu). All stars share one size in a frame,
  // so they are bucketed by colour and quantised alpha and each bucket is filled
  // as ONE path. Alpha is quantised relative to the frame's own maximum, so the
  // worst-case deviation is starsMax/(2*10) ≈ 0.02 — far below what a 2 px dot
  // can show. Positions, sizes, colours and the twinkle phase are untouched.
  const szStar=1.2+stars*1.8;
  const alphaMax=Math.max(0.001,(0.08+stars*0.55));
  const buckets=__npStarBuckets;
  for(let i=0;i<buckets.length;i++)buckets[i].length=0;
  for(let i=0;i<starCount;i++){
    const sx=((i*97+__npSky.seed*31)%997)/997*VW;
    const sy=((i*193+__npSky.seed*53)%733)/733*VH*0.55;
    const tw=0.45+0.55*((Math.sin((__npSky.elapsed*0.0015)+i*1.7)+1)*0.5);
    let lv=(clamp01((0.08+stars*0.55)*tw)/alphaMax*MENU_STAR_LEVELS)|0;
    if(lv>=MENU_STAR_LEVELS)lv=MENU_STAR_LEVELS-1;else if(lv<0)lv=0;
    buckets[(i%3)*MENU_STAR_LEVELS+lv].push(sx,sy);
  }
  for(let c=0;c<3;c++){
    bgx.fillStyle=MENU_STAR_COLORS[c];
    for(let l=0;l<MENU_STAR_LEVELS;l++){
      const list=buckets[c*MENU_STAR_LEVELS+l];
      const n=list.length;if(!n)continue;
      bgx.globalAlpha=alphaMax*(l+0.5)/MENU_STAR_LEVELS;
      bgx.beginPath();
      for(let k=0;k<n;k+=2)bgx.rect(list[k],list[k+1],szStar,szStar);
      bgx.fill();
    }
  }
  bgx.globalAlpha=1;
  bgx.restore();
  const gridScroll=(__npSky.elapsed*0.045)%(Math.max(40,(VH-horizon)*0.12));
  const snap=v=>Math.round(v)+0.5;
  bgx.save();
  bgx.globalAlpha=0.78;
  bgx.fillStyle='rgba(10,6,22,.35)';
  for(let i=-1;i<8;i++){
    const yy=snap(horizon+i*8+gridScroll*0.18);
    bgx.fillRect(0,yy,VW,1.25);
  }
  bgx.restore();
  bgx.save();
  bgx.strokeStyle='rgba(31,182,201,.12)';
  bgx.lineWidth=1;
  const rows=12;
  const rowGap=(VH-horizon)/rows;
  for(let i=0;i<rows;i++){
    let yy=horizon+i*rowGap+gridScroll;
    yy=horizon+((yy-horizon)%(VH-horizon));
    if(yy<horizon) yy+=VH-horizon;
    yy=snap(yy);
    bgx.globalAlpha=clamp01(0.18+(i/rows)*0.26);
    bgx.beginPath();
    bgx.moveTo(0,yy);
    bgx.lineTo(VW,snap(yy+Math.sin(__npSky.elapsed*0.001+i)*1.5));
    bgx.stroke();
  }
  bgx.strokeStyle='rgba(224,65,138,.14)';
  bgx.globalAlpha=0.72;
  for(let i=0;i<=14;i++){
    const xx=snap((i/14)*VW);
    bgx.beginPath();
    bgx.moveTo(xx,snap(horizon));
    bgx.lineTo(snap(VW*0.5+(xx-VW*0.5)*5),VH);
    bgx.stroke();
  }
  bgx.restore();
}
const __npOriginalRenderBG=renderBG;
// Menu repaint throttle state. The sky's animations are slow (sun bob ≈ 130 s,
// grid scroll ≈ 2.7 px/s, star twinkle ≈ 4 s), so repainting at 1/3 rate is
// visually identical while giving the main thread 2 frames in 3 back.
let __npMenuSkyFrame=0,__npMenuSkyDraws=0,__npMenuSkyW=0,__npMenuSkyH=0,__npMenuSkyState='',__npMenuSkyDpr=0;
const __npMenuSkyEvery=3,__npMenuSkyEverySlow=5;
// cacheW/cacheH/cacheDpr are the invalidation key the repaint test compares against the
// live viewport, so a test can tell "no repaint needed" from "repaint condition missed".
// Explicit invalidation entry point for resize(): assigning canvas width/height clears
// the bitmap, so a DPR change must throw away the cached menu background even when VW/VH
// are identical (the mobileLowPerf toggle does exactly that). Zeroing the size markers is
// how the render path learns the cache is empty.
window.__npInvalidateMenuSky=function(){__npMenuSkyW=0;__npMenuSkyH=0;__npMenuSkyDpr=0;};
window.__npMenuSkyInfo=function(){return {frame:__npMenuSkyFrame,draws:__npMenuSkyDraws,every:__npMenuSkyEvery,slow:__npMenuSkyEverySlow,VW:VW,VH:VH,state:state,dpr:devicePixelRatio||1,cacheW:__npMenuSkyW,cacheH:__npMenuSkyH,cacheDpr:__npMenuSkyDpr,activeEvery:(mobileLowPerf||lowQuality)?__npMenuSkyEverySlow:__npMenuSkyEvery};};
renderBG=function(){
  if(!bgx)return;
  if(state==='menu' || state==='dead'){
    // BUGFIX: the menu sky used to be redrawn every frame in the 'dead' state
    // even though the loop fills the whole background canvas with an opaque
    // flat colour when dead (see the loop() background branch) and the game
    // canvas is repainted over it. drawMenuSky() issues ~40 canvas operations
    // plus a 28px shadowBlur + 3 gradients per call, so this was pure waste on
    // the death screen — measured at 5% of total CPU in a 1500-frame profile.
    if(state==='dead'){
      __npMenuSkyState=state;
      bgx.fillStyle='#02010a';
      bgx.fillRect(0,0,VW,VH);
      return;
    }
    if(!__npSky.seed){
      __npSky.seed=(Math.random()*100000)|0;
      pickMenuSkyState(true);
    }
    {const __now=performance.now();const __dtMenu=Math.min((__now-(__npMenuBgLastTs||__now))/16.67,3);__npMenuBgLastTs=__now;tickMenuSky(__dtMenu);}
    __npMenuSkyFrame++;
    const __busy=__npSky.transition<1||!!formWipe;
    const __every=(mobileLowPerf||lowQuality)?__npMenuSkyEverySlow:__npMenuSkyEvery;
    // DPR is part of the invalidation key: resize() assigns bgcv.width = VW*DPR, and
    // ASSIGNING a canvas width/height clears its bitmap even when VW/VH are unchanged —
    // exactly what the mobileLowPerf toggle does (nextDPR drops 2 -> 1 with the same CSS
    // size, src/01-viewport-layout.js:164-167). The cleared background then draws as
    // nothing on every frame. The effective DPR must be read, not window.devicePixelRatio:
    // the raw value does not change when mobileLowPerf clamps it.
    const __dpr=(typeof DPR==='number'&&DPR>0)?DPR:1;
    const __repaint=__busy||VW!==__npMenuSkyW||VH!==__npMenuSkyH||__dpr!==__npMenuSkyDpr||state!==__npMenuSkyState||(__npMenuSkyFrame%__every===0);
    if(__repaint){
      __npMenuSkyW=VW;__npMenuSkyH=VH;__npMenuSkyDpr=__dpr;__npMenuSkyState=state;__npMenuSkyDraws++;
      drawMenuSky();
    }
    return;
  }
  return __npOriginalRenderBG();
};
function nearestEnemyInRadius(x,y,range,filterFn){
  let best=null,bd=range*range;
  const scan=(e)=>{if(!e||e.dead||e.hp<=0||(e.dive&&e.under))return;if(filterFn&&!filterFn(e))return;const d=dist2(x,y,e.x,e.y);if(d<bd){bd=d;best=e;}};
  if(typeof gridForEach==='function')gridForEach(x,y,range+80,scan);else for(const e of (enemies||[]))scan(e);
  return best;
}
function densestEnemyCluster(originX,originY,searchR){
  const nearby=typeof gridQuery==='function'?gridQuery(originX,originY,searchR):(enemies||[]);
  if(!nearby.length) return null;
  let candidates=nearby;
  if(candidates.length>12){
    candidates=nearby.slice().sort((a,b)=>dist2(originX,originY,a.x,a.y)-dist2(originX,originY,b.x,b.y)).slice(0,12);
  }
  const limited=nearby.length>24?nearby.slice(0,24):nearby;
  let best=null,bestCount=0,bestR2=Infinity;
  const CLUSTER_R2=190*190;
  for(const e of candidates){
    if(!e||e.dead||e.hp<=0||(e.dive&&e.under)) continue;
    let count=0;
    for(const o of limited){
      if(!o||o===e||o.dead||o.hp<=0||(o.dive&&o.under)) continue;
      if(dist2(e.x,e.y,o.x,o.y)<=CLUSTER_R2) count++;
    }
    const d2=dist2(originX,originY,e.x,e.y);
    if(count>bestCount || (count===bestCount && d2<bestR2)){best=e;bestCount=count;bestR2=d2;}
  }
  return best;
}
function getMissingMaterialId(){
  const m=ensureMaterials&&ensureMaterials();
  if(!m) return null;
  const missing=Object.keys(MATERIALS).filter(id=>(m[id]||0)<=0);
  if(!missing.length) return null;
  return missing[randi(0,missing.length)];
}
function forceMaterialPityDrop(x,y){
  const id=getMissingMaterialId();
  if(!id) return false;
  spawnMaterialPickup(x,y,id);
  return true;
}
function tickMaterialPity(dt){
  if(state!=='playing' || !player) return;
  __npMaterialPityAcc+=dt*16.67;
  if(__npMaterialPityAcc>=__npMaterialPityMs){
    __npMaterialPityAcc=0;
    if(forceMaterialPityDrop(player.x,player.y-18)){
      floatText(player.x,player.y-28,'MATERIAL PITY','#9ff4ff',false);
    }
  }
}
function dismantleTurret(t){
  if(!t||!player||!turrets) return false;
  const idx=turrets.indexOf(t);
  if(idx<0) return false;
  const recipe=CRAFT_RECIPES.find(r=>r.id===t.type);
  if(!recipe) return false;
  const baseRefund={};
  for(const [id,n] of Object.entries(recipe.cost)){
    const raw=Math.floor(n*0.8);
    const missingPenalty=Math.floor((1-Math.max(0,Math.min(1,(t.hp||0)/(t.maxHp||1))))/0.1);
    baseRefund[id]=Math.max(1,raw-missingPenalty);
  }
  for(const [id,n] of Object.entries(baseRefund)){
    addMaterial(id,n,player.x,player.y-18);
  }
  burst(t.x,t.y,'#9ff4ff',18,6,30);
  ring(t.x,t.y,'#16c98a',20,80,18);
  turrets.splice(idx,1);
  floatText(player.x,player.y-34,'DISMANTLED','#16c98a',false);
  return true;
}
function findDismantleTarget(){
  if(!turrets||!turrets.length||!player) return null;
  let best=null,bd=__npDismantleRange*__npDismantleRange;
  for(const t of turrets){
    const d=dist2(player.x,player.y,t.x,t.y);
    if(d<bd){bd=d;best=t;}
  }
  return best;
}
function tickDismantleTurret(dt){
  if(state!=='playing' || !player) { __npDismantleHold=0; return; }
  if(!keys['x']){ __npDismantleHold=0; return; }
  const target=findDismantleTarget();
  if(!target){ __npDismantleHold=0; __npDismantleHintAcc=0; return; }
  __npDismantleHold+=dt*16.67; __npDismantleHintAcc+=dt*16.67;
  if(__npDismantleHold>=__npDismantleHoldMs){
    __npDismantleHold=0; __npDismantleHintAcc=0;
    dismantleTurret(target);
  }else if(__npDismantleHintAcc>=550){
    __npDismantleHintAcc=0;
    floatText(player.x,player.y-42,'HOLD X TO DISMANTLE','#9ff4ff',false);
  }
}
function triggerMathMatrix(){
  if(!player||!player.matrixLevel) return;
  if(player.matrixCd>0) return;
  const level=player.matrixLevel;
  const target=densestEnemyCluster(player.x,player.y,420);
  const retryCd=Math.max(900, 5000-350*level);
  if(!target){player.matrixCd=retryCd;return;}
  const equations=['1+1','2×2','3+4','5-1','6÷2','7+2','8-3','9-4','12÷3','4×3'];
  const expr=equations[randi(0,equations.length)];
  const count=Math.min(1+level,5);
  const baseA=Math.atan2(target.y-player.y,target.x-player.x);
  for(let i=0;i<count;i++){
    const spread=(count===1?0:lerp(-0.2,0.2,i/(count-1)));
    const a=baseA+spread;
    const b=getBullet();
    b.x=player.x+Math.cos(a)*18;b.y=player.y+Math.sin(a)*18;
    b.vx=Math.cos(a)*(11+level*0.6);b.vy=Math.sin(a)*(11+level*0.6);
    b.r=5+level*0.35;b.dmg=player.dmg*(1.15+level*0.12);b.life=58+level*6;b.maxLife=b.life;
    b.tx=b.x;b.ty=b.y;b.pierce=Math.min(3,1+Math.floor(level/2));b.bounce=0;
    b.hit=b.hit||new Set();b.hit.clear();b.trail=b.trail||[];b.trail.length=0;b.homing=true;b.col='#ffd000';b.explosive=level>=3;b.source='matrix';
    bullets.push(b);
  }
  floatText(target.x,target.y-28,'MATRIX '+expr,'#ffd000',false);
  burst(target.x,target.y,'#ffd000',10+level*2,4+level*0.6,18+level*2);
  player.matrixCd=retryCd;
}
function triggerParasiticMagnet(){
  if(!player||!player.parasiticLevel) return;
  if(player.parasiticCd>0) return;
  const level=player.parasiticLevel;
  const range=180+level*30;
  const target=nearestEnemyInRadius(player.x,player.y,range,e=>dist2(e.x,e.y,player.x,player.y)<=range*range);
  const retryCd=Math.max(1200,12000-800*level);
  if(!target){player.parasiticCd=retryCd;return;}
  target.parasiticT=4200+level*700;
  target.parasiticLevel=level;
  target.parasiticPulse=0;
  target.parasiticOwner=true;
  target._baseCol=target._baseCol||target.col;
  target.col='#16c98a';
  target.flash=8;
  burst(target.x,target.y,'#16c98a',18+level*3,5,24);
  ring(target.x,target.y,'#16c98a',target.r,target.r+80+level*12,20);
  player.parasiticCd=retryCd;
}

function updateStasisCore(dt){
  if(!player||!player.stasisCore){if(player){player._stasisHold=0;player._stasisMult=1;player._stasisReady=false;}return;}
  const moving=(Math.abs(player.lastMoveMag||0)>0.08)||(player.dashTime>0)||(player.thrust>0);
  if(moving){player._stasisHold=0;player._stasisMult=1;player._stasisReady=false;return;}
  player._stasisHold=(player._stasisHold||0)+dt*16.67;
  const level=player.stasisCore;
  const ready=player._stasisHold>=450;
  const mult=ready?(1+0.06*level+(level>=5?0.12:0)):1;
  player._stasisReady=ready;
  player._stasisMult=mult;
}



// Only the four nearest active parasites and twelve nearest pull targets are
// needed. Reused parallel buffers preserve the stable distance-tie order of the
// old full sorts while avoiding per-frame arrays/tuples and O(n log n) sorting.
const __npParasiticActive=[],__npParasiticActiveD2=[];
const __npParasiticNearby=[],__npParasiticTargets=[],__npParasiticTargetD2=[];
const __NP_PARASITIC_ACTIVE_LIMIT=4,__NP_PARASITIC_TARGET_LIMIT=12;
function updateParasiticMagnet(dt){
  if(!player||!enemies||!enemies.length) return;
  let activeCount=0;
  for(let i=enemies.length-1;i>=0;i--){
    const e=enemies[i];
    if(!e||!(e.parasiticT>0))continue;
    const d2=dist2(e.x,e.y,player.x,player.y);
    if(activeCount===__NP_PARASITIC_ACTIVE_LIMIT&&d2>=__npParasiticActiveD2[activeCount-1])continue;
    let pos=activeCount;
    if(activeCount<__NP_PARASITIC_ACTIVE_LIMIT)activeCount++;
    else pos=__NP_PARASITIC_ACTIVE_LIMIT-1;
    while(pos>0&&d2<__npParasiticActiveD2[pos-1]){
      __npParasiticActive[pos]=__npParasiticActive[pos-1];
      __npParasiticActiveD2[pos]=__npParasiticActiveD2[pos-1];
      pos--;
    }
    __npParasiticActive[pos]=e;__npParasiticActiveD2[pos]=d2;
  }
  for(let idx=0;idx<activeCount;idx++){
    const e=__npParasiticActive[idx];
    e.parasiticT-=dt*16.67;
    e.parasiticPulse=(e.parasiticPulse||0)+dt*0.18;
    e.spin=(e.spin||0)+dt*0.12;
    e.wob=(e.wob||0)+dt*0.04;
    const usesGrid=typeof gridQuery==='function';
    const nearby=usesGrid?gridQuery(e.x,e.y,220,__npParasiticNearby):(enemies||[]);
    let targetCount=0;
    for(const o of nearby){
      if(!o||o===e||o.dead||o.hp<=0||(o.dive&&o.under)) continue;
      const d2=dist2(e.x,e.y,o.x,o.y);
      if(d2>=220*220)continue;
      if(targetCount===__NP_PARASITIC_TARGET_LIMIT&&d2>=__npParasiticTargetD2[targetCount-1])continue;
      let pos=targetCount;
      if(targetCount<__NP_PARASITIC_TARGET_LIMIT)targetCount++;
      else pos=__NP_PARASITIC_TARGET_LIMIT-1;
      while(pos>0&&d2<__npParasiticTargetD2[pos-1]){
        __npParasiticTargets[pos]=__npParasiticTargets[pos-1];
        __npParasiticTargetD2[pos]=__npParasiticTargetD2[pos-1];
        pos--;
      }
      __npParasiticTargets[pos]=o;__npParasiticTargetD2[pos]=d2;
    }
    if(usesGrid)nearby.length=0;
    for(let ti=0;ti<targetCount;ti++){
      const o=__npParasiticTargets[ti],d2=__npParasiticTargetD2[ti];
      const d=Math.sqrt(Math.max(d2,1));
      const dx=e.x-o.x,dy=e.y-o.y;
      const level=e.parasiticLevel||1;
      const falloff=clamp(1-d/220,0,1);
      const bossMul=(o.type==='boss'||o.type==='miniboss')?0.18:1;
      const desired=(d>26) ? (0.75+level*0.18)*falloff*bossMul : (26-d)*0.014*bossMul;
      const pull=desired*dt;
      o.kx=(o.kx||0)+(dx/d)*pull;
      o.ky=(o.ky||0)+(dy/d)*pull;
      const maxK=(o.type==='boss'||o.type==='miniboss')?2.4:6.2;
      const km=Math.hypot(o.kx||0,o.ky||0);
      if(km>maxK){o.kx=o.kx/km*maxK;o.ky=o.ky/km*maxK;}
    }
    for(let ti=0;ti<__NP_PARASITIC_TARGET_LIMIT;ti++)__npParasiticTargets[ti]=null;

    if(e.parasiticPulse>1){e.parasiticPulse=0;}
    if(e.parasiticT<=0){
      e.parasiticT=0;
      if(e._baseCol){e.col=e._baseCol;}
      e.parasiticOwner=false;
      continue;
    }
    const n=Math.sin(e.wob*6+e.spin*2)*2.2;
    e.x+=Math.cos(e.spin)*0.04*dt+n*0.008;
    e.y+=Math.sin(e.spin)*0.04*dt-n*0.008;
  }
  for(let idx=0;idx<__NP_PARASITIC_ACTIVE_LIMIT;idx++)__npParasiticActive[idx]=null;
}

// Called once per gameplay frame. Returns immediately when the player owns none
// of the passive-boost upgrades (the common case for the first minutes of a run),
// instead of testing six level gates every frame.
function updatePassiveBoosts(dt){
  const pl=player;
  if(!pl) return;
  if(!(pl.matrixLevel>0||pl.parasiticLevel>0||pl.droneSwarm>0||pl.stasisCore>0||pl.ricochetLevel>0||pl.overdriveLevel>0)) return;
  if(pl.matrixLevel>0){
    player.matrixCd=Math.max(0,(player.matrixCd||0)-dt*16.67);
    if(player.matrixCd<=0) triggerMathMatrix();
  }
  if(player.parasiticLevel>0){
    player.parasiticCd=Math.max(0,(player.parasiticCd||0)-dt*16.67);
    if(player.parasiticCd<=0) triggerParasiticMagnet();
  }
  if(player.droneSwarm>0){
    updateDroneSwarm(dt);
  }
  if(player.stasisCore>0){
    updateStasisCore(dt);
  }
  if(player.ricochetLevel>0){
    // ricochetLevel only changes when a shop upgrade is bought, so the derived
    // chance is memoised on the level instead of being recomputed + clamped for
    // every frame of the rest of the run.
    if(player._ricochetLvl!==player.ricochetLevel){
      player._ricochetLvl=player.ricochetLevel;
      player.ricochetChance=clamp(0.25+0.08*(player.ricochetLevel-1),0.25,0.55);
    }
  }
  if(player.overdriveLevel>0){
    const fullMana=player.mana>=player.maxMana-0.01;
    player._overdriveActive=fullMana;
  }
}
function applyOverdriveTempBoost(){
  if(!player || !player._overdriveActive) return 0;
  const boost=1+0.2*Math.max(1,player.overdriveLevel);
  player.speed*=boost;
  player.gunRate/=boost;
  player.swordRate/=boost;
  player.rocketRate/=boost;
  player.railRate/=boost;
  return boost;
}
function restoreOverdriveTempBoost(backup){
  if(!backup || !player) return;
  const b=backup;
  if(!Number.isFinite(b) || b<=0) return;
  player.speed/=b;
  player.gunRate*=b;
  player.swordRate*=b;
  player.rocketRate*=b;
  player.railRate*=b;
}
const __npOriginalFireGun=fireGun;
fireGun=function(){
  if(!player) return;
  player.fireTimer=Number.isFinite(player.gunRate)?player.gunRate:230;player.thrust=1;SFX.gun();
  const baseA=player.angle;
  const ricochetActive=player.ricochetLevel>0 && Math.random()<player.ricochetChance;
  let aimA=baseA;
  if(ricochetActive){
    const cluster=densestEnemyCluster(player.x,player.y,520);
    if(cluster) aimA=Math.atan2(cluster.y-player.y,cluster.x-player.x);
  }
  const n=player.multishot,spread=0.3;
  for(let i=0;i<n;i++){
    const off=n===1?0:lerp(-spread,spread,i/(n-1));
    const a=aimA+off;
    const b=getBullet();
    b.x=player.x+Math.cos(a)*18;b.y=player.y+Math.sin(a)*18;
    b.vx=Math.cos(a)*12;b.vy=Math.sin(a)*12;b.r=5;b.dmg=player.dmg;b.life=Math.round(70*player.range);b.maxLife=b.life;b.tx=b.x;b.ty=b.y;b.pierce=player.pierce;b.bounce=player.bounce;b.hit=b.hit||new Set();b.hit.clear();b.trail=b.trail||[];b.trail.length=0;b.trailCap=getProjectileTrailCap(b);b.homing=false;b.col=ricochetActive?'#ffd000':null;b.explosive=ricochetActive;b.radiusBonus=ricochetActive?0.75:1;b.source=ricochetActive?'matrix-gun':'gun';
    bullets.push(b);
  }
  burst(player.x+Math.cos(aimA)*20,player.y+Math.sin(aimA)*20,ricochetActive?'#ffd000':'#1fb6c9',5,4,12);shake(3);
};
const __npOriginalKillEnemy=killEnemy;
killEnemy=function(eOrIdx){
  // killEnemy accepts an index or (since the O(1) kill path) the enemy object;
  // resolve both. The pity counter increments only when a live enemy from the
  // current list actually transitions to dead: the object form checks the
  // enemyListVersion stamp (same membership rule as killEnemy itself), and an
  // enemy that was already dead must not count twice.
  const byIdx=typeof eOrIdx==='number';
  const e=byIdx?(enemies&&enemies[eOrIdx]):eOrIdx;
  const wasPresent=!!e&&!e.dead&&(byIdx||e._elistV===enemyListVersion);
  __npOriginalKillEnemy(eOrIdx);
  if(wasPresent){
    __npMaterialPityKills++;
    if(__npMaterialPityKills>=__npMaterialPityKillThreshold){
      __npMaterialPityKills=0;
      if(forceMaterialPityDrop(e.x,e.y)) floatText(e.x,e.y-24,'PITY DROP','#9ff4ff',false);
    }
  }
};
const __npOriginalPauseGame=window.pauseGame;
window.pauseGame=function(){return __npOriginalPauseGame.apply(this,arguments);};
const __npOriginalBackToMenu=window.backToMenu;
window.backToMenu=function(){const r=__npOriginalBackToMenu.apply(this,arguments); updateContinueButton(); return r;};
const __npOriginalDie=die;
die=function(){const r=__npOriginalDie.apply(this,arguments); updateContinueButton(); return r;};
const __npOriginalNewGame=window.newGame;
window.newGame=function(){const r=__npOriginalNewGame.apply(this,arguments); if(player){player.matrixLevel=player.matrixLevel||0;player.matrixCd=player.matrixCd||0;player.parasiticLevel=player.parasiticLevel||0;player.parasiticCd=player.parasiticCd||0;player.ricochetLevel=player.ricochetLevel||0;player.ricochetChance=player.ricochetChance||0.25;player._ricochetLvl=-1;player.overdriveLevel=player.overdriveLevel||0;player._overdriveActive=false;} updateContinueButton(); return r;};
const __npOriginalUpdate=update;
update=function(dt){
  tickMenuSky(dt);
  /* Tối ưu hiệu năng: Không serializing thế giới liên tục giữa combat, chỉ lưu khi chuyển wave/pause */
  tickMaterialPity(dt);
  tickDismantleTurret(dt);
  updatePassiveBoosts(dt);
  updateParasiticMagnet(dt);
  const backup=applyOverdriveTempBoost();
  try{
    return __npOriginalUpdate.apply(this,arguments);
  }finally{
    restoreOverdriveTempBoost(backup);
  }
};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state!=='dead'&&player)saveRunState({force:false});},{passive:true});
const __npContinueBtn=document.getElementById('continueBtn');
if(__npContinueBtn){
  __npContinueBtn.onclick=()=>{
    window.initAudio();
    const snap=loadSavedRunSnapshot();
    if(!snap){clearRunSave();return;}
    if(!restoreRunSnapshot(snap)){clearRunSave();return;}
    state='playing';
    const __spGold=document.getElementById('splash');if(__spGold)__spGold.classList.add('hide');
    (document.getElementById('splash')||__npNullEl).classList.remove('behind');
    syncSplashVisibility();
    closeDifficultyPanel();
    const titleReset=document.getElementById('title');if(titleReset)titleReset.style.animation='';
    document.getElementById('subtitle').textContent='';
    document.getElementById('startBtn').textContent=TT('INITIATE');
    window.closeTutorial();hideSplashStatsPanel();
    last=performance.now();
    syncMobileUI();
    refreshHowto();
    window.updateSettingsButtons();
  };
}
// FEATURE: restore the last-chosen difficulty and game mode (persisted by
// saveSettings). The difficulty source must already be a real integer —
// Number(null)/Number('') coerce to 0 (EASY), which would silently override
// the NORMAL default on a tampered or legacy blob; false and '' are rejected
// the same way. Numeric 0 stays valid. The mode restore only repaints the mode
// buttons: selectGameMode() opens the adventure map panel by design for real
// taps, which would be a surprise at boot.
(function restoreSessionPrefs(){
  try{
    const d=savedSettings&&savedSettings.difficulty;
    if(Number.isInteger(d)&&d>=0&&d<DIFF.length){
      difficulty=d;
      if(window.__npSetDifficultyPref)window.__npSetDifficultyPref(d);
    }
    document.querySelectorAll('.dbtn').forEach(b=>{const selected=+b.dataset.d===difficulty;b.classList.toggle('sel',selected);b.setAttribute('aria-pressed',selected?'true':'false');});
    const m=savedSettings&&savedSettings.gameMode;
    if(m==='adventure'||m==='classic'){gameMode=m;applyGameModeStyles(m);}
    if(__npHasShipClass(savedSettings&&savedSettings.shipClass))shipClass=savedSettings.shipClass;
    updateShipClassButtons();
  }catch(_){}
})();
showContinueFromSave();
window.newGame();state='menu';hideDeathOverlay&&hideDeathOverlay();syncSplashVisibility();syncMobileUI();refreshHowto();renderTutorialPanel();hideSplashStatsPanel();

/**
 * Button Bounce & Juice
 * Nâng cấp hiệu ứng nảy nút bấm bằng Spring Mechanics và Delta Time.
 * Đảm bảo phản hồi mượt mà, dứt khoát ở mọi mức FPS.
 */
function installSpringButtons(){
  const selector='.menuBtn,.btn,.dbtn,.gfxBtn,.togBtn,.shopItem,.card,#rerollBtn,.mBtn,#shopBack,#gfxBack,#craftBack,#statClose,#startBtn,#continueBtn,#pcPauseBtn';
  const trackedSet = new Set();
  const track=el=>{
    if(!el || trackedSet.has(el)) return;
    el.dataset.springBound='1';
    el.style.transformOrigin='center center';
    el._spring={s:1, v:0, t:1};
    trackedSet.add(el);
  };
  const scan=()=>{for(const el of trackedSet){if(!el.isConnected)trackedSet.delete(el);}document.querySelectorAll(selector).forEach(track);};
  scan();
  if (window.__cgSpringInterval) { try { clearInterval(window.__cgSpringInterval); } catch (_) {} }
  window.__cgSpringInterval = setInterval(scan, 1500);

  let lastTime = performance.now();
  let springRAF = 0;
  const tick=(now)=>{
    springRAF=0;
    const dt = Math.min((now - lastTime) / 16.67, 3);
    lastTime = now;
    let anyMoving=false;
    trackedSet.forEach(el=>{
      if(!el.isConnected){trackedSet.delete(el);return;}
      const sp = el._spring;if(!sp)return;
      const force = (sp.t - sp.s) * 0.22;
      sp.v += force * dt;
      sp.v *= Math.pow(0.72, dt);
      sp.s += sp.v * dt;
      const moving=Math.abs(sp.s-sp.t)>0.002||Math.abs(sp.v)>0.002;
      anyMoving=anyMoving||moving;
      if(!moving && sp.t===1){
        sp.s=1;sp.v=0;
        if(el._lastTrans !== '') {el.style.transform = '';el._lastTrans = '';}
        return;
      }
      const scale = sp.s.toFixed(3);
      const tr = el.matches('.card') ? `translateY(0px) scale(${scale})` : `scale(${scale})`;
      if(el._lastTrans !== tr) {el.style.transform = tr;el._lastTrans = tr;}
    });
    if(anyMoving)springRAF=requestAnimationFrame(tick);
  };
  const wake=()=>{if(!springRAF){lastTime=performance.now();springRAF=requestAnimationFrame(tick);}};
  const closestInteractive=(target)=>target&&target.closest?target.closest(selector):null;
  document.addEventListener('pointerover', e=>{const el=closestInteractive(e.target);if(el){track(el);el._spring.t=1.08;wake();}}, true);
  document.addEventListener('pointerout', e=>{const el=closestInteractive(e.target);if(el){track(el);el._spring.t=1.0;wake();}}, true);
  document.addEventListener('pointerdown', e=>{const el=closestInteractive(e.target);if(el){track(el);el._spring.s=0.85;el._spring.v=0;el._spring.t=1.08;wake();}}, true);
  document.addEventListener('pointerup', e=>{const el=closestInteractive(e.target);if(el){track(el);el._spring.t=1.08;wake();}}, true);
  document.addEventListener('pointercancel', e=>{const el=closestInteractive(e.target);if(el){track(el);el._spring.t=1.0;wake();}}, true);
}
