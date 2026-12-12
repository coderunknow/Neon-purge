// Shared setLineDash patterns (the 2D context copies the array, so reuse is safe).
// Only zoom-independent patterns can be constants; zoom-scaled ones stay per-call.
const __npDashNone=[],__npDashMeteor=[8,6],__npDashSpeed=[4,4];
const stars=[];for(let i=0;i<160;i++)stars.push({x:Math.random(),y:Math.random(),z:rand(0.2,1),c:['#e0418a','#1fb6c9','#8c6fd6','#fff'][randi(0,4)]});
let bgt=0;
function renderBG(){bgt+=0.016;
  const g=bgx.createLinearGradient(0,0,0,VH);g.addColorStop(0,'#1a0530');g.addColorStop(0.5,'#0a0420');g.addColorStop(1,'#02010a');
  bgx.fillStyle=g;bgx.fillRect(0,0,VW,VH);
  const cxs=VW/2,cys=VH*0.42,R=Math.min(VW,VH)*0.18;
  const sg=bgx.createRadialGradient(cxs,cys,0,cxs,cys,R);sg.addColorStop(0,'#ffd86b');sg.addColorStop(0.5,'#ff5d8f');sg.addColorStop(1,'rgba(255,93,143,0)');
  bgx.fillStyle=sg;bgx.beginPath();bgx.arc(cxs,cys,R,0,TAU);bgx.fill();
  bgx.fillStyle='#0a0420';for(let i=0;i<7;i++){const yy=cys+R*0.2+i*7;bgx.fillRect(cxs-R,yy,R*2,3+i);}
  bgx.globalCompositeOperation='lighter';
  for(const s of stars){const px=((s.x+bgt*0.01*s.z)%1)*VW;const py=s.y*VH*0.6;bgx.globalAlpha=0.4+0.5*Math.sin(bgt*2+s.x*30)*s.z;
    bgx.fillStyle=s.c;bgx.fillRect(px,py,2*s.z+0.5,2*s.z+0.5);}
  bgx.globalAlpha=1;
  const horizon=VH*0.6;
  const snap=v=>Math.round(v)+0.5;
  const clampTop=y=>Math.max(0,Math.min(VH,y));

  // Biến các sọc nền thành grid bậc thang xéo lên, giảm cảm giác sọc thô/moiré.
  bgx.save();
  bgx.lineCap='round';
  bgx.lineJoin='round';
  bgx.shadowBlur=10;
  bgx.shadowColor='rgba(31,182,201,0.14)';
  bgx.strokeStyle='rgba(31,182,201,0.10)';
  for(let i=0;i<16;i++){
    const depth=i/15;
    const stepW=30+depth*24;
    const stepH=6+depth*10;
    const baseY=horizon+depth*(VH-horizon)*0.92;
    const yJitter=Math.sin((bgt*0.0025)+i*0.55)*4;
    const alpha=0.08+depth*0.18;
    bgx.globalAlpha=alpha;
    bgx.beginPath();
    let x=-stepW;
    let y=clampTop(baseY+yJitter);
    bgx.moveTo(snap(x),snap(y));
    while(x<VW+stepW){
      const nx=Math.min(x+stepW,VW+stepW);
      bgx.lineTo(snap(nx),snap(y));
      y=clampTop(y-stepH);
      bgx.lineTo(snap(nx),snap(y));
      x=nx;
    }
    bgx.stroke();
  }

  // Các đường giao cắt nhẹ để giữ cảm giác "lưới" nhưng vẫn đi theo bậc thang.
  bgx.shadowBlur=0;
  bgx.lineWidth=1;
  for(let i=0;i<11;i++){
    const t=i/10;
    const x0=-VW*0.12+t*VW*1.12;
    const y0=horizon+20+t*(VH-horizon)*0.72;
    const dx=VW*0.55;
    const dy=-(VH-horizon)*0.25;
    const stepW=28+18*t;
    const stepH=8+10*t;
    bgx.globalAlpha=0.06+0.10*t;
    bgx.strokeStyle='rgba(224,65,138,0.13)';
    bgx.beginPath();
    let x=x0, y=y0;
    bgx.moveTo(snap(x),snap(y));
    while(x<VW+60){
      const nx=x+stepW;
      bgx.lineTo(snap(nx),snap(y));
      y=clampTop(y+dy*(stepW/dx) - stepH*0.12);
      bgx.lineTo(snap(nx),snap(y));
      x=nx;
    }
    bgx.stroke();
  }

  // Dải sóng scanline mềm ở phần trên để giữ chất neon nhưng không tạo vệt sọc cứng.
  bgx.globalAlpha=0.55;
  bgx.strokeStyle='rgba(224,65,138,0.12)';
  for(let i=0;i<12;i++){
    const yy=snap(horizon-28+i*6+Math.sin((bgt*0.003)+i)*1.2);
    bgx.beginPath();
    bgx.moveTo(0,yy);
    bgx.lineTo(VW,yy);
    bgx.stroke();
  }

  bgx.globalAlpha=1;bgx.globalCompositeOperation='source-over';
}
/* ============================== RENDER ============================== */
const __npSaharaDuneXs=[],__npSaharaWorldXs=[],__npSaharaWaves=Array.from({length:9},()=>[]);
function drawSaharaDunes(){
  const t=gameTime*0.00035;
  const g=ctx.createLinearGradient(0,0,0,VH);
  g.addColorStop(0,'#d99b43');g.addColorStop(.48,'#c9812f');g.addColorStop(1,'#8b4f1e');
  ctx.fillStyle=g;ctx.fillRect(0,0,VW,VH);
  ctx.save();
  ctx.lineCap='round';ctx.lineJoin='round';
  // Dune height depends on layer and x, not row y. Reuse per-layer waves across
  // every row; the old inner loop repeated both world-x conversion and sines
  // for each row (roughly eight times per sample) on every Sahara frame.
  let pointCount=0;
  for(let x=-80;x<VW+90;x+=24){
    __npSaharaDuneXs[pointCount]=x;
    __npSaharaWorldXs[pointCount]=cam.x+(x-VW/2)/zoom;
    pointCount++;
  }
  for(let layer=0;layer<9;layer++){
    const depth=layer/8;
    const amp=(18+depth*42)*zoom;
    const gap=(105+depth*58)*zoom;
    const yBase=((Math.floor((cam.y-VH/2/zoom)/gap)*gap - cam.y)*zoom + VH/2) + layer*gap*.42;
    ctx.strokeStyle=layer%2?'rgba(255,223,143,.22)':'rgba(111,63,24,.20)';
    ctx.lineWidth=Math.max(1,zoom*(1.2+depth*2.4));
    const waves=__npSaharaWaves[layer];
    for(let i=0;i<pointCount;i++){
      const worldX=__npSaharaWorldXs[i];
      waves[i]=Math.sin(worldX*0.004+layer*1.7+t*3.2)*amp+Math.sin(worldX*0.0017-layer+t*1.5)*amp*.55;
    }
    for(let y=yBase-gap*2;y<VH+gap*2;y+=gap){
      ctx.beginPath();
      for(let i=0;i<pointCount;i++){
        const x=__npSaharaDuneXs[i];
        const yy=y+waves[i];
        if(i===0)ctx.moveTo(x,yy);else ctx.lineTo(x,yy);
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha=.18;
  ctx.fillStyle='rgba(255,234,176,.35)';
  for(let i=0;i<60;i++){
    const x=((i*173+cam.x*.05)% (VW+160))-80;
    const y=((i*97+cam.y*.035)% (VH+120))-60;
    ctx.fillRect(x,y,1.2,1.2);
  }
  ctx.globalAlpha=1;ctx.restore();
}
// Constant lookup tables for the per-frame render loops. Declared once: they were
// rebuilt inside the loops before (object/array literals per entity per frame).
const PICKUP_COLORS={health:'#e0418a',mana:'#3aa0ff',shield:'#5a8cff',speed:'#ffd000',damage:'#ff7b00',material:'#9ff4ff'};
const PICKUP_ICONS={health:'\u2764',mana:'\uD83D\uDCA7',shield:'\uD83D\uDEE1',speed:'\u26A1',damage:'\uD83D\uDD25'};
const DECOR_COLORS=['#1fb6c9','#e0418a','#8c6fd6','#16c98a'];
function drawEnvDecor(){if(GFX<2||lowQuality)return;
  // Ambient floating particles in world
  const t=gameTime*0.001;
  ctx.globalCompositeOperation='lighter';
  for(let i=0;i<8;i++){
    const px=((i*397+t*20)%WORLD),py=((i*571+sin(t+i)*100)%WORLD);
    if(!vis(px,py,30))continue;
    const sx=w2sx(px),sy=w2sy(py);
    ctx.globalAlpha=0.15+0.1*sin(t*2+i);
    ctx.fillStyle=DECOR_COLORS[i&3];
    ctx.fillRect(sx,sy,2,2);
  }
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';}
function drawGrid(){if(selectedAdventureMap==='sahara'){drawSaharaDunes();return;}if(lowQuality)return;const g=64,snap=v=>Math.round(v)+0.5;ctx.strokeStyle=bossActive?'rgba(140,30,30,0.10)':'rgba(70,35,140,0.10)';ctx.lineWidth=1;ctx.beginPath();
  // The viewport edges are constant for the whole frame; reading them inside the
  // loop conditions cost a division per grid line (~60 per frame).
  const hw=VW/2/zoom,hh=VH/2/zoom,right=cam.x+hw,bottom=cam.y+hh;
  const startX=Math.floor((cam.x-hw)/g)*g,startY=Math.floor((cam.y-hh)/g)*g;
  for(let x=startX;x<right;x+=g){const sx=snap(w2sx(x));ctx.moveTo(sx,0);ctx.lineTo(sx,VH);}
  for(let y=startY;y<bottom;y+=g){const sy=snap(w2sy(y));ctx.moveTo(0,sy);ctx.lineTo(VW,sy);}ctx.stroke();}
let vignette=null;
// Cached low-health vignette gradient (see the damage-flash block in render()).
let __npLowHpGrad=null,__npLowHpKey='';
window.__npLowHpGradInfo=function(){return {has:!!__npLowHpGrad,key:__npLowHpKey};};
function buildVignette(){vignette=document.createElement('canvas');vignette.width=VW;vignette.height=VH;const g=vignette.getContext('2d');
  const grd=g.createRadialGradient(VW/2,VH/2,Math.min(VW,VH)*0.35,VW/2,VH/2,Math.max(VW,VH)*0.75);grd.addColorStop(0,'rgba(0,0,0,0)');grd.addColorStop(1,'rgba(0,0,0,0.5)');g.fillStyle=grd;g.fillRect(0,0,VW,VH);}
buildVignette();addEventListener('game:window.resize',buildVignette,{passive:true});
// On-screen test used per entity, per frame. The bounds are derived once per
// frame in __npViewRefresh() and shared with the w2s transform; this used to
// recompute cam/zoom/VW/VH on every single call (5.4% of frame time sampled).
function vis(x,y,m){
  if(!cam||!Number.isFinite(cam.x)||!Number.isFinite(cam.y))return false;
  if(__npW2SDirty)__npViewRefresh();
  return x>__npViewL-m&&x<__npViewR+m&&y>__npViewT-m&&y<__npViewB+m;
}

// Deliberately keeps its save()/restore() pair: it sets fillStyle, strokeStyle,
// lineWidth, globalAlpha and globalCompositeOperation, and the transform. Using
// setTransform(1,0,0,1,0,0) instead measured only 521.26 -> 519.50 ops/frame
// (-0.34 %) and would leave that style state live for every later consumer to
// re-set — a silent coupling that a future draw call would eventually break.
function drawEnemyShape(e,sx,sy){const s=zoom;const spawnScale=e.spawnT>0?clamp(1-e.spawnT/12,0.1,1):1;
  ctx.save();ctx.translate(sx,sy);ctx.scale(s*spawnScale,s*spawnScale);if(e.spawnT>0)ctx.rotate(e.spin+(1-spawnScale)*PI*2);else ctx.rotate(e.spin);
  const flashing=e.flash>0;ctx.fillStyle=flashing?'#fff':e.col;ctx.beginPath();
  if(e.type==='boss'){
    const variant=e.bossVariant||'overmind';
    const bPhase = e.currentPhase || 1;
    let bCol = e.col || '#ff2b2b';
    let centerCol = bCol;
    let ringCol = '#ff7b00';
    let extraSpikes = 0;
    let distort = 0;
    // OVERMIND uses phase-driven color shifts; other variants use their own color with a darker center.
    if(variant==='overmind'){
      if(bPhase===2){bCol='#d8b42c';ringCol='#ffd000';}
      else if(bPhase===3){bCol='#cc44ff';ringCol='#ff00ff';extraSpikes=3;}
      else if(bPhase===4){bCol='#ff0033';centerCol='#000000';ringCol='#ff0000';distort=Math.sin(gameTime*0.05)*8;}
    }else{
      // Phase shifts: blend toward white at high phases.
      if(bPhase>=3){centerCol='#000000';}
      ringCol=bPhase>=3?'#ffffff':bPhase>=2?'#ffe080':bCol;
    }
    let numSides=6+extraSpikes;
    let rot=e.phase;
    if(variant==='refractor'){numSides=4;rot=e.phase*1.6;}
    else if(variant==='overlord'){numSides=8;}
    else if(variant==='nullifier'){numSides=4;}
    else if(variant==='cascade'){numSides=5;rot=e.phase*1.3;}
    for(let i=0;i<numSides;i++){
      const a=i/numSides*TAU+rot;
      const distR = e.r + distort;
      ctx.lineTo(Math.cos(a)*distR,Math.sin(a)*distR);
    }
    ctx.closePath();
    ctx.fillStyle = flashing ? '#fff' : bCol;
    ctx.fill();

    ctx.fillStyle = centerCol;
    ctx.beginPath();
    ctx.arc(0,0,e.r*0.42,0,TAU);
    ctx.fill();

    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }else if(e.type==='miniboss'){
    const sides=6;for(let i=0;i<sides;i++){const a=i/sides*TAU+e.phase;ctx.lineTo(Math.cos(a)*e.r,Math.sin(a)*e.r);}ctx.closePath();ctx.fill();
    ctx.strokeStyle='#ffcc00';ctx.lineWidth=2;ctx.stroke();
  }else if(e.type==='grunt'){
    ctx.moveTo(e.r,0);ctx.lineTo(-e.r*0.7,-e.r*0.7);ctx.lineTo(-e.r*0.3,0);ctx.lineTo(-e.r*0.7,e.r*0.7);ctx.closePath();ctx.fill();
  }else if(e.type==='fast'){
    ctx.moveTo(e.r*1.2,0);ctx.lineTo(-e.r*0.8,-e.r*0.6);ctx.lineTo(-e.r*0.8,e.r*0.6);ctx.closePath();ctx.fill();
  }else if(e.type==='sniper'){
    const sides=4;for(let i=0;i<sides;i++){const a=i/sides*TAU+PI/4;ctx.lineTo(Math.cos(a)*e.r,Math.sin(a)*e.r);}ctx.closePath();ctx.fill();
  }else if(e.type==='mole'){
    const sides=5;for(let i=0;i<sides;i++){const a=i/sides*TAU-PI/2;ctx.lineTo(Math.cos(a)*e.r,Math.sin(a)*e.r);}ctx.closePath();ctx.fill();
  }else if(e.type==='summoner'){
    const sides=6;for(let i=0;i<sides;i++){const a=i/sides*TAU;ctx.lineTo(Math.cos(a)*e.r,Math.sin(a)*e.r);}ctx.closePath();ctx.fill();
  }else if(e.type==='skeleton'){
    ctx.arc(0,0,e.r,0,TAU);ctx.fill();
  }else if(e.type==='tank'){
    ctx.rect(-e.r,-e.r,e.r*2,e.r*2);ctx.fill();
  }else if(e.type==='healer'){
    ctx.arc(0,0,e.r,0,TAU);ctx.fill();
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-e.r*0.5,0);ctx.lineTo(e.r*0.5,0);ctx.moveTo(0,-e.r*0.5);ctx.lineTo(0,e.r*0.5);ctx.stroke();
  }else if(e.type==='bomber'){
    const sides=3;for(let i=0;i<sides;i++){const a=i/sides*TAU-PI/2;ctx.lineTo(Math.cos(a)*e.r*1.2,Math.sin(a)*e.r*1.2);}ctx.closePath();ctx.fill();
  }else if(e.type==='teleporter'){
    ctx.arc(0,0,e.r,0,TAU);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,e.r*0.5,0,TAU);ctx.stroke();
  }else if(e.type==='laser'){
    ctx.moveTo(e.r,0);ctx.lineTo(0,-e.r);ctx.lineTo(-e.r,0);ctx.lineTo(0,e.r);ctx.closePath();ctx.fill();
  }else if(e.type==='splitter'){
    for(let i=0;i<8;i++){const a=i/8*TAU;const r=(i%2===0)?e.r:e.r*0.6;ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);}ctx.closePath();ctx.fill();
  }else if(e.type==='warden'){
    ctx.arc(0,0,e.r,0,TAU);ctx.fill();ctx.strokeStyle='#ffd000';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,e.r*0.7,0,PI);ctx.stroke();
  }
  // Night eyes. Measured, not assumed: merging the four concentric "lighter"
  // passes into fewer paths, or expressing alpha as rgba() stops instead of
  // globalAlpha writes, was benchmarked as a NET LOSS — a numeric globalAlpha
  // write is cheaper than building and re-parsing a colour string per enemy per
  // frame (4 string allocations + CSS parse vs 4 float stores). Left as is.
  if(isNight&&!flashing&&e.type!=='skeleton'){const ep=sin(e.pulse*3)*0.3;const eyeR=e.type==='boss'?e.r*0.16:(e.type==='miniboss'?e.r*0.14:e.r*0.18);const eyeSpread=e.type==='boss'?e.r*0.24:e.r*0.26;const eyeY=e.type==='boss'?0:-e.r*0.08;
    ctx.globalCompositeOperation='lighter';
    ctx.fillStyle='#ff0000';ctx.globalAlpha=0.45+ep*0.25;ctx.beginPath();ctx.arc(-eyeSpread,eyeY,eyeR*3.2,0,TAU);ctx.arc(eyeSpread,eyeY,eyeR*3.2,0,TAU);ctx.fill();
    ctx.fillStyle='#ff3333';ctx.globalAlpha=0.6+ep*0.25;ctx.beginPath();ctx.arc(-eyeSpread,eyeY,eyeR*1.8,0,TAU);ctx.arc(eyeSpread,eyeY,eyeR*1.8,0,TAU);ctx.fill();
    ctx.fillStyle='#fff';ctx.globalAlpha=0.85+ep*0.15;ctx.beginPath();ctx.arc(-eyeSpread,eyeY,eyeR*0.6,0,TAU);ctx.arc(eyeSpread,eyeY,eyeR*0.6,0,TAU);ctx.fill();
    ctx.fillStyle='#ff1a1a';ctx.globalAlpha=1;ctx.beginPath();ctx.arc(-eyeSpread,eyeY,eyeR,0,TAU);ctx.arc(eyeSpread,eyeY,eyeR,0,TAU);ctx.fill();
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';}
  ctx.restore();}

// Draw boss lasers — thick boss beams with glow, distinct from player tracers.
function drawBossLasers(){
  if(!bossLasers||!bossLasers.length)return;
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  for(const bl of bossLasers){
    if(!bl || !Array.isArray(bl.paths) || bl.paths.length===0)continue;
    const al=Math.max(0,Math.min(1,(Number.isFinite(bl.life)?bl.life:0)/(Number.isFinite(bl.maxLife)&&bl.maxLife>0?bl.maxLife:1)));
    const width=(bl.width||6)*zoom;
    if(bl.charging){
      ctx.globalAlpha=(0.22+0.28*Math.sin(gameTime*0.02))*al;
      ctx.setLineDash([12*zoom,8*zoom]);
      ctx.lineCap='round';
      for(const seg of bl.paths){
        const x1=w2sx(seg.x1),y1=w2sy(seg.y1),x2=w2sx(seg.x2),y2=w2sy(seg.y2);
        ctx.strokeStyle='rgba(255,255,255,0.16)';
        ctx.lineWidth=width*2.2;
        ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
        ctx.strokeStyle=bl.col;
        ctx.lineWidth=width;
        ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      }
      ctx.setLineDash(__npDashNone);
    } else {
      ctx.lineCap='round';
      for(const seg of bl.paths){
        const x1=w2sx(seg.x1),y1=w2sy(seg.y1),x2=w2sx(seg.x2),y2=w2sy(seg.y2);
        ctx.globalAlpha=al*0.22;
        ctx.strokeStyle=bl.col;
        ctx.lineWidth=width*2.6;
        ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
        ctx.globalAlpha=Math.min(1,al*1.05);
        ctx.lineWidth=width*0.95;
        ctx.stroke();
        ctx.globalAlpha=al*0.95;
        ctx.strokeStyle='#fff';
        ctx.lineWidth=Math.max(2,width*0.22);
        ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      }
    }
  }
  ctx.setLineDash(__npDashNone);
  ctx.globalAlpha=1;
  ctx.restore();
}

// Draw form-wipe overlay — laser sweep + glitch artifacts.
function drawFormWipe(){
  return; // Laser transition disabled
}

/**
 * Iris Transition (Circle Mask Effect)
 * Vẽ lên một canvas riêng (tcv) với z-index cực cao để che phủ cả HTML UI.
 */
function drawIrisTransition(progress) {
  if (!tx) return;
  tx.clearRect(0, 0, VW, VH);
  if (progress >= 1) return; 

  const duration = SceneManager.duration || 1200;
  const elapsed = progress * duration;
  const delay = 500; // Đợi 0.5s hình tròn nhỏ ở giữa

  let radius = 22; // Bán kính khởi đầu nhỏ
  
  if (elapsed > delay) {
    // animationT chạy từ 0 đến 1 sau khi hết delay
    const animationT = clamp((elapsed - delay) / (duration - delay), 0, 1);
    
    // Easing: Nhanh lúc đầu, chậm lại rõ rệt ở 90% cuối
    let ease;
    if (animationT < 0.9) {
      // Giai đoạn nở nhanh (từ 0% đến 90% thời gian)
      ease = (animationT / 0.9) * 0.88; 
    } else {
      // Giai đoạn chậm lại (10% thời gian cuối)
      const tEnd = (animationT - 0.9) / 0.1;
      ease = 0.88 + (1 - Math.pow(1 - tEnd, 3)) * 0.12;
    }

    const centerX = VW / 2;
    const centerY = VH / 2;
    const maxRadius = Math.sqrt(centerX * centerX + centerY * centerY) * 1.1;
    radius = 22 + ease * (maxRadius - 22);
  }

  const centerX = VW / 2;
  const centerY = VH / 2;

  tx.save();
  // 1. Phủ đen toàn bộ canvas transition
  tx.fillStyle = '#02010a';
  tx.globalCompositeOperation = 'source-over';
  tx.fillRect(0, 0, VW, VH);

  // 2. Vẽ vòng tròn trong suốt (đục lỗ) chính xác ở giữa
  tx.globalCompositeOperation = 'destination-out';
  tx.beginPath();
  tx.arc(centerX, centerY, radius, 0, TAU);
  tx.fill();
  tx.restore();
}


// Border-wall gradients, cached. A CanvasGradient's coordinates live in the user
// space in effect when it is PAINTED, so painting in a translated space lets one
// gradient object serve every frame and every border wall of the same edge and
// length. Before this, all four arena borders rebuilt a gradient plus three
// colour stops on every single frame (measured: 4 gradient objects/frame).
// Key resolution is half a pixel, which is below the visible threshold and
// regenerates as soon as the camera zoom changes the wall's screen length.
const wallGradCache=new Map();
const WALL_GRAD_LIMIT=24;
function borderWallGradient(w,ww,wh){
  const horizontal=w.edge==='left'||w.edge==='right';
  const len=Math.max(1,horizontal?ww:wh);
  const key=w.edge+'|'+(Math.round(len*2)/2);
  const hit=wallGradCache.get(key);
  if(hit)return hit;
  let g;
  if(w.edge==='top')g=ctx.createLinearGradient(0,0,0,len);
  else if(w.edge==='bottom')g=ctx.createLinearGradient(0,len,0,0);
  else if(w.edge==='left')g=ctx.createLinearGradient(0,0,len,0);
  else g=ctx.createLinearGradient(len,0,0,0);
  g.addColorStop(0,'rgba(31,182,201,.34)');g.addColorStop(.35,'rgba(18,11,38,.95)');g.addColorStop(1,'rgba(2,1,10,.98)');
  if(wallGradCache.size>=WALL_GRAD_LIMIT)wallGradCache.clear();
  wallGradCache.set(key,g);
  return g;
}
window.__npWallGradCacheSize=function(){return wallGradCache.size;};
// Walls are 4-borders + up to 35 obstacles and are ALWAYS on screen, so this is
// the single hottest op site in the frame: measured 23 path / 39 style / 17 draw
// ops per frame at 51 visible walls (≈40 % of the renderer's total).
//
// Two changes, both invisible on screen:
//  1. The per-call ctx.save()/restore() pair is gone. It existed to scope the
//     border branch's translate(); that branch now fills at absolute coordinates
//     with the vertical/horizontal gradient variants borderWallGradient() already
//     caches (the gradient is top->bottom and the old translate(0,0) was a no-op
//     offset, so the same cached object draws the same pixels).
//  2. The hi-GFX inner sheen fill is dropped when the wall is fully covered: the
//     sheen rect is inset by 4px on every side and the wall's own opaque fill
//     (alpha .94/.95 over the near-black background) already hides what a 8 %
//     overlay would change. It still runs where it is visible (>4px per side).
// Style writes are hoisted per crate/non-crate pair so each wall touches the
// context only for the properties it actually changes.
// Style-string constants: the wall pass used to rebuild the same literals for
// every visible wall every frame.
const __NP_WALL_BORDER_STROKE='rgba(31,182,201,.65)',__NP_WALL_OB_FILL='rgba(18,11,38,.95)',
  __NP_WALL_CRATE_FILL='rgba(12,28,48,.94)',__NP_WALL_OB_STROKE='rgba(140,111,214,.72)',
  __NP_WALL_CRATE_STROKE='rgba(90,214,255,.78)',__NP_WALL_OB_SHEEN='rgba(140,111,214,.08)',
  __NP_WALL_CRATE_SHEEN='rgba(90,214,255,.08)',__NP_WALL_CRATE_LINE='rgba(157,244,255,.25)',
  __NP_WALL_CRATE_X='rgba(255,255,255,.13)',__NP_WALL_OB_SLASH='rgba(31,182,201,.22)';
function drawWallRect(w,sx,sy,ww,wh){
  const hi=GFX>=2&&!lowQuality;
  const lw=Math.max(1.5,2*zoom);
  if(w.border){
    // The cached gradient is anchored at this wall's own origin, so the border must be
    // drawn translated to it: at absolute canvas coordinates the gradient samples outside
    // its own range and paints a flat end colour. The trailing negative translate is the
    // inverse op rather than a save()/restore() pair — same pixels, no stack push/pop.
    ctx.translate(sx,sy);
    ctx.fillStyle=borderWallGradient(w,ww,wh);ctx.fillRect(0,0,ww,wh);
    if(hi){ctx.shadowColor='#1fb6c9';ctx.shadowBlur=14*zoom;}
    ctx.strokeStyle=__NP_WALL_BORDER_STROKE;ctx.lineWidth=lw;ctx.strokeRect(1,1,ww-2,wh-2);
    ctx.translate(-sx,-sy);
    // Clearing the blur is NOT optional: the old restore() discarded it, and borders are
    // drawn before the interior walls, so an armed shadowBlur made the next obstacle's
    // body fill glow teal. shadowColor is left stale on purpose — a colour with blur 0 is
    // inert, and the interior path writes its own before arming one.
    if(hi){ctx.shadowBlur=0;}
    return;
  }
  ctx.fillStyle=w.crate?__NP_WALL_CRATE_FILL:__NP_WALL_OB_FILL;
  ctx.fillRect(sx,sy,ww,wh);
  if(hi){ctx.shadowColor=w.crate?'#5ad6ff':'#8c6fd6';ctx.shadowBlur=(w.crate?12:10)*zoom;}
  ctx.strokeStyle=w.crate?__NP_WALL_CRATE_STROKE:__NP_WALL_OB_STROKE;ctx.lineWidth=lw;ctx.strokeRect(sx+1,sy+1,ww-2,wh-2);
  if(hi){ctx.shadowBlur=0;if(ww>12&&wh>12){ctx.fillStyle=w.crate?__NP_WALL_CRATE_SHEEN:__NP_WALL_OB_SHEEN;ctx.fillRect(sx+4,sy+4,ww-8,wh-8);}}
  if(w.crate){
    ctx.strokeStyle=__NP_WALL_CRATE_LINE;ctx.lineWidth=1;const step=Math.max(14*zoom,18);
    ctx.beginPath();for(let x=sx+step;x<sx+ww;x+=step){ctx.moveTo(x,sy+4);ctx.lineTo(x,sy+wh-4);}for(let y=sy+step;y<sy+wh;y+=step){ctx.moveTo(sx+4,y);ctx.lineTo(sx+ww-4,y);}ctx.stroke();
    ctx.strokeStyle=__NP_WALL_CRATE_X;ctx.beginPath();ctx.moveTo(sx+4,sy+4);ctx.lineTo(sx+ww-4,sy+wh-4);ctx.moveTo(sx+ww-4,sy+4);ctx.lineTo(sx+4,sy+wh-4);ctx.stroke();
  }else{
    ctx.strokeStyle=__NP_WALL_OB_SLASH;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(sx+5,sy+wh-6);ctx.lineTo(sx+ww-6,sy+5);ctx.stroke();
  }
}
// The wall loop (57 visible walls/frame) handed each wall's four scaled edges to
// w2sx/w2sy. The scale/offset are already resolved per frame by __npViewRefresh,
// so the wall pass derives screen extents arithmetically instead of paying four
// function calls per wall.
function drawWalls(){
  for(let i=0;i<walls.length;i++){const w=walls[i];
    if(!vis(w.x+w.w/2,w.y+w.h/2,Math.max(w.w,w.h)))continue;
    const sx=w2sx(w.x),sy=w2sy(w.y);drawWallRect(w,sx,sy,w.w*zoom,w.h*zoom);}
}

function drawMathMatrixBullet(b, sx, sy, tx, ty, col) {
  ctx.save();
  ctx.translate(sx, sy);
  const angle = (b.trail && b.trail.length >= 2) ? Math.atan2(sy - ty, sx - tx) : Math.atan2(b.vy, b.vx);
  ctx.rotate(angle);
  
  // Outer glow for the "matrix" feel
  ctx.shadowBlur = 12 * zoom;
  ctx.shadowColor = col;
  
  // Drawing mathematical symbols/binary
  ctx.fillStyle = col;
  const fontSize = Math.round(14 * zoom);
  ctx.font = `bold ${fontSize}px monospace`;
  const chars = "01∑∫√πΩ";
  const char = chars[Math.floor((gameTime * 0.12) % chars.length)];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  // Main character
  ctx.fillText(char, 0, 0);
  
  // Internal highlight
  ctx.fillStyle = '#fff';
  ctx.globalAlpha = 0.8;
  ctx.fillText(char, 0, 0);

  // Digital trail
  ctx.globalAlpha = 0.4;
  ctx.fillRect(-18 * zoom, -1 * zoom, 18 * zoom, 2 * zoom);
  
  ctx.restore();
}

function render(){
  if(!ctx||!bgx)return;
  if(state==='menu'){
    ctx.clearRect(0,0,VW,VH);
    drawCursor();
    return;
  }
  const __shakeAmt=Math.min(camShake,14);const __prevShx=frameShakeX,__prevShy=frameShakeY;frameShakeX=screenShakeEnabled&&!reduceMotion?__shakeAmt*0.38*(Math.random()-0.5):0;frameShakeY=screenShakeEnabled&&!reduceMotion?__shakeAmt*0.38*(Math.random()-0.5):0;
  // Screen shake is regenerated here, mid-frame, after update() already ran.
  // Re-derive the transform if it actually moved, so render() draws with the
  // same coefficients the rest of the frame used.
  if(frameShakeX!==__prevShx||frameShakeY!==__prevShy)__npW2SDirty=true;
  ctx.clearRect(0,0,VW,VH);
  if(GFX>=2)ctx.fillStyle=bossActive||cutscene?'rgba(8,1,4,0.40)':'rgba(2,1,10,0.38)';else ctx.fillStyle=bossActive||cutscene?'#0a0104':'#02010a';
  ctx.fillRect(0,0,VW,VH);
  drawGrid();drawEnvDecor();
  ctx.strokeStyle='rgba(31,182,201,0.25)';ctx.lineWidth=3;ctx.strokeRect(w2sx(0),w2sy(0),WORLD*zoom,WORLD*zoom);

  drawWalls();

  // Draw hazard zones
  for(const h of hazards){if(!vis(h.x,h.y,h.r+20))continue;const sx=w2sx(h.x),sy=w2sy(h.y);
    const alpha=0.15+0.05*Math.sin(h.pulse);
    if(h.type==='meteor'){const t=clamp(1-(h.delay||0)/950,0,1);ctx.globalAlpha=0.18+0.25*t;ctx.strokeStyle='#ff7b00';ctx.lineWidth=(2+4*t)*zoom;ctx.setLineDash(__npDashMeteor);ctx.beginPath();ctx.arc(sx,sy,h.r*zoom*(0.85+0.2*sin(h.pulse*4)),0,TAU);ctx.stroke();ctx.setLineDash(__npDashNone);ctx.globalAlpha=0.18*t;ctx.fillStyle='#ff2b2b';ctx.beginPath();ctx.arc(sx,sy,h.r*zoom,0,TAU);ctx.fill();ctx.globalAlpha=1;continue;}
    ctx.globalAlpha=alpha;ctx.fillStyle=h.type==='fire'?'#ff4400':'#4488ff';ctx.beginPath();ctx.arc(sx,sy,h.r*zoom,0,TAU);ctx.fill();
    ctx.globalAlpha=alpha*2;ctx.strokeStyle=h.type==='fire'?'#ff7700':'#66aaff';ctx.lineWidth=2;ctx.stroke();ctx.globalAlpha=1;}

  // Draw pickups
  // PICKUP_COLORS / PICKUP_ICONS are constant lookups; building them inside the
  // loop allocated two objects per pickup per frame (120 objects/s at 5 pickups).
  // The text state is identical for every pickup, so it is set once per group
  // instead of once per item. Material colour/icon still depend on the drop's
  // material, so those stay per-pickup.
  let __npPickupSeen=false;
  for(const pk of pickups){if(!vis(pk.x,pk.y,20))continue;const sx=w2sx(pk.x),sy=w2sy(pk.y);
    const bob=Math.sin(pk.pulse)*4;
    const rare=pk.mat&&MATERIALS[pk.mat]&&MATERIALS[pk.mat].rarity==='rare';
    const col=pk.type==='material'?(rare?'#b06bff':'#9ff4ff'):(PICKUP_COLORS[pk.type]||'#fff');
    const icon=pk.type==='material'?(pk.mat&&MATERIALS[pk.mat]?MATERIALS[pk.mat].icon:'◆'):(PICKUP_ICONS[pk.type]||'?');
    if(!__npPickupSeen){__npPickupSeen=true;ctx.font='16px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';}
    glow(sx,sy+bob,col,16*zoom,0.5);
    ctx.fillStyle=col;ctx.fillText(icon,sx,sy+bob);}

  drawTurrets();
  ctx.globalCompositeOperation='lighter';
  for(const g of ghosts){const sx=w2sx(g.x),sy=w2sy(g.y);glow(sx,sy,g.col,(g.r+4)*zoom,(g.life/g.maxLife)*0.28);}
  for(const o of orbs){if(!vis(o.x,o.y,30))continue;const sx=w2sx(o.x),sy=w2sy(o.y);glow(sx,sy,'#1fb6c9',7*zoom,0.8);
    // Always draw a solid orb core so XP is NEVER invisible (fixes XP vanishing at XHIGH/glow modes).
    ctx.fillStyle='#9ff4ff';ctx.beginPath();ctx.arc(sx,sy,2.4*zoom,0,TAU);ctx.fill();
    ctx.fillStyle='#1fb6c9';ctx.fillRect(sx-1,sy-1,2,2);}
  for(const p of particles){if(!vis(p.x,p.y,20))continue;const sx=w2sx(p.x),sy=w2sy(p.y);const al=p.life/p.maxLife;
    if(glowOn()){if(p.spark&&GFX>=2){ctx.globalAlpha=al*0.9;ctx.fillStyle='#fff';ctx.fillRect(sx-0.5,sy-0.5,1+p.r*0.5,1+p.r*0.5);ctx.globalAlpha=al*0.5;ctx.fillStyle=p.color;ctx.fillRect(sx-p.r*0.7,sy-p.r*0.7,p.r*1.4,p.r*1.4);}
      else glow(sx,sy,p.color,(p.r+4)*zoom,al*0.85);}
    else{ctx.globalAlpha=al;ctx.fillStyle=p.color;ctx.fillRect(sx-1,sy-1,3,3);ctx.globalAlpha=1;}}
  for(const s of shocks){const sx=w2sx(s.x),sy=w2sy(s.y);const a=s.life/s.maxLife * 0.55;ctx.globalAlpha=a;ctx.strokeStyle=s.color;ctx.lineWidth=(3+5*a)*zoom;ctx.beginPath();ctx.arc(sx,sy,s.r*zoom,0,TAU);ctx.stroke();ctx.globalAlpha=1;}
  for(const t of tracers){if(!t.col&&Math.floor(t.life/90)%2===0)continue;const sx=w2sx(t.x1),sy=w2sy(t.y1);ctx.strokeStyle=t.col||'rgba(255,40,40,0.7)';ctx.lineWidth=(t.width||2)*zoom;ctx.globalAlpha=clamp(t.life/(t.maxLife||t.life||1),0.15,1);ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(sx+Math.cos(t.a)*t.len*zoom,sy+Math.sin(t.a)*t.len*zoom);ctx.stroke();ctx.globalAlpha=1;}

  if (plasmaTargeting && player) {
    const reso = plasmaResonance();
    const areaMul = (player.plasmaAreaMul || 1) * (1 + (player.range - 1) * 0.4);
    const halfArc = (0.32 + reso * 0.12) * areaMul;
    const len = 900 * areaMul;
    const sx = w2sx(player.x), sy = w2sy(player.y);
    const r = len * zoom;
    const startAng = player.angle - halfArc;
    const endAng = player.angle + halfArc;
    // Enclosing composite here is 'source-over' (set just above), so the pair is
    // replaced by explicit restores of the three properties it scoped.
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.35 + 0.15 * Math.sin(gameTime * 0.015);
    ctx.fillStyle = `rgba(0, 255, 255, ${pulse * 0.4})`;
    ctx.strokeStyle = `rgba(0, 255, 255, ${pulse * 0.8})`;
    ctx.lineWidth = 4 * zoom;
    ctx.shadowColor = '#00ffff';
    ctx.shadowBlur = 15 * zoom;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.arc(sx, sy, r, startAng, endAng);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur=0;ctx.shadowColor='rgba(0,0,0,0)';
  }
  ctx.globalCompositeOperation='source-over';
  for(const e of enemies){if(e.dead||!vis(e.x,e.y,90))continue;const sx=w2sx(e.x),sy=w2sy(e.y);
    if(e.dive&&e.under){ctx.fillStyle='rgba(120,80,40,0.4)';ctx.beginPath();ctx.ellipse(sx,sy,e.r*zoom,e.r*0.5*zoom,0,0,TAU);ctx.fill();
      // Explicit width: this outline used to inherit whatever the previous scope left
      // behind, and the plasma-targeting preview above now leaves 4*zoom there.
      ctx.strokeStyle='rgba(155,107,58,0.5)';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(sx,sy,(e.r+4)*zoom,(e.r*0.5+3)*zoom,0,0,TAU);ctx.stroke();continue;}
    // Glow is drawn for enemies INSIDE the viewport only, while the shape below
    // is drawn with a 90 px margin — the two visibility balls are different, so
    // the narrower test stays. (Dropping it as "redundant" cost +3.6 blits and
    // 14 extra glow-cache canvases per measured pass; the canvas-ops gate caught
    // it. vis() itself is already a cached-bounds compare.)
    const gc=e.type==='boss'?(e.col||'#ff2b2b'):(e.type==='miniboss'?'#ff5500':e.col);const pulseR=(e.r+(e.type==='boss'?26:(e.type==='miniboss'?18:8))+Math.sin(e.pulse)*2)*zoom;
    if(vis(e.x,e.y,0)){
      glow(sx,sy,gc,pulseR,e.type==='boss'?0.5:(e.type==='miniboss'?0.45:0.34));
      if(isNight&&e.type!=='skeleton'){glow(sx,sy,'#ff1a1a',(e.r+4+sin(e.pulse*3)*3)*zoom,0.18+sin(e.pulse*2)*0.08);}if(e.poison>0)glow(sx,sy,'#7bd13a',(e.r+6)*zoom,0.4);if(e.bleed>0)glow(sx,sy,'#ff2b2b',(e.r+5)*zoom,0.3);
      if(e.elite)glow(sx,sy,'#ffd000',(e.r+10)*zoom,0.3);if(e.guard>0)glow(sx,sy,'#5a8cff',(e.r+16)*zoom,0.36);if(e.timeFreeze>0)glow(sx,sy,'#8dfcff',(e.r+18)*zoom,0.48);}
    ctx.strokeStyle=gc;ctx.globalAlpha=0.5;ctx.lineWidth=2;ctx.beginPath();ctx.arc(sx,sy,(e.r+3+Math.sin(e.pulse)*1.5)*zoom,0,TAU);ctx.stroke();ctx.globalAlpha=1;
    drawEnemyShape(e,sx,sy);
    if(e.type!=='boss'&&e.hp<e.maxHp){const w=e.r*2*zoom;ctx.fillStyle='rgba(0,0,0,0.6)';ctx.fillRect(sx-w/2,sy-(e.r+9)*zoom,w,4);ctx.fillStyle=e.poison>0?'#7bd13a':(e.bleed>0?'#ff2b2b':'#16c98a');ctx.fillRect(sx-w/2,sy-(e.r+9)*zoom,w*(e.hp/e.maxHp),4);}}

  ctx.globalCompositeOperation='lighter';
  // Boss lasers (drawn with lighter composition; thick beam + glow + core)
  drawBossLasers();
  for(const b of bullets){if(!vis(b.x,b.y,20))continue;
    const sx=w2sx(b.x),sy=w2sy(b.y);
    let col=b.col||'#1fb6c9';
    if(player&&player.ultimates&&b.source==='gun'&&player.ultimates.multishot)col='#c080ff'; 
    if(player&&player.ultimates&&b.source==='rail'&&player.ultimates.pierce)col='#8dfcff'; 
    if(player&&player.ultimates&&b.source==='rocket'&&player.ultimates.bounce)col='#ffcc44'; 

    // Render trail as a unified continuous path
    // The save()/restore() pair here existed only to scope
    // globalCompositeOperation='screen'. The enclosing value is not arbitrary —
    // render() sets 'lighter' immediately before this loop and nothing inside it
    // changes it again — so the trail restores that constant directly. One less
    // save/restore per bullet-with-trail per frame; the composite, the path, the
    // stroke style and the call order are unchanged.
    if(b.trail && b.trail.length > 0){
      ctx.globalCompositeOperation='screen';
      ctx.beginPath();
      ctx.moveTo(w2sx(b.trail[0].x), w2sy(b.trail[0].y));
      for(let ti=1; ti<b.trail.length; ti++){
        ctx.lineTo(w2sx(b.trail[ti].x), w2sy(b.trail[ti].y));
      }
      // Nối trực tiếp đến vị trí hiện tại của đầu đạn
      ctx.lineTo(sx, sy);
      
      ctx.strokeStyle=col+'77';
      ctx.lineWidth=Math.max(1, (b.explosive?4:2.5)*zoom);
      ctx.lineCap='round';
      ctx.lineJoin='round';
      ctx.stroke();
      ctx.globalCompositeOperation='lighter';
    }

    // Render Bullet Head
    if(b.source==='matrix'){
      // Matrix bullet có logic vẽ riêng
      drawMathMatrixBullet(b, sx, sy, b.trail.length > 0 ? w2sx(b.trail[b.trail.length-1].x) : sx, b.trail.length > 0 ? w2sy(b.trail[b.trail.length-1].y) : sy, col);
    } else {
      // Glow and core for standard bullets
      glow(sx, sy, col, (b.explosive?12:8)*zoom, 0.55);
      ctx.fillStyle='#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy, (b.explosive?3.5:2)*zoom, 0, TAU);
      ctx.fill();
    }
  }
  // Same scoping as the bullet trail above: the enclosing composite is 'lighter'
  // already (set for the bullet/laser pass), so the pair is replaced by an
  // explicit alpha restore. The slash path is three strokes over ONE path, so the
  // path state (not the context) is what carries between them.
  for(const s of slashes){const sx=w2sx(s.x),sy=w2sy(s.y);const lifeRatio=clamp(s.life/Math.max(1,s.maxLife),0,1);const t=Math.pow(lifeRatio,1.8);
    ctx.globalAlpha=t*0.26;
    ctx.strokeStyle='#16c98a';
    ctx.lineWidth=(10+12*t)*zoom;
    ctx.lineCap='round';
    ctx.beginPath();if(s.full)ctx.arc(sx,sy,s.reach*0.85*zoom,0,TAU);else ctx.arc(sx,sy,s.reach*0.85*zoom,s.angle-s.arc/2,s.angle+s.arc/2);ctx.stroke();
    ctx.globalAlpha=t*0.78;
    ctx.lineWidth=(4+6*t)*zoom;
    ctx.stroke();
    ctx.globalAlpha=t;
    ctx.lineWidth=Math.max(2,2.2*zoom);
    ctx.strokeStyle='#fff';
    ctx.stroke();
    ctx.globalAlpha=1;}
  ctx.globalCompositeOperation='source-over';
  // The trail and slash passes paint with `round` caps/joins; a removed save()/restore()
  // pair used to discard that. One reset here (not one per projectile) covers both, and
  // it matters because the PLAYER hull polygon below strokes a closed path with no cap of
  // its own — inside a save() that captures the leaked value, so its restore could not
  // undo it.
  ctx.lineCap='butt';ctx.lineJoin='miter';

  if(state!=='dead'){const flick=player.iframe>0&&Math.floor(player.iframe/3)%2===0&&player.skills[2].active<=0;
    if(!flick){const bobY=Math.sin(player.bob)*1.5;const sx=w2sx(player.x),sy=w2sy(player.y)+bobY*zoom;
      const pc=player.skills[2].active>0?'#16c98a':(player.skills[0].active>0?'#8c6fd6':'#16c98a');
      glow(sx,sy,pc,(player.skills[0].active>0?32:22)*zoom,0.45);
      // Orbital shields visual
      if(player.orbitalShields>0&&player.skills[3]&&player.skills[3].active>0){
        for(let oi=0;oi<player.orbitalShields;oi++){
          const oa=(player.orbitalAngle||0)+oi/player.orbitalShields*TAU;
          const osx=cos(oa)*55*zoom,osy=sin(oa)*55*zoom;
          glow(sx+osx,sy+osy,'#b06bff',14*zoom,0.7);
          ctx.fillStyle='#d4aaff';ctx.beginPath();ctx.arc(sx+osx,sy+osy,6*zoom,0,TAU);ctx.fill();
          ctx.strokeStyle='#b06bff';ctx.lineWidth=2*zoom;ctx.stroke();
        }
      }
      // Shield visual
      if(player.shield>0){ctx.globalAlpha=0.2+0.1*Math.sin(gameTime*0.003);ctx.strokeStyle='#5a8cff';ctx.lineWidth=3*zoom;ctx.beginPath();ctx.arc(sx,sy,(player.r+6)*zoom,0,TAU);ctx.stroke();ctx.globalAlpha=1;}
      // Speed buff visual
      if(player.speedBuff>0){ctx.globalAlpha=0.3;ctx.strokeStyle='#ffd000';ctx.lineWidth=2*zoom;ctx.setLineDash(__npDashSpeed);ctx.beginPath();ctx.arc(sx,sy,(player.r+10)*zoom,0,TAU);ctx.stroke();ctx.setLineDash(__npDashNone);ctx.globalAlpha=1;}
      // Damage buff visual
      if(player.dmgBuff>0){ctx.globalAlpha=0.3;ctx.strokeStyle='#ff7b00';ctx.lineWidth=2*zoom;ctx.beginPath();ctx.arc(sx,sy,(player.r+8)*zoom,0,TAU);ctx.stroke();ctx.globalAlpha=1;}
      ctx.save();ctx.translate(sx,sy);ctx.scale(zoom,zoom);ctx.rotate(player.angle);
      const tf=player.thrust>0?player.thrust:0.3;ctx.globalAlpha=0.7;ctx.fillStyle='#ffae3a';ctx.beginPath();
      ctx.moveTo(-8,-5);ctx.lineTo(-14-tf*14,0);ctx.lineTo(-8,5);ctx.closePath();ctx.fill();
      ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(-8,-2.5);ctx.lineTo(-11-tf*8,0);ctx.lineTo(-8,2.5);ctx.closePath();ctx.fill();ctx.globalAlpha=1;
      ctx.fillStyle='#0e8a6a';ctx.beginPath();ctx.moveTo(2,-7);ctx.lineTo(-8,-14);ctx.lineTo(-10,-6);ctx.closePath();ctx.fill();
      ctx.beginPath();ctx.moveTo(2,7);ctx.lineTo(-8,14);ctx.lineTo(-10,6);ctx.closePath();ctx.fill();
      if(player.weapon==='sword'&&player.swingAnim>0){ctx.globalAlpha=player.swingAnim*0.85;ctx.strokeStyle='#16c98a';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,32,-0.9,0.9);ctx.stroke();ctx.globalAlpha=1;}
      ctx.fillStyle=player.dmgFlash>0?'#fff':pc;ctx.beginPath();ctx.moveTo(18,0);ctx.lineTo(-10,-11);ctx.lineTo(-5,0);ctx.lineTo(-10,11);ctx.closePath();ctx.fill();
      ctx.strokeStyle='rgba(255,255,255,0.6)';ctx.lineWidth=1.5;ctx.stroke();
      const wCol=player.weapon==='gun'?'#1fb6c9':(player.weapon==='rocket'?'#ff7b00':(player.weapon==='rail'?'#8dfcff':'#16c98a'));
      ctx.fillStyle=wCol;ctx.fillRect(10,-2,12,4);
      if(player.weapon==='rocket'){ctx.fillStyle='#ff4400';ctx.beginPath();ctx.moveTo(22,0);ctx.lineTo(16,-4);ctx.lineTo(16,4);ctx.closePath();ctx.fill();}else if(player.weapon==='rail'){ctx.strokeStyle='#8dfcff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(8,-5);ctx.lineTo(24,-5);ctx.moveTo(8,5);ctx.lineTo(24,5);ctx.stroke();}
      ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(2,0,3.8,0,TAU);ctx.fill();ctx.fillStyle='#3aa0ff';ctx.beginPath();ctx.arc(2,0,2,0,TAU);ctx.fill();
      ctx.restore();}}

  if (window.__advUFOState) {
    const sx = w2sx(window.__advUFOState.x), sy = w2sy(window.__advUFOState.y);
    ctx.save();
    if (window.__advUFOState.phase === 'beaming' || window.__advUFOState.phase === 'approaching') {
      ctx.fillStyle = 'rgba(140, 255, 200, 0.35)';
      ctx.beginPath();
      ctx.moveTo(sx - 22*zoom, sy); ctx.lineTo(sx + 22*zoom, sy);
      ctx.lineTo(w2sx(player.x + 35), w2sy(player.y + 80)); ctx.lineTo(w2sx(player.x - 35), w2sy(player.y + 80));
      ctx.closePath(); ctx.fill();
    }
    ctx.translate(sx, sy); ctx.scale(zoom, zoom);
    ctx.fillStyle = '#2a1a4a'; ctx.beginPath(); ctx.ellipse(0, -10, 35, 18, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#9ff4ff'; ctx.beginPath(); ctx.ellipse(0, -15, 22, 12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4a2a7a'; ctx.beginPath(); ctx.ellipse(0, 0, 60, 16, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#16c98a'; ctx.lineWidth = 3; ctx.stroke();
    for (let k = -40; k <= 40; k += 20) {
      ctx.fillStyle = (Math.floor(gameTime/150) + k)%2 === 0 ? '#16c98a' : '#ffd000';
      ctx.beginPath(); ctx.arc(k, 3, 4, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // Draw ebullets right after player on the absolute highest layer!
  for(const b of ebullets){if(!vis(b.x,b.y,20))continue;const sx=w2sx(b.x),sy=w2sy(b.y);glow(sx,sy,b.col,12*zoom,1.0);ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(sx,sy,3*zoom,0,TAU);ctx.fill();ctx.strokeStyle=b.col;ctx.lineWidth=2*zoom;ctx.stroke();}

  for(const f of floaters){if(!vis(f.x,f.y,40))continue;const sx=w2sx(f.x),sy=w2sy(f.y);const ft=f.life/f.maxLife;
    const fscale=ft>0.8?1+(1-ft)*5:1;
    ctx.globalAlpha=clamp(ft,0,1);ctx.save();ctx.translate(sx,sy);ctx.scale(fscale,fscale);
    ctx.fillStyle=f.color;ctx.font=(f.big?'bold 18px ':'bold 14px ')+'sans-serif';ctx.fillText(f.txt,-6,0);
    if(f.big&&ft>0.7){ctx.strokeStyle='rgba(0,0,0,0.4)';ctx.lineWidth=2;ctx.strokeText(f.txt,-6,0);}
    ctx.restore();ctx.globalAlpha=1;}

  // Fog effect
  if(GFX>=1){if(weather==='fog'){ctx.fillStyle='rgba(80,90,120,0.15)';ctx.fillRect(0,0,VW,VH);}else if(weather==='blizzard'){ctx.fillStyle='rgba(220,245,255,0.18)';ctx.fillRect(0,0,VW,VH);}else if(weather==='snow'){ctx.fillStyle='rgba(210,235,255,0.07)';ctx.fillRect(0,0,VW,VH);}else if(weather==='acidrain'){ctx.fillStyle='rgba(80,255,70,0.06)';ctx.fillRect(0,0,VW,VH);}else if(weather==='thunderstorm'||weather==='storm'){ctx.fillStyle='rgba(40,60,130,0.07)';ctx.fillRect(0,0,VW,VH);}}if(lightningFlash>0){ctx.fillStyle=`rgba(220,245,255,${lightningFlash*0.22})`;ctx.fillRect(0,0,VW,VH);}

  if(GFX>=2&&vignette)ctx.drawImage(vignette,0,0);
  if(player&&player.ult==='blackhole'&&player.skills[1]&&player.skills[1].t>player.skills[1].cd-1500){let nc=player._novaCenter;if(!nc){nc=__npNovaScratch;nc.x=player.x;nc.y=player.y;}const nsx=w2sx(nc.x),nsy=w2sy(nc.y),al=(player.skills[1].t-(player.skills[1].cd-1500))/1500;glow(nsx,nsy,'#b06bff',40*zoom,al);ctx.fillStyle='rgba(10,0,25,'+al+')';ctx.beginPath();ctx.arc(nsx,nsy,28*zoom,0,TAU);ctx.fill();ctx.strokeStyle='#b06bff';ctx.lineWidth=3*zoom;ctx.beginPath();ctx.arc(nsx,nsy,(28+Math.sin(gameTime*0.02)*6)*zoom,0,TAU);ctx.stroke();}

  if(player&&player.dmgFlash>0){ctx.fillStyle=`rgba(200,0,60,${player.dmgFlash/12*0.25})`;ctx.fillRect(0,0,VW,VH);}
  if(bossActive){const p=(Math.sin(gameTime*0.005)*0.5+0.5)*0.18;ctx.fillStyle=`rgba(255,20,20,${p})`;ctx.fillRect(0,0,VW,18);ctx.fillRect(0,VH-18,VW,18);}
  if(cutscene){const a=clamp(1-cutscene.t/2000,0,1);ctx.fillStyle=`rgba(255,255,255,${0.15+0.25*Math.sin(cutscene.t*0.04)})`;ctx.fillRect(0,0,VW,VH);
    ctx.fillStyle='#000';ctx.fillRect(0,0,VW,VH*0.12*a);ctx.fillRect(0,VH-VH*0.12*a,VW,VH*0.12*a);
    ctx.fillStyle='#ff7b00';ctx.font='900 38px sans-serif';ctx.textAlign='center';ctx.globalAlpha=a;
    ctx.fillText('BOSS DESTROYED',VW/2,VH*0.5);
    ctx.font='600 16px sans-serif';ctx.fillStyle='#ffd000';ctx.fillText('+500 SCORE  ·  +GOLD  ·  SUPER UPGRADE',VW/2,VH*0.5+40);
    ctx.globalAlpha=1;ctx.textAlign='left';}

  // Auto-fire target indicator
  if(autoFire&&state==='playing'){const aft=nearestEnemy(player.x,player.y,null);if(aft&&!(aft.dive&&aft.under)){const asx=w2sx(aft.x),asy=w2sy(aft.y);
    const at=gameTime*0.006;const apulse=0.8+sin(at*2.2)*0.2;const ar=(aft.r+6+sin(at*3)*4)*zoom*apulse;
    ctx.save();ctx.translate(asx,asy);ctx.rotate(at);
    ctx.strokeStyle='#1fb6c9';ctx.lineWidth=1.5*zoom;ctx.globalAlpha=0.5+sin(at*2)*0.2;
    ctx.beginPath();ctx.arc(0,0,ar,0,PI*0.4);ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,ar,PI*0.6,PI);ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,ar,PI*1.2,PI*1.6);ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,ar,PI*1.8,TAU*0.95);ctx.stroke();
    ctx.rotate(-at*2);ctx.globalAlpha=0.35+sin(at*3)*0.15;const ar2=ar*0.7;
    ctx.beginPath();ctx.arc(0,0,ar2,0,PI*0.5);ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,ar2,PI,PI*1.5);ctx.stroke();
    ctx.globalAlpha=1;ctx.restore();}}

  // Low health warning
  if(player && player.hp < player.maxHp * 0.35 && state === 'playing') {
    const intensity = 1 - (player.hp / (player.maxHp * 0.35));
    const pulse = 0.5 + 0.5 * Math.sin(gameTime * 0.012);
    ctx.save();
    // The low-health vignette rebuilt a full-viewport radial gradient every
    // frame. Its geometry is constant (centre + radius depend only on VW/VH),
    // only the three stop alphas drift, and they drift slowly: the pulse has a
    // ~0.9 s period. So the gradient is cached under quantised stop alphas
    // (1/64 ≈ 0.016, below the visible threshold) and rebuilt only when the
    // key changes.
    const a1 = Math.round(0.08 * intensity * pulse * 64);
    const a2 = Math.round(0.24 * intensity * 64);
    const a3 = Math.round(0.38 * intensity * 64);
    const key = VW + 'x' + VH + '|' + a1 + ',' + a2 + ',' + a3;
    let g = (key === __npLowHpKey && __npLowHpGrad) ? __npLowHpGrad : null;
    if (!g) {
      g = ctx.createRadialGradient(VW/2, VH/2, 0, VW/2, VH/2, Math.max(VW, VH) * 0.9);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.55, `rgba(80,0,0,${a1 / 64})`);
      g.addColorStop(0.78, `rgba(35,0,0,${a2 / 64})`);
      g.addColorStop(1, `rgba(0,0,0,${a3 / 64})`);
      __npLowHpGrad = g; __npLowHpKey = key;
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VW, VH);
    ctx.restore();
    if(Math.random() < 0.08 * intensity) shake(2);
  }

  drawMinimap();
  drawOffscreenArrows();
  drawScreenFlash();
  // Draw form-wipe effect on TOP of everything (fullscreen).
  drawFormWipe();
  drawCursor();
  
  // DPS meter — the element is resolved once (it used to be queried every
  // frame that the DPS value changed, i.e. several times per second).
  if(!window._cachedDpsVal)window._cachedDpsVal=-1;
  const dps=Math.round(calcDPS());
  if(dps!==window._cachedDpsVal){
    window._cachedDpsVal=dps;
    if(__npDpsMeterEl)__npDpsMeterEl.textContent=dps>0?'DPS: '+dps:'';
  }

  // Kill counter — same treatment; also skip the classList write when the
  // visibility did not change (it only flips at kill #0 -> #1).
  if(!window._cachedKillsVal)window._cachedKillsVal=-1;
  if(stats&&stats.kills!==window._cachedKillsVal){
    window._cachedKillsVal=stats.kills;
    if(__npKillCounterEl&&__npKillCountEl){
      const show=stats.kills>0;
      if(__npKillCounterShown!==show){__npKillCounterEl.classList.toggle('show',show);__npKillCounterShown=show;}
      if(__npKillCountEl.textContent!==String(stats.kills))__npKillCountEl.textContent=stats.kills;
    }
  }
}

