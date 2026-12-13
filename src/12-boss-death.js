// Can a boss take a slot THIS frame? spawnAt refuses at CAP_ENEMIES but reclaims corpses,
// so a full list is still fine when it holds dead enemies. This is a PRE-CHECK only: the
// 1400 ms warning can outlive it, which is why the spawn callback re-tests the result.
function __npBossSlotAvailable(){
  if(!Array.isArray(enemies))return true;
  if(enemies.length<CAP_ENEMIES)return true;
  for(let i=0;i<enemies.length;i++)if(enemies[i]&&enemies[i].dead)return true;
  return false;
}
function __npRearmBossEncounter(encounter){
  if(encounter===1)window.__advBoss1Spawned=false;
  else if(encounter===2)window.__advBoss2Spawned=false;
}

function startBossWave(encounter){
  const thisRun=runId;
  // The warning flash and the boss music are announcements; if the enemy list is already
  // full there is nothing to announce, and the Adventure scheduler has set its *Spawned
  // flag before calling here — so re-arm it instead of spending the encounter on a
  // warning the player hears but never sees resolved.
  if(!__npBossSlotAvailable()){__npRearmBossEncounter(encounter);return;}
  const dg=document.getElementById('danger');dg.classList.remove('show');void dg.offsetWidth;dg.classList.add('show');shake(14);SFX.boss();
  // Cycle through boss variants based on kill count.
  const bossIdx=stats.bossKills||0;
  const variant=BOSS_VARIANTS[bossIdx%BOSS_VARIANTS.length];
  // Track this timeout. The guard below accepts the callback whenever the run id
  // still matches - and restore reinstate the same runId - so a player who left
  // during the 1.4s warning and then continued could have BOTH the original timer
  // and the resumed spawn fire, producing two bosses. Registering it with
  // __bossTimeouts lets clearBossTimeouts() cancel it on menu exit and on restore.
  // A spawn can be REFUSED (the enemy list is at CAP_ENEMIES). spawnBoss returns
  // null then, and nothing may run on the success path: no boss bar, no DANGER text,
  // and — for the Adventure scheduler, which sets its *Spawned flag before the warning
  // — the flag must be rolled back or the encounter is skipped for the rest of the run.
  // The rollback is deliberately NOT done when this run id has ended (the callback's
  // own guard would not have fired), so a stale timer cannot rewrite a later run's flags.
  const __spawnId=setTimeout(()=>{
    if(thisRun!==runId||(state!=='playing'&&state!=='levelup'&&state!=='paused'))return;
    const spawned=spawnBoss(variant.id,encounter);
    if(!spawned){__npRearmBossEncounter(encounter);return;}
    (document.getElementById('bossBar')||__npNullEl).classList.add('show');
    // The name label ('DANGER <variant> · WAVE n · HP%') is written by spawnBoss()
    // via refreshBossBar() so every spawn path shares one label format.
  },1400);
  if(!window.__bossTimeouts)window.__bossTimeouts=[];
  window.__bossTimeouts.push(__spawnId);
}

// ── Boss bar updater (fill width + HP % readout) ────────────────────────────
// FEATURE: the boss bar now shows a live HP percentage next to the boss name.
// The name text and the fill width are both change-guarded: the width used to
// be rewritten every frame with an identical string (a wasted style
// invalidation), and the name must only change when the rounded percent moves.
// __npBossNameBase holds the spawn-time label ('DANGER <variant> · WAVE n'),
// set by spawnBoss() so every spawn path (scheduler, resume, QA) gets one.
let __npBossNameBase='';
let __npBossPctShown=null;
function refreshBossBar(e){
  const pct=(e&&Number.isFinite(e.maxHp)&&e.maxHp>0)?clamp((Number(e.hp)||0)/e.maxHp*100,0,100):0;
  const bf=__npBossFill;
  if(bf){const w=clamp(pct,0,100)+'%';if(bf.style.width!==w)bf.style.width=w;}
  const nm=document.getElementById('bossName');
  const pctText=Math.round(pct)+'%';
  if(nm&&__npBossPctShown!==pctText){
    // Fallback keeps the QA spawn path (no startBossWave label) readable.
    nm.textContent=(__npBossNameBase||'BOSS')+' · '+pctText;
    __npBossPctShown=pctText;
  }
}

// Boss variant registry — each is a laser-weapon boss with unique behavior.
// Color is the visual indicator for sprite distinction.
const BOSS_VARIANTS=[
  {id:'overmind',  name:'OVERMIND',  col:'#ff2b2b', hpMul:1.0, spdMul:1.0, dmgMul:1.0, fn:null /* uses legacy patterns */},
  {id:'refractor', name:'REFRACTOR', col:'#00ffcc', hpMul:1.05,spdMul:0.95,dmgMul:1.15,fn:updateRefractorBoss},
  {id:'overlord',  name:'OVERLORD',  col:'#ffd000', hpMul:1.2, spdMul:0.85,dmgMul:1.05,fn:updateOverlordBoss},
  {id:'nullifier', name:'NULLIFIER', col:'#cc44ff', hpMul:1.15,spdMul:1.05,dmgMul:1.4, fn:updateNullifierBoss},
  {id:'cascade',   name:'CASCADE',   col:'#ff8c00', hpMul:1.1, spdMul:1.0, dmgMul:1.0, fn:updateCascadeBoss},
];

// Phase progression — used by ALL variants for shared difficulty scaling.
function tickBossPhases(e){
  e.phase=(e.phase||0)+0.04*(e._dt||0.016);
  const pct=e.hp/e.maxHp;
  let newPhase=1;
  if(pct<0.10)newPhase=4;else if(pct<0.33)newPhase=3;else if(pct<0.66)newPhase=2;
  if(!e.currentPhase)e.currentPhase=1;
  if(newPhase>e.currentPhase){
    e.currentPhase=newPhase;
    e.flash=20;
    flashScreen('#ff2b2b',0.15,0.01);
    floatText(e.x,e.y-e.r-20,`PHASE ${newPhase===4?"BERSERKER":newPhase} ACTIVATED!`,'#ff2b2b',true);
    SFX.boss();
    // Trigger fullscreen laser glitch wipe on phase transition.
    // L-HIGH-7 FIX: don't overwrite a scene-transition formWipe (which has lead/committed
    // fields that tickSceneTransition relies on). Skip the visual if a transition is in flight.
    if(transitionTimer<=0 && !__npTransitionGameplayHold) formWipe={t:0,duration:1400};
  }
}

// --- Variant: REFRACTOR — fires a laser that bounces off walls up to 5 times ---
function updateRefractorBoss(e,dt,a,dToP){
  bossRef=e;e._dt=dt;
  tickBossPhases(e);
  const bPhase=e.currentPhase||1;
  const spdMul=1+(bPhase-1)*0.1;
  const dmgMul=1+(bPhase-1)*0.15;
  const want=dToP<280?-0.4:dToP>560?1:0.25;
  e.x+=(cos(a)*e.spd*spdMul*want+e.kx)*dt;
  e.y+=(sin(a)*e.spd*spdMul*want+e.ky)*dt;
  e.kx*=0.9;e.ky*=0.9;

  e.bossState.t=(e.bossState.t||0)-dt*16.67;
  if(e.bossState.t<=0){
    e.bossState.t=Math.max(1200,2400-(bPhase-1)*300);
    // Build a multi-bounce path.
    const baseAngle=a+rand(-0.25,0.25);
    const paths=[];let cx=e.x,cy=e.y,dir=baseAngle,remaining=1100,dmgFactor=0.7*dmgMul;
    for(let bounce=0;bounce<5&&remaining>0;bounce++){
      const step=18;
      let nx=cx,ny=cy,hit=null,normal=null;
      for(let d=step;d<=remaining;d+=step){
        const tx=cx+cos(dir)*d,ty=cy+sin(dir)*d;
        if(ptInWall(tx,ty)){
          for(const w of walls){
            if(tx>=w.x&&tx<=w.x+w.w&&ty>=w.y&&ty<=w.y+w.h){
              const dl=tx-w.x,dr=(w.x+w.w)-tx,dt_=ty-w.y,db=(w.y+w.h)-ty;
              const m=Math.min(dl,dr,dt_,db);
              if(m===dl)normal={x:-1,y:0};
              else if(m===dr)normal={x:1,y:0};
              else if(m===dt_)normal={x:0,y:-1};
              else normal={x:0,y:1};
              break;
            }
          }
          hit={x:tx,y:ty,d};break;
        }
        nx=tx;ny=ty;
      }
      paths.push({x1:cx,y1:cy,x2:nx,y2:ny});
      if(!hit||!normal)break;
      const dotv=cos(dir)*normal.x+sin(dir)*normal.y;
      dir=Math.atan2(sin(dir)-2*dotv*normal.y,cos(dir)-2*dotv*normal.x);
      cx=nx;cy=ny;remaining-=hit.d;
    }
    if(paths.length){
      bossLasers.push({paths,col:'#00ffcc',width:8,life:520,maxLife:520,beamDmg:dmgFactor,e:e});
      SFX.rail();shake(5);
    }
  }
}

// --- Variant: OVERLORD — multiple thin rotating laser arms (orrery) ---
function updateOverlordBoss(e,dt,a,dToP){
  bossRef=e;e._dt=dt;
  tickBossPhases(e);
  const bPhase=e.currentPhase||1;
  const armSpeed=0.4+((1-e.hp/e.maxHp)*1.6)+(bPhase-1)*0.3;
  e.bossState.armAngle=(e.bossState.armAngle||0)+dt*armSpeed;
  const spdMul=1+(bPhase-1)*0.08;
  const want=dToP<300?-0.3:dToP>540?0.9:0.2;
  e.x+=(cos(a)*e.spd*spdMul*want+e.kx)*dt;
  e.y+=(sin(a)*e.spd*spdMul*want+e.ky)*dt;
  e.kx*=0.9;e.ky*=0.9;

  e.bossState.armCD=(e.bossState.armCD||600)-dt*16.67;
  if(e.bossState.armCD<=0){
    e.bossState.armCD=Math.max(280,800-(bPhase-1)*150);
    const armCount=4+(bPhase>=2?2:0)+(bPhase>=3?2:0);
    const armLen=e.r*4+(bPhase>=3?60:0)+(bPhase>=4?40:0);
    const dmgFactor=0.5+0.1*(bPhase-1);
    if(bossLasers.length<200){for(let i=0;i<armCount;i++){
      const ang=e.bossState.armAngle+i*TAU/armCount;
      const ex=e.x+cos(ang)*armLen,ey=e.y+sin(ang)*armLen;
      bossLasers.push({paths:[{x1:e.x,y1:e.y,x2:ex,y2:ey}],col:'#ffd000',width:5,life:520,maxLife:520,beamDmg:dmgFactor,e:e});
    }}
    SFX.rail();
  }
}

// --- Variant: NULLIFIER — delayed charging laser with telegraph line ---
function updateNullifierBoss(e,dt,a,dToP){
  bossRef=e;e._dt=dt;
  tickBossPhases(e);
  const bPhase=e.currentPhase||1;
  const spdMul=1+(bPhase-1)*0.12;
  const want=dToP<260?-0.4:dToP>520?1:0.3;
  e.x+=(cos(a)*e.spd*spdMul*want+e.kx)*dt;
  e.y+=(sin(a)*e.spd*spdMul*want+e.ky)*dt;
  e.kx*=0.9;e.ky*=0.9;

  e.bossState.cycleT=(e.bossState.cycleT||0)-dt*16.67;
  if((e.bossState.chargeT===undefined||e.bossState.chargeT<=0)&&e.bossState.cycleT<=0){
    e.bossState.cycleT=Math.max(2000,3200-(bPhase-1)*400);
    e.bossState.chargeT=1500; // 1.5s telegraph
    e.bossState.aim=a;
    // Telegraph (no damage).
    bossLasers.push({paths:[{x1:e.x,y1:e.y,x2:e.x+cos(a)*1100,y2:e.y+sin(a)*1100}],col:'#cc44ff',width:3,life:1500,maxLife:1500,charging:true,aim:a,e:e});
    SFX.nomana();
    shake(4);
  }
  if(e.bossState.chargeT>0){
    e.bossState.chargeT-=dt*16.67;
    if(e.bossState.chargeT<=0){
      const aim=e.bossState.aim||a;
      // Fire devastating beam.
      bossLasers.push({paths:[{x1:e.x,y1:e.y,x2:e.x+cos(aim)*1100,y2:e.y+sin(aim)*1100}],col:'#cc44ff',width:14,life:380,maxLife:380,beamDmg:2.4+0.3*(bPhase-1),e:e});
      SFX.nova();shake(16);
    }
  }
}

// --- Variant: CASCADE — sequential short laser bursts in a spread fan pattern ---
function updateCascadeBoss(e,dt,a,dToP){
  bossRef=e;e._dt=dt;
  tickBossPhases(e);
  const bPhase=e.currentPhase||1;
  const spdMul=1+(bPhase-1)*0.1;
  const dmgMul=1+(bPhase-1)*0.15;
  const want=dToP<280?-0.4:dToP>540?1:0.25;
  e.x+=(cos(a)*e.spd*spdMul*want+e.kx)*dt;
  e.y+=(sin(a)*e.spd*spdMul*want+e.ky)*dt;
  e.kx*=0.9;e.ky*=0.9;

  e.bossState.t=(e.bossState.t||0)-dt*16.67;
  if(e.bossState.t<=0){
    e.bossState.t=Math.max(1100,1900-(bPhase-1)*250);
    const burstCount=4+(bPhase>=2?1:0);
    const baseFan=0.5+0.15*(bPhase-1);
    const savedRunId=runId;
    for(let i=0;i<burstCount;i++){
      const tid=setTimeout(()=>{
        // M-HIGH-1 FIX: splice this tid from __bossTimeouts so the array doesn't
        // grow unboundedly across long sessions (was push-only, ~5 tids/boss fight).
        if(window.__bossTimeouts){const idx=window.__bossTimeouts.indexOf(tid);if(idx>=0)window.__bossTimeouts.splice(idx,1);}
        if(savedRunId!==runId||!bossActive||e.hp<=0||state!=='playing'||window.__cgIsAdPlaying||window.__cgAdPending)return;
        const fanStep=baseFan/(burstCount-1);
        const fan=i*fanStep;
        for(let j=-1;j<=1;j++){
          const ang=a+j*fan;
          bossLasers.push({paths:[{x1:e.x,y1:e.y,x2:e.x+cos(ang)*800,y2:e.y+sin(ang)*800}],col:'#ff8c00',width:5,life:180,maxLife:180,beamDmg:0.42*dmgMul,e:e});
        }
        SFX.gun();
      },i*180);
      if(window.__bossTimeouts) window.__bossTimeouts.push(tid);
    }
    shake(4);
  }
}
function updateBoss(e,dt,a,dToP){
  bossRef=e;
  // Dispatch to variant behavior, or fall back to legacy OVERMIND patterns.
  const v=BOSS_VARIANTS.find(x=>x.id===e.bossVariant)||BOSS_VARIANTS[0];
  if(v&&v.fn){v.fn(e,dt,a,dToP);refreshBossBar(e);return;}
  updateOvermindBoss(e,dt,a,dToP);
  refreshBossBar(e);
}

// Legacy OVERMIND boss logic — preserves the original multi-pattern behavior.
function updateOvermindBoss(e,dt,a,dToP){e.phase+=dt*0.04;
  const pct = e.hp / e.maxHp;
  let newPhase = 1;
  if (pct < 0.10) {
    newPhase = 4;
  } else if (pct < 0.33) {
    newPhase = 3;
  } else if (pct < 0.66) {
    newPhase = 2;
  }
  if (!e.currentPhase) e.currentPhase = 1;
  if (newPhase > e.currentPhase) {
    e.currentPhase = newPhase;
    e.flash = 20;
    flashScreen('#ff2b2b', 0.15, 0.01);
    floatText(e.x, e.y - e.r - 20, `PHASE ${newPhase === 4 ? "BERSERKER" : newPhase} ACTIVATED!`, '#ff2b2b', true);
    SFX.boss();
    // Trigger fullscreen laser glitch wipe on phase transition.
    // L-HIGH-7 FIX: don't overwrite a scene-transition formWipe (which has lead/committed
    // fields that tickSceneTransition relies on). Skip the visual if a transition is in flight.
    if(transitionTimer<=0 && !__npTransitionGameplayHold) formWipe={t:0,duration:1400};
  }

  const bPhase = e.currentPhase || 1;
  let spdMul = 1;
  let dmgMul = 1;
  if (bPhase === 2) {
    spdMul = 1.15;
    dmgMul = 1.15;
  } else if (bPhase === 3) {
    spdMul = 1.4;
    dmgMul = 1.35;
  } else if (bPhase === 4) {
    spdMul = 1.95;
    dmgMul = 1.7;
  }

  const want=dToP<260?-0.5:dToP>520?1:0.3;
  e.x+=(Math.cos(a)*e.spd*spdMul*want+e.kx)*dt;e.y+=(Math.sin(a)*e.spd*spdMul*want+e.ky)*dt;e.kx*=0.9;e.ky*=0.9;
  if(e.skillT>0&&e.skillT<=600&&!e._prepped){e._prepped=true;SFX.nomana();shake(5);ring(e.x,e.y,'#ff2b2b',e.r,e.r+120,20);}

  if(e.skillT<=0){
    e._prepped=false;
    let skillCd = 2700;
    if (bPhase === 2) skillCd = 2000;
    else if (bPhase === 3) skillCd = 1400;
    else if (bPhase === 4) skillCd = 800;
    e.skillT = skillCd;

    let pat = randi(0, 4);
    if (bPhase === 4) {
      pat = randi(4, 6);
    } else if (bPhase === 2) {
      if (Math.random() < 0.4) pat = 6;
    }

    if(pat===0){
      const n = bPhase === 3 ? 24 : 15;
      for(let i=0;i<n;i++) enemyShot(e.x,e.y,i/n*TAU,3.6 * spdMul,e.dmg*0.5*dmgMul,'#ff7b00');
      ring(e.x,e.y,'#ff7b00',e.r,e.r+30,20);
      SFX.skill();
    }
    else if(pat===1){
      const numShots = bPhase === 3 ? 7 : 5;
      for(let i=-Math.floor(numShots/2);i<=Math.floor(numShots/2);i++) {
        enemyShot(e.x,e.y,a+i*0.18,4.4 * spdMul,e.dmg*0.6*dmgMul,'#ff2b2b');
      }
      SFX.gun();
    }
    else if(pat===2){
      e.kx+=Math.cos(a)*15 * spdMul;e.ky+=Math.sin(a)*15 * spdMul;
      burst(e.x,e.y,'#ff2b2b',16,7,30);shake(8);SFX.boss();
    }
    else if(pat===3){
      const numSpirals = bPhase === 3 ? 12 : 8;
      for(let i=0;i<numSpirals;i++){const sa=e.phase+i/numSpirals*TAU;enemyShot(e.x,e.y,sa,3 * spdMul,e.dmg*0.4*dmgMul,'#ff5500');}
      SFX.skill();
    }
    else if(pat===4){
      for(let i=0;i<12;i++){const sa=e.phase+i/12*TAU;enemyShot(e.x,e.y,sa,4.5,e.dmg*0.5*dmgMul,'#ff0033');}
      ring(e.x,e.y,'#ff0033',e.r,e.r+40,25);
      SFX.skill();
    }
    else if(pat===5){
      e.kx+=Math.cos(a)*22;e.ky+=Math.sin(a)*22;
      burst(e.x,e.y,'#ff0000',20,10,35);shake(12);SFX.boss();
    }
    else if(pat===6){
      const savedRunId=runId;
      for(let i=0;i<3;i++) {
        const tid=setTimeout(()=>{
          // M-HIGH-1 FIX: splice tid on fire so __bossTimeouts doesn't accumulate.
          if(window.__bossTimeouts){const idx=window.__bossTimeouts.indexOf(tid);if(idx>=0)window.__bossTimeouts.splice(idx,1);}
          if(savedRunId===runId && bossActive && e && e.hp > 0 && !window.__cgIsAdPlaying && !window.__cgAdPending && state==='playing') {
            enemyShot(e.x,e.y,Math.atan2(player.y-e.y,player.x-e.x),5.5,e.dmg*0.4*dmgMul,'#ffd000');
            SFX.gun();
          }
        }, i * 150);
        if(window.__bossTimeouts) window.__bossTimeouts.push(tid);
      }
    }
  }
}

function updateMiniBoss(e,dt,a,dToP){e.phase+=dt*0.05;
  const want=dToP<200?-0.5:dToP>400?1:0.3;e.x+=(Math.cos(a)*e.spd*want+e.kx)*dt;e.y+=(Math.sin(a)*e.spd*want+e.ky)*dt;e.kx*=0.9;e.ky*=0.9;
  if(e.skillT<=0){e.skillT=rand(2000,3500);const pat=randi(0,3);
    if(pat===0){for(let i=0;i<10;i++)enemyShot(e.x,e.y,i/10*TAU,3,e.dmg*0.4,'#ff5500');ring(e.x,e.y,'#ff5500',e.r,e.r+20,16);SFX.skill();}
    else if(pat===1){for(let i=-1;i<=1;i++)enemyShot(e.x,e.y,a+i*0.2,5,e.dmg*0.6,'#ff2b2b');SFX.gun();}
    else{e.kx+=Math.cos(a)*8;e.ky+=Math.sin(a)*8;burst(e.x,e.y,'#ff5500',10,5,22);shake(5);}}}

function updateCutscene(dt){cutscene.t-=dt*16.67/max(slowmo,0.01);slowmo=lerp(slowmo,0.15,0.1);
  zoom=lerp(zoom,1.5,0.06);cam.x=lerp(cam.x,cutscene.x,0.06);cam.y=lerp(cam.y,cutscene.y,0.06);
  camShake=Math.max(camShake,8+Math.sin(cutscene.t*0.05)*6);
  if(Math.random()<0.4)burst(cutscene.x+rand(-60,60),cutscene.y+rand(-60,60),['#ff7b00','#ffd000','#fff'][randi(0,3)],10,12,60);
  if(cutscene.t%140<dt*16.67)ring(cutscene.x,cutscene.y,'#ff7b00',10,300,30);
  for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=0.92;p.vy*=0.92;p.life-=dt;if(p.life<=0){particles.splice(i,1);freeParticle(p);}}
  for(let i=shocks.length-1;i>=0;i--){const s=shocks[i];s.life-=dt;s.r=lerp(s.r0,s.r1,1-s.life/s.maxLife);if(s.life<=0)shocks.splice(i,1);}
  if(cutscene.t<=0){const cx=cutscene.x,cy=cutscene.y;cutscene=null;slowmo=1;
    burst(cx,cy,'#fff',60,16,50);for(let i=0;i<30&&orbs.length<CAP_ORBS;i++){const o=getOrb();o.x=cx+rand(-50,50);o.y=cy+rand(-50,50);o.val=4;orbs.push(o);}
    const runCutsceneWaveTransition = () => {
      if(player.passives&&player.passives.grind_hp){player.maxHp+=2;player.hp=Math.min(player.maxHp,player.hp+2);floatText(player.x,player.y-48,'+2 MAX HP','#16c98a',false);}waveTime=0;waveNum++;__npTrackDailyContract('wave',waveNum);setPhase();if(waveNum>=5)unlockAchievement('wave5');if(waveNum>=10)unlockAchievement('wave10');if(waveNum>=20)unlockAchievement('wave20');
      // BUG #002 FIX: happyTime on wave clear
      if(typeof window.__cgHappyTime==='function')window.__cgHappyTime();
      const wt=document.getElementById('waveTransition');
      const phaseText = isNight ? TT('NIGHT') : TT('DAY');
      wt.textContent='WAVE '+waveNum+' · '+phaseText;wt.classList.remove('show');void wt.offsetWidth;wt.classList.add('show');flashScreen('#1fb6c9',0.12,0.015);player.hp=min(player.maxHp,player.hp+player.maxHp*0.05);
      if(waveNum%BOSS_EVERY===0)startBossWave();
      triggerLevelUp(true);
      last = performance.now();
    };
    if (typeof window.requestMidgameAd === 'function') {
      window.requestMidgameAd(runCutsceneWaveTransition);
    } else {
      runCutsceneWaveTransition();
    }
  }}

let _killDepth=0;
// Score multiplier per difficulty, hoisted out of the per-kill path (it used to
// be a fresh 4-element array literal on EVERY kill).
const __npScoreDiffMul=[0.8,1,1.5,2.5];
// Accepts the enemy object or its index in `enemies`. Callers that only held the
// object (grid-query hits, turret targets, DoT victims) used to pay an O(n)
// enemies.indexOf scan per kill — O(kills × enemies) on a crowded frame. The
// object form checks membership in O(1) via the enemyListVersion stamp; see the
// declaration in src/05 for why the stamp is exactly equivalent to indexOf>=0.
function killEnemy(eOrIdx){
  const byIdx=typeof eOrIdx==='number';
  const e=byIdx?enemies[eOrIdx]:eOrIdx;
  if(!e||e.dead)return;
  if(byIdx){if(enemies[eOrIdx]!==e)return;}
  else if(e._elistV!==enemyListVersion)return;
  e.dead=true;e.hp=0;stats.kills++;__npTrackDailyContract('kills',1);SFX.kill();if(!player)return; // defensive null guard — skip player-dependent effects
  // registerComboKill() runs only with a live player: its reward branches
  // dereference player (xp/mana/dmgBuff), so counting a kill for a missing
  // player would throw before any guard could help.
  registerComboKill();
  const src=e.lastHitSource||'unknown';
  trackQuestEvent('kill',{source:src,elite:e.elite,miniboss:e.type==='miniboss',boss:e.type==='boss',skill:(src==='skill'||src==='turret')});
  trackDPS(e.maxHp);
  if(player.killExplode>0){
    rocketExplode(e.x,e.y,20*player.killExplode,75*player.killExplode,false);
  }
  // Screen flash on kill
  if(e.type==='boss'||e.type==='miniboss')flashScreen('#ff7b00',0.3,0.02);
  else if(e.elite)flashScreen('#ffd000',0.15,0.03);
  if(!firstStrike){firstStrike=true;showBanner('FIRST STRIKE','#ff2b2b');unlockAchievement('first_strike');}
  addStreak();
  dropMaterialsForEnemy(e);
  if(player.luckyCharm&&Math.random()<0.12&&e.type!=='boss'){const luckyMat=MAT_COMMON[randi(0,MAT_COMMON.length)];spawnMaterialPickup(e.x,e.y,luckyMat);floatText(e.x,e.y-24,'LUCKY '+MATERIALS[luckyMat].name,'#16c98a',false);}
  if(player.passives&&player.passives.grind_dmg&&stats.kills>0&&stats.kills%10===0){player.dmg+=0.1;floatText(player.x,player.y-42,'+0.1 DMG','#ffd000',false);}
  // Chain lightning — deferred kills to prevent recursion (spatial grid)
  if(player.chainRange>0&&_killDepth<3){_killDepth++;const gridNear=gridQuery(e.x,e.y,player.chainRange+70);const nearby=[];for(const ne of gridNear){if(ne!==e&&!(ne.dive&&ne.under)&&ne.hp>0&&dist2(ne.x,ne.y,e.x,e.y)<player.chainRange**2)nearby.push(ne);}
    const chainKills=[];for(let ci=0;ci<min(3,nearby.length);ci++){const ce=nearby[ci];const cd=player.dmg*player.chainDmg;
      ce.hp-=cd;ce.flash=6;sparkLine(e.x,e.y,ce.x,ce.y,'#88ddff',6);
      floatText(ce.x,ce.y-ce.r,String(Math.round(cd)),'#88ddff',false);
      if(ce.dead||ce.hp<=0)chainKills.push(ce);}
    for(const ck of chainKills)killEnemy(ck);
    _killDepth--;}
  // Gold economy: ONLY bosses drop gold.
  let goldDrop=0;
  if(e.type==='boss'){
    const D=DIFF[difficulty]||DIFF[1];const base=20+Math.min(60,waveNum*4)+Math.min(40,stats.bossKills*3);goldDrop=Math.round(base*D.boss);goldDrop=Math.min(goldDrop,200);
  }
  if(player.luckyCharm&&goldDrop>0&&Math.random()<0.08){goldDrop=Math.round(goldDrop*1.25);goldDrop=Math.min(goldDrop,200);floatText(e.x,e.y-e.r-20,'LUCKY!','#16c98a',true);}
  if(e.type==='boss'){addGold(goldDrop);if(goldDrop>0)floatText(e.x,e.y-e.r-10,'GOLD +'+goldDrop,'#ffd000',false);}

  if(e.type==='boss'){stats.bossKills++;score+=500;__npTrackDailyContract('score',500);__npTrackDailyContract('bosses',1);SFX.bossdie();unlockAchievement('boss1');
    // BUG #002 FIX: happyTime on boss kill
    if(typeof window.__cgHappyTime==='function')window.__cgHappyTime();
    const cx=e.x,cy=e.y;for(let k=0;k<8;k++)ring(cx,cy,k%2?'#ffd000':'#ff7b00',10,180+k*70,40+k*4);
    burst(cx,cy,'#ff7b00',100,16,90);burst(cx,cy,'#fff',40,12,55);shake(30);
    cv.classList.remove('freeze');void cv.offsetWidth;cv.classList.add('freeze');
    setTimeout(()=>cv.classList.remove('freeze'),150);hitStop=max(hitStop,6);
    e.dead=true;e.hp=0;bossActive=false;bossRef=null;(document.getElementById('bossBar')||__npNullEl).classList.remove('show');
    // Record the kill. The *Spawned flags mean "this encounter has begun", which
    // is true both while the boss is alive and after it dies - restore can only
    // tell the two apart with an explicit defeated marker.
    if(gameMode==='adventure'){
      // Prefer the encounter recorded on the entity itself. Fall back to the old
      // inference only for a boss spawned before this field existed (e.g. a save
      // taken by an older build and restored mid-fight), so those saves still
      // behave exactly as they used to.
      const enc=e.advEncounter;
      if(enc===1)window.__advBoss1Defeated=true;
      else if(enc===2)window.__advBoss2Defeated=true;
      else if(!window.__advBoss2Spawned)window.__advBoss1Defeated=true;
      else window.__advBoss2Defeated=true;
    }
    // Clear any deferred boss-attack setTimeouts so they cannot fire after death.
    clearBossTimeouts();
    // Clear any lingering boss lasers from this boss.
    if(bossLasers)bossLasers.length=0;
    // Cap boss death cutscene to 4s for crisp pacing.
    cutscene={t:4000,x:cx,y:cy};
    for(let i=0;i<24&&orbs.length<CAP_ORBS;i++)spawnXPOrb(cx,cy,5);
    return;}
  if(e.type==='miniboss'){score+=200;__npTrackDailyContract('score',200);
    burst(e.x,e.y,'#ff5500',50,12,70);burst(e.x,e.y,'#fff',20,8,40);ring(e.x,e.y,'#ff5500',e.r,e.r+40,20);shake(15);
    // Drop pickup on miniboss death
    spawnPickup(e.x,e.y);
    // Miniboss gold is handled in the unified gold-drop block above.
    for(let i=0;i<10&&orbs.length<CAP_ORBS;i++)spawnXPOrb(e.x,e.y,4);
    e.dead=true;e.hp=0;return;}
  const diffMul=__npScoreDiffMul[difficulty]||1; // hoisted table: was a fresh 4-element literal per kill
  const scoreEarned=Math.round(e.xp*3*(e.elite?2:1)*diffMul);score+=scoreEarned;__npTrackDailyContract('score',scoreEarned);burst(e.x,e.y,e.col,16,9,50);burst(e.x,e.y,'#fff',6,6,26);ring(e.x,e.y,e.col,e.r,e.r+22,14);shake(4);
  if(e.elite){burst(e.x,e.y,'#ffd000',30,10,60);ring(e.x,e.y,'#ffd000',e.r,e.r+40,20);
    // Elite drops pickup
    if(Math.random()<0.5)spawnPickup(e.x,e.y);}
  // Splitter splits into 2 mini versions. spawnAt() returns null when the
  // enemy cap is reached; this loop used to dereference that result
  // unconditionally (TypeError inside the kill path, i.e. mid-combat).
  if(e.type==='splitter'&&e.r>10){
    for(let si=0;si<2;si++){const sa=rand(0,TAU);const se=spawnAt('grunt',e.x+cos(sa)*20,e.y+sin(sa)*20);
      if(!se)break;
      se.r=e.r*0.6;se.hp=e.maxHp*0.3;se.maxHp=se.hp;se.spd=e.spd*1.3;se.col='#44cccc';se.type='splitter';se.xp=2;
      burst(se.x,se.y,'#44cccc',6,4,16);}
    ring(e.x,e.y,'#44cccc',e.r,e.r+20,12);}
  const drops=Math.max(1,Math.round(e.xp/2));for(let i=0;i<drops;i++){spawnXPOrb(e.x,e.y,e.elite?4:2);}
  e.dead=true;e.hp=0;}

function __npBuildDeathStatsHtml(newRecord){
  const upsParts=[];
  upsParts.push(...Object.entries(stats.upgrades||{}).map(([k,v])=>{const u=[...POOL,...BOSS_SKILL_POOL].find(x=>x.id===k);return u?`${u.nm} x${v}`:k;}));
  upsParts.push(...Object.entries(stats.bossSkillUpgrades||{}).map(([k,v])=>{const u=BOSS_SKILL_POOL.find(x=>x.id===k);return u?`★ ${u.nm} x${v}`:k;}));
  const ups=upsParts.join(' · ')||'None';
  const s=Math.floor(gameTime/1000);const tm=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
  return `<div class="row"><b>${TT('SCORE')}</b><span>${score}${newRecord?' ★':''}</span></div><div class="row"><b>${L('WAVE')}</b><span>${waveNum}</span></div>
    <div class="row"><b>${TT('TIME')}</b><span>${tm}</span></div><div class="row"><b>${TT('LEVEL')}</b><span>${player.level}</span></div>
    <div class="row"><b>${TT('KILLS')}</b><span>${stats.kills}</span></div><div class="row"><b>${TT('BOSSES')}</b><span>${stats.bossKills}</span></div>
    <div class="row"><b>${TT('DMG DEALT')}</b><span>${Math.round(stats.dmgDealt)}</span></div><div class="row"><b>${TT('DMG TAKEN')}</b><span>${Math.round(stats.dmgTaken)}</span></div>
    <div class="row"><b>${TT('Gold Earned')}</b><span>${stats.goldEarned}</span></div><div class="row"><b>${TT('MAX COMBO')}</b><span>${stats.maxCombo}</span></div>
    <div class="row"><b>${TT('DIFFICULTY')}</b><span>${TT(DIFF[difficulty].name)}</span></div>${__npArchiveRankRowHtml()}${__npKillerRowHtml()}<div class="up">${TT('UPGRADES')}: ${ups==='None'?TT('None'):ups}</div>`;
}
// The single largest contributor to the damage that reached hp, which is the nearest
// honest answer to "what killed me". Percentages are of stats.dmgTaken (the same
// counter the row above shows), so they always sum to 100 % and never contradict it.
function __npTopDamageCause(){
  const t=stats&&stats.dmgByCause;if(!t)return null;
  let best=null,bestV=0;
  for(let i=0;i<DMG_CAUSES.length;i++){const c=DMG_CAUSES[i];const v=Number(t[c])||0;if(v>bestV){bestV=v;best=c;}}
  return best&&bestV>0?{cause:best,amount:bestV}:null;
}
// A run that entered the bounded top-5 archive says so on the death screen,
// so a new high score is distinguishable from "a good run that ranked #3".
function __npArchiveRankRowHtml(){
  return __npLastRunRank>0?`<div class="row"><b>${TT('ARCHIVE RANK')}</b><span>#${__npLastRunRank}</span></div>`:'';
}
// Upgrade of the single "KILLED BY" row: the top three contributors are listed
// with their share of the SAME dmgTaken total printed above, so the percentages
// can never contradict the damage row. Causes come from the fixed DMG_CAUSES
// table; escaping keeps the template safe if a translation is ever edited.
function __npKillerRowHtml(){
  const top=__npTopDamageCause();if(!top)return '';
  const total=Number(stats.dmgTaken)>0?stats.dmgTaken:0;
  const share=total>0?Math.round(top.amount/total*100):0;
  let html=`<div class="row"><b>${TT('KILLED BY')}</b><span>${__npEsc(TT(top.cause))} · ${share}%</span></div>`;
  const t=stats.dmgByCause||{};const rows=[];
  for(let i=0;i<DMG_CAUSES.length;i++){const c=DMG_CAUSES[i],v=Number(t[c])||0;if(v>0)rows.push({c,v});}
  rows.sort((a,b)=>b.v-a.v);
  if(rows.length>1){
    const parts=rows.slice(0,3).map(r=>`${__npEsc(TT(r.c))} ${total>0?Math.round(r.v/total*100):0}%`);
    html+=`<div class="row"><b>${TT('DAMAGE BREAKDOWN')}</b><span>${parts.join(' · ')}</span></div>`;
  }
  return html;
}
// Personal-best delta: the death screen used to show a bare score, so a player who beat
// their record by 3 points and one who lost to it by 40 000 read the same. `highScore`
// has already absorbed this run by the time the overlay renders, so the previous best
// is the value recorded before die() updated it (see __npPrevBest).
let __npPrevBest=null;
function __npRecordPrevBest(){__npPrevBest=highScore;}
function __npBestDelta(){
  if(!Number.isFinite(__npPrevBest))return null;
  const d=score-__npPrevBest;
  return {prev:__npPrevBest,delta:d};
}
function showDeathOverlay(newRecord){
  const ov=document.getElementById('deathOverlay');
  const ds=document.getElementById('deathStats');
  const title=document.getElementById('deathTitle');
  const sub=document.getElementById('deathSubtitle');
  if(title) title.textContent=TT('TERMINATED');
  if(sub){
    // Previous best is 0 for a first-ever run: showing "+N vs BEST" there would be
    // meaningless noise, so the delta only appears once a real record exists.
    const bd=__npBestDelta();
    const dText=(bd&&bd.prev>0)?' · '+(bd.delta>=0?'+':'')+Math.round(bd.delta)+' '+TT('VS BEST'):'';
    sub.textContent=TT('SIGNAL LOST')+(newRecord?' · '+TT('NEW RECORD'):'')+dText;
  }
  if(ds) ds.innerHTML=__npBuildDeathStatsHtml(newRecord);
  if(ov){ov.classList.add('show');ov.style.display='flex';ov.setAttribute('aria-hidden','false');}
  const sp=document.getElementById('splash');if(sp){sp.classList.add('hide');sp.classList.remove('behind');}
}
function hideDeathOverlay(){const ov=document.getElementById('deathOverlay');if(ov){ov.classList.remove('show');ov.style.display='none';ov.setAttribute('aria-hidden','true');}__npClearVignette();}
// Death is the single owner of the "run is over" transition, so it is also where hp
// is floored: leavers like damagePlayer() and weatherDamage() subtract without
// clamping, and a lethal hit larger than the remaining hull (a 120 hit into 5 hp, a
// tank body-slam, a meteor tick) left a NEGATIVE hull on the corpse for every later
// reader (death stats, pause summary, revive maths on the next run). The floor runs
// before the re-entrancy guard so it is idempotent, and here rather than in each
// subtractor so a future damage source cannot reintroduce the gap.
function die(){if(player)player.hp=max(0,player.hp);if(state==='dead')return;const d=1200;
// A run can end inside the 1200 ms ENTRY wipe (or any other pending scene
// transition). startFreshRun() arms SceneManager.nextState='playing' and an
// onCommit callback; tickSceneTransition() commits those at the end of THIS
// death wipe unless they are discarded here — which used to set state back to
// 'playing' ~1 s after the death screen appeared, with the player still at 0
// HP. backToMenu() already discards them for the same reason; death is the
// other owner of a run-ending wipe and must do the same.
SceneManager.nextState=null;SceneManager.onCommit=null;__npTransitionGameplayHold=false;
formWipe={t:0,duration:d,lead:196,committed:false};transitionTimer=d;SceneManager.duration=d;state='dead';mouse.down=false;resetInput();clearBossTimeouts();syncMobileUI();
// updateHUD() (which owns the low-HP vignette) only runs while state==='playing',
// so without this the red damage vignette stayed on screen for the whole death
// screen and the cached class state went stale. Clear both here.
__npClearVignette();__npSetSlowVignette(false);burst(player.x,player.y,'#e0418a',50,10,80);shake(20);cutscene=null;slowmo=1;zoom=1;
  // the cutscene drove zoom to 1.5; culling may already have refreshed the shared
  // transform cache this frame, so mark it dirty or the death frame draws the arena
  // with the cutscene's coefficients while the game is logically back at zoom 1
  __npW2SDirty=true;
  // Snapshot the old best BEFORE the record test, so the overlay can state the
  // distance to it; highScore absorbs this run two lines later.
  __npRecordPrevBest();
  const newRecord=score>highScore;if(newRecord){highScore=score;submitCrazyGamesScoreSafe(score);}
  saveProfile();
  // The death screen is the single "run over" owner, so it also archives the
  // run. __npRecordCompletedRun reduces the live state to a bounded, validated
  // record and returns its rank in the top-5 (0 when it did not place).
  __npRecordCompletedRun({score,wave:waveNum,kills:stats.kills,time:Math.floor(gameTime/1000),mode:gameMode,map:selectedAdventureMap,difficulty,victory:false,shipClass:player&&player.shipClass||'balanced',cause:(__npTopDamageCause()||{}).cause||'unknown'});
  clearRunSave();
  (document.getElementById('bossBar')||__npNullEl).classList.remove('show');
  flashScreen('#ff0000',0.4,0.01);
  showDeathOverlay(newRecord);
  updateHighscoreDisplay(newRecord?' ★ '+TT('NEW RECORD')+'!':'');
  if(state==='dead'&&typeof triggerGameOverAdUI==='function') triggerGameOverAdUI();
}


