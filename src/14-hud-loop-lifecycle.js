// One ring implementation for both the renderer and the tests: if the read index were
// duplicated in a test hook, an off-by-one in the renderer would go unnoticed.
function __npCursorTrailPush(x,y){
  const tr=mouse.trail;
  if(!tr.slots){tr.slots=new Array(8);for(let i=0;i<8;i++)tr.slots[i]={x:0,y:0};tr.head=0;tr.len=0;}
  tr.head=(tr.head+1)%8;
  if(tr.len<8)tr.len++;
  const p=tr.slots[tr.head];
  p.x=x;p.y=y;
  return tr;
}
function __npCursorTrailStart(tr){return (tr.head-tr.len+1+8)%8;}

function drawCursor(){
  if(state==='menu'||mobileMode)return;
  const playing=(state==='playing'||state==='levelup');
  const c=player&&player.weapon==='sword'?'#16c98a':(player&&player.weapon==='rocket'?'#ff7b00':(player&&player.weapon==='rail'?'#8dfcff':'#e0418a'));
  // The trail is a fixed 8-slot record (decide-and-paint in one pass, oldest first):
  // pushing {x,y} and shifting every frame allocated 2 objects/frame at 60 fps. A
  // ROTATING index keeps insertion order without moving elements; `len` distinguishes
  // a partially filled ring (frames 1-8 of a run) from a full one, so the fade ramp
  // still runs from oldest to the newest cursor position.
  const tr=__npCursorTrailPush(mouse.x,mouse.y);
  ctx.globalCompositeOperation='lighter';
  const start=__npCursorTrailStart(tr);
  for(let i=0;i<tr.len;i++){const t=tr.slots[(start+i)%8];const a=i/tr.len*0.35;glow(t.x,t.y,c,8,a);}
  ctx.globalCompositeOperation='source-over';
  if(playing){const rot=gameTime*0.004;ctx.save();ctx.translate(mouse.x,mouse.y);ctx.strokeStyle=c;ctx.lineWidth=2;
    ctx.rotate(rot);for(let i=0;i<4;i++){ctx.beginPath();ctx.arc(0,0,12,i*TAU/4+0.3,i*TAU/4+TAU/4-0.3);ctx.stroke();}
    ctx.rotate(-rot*2);ctx.strokeStyle='rgba(255,255,255,0.6)';ctx.beginPath();ctx.arc(0,0,7,0,TAU);ctx.stroke();ctx.restore();
    ctx.strokeStyle=c;ctx.lineWidth=2;ctx.beginPath();
    ctx.moveTo(mouse.x-16,mouse.y);ctx.lineTo(mouse.x-6,mouse.y);ctx.moveTo(mouse.x+6,mouse.y);ctx.lineTo(mouse.x+16,mouse.y);
    ctx.moveTo(mouse.x,mouse.y-16);ctx.lineTo(mouse.x,mouse.y-6);ctx.moveTo(mouse.x,mouse.y+6);ctx.lineTo(mouse.x,mouse.y+16);ctx.stroke();
    ctx.fillStyle=c;ctx.beginPath();ctx.arc(mouse.x,mouse.y,2,0,TAU);ctx.fill();
  } else {ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(mouse.x,mouse.y,4,0,TAU);ctx.fill();
    ctx.strokeStyle=c;ctx.lineWidth=2;ctx.beginPath();ctx.arc(mouse.x,mouse.y,9,0,TAU);ctx.stroke();}}


let statReturnState='playing';
function statRows(){if(!player)return[];const dashCd=Math.max(0,player.dashCd||0)/1000;return[
  ['HP',Math.round(player.hp)],['Max HP',Math.round(player.maxHp)],['Shield',Math.round(player.shield||0)],['Max Shield',Math.round(player.maxShield||0)],
  ['DMG',Math.round(player.dmg*10)/10],['Crit Chance',Math.round((player.critChance||0)*100)+'%'],['Crit Mult',(player.critMult||2).toFixed(2)+'x'],['Dodge Chance',Math.round((player.dodge||0)*100)+'% / '+Math.round(STAT_LIMITS.dodge*100)+'%'],['Armor',Math.round(player.armor||0)+' / '+STAT_LIMITS.armor],['Lifesteal',(player.lifesteal||0).toFixed(2)+' / '+STAT_LIMITS.lifesteal],['Engineer',(player.engineer||1).toFixed(2)+'x / '+STAT_LIMITS.engineer+'x'],['SPD',player.speed.toFixed(2)],
  ['Dash Cooldown',dashCd.toFixed(1)+'s'],['Mana',Math.round(player.mana)],['Max Mana',Math.round(player.maxMana)],['Mana Regen/s',(player.manaRegen*60).toFixed(1)],
  ['Pierce',player.pierce||0],['Bounce',player.bounce||0],['Multishot',player.multishot||1],['Range',player.range.toFixed(2)+'x'],
  ['Magnet Range',Math.round(player.magnetRange||0)],['Gold Mult',(player.goldMul||1).toFixed(2)+'x'],['XP Mult',(player.xpMul||1).toFixed(2)+'x'],['Thorns',Math.round((player.thorns||0)*100)+'%'],['Kills',stats.kills||0],['Gold Earned',stats.goldEarned||0],['DPS',Math.round(calcDPS())]
];}
function renderStatPanel(){const grid=document.getElementById('statGrid');if(!grid||!player)return;grid.innerHTML='';for(const [k,v] of statRows()){const d=document.createElement('div');d.className='statCell';d.innerHTML=`<b>${TT(k)}</b><span>${v}</span>`;grid.appendChild(d);}drawStatPreview();}
function openStatPanel(){if(!__npCanOpenGameplayPanel())return;const st=document.getElementById('statPanel');if(st&&st.classList.contains('show'))return; // already open — one interaction, one action
statReturnState=state==='playing'?'playing':state;state='paused';resetInput();(document.getElementById('pause')||__npNullEl).classList.remove('show');(document.getElementById('settings')||__npNullEl).classList.remove('show');renderStatPanel();(document.getElementById('statPanel')||__npNullEl).classList.add('show');syncMobileUI();}
function closeStatPanel(){(document.getElementById('statPanel')||__npNullEl).classList.remove('show');resetInput();state=statReturnState==='playing'?'playing':statReturnState;if(state==='playing')resumeGame();else{(document.getElementById('pause')||__npNullEl).classList.add('show');syncMobileUI();}last=performance.now();syncMobileUI();}
function drawStatPreview(){const c=document.getElementById('statPreview');if(!c||!player)return;const g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);const t=Date.now()/600;g.save();g.translate(40,40+Math.sin(t)*5);g.rotate(Math.sin(t*0.7)*0.08);g.fillStyle='rgba(31,182,201,.15)';g.beginPath();g.arc(0,0,30,0,TAU);g.fill();g.fillStyle='#ffae3a';g.beginPath();g.moveTo(-10,-5);g.lineTo(-24,0);g.lineTo(-10,5);g.closePath();g.fill();g.fillStyle='#0e8a6a';g.beginPath();g.moveTo(2,-7);g.lineTo(-8,-14);g.lineTo(-10,-6);g.closePath();g.fill();g.beginPath();g.moveTo(2,7);g.lineTo(-8,14);g.lineTo(-10,6);g.closePath();g.fill();const pc=player.weapon==='gun'?'#1fb6c9':(player.weapon==='rocket'?'#ff7b00':(player.weapon==='rail'?'#8dfcff':'#16c98a'));g.fillStyle=pc;g.beginPath();g.moveTo(18,0);g.lineTo(-10,-11);g.lineTo(-5,0);g.lineTo(-10,11);g.closePath();g.fill();g.strokeStyle='rgba(255,255,255,.65)';g.lineWidth=1.5;g.stroke();g.fillStyle='#fff';g.beginPath();g.arc(2,0,3.8,0,TAU);g.fill();g.fillStyle='#3aa0ff';g.beginPath();g.arc(2,0,2,0,TAU);g.fill();g.restore();}

const _hud={score:document.getElementById('score'),wave:document.getElementById('wave'),timer:document.getElementById('timer'),waveTimer:document.getElementById('waveTimer'),hpFill:document.getElementById('hpFill'),shieldFill:document.getElementById('shieldFill'),mpFill:document.getElementById('mpFill'),xpFill:document.getElementById('xpFill'),lvl:document.getElementById('lvl'),goldEl:document.getElementById('gold'),matEl:document.getElementById('materialsHud'),wcdEl:document.getElementById('weaponCD'),sk:[document.getElementById('sk0'),document.getElementById('sk1'),document.getElementById('sk2'),document.getElementById('sk3'),document.getElementById('sk4')]};
const __npLowHpVignette=document.getElementById('lowHpVignette');
// Single owner of the vignette classes. updateHUD() skips redundant writes using
// these mirrors, so every other code path must go through this function instead
// of touching vignette.classList directly — otherwise the mirror goes stale and
// the class is never re-applied (hideDeathOverlay() used to do exactly that).
let __npVignetteRed=false,__npVignetteGreen=false; // mirror of the vignette classes
function __npSetVignette(red,green){
  if(!__npLowHpVignette)return;
  if(__npVignetteRed!==red){__npLowHpVignette.classList.toggle('red-active',red);__npVignetteRed=red;}
  if(__npVignetteGreen!==green){__npLowHpVignette.classList.toggle('green-fade',green);__npVignetteGreen=green;}
}
function __npClearVignette(){__npSetVignette(false,false);}
const __npBossFill=document.getElementById('bossFill');
// Cache mobile skill buttons once — avoids 5 getElementById calls per frame in updateHUD() mobile branch.
const __npMobileSkillBtns=[document.getElementById('mSkill1'),document.getElementById('mSkill2'),document.getElementById('mSkill3'),document.getElementById('mSkill4'),document.getElementById('mSkill5')];
const __npMobileDashBtn=document.getElementById('mDash');
const __npBannerEl=document.getElementById('banner');
const __npDpsMeterEl=document.getElementById('dpsMeter');
const __npKillCounterEl=document.getElementById('killCounter');
const __npKillCountEl=document.getElementById('killCount');
let __npKillCounterShown=null;
const __npStreakEl=document.getElementById('streak');
// ---------------------------------------------------------------------------
// HUD sub-node cache.
//
// updateHUD() runs every frame. The cooldown layers (.cd / .kb / .mCd /
// .mLetter) are static children of the HUD, so resolving them with
// querySelector on every frame asked the engine for 21 selector matches and
// 38 classList operations per frame even when nothing changed. Measured with
// tests/dom-churn.js before/after: total DOM ops/frame 90.5 -> ~19.
//
// The caches are resolved lazily on first use (the HUD nodes exist at boot) and
// survive the whole session; the markup is static so this cannot go stale.
// ---------------------------------------------------------------------------
// Fixed labels shared by desktop/mobile cooldown UI; updateHUD is hot and must
// not allocate a new five-item array every animation frame.
const __npSkillKeys=Object.freeze(['E','R','F','G','T']);
const __npHudCdLayers=[];
const __npHudKeyLayers=[];
const __npMobileCdLayers=[];
const __npMobileLetterLayers=[];
for(let i=0;i<5;i++){
  const el=_hud.sk[i];
  __npHudCdLayers[i]=el?el.querySelector('.cd'):null;
  __npHudKeyLayers[i]=el?el.querySelector('.kb'):null;
  const mb=__npMobileSkillBtns[i];
  __npMobileCdLayers[i]=mb?mb.querySelector('.mCd'):null;
  __npMobileLetterLayers[i]=mb?mb.querySelector('.mLetter'):null;
}
const __npMobileDashCdLayer=__npMobileDashBtn?__npMobileDashBtn.querySelector('.mCd'):null;
// Mirror of the two state classes on each skill/dash button. updateHUD is the
// only writer of these classes, so a local mirror is authoritative and removes
// 22 classList reads per frame.
const __npSkillBtnState=[];
for(let i=0;i<5;i++)__npSkillBtnState[i]={ready:null,nomana:null};
const __npDashBtnState={ready:null,nomana:null};
// Last written values, so updateHUD can skip redundant DOM/style writes.
const __npHudLast={
  scoreText:null, timerText:null, waveText:null, waveTimerText:null, lvlText:null, goldText:null, matText:null, matLang:null, matValues:[], wcdText:null,
  hpW:null, shieldW:null, mpW:null, xpW:null, comboKey:null,
  skillCdTransform:[], skillCdText:[], plasmaResonance:null, plasmaColor:null,
  // Numeric/state mirrors for the labels below. updateHUD runs every frame:
  // composing 'GOLD n', 'LVL n', 'scaleY(r)' and '1.2s' unconditionally used
  // to allocate ~10 short-lived strings per frame that were then thrown away
  // by the change guard. Comparing the cheap numeric inputs instead composes
  // (and counts) a label only when the rendered value can actually change.
  goldValue:null, goldLang:null, lvlValue:null, lvlLang:null, wcdKey:null, wcdLang:null,
  skillCdRatio:[], skillCdValue:[], skillCdReady:[], skillCdMana:[], skillCdLangs:[],
};
let __npHudFormatCount=0; // deterministic: labels composed since boot (QA probe)
const __npMobileCdLabels=new Array(5).fill(null),__npMobileCdValues=new Array(5).fill(null);
let __npMobileDashLabel=null,__npMobileDashValue=null;
let _prevScore=0,_prevHpLow=false;
function updateHUD(){try{
  const vignette = __npLowHpVignette;
  if(!player){
    __npClearVignette();
    if(__hpRecoverVignetteTimer){clearTimeout(__hpRecoverVignetteTimer);__hpRecoverVignetteTimer=0;}
    _prevHpPct=1;
    return;
  }
  const hpRatio = (player&&player.maxHp>0)?clamp(player.hp/player.maxHp,0,1):1;
  if(vignette){
    // Track the applied classes locally so a steady frame performs zero DOM
    // writes. This branch runs every frame and used to call classList.remove
    // (and sometimes add) unconditionally.
    if(state!=='playing'){
      __npClearVignette();
      if(__hpRecoverVignetteTimer){clearTimeout(__hpRecoverVignetteTimer);__hpRecoverVignetteTimer=0;}
      _prevHpPct=hpRatio;
    }else if(hpRatio < 0.3){
      if(__hpRecoverVignetteTimer){clearTimeout(__hpRecoverVignetteTimer);__hpRecoverVignetteTimer=0;}
      __npSetVignette(true,false);
    }else{
      __npSetVignette(false,__npVignetteGreen);
      if(_prevHpPct < 0.3){
        __npSetVignette(false,false);   // restart the fade animation
        void vignette.offsetWidth;
        __npSetVignette(false,true);
        if(__hpRecoverVignetteTimer)clearTimeout(__hpRecoverVignetteTimer);
        __hpRecoverVignetteTimer=setTimeout(()=>{
          __hpRecoverVignetteTimer=0;
          if(!player||state!=='playing'||player.hp/player.maxHp>=0.3)__npSetVignette(__npVignetteRed,false);
        },2000);
      }
    }
  }
  _prevHpPct = hpRatio;

  if(score!==__npHudLast.scoreText){_hud.score.textContent=score;__npHudLast.scoreText=score;}
  if(score>_prevScore&&score-_prevScore>=20){_hud.score.classList.remove('pop');void _hud.score.offsetWidth;_hud.score.classList.add('pop');}
  _prevScore=score;
  const s=Math.floor(gameTime/1000);
  let timerText, waveText, waveTimerText;
  if(gameMode==='adventure'){
    const rem=Math.max(0,360-s);
    timerText=String(Math.floor(rem/60)).padStart(2,'0')+':'+String(rem%60).padStart(2,'0');
    // I18N FIX: the map name used raw English literals ('MUTATED ZONE' /
    // 'ENDLESS SAHARA') and a raw 'BOSS' tag, so the Vietnamese HUD showed
    // untranslated labels. Route both through the translation tables.
    waveText=(selectedAdventureMap==='mutated'?L('MAP_MUTATED_TITLE'):L('MAP_SAHARA_TITLE'))+(bossActive?' · '+TT('BOSS'):'');
    waveTimerText=L('TIME_LEFT')+': '+(bossActive?L('BOSS_ACTIVE'):rem+'s');
  }else{
    timerText=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
    waveText=L('WAVE')+' '+waveNum+(bossActive?' · '+TT('BOSS'):'');
    const remainingSecs = Math.ceil(Math.max(0, WAVE_LEN - waveTime) / 1000);
    waveTimerText= L('TIME_LEFT')+': '+(bossActive?L('BOSS_ACTIVE'):remainingSecs+'s');
  }
  // Skip the write when the rendered string did not change: every textContent
  // assignment dirties layout for the HUD line even when the value is equal.
  if(timerText!==__npHudLast.timerText){_hud.timer.textContent=timerText;__npHudLast.timerText=timerText;}
  if(waveText!==__npHudLast.waveText){_hud.wave.textContent=waveText;__npHudLast.waveText=waveText;}
  if(waveTimerText!==__npHudLast.waveTimerText){
    if(_hud.waveTimer)_hud.waveTimer.textContent=waveTimerText;
    __npHudLast.waveTimerText=waveTimerText;
  }
  const hpPct=clamp(player.hp/player.maxHp*100,0,100);
  // Widths are quantised to 0.1% — a narrower value is invisible but still
  // costs a style invalidation on every frame.
  const hpW=hpPct.toFixed(1);
  if(hpW!==__npHudLast.hpW){_hud.hpFill.style.width=hpW+'%';__npHudLast.hpW=hpW;}
  const hpLow=hpPct<25;if(hpLow!==_prevHpLow){_hud.hpFill.style.background=hpLow?'linear-gradient(90deg,#ff0000,#ff4444)':'linear-gradient(90deg,#c0003c,#e0418a)';_prevHpLow=hpLow;}
  const shieldW=player.maxShield>0?clamp(player.shield/player.maxShield*100,0,100).toFixed(1):'0';
  if(shieldW!==__npHudLast.shieldW){_hud.shieldFill.style.width=shieldW+'%';__npHudLast.shieldW=shieldW;}
  const mpW=clamp(player.mana/player.maxMana*100,0,100).toFixed(1);
  if(mpW!==__npHudLast.mpW){_hud.mpFill.style.width=mpW+'%';__npHudLast.mpW=mpW;}
  const xpW=clamp(player.xp/player.xpNext*100,0,100).toFixed(1);
  if(xpW!==__npHudLast.xpW){_hud.xpFill.style.width=xpW+'%';__npHudLast.xpW=xpW;}
  // Both labels carry translated words (TT('LVL') -> 'CẤP', TT('GOLD') ->
  // 'VÀNG'), so the cache key includes the locale: without it a language
  // switch left the HUD showing the old language until the number changed.
  if(player.level!==__npHudLast.lvlValue||currentLang!==__npHudLast.lvlLang){
    const lvlText=TT('LVL')+' '+player.level;__npHudFormatCount++;
    if(lvlText!==__npHudLast.lvlText){_hud.lvl.textContent=lvlText;__npHudLast.lvlText=lvlText;}
    __npHudLast.lvlValue=player.level;__npHudLast.lvlLang=currentLang;
  }
  if(gold!==__npHudLast.goldValue||currentLang!==__npHudLast.goldLang){
    const goldText=TT('GOLD')+' '+gold;__npHudFormatCount++;
    if(goldText!==__npHudLast.goldText){_hud.goldEl.textContent=goldText;__npHudLast.goldText=goldText;}
    __npHudLast.goldValue=gold;__npHudLast.goldLang=currentLang;
  }
  if(_hud.matEl){
    const m=ensureMaterials();let changed=__npHudLast.matLang!==currentLang;
    for(let i=0;i<__npMaterialIds.length;i++){const value=m[__npMaterialIds[i]]||0;if(__npHudLast.matValues[i]!==value)changed=true;}
    if(changed){
      let matText='',hasMat=false;
      for(let i=0;i<__npMaterialIds.length;i++){const id=__npMaterialIds[i],value=m[id]||0;if(value>0){if(hasMat)matText+='  ';matText+=TT(MATERIALS[id].name)+' '+value;hasMat=true;}__npHudLast.matValues[i]=value;}
      if(matText!==__npHudLast.matText){_hud.matEl.textContent=matText;__npHudLast.matText=matText;}
      __npHudLast.matLang=currentLang;
    }
  }
  // Weapon cooldown display
  if(_hud.wcdEl){
    // Numeric state key: weapon (0 gun / 1 sword / 2 rocket / 3 rail) * 2 +
    // cooling flag. Avoids composing a label on every frame just to compare it.
    let wcdKey;
    if(player.weapon==='gun')wcdKey=player.fireTimer>0?1:0;
    else if(player.weapon==='sword')wcdKey=player.swordCd>0?3:2;
    else if(player.weapon==='rocket')wcdKey=player.rocketCd>0?5:4;
    else wcdKey=player.railCd>0?7:6;
    if(wcdKey!==__npHudLast.wcdKey||currentLang!==__npHudLast.wcdLang){
      const wcdText=wcdKey===1||wcdKey===5?TT('RELOAD'):wcdKey===3?TT('SWING'):wcdKey===7?TT('CHARGE'):L('READY');
      __npHudFormatCount++;
      if(wcdText!==__npHudLast.wcdText){_hud.wcdEl.textContent=wcdText;__npHudLast.wcdText=wcdText;}
      __npHudLast.wcdKey=wcdKey;__npHudLast.wcdLang=currentLang;
    }
  }
  for(let i=0;i<player.skills.length;i++){
    const sk=player.skills[i];
    if(!sk)continue;
    const el=_hud.sk[i];
    if(!el)continue;
    const ready=sk.t<=0;
    const hasMana=player.mana>=sk.cost;
    const ratio=(sk.cd>0)?clamp(sk.t/sk.cd,0,1):0;
    const isReady=ready&&hasMana;
    const noMana=ready&&!hasMana;
    // Compare against the local mirror instead of reading classList: this is the
    // per-frame path, so a steady frame must do zero DOM class operations.
    if(__npSkillBtnState[i].ready!==isReady){el.classList.toggle('ready',isReady);__npSkillBtnState[i].ready=isReady;}
    if(__npSkillBtnState[i].nomana!==noMana){el.classList.toggle('nomana',noMana);__npSkillBtnState[i].nomana=noMana;}
    const cdLayer=__npHudCdLayers[i];
    // Quantised to 1/1000: a smaller change in the cooldown overlay's height
    // is sub-pixel and cannot be seen, but composing `scaleY(r)` for it every
    // frame allocates a string 60 times a second. The exact numeric value is
    // the cache key; the composed label is only built when it can change.
    const ratioQ=isReady?0:Math.round(ratio*1000)/1000;
    if(cdLayer&&__npHudLast.skillCdRatio[i]!==ratioQ){
      const cdTransform=ratioQ===0?'scaleY(0)':`scaleY(${ratioQ})`;__npHudFormatCount++;
      if(cdTransform!==__npHudLast.skillCdTransform[i]){cdLayer.style.transform=cdTransform;__npHudLast.skillCdTransform[i]=cdTransform;}
      __npHudLast.skillCdRatio[i]=ratioQ;
    }
    const cdEl=__npHudKeyLayers[i];
    // Visible text changes only at 0.1 s boundaries (or on ready/mana/locale
    // transitions), so cache those numeric inputs rather than the string.
    // ONE rounding rule: Math.round(t/100) tenths feeds both the cache key and
    // the label. Deriving the key from `t/100` while formatting with
    // `toFixed(1)` disagreed at values like 1150 ms (11.5 rounds to 12 but
    // toFixed prints 1.1), leaving stale text until the key changed.
    const cdTenths=ready?-1:Math.round(sk.t/100);
    const cdValue=cdTenths;
    if(__npHudLast.skillCdValue[i]!==cdValue||__npHudLast.skillCdReady[i]!==ready||__npHudLast.skillCdMana[i]!==hasMana||__npHudLast.skillCdLangs[i]!==currentLang){
      const cdText=ready?(hasMana?__npSkillKeys[i]:TT('NO MANA')):(Math.max(0,cdTenths)/10).toFixed(1)+'s';
      __npHudFormatCount++;
      if(cdEl&&__npHudLast.skillCdText[i]!==cdText){cdEl.textContent=cdText;__npHudLast.skillCdText[i]=cdText;}
      __npHudLast.skillCdValue[i]=cdValue;__npHudLast.skillCdReady[i]=ready;__npHudLast.skillCdMana[i]=hasMana;__npHudLast.skillCdLangs[i]=currentLang;
    }
  }

  if (mobileMode) {
    for (let i = 0; i < player.skills.length; i++) {
      const sk = player.skills[i];
      if (!sk) continue;
      const mBtn = __npMobileSkillBtns[i];
      if (mBtn) {
        const ready = sk.t <= 0;
        const hasMana = player.mana >= sk.cost;
        const ratio = (sk.cd > 0) ? clamp(sk.t / sk.cd, 0, 1) : 0;
        const cdTenths=ready?-1:Math.round(sk.t/100);
        if(__npMobileCdValues[i]!==cdTenths){
          __npMobileCdLabels[i]=(Math.max(0,cdTenths)/10).toFixed(1)+'s';
          __npMobileCdValues[i]=cdTenths;
          __npHudFormatCount++;
        }
        updateMobileCooldownButton(
          mBtn,
          ready,
          ratio,
          __npMobileCdLabels[i],
          hasMana,
          TT('NO MANA'),
          __npMobileCdLayers[i],
          __npSkillBtnState[i]
        );
        const letter = __npMobileLetterLayers[i];
        if (letter && letter.textContent !== __npSkillKeys[i]) letter.textContent = __npSkillKeys[i];
      }
    }
    const mDashBtn = __npMobileDashBtn;
    if (mDashBtn) {
      const dashReady = player.dashCd <= 0;
      const hasDashMana = player.mana >= MANA_COST.dash;
      const ratio = clamp(Math.max(0, player.dashCd) / 650, 0, 1);
      const dashTenths=dashReady?-1:Math.round(player.dashCd/100);
      if(__npMobileDashValue!==dashTenths){
        __npMobileDashLabel=(Math.max(0,dashTenths)/10).toFixed(1)+'s';
        __npMobileDashValue=dashTenths;
        __npHudFormatCount++;
      }
      updateMobileCooldownButton(mDashBtn, dashReady, ratio, __npMobileDashLabel, hasDashMana, TT('NO MANA'), __npMobileDashCdLayer, __npDashBtnState);
    }
  }  // Plasma Storm slot tints from blue -> deep red to telegraph its kill resonance.
  if(_hud.sk[4]){
    const resonance=plasmaResonance();
    if(resonance!==__npHudLast.plasmaResonance){
      const css=plasmaColor(resonance).css;
      if(css!==__npHudLast.plasmaColor){_hud.sk[4].style.color=css;_hud.sk[4].style.borderColor=css;__npHudLast.plasmaColor=css;}
      __npHudLast.plasmaResonance=resonance;
    }
  }
  updateComboUI();
}catch(_){try{__npClearVignette();}catch(__){}}
}

function updateUpgradeList(){const el=document.getElementById('upgradeList');if(!el)return;el.innerHTML='';
  const entries=Object.entries(stats.upgrades||{});
  entries.slice(0,8).forEach(([k,v])=>{const u=[...POOL,...BOSS_SKILL_POOL].find(x=>x.id===k);if(!u)return;
    const maxed=u.maxLevel&&v>=u.maxLevel;
    const tag=document.createElement('div');tag.className='upTag';tag.textContent=u.nm+(maxed?' MAX':' x'+v);tag.style.borderColor=u.col+'44';tag.style.color=u.col;el.appendChild(tag);});}

function updateOffscreenArrows(){__npOffscreenArrowCount=0;if(!player)return;
  const margin=60;
  for(const e of enemies){if(e.dive&&e.under)continue;if(e.type==='skeleton')continue;
    const sx=w2sx(e.x),sy=w2sy(e.y);
    if(sx<-20||sx>VW+20||sy<-20||sy>VH+20){
      if(__npOffscreenArrowCount>=5)break; // limit arrows to save CPU
      const a=atan2(e.y-player.y,e.x-player.x);
      const edgeX=clamp(sx,margin,VW-margin),edgeY=clamp(sy,margin,VH-margin);
      let col='#ff2b2b';if(e.type==='boss')col=e.col||'#ff7b00';else if(e.type==='miniboss')col='#ff5500';else if(e.elite)col='#ffd000';
      let ar=offscreenArrows[__npOffscreenArrowCount];if(!ar){ar={};offscreenArrows[__npOffscreenArrowCount]=ar;}
      ar.x=edgeX;ar.y=edgeY;ar.a=a;ar.col=col;ar.big=e.type==='boss'||e.type==='miniboss';__npOffscreenArrowCount++;}}}

// Each arrow is a 4-point polygon. It used to cost a save()/restore() pair plus a
// translate+rotate per arrow (2 state + 2 transform ops each, 5.7 state ops per
// frame at the 5-arrow cap). The points are now rotated arithmetically around
// ar.x/ar.y, which needs no context state at all; geometry, alpha and paint
// order are identical (one sin/cos per arrow instead of two matrix ops).
// Extracted so the rotated polygon math is unit-testable: the pre-optimisation
// path rotated the context and drew (sz,0) (-0.6sz,-0.6sz) (-0.3sz,0)
// (-0.6sz,+0.6sz); this must produce the same points, in the same order.
function __npArrowPts(sz,ca,sa){
  const P=__npArrowPtsBuf;
  P[0][0]=sz*ca;P[0][1]=sz*sa;
  P[1][0]=-0.6*sz*ca+0.6*sz*sa;P[1][1]=-0.6*sz*sa-0.6*sz*ca;
  P[2][0]=-0.3*sz*ca;P[2][1]=-0.3*sz*sa;
  P[3][0]=-0.6*sz*ca-0.6*sz*sa;P[3][1]=-0.6*sz*sa+0.6*sz*ca;
  return P;
}
const __npArrowPtsBuf=[[0,0],[0,0],[0,0],[0,0]];
function drawOffscreenArrows(){if(__npOffscreenArrowCount===0)return;
  const a0=0.5+sin(gameTime*0.005)*0.2;
  ctx.globalAlpha=a0;
  for(let i=0;i<__npOffscreenArrowCount;i++){const ar=offscreenArrows[i];
    const sz=ar.big?12:7;ctx.fillStyle=ar.col;
    const ca=cos(ar.a),sa=sin(ar.a);
    // Local points (sz,0) (-0.6sz,-0.6sz) (-0.3sz,0) (-0.6sz,+0.6sz) rotated by ar.a.
    const pts=__npArrowPts(sz,ca,sa);
    ctx.beginPath();
    ctx.moveTo(ar.x+pts[0][0],ar.y+pts[0][1]);
    ctx.lineTo(ar.x+pts[1][0],ar.y+pts[1][1]);
    ctx.lineTo(ar.x+pts[2][0],ar.y+pts[2][1]);
    ctx.lineTo(ar.x+pts[3][0],ar.y+pts[3][1]);
    ctx.closePath();ctx.fill();}
  ctx.globalAlpha=1;}

function drawScreenFlash(){if(screenFlash.alpha<=0)return;
  ctx.fillStyle=screenFlash.color;ctx.globalAlpha=screenFlash.alpha;ctx.fillRect(0,0,VW,VH);ctx.globalAlpha=1;
  screenFlash.alpha=max(0,screenFlash.alpha-screenFlash.decay);}

function __npHandleAutoSaveOnUnload(){
  if(__npSuppressAutoSave) return;
  if(state==='playing'||state==='paused')saveRunState({force:true});
  else if(state==='dead')clearRunSave();
  saveProfile();
  window.saveSettings();
}
addEventListener('beforeunload',__npHandleAutoSaveOnUnload,{capture:true});
addEventListener('pagehide',__npHandleAutoSaveOnUnload,{capture:true});
let last=performance.now();let fpsFrameAcc=0,fpsRealAcc=0,displayFps=60;
let metricsTimer=0;
const __npStatPanelEl=document.getElementById('statPanel');
const __npFpsCounterEl=document.getElementById('fpsCounter'); // cache: avoids DOM lookup every 250ms
function loop(now){if(!Number.isFinite(now))now=performance.now();if(!Number.isFinite(last))last=now;const rawDtMs=Math.min(Math.max(0,now-last),50);const realDtMs=Math.max(0,now-last); // unclamped real elapsed — used ONLY for honest FPS measurement
let dt=Math.min(rawDtMs/16.67,3);if(!Number.isFinite(dt))dt=1;last=now;
  // Invalidate the cached world->screen / viewport coefficients once per frame;
  // the first transform call in the frame recomputes them. See __npViewRefresh().
  __npW2SDirty=true;
  fpsRealAcc+=realDtMs;fpsFrameAcc++;if(fpsRealAcc>=250){displayFps=Math.max(1,Math.round((fpsFrameAcc*1000)/fpsRealAcc));dynParticleCap=displayFps>=55?400:displayFps>=45?300:displayFps>=35?220:160;fpsFrameAcc=0;fpsRealAcc=0;if(__npFpsCounterEl)__npFpsCounterEl.textContent=displayFps+' FPS';}
  // Adaptive low quality mode: if FPS stays below 30, disable expensive effects
  if(displayFps<30)lowFpsTimer+=dt;else lowFpsTimer=Math.max(0,lowFpsTimer-dt*0.5);
  const wasLow=lowQuality;lowQuality=lowFpsTimer>60;
  if(lowQuality!==wasLow){/* adaptive quality toggled */}
  if(++metricsTimer>=120)metricsTimer=0;
  syncUIState();
  // CrazyGames: report active gameplay vs any paused/menu/ad state every frame.
  if(typeof window.__cgSyncGameplayState==='function'){
    window.__cgSyncGameplayState(
      state==='playing'
      && !window.__cgIsAdPlaying
      && !window.__cgAdPending
      && !window.__cgResuming
      && !__npTransitionGameplayHold
      && transitionTimer<=0
    );
  }
  if(__npStatPanelEl&&(__npStatPanelEl||__npNullEl).classList.contains('show')){if(metricsTimer%15===0)renderStatPanel();else drawStatPreview();}
  tickSceneTransition(dt);
  if(!ctx||!bgx){requestAnimationFrame(loop);return;}
  if(state==='menu'||state==='dead')renderBG();else{bgx.fillStyle=selectedAdventureMap==='sahara'?'#c9812f':'#02010a';bgx.fillRect(0,0,VW,VH);}
  // Game logic and physics always run at full speed (independent of FPS cap).
  if(state==='playing'&&!window.__cgIsAdPlaying&&!window.__cgAdPending&&!window.__cgResuming && !__npTransitionGameplayHold){const sdt=dt*slowmo;if(hitStop>0)hitStop-=dt;else update(sdt);updateHUD();updateOffscreenArrows();
  }
  // FPS cap throttles ONLY render calls — game logic runs full speed regardless.
  // Logic and render use separate baselines: `last` is the logic timestamp
  // (used to compute dt, clamped to 50ms so a stall cannot teleport entities),
  // `lastRenderTs` is the render timestamp (used to throttle draw calls). Both
  // are real-time, so a long stall cannot cause a catch-up burst of renders —
  // rAF only fires once per frame and we only render when shouldRender is true.
  const capInterval=fpsCap>0?(1000/fpsCap):0;
  const renderElapsed=now-lastRenderTs;
  const shouldRender=(capInterval<=0)||(renderElapsed>=capInterval)||(lastRenderTs===0);
  if(shouldRender){
    lastRenderTs=now;
    if(state!=='menu' || transitionTimer>0 || formWipe){
      render();
      if(typeof window.__npLastWeatherTs === 'undefined') window.__npLastWeatherTs = now;
      const wdt = Math.min((now - window.__npLastWeatherTs) / 16.67, 3);
      window.__npLastWeatherTs = now;
      drawWeather(wdt);
    }else{
      if(ctx)ctx.clearRect(0,0,VW,VH);
      if(rainCtx)rainCtx.clearRect(0,0,rainCv.width,rainCv.height);
    }
    
    // Always check transition in loop if shouldRender to ensure it's on top of everything
    if (transitionTimer > 0) {
      const duration = SceneManager.duration || 1200;
      const progress = clamp(1 - (transitionTimer / duration), 0, 1);
      drawIrisTransition(progress);
    } else if (typeof tx !== 'undefined') {
      tx.clearRect(0, 0, VW, VH);
    }
  }
  if(document.hidden){setTimeout(()=>requestAnimationFrame(loop),500);return;}
  requestAnimationFrame(loop);}


function __npDismissRunPanels(){
  ['pause','settings','shopPanel','craftPanel','statPanel','overlay','diff'].forEach(function(id){
    const el=document.getElementById(id);
    if(el){
      el.classList.remove('show');
      if(id==='diff') el.setAttribute('aria-hidden','true');
    }
  });
}

let gameMode = 'classic'; // 'classic' | 'adventure'
let selectedAdventureMap = 'mutated'; // 'mutated' | 'sahara'
const __NP_ADVENTURE_BADGE_MAX_STACKS=100; // Stackable legacy rewards still need a finite stat ceiling.
function __npSanitizeAdventureBadges(raw){
  const source=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  const count=value=>typeof value==='number'&&Number.isFinite(value)?Math.min(__NP_ADVENTURE_BADGE_MAX_STACKS,Math.max(0,Math.floor(value))):0;
  return{mutated:count(source.mutated),sahara:count(source.sahara)};
}
let advBadges = __npSanitizeAdventureBadges(loadJSON('np_adv_badges', {mutated: 0, sahara: 0}));

function __npSetAdventureMapOpen(open){
  const body=document.body;
  const advEl=document.getElementById('adventureMapSelect');
  const modal=document.getElementById('mapDetailModal');
  body.setAttribute('data-adv-map-open',open?'1':'0');
  if(advEl){
    advEl.hidden=!open;
    advEl.setAttribute('aria-hidden',open?'false':'true');
    advEl.style.display=open?'flex':'none';
  }
  if(!open){
    body.setAttribute('data-map-detail-open','0');
    if(modal){
      modal.hidden=true;
      modal.setAttribute('aria-hidden','true');
      modal.style.display='none';
    }
  }
}
function __npSetAdventureMapDetailOpen(open){
  const body=document.body;
  const modal=document.getElementById('mapDetailModal');
  body.setAttribute('data-map-detail-open',open?'1':'0');
  if(modal){
    modal.hidden=!open;
    modal.setAttribute('aria-hidden',open?'false':'true');
    modal.style.display=open?'flex':'none';
  }
}
function openAdventureMapSelect(){
  if(gameMode!=='adventure') return;
  __npSetAdventureMapOpen(true);
  __npSetAdventureMapDetailOpen(false);
}

function updateShipClassButtons(){
  const title=document.getElementById('shipClassTitle');if(title)title.textContent=L('SELECT_SHIP_CLASS');
  const note=document.getElementById('shipClassNote');if(note)note.textContent=L('SHIP_CLASS_NOTE');
  document.querySelectorAll('.shipClassCard').forEach(btn=>{
    const id=btn.dataset.shipClass;
    if(!__npHasShipClass(id)){btn.disabled=true;btn.setAttribute('aria-pressed','false');return;}
    const nameKey='SHIP_CLASS_'+id.toUpperCase(),name=L(nameKey),description=L(nameKey+'_DESC');
    const nameEl=btn.querySelector('.shipClassName'),descEl=btn.querySelector('.shipClassDesc');
    if(nameEl)nameEl.textContent=name;if(descEl)descEl.textContent=description;
    const selected=id===shipClass;
    btn.classList.toggle('sel',selected);btn.setAttribute('aria-pressed',selected?'true':'false');
    btn.setAttribute('aria-label',name+'. '+description);
  });
}
window.selectShipClass=function(id){
  if(state!=='menu'||!__npHasShipClass(id))return false;
  shipClass=id;updateShipClassButtons();
  if(typeof window.saveSettings==='function')window.saveSettings();
  return true;
};

window.closeAdventureMapDetail = function(){

  __npSetAdventureMapDetailOpen(false);
};

__npSetAdventureMapOpen(false);
__npSetAdventureMapDetailOpen(false);
// Mode-button styling only — split out of selectGameMode so the boot-time
// preference restore (src/15) can reflect the saved mode WITHOUT opening the
// adventure map panel as a side effect.
function applyGameModeStyles(mode){
  const btnC = document.getElementById('btnClassicMode');
  const btnA = document.getElementById('btnAdventureMode');
  if (mode === 'classic') {
    if(btnC){ btnC.style.borderColor = '#16c98a'; btnC.style.color = '#16c98a'; }
    if(btnA){ btnA.style.borderColor = 'rgba(31,182,201,0.4)'; btnA.style.color = '#cde'; }
  } else {
    if(btnC){ btnC.style.borderColor = 'rgba(31,182,201,0.4)'; btnC.style.color = '#cde'; }
    if(btnA){ btnA.style.borderColor = '#ff7b00'; btnA.style.color = '#ff7b00'; }
  }
}
window.selectGameMode = function(mode) {
  gameMode = mode;
  applyGameModeStyles(mode);
  const diffEl = document.getElementById('diff');
  if(diffEl){ diffEl.classList.remove('show'); diffEl.setAttribute('aria-hidden','true'); }
  __npSetAdventureMapDetailOpen(false);
  if (mode === 'classic') {
    __npSetAdventureMapOpen(false);
  } else {
    __npSetAdventureMapOpen(true);
  }
  // FEATURE: remember the chosen mode across sessions (see saveSettings).
  if(typeof window.saveSettings==='function')window.saveSettings();
};

function openDifficultyPanel(){
  const diffEl=document.getElementById('diff');
  if(!diffEl) return;
  diffEl.classList.add('show');
  diffEl.setAttribute('aria-hidden','false');
  const firstBtn=diffEl.querySelector('.dbtn');
  if(firstBtn&&typeof firstBtn.focus==='function') firstBtn.focus({preventScroll:true});
}

function closeDifficultyPanel(){
  const diffEl=document.getElementById('diff');
  if(!diffEl) return;
  diffEl.classList.remove('show');
  diffEl.setAttribute('aria-hidden','true');
}

function confirmDifficultySelection(){
  closeDifficultyPanel();
  window.startFreshRun();
}

window.selectAdventureMap = function(mapId) {
  if(mapId!=='mutated'&&mapId!=='sahara')return false;
  const card=document.querySelector(mapId==='sahara'?'.advMapCard[data-map="sahara"]':'.advMapCard[data-map="mutated"]');
  const art=card&&card.querySelector('.advMapArt');
  const modal=document.getElementById('mapDetailModal');
  if(!card||!art||!modal)return false;
  selectedAdventureMap = mapId;
  document.querySelectorAll('.advMapCard').forEach(c => c.classList.remove('sel'));
  card.classList.add('sel');

  const box = document.getElementById('mapDetailBox');
  const title = document.getElementById('mapDetailTitle');
  const artWrap = document.getElementById('mapDetailArtWrap');
  const mech = document.getElementById('mapDetailMechanics');
  const btnLaunch = document.getElementById('btnLaunchMap');

  window.initAudio();

  if (mapId === 'mutated') {
    if(box){ box.style.borderColor = '#b06bff'; box.style.boxShadow = '0 0 40px rgba(176,107,255,0.4)'; }
    if(title){ title.textContent = L('MAP_MUTATED_TITLE'); title.style.color = '#b06bff'; }
    if(artWrap) artWrap.innerHTML = art.innerHTML;
    if(mech) mech.innerHTML = L('MAP_MUTATED_MECH');
    if(btnLaunch){ btnLaunch.style.borderColor = '#b06bff'; btnLaunch.style.color = '#b06bff'; }
  } else {
    if(box){ box.style.borderColor = '#ff7b00'; box.style.boxShadow = '0 0 40px rgba(255,123,0,0.4)'; }
    if(title){ title.textContent = L('MAP_SAHARA_TITLE'); title.style.color = '#ff7b00'; }
    if(artWrap) artWrap.innerHTML = art.innerHTML;
    if(mech) mech.innerHTML = L('MAP_SAHARA_MECH');
    if(btnLaunch){ btnLaunch.style.borderColor = '#ff7b00'; btnLaunch.style.color = '#ff7b00'; }
  }
  if(btnLaunch) btnLaunch.onclick = () => {
    __npSetAdventureMapDetailOpen(false);
    window.startFreshRun();
  };
  __npSetAdventureMapDetailOpen(true);
  return true;
};


function winAdventureMode() {
  // Victory is also a run-ending state change. Cancel any pending wipe (the
  // UFO evacuation cutscene can end while an entry/other transition is armed)
  // so a stale 'playing' commit cannot restart the finished run afterwards.
  SceneManager.nextState=null;SceneManager.onCommit=null;__npTransitionGameplayHold=false;
  transitionTimer=0;formWipe=null;
  state = 'dead'; resetInput(); clearBossTimeouts(); syncMobileUI();
  const isMutated = selectedAdventureMap === 'mutated';
  unlockArtifact(isMutated ? 'mutated' : 'sahara');
  if (isMutated) advBadges.mutated=Math.min(__NP_ADVENTURE_BADGE_MAX_STACKS,advBadges.mutated+1);
  else advBadges.sahara=Math.min(__NP_ADVENTURE_BADGE_MAX_STACKS,advBadges.sahara+1);
  saveJSON('np_adv_badges', advBadges);
  const bonusGold = randi(25, 61);
  addGold(bonusGold);
  saveProfile(); clearRunSave();
  // Victory is the other run-ending path; archive it too (ranked like a death,
  // flagged as a win) so the leaderboard is not limited to failed runs.
  __npRecordCompletedRun({score,wave:waveNum,kills:stats.kills,time:Math.floor(gameTime/1000),mode:gameMode,map:selectedAdventureMap,difficulty,victory:true,shipClass:player&&player.shipClass||'balanced',cause:''});

  const badgeName = isMutated ? L('BADGE_MUTATED') : L('BADGE_SAHARA');
  const badgeEffect = isMutated ? L('BADGE_MUTATED_EFF') : L('BADGE_SAHARA_EFF');
  
  const bb=document.getElementById('bossBar');if(bb)bb.classList.remove('show'); const sp = document.getElementById('splash'); if(sp)sp.classList.remove('hide');
  flashScreen('#16c98a', 0.5, 0.01);
  const titleVictory=document.getElementById('title');if(titleVictory){titleVictory.textContent = L('VICTORY');titleVictory.style.animation = 'none';}
  const subVictory=document.getElementById('subtitle');if(subVictory)subVictory.textContent = L('EVACUATION_SUCCESS');
  const diffVictory=document.getElementById('diff');if(diffVictory)diffVictory.style.display = 'none';
  const advSelVictory=document.getElementById('adventureMapSelect');if(advSelVictory)advSelVictory.style.display = 'flex';
  
  updateSplashStatsPanel(`<div class="row" style="grid-column:span 2;text-align:center;color:#16c98a;font-size:16px;font-weight:bold;">${L('VICTORY_ADV')}</div>
    <div class="row" style="grid-column:span 2;text-align:center;color:#ffd000;font-size:14px;">${badgeName} EARNED!</div>
    <div class="row" style="grid-column:span 2;text-align:center;color:#cde;font-size:12px;margin-bottom:8px;">${badgeEffect} (Stackable permanent boost)</div>
    <div class="row"><b>${L('SCORE')}</b><span>${score}</span></div><div class="row"><b>${L('KILLS')}</b><span>${stats.kills}</span></div>
    <div class="row"><b>${L('GOLD_EARNED')}</b><span>${stats.goldEarned} (Bonus: +${bonusGold})</span></div><div class="row"><b>${L('TOTAL_BADGES')}</b><span>Mutated: ${advBadges.mutated} · Sahara: ${advBadges.sahara}</span></div>`, false);
  
  document.getElementById('startBtn').textContent = L('PLAY_AGAIN');
  const dmb = document.getElementById('deathMenuBtn'); if (dmb) dmb.style.display = 'inline-block';
  const msb = document.getElementById('menuShopBtn'); if (msb) msb.style.display = 'none';
  const mst = document.getElementById('menuSettingsBtn'); if (mst) mst.style.display = 'none';
  hideRewardAdUI&&hideRewardAdUI();
}

function startFreshRun(){
  __npLastRunRank=0;__npProvisionalArchiveEntry=null; // a fresh run keeps completed rows but is not a revive of the last one
  window.initAudio();
  window.closeTutorial();
  hideDeathOverlay&&hideDeathOverlay();
  hideRewardAdUI&&hideRewardAdUI();
  hideSplashStatsPanel();
  __npDismissRunPanels();
  __npSetAdventureMapOpen(false);
  __npSetAdventureMapDetailOpen(false);
  const titleEl=document.getElementById('title');if(titleEl) titleEl.style.animation='';
  const dmb=document.getElementById('deathMenuBtn');if(dmb)dmb.style.display='none';
  const deathOv=document.getElementById('deathOverlay');if(deathOv){deathOv.classList.remove('show');deathOv.style.display='none';deathOv.setAttribute('aria-hidden','true');}
  clearRunSave&&clearRunSave();

  // Reset map state & Sahara leak fix
  window.__advBoss1Spawned = false;
  window.__advBoss1Defeated = false;
  window.__advBoss2Defeated = false;
  window.__advBoss2Spawned = false;
  window.__advUFOActive = false;
  window.__advUFOState = null;
  window.__advTwisters = undefined; 
  weather = 'clear';
  eventType = '';

  if (gameMode === 'classic') {
    selectedAdventureMap = null;
  } else {
    difficulty = 1; // Mặc định Normal
  }

  window.newGame();
  state='playing';
  last=performance.now();
  const splash=document.getElementById('splash');if(splash){splash.classList.add('hide');splash.classList.remove('behind');}
  document.body.setAttribute('data-state', state);
  syncSplashVisibility();
  syncMobileUI();
  refreshHowto();
  window.updateSettingsButtons();

  SceneManager.transitionTo('playing',{duration:1200,onCommit:()=>{state='playing';last=performance.now();syncSplashVisibility();syncMobileUI();}});
}

function restartRunFromPause(){
  if(window.__cgIsAdPlaying||window.__cgAdPending) return;
  const msg=L('RESTART_RUN');
  // BUG #004 fix: use custom dialog instead of confirm() (blocked in cross-origin iframe)
  if(typeof window.showConfirmDialog==='function'){
    window.showConfirmDialog(msg, ()=>{__npDismissRunPanels();window.startFreshRun();},
      {yesLabel:L('SURE'), noLabel:L('CANCEL')});
  } else {
    // Fallback for environments where dialog init failed
    __npDismissRunPanels();window.startFreshRun();
  }
}

const __npRunSaveKey='np_runSave_v5';
const __npRunSaveVersion=3; // v3: persists gameMode, selectedAdventureMap and adventure progression flags. v2 snapshots are invalidated safely (no silent restore of incompatible data).
const __npMaterialPityKillThreshold=18;
let __npMaterialPityKills=0;
const __npMaterialPityMs=15000;
const __npAutoSaveMs=45000;
const __npDismantleHoldMs=450;
const __npDismantleRange=92;
const __npSkyStates={
  day:{
    top:'#7ddcff',mid:'#3aa0ff',bottom:'#02010a',
    sun:'#ffd86b',glow:'#ffcf66',
    stars:0.15,
    moon:false
  },
  sunset:{
    top:'#ff7b5c',mid:'#ff3b7a',bottom:'#15051e',
    sun:'#ff7b5c',glow:'#ffd0b0',
    stars:0.45,
    moon:false
  },
  night:{
    top:'#180828',mid:'#090516',bottom:'#02010a',
    sun:'#d8e8ff',glow:'#9fb0ff',
    stars:0.95,
    moon:true
  }
};
let __npSky={state:'day',target:'day',blend:1,elapsed:0,transition:0,seed:0};
let __npMenuBgLastTs=performance.now();
let __npAutoSaveAcc=0;
let __npMaterialPityAcc=0;
let __npDismantleHold=0;
let __npDismantleHintAcc=0;
let __npSavedSnapshotCache=null;

function clamp01(v){return v<0?0:v>1?1:v;}
function __npHexColorToRgb(hex){
  if(hex.length===4){const n=parseInt(hex.slice(1),16);return (((n>>8)&15)*17<<16)|(((n>>4)&15)*17<<8)|((n&15)*17);}
  return parseInt(hex.slice(1,7),16);
}
function lerpColor(a,b,t){
  const pa=__npHexColorToRgb(a),pb=__npHexColorToRgb(b);
  const r=Math.round(((pa>>16)&255)+(((pb>>16)&255)-((pa>>16)&255))*t);
  const g=Math.round(((pa>>8)&255)+(((pb>>8)&255)-((pa>>8)&255))*t);
  const bl=Math.round((pa&255)-((pa&255)-(pb&255))*t);
  return '#'+(0x1000000+(r<<16)+(g<<8)+bl).toString(16).slice(1);
}
/* ==========================================================
   COMPACT RUN SAVE — CrazyGames-safe
   Không dump toàn bộ runtime object. Chỉ lưu checkpoint có thể
   reconstruct an toàn để tránh freeze, quota exceeded, memory bloat.
========================================================== */
let __npLastRunSaveTs=0;
let __npSaveQueued=false;
const __npSaveMinIntervalMs=15000;

function clonePlainSmall(obj,fallback={}){
  if(!obj||typeof obj!=='object')return fallback;
  try{return JSON.parse(JSON.stringify(obj));}catch(_){return fallback;}
}
function __npToFinite(n,fb){n=Number(n);return Number.isFinite(n)?n:fb;}
function __npCompactSaveMeta(snap){
  if(!snap)return null;
  // gameTime/gameMode/selectedAdventureMap are included for the CONTINUE
  // summary label (__npContinueLabel); everything else mirrors the validator.
  return {v:snap.v,t:snap.t,state:snap.state,dead:!!snap.dead,score:snap.score,waveNum:snap.waveNum,gameTime:snap.gameTime,gameMode:snap.gameMode,selectedAdventureMap:snap.selectedAdventureMap,player:{hp:snap.player&&snap.player.hp,level:snap.player&&snap.player.level,skills:snap.player&&snap.player.skills?snap.player.skills:[]}};
}
// FEATURE: the CONTINUE button states what it will resume —
// 'CONTINUE · WAVE 3 · 04:12' for Classic (the wave counter is meaningful
// there), or the map title for Adventure (its wave counter stays at 1 while
// the 6-minute timer runs, so a bare 'WAVE 1' would mislead). Pure formatting
// over the compact meta: no DOM, no storage reads.
function __npContinueLabel(meta){
  const base=TT('CONTINUE');
  if(!meta)return base;
  const totalSecs=Math.max(0,Math.floor((Number(meta.gameTime)||0)/1000));
  const tm=String(Math.floor(totalSecs/60)).padStart(2,'0')+':'+String(totalSecs%60).padStart(2,'0');
  const where=(meta.gameMode==='adventure')
    ? (meta.selectedAdventureMap==='sahara'?L('MAP_SAHARA_TITLE'):L('MAP_MUTATED_TITLE'))
    : L('WAVE')+' '+Math.max(1,Math.floor(Number(meta.waveNum)||1));
  return base+' · '+where+' · '+tm;
}
function __npIsValidSaveMeta(meta){
  return !!meta&&meta.v===__npRunSaveVersion&&meta.dead!==true&&meta.state==='playing'&&Number(meta.waveNum)>=1&&Number(meta.score)>=0&&meta.player&&Number(meta.player.hp)>0;
}
function serializePlayerForSave(p){
  if(!p)return null;
  const materials=clonePlainSmall(p.materials,{bolt:0,screw:0,feather:0,crystal:0,chip:0});
  for(const id of Object.keys(MATERIALS||{})){if(!Number.isFinite(Number(materials[id])))materials[id]=0;}
  return {
    x:__npToFinite(p.x,WORLD/2),y:__npToFinite(p.y,WORLD/2),
    hp:Math.max(1,Math.round(__npToFinite(p.hp,1))),maxHp:Math.max(1,Math.round(__npToFinite(p.maxHp,100))),
    shield:Math.max(0,Math.round(__npToFinite(p.shield,0))),maxShield:Math.max(0,Math.round(__npToFinite(p.maxShield,0))),
    mana:Math.max(0,Math.round(__npToFinite(p.mana,0))),maxMana:Math.max(1,Math.round(__npToFinite(p.maxMana,100))),
    level:Math.max(1,Math.round(__npToFinite(p.level,1))),xp:Math.max(0,Math.round(__npToFinite(p.xp,0))),xpNext:Math.max(1,Math.round(__npToFinite(p.xpNext,10))),
    dmg:__npToFinite(p.dmg,1),speed:__npToFinite(p.speed,1),weapon:p.weapon||'gun',shipClass:__npHasShipClass(p.shipClass)?p.shipClass:'balanced',
    rocketUnlocked:!!p.rocketUnlocked,railUnlocked:!!p.railUnlocked,
    skills:Array.isArray(p.skills)?p.skills.slice(0,5).map(s=>({t:Math.max(0,__npToFinite(s&&s.t,0)),active:Math.max(0,__npToFinite(s&&s.active,0))})):[],
    passives:clonePlainSmall(p.passives,{}),ultimates:clonePlainSmall(p.ultimates,{}),materials,
    weaponsUsed:p.weaponsUsed instanceof Set?Array.from(p.weaponsUsed):(Array.isArray(p.weaponsUsed)?p.weaponsUsed.slice(0,8):['gun']),
    matrixLevel:__npToFinite(p.matrixLevel,0),matrixCd:__npToFinite(p.matrixCd,0),matrixCount:__npToFinite(p.matrixCount,0),
    parasiticLevel:__npToFinite(p.parasiticLevel,0),parasiticCd:__npToFinite(p.parasiticCd,0),parasiticActive:__npToFinite(p.parasiticActive,0),
    ricochetLevel:__npToFinite(p.ricochetLevel,0),ricochetChance:__npToFinite(p.ricochetChance,0.25),ricochetExplosion:__npToFinite(p.ricochetExplosion,1),
    overdriveLevel:__npToFinite(p.overdriveLevel,0)
  };
}
function serializeStatsForSave(s){
  s=s||{};
  // dmgByCause rides along so the death screen can still rank incoming damage after a
  // checkpoint restore (a resumed run keeps the damage it already took in the table).
  //
  // MIGRATION: a v3 save written before this table existed carries dmgTaken but no
  // causes. Leaving it at zero made the "KILLED BY · N%" row divide a partial table by
  // the full total (100 historical damage + 10 bullet damage read "bullet · 9 %"). Any
  // damage the saved causes cannot account for is booked as `unknown`, so the table
  // always sums to dmgTaken and the percentage stays truthful.
  const causes=__npDmgTable();
  if(s.dmgByCause&&typeof s.dmgByCause==='object')for(const k of DMG_CAUSES){if(Number.isFinite(Number(s.dmgByCause[k])))causes[k]=Math.max(0,Number(s.dmgByCause[k]));}
  // The shortfall is ADDED to whatever `unknown` the save already booked, never assigned
  // over it: a table of {bullet:20, unknown:30} against dmgTaken=100 needs 50 more
  // unknown (total 100), not 50 replacing 30 (total 70). Assigning also made repeated
  // serialize/restore round-trips oscillate the bucket between 30 and 50.
  //
  // The invariant this restores is sum(causes) === dmgTaken, which is what the death
  // screen's percentage divides by. Every writer of dmgByCause must preserve it; a
  // deliberately under-counting table cannot survive the round-trip.
  let attributed=0;
  for(const k of DMG_CAUSES)attributed+=causes[k];
  const taken=__npToFinite(s.dmgTaken,0);
  if(taken>attributed)causes.unknown+=taken-attributed;
  return {dmgDealt:__npToFinite(s.dmgDealt,0),dmgTaken:__npToFinite(s.dmgTaken,0),kills:__npToFinite(s.kills,0),bossKills:__npToFinite(s.bossKills,0),upgrades:clonePlainSmall(s.upgrades,{}),bossSkillUpgrades:clonePlainSmall(s.bossSkillUpgrades,{}),goldEarned:__npToFinite(s.goldEarned,0),maxCombo:__npToFinite(s.maxCombo,0),dmgByCause:causes};
}
function serializeTurretsForSave(list){
  if(!Array.isArray(list))return [];
  return list.slice(0,40).filter(t=>t&&typeof t==='object').map(t=>({
    type:t.type||'rapid',x:__npToFinite(t.x,WORLD/2),y:__npToFinite(t.y,WORLD/2),hp:__npToFinite(t.hp,t.maxHp||50),maxHp:__npToFinite(t.maxHp,50),cd:Math.max(0,__npToFinite(t.cd,0)),pulse:0
  }));
}
function reviveRunCollection(arr,convertSetProps){
  if(!Array.isArray(arr))return [];
  return arr.map(item=>{
    if(!item||typeof item!=='object')return item;
    const out=Array.isArray(item)?item.slice():{...item};
    if(convertSetProps){for(const key of convertSetProps){if(Array.isArray(out[key]))out[key]=new Set(out[key]);}}
    return out;
  });
}
function normalizePlayerAfterLoad(){
  if(!player)return;
  player.materials=player.materials||{bolt:0,screw:0,feather:0,crystal:0,chip:0};
  for(const id of Object.keys(MATERIALS||{})){if(!Number.isFinite(Number(player.materials[id])))player.materials[id]=0;}
  player.weaponsUsed=__npSanitizeWeaponsUsed(player.weaponsUsed,player);
  player.passives=player.passives||{};player.ultimates=player.ultimates||{};
  const defaults=[{name:'TIME FRACTURE',cd:24000,cost:MANA_COST.sk0},{name:'NOVA BURST',cd:30000,cost:MANA_COST.sk1},{name:'PHANTOM RUSH',cd:20000,cost:MANA_COST.sk2},{name:'ORBITAL SHIELD',cd:28000,cost:MANA_COST.sk3},{name:'PLASMA STORM',cd:35000,cost:MANA_COST.sk4}];
  const loaded=Array.isArray(player.skills)?player.skills:[];
  player.skills=defaults.map((def,i)=>{const s=(loaded[i]&&typeof loaded[i]==='object')?loaded[i]:{};return {name:def.name,cd:def.cd,cost:def.cost,t:Number.isFinite(Number(s.t))?Number(s.t):0,active:Number.isFinite(Number(s.active))?Number(s.active):0};});
  player.matrixLevel=__npToFinite(player.matrixLevel,0);player.matrixCd=__npToFinite(player.matrixCd,0);player.matrixCount=__npToFinite(player.matrixCount,0);
  player.parasiticLevel=__npToFinite(player.parasiticLevel,0);player.parasiticCd=__npToFinite(player.parasiticCd,0);player.parasiticActive=__npToFinite(player.parasiticActive,0);
  player.ricochetLevel=__npToFinite(player.ricochetLevel,0);player.ricochetChance=__npToFinite(player.ricochetChance,0.25);player.ricochetExplosion=__npToFinite(player.ricochetExplosion,1);
  // ricochetChance is memoised on ricochetLevel (see updatePassiveBoosts). Clearing
  // the stamp here forces the next frame to recompute, so a chance written by a
  // save/load path can never be shadowed by a stale stamp.
  player._ricochetLvl=-1;
  player.overdriveLevel=__npToFinite(player.overdriveLevel,0);player._matCalcTick=player._matCalcTick||0;
}
function isValidSavedRunSnapshot(snap){
  if(!snap||typeof snap!=='object')return false;
  if(snap.v!==__npRunSaveVersion)return false;
  if(snap.dead===true||snap.state!=='playing')return false;
  if(!snap.player||typeof snap.player!=='object')return false;
  if(snap.player.dead===true)return false;
  const hp=Number(snap.player.hp),maxHp=Number(snap.player.maxHp),wave=Number(snap.waveNum),scoreOk=Number.isFinite(Number(snap.score)),goldOk=Number.isFinite(Number(snap.gold));
  if(!Number.isFinite(hp)||hp<=0)return false;
  // A snapshot whose maxHp is missing or non-positive cannot describe a live
  // player: every damage/heal path divides or clamps against it, so restoring
  // one would either kill the player instantly or invert hp/maxHp. Restore also
  // sanitises these, but rejecting them here keeps corrupt records out of the
  // "Continue" path entirely (and out of the save bubble shown in the menu).
  if(!Number.isFinite(maxHp)||maxHp<=0)return false;
  if(!Number.isFinite(wave)||wave<1)return false;
  if(!scoreOk||!goldOk)return false;
  if(!Array.isArray(snap.player.skills)||snap.player.skills.length<5)return false;
  return true;
}
function updateContinueButton(){
  const btn=document.getElementById('continueBtn');if(!btn)return;
  let hasSave=__npIsValidSaveMeta(__npSavedSnapshotCache);
  if(!hasSave){
    const snap=loadSavedRunSnapshot();
    hasSave=!!snap;
    __npSavedSnapshotCache=snap?__npCompactSaveMeta(snap):null;
  }
  btn.style.display=(hasSave&&state!=='dead')?'inline-block':'none';
  btn.disabled=!hasSave;
  btn.setAttribute('aria-hidden',hasSave?'false':'true');
  // Single writer of the button label: it carries the saved-run summary, so it
  // must be rebuilt whenever the cached meta changes (and on language change).
  const label=__npContinueLabel(hasSave?__npSavedSnapshotCache:null);
  if(btn.textContent!==label)btn.textContent=label;
}
function loadSavedRunSnapshot(){
  const raw=loadJSON(__npRunSaveKey,null);
  if(!isValidSavedRunSnapshot(raw)){
    try{__cgRemoveUserData(__npRunSaveKey);}catch(e){}
    return null;
  }
  return raw;
}
function storeSavedRunSnapshot(snap){
  if(!isValidSavedRunSnapshot(snap))return false;
  const ok=saveJSON(__npRunSaveKey,snap);
  __npSavedSnapshotCache=ok?__npCompactSaveMeta(snap):null;
  updateContinueButton();
  return ok;
}
let __npSaveIdleId=null;
let __npSaveTimeoutId=null;
function clearRunSave(){
  if(__npSaveIdleId!=null&&'cancelIdleCallback'in window)cancelIdleCallback(__npSaveIdleId);
  if(__npSaveTimeoutId!=null)clearTimeout(__npSaveTimeoutId);
  __npSaveIdleId=__npSaveTimeoutId=null;
  __npSaveQueued=false;
  try{__cgRemoveUserData(__npRunSaveKey);}catch(e){}
  __npSavedSnapshotCache=null;updateContinueButton();
}
function isRunAliveForSave(){return !!player&&state!=='dead'&&player.dead!==true&&Number(player.hp)>0;}
function serializeAdvFlagsForSave(){
  return {
    boss1Spawned:!!window.__advBoss1Spawned,
    boss2Spawned:!!window.__advBoss2Spawned,
    boss1Defeated:!!window.__advBoss1Defeated,
    boss2Defeated:!!window.__advBoss2Defeated,
    ufoActive:!!window.__advUFOActive,
    ufoState:window.__advUFOState&&typeof window.__advUFOState==='object'?{x:__npToFinite(window.__advUFOState.x,0),y:__npToFinite(window.__advUFOState.y,0),t:__npToFinite(window.__advUFOState.t,0),phase:String(window.__advUFOState.phase||'')}:null,
    twisters:Array.isArray(window.__advTwisters)?window.__advTwisters.filter(t=>t&&typeof t==='object').map(t=>({x:__npToFinite(t.x,0),y:__npToFinite(t.y,0),vx:__npToFinite(t.vx,0),vy:__npToFinite(t.vy,0),ph:__npToFinite(t.ph,0)})):null
  };
}
function reviveAdvFlags(adv){
  if(!adv||typeof adv!=='object')return;
  window.__advBoss1Spawned=!!adv.boss1Spawned;
  window.__advBoss2Spawned=!!adv.boss2Spawned;
  window.__advBoss1Defeated=!!adv.boss1Defeated;
  window.__advBoss2Defeated=!!adv.boss2Defeated;
  window.__advUFOActive=!!adv.ufoActive;
  window.__advUFOState=adv.ufoState||null;
  window.__advTwisters=Array.isArray(adv.twisters)?adv.twisters:undefined;
}
function buildRunSnapshot(){
  if(!isRunAliveForSave())return null;
  return {v:__npRunSaveVersion,dead:false,t:Date.now(),state:'playing',gameMode,difficulty,selectedAdventureMap,runId,hasRevivedThisRun:!!__cgHasRevivedThisRun,gold:__npToFinite(gold,0),highScore:__npToFinite(highScore,0),waveNum:Math.max(1,__npToFinite(waveNum,1)),waveTime:Math.max(0,__npToFinite(waveTime,0)),gameTime:Math.max(0,__npToFinite(gameTime,0)),score:Math.max(0,__npToFinite(score,0)),weather:typeof weather==='string'?weather:'clear',eventType:typeof eventType==='string'?eventType:'',questSystem:clonePlainSmall(questSystem,{}),adv:serializeAdvFlagsForSave(),player:serializePlayerForSave(player),stats:serializeStatsForSave(stats),turrets:serializeTurretsForSave(turrets)};
}
function saveRunState(opts){
  opts=opts||{};
  if(__npSuppressAutoSave)return false;
  if(!isRunAliveForSave()){clearRunSave();return false;}
  const force=!!opts.force,now=performance.now();
  if(!force&&now-__npLastRunSaveTs<__npSaveMinIntervalMs)return false;
  const doSave=()=>{__npSaveIdleId=__npSaveTimeoutId=null;__npSaveQueued=false;__npLastRunSaveTs=performance.now();const snap=buildRunSnapshot();if(!snap){clearRunSave();return false;}return storeSavedRunSnapshot(snap);};
  if(force)return doSave();
  if(__npSaveQueued)return false;
  __npSaveQueued=true;
  if('requestIdleCallback'in window)__npSaveIdleId=requestIdleCallback(doSave,{timeout:1200});else __npSaveTimeoutId=setTimeout(doSave,0);
  return true;
}
function restoreRunSnapshot(snap){
  if(!isValidSavedRunSnapshot(snap))return false;
  // Restore mode/map BEFORE newGame() so newGame's weather/map init (e.g. Sahara
  // sandstorm) matches the saved run, not whatever is currently selected in memory.
  if(typeof snap.gameMode==='string')gameMode=snap.gameMode;
  // Classic runs legitimately save selectedAdventureMap = null (startFreshRun
  // clears it). Guarding on `typeof === 'string'` silently skipped that null, so
  // a resumed Classic run kept the module default 'mutated' - spawnAt() then
  // gave every enemy 1.5x radius and 1.25x HP, i.e. the save resumed on a
  // harder map than the one that was played. Accept an explicit null, and any
  // valid map id string; fall back to the mode's own default for anything else.
  if(snap.selectedAdventureMap===null)selectedAdventureMap=null;
  else if(typeof snap.selectedAdventureMap==='string')selectedAdventureMap=snap.selectedAdventureMap;
  else selectedAdventureMap=(gameMode==='classic'?null:selectedAdventureMap);
  const sp=snap.player||{};
  window.newGame({shipClass:__npHasShipClass(sp.shipClass)?sp.shipClass:'balanced'});
  difficulty=Number.isFinite(Number(snap.difficulty))?Number(snap.difficulty):difficulty;
  document.querySelectorAll('.dbtn').forEach(b=>b.classList.toggle('sel',+b.dataset.d===difficulty));
  __cgHasRevivedThisRun=!!snap.hasRevivedThisRun;
  runId=Number.isFinite(Number(snap.runId))?Number(snap.runId):runId;
  gold=__npToFinite(snap.gold,gold);highScore=__npToFinite(snap.highScore,highScore);
  waveNum=Math.max(1,__npToFinite(snap.waveNum,waveNum));waveTime=Math.max(0,__npToFinite(snap.waveTime,waveTime));gameTime=Math.max(0,__npToFinite(snap.gameTime,gameTime));score=Math.max(0,__npToFinite(snap.score,score));
  weather=typeof snap.weather==='string'?snap.weather:weather;eventType=typeof snap.eventType==='string'?snap.eventType:eventType;
  // Preserve quest progress exactly as saved (a completed main/side quest stays
  // completed across reload; nothing is regenerated or dropped here).
  questSystem=__npRestoreQuestSystem(snap.questSystem);
  // A quest can be saved in the 1200 ms window between "rewards granted" and
  // "replacement installed" (checkQuestComplete defers the swap on a timer that
  // does not survive the save). Restoring such a snapshot kept the quest marked
  // completed - trackQuestEvent() ignores completed quests and updateQuestUI()
  // hides them - so the main quest line went dead for the rest of the run.
  // Finish the swap here. The rewards were already paid before the save, so
  // this path only regenerates the entry and never re-grants anything.
  try{
    if(questSystem.main&&questSystem.main.completed)__npReplaceCompletedQuest(questSystem.main);
    else{
      const done=(questSystem.side||[]).filter(q=>q&&q.completed);
      for(const q of done)__npReplaceCompletedQuest(q);
    }
  }catch(_){}
  updateQuestUI();
  // L-CRIT-2 FIX: restore stats counter FIRST so reapplyUpgradesFromCounter can read it.
  // Then call reapplyUpgradesFromCounter to rebuild all card-based stats (multishot,
  // pierce, critChance, lifesteal, thorns, momentum, etc.) that serializePlayerForSave
  // does NOT persist. The field overrides below will then overwrite the few stats that
  // ARE saved (maxHp, dmg, speed, etc.) with their saved (already-upgraded) values —
  // so we don't double-apply. Without this reapply, resuming a save loses ~95% of
  // card upgrade effects.
  stats={...stats,...serializeStatsForSave(snap.stats)};
  try{reapplyUpgradesFromCounter();}catch(_){}
  player.shipClass=__npHasShipClass(sp.shipClass)?sp.shipClass:'balanced';
  player.x=clamp(__npToFinite(sp.x,WORLD/2),80,WORLD-80);player.y=clamp(__npToFinite(sp.y,WORLD/2),80,WORLD-80);
  player.maxHp=Math.max(1,__npToFinite(sp.maxHp,player.maxHp));player.hp=clamp(__npToFinite(sp.hp,player.maxHp),1,player.maxHp);
  player.maxShield=Math.max(0,__npToFinite(sp.maxShield,player.maxShield||0));player.shield=clamp(__npToFinite(sp.shield,0),0,player.maxShield);
  player.maxMana=Math.max(1,__npToFinite(sp.maxMana,player.maxMana));player.mana=clamp(__npToFinite(sp.mana,player.maxMana),0,player.maxMana);
  player.level=Math.max(1,__npToFinite(sp.level,1));player.xp=Math.max(0,__npToFinite(sp.xp,0));player.xpNext=Math.max(1,__npToFinite(sp.xpNext,player.xpNext));
  player.dmg=__npToFinite(sp.dmg,player.dmg);player.speed=__npToFinite(sp.speed,player.speed);player.weapon=sp.weapon||'gun';
  player.rocketUnlocked=!!sp.rocketUnlocked;player.railUnlocked=!!sp.railUnlocked;player.passives=clonePlainSmall(sp.passives,{});player.ultimates=clonePlainSmall(sp.ultimates,{});player.materials=clonePlainSmall(sp.materials,player.materials||{});player.weaponsUsed=Array.isArray(sp.weaponsUsed)?sp.weaponsUsed.slice(0,8):['gun'];
  player.matrixLevel=__npToFinite(sp.matrixLevel,0);player.matrixCd=__npToFinite(sp.matrixCd,0);player.matrixCount=__npToFinite(sp.matrixCount,0);
  player.parasiticLevel=__npToFinite(sp.parasiticLevel,0);player.parasiticCd=__npToFinite(sp.parasiticCd,0);player.parasiticActive=__npToFinite(sp.parasiticActive,0);
  player.ricochetLevel=__npToFinite(sp.ricochetLevel,0);player.ricochetChance=__npToFinite(sp.ricochetChance,0.25);player.ricochetExplosion=__npToFinite(sp.ricochetExplosion,1);player.overdriveLevel=__npToFinite(sp.overdriveLevel,0);
  if(Array.isArray(sp.skills)){for(let i=0;i<Math.min(player.skills.length,sp.skills.length);i++){player.skills[i].t=Math.max(0,__npToFinite(sp.skills[i].t,0));player.skills[i].active=Math.max(0,__npToFinite(sp.skills[i].active,0));}}
  normalizePlayerAfterLoad();
  // Resume từ checkpoint sạch: giữ turret đã craft, bỏ projectile/enemy transient để tránh crash/freeze từ save runtime cũ.
  // Only the lists that are actually discarded here may be released. Particles
  // survive a checkpoint resume, so releasing them would park live objects in the
  // pool (the overlap probe in __npPoolLiveOverlap exists to catch exactly that).
  releaseBullets(bullets);
  enemies=[];bullets=[];ebullets=[];hazards=[];pickups=[];orbs=[];bossLasers=[];enemyListVersion++;
  turrets=reviveRunCollection(snap.turrets||[]);
  reviveAdvFlags(snap.adv);
  bossActive=false;bossRef=null;cutscene=null;slowmo=1;hitStop=0;spawnTimer=0;cam.x=player.x;cam.y=player.y;
  // Adventure bosses are spawned once, by flag. Restoring cleared the boss
  // entity and bossActive while KEEPING the *Spawned flag, so a save taken with
  // a boss alive resumed with that boss gone for good - its gold, XP and
  // kill credit lost. Re-arm the encounter only when it had begun and had NOT
  // been defeated (a defeated boss must never respawn).
  if(gameMode==='adventure'){
    if(window.__advBoss1Spawned&&!window.__advBoss1Defeated)window.__npResumeBoss=1;
    else if(window.__advBoss2Spawned&&!window.__advBoss2Defeated)window.__npResumeBoss=2;
    else window.__npResumeBoss=0;
  }else window.__npResumeBoss=0;
  (document.getElementById('slotRocket')||__npNullEl).classList.toggle('locked',!player.rocketUnlocked);
  const sr=document.getElementById('slotRail');if(sr)sr.classList.toggle('locked',!player.railUnlocked);
  window.setWeapon(player.weapon||'gun');setPhase();
  if(typeof rebuildEnemyGrid==='function')rebuildEnemyGrid();if(typeof updateHUD==='function')updateHUD();if(typeof syncMobileUI==='function')syncMobileUI();
  last=performance.now();return true;
}
// L-CRIT-2 FIX: rebuild all card-based upgrade effects from stats.upgrades counters.
// iterate the persisted counters and call u.apply(player, lvl) for each level that was
// purchased — matching the exact leveling sequence used by pickCard(). This restores
// multishot, pierce, bounce, critChance, critMult, lifesteal, thorns, momentum,
// rocketDmgMul, railDmgMul, dodge, chill, execute, plasmaDmgMul, etc.
function reapplyUpgradesFromCounter(){
  if(!player||!stats)return;
  // Regular card upgrades — apply uses 0-indexed stack count (matching pickCard: stk=current count, then apply(player,stk), then increment).
  if(stats.upgrades&&typeof POOL!=='undefined'){
    for(const id of Object.keys(stats.upgrades)){
      const count=stats.upgrades[id]||0;
      if(count<=0)continue;
      const u=POOL.find(x=>x.id===id);
      if(!u||typeof u.apply!=='function')continue;
      // Skip upgrades that require unlocks the player doesn't have.
      if(u.req==='rocket'&&!player.rocketUnlocked)continue;
      if(u.req==='rail'&&!player.railUnlocked)continue;
      for(let i=0;i<count;i++){
        try{u.apply(player,i);}catch(_){}
      }
    }
  }
  // Boss skill upgrades — apply uses 1-indexed level (matching pickCard: prevLvl+1).
  if(stats.bossSkillUpgrades&&typeof BOSS_SKILL_POOL!=='undefined'){
    if(!player.bossSkills)player.bossSkills={};
    for(const id of Object.keys(stats.bossSkillUpgrades)){
      const level=stats.bossSkillUpgrades[id]||0;
      if(level<=0)continue;
      const u=BOSS_SKILL_POOL.find(x=>x.id===id);
      if(!u||typeof u.apply!=='function')continue;
      for(let lvl=1;lvl<=level;lvl++){
        try{u.apply(player,lvl);}catch(_){}
      }
      player.bossSkills[id]=level;
    }
  }
  if(typeof capPlayerStats==='function'){try{capPlayerStats();}catch(_){}}
}
function __cgMigrateLocalStorageToData(){
  if(!__cgDataAvailable())return;
  const keys=[...Object.values(STORE),__npRunSaveKey,__npRunArchiveKey,'np_next_revive_ad_ts','np_shop_reward_next_ts','np_adv_badges','np_artifacts'];
  const data=__cgGetDataModule();
  if(!data||typeof data.getItem!=='function'||typeof data.setItem!=='function')return;
  for(const key of keys){
    try{
      if(data.getItem(key)!==null)continue;
      const raw=localStorage.getItem(key);
      if(raw!==null)data.setItem(key,raw);
    }catch(_){}
  }
}
function reloadProfileFromCrazyGamesData(){
  if(!__cgDataAvailable())return;
  try{
    const newSettings=loadJSON(STORE.settings,savedSettings||{});
    if(newSettings&&typeof newSettings==='object'){
      if(typeof newSettings.reduceMotion==='boolean'){
        reduceMotion=newSettings.reduceMotion;
        __npReduceMotionExplicit=true;
        window.applySettingsVisuals&&window.applySettingsVisuals();
        window.updateSettingsButtons&&window.updateSettingsButtons();
      }
      if(typeof newSettings.highContrast==='boolean'){
        highContrast=newSettings.highContrast;
        window.applySettingsVisuals&&window.applySettingsVisuals();
        window.updateSettingsButtons&&window.updateSettingsButtons();
      }
      if(Object.prototype.hasOwnProperty.call(newSettings,'keyBindings')){
        const synced=__npSanitizeKeyBindings(newSettings.keyBindings);
        if(JSON.stringify(synced)!==JSON.stringify(keyBindings)){
          keyBindings=synced;__npKeybindCaptureAction=null;__npKeyBindingStatusKey='';
          resetInput();refreshKeyHints();refreshKeyBindingsUI();
        }
      }
      if(['nearest','elite','boss'].includes(newSettings.autoTargetMode)){
        autoTargetMode=newSettings.autoTargetMode;
        window.updateSettingsButtons&&window.updateSettingsButtons();
      }
      if((newSettings.lang==='vi'||newSettings.lang==='en')&&newSettings.lang!==currentLang){currentLang=newSettings.lang;window.applyLang&&window.applyLang();window.updateSettingsButtons&&window.updateSettingsButtons();}
      if(__npHasShipClass(newSettings.shipClass)){
        shipClass=newSettings.shipClass;
        updateShipClassButtons();
      }
    }
    shopOwned=__npSanitizeShopOwned(loadJSON(STORE.shop,shopOwned||{}));
    gold=loadNumber(STORE.gold,gold||0);
    highScore=loadNumber(STORE.highscore,highScore||0);
    if(typeof advBadges!=='undefined')advBadges=__npSanitizeAdventureBadges(loadJSON('np_adv_badges',advBadges||{mutated:0,sahara:0}));
    const ach=__npSanitizeAchievementFlags(loadJSON(STORE.achieve,achievements||{}));Object.assign(achievements,ach);renderAchievementGallery();
    dailyContract=__npReadDailyContractPreservingDirty();if(__npDailySaveDirty)__npQueueDailyContractSave();renderDailyContract();
    const savedRun=loadSavedRunSnapshot();__npSavedSnapshotCache=savedRun?__npCompactSaveMeta(savedRun):null;
    __npRunArchiveCache=null;renderRunArchive();
    updateHighscoreDisplay();updateContinueButton();if(player){updateHUD&&updateHUD();}
  }catch(_){}
}
function showContinueFromSave(){
  const snap=loadSavedRunSnapshot();
  __npSavedSnapshotCache=snap?__npCompactSaveMeta(snap):null;
  updateContinueButton();renderTutorialPanel();
}
function queueRunSave(){if(isRunAliveForSave())saveRunState();}

function tutorialHtml(){
  return `
      <div class="tSec"><div class="tHead">${L('TUT_OBJ')}</div>
      ${L('TUT_OBJ_DESC')}</div>
      <div class="tSec"><div class="tHead">${L('TUT_PC')}</div>
      ${__npFormatKeyHintHtml(L('TUT_PC_DESC'))}</div>
      <div class="tSec"><div class="tHead">${L('TUT_MOB')}</div>
      ${L('TUT_MOB_DESC')}</div>
      <div class="tSec"><div class="tHead">${L('TUT_COMBAT')}</div>
      ${L('TUT_COMBAT_DESC')}</div>
      <div class="tSec"><div class="tHead">${L('TUT_CRAFT')}</div>
      ${L('TUT_CRAFT_DESC')}</div>
      <div class="tSec"><div class="tHead">${L('TUT_SAVE')}</div>
      ${L('TUT_SAVE_DESC')}</div>
      <div class="tSec"><div class="tHead">${L('TUT_TIPS')}</div>
      ${L('TUT_TIPS_DESC')}</div>
      <div class="tSmall">This guide auto-switches with the game language.</div>`;
}
function renderTutorialPanel(){
  const panel=document.getElementById('tutorialPanel');if(!panel)return;
  const title=document.getElementById('tutorialTitle');if(title) title.textContent=TT('HOW TO PLAY');
  const close=document.getElementById('tutorialCloseBtn');if(close) close.textContent=L('CLOSE');
  const body=document.getElementById('tutorialContent');if(body) body.innerHTML=tutorialHtml();
}
function openTutorial(){const p=document.getElementById('tutorialPanel');if(!p)return;renderTutorialPanel();p.classList.add('show');p.setAttribute('aria-hidden','false');}
function closeTutorial(){const p=document.getElementById('tutorialPanel');if(!p)return;p.classList.remove('show');p.setAttribute('aria-hidden','true');}
function updateSplashStatsPanel(html, expanded=false){
  const box=document.getElementById('splashStats');if(!box)return;
  const body=document.getElementById('splashStatsBody');if(body&&typeof html==='string') body.innerHTML=html;
  box.classList.remove('hidden');
  box.classList.toggle('collapsed',!expanded);
  box.classList.toggle('expanded',!!expanded);
  box.setAttribute('aria-hidden','false');
  const btn=document.getElementById('splashStatsToggle');if(btn){btn.textContent=expanded?'↓':'↑';btn.setAttribute('aria-expanded',expanded?'true':'false');}
}
function hideSplashStatsPanel(){
  const box=document.getElementById('splashStats');if(!box)return;
  box.classList.add('hidden');box.classList.remove('expanded');box.classList.add('collapsed');
  box.setAttribute('aria-hidden','true');
}
function toggleSplashStats(){
  const box=document.getElementById('splashStats');if(!box||box.classList.contains('hidden'))return;
  const expanded=!box.classList.contains('expanded');
  updateSplashStatsPanel(document.getElementById('splashStatsBody')?.innerHTML||'', expanded);
}
function clearAllGameData(){
  const msg=L('CLEAR_DATA');
  // BUG #004 fix: use custom dialog instead of confirm() (blocked in cross-origin iframe)
  if(typeof window.showConfirmDialog==='function'){
    window.showConfirmDialog(msg, ()=>{ __doActualClearData(); },
      {yesLabel:L('DELETE_ALL'), noLabel:L('CANCEL')});
    return;
  }
  // Fallback: proceed directly (confirm blocked in iframe)
  __doActualClearData();
  function __doActualClearData(){
  __npSuppressAutoSave=true; // chống pagehide/beforeunload ghi đè lại dữ liệu vừa xóa
  clearTimeout(_profileSaveTimer);clearTimeout(__npDailySaveTimer);__npDailySaveTimer=0;__npDailySaveDirty=false;__npDailySaveRetryCount=0;
  try{
    for(const key of Object.values(STORE)) __cgRemoveUserData(key);
    __cgRemoveUserData(__npRunSaveKey);
    __cgRemoveUserData('np_next_revive_ad_ts');
    __cgRemoveUserData('np_shop_reward_next_ts');
    for(let i=localStorage.length-1;i>=0;i--){
      const k=localStorage.key(i);
      if(k && /^np_/i.test(k)) localStorage.removeItem(k);
    }
    dailyContract=__npReadDailyContract();renderDailyContract();
  }catch(e){}
  try{ // làm sạch cache runtime để giao diện đổi ngay cả trước khi reload
    __npClearRunArchive();
    __npSavedSnapshotCache=null;
    shopOwned={};
    gold=0;
    highScore=0;
    shipClass='balanced';updateShipClassButtons();
    Object.keys(achievements).forEach(k=>delete achievements[k]);renderAchievementGallery();
    clearRunSave();
    window.newGame({shipClass:'balanced'});
    gold=0;
    highScore=0;
    score=0;
    waveNum=1;
    gameTime=0;
    waveTime=0;
    state='menu';
    document.body.dataset.state='menu';
    const splash=document.getElementById('splash');
    if(splash){splash.classList.remove('hide','behind');}
    ['pause','settings','shopPanel','craftPanel','statPanel'].forEach(id=>{const el=document.getElementById(id);if(el)el.classList.remove('show');});
    window.closeTutorial();
    hideDeathOverlay&&hideDeathOverlay();
    hideRewardAdUI&&hideRewardAdUI();
    hideSplashStatsPanel();
    const dmb=document.getElementById('deathMenuBtn');if(dmb)dmb.style.display='none';
    const msb=document.getElementById('menuShopBtn');if(msb)msb.style.display='inline-block';
    const mst=document.getElementById('menuSettingsBtn');if(mst)mst.style.display='inline-block';
    const startBtn=document.getElementById('startBtn');if(startBtn)startBtn.textContent=TT('INITIATE');
    const contBtn=document.getElementById('continueBtn');if(contBtn){contBtn.style.display='none';contBtn.disabled=true;contBtn.setAttribute('aria-hidden','true');}
    updateHighscoreDisplay();
    updateContinueButton();
    refreshHowto();
    syncElementDisplays();
    renderBG();
  }catch(e){}
  setTimeout(()=>location.reload(),60);
  } // end __doActualClearData
}
