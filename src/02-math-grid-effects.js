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
function clearGrid(){for(let i=0;i<spatialGrid.length;i++)spatialGrid[i]=null;}
function gridKey(x,y){const gx=clamp((x/CELL)|0,0,GRID_W-1),gy=clamp((y/CELL)|0,0,GRID_W-1);return gy*GRID_W+gx;}
function gridInsert(e){const k=gridKey(e.x,e.y);e._gnext=spatialGrid[k];spatialGrid[k]=e;}
function gridQuery(x,y,r){let x0=clamp(((x-r)/CELL)|0,0,GRID_W-1)-1,x1=clamp(((x+r)/CELL)|0,0,GRID_W-1)+1;
  let y0=clamp(((y-r)/CELL)|0,0,GRID_W-1)-1,y1=clamp(((y+r)/CELL)|0,0,GRID_W-1)+1;
  x0=Math.max(0,x0);x1=Math.min(GRID_W-1,x1);y0=Math.max(0,y0);y1=Math.min(GRID_W-1,y1);
  const result=[];
  for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){let e=spatialGrid[gy*GRID_W+gx];while(e){result.push(e);e=e._gnext;}}return result;}
function gridForEach(x,y,r,fn){let x0=clamp(((x-r)/CELL)|0,0,GRID_W-1)-1,x1=clamp(((x+r)/CELL)|0,0,GRID_W-1)+1;
  let y0=clamp(((y-r)/CELL)|0,0,GRID_W-1)-1,y1=clamp(((y+r)/CELL)|0,0,GRID_W-1)+1;
  x0=Math.max(0,x0);x1=Math.min(GRID_W-1,x1);y0=Math.max(0,y0);y1=Math.min(GRID_W-1,y1);
  for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){let e=spatialGrid[gy*GRID_W+gx];while(e){fn(e);e=e._gnext;}}}
function rebuildEnemyGrid(){clearGrid();for(let i=0;i<enemies.length;i++){const e=enemies[i];if(e&&e.hp>0&&!(e.dive&&e.under))gridInsert(e);}}

/* ===== RAIN SYSTEM ===== */
const rainCv=document.getElementById('rainCanvas');
const rainCtx=rainCv?rainCv.getContext('2d'):null;
const rainDrops=[],snowDrops=[];let __weatherVisual=0,__weatherVisualTarget=0;
function resizeRainCanvas(){if(!rainCv||!rainCtx)return;const bw=Math.max(1,Math.round(VW*DPR)),bh=Math.max(1,Math.round(VH*DPR));if(rainCv.width!==bw)rainCv.width=bw;if(rainCv.height!==bh)rainCv.height=bh;rainCv.style.width=VW+'px';rainCv.style.height=VH+'px';rainCtx.setTransform(DPR,0,0,DPR,0,0);}
window.resizeRainCanvas = resizeRainCanvas;
function initRain(){rainDrops.length=0;snowDrops.length=0;if(!rainCv)return;window.resizeRainCanvas();
  for(let i=0;i<170;i++)rainDrops.push({x:rand(0,VW),y:rand(0,VH),l:rand(10,28),s:rand(8,20),o:rand(.15,.42)});
  for(let i=0;i<190;i++)snowDrops.push({x:rand(0,VW),y:rand(0,VH),r:rand(1,3.4),s:rand(0.45,2.2),o:rand(.18,.72),w:rand(-0.8,0.8),ph:rand(0,TAU)});}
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
    for(let i=0;i<count;i++){const d=rainDrops[i];rc.globalAlpha=d.o*1.4*__weatherVisual;rc.beginPath();rc.moveTo(d.x,d.y);rc.lineTo(d.x-d.l*1.8,d.y+d.l*0.3);rc.stroke();d.y+=d.s*dt*0.4;d.x-=dt*14;if(d.y>VH+30){d.y=-d.l;d.x=rand(0,VW);}if(d.x<0)d.x=VW;}
    if(typeof window.__advTwisters==='undefined'||!Array.isArray(window.__advTwisters)||window.__advTwisters.length===0){window.__advTwisters=Array.from({length:4},()=>({x:rand(100,WORLD-100),y:rand(100,WORLD-100),vx:rand(-2,2),vy:rand(-1,1),ph:rand(0,TAU)}));}
    if(Array.isArray(window.__advTwisters))for(const tw of window.__advTwisters){
      tw.x+=tw.vx*dt*2;tw.y+=tw.vy*dt*2;tw.ph+=dt*0.1;
      if(tw.x<100||tw.x>WORLD-100)tw.vx*=-1;if(tw.y<100||tw.y>WORLD-100)tw.vy*=-1;
      if(state==='playing'&&player&&dist2(player.x,player.y,tw.x,tw.y)<110*110&&player.iframe<=0){damagePlayer(0.3*dt);}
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
    for(let i=0;i<count;i++){const d=rainDrops[i];rc.globalAlpha=d.o*(hard?1.25:.72)*__weatherVisual;rc.beginPath();rc.moveTo(d.x,d.y);rc.lineTo(d.x-(hard?5:1),d.y+d.l*(hard?1.45:1));rc.stroke();d.y+=d.s*dt*(hard?1.65:1);d.x-=dt*(hard?4.5:1);if(d.y>VH+30){d.y=-d.l;d.x=rand(0,VW);}if(d.x<0)d.x=VW;}}
  if(snow){const hard=weather==='blizzard';const count=hard?snowDrops.length:Math.floor(snowDrops.length*0.65);rc.fillStyle='rgba(235,250,255,.9)';
    for(let i=0;i<count;i++){const d=snowDrops[i];const gust=hard?8:1.2;rc.globalAlpha=d.o*(hard?1:.75)*__weatherVisual;rc.beginPath();rc.arc(d.x,d.y,d.r*(hard?1.12:1),0,TAU);rc.fill();d.ph+=0.02*dt;d.y+=d.s*dt*(hard?2.1:1);d.x+=(d.w+Math.sin(d.ph)*0.55-gust)*dt;if(d.y>VH+10){d.y=-10;d.x=rand(0,VW);}if(d.x<-20)d.x=VW+20;if(d.x>VW+20)d.x=-20;}}
  rc.globalAlpha=1;}
function drawRain(dt,intense){drawWeather(dt);}
addEventListener('game:window.resize',window.resizeRainCanvas,{passive:true});
initRain();

/* ===== SCREEN FLASH SYSTEM ===== */
let screenFlash={color:'',alpha:0,decay:0};
function flashScreen(color,alpha,decay){screenFlash={color,alpha,decay};}

/* ===== DPS TRACKER ===== */
const dpsWindow=[];let currentDPS=0, _lastDpsCalcTs=0;
function trackDPS(dmg){const now=performance.now();if(dmg==null||typeof dmg!=='number')return;const d=Number(dmg);if(Number.isFinite(now)&&Number.isFinite(d)){dpsWindow.push({t:now,d});if(dpsWindow.length>1000)dpsWindow.shift();}} // reject null/undefined/NaN/Infinity/strings; cap to prevent unbounded growth
function calcDPS(){let now=performance.now();if(!Number.isFinite(now))now=Date.now();if(!Number.isFinite(_lastDpsCalcTs))_lastDpsCalcTs=now;if(now-_lastDpsCalcTs<250)return currentDPS;_lastDpsCalcTs=now;while(dpsWindow.length&&(!dpsWindow[0]||!Number.isFinite(dpsWindow[0].t)||now-dpsWindow[0].t>3000))dpsWindow.shift();
  currentDPS=dpsWindow.reduce((s,d)=>s+(Number.isFinite(d.d)?d.d:0),0)/3;return currentDPS;}

/* ===== OFFSCREEN ENEMY INDICATORS ===== */
let offscreenArrows=[];

