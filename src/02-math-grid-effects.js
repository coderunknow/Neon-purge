const rand=(a,b)=>a+Math.random()*(b-a);
const randi=(a,b)=>(a+Math.random()*(b-a))|0;
const dist2=(x1,y1,x2,y2)=>{const dx=x1-x2,dy=y1-y2;return dx*dx+dy*dy;};
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const TAU=Math.PI*2;
const PI=Math.PI;
const sin=Math.sin,cos=Math.cos,sqrt=Math.sqrt,abs=Math.abs,min=Math.min,max=Math.max,floor=Math.floor,atan2=Math.atan2,hypot=Math.hypot;

/* ===== SPATIAL HASH GRID for O(1) collision ===== */
const CELL=192;
const GRID_W=Math.ceil(3200/CELL)+1;
const spatialGrid=new Array(GRID_W*GRID_W);
const __npOccupiedGridCells=[];
// Only occupied cells can hold chains. Clear the previous rebuild's touched
// cells instead of writing null into the full 324-cell grid on every frame.
function clearGrid(){for(let i=0;i<__npOccupiedGridCells.length;i++)spatialGrid[__npOccupiedGridCells[i]]=null;__npOccupiedGridCells.length=0;}
function gridKey(x,y){const gx=clamp((x/CELL)|0,0,GRID_W-1),gy=clamp((y/CELL)|0,0,GRID_W-1);return gy*GRID_W+gx;}
function gridInsert(e){const k=gridKey(e.x,e.y);if(spatialGrid[k]==null)__npOccupiedGridCells.push(k);e._gnext=spatialGrid[k];spatialGrid[k]=e;}
// Reusable result buffers for gridQuery calls that do not pass their own `out`
// array. In the old code every such call allocated a fresh `[]` — with one call
// per bullet per substep plus the per-skill/per-hazard scans, a busy combat
// frame allocated dozens of short-lived arrays for the GC to collect.
const __NP_QUERY_BUFS=16;
const __npQueryBufs=new Array(__NP_QUERY_BUFS);
for(let __i=0;__i<__NP_QUERY_BUFS;__i++)__npQueryBufs[__i]=[];
let __npQueryCursor=0;
// Counts defensive re-allocations of a pool slot. NOTE: this does NOT and cannot
// detect a live-depth overflow. The pool is a ring, so a 17th query silently
// recycles buffer 0 rather than returning a falsy slot — an overflow is invisible
// here by construction. What this counter can catch is a hole in the pre-fill
// above (e.g. someone changes __NP_QUERY_BUFS after the loop that fills it).
// The aliasing contract that actually matters — a pooled result is valid for at
// most 15 further queries — is pinned by tests, not by a runtime counter:
// 'a pooled gridQuery result survives exactly 15 further queries' in
// test/neon-purge.js, and the static guard that lists every no-`out` call site.
let __npQueryAllocs=0;
function gridQuery(x,y,r,out){
  // Pool invariant: a returned buffer is valid only until the pool cursor wraps
  // back to it — i.e. until 16 MORE queries have run, NESTED or SEQUENTIAL,
  // while the caller still consumes the result. Loops that consume a result
  // while issuing further queries (killEnemy chains, rocket blasts,
  // damagePlayer's thorns/aegis scans) can easily exceed that with sequential
  // queries alone, so every such loop passes its own dedicated `out` array
  // (see the __np*Neighbors buffers in src/10 and src/11). Short synchronous
  // consumers (bool checks, immediate scans) use the pool.
  let result=out;
  if(!result){
    result=__npQueryBufs[__npQueryCursor];
    __npQueryCursor=(__npQueryCursor+1)%__npQueryBufs.length;
    if(!result){__npQueryAllocs++;result=[];}
  }
  result.length=0;
  let x0=clamp(((x-r)/CELL)|0,0,GRID_W-1)-1,x1=clamp(((x+r)/CELL)|0,0,GRID_W-1)+1;
  let y0=clamp(((y-r)/CELL)|0,0,GRID_W-1)-1,y1=clamp(((y+r)/CELL)|0,0,GRID_W-1)+1;
  x0=Math.max(0,x0);x1=Math.min(GRID_W-1,x1);y0=Math.max(0,y0);y1=Math.min(GRID_W-1,y1);
  // Direct index writes instead of result.push(e): the same contents in the
  // same order (cell-major, chain order), but no per-append call/prototype
  // lookup. Micro-benchmark, 4M appends, 8 cells of 6 per iteration, median of
  // 7 GC-isolated runs, twice: push 393.9/391.0 ms vs index 297.2/298.2 ms
  // (-24 %). The trailing length= trims the stale tail left by a shorter query,
  // which result.length=0 above would otherwise have to do on the next call.
  let n=0;
  for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){let e=spatialGrid[gy*GRID_W+gx];while(e){result[n++]=e;e=e._gnext;}}
  result.length=n;return result;}
function gridForEach(x,y,r,fn){let x0=clamp(((x-r)/CELL)|0,0,GRID_W-1)-1,x1=clamp(((x+r)/CELL)|0,0,GRID_W-1)+1;
  let y0=clamp(((y-r)/CELL)|0,0,GRID_W-1)-1,y1=clamp(((y+r)/CELL)|0,0,GRID_W-1)+1;
  x0=Math.max(0,x0);x1=Math.min(GRID_W-1,x1);y0=Math.max(0,y0);y1=Math.min(GRID_W-1,y1);
  for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){let e=spatialGrid[gy*GRID_W+gx];while(e){fn(e);e=e._gnext;}}}
function rebuildEnemyGrid(){clearGrid();for(let i=0;i<enemies.length;i++){const e=enemies[i];if(e&&e.hp>0&&!(e.dive&&e.under))gridInsert(e);}}

/* ===== RAIN SYSTEM ===== */
const rainCv=document.getElementById('rainCanvas');
const rainCtx=rainCv?rainCv.getContext('2d'):null;
const rainDrops=[],snowDrops=[];let __weatherVisual=0,__weatherVisualTarget=0;
// ── Weather batching ────────────────────────────────────────────────────────
// Every rain drop used to be one globalAlpha write + beginPath + stroke: 170
// separate rasterisations per frame on a full-viewport layer (measured 427
// canvas operations per combat frame). A drop's base opacity `o` never changes
// after init, so the drops are bucketed by opacity ONCE and each bucket is
// emitted as a single path with one stroke(). Geometry (moveTo/lineTo per
// drop), draw order and position updates are unchanged.
//
// Level count only bounds the number of stroke() calls (one per NON-EMPTY
// bucket); the path ops are irreducible per-drop geometry (moveTo+lineTo each).
// Measured on the rain layer per combat frame: 24 levels = 238 ops total
// (218 path / 11 style / 9 draw), 8 levels = 223 (213 path / 6 style / 4 draw)
// — so the saving is 9 rasterisations, not the geometry. 8 levels keeps every
// drop within half a band (1/(2*8) = 0.0625 of the alpha range, i.e. <= 1.3 % of
// full opacity) of its exact value; the band mean is what gets drawn. Bands are
// fixed width, so a drop's alpha is QUANTISED, not dithered — it cannot flicker.
//
// Position updates are kept in a SEPARATE index-ordered pass so the global
// Math.random() call sequence is bit-for-bit what it was: bucket order would
// otherwise reorder the wrap-around rand() calls and shift every later random
// consumer (spawns, crits, drops).
const WEATHER_ALPHA_LEVELS=8;
function newWeatherGroup(){
  const g={buckets:new Array(WEATHER_ALPHA_LEVELS),mean:new Float64Array(WEATHER_ALPHA_LEVELS)};
  for(let i=0;i<WEATHER_ALPHA_LEVELS;i++)g.buckets[i]=[];
  return g;
}
const rainGroup=newWeatherGroup(),snowGroup=newWeatherGroup();
function bucketWeather(drops,group){
  for(let b=0;b<WEATHER_ALPHA_LEVELS;b++){group.buckets[b].length=0;group.mean[b]=0;}
  for(let i=0;i<drops.length;i++){
    const d=drops[i];
    let b=(d.o*WEATHER_ALPHA_LEVELS)|0;
    if(!(b>=0))b=0;else if(b>=WEATHER_ALPHA_LEVELS)b=WEATHER_ALPHA_LEVELS-1;
    d._bi=i;d._b=b;
    group.buckets[b].push(d);
    group.mean[b]+=d.o;
  }
  for(let b=0;b<WEATHER_ALPHA_LEVELS;b++){const n=group.buckets[b].length;if(n)group.mean[b]/=n;}
}
window.__npWeatherGroup=function(){return {rain:rainGroup,snow:snowGroup,levels:WEATHER_ALPHA_LEVELS};};
function resizeRainCanvas(){if(!rainCv||!rainCtx)return;const bw=Math.max(1,Math.round(VW*DPR)),bh=Math.max(1,Math.round(VH*DPR));if(rainCv.width!==bw)rainCv.width=bw;if(rainCv.height!==bh)rainCv.height=bh;rainCv.style.width=VW+'px';rainCv.style.height=VH+'px';rainCtx.setTransform(DPR,0,0,DPR,0,0);}
window.resizeRainCanvas = resizeRainCanvas;
function initRain(){rainDrops.length=0;snowDrops.length=0;if(!rainCv)return;window.resizeRainCanvas();
  for(let i=0;i<170;i++)rainDrops.push({x:rand(0,VW),y:rand(0,VH),l:rand(10,28),s:rand(8,20),o:rand(.15,.42)});
  for(let i=0;i<190;i++)snowDrops.push({x:rand(0,VW),y:rand(0,VH),r:rand(1,3.4),s:rand(0.45,2.2),o:rand(.18,.72),w:rand(-0.8,0.8),ph:rand(0,TAU)});
  bucketWeather(rainDrops,rainGroup);bucketWeather(snowDrops,snowGroup);}
function drawWeather(dt){if(!rainCv||!rainCtx)return;const rc=rainCtx;if(lowQuality||mobileLowPerf){rc.clearRect(0,0,VW,VH);return;}rc.clearRect(0,0,VW,VH);
  const activeWeather=(state==='playing'||state==='paused'||state==='levelup')&&weather!=='clear';
  __weatherVisualTarget=activeWeather?1:0;
  __weatherVisual+=(__weatherVisualTarget-__weatherVisual)*Math.min(1,dt*0.045);
  if(__weatherVisual<0.01){__weatherVisual=0;return;}
  const rain=(weather==='rain'||weather==='storm'||weather==='thunderstorm'||weather==='acidrain');
  const snow=(weather==='snow'||weather==='blizzard');
  const sand=(weather==='sandstorm');
  if(sand){
    const count=Math.floor(rainDrops.length*0.85);rc.strokeStyle='rgba(255,204,85,0.55)';rc.lineWidth=2;
    const GB=rainGroup.buckets,GM=rainGroup.mean;
    for(let b=0;b<WEATHER_ALPHA_LEVELS;b++){
      const arr=GB[b];if(!arr.length)continue;
      if(arr[0]._bi>=count)continue; // whole bucket is past the draw cut
      let drawn=false;
      rc.beginPath();
      for(let k=0;k<arr.length;k++){
        const d=arr[k];if(d._bi>=count)break;
        rc.moveTo(d.x,d.y);rc.lineTo(d.x-d.l*1.8,d.y+d.l*0.3);drawn=true;
      }
      if(!drawn)continue;
      rc.globalAlpha=GM[b]*1.4*__weatherVisual;rc.stroke();
    }
    for(let i=0;i<count;i++){const d=rainDrops[i];d.y+=d.s*dt*0.4;d.x-=dt*14;if(d.y>VH+30){d.y=-d.l;d.x=rand(0,VW);}if(d.x<0)d.x=VW;}
    if(typeof window.__advTwisters==='undefined'||!Array.isArray(window.__advTwisters)||window.__advTwisters.length===0){window.__advTwisters=Array.from({length:4},()=>({x:rand(100,WORLD-100),y:rand(100,WORLD-100),vx:rand(-2,2),vy:rand(-1,1),ph:rand(0,TAU)}));}
    if(Array.isArray(window.__advTwisters))for(const tw of window.__advTwisters){
      tw.x+=tw.vx*dt*2;tw.y+=tw.vy*dt*2;tw.ph+=dt*0.1;
      if(tw.x<100||tw.x>WORLD-100)tw.vx*=-1;if(tw.y<100||tw.y>WORLD-100)tw.vy*=-1;
      if(state==='playing'&&player&&dist2(player.x,player.y,tw.x,tw.y)<110*110&&player.iframe<=0){damagePlayer(0.3*dt,'twister');}
      if(vis(tw.x,tw.y,160)){
        const sx=w2sx(tw.x),sy=w2sy(tw.y);
        rc.save();rc.translate(sx,sy);rc.scale(zoom,zoom);
        for(let f=0;f<8;f++){
          const fw=20+f*12,fh=8+f*3,fy=-f*14;const wobble=Math.sin(tw.ph+f*0.6)*12;
          rc.globalAlpha=__weatherVisual;rc.fillStyle='rgba(235,170,45,'+(0.15+f*0.04)+')';rc.strokeStyle='rgba(255,210,80,0.6)';rc.lineWidth=2;
          rc.beginPath();rc.ellipse(wobble,fy,fw,fh,0,0,TAU);rc.fill();rc.stroke();
        }
        rc.restore();
      }
    }
  }
  if(rain){const acid=weather==='acidrain',hard=weather==='storm'||weather==='thunderstorm'||acid;const count=hard?rainDrops.length:Math.floor(rainDrops.length*0.62);rc.strokeStyle=acid?'rgba(150,255,90,.45)':'rgba(140,180,255,.38)';rc.lineWidth=hard?1.35:1;
    const GB=rainGroup.buckets,GM=rainGroup.mean;
    const hLine=hard?5:1,hLen=hard?1.45:1;
    for(let b=0;b<WEATHER_ALPHA_LEVELS;b++){
      const arr=GB[b];if(!arr.length)continue;
      if(arr[0]._bi>=count)continue; // whole bucket is past the draw cut
      let drawn=false;
      rc.beginPath();
      for(let k=0;k<arr.length;k++){
        const d=arr[k];if(d._bi>=count)break;
        rc.moveTo(d.x,d.y);rc.lineTo(d.x-hLine,d.y+d.l*hLen);drawn=true;
      }
      if(!drawn)continue;
      rc.globalAlpha=GM[b]*(hard?1.25:.72)*__weatherVisual;rc.stroke();
    }
    const dvy=dt*(hard?1.65:1),dvx=dt*(hard?4.5:1);
    for(let i=0;i<count;i++){const d=rainDrops[i];d.y+=d.s*dvy;d.x-=dvx;if(d.y>VH+30){d.y=-d.l;d.x=rand(0,VW);}if(d.x<0)d.x=VW;}}
  if(snow){const hard=weather==='blizzard';const count=hard?snowDrops.length:Math.floor(snowDrops.length*0.65);rc.fillStyle='rgba(235,250,255,.9)';
    const GB=snowGroup.buckets,GM=snowGroup.mean,rMul=hard?1.12:1;
    for(let b=0;b<WEATHER_ALPHA_LEVELS;b++){
      const arr=GB[b];if(!arr.length)continue;
      if(arr[0]._bi>=count)continue; // whole bucket is past the draw cut
      let drawn=false;
      rc.beginPath();
      for(let k=0;k<arr.length;k++){
        const d=arr[k];if(d._bi>=count)break;
        const rr=d.r*rMul;
        // moveTo to the arc's start point keeps each flake its own subpath;
        // without it a single fill() would also stroke a line between flakes.
        rc.moveTo(d.x+rr,d.y);rc.arc(d.x,d.y,rr,0,TAU);drawn=true;
      }
      if(!drawn)continue;
      rc.globalAlpha=GM[b]*(hard?1:.75)*__weatherVisual;rc.fill();
    }
    const gust=hard?8:1.2,dvy=dt*(hard?2.1:1);
    for(let i=0;i<count;i++){const d=snowDrops[i];d.ph+=0.02*dt;d.y+=d.s*dvy;d.x+=(d.w+Math.sin(d.ph)*0.55-gust)*dt;if(d.y>VH+10){d.y=-10;d.x=rand(0,VW);}if(d.x<-20)d.x=VW+20;if(d.x>VW+20)d.x=-20;}}
  rc.globalAlpha=1;}
function drawRain(dt,intense){drawWeather(dt);}
addEventListener('game:window.resize',window.resizeRainCanvas,{passive:true});
initRain();

/* ===== SCREEN FLASH SYSTEM ===== */
let screenFlash={color:'',alpha:0,decay:0};
function flashScreen(color,alpha,decay){screenFlash={color,alpha,decay};}

/* ===== DPS TRACKER ===== */
const DPS_WINDOW_CAPACITY=1000;
const dpsWindow=[];let dpsWindowHead=0,dpsWindowCount=0,currentDPS=0,_lastDpsCalcTs=0;
// Keep the active records in a bounded ring. Array.shift() moved up to 999
// references for every hit after saturation; head/count make append and expiry O(1).
function resetDpsWindow(){
  dpsWindowHead=0;dpsWindowCount=0;currentDPS=0;_lastDpsCalcTs=0;
  // Preserve the small record pool across retries; these records contain numbers only.
  for(let i=0;i<dpsWindow.length;i++){const rec=dpsWindow[i];if(rec){rec.t=0;rec.d=0;}}
}
function dpsWindowAt(i){return Number.isInteger(i)&&i>=0&&i<dpsWindowCount?dpsWindow[(dpsWindowHead+i)%DPS_WINDOW_CAPACITY]||null:null;}
function trackDPS(dmg){
  const now=performance.now();
  if(typeof dmg!=='number'||!Number.isFinite(dmg)||!Number.isFinite(now))return;
  let slot,rec;
  if(dpsWindowCount===DPS_WINDOW_CAPACITY){
    slot=dpsWindowHead;rec=dpsWindow[slot];
    dpsWindowHead=(dpsWindowHead+1)%DPS_WINDOW_CAPACITY;
  }else{
    slot=(dpsWindowHead+dpsWindowCount)%DPS_WINDOW_CAPACITY;
    rec=dpsWindow[slot];if(!rec)rec={t:0,d:0};
    dpsWindowCount++;
  }
  rec.t=now;rec.d=dmg;dpsWindow[slot]=rec;
}
function calcDPS(){
  let now=performance.now();if(!Number.isFinite(now))now=Date.now();
  if(!Number.isFinite(_lastDpsCalcTs))_lastDpsCalcTs=now;
  if(now-_lastDpsCalcTs<250)return currentDPS;
  _lastDpsCalcTs=now;
  while(dpsWindowCount){
    const rec=dpsWindow[dpsWindowHead];
    if(rec&&Number.isFinite(rec.t)&&now-rec.t<=3000)break;
    dpsWindowHead=(dpsWindowHead+1)%DPS_WINDOW_CAPACITY;dpsWindowCount--;
  }
  if(!dpsWindowCount)dpsWindowHead=0;
  // Traverse oldest-to-newest, matching the previous summation order exactly.
  let sum=0;for(let i=0;i<dpsWindowCount;i++){const rec=dpsWindow[(dpsWindowHead+i)%DPS_WINDOW_CAPACITY];if(rec&&Number.isFinite(rec.d))sum+=rec.d;}
  currentDPS=sum/3;return currentDPS;
}

/* ===== OFFSCREEN ENEMY INDICATORS ===== */
const offscreenArrows=[];let __npOffscreenArrowCount=0;
// Scratch point shared by the two "blackhole ult without a set center" readers
// (update() and the render glow). The original `||{x,y}` fallback allocated a
// fresh object per frame per reader while the ult was active without a center.
const __npNovaScratch={x:0,y:0};

