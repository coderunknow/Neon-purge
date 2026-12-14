const MANA_COST={dash:12,sk0:35,sk1:55,sk2:40,sk3:45,sk4:85};

const MATERIALS={
  bolt:{id:'bolt',name:'Bolt',icon:'\u{1F529}',rarity:'common'},   /* nut and bolt */
  screw:{id:'screw',name:'Screw',icon:'\u2699\ufe0f',rarity:'common'}, /* gear */
  feather:{id:'feather',name:'Feather',icon:'\u{1FAB6}',rarity:'common'}, /* feather */
  crystal:{id:'crystal',name:'Crystal',icon:'\u{1F48E}',rarity:'rare'},  /* gem */
  chip:{id:'chip',name:'Chip',icon:'\u{1F9E9}',rarity:'rare'}            /* puzzle piece */
};
const __npMaterialIds=Object.keys(MATERIALS);
function matIcon(id,size=14){const m=MATERIALS[id];if(!m)return'?';return m.icon;}
const MAT_COMMON=['bolt','screw','feather'],MAT_RARE=['crystal','chip'];
const CRAFT_RECIPES=[
  {id:'heal',icon:'💚',name:'Heal Turret',cost:{bolt:2,feather:1},desc:'Heals player in 200px range, 5 HP/s.'},
  {id:'laser',icon:'🔴',name:'Laser Turret',cost:{crystal:1,screw:2},desc:'Fires a high-damage laser at nearest enemy. 5s cooldown.'},
  {id:'rapid',icon:'🔵',name:'Rapid Turret',cost:{bolt:2,screw:1},desc:'Fast low-damage shots at nearby enemies.'},
  {id:'mine',icon:'💣',name:'Mine',cost:{bolt:1,feather:1},desc:'Explodes when enemies enter 60px trigger radius.'}
];
function ensureMaterials(){if(!player)return null;if(!player.materials)player.materials={bolt:0,screw:0,feather:0,crystal:0,chip:0};for(let i=0;i<__npMaterialIds.length;i++){const id=__npMaterialIds[i];if(!Number.isFinite(player.materials[id]))player.materials[id]=0;}return player.materials;}
function matCostText(cost){return Object.entries(cost).map(([id,n])=>n+' '+TT(MATERIALS[id].name)).join(' + ');}
function hasMaterials(cost){const m=ensureMaterials()||{};return Object.entries(cost).every(([id,n])=>(m[id]||0)>=n);}
function spendMaterials(cost){if(!hasMaterials(cost))return false;const m=ensureMaterials();for(const [id,n] of Object.entries(cost))m[id]-=n;return true;}
function addMaterial(id,n=1,x=player?player.x:WORLD/2,y=player?player.y:WORLD/2){const m=ensureMaterials();if(!m||!MATERIALS[id])return;m[id]+=n;trackQuestEvent('pickup',{material:true});floatText(x,y,TT(MATERIALS[id].name)+' +'+n,'#9ff4ff',true);}
function spawnMaterialPickup(x,y,id){if(!MATERIALS[id])return;pickups.push({x:x+rand(-16,16),y:y+rand(-16,16),type:'material',mat:id,life:18000,pulse:0});}
function dropMaterialsForEnemy(e){if(!e||!player)return;let drops=[];const common=()=>MAT_COMMON[randi(0,MAT_COMMON.length)],rare=()=>MAT_RARE[randi(0,MAT_RARE.length)];
  if(e.type==='boss'){const total=randi(2,4);drops.push(rare());for(let i=1;i<total;i++)drops.push(Math.random()<0.45?rare():common());}
  else if(e.type==='miniboss'){if(Math.random()<0.8){const n=randi(1,3);for(let i=0;i<n;i++)drops.push(common());}if(Math.random()<0.2)drops.push(rare());}
  else if(e.elite){if(Math.random()<0.4)drops.push(common());}
  for(const id of drops)spawnMaterialPickup(e.x,e.y,id);
}
function renderCraftPanel(){const grid=document.getElementById('craftGrid'),inv=document.getElementById('craftInv');if(!grid)return;const m=ensureMaterials()||{};
  if(inv)inv.textContent=Object.keys(MATERIALS).map(id=>TT(MATERIALS[id].name)+' '+(m[id]||0)).join('   ');
  grid.innerHTML='';const count=(turrets||[]).length;
  for(const r of CRAFT_RECIPES){const can=hasMaterials(r.cost)&&count<5;const div=document.createElement('div');div.className='recipe '+(can?'can':'cant');
    div.innerHTML=`<div class="rIco">${r.icon}</div><div class="rNm">${TT(r.name)}</div><div class="rCost">${matCostText(r.cost)}</div><div class="rDs">${TT(r.desc)}</div><button class="togBtn ${can?'on':''}" ${can?'':'disabled'}>${L('CRAFT')}</button>`;
    const btn=div.querySelector('button');if(can)btn.onclick=()=>craftRecipe(r.id);grid.appendChild(div);}
}
let craftReturnState='playing';
function openCraftPanel(){if(!__npCanOpenGameplayPanel())return;const cp=document.getElementById('craftPanel');if(cp&&cp.classList.contains('show'))return; // already open — one interaction, one action
craftReturnState=state==='playing'?'playing':state;state='paused';resetInput();(document.getElementById('pause')||__npNullEl).classList.remove('show');(document.getElementById('settings')||__npNullEl).classList.remove('show');renderCraftPanel();(document.getElementById('craftPanel')||__npNullEl).classList.add('show');syncMobileUI();}
function closeCraftPanel(){(document.getElementById('craftPanel')||__npNullEl).classList.remove('show');resetInput();state=craftReturnState==='playing'?'playing':craftReturnState;if(state==='playing')resumeGame();else if(state==='paused'){(document.getElementById('pause')||__npNullEl).classList.add('show');syncMobileUI();}last=performance.now();syncMobileUI();}
function craftRecipe(id){const r=CRAFT_RECIPES.find(x=>x.id===id);if(!r||!player)return;trackQuestEvent('craft',{recipe:r.id});if((turrets||[]).length>=5){floatText(player.x,player.y-32,'MAX 5','#ffd000',false);return;}if(!spendMaterials(r.cost)){SFX.nomana();floatText(player.x,player.y-32,'NO MATERIALS','#ffd000',false);renderCraftPanel();return;}
  const eng=engineerEff(),thp=Math.round((120+player.maxHp*0.6)*eng);turrets.push({type:id,x:player.x,y:player.y,hp:thp,maxHp:thp,cd:0,angle:player.angle,pulse:rand(0,TAU),target:null,healTick:0,eng});burst(player.x,player.y,'#ffd000',18,6,32);SFX.shop();window.closeCraftPanel();}
const __npTurretTargetNeighbors=[];
function nearestTurretTarget(t,range){let best=null,bd=range*range;const usesGrid=typeof gridQuery==='function';const nearby=usesGrid?gridQuery(t.x,t.y,range,__npTurretTargetNeighbors):enemies;for(const e of nearby){if(!e||e.dead||e.hp<=0||(e.dive&&e.under))continue;const d=dist2(t.x,t.y,e.x,e.y);if(d<bd){bd=d;best=e;}}if(usesGrid)nearby.length=0;return best;}
function updateTurrets(dt){if(!turrets)return;for(let i=turrets.length-1;i>=0;i--){const t=turrets[i],eng=clamp(t.eng||engineerEff(),0.5,STAT_LIMITS.engineer);t.pulse+=dt*0.1;if(t.hp<=0){burst(t.x,t.y,'#ff2b2b',12,5,22);turrets.splice(i,1);continue;}t.cd-=dt*16.67;t.healTick=(t.healTick||0)-dt*16.67;
    if(t.type==='heal'){if(t.healTick<=0){t.healTick=1000;if(dist2(t.x,t.y,player.x,player.y)<200*200&&player.hp<player.maxHp){const heal=5*eng;player.hp=Math.min(player.maxHp,player.hp+heal);floatText(player.x,player.y-32,'+'+Math.round(heal)+' HP','#16c98a',false);}}}
    else if(t.type==='laser'){const e=nearestTurretTarget(t,500);t.target=e;if(e)t.angle=atan2(e.y-t.y,e.x-t.x);if(e&&t.cd<=0){t.cd=5000;const a=t.angle;tracers.push({x1:t.x,y1:t.y,a,len:Math.sqrt(dist2(t.x,t.y,e.x,e.y)),life:220,maxLife:220,col:'rgba(255,50,80,.9)',width:5});sparkLine(t.x,t.y,e.x,e.y,'#ff2b2b',10);hurtEnemy(e,player.dmg*3*eng,cos(a)*7,sin(a)*7,false,'turret');if(e.dead||e.hp<=0)killEnemy(e);SFX.rail();}}
    else if(t.type==='rapid'){const e=nearestTurretTarget(t,400);t.target=e;if(e)t.angle=atan2(e.y-t.y,e.x-t.x);if(e&&t.cd<=0&&bullets.length<260){t.cd=300/(1+0.25*(eng-1));const a=t.angle,b=getBullet();b.x=t.x+cos(a)*14;b.y=t.y+sin(a)*14;b.vx=cos(a)*10;b.vy=sin(a)*10;b.r=4;b.dmg=player.dmg*0.5*eng;b.source='turret';b.life=55;b.maxLife=55;b.tx=b.x;b.ty=b.y;b.pierce=0;b.bounce=0;b.hit=b.hit||new Set();b.hit.clear();b.trail=b.trail||[];b.trail.length=0;b.trailCap=getProjectileTrailCap(b);b.homing=false;b.col='#3aa0ff';b.explosive=false;bullets.push(b);SFX.gun();}}
    else if(t.type==='mine'){for(const e of enemies){if(!e||e.dead||e.hp<=0||(e.dive&&e.under))continue;if(dist2(t.x,t.y,e.x,e.y)<(60+e.r)**2){rocketExplode(t.x,t.y,player.dmg*5*eng,130*(1+0.12*(eng-1)),false);turrets.splice(i,1);break;}}}
  }}
function drawTurrets(){if(!turrets)return;for(const t of turrets){if(!vis(t.x,t.y,60))continue;const sx=w2sx(t.x),sy=w2sy(t.y),p=0.5+0.5*sin(t.pulse);const gc=t.type==='heal'?'#16c98a':(t.type==='laser'?'#ff2b2b':(t.type==='rapid'?'#3aa0ff':'#ffd000'));glow(sx,sy,gc,(t.type==='mine'?18:24)*zoom,t.type==='mine'?0.28+p*0.18:0.45);ctx.save();ctx.translate(sx,sy);ctx.scale(zoom,zoom);
    if(t.type==='heal'){ctx.strokeStyle='#16c98a';ctx.lineWidth=2;ctx.fillStyle='rgba(3,35,22,.92)';ctx.beginPath();ctx.arc(0,0,15,0,TAU);ctx.fill();ctx.stroke();ctx.fillStyle='#8cffc8';ctx.fillRect(-3,-10,6,20);ctx.fillRect(-10,-3,20,6);}
    else if(t.type==='laser'){ctx.rotate(t.angle||0);ctx.fillStyle='rgba(42,6,14,.95)';ctx.strokeStyle='#ff2b2b';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(18,0);ctx.lineTo(-12,-12);ctx.lineTo(-8,0);ctx.lineTo(-12,12);ctx.closePath();ctx.fill();ctx.stroke();}
    else if(t.type==='rapid'){ctx.rotate(t.angle||0);ctx.fillStyle='rgba(5,18,42,.95)';ctx.strokeStyle='#3aa0ff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,13,0,TAU);ctx.fill();ctx.stroke();ctx.strokeStyle='#9ff4ff';ctx.lineWidth=2;for(let k=0;k<4;k++){ctx.rotate(TAU/4);ctx.beginPath();ctx.moveTo(4,0);ctx.lineTo(19,0);ctx.stroke();}}
    else {ctx.fillStyle='rgba(10,9,7,.96)';ctx.strokeStyle='#ffd000';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,12+p*2,0,TAU);ctx.fill();ctx.stroke();ctx.fillStyle='#ffd000';ctx.fillRect(-2,-2,4,4);} 
    ctx.restore();
    const hp=t.hp/t.maxHp;if(hp<1){ctx.fillStyle='rgba(0,0,0,.5)';ctx.fillRect(sx-16*zoom,sy-24*zoom,32*zoom,3*zoom);ctx.fillStyle='#16c98a';ctx.fillRect(sx-16*zoom,sy-24*zoom,32*zoom*hp,3*zoom);}
  }}

// Shop items
const SHOP_ITEMS=[
  {id:'rocket_unlock',ico:'🚀',nm:'ROCKET LAUNCHER',ds:'Unlock explosive weapon (key 3)',cost:50,maxLvl:1,cat:'ARSENAL',apply:p=>{p.rocketUnlocked=true;(document.getElementById('slotRocket')||__npNullEl).classList.remove('locked');unlockAchievement('rocket_unlock');}},
  {id:'rail_unlock',ico:'⚡',nm:'RAILGUN',ds:'Unlock piercing beam weapon (key 4)',cost:70,maxLvl:1,cat:'ARSENAL',apply:p=>{p.railUnlocked=true;const s=document.getElementById('slotRail');if(s)s.classList.remove('locked');unlockAchievement('rail_unlock');}},
  {id:'shield_gen',ico:'🛡',nm:'SHIELD GENERATOR',ds:'+30 max shield, regenerates slowly',cost:40,apply:p=>{p.maxShield+=30;p.shield=p.maxShield;}},
  {id:'magnet',ico:'🧲',nm:'ORB MAGNET',ds:'Expand XP orb attraction range',cost:25,apply:p=>p.magnetRange*=1.4},
  {id:'hp_boost',ico:'❤',nm:'HULL PLATING',ds:'+50 max HP, heal full',cost:30,apply:p=>{p.maxHp+=50;p.hp=p.maxHp;}},
  {id:'mana_boost',ico:'💧',nm:'MANA CORE',ds:'+40 max mana, +35% regen',cost:35,apply:p=>{p.maxMana+=40;p.mana=p.maxMana;p.manaRegen*=1.35;}},
  {id:'crit_boost',ico:'⚡',nm:'OVERCLOCKER',ds:'+10% crit chance, +0.3x crit multiplier',cost:45,apply:p=>{p.critChance+=0.10;p.critMult+=0.3;}},
  {id:'speed_boost',ico:'💨',nm:'THRUSTER MK2',ds:'+10% movement speed',cost:20,apply:p=>p.speed*=1.1},
  {id:'extra_life',ico:'💖',nm:'NANO REVIVE',ds:'Revive with 50% HP on death',cost:80,apply:p=>{p.extraLifeCount=(p.extraLifeCount||0)+1;p.extraLife=true;}},
  {id:'double_xp',ico:'📚',nm:'KNOWLEDGE CORE',ds:'Gain 35% more XP from orbs',cost:35,apply:p=>p.xpMul=(p.xpMul||1)*1.35},
  {id:'dash_dmg',ico:'💥',nm:'IMPACT DASH',ds:'Dashing damages enemies on contact',cost:30,apply:p=>{p.dashDmg=true;p.dashDmgMul=(p.dashDmgMul||1)*1.4;}},
  {id:'auto_collect',ico:'🌀',nm:'GRAVITY WELL',ds:'Auto-collect all orbs on screen',cost:60,maxLvl:1,apply:p=>p.autoCollect=true},
  {id:'skill_cd',ico:'⏱',nm:'CHRONO CORE',ds:'All skill cooldowns -12%',cost:55,apply:p=>p.skills.forEach(s=>s.cd*=0.88)},
  {id:'lucky',ico:'🍀',nm:'MATERIAL MAGNET',ds:'Higher chance enemies drop extra materials',cost:40,apply:p=>{p.luckyCharm=true;p.luckyChance=(p.luckyChance||0.1)+0.05;}},
  // ===== NEW WEAPON UPGRADE SHOP ITEMS (Rocket / Railgun) =====
  {id:'rocket_warhead_buy',ico:'🚀',nm:'HEAVY WARHEAD',ds:'Rocket explosions deal +35% damage',cost:55,cat:'ARSENAL',apply:p=>{p.rocketDmgMul=(p.rocketDmgMul||1)*1.35;}},
  {id:'rocket_blast_buy',ico:'💥',nm:'BLAST RADIUS',ds:'Rocket blast radius +30%',cost:45,cat:'ARSENAL',apply:p=>{p.rocketRadiusMul=(p.rocketRadiusMul||1)*1.3;}},
  {id:'rocket_cluster_buy',ico:'🎆',nm:'CLUSTER MUNITIONS',ds:'Rockets scatter +2 explosive bomblets',cost:75,cat:'ARSENAL',apply:p=>{p.rocketCluster=(p.rocketCluster||0)+2;}},
  {id:'rail_charge_buy',ico:'⚡',nm:'OVERCHARGED COIL',ds:'Railgun beam deals +35% damage',cost:55,cat:'ARSENAL',apply:p=>{p.railDmgMul=(p.railDmgMul||1)*1.35;}},
  {id:'rail_split_buy',ico:'⫻',nm:'SPLIT CAPACITOR',ds:'Railgun hits +2 extra targets',cost:60,cat:'ARSENAL',apply:p=>{p.railExtraHits=(p.railExtraHits||0)+2;}},
  {id:'rail_focus_buy',ico:'➳',nm:'FOCUSING LENS',ds:'Railgun beam reaches +35% farther',cost:40,cat:'ARSENAL',apply:p=>{p.railRangeMul=(p.railRangeMul||1)*1.35;}},
  // ===== NEW UTILITY / SURVIVAL & PLASMA SHOP ITEMS =====
  {id:'evasion_buy',ico:'🌀',nm:'EVASION MODULE',ds:'+8% chance to fully dodge a hit',cost:50,apply:p=>{p.dodge=clamp((p.dodge||0)+0.08,0,STAT_LIMITS.dodge);}},
  {id:'cryo_buy',ico:'❄',nm:'CRYO ROUNDS',ds:'Your hits slow enemies',cost:40,apply:p=>{p.chill=clamp((p.chill||0)+0.2,0,0.65);}},
  {id:'executioner_buy',ico:'☠',nm:'EXECUTIONER',ds:'+50% damage to enemies below 25% HP',cost:55,apply:p=>{p.execute=(p.execute||0)+0.5;}},
  {id:'plasma_power_buy',ico:'🌩',nm:'STORM CORE',ds:'Plasma Storm deals +35% damage',cost:60,cat:'ARSENAL',apply:p=>{p.plasmaDmgMul=(p.plasmaDmgMul||1)*1.35;}},
  {id:'plasma_area_buy',ico:'📡',nm:'STORM SPREAD',ds:'Plasma Storm wider & longer (+25%)',cost:45,cat:'ARSENAL',apply:p=>{p.plasmaAreaMul=(p.plasmaAreaMul||1)*1.25;}},
];
function __npSanitizeShopOwned(raw){
  const source=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  const safe=Object.create(null);
  for(const item of SHOP_ITEMS){
    let value;
    try{value=Object.getOwnPropertyDescriptor(source,item.id)?.value;}catch(_){continue;}
    if(value===true){safe[item.id]=1;continue;}
    const level=typeof value==='number'?value:(typeof value==='string'&&value.trim()!==''?Number(value):NaN);
    if(!Number.isFinite(level))continue;
    const bounded=Math.max(0,Math.min(item.maxLvl||5,Math.floor(level)));
    if(bounded>0)safe[item.id]=bounded;
  }
  return safe;
}
let shopOwned=__npSanitizeShopOwned(loadJSON(STORE.shop,{}));
let _profileSaveTimer=0;
let __npSuppressAutoSave=false; // block unload/pagehide re-saving during hard reset
function saveProfile(){if(__npSuppressAutoSave) return;saveJSON(STORE.shop,shopOwned);__cgSetUserData(STORE.gold,String(Math.max(0,Math.floor(gold))));__cgSetUserData(STORE.highscore,String(highScore));saveJSON(STORE.achieve,achievements);}
function saveProfileSoon(){clearTimeout(_profileSaveTimer);if(__npSuppressAutoSave) return;_profileSaveTimer=setTimeout(saveProfile,220);}
function addGold(amount){amount=Math.max(0,Math.round(amount||0));if(!amount)return;const g0=gold;gold+=amount;const granted=Math.max(0,gold-g0);if(stats){stats.goldEarned+=granted;if(granted>0)__npTrackDailyContract('gold',granted);}saveProfileSoon();}
function spendGold(amount){amount=Math.max(0,Math.round(amount||0));if(gold<amount)return false;gold-=amount;saveProfileSoon();return true;}
// L-HIGH-5 FIX: clamp lvl by item.maxLvl so a tampered save (e.g. {hp_boost:99})
// can't inflate stats beyond the intended ceiling. Also guard against NaN/negative lvl.
function applyOwnedShopToPlayer(){
  if(!player)return;
  // Idempotency guard: shop upgrades are applied once per player object (in
  // newGame()). Re-applying would double-apply +=/*= bonuses (e.g. hp_boost
  // adds +50 maxHp each time, speed_boost multiplies by 1.1 each time).
  if(player.__shopApplied)return;
  player.__shopApplied=true;
  for(const item of SHOP_ITEMS){
    let lvl=shopOwned[item.id]===true?1:(Number(shopOwned[item.id])||0);
    if(!Number.isFinite(lvl)||lvl<0)lvl=0;
    // L-HIGH-5 FIX: clamp to maxLvl (default 5 — matches renderShop purchase guard).
    // Prevents tampered saves from inflating stats beyond intended progression.
    const cap=item.maxLvl||5;
    if(lvl>cap)lvl=cap;
    for(let i=0;i<lvl;i++)item.apply(player);
  }
  capPlayerStats();
  player.hp=min(player.hp,player.maxHp);
  player.mana=min(player.mana,player.maxMana);
}
function shopCategory(item){if(item.cat)return item.cat;if(item.id.includes('unlock'))return'ARSENAL';if(item.id.includes('shield')||item.id.includes('hp')||item.id.includes('mana')||item.id.includes('life'))return'SURVIVAL';if(item.id.includes('xp')||item.id.includes('collect')||item.id.includes('magnet')||item.id.includes('lucky'))return'ECONOMY';return'OFFENSE / UTILITY';}

function renderShop(){
  if(typeof updateShopRewardAdButton==='function')updateShopRewardAdButton();
  const grid=document.getElementById('shopGrid');grid.innerHTML='';
  document.getElementById('shopGold').textContent=TT('GOLD')+': '+gold+' · '+TT('PERMANENT SHOP');
  let lastCat='';
  SHOP_ITEMS.forEach(item=>{
    const cat=shopCategory(item);if(cat!==lastCat){lastCat=cat;const h=document.createElement('div');h.className='shopCat';h.textContent=TT(cat);grid.appendChild(h);}
    const maxLvl=item.maxLvl||5;
    const curLvl=shopOwned[item.id]===true?1:(Number(shopOwned[item.id])||0);
    const owned=curLvl>=maxLvl;
    const nextCost=item.cost+curLvl*Math.round(item.cost*0.6);
    const cant=!owned&&gold<nextCost;
    const div=document.createElement('div');
    div.className='shopItem'+(owned?' owned':'')+(cant?' cant':'');
    div.innerHTML=`<div class="sIco">${item.ico}</div><div class="sNm">${item.nm}${maxLvl>1?` (LVL ${curLvl}/${maxLvl})`:''}</div><div class="sDs">${TT(item.ds)}</div><div class="sCost">${owned?TT('MAXED'):TT('GOLD')+' '+nextCost}</div><div class="sMeta">${owned?TT('applied every run'):(cant?TT('need')+' '+(nextCost-gold)+' '+TT('GOLD'):TT('tap/click to upgrade'))}</div>`;
    if(!owned){div.onclick=()=>{
      if(spendGold(nextCost)){shopOwned[item.id]=curLvl+1;if(player)item.apply(player);SFX.shop();saveProfile();window.renderShop();if(typeof updateHUD==='function'&&player)updateHUD();}else{SFX.nomana();floatText(player?player.x:WORLD/2,player?player.y-30:WORLD/2,'NOT ENOUGH GOLD','#ffd000',false);}
    };}
    grid.appendChild(div);
  });
}

/* ===== OBJECT POOLS ===== */
const bulletPool=[],particlePool=[],orbPool=[],ghostPool=[],ebulletPool=[];
// Allocation accounting. The pooling claim is about objects that no longer have to be
// allocated, and on this machine that is invisible in wall-clock time (±12 % noise
// floor) — so it is counted instead. __npPoolProbe is false in normal play, where each
// getter pays one boolean read; __npPoolStats() turns it on for a measurement pass.
let __npPoolProbe=false;
const __npPoolAlloc={bulletsFresh:0,bulletsReused:0,particlesFresh:0,particlesReused:0,orbsFresh:0,orbsReused:0,trailsFresh:0,trailsReused:0,ghostsFresh:0,ghostsReused:0,ebulletsFresh:0,ebulletsReused:0};
function getBullet(){const p=bulletPool.pop();if(__npPoolProbe){if(p)__npPoolAlloc.bulletsReused++;else __npPoolAlloc.bulletsFresh++;}const b=p||{};b.__pooled=false;if(!(b.hit instanceof Set))b.hit=new Set();else b.hit.clear();if(!Array.isArray(b.trail))b.trail=[];else clearBulletTrail(b);b.trailCap=0;b.explosive=false;b.homing=false;b.cluster=0;b.radiusBonus=1;b.col=null;b.source=null;b.bounce=0;b.pierce=0;b.maxLife=0;return b;}
// __pooled is the double-release guard. freeBullet used to push unconditionally, so
// any path that released the same bullet twice left ONE OBJECT in the pool twice —
// and getBullet() then handed the same bullet to two live projectiles, which share
// position, damage, pierce count and trail array. That is not hypothetical: bulk
// clears (releaseBullets below) plus the per-collision release loop overlap exactly
// once, and it took a test to prove the pool could be poisoned. Invariant: an object
// sitting in a pool is always marked; handing it out clears the mark.
function freeBullet(b){if(!b||b.__pooled)return;b.__pooled=true;if(b.hit){if(b.hit.clear)b.hit.clear();else b.hit.length=0;}if(b.trail)clearBulletTrail(b);else b.trail=[];b.trailCap=0;b.explosive=false;b.homing=false;b.cluster=0;b.radiusBonus=1;b.col=null;b.source=null;b.bounce=0;b.pierce=0;b.maxLife=0;bulletPool.push(b);}
function getParticle(){const q=particlePool.pop();if(__npPoolProbe){if(q)__npPoolAlloc.particlesReused++;else __npPoolAlloc.particlesFresh++;}const p=q||{};p.__pooled=false;p.vx=0;p.vy=0;p.life=0;p.maxLife=1;p.r=1;p.spark=false;p.trail=false;return p;}
// The marker is only set when the object is ACTUALLY stored: the pool is capped, and
// marking a dropped object as pooled would claim it is reusable while nothing holds it.
function freeParticle(p){if(!p||p.__pooled)return;if(particlePool.length<500){p.__pooled=true;particlePool.push(p);}}
// Bulk release for the reset paths. `bullets.length=0` and `bullets=[]` drop every
// live bullet WITHOUT freeBullet(), so neither the bullet nor its trail records ever
// returned to a pool: a boss-death clear threw away up to 260 bullets and ~3,900
// trail points, and the next run allocated them again. The guard above makes this
// safe to call even if some of those bullets were already released individually.
function releaseBullets(list){if(!Array.isArray(list))return 0;for(let i=0;i<list.length;i++)freeBullet(list[i]);return list.length;}
// (There is deliberately no releaseParticles(): every list drop that also contains
// particles either keeps those particles alive — the checkpoint restore — or empties the
// particle pool on the very next line — startRun() — so a bulk particle release has no
// correct call site today.)
const ORIGINAL_BULLET_TRAIL_CAP=15;
function getProjectileTrailCap(b){
  const reach=player&&Number.isFinite(player.range)?player.range:1;
  const scaled=Math.round(ORIGINAL_BULLET_TRAIL_CAP*(0.25+Math.max(0,reach-1)*0.42));
  return clamp(scaled,3,Math.floor(ORIGINAL_BULLET_TRAIL_CAP*2/3));
}
// Trail points come from a pool. A live trail pushed a fresh {x,y} literal per
// bullet per frame — 60 bullets at 60 fps is 3,600 short-lived objects a second,
// all of them garbage-collected moments later — and the pool already exists for
// the bullets themselves, so this closes the remaining hole in that path.
const trailPointPool=[];
const TRAIL_POOL_LIMIT=768;
function getTrailPoint(x,y){const q=trailPointPool.pop();if(__npPoolProbe){if(q)__npPoolAlloc.trailsReused++;else __npPoolAlloc.trailsFresh++;}const p=q||{x:0,y:0};p.x=x;p.y=y;return p;}
function recycleTrailPoint(p){if(p&&trailPointPool.length<TRAIL_POOL_LIMIT)trailPointPool.push(p);}
function pushBulletTrail(b,x,y){b.trail.push(getTrailPoint(x,y));}
function clearBulletTrail(b){const t=b.trail;if(!t)return;for(let i=0;i<t.length;i++)recycleTrailPoint(t[i]);t.length=0;}
function trimBulletTrail(b){
  const cap=b.trailCap||getProjectileTrailCap(b);
  while(b.trail&&b.trail.length>cap)recycleTrailPoint(b.trail.shift());
}
window.__npTrailPoolSize=function(){return trailPointPool.length;};
// Pool occupancy probe for the regression test. __npTrailPoolSize alone could not
// see the bug: a bulk clear leaves the trail pool EMPTY, which looks identical to
// "pooling never filled it".
// orbs was missing from this probe, so nothing could observe orb reuse on the
// collect path — the exact gap that let the 6.7 % canvas-pass number stand
// unchallenged. Every pool in this file is reported.
window.__npPoolSizes=function(){return {bullets:bulletPool.length,particles:particlePool.length,trails:trailPointPool.length,orbs:orbPool.length,ghosts:ghostPool.length,ebullets:ebulletPool.length};};
// How many pool entries are duplicates of another entry, i.e. objects that could be
// handed to two live entities at once. 0 is the only acceptable value, and it is the
// observable consequence of the __pooled guard.
window.__npPoolStats=function(){
  __npPoolProbe=true;
  return Object.assign({},__npPoolAlloc);
};
window.__npPoolStatsReset=function(){__npPoolProbe=true;for(const k in __npPoolAlloc)__npPoolAlloc[k]=0;};
window.__npPoolAliasing=function(){
  const dup=(a)=>{const seen=new Set(a);return a.length-seen.size;};
  return {bullets:dup(bulletPool),particles:dup(particlePool),trails:dup(trailPointPool),orbs:dup(orbPool),ghosts:dup(ghostPool),ebullets:dup(ebulletPool)};
};
// The invariant the guards exist to protect: an object that is still referenced by a
// live list must never also sit in a pool. A bulk release that forgets to detach its
// array breaks exactly this, and it is invisible until two entities share one object.
window.__npPoolLiveOverlap=function(){
  const count=function(pool,live){if(!Array.isArray(live))return 0;const inPool=new Set(pool);let n=0;for(let i=0;i<live.length;i++)if(inPool.has(live[i]))n++;return n;};
  return {bullets:count(bulletPool,bullets),particles:count(particlePool,typeof particles!=='undefined'?particles:null),orbs:count(orbPool,typeof orbs!=='undefined'?orbs:null),ghosts:count(ghostPool,typeof ghosts!=='undefined'?ghosts:null),ebullets:count(ebulletPool,typeof ebullets!=='undefined'?ebullets:null)};
};

function getOrb(){const g=orbPool.pop();if(__npPoolProbe){if(g)__npPoolAlloc.orbsReused++;else __npPoolAlloc.orbsFresh++;}const o=g||{};o.__pooled=false;o.x=0;o.y=0;o.val=0;return o;}
// Same double-release guard as the bullet pool, plus the cap the other two pools
// already had: freeOrb was the only unbounded pool in the game (a drop burst of 40
// orbs per kill, every kill, for the whole run).
const ORB_POOL_LIMIT=512;
function freeOrb(o){if(!o||o.__pooled)return;if(orbPool.length<ORB_POOL_LIMIT){o.__pooled=true;orbPool.push(o);}}


// Ghost pool: during movement a ghost is spawned on up to 60% of frames plus
// every dash/rush frame, and each one was a fresh object literal. Ghosts are
// fully overwritten on spawn (x,y,r,life,maxLife,angle,col), so reuse is safe.
function getGhost(){const p=ghostPool.pop();if(__npPoolProbe){if(p)__npPoolAlloc.ghostsReused++;else __npPoolAlloc.ghostsFresh++;}const g=p||{};g.__pooled=false;return g;}
// Same __pooled double-release guard as the bullet pool: two live ghosts sharing
// one object would animate two afterimages from one position.
function freeGhost(g){if(!g||g.__pooled)return;g.__pooled=true;ghostPool.push(g);}
function releaseGhosts(arr){if(!Array.isArray(arr))return;for(let i=arr.length-1;i>=0;i--)freeGhost(arr[i]);}
// Enemy-bullet pool: bosses/snipers/teleporters fire constantly; each shot was
// a fresh object literal. All fields are overwritten by enemyShot on spawn.
function getEBullet(){const p=ebulletPool.pop();if(__npPoolProbe){if(p)__npPoolAlloc.ebulletsReused++;else __npPoolAlloc.ebulletsFresh++;}const b=p||{};b.__pooled=false;b.col=null;return b;}
function freeEBullet(b){if(!b||b.__pooled)return;b.__pooled=true;ebulletPool.push(b);}
function releaseEBullets(arr){if(!Array.isArray(arr))return;for(let i=arr.length-1;i>=0;i--)freeEBullet(arr[i]);}

// Bumped on every arena geometry rebuild. The minimap bakes its static layer under a
// key of (size, pad, scale, runId, wall count) — and runId is RESTORED by
// restoreRunSnapshot(), which regenerates the walls first: a Continue in the same page
// can therefore produce a byte-identical key for a DIFFERENT arena, and the bake would
// keep painting the previous level's walls. Count alone cannot see this (the layout is
// random but the count is fixed), so the rebuild itself is versioned.
let arenaVersion=0;
function buildWalls(){arenaVersion++;walls=[];const b=60;walls.push({x:-b,y:-b,w:WORLD+2*b,h:b,border:true,edge:'top'});walls.push({x:-b,y:WORLD,w:WORLD+2*b,h:b,border:true,edge:'bottom'});walls.push({x:-b,y:0,w:b,h:WORLD,border:true,edge:'left'});walls.push({x:WORLD,y:0,w:b,h:WORLD,border:true,edge:'right'});
  for(let i=0;i<35;i++){const sz=randi(40,120),x=rand(160,WORLD-260),y=rand(160,WORLD-260);if(dist2(x,y,WORLD/2,WORLD/2)<300*300)continue;walls.push({x,y,w:sz,h:randi(40,120),crate:Math.random()<0.6});}
  rebuildWallIndex();}

/* ===== WALL SPATIAL INDEX =====
 * Walls change only inside buildWalls() (arenaVersion++), so a cell index is built
 * once per arena instead of scanning all 39 walls per query. Before this index the
 * per-frame wall loops were O(entities × walls): every bullet substep ran ptInWall,
 * every ebullet ran the blocked scan, every enemy ran circleVsWalls — roughly 15k
 * wall-rect checks per busy frame. Queries now touch only the overlapped cells.
 * The candidate list preserves the original wall ORDER (sorted by _wi, the index
 * in `walls`), because circleVsWalls resolves against walls sequentially and the
 * final position depends on that order when walls overlap. */
const WALL_CELL=256, WALL_ORIGIN=120; // border walls extend 60px past the world edge
// Per-cell wall lists, rebuilt only inside rebuildWallIndex() (per arena — never
// per frame). The lists hold walls in `walls` array order, so queries see the
// same sequence the old linear scan used.
let wallCells=null,wallGW=0,wallGH=0,wallIndexVersion=-1;
const __npWallCand=[];let __npWallMark=0;
function rebuildWallIndex(){
  if(!Array.isArray(walls))return;
  wallGW=Math.ceil((WORLD+2*WALL_ORIGIN)/WALL_CELL);wallGH=wallGW;
  if(!wallCells||wallCells.length!==wallGW*wallGH){wallCells=new Array(wallGW*wallGH);for(let i=0;i<wallCells.length;i++)wallCells[i]=[];}
  else for(let i=0;i<wallCells.length;i++)wallCells[i].length=0;
  for(let wi=0;wi<walls.length;wi++){
    const w=walls[wi];w._wi=wi;
    const gx0=clamp(((w.x+WALL_ORIGIN)/WALL_CELL)|0,0,wallGW-1),gx1=clamp(((w.x+w.w+WALL_ORIGIN)/WALL_CELL)|0,0,wallGW-1);
    const gy0=clamp(((w.y+WALL_ORIGIN)/WALL_CELL)|0,0,wallGH-1),gy1=clamp(((w.y+w.h+WALL_ORIGIN)/WALL_CELL)|0,0,wallGH-1);
    for(let gy=gy0;gy<=gy1;gy++)for(let gx=gx0;gx<=gx1;gx++){wallCells[gy*wallGW+gx].push(w);}
  }
  wallIndexVersion=arenaVersion;
}
// Collect walls overlapping the rect [x0,x1]×[y0,y1] into a shared scratch (a
// caller must not run another wall query while still consuming this one — none
// do today: candidate processing is pure math). Duplicates are removed via a
// monotonically increasing mark so a wall spanning several cells is checked once.
function wallRectQuery(x0,y0,x1,y1){
  __npWallCand.length=0;
  if(!wallCells||wallIndexVersion!==arenaVersion)rebuildWallIndex();
  if(!wallCells)return __npWallCand;
  __npWallMark++;
  const gx0=clamp(((x0+WALL_ORIGIN)/WALL_CELL)|0,0,wallGW-1),gx1=clamp(((x1+WALL_ORIGIN)/WALL_CELL)|0,0,wallGW-1);
  const gy0=clamp(((y0+WALL_ORIGIN)/WALL_CELL)|0,0,wallGH-1),gy1=clamp(((y1+WALL_ORIGIN)/WALL_CELL)|0,0,wallGH-1);
  for(let gy=gy0;gy<=gy1;gy++)for(let gx=gx0;gx<=gx1;gx++){
    const cell=wallCells[gy*wallGW+gx];
    for(let ci=0;ci<cell.length;ci++){const w=cell[ci];if(w._wmark!==__npWallMark){w._wmark=__npWallMark;__npWallCand.push(w);}}
  }
  // Multi-cell collection is ordered by cell, not by wall index — but the
  // sequential per-wall resolution is order-dependent when walls overlap, so
  // restore the original `walls` order (insertion sort: candidates are tiny,
  // 1–3 walls per query, and the sort must not allocate).
  for(let i=1;i<__npWallCand.length;i++){const w=__npWallCand[i];let j=i-1;while(j>=0&&__npWallCand[j]._wi>w._wi){__npWallCand[j+1]=__npWallCand[j];j--;}__npWallCand[j+1]=w;}
  return __npWallCand;
}
// Shared result records. Every caller reads .x/.y/.hit synchronously before any
// other call that writes the same scratch (verified in the audit); the two
// scratches stay distinct so a moveCircleSweptSlide result is not clobbered by
// the circleVsWalls calls that happen between its creation and its last read.
const __npCircWallOut={x:0,y:0},__npMoveOut={x:0,y:0,hit:false};
function circleVsWalls(x,y,r,pass){
  if(pass){__npCircWallOut.x=x;__npCircWallOut.y=y;return __npCircWallOut;}
  let px=x,py=y;
  const cand=wallRectQuery(px-r,py-r,px+r,py+r);
  for(let i=0;i<cand.length;i++){const w=cand[i];
    const inside=px>w.x&&px<w.x+w.w&&py>w.y&&py<w.y+w.h;
    if(inside){const ld=px-w.x,rd=w.x+w.w-px,td=py-w.y,bd=w.y+w.h-py;const m=Math.min(ld,rd,td,bd);if(m===ld)px=w.x-r-1;else if(m===rd)px=w.x+w.w+r+1;else if(m===td)py=w.y-r-1;else py=w.y+w.h+r+1;continue;}
    const cx=clamp(px,w.x,w.x+w.w),cy=clamp(py,w.y,w.y+w.h);const dx=px-cx,dy=py-cy,d2=dx*dx+dy*dy;
    if(d2<r*r){const d=Math.sqrt(d2)||0.001;const push=(r-d)+0.5;px+=dx/d*push;py+=dy/d*push;}
  }
  if(px!==x||py!==y){
    // A wall pushed the circle. The push can carry it into a cell the index
    // query never saw (the index only covered the pre-push bounds), and the
    // sequential per-wall resolution is order-dependent — so re-run the
    // original full ordered scan over every wall from the unmodified input.
    // This branch is the bit-exact reference algorithm; the indexed pass above
    // is only ever an accelerator for the no-contact case, which returns the
    // input unchanged (exactly what a scan over walls with no overlaps yields).
    //
    // Restricting this restart to an r-neighbourhood index query was tried and
    // measured 0 divergences in 400k samples — and still REJECTED: the `inside`
    // branch teleports the circle to w.x-r-1, not to the wall surface, so a
    // wall far outside the input's r-neighbourhood can be entered and then
    // resolved. Equivalence is not provable, so the O(walls) restart stays.
    px=x;py=y;
    for(let wi=0;wi<walls.length;wi++){const w=walls[wi];
      const inside=px>w.x&&px<w.x+w.w&&py>w.y&&py<w.y+w.h;
      if(inside){const ld=px-w.x,rd=w.x+w.w-px,td=py-w.y,bd=w.y+w.h-py;const m=Math.min(ld,rd,td,bd);if(m===ld)px=w.x-r-1;else if(m===rd)px=w.x+w.w+r+1;else if(m===td)py=w.y-r-1;else py=w.y+w.h+r+1;continue;}
      const cx=clamp(px,w.x,w.x+w.w),cy=clamp(py,w.y,w.y+w.h);const dx=px-cx,dy=py-cy,d2=dx*dx+dy*dy;
      if(d2<r*r){const d=Math.sqrt(d2)||0.001;const push=(r-d)+0.5;px+=dx/d*push;py+=dy/d*push;}
    }
  }
  __npCircWallOut.x=px;__npCircWallOut.y=py;return __npCircWallOut;
}
function ptInWall(x,y){
  const cand=wallRectQuery(x,y,x,y);
  for(let i=0;i<cand.length;i++){const w=cand[i];if(x>w.x&&x<w.x+w.w&&y>w.y&&y<w.y+w.h)return true;}
  return false;
}
// First wall (original array order) containing the point — same wall the linear
// scan used to return; callers pick a push-out direction from it.
function wallContainingPoint(x,y){
  const cand=wallRectQuery(x,y,x,y);
  for(let i=0;i<cand.length;i++){const w=cand[i];if(x>w.x&&x<w.x+w.w&&y>w.y&&y<w.y+w.h)return w;}
  return null;
}
function resolveCircleWallEntity(o,r){if(!o)return;const c=circleVsWalls(o.x,o.y,r,false);o.x=clamp(c.x,r,WORLD-r);o.y=clamp(c.y,r,WORLD-r);if(ptInWall(o.x,o.y)){o.kx=0;o.ky=0;}}
function moveCircleSweptSlide(x,y,dx,dy,r,pass){
  // Returns the shared __npMoveOut record instead of a fresh {x,y,hit} per frame.
  // Contract: the caller consumes x/y/hit before the next moveCircleSweptSlide
  // call (the only caller reads them immediately after the call).
  if(pass){__npMoveOut.x=clamp(x+dx,r,WORLD-r);__npMoveOut.y=clamp(y+dy,r,WORLD-r);__npMoveOut.hit=false;return __npMoveOut;}
  let cx=x,cy=y,hit=false;
  const dist=Math.hypot(dx,dy);
  const steps=Math.max(1,Math.ceil(dist/Math.max(2,r*0.42)));
  const sx=dx/steps,sy=dy/steps;
  for(let i=0;i<steps;i++){
    let tx=cx+sx,ty=cy;
    let c=circleVsWalls(tx,ty,r,false);
    if(Math.abs(c.x-tx)>0.25||Math.abs(c.y-ty)>0.25)hit=true;
    cx=clamp(c.x,r,WORLD-r);cy=clamp(c.y,r,WORLD-r);
    tx=cx;ty=cy+sy;
    c=circleVsWalls(tx,ty,r,false);
    if(Math.abs(c.x-tx)>0.25||Math.abs(c.y-ty)>0.25)hit=true;
    cx=clamp(c.x,r,WORLD-r);cy=clamp(c.y,r,WORLD-r);
    if(ptInWall(cx,cy)){const safe=circleVsWalls(cx,cy,r,false);cx=clamp(safe.x,r,WORLD-r);cy=clamp(safe.y,r,WORLD-r);hit=true;}
  }
  __npMoveOut.x=cx;__npMoveOut.y=cy;__npMoveOut.hit=hit;return __npMoveOut;
}
function spawnXPOrb(x,y,val){if(orbs.length>=CAP_ORBS){const old=orbs.shift();if(old)freeOrb(old);}const o=getOrb();o.x=x+rand(-12,12);o.y=y+rand(-12,12);o.val=val;orbs.push(o);return o;}

function setPhase(){isNight=(waveNum%2===1);const el=document.getElementById('phase');const dn=isNight?TT('NIGHT'):TT('DAY');const wn=weather&&weather!=='clear'?' · '+TT(WEATHER_NAMES&&WEATHER_NAMES[weather]||weather):'';el.textContent=dn+wn;el.style.color=isNight?'#8c6fd6':'#ffd86b';}

// Weather system
