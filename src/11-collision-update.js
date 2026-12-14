const NEAREST_ENEMY_RADIUS=1200;
// Enemy separation and nearest-target scans consume each query synchronously and
// never nest another query of the same kind; reuse their output arrays instead of
// allocating one candidate list per enemy/projectile/frame.
const __npEnemySeparationNeighbors=[];
const __npNearestEnemyNeighbors=[];
const __npAutoTargetNeighbors=[];
// Dedicated buffers for update loops that CONSUME a query result while issuing
// further queries (killEnemy chains, rocket blasts, damagePlayer's thorns/aegis
// scans). The shared query pool rotates one slot per query — sequential queries
// inside such a loop can wrap onto the buffer the loop is iterating — so these
// loops must never draw from the pool. Each site issues at most one query per
// frame, so one array per site cannot alias with itself.
const __npOrbitalNeighbors=[],__npDashNeighbors=[],__npRushNeighbors=[],__npLaserNeighbors=[];
const __npHazardNeighbors=[],__npBulletNeighbors=[],__npBlackholeNeighbors=[],__npThornNeighbors=[],__npAegisNeighbors=[];
function startSmoothPushOut(){
  const r=player.r;let insideWall=wallContainingPoint(player.x,player.y);
  if(!insideWall)return;
  const cx=clamp(player.x,insideWall.x,insideWall.x+insideWall.w);
  const cy=clamp(player.y,insideWall.y,insideWall.y+insideWall.h);
  const dx=player.x-cx,dy=player.y-cy;const d=Math.sqrt(dx*dx+dy*dy)||0.001;
  let tx,ty;
  if(d<1e-3){
    const ld=player.x-insideWall.x,rd=(insideWall.x+insideWall.w)-player.x,td=player.y-insideWall.y,bd=(insideWall.y+insideWall.h)-player.y;
    const m=Math.min(ld,rd,td,bd);
    if(m===ld){tx=insideWall.x-r-2;ty=player.y;}else if(m===rd){tx=insideWall.x+insideWall.w+r+2;ty=player.y;}else if(m===td){tx=player.x;ty=insideWall.y-r-2;}else{tx=player.x;ty=insideWall.y+insideWall.h+r+2;}
  }else{tx=player.x+(dx/d)*(r-d+2);ty=player.y+(dy/d)*(r-d+2);}
  tx=clamp(tx,10,WORLD-10);ty=clamp(ty,10,WORLD-10);
  player._pushOutFrom={x:player.x,y:player.y};player._pushOutTo={x:tx,y:ty};player._pushOutT=160;player._pushOutMax=160;
  burst(player.x,player.y,'#1fb6c9',10,4,18);ring(player.x,player.y,'#1fb6c9',6,28,12);
}
function playerInWall(){return !!wallContainingPoint(player.x,player.y);}
function nearestEnemy(x,y,exclude,radius=NEAREST_ENEMY_RADIUS){let best=null,bd=radius*radius;const nearby=gridQuery(x,y,radius,__npNearestEnemyNeighbors);for(const e of nearby){if(!e||e.dead||e.hp<=0||(e.dive&&e.under))continue;if(exclude&&exclude.has&&exclude.has(e))continue;if(exclude&&exclude.includes&&exclude.includes(e))continue;const d=dist2(x,y,e.x,e.y);if(d<bd){bd=d;best=e;}}nearby.length=0;return best;}
function autoFireTarget(x,y){
  if(autoTargetMode==='nearest')return nearestEnemy(x,y,null);
  let best=null,nearest=null,bd=NEAREST_ENEMY_RADIUS*NEAREST_ENEMY_RADIUS,nd=bd;
  const nearby=gridQuery(x,y,NEAREST_ENEMY_RADIUS,__npAutoTargetNeighbors);
  for(const e of nearby){
    if(!e||e.dead||e.hp<=0||(e.dive&&e.under))continue;
    const d=dist2(x,y,e.x,e.y);
    if(d<nd){nd=d;nearest=e;}
    const eligible=autoTargetMode==='boss'?e.type==='boss':(e.type!=='boss'&&(e.elite||e.type==='miniboss'));
    if(eligible&&d<bd){bd=d;best=e;}
  }
  nearby.length=0;
  // Priority is a preference, not a filter: keep auto-fire useful when no match exists.
  return best||nearest;
}
// Same test as vis(), kept as the entity-shaped wrapper callers use. It used to
// re-derive cam/zoom/VW/VH on every call — up to six divisions per call and
// ~40 calls per frame in a crowded wave — while vis() reads the per-frame
// cached bounds (see __npViewRefresh). The expressions are algebraically
// identical, so the result is bit-for-bit the same.
// Movement afterimage: pooled ghost record (see freeGhost for the double-release
// guard). Spawned from the per-frame movement branch and from QA tests.
function spawnPlayerGhost(col){const g=getGhost();g.x=player.x;g.y=player.y;g.r=player.r;g.life=10;g.maxLife=10;g.angle=player.angle;g.col=col;ghosts.push(g);return g;}

function isOnScreen(e,margin=320){return vis(e.x,e.y,margin);}

function segHit(ax,ay,bx,by,rr,cx,cy,cr){const R=rr+cr;const dx=bx-ax,dy=by-ay;const fx=ax-cx,fy=ay-cy;
  const a=dx*dx+dy*dy;if(a<1e-6)return (fx*fx+fy*fy)<=R*R;
  let t=-(fx*dx+fy*dy)/a;t=clamp(t,0,1);const px=ax+dx*t,py=ay+dy*t;return dist2(px,py,cx,cy)<=R*R;}

function startUFOEvacuation(){
  if(!player)return; // defensive: player must exist
  bossActive=false;(document.getElementById('bossBar')||__npNullEl).classList.remove('show');
  enemies.forEach(e=>{e.dead=true;e.hp=0;});enemies.length=0;enemyListVersion++;releaseBullets(bullets);bullets.length=0;releaseEBullets(ebullets);ebullets.length=0;
  // update() returns early for the whole evacuation, so the normal end-of-frame
  // rebuild never runs: without this the grid keeps every cleared enemy alive to
  // queries until the next non-UFO frame.
  clearGrid();
  if(bossLasers)bossLasers.length=0; // clear boss lasers so they don't persist during evacuation
  player.iframe=9999;player.speed=0;
  window.__advUFOState={x:player.x,y:player.y-600,t:0,phase:'approaching'};
  SFX.boss();showBanner('UFO RESCUE INCOMING!','#16c98a');
}

function update(dt){
  if (window.__cgIsAdPlaying || window.__cgAdPending) return;
  if(!player)return; // defensive null guard — no player means nothing to update
  if (window.__advUFOState) {
    window.__advUFOState.t += dt * 16.67;
    if (window.__advUFOState.phase === 'approaching') {
      window.__advUFOState.y = lerp(window.__advUFOState.y, player.y - 180, 0.05);
      if (Math.abs(window.__advUFOState.y - (player.y - 180)) < 10) { window.__advUFOState.phase = 'beaming'; window.__advUFOState.t = 0; SFX.rail(); }
    } else if (window.__advUFOState.phase === 'beaming') {
      player.y = lerp(player.y, window.__advUFOState.y, 0.04);
      player.r = Math.max(2, player.r * 0.98);
      if (Math.abs(player.y - window.__advUFOState.y) < 20) { window.__advUFOState.phase = 'evacuating'; window.__advUFOState.t = 0; SFX.boss(); }
    } else if (window.__advUFOState.phase === 'evacuating') {
      window.__advUFOState.y -= dt * 15;
      if (window.__advUFOState.t > 2500) {
        window.__advUFOState = null;
        winAdventureMode();
      }
    }
    cam.x = lerp(cam.x, player.x, 0.1); cam.y = lerp(cam.y, player.y - 100, 0.1);
    return;
  }
  capPlayerStats();
  // Tick boss lasers (damage + lifetime). Runs always — visuals & damage.
  if(bossLasers){
    for(let i=bossLasers.length-1;i>=0;i--){
      const bl=bossLasers[i];
      if(!bl || !Array.isArray(bl.paths) || bl.paths.length===0){bossLasers.splice(i,1);continue;}
      bl.life=(Number.isFinite(bl.life)?bl.life:0)-dt*16.67;
      if(bl.life<=0){bossLasers.splice(i,1);continue;}
      // Player damage check (skip telegraph/charging beams).
      if(player&&player.iframe<=0&&bl.beamDmg&&!bl.charging&&!bl._hit){
        const beamR=(bl.width||8)*0.5+player.r+4;
        for(const seg of bl.paths){
          if(segHit(seg.x1,seg.y1,seg.x2,seg.y2,(bl.width||8)*0.5,player.x,player.y,beamR)){
            damagePlayer((bl.e?bl.e.dmg:30)*bl.beamDmg,'beam');
            bl._hit=true;
            break;
          }
        }
      }
    }
  }
  if(cutscene){updateCutscene(dt);return;}
  sfxPerFrame=0;
  const tf=player.skills[0];
  // The slow-motion vignette only changes when Time Fracture starts/ends; the
  // old unconditional toggle() ran a classList write on every single frame.
  if(_slowVignette){const wantSlow=tf.active>0;__npSetSlowVignette(wantSlow);}
  if(tf.active>0)tf.active-=dt*16.67;
  gameTime+=dt*16.67;waveTime+=dt*16.67;bgPulse+=dt*0.03;player.bob+=dt*0.2;
  if(player.thrust>0)player.thrust-=dt*0.12;
  player.mana=Math.min(player.maxMana,player.mana+player.manaRegen*dt);
  // Shield regen
  if(player.maxShield>0){player.shield=Math.min(player.maxShield,player.shield+player.shieldRegen*dt);}
  // Buff timers
  if(player.speedBuff>0)player.speedBuff-=dt*16.67;
  if(player.slowTimer>0)player.slowTimer-=dt*16.67;
  if(player.dmgBuff>0)player.dmgBuff-=dt*16.67;
  if(streakTimer>0){streakTimer-=dt*16.67;if(streakTimer<=0)streakCount=0;}
  if(aceWindow>0){aceWindow-=dt*16.67;if(aceWindow<=0)aceKills=0;}
  tickCombo(dt);
  updateWeather(dt);updateWaveEvent(dt);
  eliteChance=Math.min(eventType==='elite'?0.38:0.25,gameTime/600000+(eventType==='elite'?0.12:0));

  // Meteor shower during storm / meteor events (telegraphed, not instant unfair hits)
  if((weather==='storm'||weather==='meteor'||weather==='thunderstorm')&&Math.random()<0.006*dt)spawnMeteor(rand(cam.x-VW/2,cam.x+VW/2),rand(cam.y-VH/2,cam.y+VH/2),true);

  // Spawn hazards occasionally
  if(Math.random()<0.0002*dt&&gameTime>30000)spawnHazard();
  // Spawn pickups occasionally
  if(Math.random()<0.0003*dt)spawnPickup(rand(100,WORLD-100),rand(100,WORLD-100));
  // Mini-boss spawns
  if(gameTime>60000&&!bossActive&&Math.random()<0.00005*dt&&!enemies.some(e=>e.type==='miniboss'))spawnMiniBoss();

  if(gameMode==='adventure'){
    // A save taken mid-boss re-arms the encounter on the first frame after the
    // snapshot is restored (see restoreRunSnapshot). Runs exactly once.
    if(window.__npResumeBoss&&!bossActive){
      const which=window.__npResumeBoss;window.__npResumeBoss=0;
      if(which===1)window.__advBoss1Spawned=true;else window.__advBoss2Spawned=true;
      startBossWave(which);
    }
    if(gameTime>=120000&&!window.__advBoss1Spawned){window.__advBoss1Spawned=true;startBossWave();}
    if(gameTime>=240000&&!window.__advBoss2Spawned){window.__advBoss2Spawned=true;startBossWave();}
    if(gameTime>=360000&&!window.__advUFOActive){window.__advUFOActive=true;startUFOEvacuation();}
  }else if(!bossActive&&waveTime>=WAVE_LEN&&!window.__cgIsAdPlaying&&!window.__cgAdPending){
    // Check untouchable achievement
    if(waveDmgTaken===0&&waveNum>1)unlockAchievement('no_hit_wave');
    waveDmgTaken=0;
    const runWaveTransition = () => {
      // IMPORTANT: everything that changes the next wave (quest progress,
      // boss spawn, HUD state) must happen INSIDE this callback. If a mid-roll
      // is shown, this callback runs only after adFinished/adError. This prevents
      // boss AI, timers, bullets and wave logic from starting underneath the ad.
      if(player.passives&&player.passives.grind_hp){player.maxHp+=2;player.hp=Math.min(player.maxHp,player.hp+2);floatText(player.x,player.y-48,'+2 MAX HP','#16c98a',false);}
      waveTime=0;
      waveNum++;
      __npTrackDailyContract('wave',waveNum);
      setPhase();
      trackQuestEvent('survive',{wave:true});
      if(waveNum>=5)unlockAchievement('wave5');
      if(waveNum>=10)unlockAchievement('wave10');
      if(waveNum>=20)unlockAchievement('wave20');
      // Wave transition animation
      const wt=document.getElementById('waveTransition');
      const phaseText = isNight ? TT('NIGHT') : TT('DAY');
      wt.textContent='WAVE '+waveNum+' · '+phaseText;wt.classList.remove('show');void wt.offsetWidth;wt.classList.add('show');
      flashScreen('#1fb6c9',0.12,0.015);
      // Bonus heal between waves
      player.hp=min(player.maxHp,player.hp+player.maxHp*0.05);
      if(waveNum%BOSS_EVERY===0 && !bossActive)startBossWave();
      last = performance.now();
    };
    if (typeof window.requestMidgameAd === 'function') {
      window.requestMidgameAd(runWaveTransition);
    } else {
      runWaveTransition();
    }
  }
  for(let i=0;i<player.skills.length;i++){const s=player.skills[i];if(s.t>0){s.t-=dt*16.67;if(s.t<=0){s.t=0;SFX.ready();floatText(player.x,player.y-28,s.name.split(' ')[0]+' READY','#16c98a',false);}}}
  const ph=player.skills[2];const _phWasActive=ph.active>0;if(_phWasActive)ph.active-=dt*16.67;
  // When Phantom Rush ends, if the player is inside a wall, push them out to the nearest edge.
  if(_phWasActive&&ph.active<=0){startSmoothPushOut();}
  const os=player.skills[3];if(os&&os.active>0){os.active-=dt*16.67;player.orbitalAngle=(player.orbitalAngle||0)+dt*0.12;
    if(player.orbitalShields>0){
      for(let oi=0;oi<player.orbitalShields;oi++){
        const oa=player.orbitalAngle+oi/player.orbitalShields*TAU;
        const ox=player.x+cos(oa)*55,oy=player.y+sin(oa)*55;
        // Orbital shields damage enemies (spatial grid)
        const nearby=gridQuery(ox,oy,180,__npOrbitalNeighbors);for(const e of nearby){if(e.dive&&e.under)continue;
          if(dist2(ox,oy,e.x,e.y)<(12+e.r)**2){hurtEnemy(e,player.dmg*0.4,0,0,false,'skill');
            if(e.dead||e.hp<=0)killEnemy(e);}}
        // Block enemy bullets
        for(let j=ebullets.length-1;j>=0;j--){const eb=ebullets[j];
          if(dist2(ox,oy,eb.x,eb.y)<18**2){burst(eb.x,eb.y,'#b06bff',5,4,14);freeEBullet(eb);ebullets.splice(j,1);}}}}
    if(os.active<=0)player.orbitalShields=0;}

  let mx=0,my=0;if(keys['w']||keys['arrowup'])my--;if(keys['s']||keys['arrowdown'])my++;if(keys['a']||keys['arrowleft'])mx--;if(keys['d']||keys['arrowright'])mx++;
  if(mobileMode&&typeof mobileInput!=='undefined'&&mobileInput){mx+=(Number.isFinite(mobileInput.moveX)?mobileInput.moveX:0);my+=(Number.isFinite(mobileInput.moveY)?mobileInput.moveY:0);}
  const ml=Math.hypot(mx,my)||1;mx/=ml;my/=ml;
  player.dashCd-=dt*16.67;
  if(keys[' ']&&player.dashCd<=0&&(mx||my)){attemptDash(mx,my);}
  let spd=player.speed*(ph.active>0?1.8:1)*(player.speedBuff>0?1.3:1)*(player.slowTimer>0?0.7:1);
  // Storm slows player slightly
  if(weather==='storm')spd*=0.9;else if(weather==='thunderstorm')spd*=0.88;else if(weather==='rain')spd*=0.96;else if(weather==='snow')spd*=0.93;else if(weather==='blizzard')spd*=0.80;else if(weather==='acidrain')spd*=0.94;
  // Fog reduces visibility (handled in render)
  if(player.dashTime>0){spd=22*(player.dashSpeed||1);player.dashTime-=dt;mx=player.dashDir.x;my=player.dashDir.y;}
  const moved=moveCircleSweptSlide(player.x,player.y,mx*spd*dt,my*spd*dt,player.r,false);
  player.x=moved.x;player.y=moved.y;
  if(player.dashTime>0&&moved.hit){player.iframe=Math.max(player.iframe,8);}
  // Only push-out if player ended up inside a wall after dash
  if(player.dashTime<=0 && playerInWall()){startSmoothPushOut();}
  // Smooth push-out tween continues each frame
  if(player._pushOutT>0){player._pushOutT-=dt*16.67;const t=1-player._pushOutT/player._pushOutMax;player.x=lerp(player._pushOutFrom.x,player._pushOutTo.x,t);player.y=lerp(player._pushOutFrom.y,player._pushOutTo.y,t);if(player._pushOutT<=0){player._pushOutT=0;player.x=player._pushOutTo.x;player.y=player._pushOutTo.y;}}

  const moving=(mx||my);player.lastMoveMag=Math.min(1,Math.hypot(mx,my));
  // Dash damage (spatial grid)
  if(player.dashTime>0&&player.dashDmg){const nearby=gridQuery(player.x,player.y,100,__npDashNeighbors);for(const e of nearby){if(e.dive&&e.under)continue;
    if(dist2(e.x,e.y,player.x,player.y)<(player.r+e.r+15)**2){hurtEnemy(e,player.dmg*0.8,0,0,false,'dash');trackQuestEvent('dash',{hit:true});
      if(e.dead||e.hp<=0)killEnemy(e);}}}
  if(GFX>=1&&ghosts.length<CAP_GHOSTS&&(player.dashTime>0||ph.active>0||tf.active>0||(moving&&Math.random()<0.6))) {
    const gCol=player.dashTime>0?'#ffffff':(ph.active>0?'#16c98a':(tf.active>0?'#8c6fd6':'#1fb6c9'));
    spawnPlayerGhost(gCol);
  }

  cam.x=lerp(cam.x,player.x,1-Math.pow(0.91,dt));cam.y=lerp(cam.y,player.y,1-Math.pow(0.91,dt));
  cam.x=clamp(cam.x,VW/2,Math.max(VW/2,WORLD-VW/2));cam.y=clamp(cam.y,VH/2,Math.max(VH/2,WORLD-VH/2));zoom=lerp(zoom,1,0.1);

  let aimX=mouseWorldX(),aimY=mouseWorldY();
  if(mobileMode){
    if(mobileInput.aimActive){aimX=player.x+mobileInput.aimX*120;aimY=player.y+mobileInput.aimY*120;}
    else{aimX=player.x+Math.cos(player.angle);aimY=player.y+Math.sin(player.angle);}
  }
  if(plasmaTargeting){
    if(mobileMode&&mobileInput.aimActive){
      aimX=player.x+mobileInput.aimX*160;
      aimY=player.y+mobileInput.aimY*160;
    }else{
      aimX=mouseWorldX();
      aimY=mouseWorldY();
    }
  }else if(autoFire){
    const t=autoFireTarget(player.x,player.y);
    if(t){aimX=t.x;aimY=t.y;}
  }
  player.angle=Math.atan2(aimY-player.y,aimX-player.x);
  if(player.iframe>0)player.iframe-=dt;if(player.dmgFlash>0)player.dmgFlash-=dt;if(player.swingAnim>0)player.swingAnim-=dt*0.09;

  if(ph.active>0){const nearby=gridQuery(player.x,player.y,80,__npRushNeighbors);for(const e of nearby){if(e.dive&&e.under)continue;if(dist2(e.x,e.y,player.x,player.y)<(player.r+e.r+10)**2){hurtEnemy(e,player.dmg*0.6,0,0,false,'skill');
      if(e.dead||e.hp<=0)killEnemy(e);}}
    if(player.ult==='swarm'&&Math.random()<0.4){const a=rand(0,TAU);const b=getBullet();b.x=player.x;b.y=player.y;b.vx=Math.cos(a)*6;b.vy=Math.sin(a)*6;b.r=6;b.dmg=player.dmg*1.5;b.life=120;b.maxLife=120;b.tx=b.x;b.ty=b.y;b.pierce=2;b.bounce=0;b.hit=b.hit||new Set();b.hit.clear();b.trail=b.trail||[];b.trail.length=0;b.homing=true;b.col='#16c98a';b.explosive=false;bullets.push(b);}}
  if(player.ult==='laser'&&tf.active>0){if(Math.floor(tf.active/120)!==player._olTick){player._olTick=Math.floor(tf.active/120);const a=player.angle,len=900,ox=player.x+cos(a)*18,oy=player.y+sin(a)*18;tracers.push({x1:ox,y1:oy,a,len,life:140,maxLife:140,col:'rgba(255,59,107,0.9)',width:6});sparkLine(ox,oy,ox+cos(a)*420,oy+sin(a)*420,'#ff3b6b',12);SFX.rail();shake(4);const nearby=gridQuery(player.x,player.y,900,__npLaserNeighbors);for(const e of nearby){const ea=Math.atan2(e.y-player.y,e.x-player.x);let da=Math.abs((ea-a)%TAU);if(da>Math.PI)da=TAU-da;if(da<0.12){hurtEnemy(e,player.dmg*1.2,Math.cos(a)*6,Math.sin(a)*6,false);if(e.dead||e.hp<=0)killEnemy(e);}}}}

  // P-HIGH-3 FIX: removed the first rebuildEnemyGrid() call. The grid built at the
  // end of the previous frame is still valid for bullet collision queries this frame
  // (enemies move <3px/frame, well within the 192px cell size). The second call after
  // the enemy loop rebuilds with the post-movement positions. This halves the per-frame
  // grid rebuild cost (clearGrid + insert N enemies).
  player.fireTimer-=dt*16.67;player.swordCd-=dt*16.67;player.rocketCd-=dt*16.67;player.railCd-=dt*16.67;
  const wantFire=state==='playing'&&(((mobileMode?mobileInput.fire:mouse.down))||autoFire);
  if(wantFire){
    if(player.weapon==='gun'&&player.fireTimer<=0)fireGun();
    else if(player.weapon==='sword'&&player.swordCd<=0)swingSword();
    else if(player.weapon==='rocket'&&player.rocketCd<=0&&player.rocketUnlocked)fireRocket();
    else if(player.weapon==='rail'&&player.railCd<=0&&player.railUnlocked)fireRail();
  }

  // Hazard zones
  for(let i=hazards.length-1;i>=0;i--){const h=hazards[i];h.life-=dt*16.67;h.pulse+=dt*0.1;
    if(h.type==='meteor'){h.delay-=dt*16.67;if(h.delay<=0){rocketExplode(h.x,h.y,player.dmg*2.2);if(h.hostile&&dist2(player.x,player.y,h.x,h.y)<h.r**2&&player.iframe<=0)damagePlayer(28,'meteor');hazards.splice(i,1);continue;}if(h.life<=0){hazards.splice(i,1);continue;}continue;}
    if(h.life<=0){hazards.splice(i,1);continue;}
    if(dist2(player.x,player.y,h.x,h.y)<h.r**2&&player.iframe<=0){
      if(h.type==='fire')damagePlayer(0.3*dt,'hazard');
      else if(h.type==='electric'){damagePlayer(0.5*dt,'hazard');player.slowTimer=1500;}// slow
    }
    const nearby=gridQuery(h.x,h.y,h.r+70,__npHazardNeighbors);for(const e of nearby){if(dist2(e.x,e.y,h.x,h.y)<h.r**2){
      e.hp-=0.2*dt;if(e.dead||e.hp<=0){e.lastHitSource='weather';killEnemy(e);}}}}

  // Pickup collection
  for(let i=pickups.length-1;i>=0;i--){const pk=pickups[i];pk.life-=dt*16.67;pk.pulse+=dt*0.15;
    if(pk.life<=0){pickups.splice(i,1);continue;}
    if(dist2(player.x,player.y,pk.x,pk.y)<(player.r+16)**2){
      if(pk.type==='material'){addMaterial(pk.mat,1,pk.x,pk.y);}
      else if(pk.type==='health'){player.hp=Math.min(player.maxHp,player.hp+30);floatText(pk.x,pk.y,'+30 HP','#e0418a',true);}
      else if(pk.type==='mana'){player.mana=Math.min(player.maxMana,player.mana+40);floatText(pk.x,pk.y,'+40 MANA','#3aa0ff',true);}
      else if(pk.type==='shield'){player.shield=Math.min(player.maxShield||30,player.shield+20);if(!player.maxShield){player.maxShield=30;}floatText(pk.x,pk.y,'+SHIELD','#5a8cff',true);SFX.shield();}
      else if(pk.type==='speed'){player.speedBuff=5000;floatText(pk.x,pk.y,'SPEED!','#ffd000',true);}
      else if(pk.type==='damage'){player.dmgBuff=5000;floatText(pk.x,pk.y,'DAMAGE!','#ff7b00',true);}
      burst(pk.x,pk.y,'#ffd000',12,5,25);pickups.splice(i,1);SFX.coin();}}

  // Spatial grid is rebuilt before weapons and again after enemy movement for fresh queries

  for(let i=bullets.length-1;i>=0;i--){const b=bullets[i];
    if(!b||!Number.isFinite(b.x)||!Number.isFinite(b.y)||!Number.isFinite(b.vx)||!Number.isFinite(b.vy)){bullets.splice(i,1);freeBullet(b);continue;}
    
    if(!b.trail) b.trail=[];
    if(b.maxLife && b.life >= b.maxLife - 0.01) clearBulletTrail(b);
    
    // Lưu vị trí trước khi tính toán khung hình mới
    pushBulletTrail(b,b.x,b.y);
    trimBulletTrail(b);

    if(b.homing){const t=nearestEnemy(b.x,b.y,b.hit);if(t){const a=Math.atan2(t.y-b.y,t.x-b.x);b.vx=lerp(b.vx,Math.cos(a)*8,0.1);b.vy=lerp(b.vy,Math.sin(a)*8,0.1);}}
    
    const bSpeed=Math.hypot(b.vx,b.vy);
    if(!isFinite(bSpeed)||bSpeed<0){bullets.splice(i,1);freeBullet(b);continue;}
    const MAX_STEP=lowQuality?16:8; 
    const steps=Math.min(lowQuality?3:5,Math.max(1,Math.ceil(bSpeed*dt/MAX_STEP)));
    const subDt=dt/steps;
    let removed=false;
    
    for(let step=0;step<steps&&!removed;step++){
      const prevX = b.x, prevY = b.y;
      b.x+=b.vx*subDt;b.y+=b.vy*subDt;
      
      if(GFX>=2&&b.explosive&&Math.random()<0.5&&particles.length<capP()){
        const tp=getParticle();tp.x=b.x+rand(-3,3);tp.y=b.y+rand(-3,3);tp.vx=rand(-1,1);tp.vy=rand(-1,1);tp.life=8;tp.maxLife=8;tp.color='#ff7b00';tp.r=rand(1,2.5);tp.spark=true;tp.trail=false;particles.push(tp);}
      
      if(ptInWall(b.x,b.y)){
        if(b.explosive){explodeRocketBullet(b);}else{burst(b.x,b.y,'#88a',4,3,12);}
        bullets.splice(i,1);freeBullet(b);removed=true;break;}
      
      const segLen=hypot(b.x-prevX,b.y-prevY);
      const _mx=(b.x+prevX)*0.5,_my=(b.y+prevY)*0.5;
      const _qr=segLen*0.5+80+b.r; 
      const _nearby=gridQuery(_mx,_my,_qr,__npBulletNeighbors);
      
      for(let j=_nearby.length-1;j>=0;j--){
        const e=_nearby[j];
        if(e.dead||e.hp<=0)continue;
        if(b.hit.has?b.hit.has(e):b.hit.includes(e))continue;
        
        if(segHit(prevX, prevY, b.x, b.y, b.r, e.x, e.y, e.r)){
          if(b.explosive){explodeRocketBullet(b);bullets.splice(i,1);freeBullet(b);removed=true;break;}
          const{d,crit}=rollDmg(b.dmg);const kb=Math.atan2(b.vy,b.vx);
          hurtEnemy(e,d,Math.cos(kb)*4,Math.sin(kb)*4,crit,b.source||'gun');burst(b.x,b.y,e.col,4,4,14);hitStop=Math.max(hitStop,2);shake(2);b.hit.add(e);
          if(e.dead||e.hp<=0)killEnemy(e);
          if(b.bounce>0){
            const nt=nearestEnemy(b.x,b.y,b.hit);
            if(nt){
              const na=Math.atan2(nt.y-b.y,nt.x-b.x);
              const sp=Math.hypot(b.vx,b.vy);
              // Lưu điểm va chạm vào trail để tạo đường bẻ lái chính xác
              pushBulletTrail(b,b.x,b.y);
              b.vx=Math.cos(na)*sp;b.vy=Math.sin(na)*sp;b.bounce--;
              trimBulletTrail(b);
              burst(b.x,b.y,'#ffd000',3,3,10);break;
            } else {
              if(b.pierce>0){b.pierce--;continue;}else{bullets.splice(i,1);freeBullet(b);removed=true;break;}
            }
          }
          else if(b.pierce>0){b.pierce--;continue;}
          else{bullets.splice(i,1);freeBullet(b);removed=true;break;}
        }
      }
    }
    
    if(!removed){
      b.life-=dt;
      if(b.life<=0){if(b.explosive)explodeRocketBullet(b,0.5);bullets.splice(i,1);freeBullet(b);}
    }
  }

  for(let i=ebullets.length-1;i>=0;i--){const b=ebullets[i];b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;
    // Wall-block check goes through the wall index: O(cells) per shot instead of
    // a linear scan of every wall for every enemy bullet every frame.
    let blocked=ptInWall(b.x,b.y);
    if(blocked||b.life<=0){freeEBullet(b);ebullets.splice(i,1);continue;}
    if(player.iframe<=0&&dist2(b.x,b.y,player.x,player.y)<(b.r+player.r)**2){damagePlayer(b.dmg,'bullet');freeEBullet(b);ebullets.splice(i,1);}}

  for(let i=tracers.length-1;i>=0;i--){const t=tracers[i];t.life-=dt*16.67;if(t.life<=0)tracers.splice(i,1);}
  for(let i=slashes.length-1;i>=0;i--){slashes[i].life-=dt;if(slashes[i].life<=0)slashes.splice(i,1);}
  for(let i=shocks.length-1;i>=0;i--){const s=shocks[i];s.life-=dt;s.r=lerp(s.r0,s.r1,1-s.life/s.maxLife);if(s.life<=0)shocks.splice(i,1);}

  const eSpdMulBase=1;
  for(let i=enemies.length-1;i>=0;i--){const e=enemies[i];
    if(!e) continue;
    // L-HIGH-1 FIX: skip enemies already marked dead this frame. Bullets are processed
    // before this loop, so a bullet can mark an enemy dead (killEnemy sets e.dead=true)
    // but the enemy is not spliced until after the loop completes. Without this guard
    // the dead enemy's attack branch (line ~5070) would still deal damage to the player.
    if(e.dead) continue;
    if(!Number.isFinite(e.x)||!Number.isFinite(e.y)){e.x=clamp(player.x||WORLD/2,20,WORLD-20);e.y=clamp(player.y||WORLD/2,20,WORLD-20);e.kx=0;e.ky=0;}
    const a=Math.atan2(player.y-e.y,player.x-e.x);const dToP=Math.sqrt(dist2(e.x,e.y,player.x,player.y));
    if(e.spawnT>0){e.spawnT-=dt;continue;}
    if(e.timeFreeze>0){
      e.timeFreeze-=dt*16.67;e.kx=0;e.ky=0;if(e.flash>0)e.flash-=dt;if(e.chillT>0)e.chillT-=dt*16.67;if(e.poisonT>0)e.poisonT-=dt*16.67;if(e.bleedT>0)e.bleedT-=dt*16.67;
      if(GFX>=1&&Math.random()<0.10*dt&&particles.length<capP()){const fp=getParticle();fp.x=e.x+rand(-e.r,e.r);fp.y=e.y+rand(-e.r,e.r);fp.vx=rand(-.3,.3);fp.vy=rand(-.3,.3);fp.life=18;fp.maxLife=18;fp.color='#8dfcff';fp.r=rand(1,2.2);fp.spark=true;particles.push(fp);}
      continue;
    }
    e.wob+=0.1*dt;e.pulse+=dt*0.15;if(e.type==='boss'||e.type==='miniboss'){e.spin+=dt*0.04;}else{const _targetA=Math.atan2(player.y-e.y,player.x-e.x);let _diff=_targetA-e.spin;while(_diff>Math.PI)_diff-=6.283185307179586;while(_diff<-Math.PI)_diff+=6.283185307179586;e.spin+=_diff*0.12*dt;}if(e.flash>0)e.flash-=dt;if(e.guard>0)e.guard-=dt*16.67;e.skillT-=dt*16.67;
    // CRYO ROUNDS upgrade: chilled enemies move slower (applies to ALL weapons & skills via hurtEnemy).
    if(e.chillT>0)e.chillT-=dt*16.67;
    const weatherEnemyMul=(weather==='snow'?0.96:(weather==='blizzard'?0.88:(weather==='storm'||weather==='thunderstorm'?0.94:1)));const eSpdMul=eSpdMulBase*(e.chillT>0?(e.chillFactor||0.6):1)*weatherEnemyMul;
    if(e.poison>0){e.poisonT-=dt*16.67;if(Math.floor(gameTime/300)!==e._pt){e._pt=Math.floor(gameTime/300);e.hp-=e.poison;stats.dmgDealt+=e.poison;
      // P-HIGH-2 FIX: pool particle instead of allocating literal each tick.
      if(GFX>=1&&particles.length<capP()){const p=getParticle();p.x=e.x+rand(-6,6);p.y=e.y-e.r;p.vx=rand(-.5,.5);p.vy=-rand(.5,1.2);p.life=20;p.maxLife=20;p.color='#7bd13a';p.r=2;p.spark=false;particles.push(p);}}
      if(e.poisonT<=0)e.poison=0;if(e.dead||e.hp<=0){e.lastHitSource='dot';killEnemy(i);continue;}}
    if(e.bleed>0){e.bleedT-=dt*16.67;if(Math.floor(gameTime/250)!==e._bt){e._bt=Math.floor(gameTime/250);e.hp-=e.bleed;stats.dmgDealt+=e.bleed;
      // P-HIGH-2 FIX: pool particle instead of allocating literal each tick.
      if(GFX>=1&&particles.length<capP()){const p=getParticle();p.x=e.x+rand(-5,5);p.y=e.y;p.vx=rand(-.4,.4);p.vy=rand(.3,1);p.life=16;p.maxLife=16;p.color='#ff2b2b';p.r=2;p.spark=false;particles.push(p);}}
      if(e.bleedT<=0)e.bleed=0;if(e.dead||e.hp<=0){e.lastHitSource='dot';killEnemy(i);continue;}}

    // Far enemy culling: skip expensive behavior when very far off-screen (but still move toward player)
    if(e.type!=='boss'&&e.type!=='miniboss'&&!isOnScreen(e,800)){
      e.x+=Math.cos(a)*e.spd*eSpdMul*dt*0.5;e.y+=Math.sin(a)*e.spd*eSpdMul*dt*0.5;
      if(!(e.dive&&e.under)){const fc=circleVsWalls(e.x,e.y,e.r,false);e.x=fc.x;e.y=fc.y;}
      e.x=clamp(e.x,20,WORLD-20);e.y=clamp(e.y,20,WORLD-20);continue;}

    if(e.type==='boss'){updateBoss(e,dt,a,dToP);}
    else if(e.type==='miniboss'){updateMiniBoss(e,dt,a,dToP);}
    else if(e.type==='healer'){
      const want=dToP<300?-1:dToP>460?1:0;e.x+=Math.cos(a)*e.spd*want*eSpdMul*dt;e.y+=Math.sin(a)*e.spd*want*eSpdMul*dt;
      if(isOnScreen(e)){e.healT-=dt*16.67;
        if(e.healT<=0){e.healT=rand(3000,5000);
          const nearby=gridQuery(e.x,e.y,270);for(const ally of nearby){if(ally===e||ally.type==='boss')continue;if(dist2(e.x,e.y,ally.x,ally.y)<200**2){ally.hp=Math.min(ally.maxHp,ally.hp+ally.maxHp*0.15);burst(ally.x,ally.y,'#00ff88',6,3,16);}}}}
      e.x+=e.kx*dt;e.y+=e.ky*dt;e.kx*=0.85;e.ky*=0.85;}
    else if(e.type==='warden'){const want=dToP<330?-0.7:dToP>520?1:0.15;e.x+=(cos(a)*e.spd*want*eSpdMul+e.kx)*dt;e.y+=(sin(a)*e.spd*want*eSpdMul+e.ky)*dt;e.kx*=0.86;e.ky*=0.86;
      if(isOnScreen(e)&&e.skillT<=0){e.skillT=rand(3800,5600);const allies=gridQuery(e.x,e.y,260);for(const ally of allies){if(ally!==e&&ally.type!=='boss'&&dist2(e.x,e.y,ally.x,ally.y)<220**2){ally.guard=Math.max(ally.guard||0,2800);}}ring(e.x,e.y,'#5a8cff',e.r,e.r+80,26);burst(e.x,e.y,'#5a8cff',18,5,28);SFX.shield();}}
    else if(e.type==='tank'){e.x+=(Math.cos(a)*e.spd*eSpdMul+e.kx)*dt*0.5;e.y+=(Math.sin(a)*e.spd*eSpdMul+e.ky)*dt*0.5;e.kx*=0.9;e.ky*=0.9;
      if(dToP<(e.r+player.r+5)&&player.iframe<=0){damagePlayer(e.dmg*1.5,'tank');const ka=Math.atan2(player.y-e.y,player.x-e.x);player.x+=Math.cos(ka)*20;player.y+=Math.sin(ka)*20;shake(8);}}
    else if(e.type==='bomber'){e.x+=(Math.cos(a)*e.spd*eSpdMul+e.kx)*dt;e.y+=(Math.sin(a)*e.spd*eSpdMul+e.ky)*dt;e.kx*=0.85;e.ky*=0.85;
      if(dToP<50){// Explode!
        rocketExplode(e.x,e.y,e.dmg);if(player.iframe<=0&&dist2(player.x,player.y,e.x,e.y)<120**2)damagePlayer(e.dmg,'bomber');
        e.dead=true;e.hp=0;continue;}}
    else if(e.type==='mole'){if(e.under){e.x+=Math.cos(a)*e.spd*1.4*eSpdMul*dt;e.y+=Math.sin(a)*e.spd*1.4*eSpdMul*dt;if(dToP<140){e.under=false;burst(e.x,e.y,'#9b6b3a',16,6,26);ring(e.x,e.y,'#9b6b3a',e.r,e.r+24,16);}}
      else{e.x+=Math.cos(a)*e.spd*0.6*eSpdMul*dt;e.y+=Math.sin(a)*e.spd*0.6*eSpdMul*dt;if(dToP>320){e.under=true;burst(e.x,e.y,'#5a3a1a',10,5,20);}}
      e.x+=e.kx*dt;e.y+=e.ky*dt;e.kx*=0.85;e.ky*=0.85;}
    else if(e.type==='sniper'){const want=dToP<300?-1:dToP>460?1:0;e.x+=Math.cos(a)*e.spd*want*eSpdMul*dt;e.y+=Math.sin(a)*e.spd*want*eSpdMul*dt;
      if(isOnScreen(e)){
        if(e.aim>0){e.aim-=dt*16.67;if(e.aim<=0){enemyShot(e.x,e.y,a,7,e.dmg,'#ff3b3b',5);SFX.gun();}}
        else if(e.skillT<=0&&dToP<560){e.skillT=rand(2600,3800);e.aim=900;tracers.push({x1:e.x,y1:e.y,a,len:600,life:900,maxLife:900,col:"rgba(255,59,59,0.25)"});}}
      e.x+=e.kx*dt;e.y+=e.ky*dt;e.kx*=0.85;e.ky*=0.85;}
    else if(e.type==='summoner'){const want=dToP<360?-1:dToP>520?1:0;e.x+=Math.cos(a)*e.spd*want*eSpdMul*dt;e.y+=Math.sin(a)*e.spd*want*eSpdMul*dt;
      if(isOnScreen(e)&&e.skillT<=0){e.skillT=rand(6000,9000);const n=randi(3,6);for(let k=0;k<n&&enemies.length<CAP_ENEMIES;k++){const sa=rand(0,TAU);spawnAt('skeleton',e.x+Math.cos(sa)*40,e.y+Math.sin(sa)*40);}ring(e.x,e.y,'#b06bff',e.r,e.r+40,22);burst(e.x,e.y,'#b06bff',20,6,30);SFX.skill();}
      e.x+=e.kx*dt;e.y+=e.ky*dt;e.kx*=0.85;e.ky*=0.85;}
    else if(e.type==='teleporter'){
      e.x+=cos(a)*e.spd*0.3*eSpdMul*dt;e.y+=sin(a)*e.spd*0.3*eSpdMul*dt;
      if(isOnScreen(e)&&e.skillT<=0){e.skillT=rand(3000,5000);
        // Teleport near player
        const ta=rand(0,TAU),td=rand(80,200);
        const nx=clamp(player.x+cos(ta)*td,50,WORLD-50),ny=clamp(player.y+sin(ta)*td,50,WORLD-50);
        burst(e.x,e.y,'#cc44ff',12,6,20);ring(e.x,e.y,'#cc44ff',e.r,e.r+30,14);
        e.x=nx;e.y=ny;
        burst(e.x,e.y,'#cc44ff',12,6,20);ring(e.x,e.y,'#cc44ff',e.r,e.r+30,14);
        enemyShot(e.x,e.y,a,5,e.dmg,'#cc44ff');SFX.skill();}
      e.x+=e.kx*dt;e.y+=e.ky*dt;e.kx*=0.85;e.ky*=0.85;}
    else if(e.type==='laser'){
      const want=dToP<350?-0.5:dToP>500?1:0;e.x+=cos(a)*e.spd*want*eSpdMul*dt;e.y+=sin(a)*e.spd*want*eSpdMul*dt;
      if(isOnScreen(e)&&e.skillT<=0&&dToP<600){e.skillT=rand(4000,6000);
        // Fire laser beam
        for(let li=0;li<20;li++){const ld=li*30;
          const lx=e.x+cos(a)*ld,ly=e.y+sin(a)*ld;
          if(ptInWall(lx,ly))break;
          if(dist2(lx,ly,player.x,player.y)<(player.r+8)**2&&player.iframe<=0){damagePlayer(e.dmg,'laser');break;}}
        tracers.push({x1:e.x,y1:e.y,a,len:600,life:400,maxLife:400});
        burst(e.x,e.y,'#ff0066',8,4,18);SFX.gun();}
      e.x+=e.kx*dt;e.y+=e.ky*dt;e.kx*=0.85;e.ky*=0.85;}
    else if(e.type==='splitter'){e.x+=(cos(a)*e.spd*eSpdMul+e.kx)*dt;e.y+=(sin(a)*e.spd*eSpdMul+e.ky)*dt;e.kx*=0.85;e.ky*=0.85;}
    else{e.x+=(cos(a)*e.spd*eSpdMul+e.kx)*dt;e.y+=(sin(a)*e.spd*eSpdMul+e.ky)*dt;e.kx*=0.85;e.ky*=0.85;
      if(e.type==='fast'&&e.skillT<=0){e.skillT=rand(5000,8000);e.kx+=cos(a)*7;e.ky+=sin(a)*7;}}

    if(!(e.dive&&e.under)){const c=circleVsWalls(e.x,e.y,e.r,false);e.x=c.x;e.y=c.y;}
    e.x=clamp(e.x,20,WORLD-20);e.y=clamp(e.y,20,WORLD-20);
    // Enemy separation — prevent stacking (spatial grid, only on-screen)
    // Giảm hệ số đẩy khi enemy đã áp sát player để tránh hiệu ứng "xoay vòng tròn"
    // quanh player do nhiều enemy cùng đẩy lẫn nhau.
    if(!(e.dive&&e.under)&&e.type!=='boss'&&isOnScreen(e,240)){
      // The grid radius is the pair's MAX overlap distance: two circles of radii
      // r and o.r stop touching at r+o.r, so nothing outside e.r+70 can push.
      const sepR=e.r+70;const neighbors=gridQuery(e.x,e.y,sepR,__npEnemySeparationNeighbors);
      const nearPlayer=dToP<(e.r+player.r+40);
      const sepMul=nearPlayer?0.12:0.3;
      // e.r is invariant across the loop; e.x/e.y are NOT (each overlap pushes
      // e, and every later neighbour must see the moved position, exactly as the
      // previous per-call dist2 did).
      const er=e.r;
      for(let ni=0;ni<neighbors.length;ni++){const o=neighbors[ni];
        if(o===e||(o.dive&&o.under)||o.type==='boss')continue;
        const dx=o.x-e.x,dy=o.y-e.y,mr=er+o.r;
        const sd=dx*dx+dy*dy;
        // Order the two cheap comparisons so the (rarer) sqrt below only runs for
        // a real overlap; the strict `>0.01` floor keeps coincident centres from
        // dividing by ~0.
        if(sd>=mr*mr||sd<=0.01)continue;
        const d=sqrt(sd),push=(mr-d)*sepMul/d,nx=dx/d,ny=dy/d;
        e.x-=nx*push;e.y-=ny*push;}}

    if(player.lifesteal>0&&!(e.dive&&e.under)&&dToP<110){e.hp-=player.lifesteal*dt;stats.dmgDealt+=player.lifesteal*dt;if(e.hp<=0)e.lastHitSource='dot';
      // P-HIGH-2 FIX: pool particle instead of allocating literal each tick.
      if(Math.random()<0.1&&particles.length<capP()){const p=getParticle();p.x=e.x;p.y=e.y;p.vx=(player.x-e.x)*0.05;p.vy=(player.y-e.y)*0.05;p.life=18;p.maxLife=18;p.color='#e0418a';p.r=2;p.spark=false;particles.push(p);player.hp=Math.min(player.maxHp,player.hp+0.12*dt);}
      if(e.dead||e.hp<=0){killEnemy(i);continue;}}
    if(player.iframe<=0&&!(e.dive&&e.under)&&dToP<(e.r+player.r)){damagePlayer(e.dmg,'enemy');if(state!=='playing')break;const ka=Math.atan2(player.y-e.y,player.x-e.x);e.kx-=Math.cos(ka)*6;e.ky-=Math.sin(ka)*6;}
    if(turrets&&turrets.length&&!(e.dive&&e.under)){e.turAtk=(e.turAtk||0)-dt*16.67;for(const t of turrets){if(dist2(e.x,e.y,t.x,t.y)<(e.r+16)**2){if(e.turAtk<=0){t.hp-=e.dmg;e.turAtk=450;burst(t.x,t.y,'#ff2b2b',4,3,12);}const ka=atan2(e.y-t.y,e.x-t.x);e.kx+=cos(ka)*2;e.ky+=sin(ka)*2;break;}}}}

  rebuildEnemyGrid();
  updateTurrets(dt);
  if(player.ult==='blackhole'&&player.skills[1].t>player.skills[1].cd-1500){let nc=player._novaCenter;if(!nc){nc=__npNovaScratch;nc.x=player.x;nc.y=player.y;}
    const nearby=gridQuery(nc.x,nc.y,900,__npBlackholeNeighbors);const doTick=Math.floor(gameTime/200)!==player._bhTick;if(doTick)player._bhTick=Math.floor(gameTime/200);for(const e of nearby){if(e.dive&&e.under)continue;const a=Math.atan2(nc.y-e.y,nc.x-e.x);e.x+=Math.cos(a)*3.5*dt;e.y+=Math.sin(a)*3.5*dt;e.kx+=Math.cos(a)*1.5;e.ky+=Math.sin(a)*1.5;if(doTick){hurtEnemy(e,player.dmg*0.6,0,0,false,'skill');if(e.dead||e.hp<=0)killEnemy(e);}}}

  for(let i=orbs.length-1;i>=0;i--){const o=orbs[i];const d2r=dist2(o.x,o.y,player.x,player.y);
    if(player.autoCollect||d2r<player.magnetRange**2){const a=Math.atan2(player.y-o.y,player.x-o.x);const pull=d2r>0.01?clamp(9000/d2r,0.3,9):9;o.x+=Math.cos(a)*pull*2*dt;o.y+=Math.sin(a)*pull*2*dt;}
    if(d2r<(player.r+9)**2){player.xp+=o.val*(player.xpMul||1);orbs.splice(i,1);freeOrb(o);while(player.xp>=player.xpNext){player.xp-=player.xpNext;player.level++;player.xpNext=Math.floor(player.xpNext*1.4+5);if(player.level>=10)unlockAchievement('level10');pendingLevelUpCount++;}}}
  if(pendingLevelUpCount>0&&state==='playing'){pendingLevelUpCount--;triggerLevelUp(false);}

  for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=0.92;p.vy*=0.92;p.life-=dt;if(p.life<=0){particles.splice(i,1);freeParticle(p);}}
  const maxAllowedP=lowQuality?100:200;if(particles.length>maxAllowedP){const removed=particles.splice(0,particles.length-maxAllowedP);for(let i=0;i<removed.length;i++)freeParticle(removed[i]);}
  for(let i=ghosts.length-1;i>=0;i--){const gh=ghosts[i];gh.life-=dt;if(gh.life<=0){freeGhost(gh);ghosts.splice(i,1);}}
  for(let i=floaters.length-1;i>=0;i--){const f=floaters[i];f.y-=0.6*dt;f.life-=dt;if(f.life<=0)floaters.splice(i,1);}
  for(let i=enemies.length-1;i>=0;i--)if(enemies[i].dead)enemies.splice(i,1);

  if(!bossActive){spawnTimer-=dt*16.67;const D=DIFF[difficulty];const interval=Math.max(250,1400-waveNum*70-gameTime/60)*D.spawn*(eventType==='frenzy'?0.68:1);
    if(spawnTimer<=0){spawnTimer=interval;const n=Math.min(10,1+Math.floor(waveNum/1.5));spawnWaveBatch(n);}}
  // The grid at line ~493 is the one the blackhole/orb queries below consume. It is
  // stale by this point: the dead-enemy compaction above and any spawn in this frame
  // both change the live list AFTER that rebuild, so a fresh spawn stays unqueryable
  // (no damage, no separation, no chain) until the next frame and the grid can still
  // hold entities the list no longer has. Rebuild once more here — update() ends with
  // the grid matching `enemies` exactly, which is what checkGridIntegrity() asserts.
  rebuildEnemyGrid();
  camShake*=Math.pow(0.86,dt);

  // Achievement checks
  if(score>=5000)unlockAchievement('score5000');
  if(score>=10000)unlockAchievement('score10000');
  if(stats.goldEarned>=100)unlockAchievement('gold100');
  if(stats.kills>=500)unlockAchievement('kills500');
  if(waveNum>=20)unlockAchievement('wave20');
  if(comboState.count>=20)unlockAchievement('combo20');
}

// Damage provenance: every call site names its cause so the death screen can say what
// actually killed the player and the stats panel can rank the incoming damage. The
// per-cause table is a fixed 12-key record (no per-hit allocation) and the run's
// totals ride on `stats`, so they survive a checkpoint save/restore with everything
// else. A cause is only recorded for damage that reached hp (shield-only hits and
// dodges are not "damage dealt to you").
const DMG_CAUSES=['enemy','tank','bomber','laser','beam','bullet','hazard','meteor','lightning','weather','twister','unknown'];
function __npDmgTable(){const t={};for(let i=0;i<DMG_CAUSES.length;i++)t[DMG_CAUSES[i]]=0;return t;}
function __npNoteDamage(cause,amount){
  if(!player||!(amount>0))return;
  const c=DMG_CAUSES.indexOf(cause)>=0?cause:'unknown';
  if(!stats.dmgByCause||typeof stats.dmgByCause!=='object')stats.dmgByCause=__npDmgTable();
  stats.dmgByCause[c]=(stats.dmgByCause[c]||0)+amount;
  player._lastDmgCause=c;
}
function damagePlayer(dmg,cause){if(!player)return;if(player.armor > 0 && dmg >= 3) { dmg = Math.max(1, dmg - player.armor); }
  // EVASION upgrade: chance to completely dodge a real hit (DoT ticks <3 are ignored to avoid odd flicker-dodges).
  const dodgeChance=clamp(player.dodge||0,0,STAT_LIMITS.dodge);if(dodgeChance>0&&dmg>=3&&Math.random()<dodgeChance){
    player.iframe=Math.max(player.iframe,20);floatText(player.x,player.y-32,'DODGE','#8dfcff',false);
    burst(player.x,player.y,'#8dfcff',8,5,18);
    // ADRENALINE upgrade: a clean dodge restores a bit of hull.
    if(player.adrenaline>0){player.hp=Math.min(player.maxHp,player.hp+player.adrenaline);}
    return;
  }
  // Shield absorbs first
  if(player.shield>0){const absorbed=min(player.shield,dmg);player.shield-=absorbed;dmg-=absorbed;if(!player._lastShieldSfx||gameTime-player._lastShieldSfx>180){player._lastShieldSfx=gameTime;SFX.shield();}if(dmg<=0){player.iframe=10;return;}}
  player.hp-=dmg;player.iframe=40;player.dmgFlash=12;stats.dmgTaken+=dmg;waveDmgTaken+=dmg;__npNoteDamage(cause||'unknown',dmg);SFX.hurt();shake(10);burst(player.x,player.y,'#c0003c',12,6,28);
  flashScreen('#c0003c',0.2,0.025);
  // Thorns damage — mark for deferred kill, no recursion (spatial grid)
  if(player.thorns>0){const thornDmg=dmg*player.thorns;let thornTarget=null;
    const nearby=gridQuery(player.x,player.y,100,__npThornNeighbors);for(const e of nearby){if(e.dive&&e.under)continue;if(dist2(e.x,e.y,player.x,player.y)<(e.r+player.r+30)**2){
      e.hp-=thornDmg;e.flash=6;burst(e.x,e.y,'#ff4488',4,3,12);
      if(e.dead||e.hp<=0)thornTarget=e;break;}}
    if(thornTarget)killEnemy(thornTarget);}
  if(player.reflectiveAegis>0&&dmg>0){
    const level=player.reflectiveAegis;
    const radius=120+level*14;
    const nearby=gridQuery(player.x,player.y,radius,__npAegisNeighbors);
    let refTarget=null,bd=radius*radius;
    for(const e of nearby){
      if(!e||e.dead||e.hp<=0||(e.dive&&e.under)) continue;
      const dd=dist2(player.x,player.y,e.x,e.y);
      if(dd<bd){bd=dd;refTarget=e;}
    }
    if(refTarget){
      const reflectDmg=dmg*(0.22+level*0.06);
      refTarget.hp-=reflectDmg;refTarget.flash=6;
      burst(refTarget.x,refTarget.y,level>=5?'#fff':'#8dfcff',5+level,4,14);
      if(refTarget.hp<=0)killEnemy(refTarget);
    }
    if(level>=5){
      player.shield=Math.min(player.maxShield,player.shield+Math.min(8,dmg*0.12));
      ring(player.x,player.y,'#8dfcff',18,70,14);
    }
  }
  // P-CRIT-5 FIX: throttle chroma reflow. damagePlayer can fire many times per second
  // (DoT, multi-hit, tank collision) — each call previously forced a sync layout reflow
  // via `void cv.offsetWidth` and allocated a new setTimeout closure. We now keep the
  // chroma class applied for the full 200ms window and only restart the animation if
  // the previous one has already expired. Single shared timer, no per-call closure.
  if(!window.__npChromaTimer){
    cv.classList.remove('chroma');
    // Force reflow ONLY when actually restarting (once per 200ms window max).
    void cv.offsetWidth;
    cv.classList.add('chroma');
    window.__npChromaTimer=setTimeout(()=>{cv.classList.remove('chroma');window.__npChromaTimer=null;},200);
  }
  if(player.hp<=0){
    if(player.extraLifeCount>0){player.extraLifeCount--;player.hp=player.maxHp*0.5;player.iframe=60;showBanner('NANO REVIVE!','#16c98a');burst(player.x,player.y,'#16c98a',40,10,60);ring(player.x,player.y,'#16c98a',10,200,30);return;}
    else if(player.extraLife){player.extraLife=false;player.hp=player.maxHp*0.5;player.iframe=60;showBanner('NANO REVIVE!','#16c98a');burst(player.x,player.y,'#16c98a',40,10,60);ring(player.x,player.y,'#16c98a',10,200,30);return;}
    die();}}

