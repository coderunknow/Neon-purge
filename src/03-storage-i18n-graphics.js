const STORE={settings:'np_settings_v3',shop:'np_shopOwned_v3',gold:'np_gold_v3',highscore:'np_highscore',achieve:'np_achieve',daily:'np_daily_contract_v1'};
const __npKeyBindingActions=Object.freeze([
  Object.freeze({id:'moveUp',key:'w',defaultCode:'KeyW',label:'CONTROL_MOVE_UP'}),
  Object.freeze({id:'moveDown',key:'s',defaultCode:'KeyS',label:'CONTROL_MOVE_DOWN'}),
  Object.freeze({id:'moveLeft',key:'a',defaultCode:'KeyA',label:'CONTROL_MOVE_LEFT'}),
  Object.freeze({id:'moveRight',key:'d',defaultCode:'KeyD',label:'CONTROL_MOVE_RIGHT'}),
  Object.freeze({id:'dash',key:' ',defaultCode:'Space',label:'CONTROL_DASH'}),
  Object.freeze({id:'weaponToggle',key:'q',defaultCode:'KeyQ',label:'CONTROL_CYCLE_WEAPON'}),
  Object.freeze({id:'weapon1',key:'1',defaultCode:'Digit1',label:'CONTROL_WEAPON_GUN'}),
  Object.freeze({id:'weapon2',key:'2',defaultCode:'Digit2',label:'CONTROL_WEAPON_SWORD'}),
  Object.freeze({id:'weapon3',key:'3',defaultCode:'Digit3',label:'CONTROL_WEAPON_ROCKET'}),
  Object.freeze({id:'weapon4',key:'4',defaultCode:'Digit4',label:'CONTROL_WEAPON_RAIL'}),
  Object.freeze({id:'autoFire',key:'o',defaultCode:'KeyO',label:'CONTROL_AUTO_FIRE'}),
  Object.freeze({id:'autoTarget',key:'v',defaultCode:'KeyV',label:'CONTROL_TARGET_PRIORITY'}),
  Object.freeze({id:'skill1',key:'e',defaultCode:'KeyE',label:'CONTROL_SKILL_1'}),
  Object.freeze({id:'skill2',key:'r',defaultCode:'KeyR',label:'CONTROL_SKILL_2'}),
  Object.freeze({id:'skill3',key:'f',defaultCode:'KeyF',label:'CONTROL_SKILL_3'}),
  Object.freeze({id:'skill4',key:'g',defaultCode:'KeyG',label:'CONTROL_SKILL_4'}),
  Object.freeze({id:'skill5',key:'t',defaultCode:'KeyT',label:'CONTROL_SKILL_5'}),
  Object.freeze({id:'shop',key:'b',defaultCode:'KeyB',label:'CONTROL_SHOP'}),
  Object.freeze({id:'craft',key:'k',defaultCode:'KeyK',label:'CONTROL_CRAFT'}),
]);
const __npKeyBindingAllowedCodes=Object.freeze([
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(letter=>'Key'+letter),
  ...'0123456789'.split('').map(number=>'Digit'+number),
  'ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'
]);
const __npKeyBindingDefaults=Object.freeze(Object.fromEntries(__npKeyBindingActions.map(action=>[action.id,action.defaultCode])));
function __npDefaultKeyBindings(){return Object.assign({},__npKeyBindingDefaults);}
function __npSanitizeKeyBindings(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return __npDefaultKeyBindings();
  const out={},used=new Set();
  for(const action of __npKeyBindingActions){
    if(!Object.prototype.hasOwnProperty.call(raw,action.id))return __npDefaultKeyBindings();
    const code=raw[action.id];
    if(typeof code!=='string'||!__npKeyBindingAllowedCodes.includes(code)||used.has(code))return __npDefaultKeyBindings();
    if(code==='KeyR'&&action.id!=='skill2')return __npDefaultKeyBindings();
    used.add(code);out[action.id]=code;
  }
  return out;
}
const __npShipClassIds=Object.freeze(['balanced','scout','vanguard','engineer']);
const __npShipClassConfig=Object.freeze({
  balanced:Object.freeze({hp:1,speed:1,magnet:1,engineer:1}),
  scout:Object.freeze({hp:0.88,speed:1.18,magnet:1.15,engineer:1}),
  vanguard:Object.freeze({hp:1.25,speed:0.9,magnet:1,engineer:1}),
  engineer:Object.freeze({hp:0.9,speed:0.9,magnet:1.3,engineer:1.25}),
});
function __npHasShipClass(id){return __npShipClassIds.includes(id);}
function __npApplyShipClass(p,id){
  if(!p)return;
  const valid=__npHasShipClass(id)?id:'balanced',spec=__npShipClassConfig[valid];
  p.shipClass=valid;p.maxHp=Math.max(1,Math.round(p.maxHp*spec.hp));p.hp=p.maxHp;
  p.speed*=spec.speed;p.magnetRange*=spec.magnet;p.engineer*=spec.engineer;
}
function __cgGetDataModule(){
  try{
    const sdk=window.CrazyGames&&window.CrazyGames.SDK;
    return sdk&&sdk.data?sdk.data:null;
  }catch(_){return null;}
}
function __cgDataAvailable(){
  return window.__PLATFORM__==='crazygames' && !!window.__cgSDKReady && !!__cgGetDataModule();
}
function __cgGetUserData(key, fallback) {
  // CrazyGames SDK v3 Data Module mirrors localStorage: getItem/setItem/removeItem.
  // The old legacy user-data API is not valid for current CrazyGames submissions.
  const useSdk=__cgDataAvailable();
  try {
    const data=__cgGetDataModule();
    if (useSdk && data && typeof data.getItem === 'function') {
      const val = data.getItem(key);
      if (val !== undefined && val !== null) return val;
      // On CrazyGames after SDK init, the Data Module is authoritative. It already
      // handles guest local persistence and account sync, so don't fall through to
      // raw localStorage and accidentally resurrect stale pre-migration data.
      return fallback;
    }
  } catch (_) {}
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      try { return JSON.parse(raw); } catch (_) { return raw; }
    }
  } catch (_) {}
  return fallback;
}
let __npStorageWarned=false;
function __cgSetUserData(key, value) {
  let savedSDK = false;
  const toStore = typeof value === 'string' ? value : JSON.stringify(value);
  try {
    const data=__cgGetDataModule();
    if (__cgDataAvailable() && data && typeof data.setItem === 'function') {
      data.setItem(key, toStore);
      savedSDK = true;
    }
  } catch (_) {}
  try {
    localStorage.setItem(key, toStore);
    return true;
  } catch (e) {
    if (!savedSDK && !__npStorageWarned) {
      __npStorageWarned = true;
      try { if (typeof floatText === 'function' && typeof player !== 'undefined' && player) floatText(player.x, player.y - 50, 'SAVE FAILED – STORAGE FULL', '#ff5a5a', true); } catch (_) {}
    }
    return savedSDK;
  }
}
function __cgRemoveUserData(key){
  try{const data=__cgGetDataModule();if(__cgDataAvailable()&&data&&typeof data.removeItem==='function')data.removeItem(key);}catch(_){}
  try{localStorage.removeItem(key);}catch(_){}
}
// L-CRIT-3 FIX: __cgGetUserData returns the raw string when localStorage holds
// corrupt (non-JSON) data. The previous implementation re-ran JSON.parse on that
// string and threw — taking down the whole boot. Wrap the parse so we fall back
// to `fallback` instead of crashing every caller (shop/achieve/settings/run-save).
function loadJSON(key,fallback){
  const v=__cgGetUserData(key,fallback);
  if(typeof v!=='string')return v;
  try{return JSON.parse(v);}catch(_){return fallback;}
}
function saveJSON(key,value){return __cgSetUserData(key,value);}
function loadNumber(key,fallback=0){const v=__cgGetUserData(key,fallback);const n=Number(v);return Number.isFinite(n)?n:fallback;}
// Boot-time settings schema guard. `loadJSON` returns whatever JSON was stored:
// a literal `null` made `savedSettings.lang` throw at boot and killed the game,
// while finite-but-out-of-range numbers installed values the runtime cannot use
// (vol 9 throws IndexSizeError on HTMLMediaElement.volume in real browsers,
// gfx 99 makes every glow multiplier undefined, fpsCap -5 disables the render
// throttle). Unknown keys are preserved for forward compatibility; only the
// fields the runtime consumes are normalised, once, before any consumer runs.
// `difficulty`/`gameMode` are deliberately left raw: their existing restore
// guard rejects null/'' (Number(null) === 0 would silently select EASY), and
// `reduceMotion` stays absent unless it is an explicit boolean so an unrelated
// save cannot freeze the OS-derived default (see __npReduceMotionExplicit).
function __npSanitizeSettings(raw){
  const s=(raw&&typeof raw==='object'&&!Array.isArray(raw))?raw:{};
  const out=Object.assign({},s);
  const num=(key,def,min,max)=>{
    // Strict `typeof number`: Number(null) === 0, so coercion would turn a
    // corrupt null into EASY-like defaults (gfx 0, vol 0) instead of the real
    // fallback. The original consumers used Number.isFinite(raw[key]) too.
    const v=s[key];
    out[key]=(typeof v==='number'&&Number.isFinite(v))?Math.min(max,Math.max(min,v)):def;
  };
  num('gfx',2,0,3);out.gfx=Math.round(out.gfx);
  num('vol',0.45,0,1);
  num('sfxVol',0.5,0,1);
  num('colorIntensity',1,0.75,1.25);
  num('textScale',1,0.85,1.25);
  num('mobileCombatScale',1,0.5,2);
  num('mobileOpacity',0.65,0.2,1);
  if(![30,60,90,120].includes(s.fpsCap))out.fpsCap=60;
  out.autoTargetMode=['nearest','elite','boss'].includes(s.autoTargetMode)?s.autoTargetMode:'nearest';
  out.shipClass=__npHasShipClass(s.shipClass)?s.shipClass:'balanced';
  out.highContrast=s.highContrast===true;
  out.keyBindings=__npSanitizeKeyBindings(s.keyBindings);
  return out;
}
const savedSettings=__npSanitizeSettings(loadJSON(STORE.settings,{}));
let autoTargetMode=savedSettings.autoTargetMode;
let shipClass=savedSettings.shipClass;
const LANG={
  en:{
    HULL:'HULL INTEGRITY',SHIELD:'SHIELD',MANA:'ENERGY',XP:'EXPERIENCE',WAVE:'WAVE',CLASSIC:'CLASSIC',DIFFICULTY:'DIFFICULTY',TIME_LEFT:'TIME REMAINING',BOSS_ACTIVE:'BOSS ENGAGED',RESUME:'RESUME',SHOP:'ARMORY',SETTINGS:'SETTINGS',BACK:'BACK',MAIN_MENU:'MAIN MENU',PAUSED:'SYSTEM PAUSED',LEVEL_UP:'SYSTEM UPGRADE',READY:'READY',NO_MANA:'INSUFFICIENT ENERGY',NOT_ENOUGH_GOLD:'INSUFFICIENT CREDITS',REROLLED:'MODIFIED',STATS:'STATISTICS',SELECT_SHIP_CLASS:'SELECT YOUR SHIP',SHIP_CLASS_NOTE:'Applies to new runs; Continue keeps its saved class.',SHIP_CLASS_BALANCED:'BALANCED',SHIP_CLASS_BALANCED_DESC:'Standard hull and drive. No trade-offs.',SHIP_CLASS_SCOUT:'SCOUT',SHIP_CLASS_SCOUT_DESC:'+18% speed, +15% pickup range, −12% max hull.',SHIP_CLASS_VANGUARD:'VANGUARD',SHIP_CLASS_VANGUARD_DESC:'+25% max hull, −10% speed.',SHIP_CLASS_ENGINEER:'ENGINEER',SHIP_CLASS_ENGINEER_DESC:'+25% turret efficiency, +30% pickup range, −10% speed and hull.',SHARE_BEST:'SHARE BEST RUN',BEST_RUN:'BEST RUN',RUN_TIME:'TIME',SHIP_CLASS_LABEL:'SHIP CLASS',DEFEAT:'DEFEAT',SHARE_COPIED:'RUN SUMMARY COPIED',SHARE_OPENED:'SHARE SHEET OPENED',SHARE_CANCELLED:'SHARE CANCELLED',SHARE_SELECT_COPY:'SELECT TEXT TO COPY',SHARE_FALLBACK_LABEL:'Run summary to copy',SHARE_NO_RUN:'NO RUNS YET',CLOSE:'CLOSE',CRAFT:'CRAFT',CRAFT_STATION:'CRAFTING STATION',MATERIALS:'RESOURCES',HINT_PC:'<b>WASD/Arrows</b> Move · <b>Mouse</b> Aim · <b>LMB</b> Fire · <b>SPACE</b> Dash<br><b>Q/1-4</b> Weapon · <b>O</b> Auto-fire · <b>V</b> Target priority · <b>E/R/F/G/T</b> Skills · <b>B</b> Shop · <b>K</b> Craft · <b>TAB</b> Stats · <b>ESC</b> Pause',HINT_MOBILE:'<b>Touch</b> Move/Fire · <b>Left Stick</b> Move · <b>Right Stick</b> Aim & Fire<br><b>DASH</b> Dash · <b>E/R/F/G/T</b> Skills · <b>CRAFT</b> Craft · <b>WPN</b> Weapon · <b>MENU</b> Pause',
    HIGH_CONTRAST_OFF:'HIGH CONTRAST OFF',HIGH_CONTRAST_ON:'HIGH CONTRAST ON',EDIT_CONTROLS:'EDIT CONTROLS',KEYBOARD_CONTROLS:'KEYBOARD CONTROLS',RESTORE_DEFAULTS:'RESTORE DEFAULTS',PRESS_A_KEY:'PRESS A KEY · ESC TO CANCEL',KEY_BINDING_HELP:'Letters, numbers, arrows and Space are supported. Escape and Tab stay fixed; R retries after defeat (it may also stay on skill 2). Keys 1–3 still pick level-up cards.',KEY_BINDING_BUSY:'That key is already assigned.',KEY_BINDING_RESERVED:'That key is reserved for another action.',KEY_BINDING_INVALID:'Use a letter, number, arrow or Space.',KEY_BINDING_UPDATED:'Key binding updated.',KEY_BINDING_CANCELLED:'Key change cancelled.',FIXED_KEYS:'Fixed: Escape pauses · Tab opens stats · R retries after defeat · 1–3 choose level-up cards.',CONTROL_MOVE_UP:'MOVE UP',CONTROL_MOVE_DOWN:'MOVE DOWN',CONTROL_MOVE_LEFT:'MOVE LEFT',CONTROL_MOVE_RIGHT:'MOVE RIGHT',CONTROL_DASH:'DASH',CONTROL_CYCLE_WEAPON:'CYCLE WEAPON',CONTROL_WEAPON_GUN:'GUN',CONTROL_WEAPON_SWORD:'SWORD',CONTROL_WEAPON_ROCKET:'ROCKET',CONTROL_WEAPON_RAIL:'RAILGUN',CONTROL_AUTO_FIRE:'AUTO-FIRE',CONTROL_TARGET_PRIORITY:'TARGET PRIORITY',CONTROL_SKILL_1:'SKILL 1 · TIME FRACTURE',CONTROL_SKILL_2:'SKILL 2 · NOVA BURST',CONTROL_SKILL_3:'SKILL 3 · PHANTOM RUSH',CONTROL_SKILL_4:'SKILL 4 · ORBITAL SHIELD',CONTROL_SKILL_5:'SKILL 5 · PLASMA STORM',CONTROL_SHOP:'OPEN SHOP',CONTROL_CRAFT:'OPEN CRAFTING',
    SURE:'Are you sure?',RESTART_RUN:'Restart current run?',CLEAR_DATA:'Wipe all system data? This cannot be undone!',DELETE_ALL:'DELETE ALL',CANCEL:'CANCEL',YES:'YES',NO:'NO',VICTORY:'VICTORY ACHIEVED',EVACUATION_SUCCESS:'UFO EVACUATION SUCCESSFUL',SESSION_SUMMARY:'SESSION SUMMARY',WATCH_AD_REVIVE:'WATCH AD TO REVIVE',REWARD_REVIVE:'REWARD REVIVE!',TOTAL_BADGES:'TOTAL BADGES',SCORE:'SCORE',KILLS:'KILLS',GOLD_EARNED:'GOLD EARNED',
    BADGE_MUTATED:'MUTATED VICTORY BADGE',BADGE_SAHARA:'SAHARA ELITE BADGE',BADGE_MUTATED_EFF:'+15% Max HP & +15% Damage',BADGE_SAHARA_EFF:'+15% Move Speed & +15% Dodge',
    SURE_RESTART:'Restart current run?',SURE_CLEAR:'Wipe all system data? This cannot be undone!',
    VICTORY_ADV:'WON ADVENTURE MODE',PLAY_AGAIN:'PLAY AGAIN',
    MAP_MUTATED_TITLE:'MUTATED ZONE',MAP_MUTATED_MECH:'<b>MAP MECHANIC: GENETIC MUTATION</b><br>Dense Neon radiation in this zone has mutated all biological structures:<br>• <b>Mutated Threats:</b> All enemies have +50% size and collision radius.<br>• <b>Biological Fortification:</b> +25% Max HP for all active threats.<br>• <b>Recommended Strategy:</b> Maintain extreme distance, utilize piercing (Railgun) or wide-area (Plasma Storm) armament.',
    MAP_SAHARA_TITLE:'ENDLESS SAHARA',MAP_SAHARA_MECH:'<b>MAP MECHANIC: DESERT WASTELAND</b><br>Journey deep into the endless, unforgiving expanse of the Sahara Wasteland:<br>• <b>Fierce Sandstorm:</b> Replaces standard weather with blinding horizontal sandstorms.<br>• <b>Sand Twisters:</b> Colossal sand tornadoes wander the terrain, shredding anything in their path.<br>• <b>Recommended Strategy:</b> Maintain high mobility, monitor twister paths and avoid corner entrapment.',
    TUT_OBJ:'Objective',TUT_OBJ_DESC:'Survive each wave, upgrade your build, collect gold/materials, and deploy turrets to hold the line.',
    TUT_PC:'PC Controls',TUT_PC_DESC:'<b>WASD/Arrows</b> move · <b>Mouse</b> aim · <b>LMB</b> shoot/attack · <b>SPACE</b> dash.<br><b>Q/1-4</b> switch weapons · <b>O</b> toggle auto-fire · <b>V</b> cycle target priority · <b>E/R/F/G/T</b> use skills · <b>B</b> Shop · <b>K</b> Craft · <b>ESC</b> Pause.',
    TUT_MOB:'Mobile Controls',TUT_MOB_DESC:'Left joystick moves, right joystick aims. Right-side buttons handle Dash, Skills, Menu, Craft, and Weapon switching.',
    TUT_COMBAT:'Combat',TUT_COMBAT_DESC:'Keep distance, funnel enemies, dash when surrounded, and invest in upgrades early. Mana powers skills; use Overdrive when energy is full.',
    TUT_CRAFT:'Crafting & Resources',TUT_CRAFT_DESC:'Gold buys permanent shop upgrades. Materials craft turrets and defenses. A pity system ensures missing materials drop more frequently.',
    TUT_SAVE:'Save / Continue',TUT_SAVE_DESC:'Mid-run progress is saved locally. If you die, the continue save is cleared to prevent reloading a failed run.',
    TUT_TIPS:'Pro Tips',TUT_TIPS_DESC:'Prioritize HP/Mana early, keep a panic skill ready, and dismantle old turrets to recover materials.',
    ARIA_PAUSE:'Pause',ARIA_CANVAS:'NEON PURGE game canvas — top-down arena shooter',ARIA_MINIMAP:'Minimap showing enemy and boss positions',ARIA_GFX_LOW:'Graphics quality: Low',ARIA_GFX_MEDIUM:'Graphics quality: Medium',ARIA_GFX_HIGH:'Graphics quality: High',ARIA_GFX_ULTRA:'Graphics quality: Extra High',ARIA_DIFF_EASY:'Difficulty: Easy',ARIA_DIFF_NORMAL:'Difficulty: Normal',ARIA_DIFF_HARD:'Difficulty: Hard',ARIA_DIFF_HELL:'Difficulty: Hell',ARIA_SLOT_GUN:'Equip Gun (slot 1)',ARIA_SLOT_SWORD:'Equip Sword (slot 2)',ARIA_SLOT_ROCKET:'Equip Rocket Launcher (slot 3)',ARIA_SLOT_RAIL:'Equip Railgun (slot 4)',ARIA_SKILL_TIME:'Skill: Time Fracture (E)',ARIA_SKILL_NOVA:'Skill: Nova Burst (R)',ARIA_SKILL_PHANTOM:'Skill: Phantom Rush (F)',ARIA_SKILL_ORBITAL:'Skill: Orbital Shield (G)',ARIA_SKILL_PLASMA:'Skill: Plasma Storm (T)',ARIA_TOGGLE_QUESTS:'Toggle quests',ARIA_PLASMA_CANCEL:'Cancel Plasma Storm',ARIA_DAILY_PROGRESS:'Daily contract progress',ARIA_ANNOUNCER:'Game announcements',ARIA_STREAK_HISTORY:'Daily contract completions, last 7 days',ARIA_STREAK_DONE:'completed',ARIA_STREAK_MISSED:'not completed',ARIA_STREAK_TODAY:'today',
    ANN_DAILY_STREAK:'DAILY STREAK',QUEST_MAIN:'MAIN',QUEST_SIDE:'SIDE',QUEST_COMPLETE:'COMPLETE!',
    Q_kill_any:'EXTERMINATION',Q_kill_gun:'GUN TRAINING',Q_kill_sword:'BLADE DANCE',Q_kill_rocket:'ROCKET HAIL',Q_kill_rail:'RAIL BREAKTHROUGH',Q_kill_elite:'ELITE HUNT',Q_kill_miniboss:'MINIBOSS SLAYER',Q_kill_boss:'BOSS HUNT',Q_kill_skill:'ABILITY TAKEDOWN',Q_dash_use:'DASH TRAINING',Q_dash_hit:'DASH IMPACT',Q_skill_use:'ABILITY SPAM',Q_pickup_mat:'MATERIAL SCAVENGER',Q_craft_turret:'TURRET ENGINEER',Q_craft_mine:'MINEFIELD',Q_survive_wave:'SURVIVOR',Q_combo_reach:'COMBO CHAIN',
    ART_MUTATED_NAME:'MUTATED CORE',ART_MUTATED_DESC:'+15% Max HP',ART_SAHARA_NAME:'SAHARA EYE',ART_SAHARA_DESC:'+15% Movement Speed',ART_UNLOCK_BANNER:'UNLOCK ARTIFACT',ART_OWNED:'OWNED',ART_LOCKED:'LOCKED',ART_PANEL_TITLE:'ANCIENT ARTIFACTS',ART_PROGRESS:'{0}/{1} unlocked',MISSION:'MISSION',
  },
  vi:{
    SCORE:'ĐIỂM',KILLS:'HẠ GỤC',GOLD_EARNED:'VÀNG KIẾM ĐƯỢC',
    HULL:'VỎ TÀU',SHIELD:'GIÁP',MANA:'NĂNG LƯỢNG',XP:'KINH NGHIỆM',WAVE:'LÀN SÓNG',CLASSIC:'CỔ ĐIỂN',DIFFICULTY:'ĐỘ KHÓ',TIME_LEFT:'CÒN LẠI',BOSS_ACTIVE:'BOSS XUẤT HIỆN',RESUME:'TIẾP TỤC',SHOP:'CỬA HÀNG',SETTINGS:'CÀI ĐẶT',BACK:'QUAY LẠI',MAIN_MENU:'MENU CHÍNH',PAUSED:'TẠM DỪNG',LEVEL_UP:'NÂNG CẤP',READY:'SẴN SÀNG',NO_MANA:'HẾT NĂNG LƯỢNG',NOT_ENOUGH_GOLD:'KHÔNG ĐỦ VÀNG',REROLLED:'ĐÃ ĐỔI',STATS:'CHỈ SỐ',SELECT_SHIP_CLASS:'CHỌN LỚP TÀU',SHIP_CLASS_NOTE:'Áp dụng cho lượt mới; Tiếp tục giữ nguyên lớp tàu đã lưu.',SHIP_CLASS_BALANCED:'CÂN BẰNG',SHIP_CLASS_BALANCED_DESC:'Vỏ tàu và động cơ tiêu chuẩn. Không có điểm yếu.',SHIP_CLASS_SCOUT:'TRINH SÁT',SHIP_CLASS_SCOUT_DESC:'Tốc độ +18%, tầm hút +15%, máu tối đa −12%.',SHIP_CLASS_VANGUARD:'TIÊN PHONG',SHIP_CLASS_VANGUARD_DESC:'Máu tối đa +25%, tốc độ −10%.',SHIP_CLASS_ENGINEER:'KỸ SƯ',SHIP_CLASS_ENGINEER_DESC:'Hiệu suất trụ +25%, tầm hút +30%, tốc độ và máu tối đa −10%.',SHARE_BEST:'CHIA SẺ LƯỢT TỐT NHẤT',BEST_RUN:'LƯỢT CHƠI TỐT NHẤT',RUN_TIME:'THỜI GIAN',SHIP_CLASS_LABEL:'LỚP TÀU',DEFEAT:'THẤT BẠI',SHARE_COPIED:'ĐÃ SAO CHÉP TÓM TẮT LƯỢT CHƠI',SHARE_OPENED:'ĐÃ MỞ BẢNG CHIA SẺ',SHARE_CANCELLED:'ĐÃ HỦY CHIA SẺ',SHARE_SELECT_COPY:'CHỌN VĂN BẢN ĐỂ SAO CHÉP',SHARE_FALLBACK_LABEL:'Tóm tắt lượt chơi để sao chép',SHARE_NO_RUN:'CHƯA CÓ LƯỢT CHƠI',CLOSE:'ĐÓNG',CRAFT:'CHẾ TẠO',CRAFT_STATION:'BÀN CHẾ TẠO',MATERIALS:'NGUYÊN LIỆU',HINT_PC:'<b>WASD/Mũi tên</b> Di chuyển · <b>Chuột</b> Ngắm · <b>LMB</b> Bắn · <b>SPACE</b> Dash<br><b>Q/1-4</b> Vũ khí · <b>O</b> Tự bắn · <b>V</b> Ưu tiên mục tiêu · <b>E/R/F/G/T</b> Kỹ năng · <b>B</b> Shop · <b>K</b> Chế tạo · <b>TAB</b> Chỉ số · <b>ESC</b> Tạm dừng',HINT_MOBILE:'<b>Touch</b> Di chuyển/Bắn · <b>Cần trái</b> Di chuyển · <b>Cần phải</b> Ngắm & giữ để bắn<br><b>DASH</b> Dash · <b>E/R/F/G/T</b> Kỹ năng · <b>CRAFT</b> Chế tạo · <b>WPN</b> Vũ khí · <b>MENU</b> Tạm dừng',
    HIGH_CONTRAST_OFF:'TƯƠNG PHẢN CAO TẮT',HIGH_CONTRAST_ON:'TƯƠNG PHẢN CAO BẬT',EDIT_CONTROLS:'CHỈNH PHÍM',KEYBOARD_CONTROLS:'ĐIỀU KHIỂN BÀN PHÍM',RESTORE_DEFAULTS:'ĐẶT LẠI PHÍM',PRESS_A_KEY:'NHẤN PHÍM MỚI · ESC ĐỂ HỦY',KEY_BINDING_HELP:'Hỗ trợ chữ cái, số, phím mũi tên và Space. Escape/Tab cố định; R chơi lại sau khi thua (cũng có thể dùng cho kỹ năng 2). Phím 1–3 vẫn chọn thẻ nâng cấp.',KEY_BINDING_BUSY:'Phím này đã được gán.',KEY_BINDING_RESERVED:'Phím này được dành cho chức năng khác.',KEY_BINDING_INVALID:'Dùng chữ cái, số, phím mũi tên hoặc Space.',KEY_BINDING_UPDATED:'Đã cập nhật phím.',KEY_BINDING_CANCELLED:'Đã hủy đổi phím.',FIXED_KEYS:'Phím cố định: Escape tạm dừng · Tab mở chỉ số · R chơi lại sau khi thua · 1–3 chọn thẻ nâng cấp.',CONTROL_MOVE_UP:'DI CHUYỂN LÊN',CONTROL_MOVE_DOWN:'DI CHUYỂN XUỐNG',CONTROL_MOVE_LEFT:'DI CHUYỂN TRÁI',CONTROL_MOVE_RIGHT:'DI CHUYỂN PHẢI',CONTROL_DASH:'DASH',CONTROL_CYCLE_WEAPON:'ĐỔI VŨ KHÍ',CONTROL_WEAPON_GUN:'SÚNG',CONTROL_WEAPON_SWORD:'KIẾM',CONTROL_WEAPON_ROCKET:'ROCKET',CONTROL_WEAPON_RAIL:'RAILGUN',CONTROL_AUTO_FIRE:'TỰ BẮN',CONTROL_TARGET_PRIORITY:'ƯU TIÊN MỤC TIÊU',CONTROL_SKILL_1:'KỸ NĂNG 1 · TIME FRACTURE',CONTROL_SKILL_2:'KỸ NĂNG 2 · NOVA BURST',CONTROL_SKILL_3:'KỸ NĂNG 3 · PHANTOM RUSH',CONTROL_SKILL_4:'KỸ NĂNG 4 · ORBITAL SHIELD',CONTROL_SKILL_5:'KỸ NĂNG 5 · PLASMA STORM',CONTROL_SHOP:'MỞ CỬA HÀNG',CONTROL_CRAFT:'MỞ CHẾ TẠO',
    SURE:'Bạn có chắc chắn không?',RESTART_RUN:'Khởi động lại lượt chơi hiện tại?',CLEAR_DATA:'Xóa toàn bộ dữ liệu game? Hành động này không thể hoàn tác!',DELETE_ALL:'XÓA TẤT CẢ',CANCEL:'HỦY',YES:'CÓ',NO:'KHÔNG',VICTORY:'CHIẾN THẮNG!',EVACUATION_SUCCESS:'SƠ TÁN THÀNH CÔNG',SESSION_SUMMARY:'TỔNG KẾT PHIÊN',WATCH_AD_REVIVE:'XEM QUẢNG CÁO ĐỂ HỒI SINH',REWARD_REVIVE:'HỒI SINH THÀNH CÔNG!',TOTAL_BADGES:'TỔNG HUY HIỆU',
    BADGE_MUTATED:'HUY HIỆU CHIẾN THẮNG ĐỘT BIẾN',BADGE_SAHARA:'HUY HIỆU TINH NHUỆ SAHARA',BADGE_MUTATED_EFF:'+15% Máu tối đa & +15% Sát thương',BADGE_SAHARA_EFF:'+15% Tốc độ di chuyển & +15% Né tránh',
    SURE_RESTART:'Khởi động lại lượt chơi hiện tại?',SURE_CLEAR:'Xóa toàn bộ dữ liệu game? Hành động này không thể hoàn tác!',
    VICTORY_ADV:'CHIẾN THẮNG CHẾ ĐỘ PHIÊU LƯU',PLAY_AGAIN:'CHƠI LẠI',
    MAP_MUTATED_TITLE:'VÙNG ĐỘT BIẾN',MAP_MUTATED_MECH:'<b>CƠ CHẾ BẢN ĐỒ: ĐỘT BIẾN DI TRUYỀN</b><br>Bức xạ Neon dày đặc tại khu vực này đã làm biến đổi cấu trúc sinh học của mọi sinh vật:<br>• <b>Quái vật Đột biến:</b> Tăng 50% kích thước và phạm vi va chạm.<br>• <b>Cường hóa Sinh học:</b> Tăng 25% Máu tối đa cho toàn bộ kẻ địch.<br>• <b>Chiến thuật:</b> Giữ khoảng cách xa, ưu tiên súng xuyên thấu (Railgun) hoặc tấn công diện rộng (Plasma Storm).',
    MAP_SAHARA_TITLE:'SA HARA VÔ TẬN',MAP_SAHARA_MECH:'<b>CƠ CHẾ BẢN ĐỒ: HOANG MẠC KHẮC NGHIỆT</b><br>Hành trình tiến sâu vào vùng hoang mạc Sahara vô tận đầy ải khắc nghiệt:<br>• <b>Bão Cát Cuồng Nộ:</b> Thay thế thời tiết thông thường bằng bão cát mù mịt cản trở tầm nhìn.<br>• <b>Lốc Xoáy Cát:</b> Những cơn lốc khổng lồ di chuyển ngẫu nhiên, sẵn sàng xé toạc bất cứ ai lọt vào.<br>• <b>Chiến thuật:</b> Di chuyển linh hoạt, theo dõi hướng lốc xoáy và tránh bị kẹt góc.',
    TUT_OBJ:'Mục tiêu',TUT_OBJ_DESC:'Sống sót qua từng làn sóng, nâng cấp nhân vật, thu thập tài nguyên và xây dựng trụ để phòng thủ.',
    TUT_PC:'Điều khiển PC',TUT_PC_DESC:'<b>WASD/Mũi tên</b> di chuyển · <b>Chuột</b> ngắm · <b>LMB</b> bắn/tấn công · <b>SPACE</b> dash.<br><b>Q/1-4</b> đổi vũ khí · <b>O</b> bật/tắt tự bắn · <b>V</b> đổi ưu tiên mục tiêu · <b>E/R/F/G/T</b> dùng kỹ năng · <b>B</b> Shop · <b>K</b> Chế tạo · <b>ESC</b> Tạm dừng.',
    TUT_MOB:'Điều khiển Mobile',TUT_MOB_DESC:'Joystick trái để di chuyển, joystick phải để ngắm. Các nút bên phải dùng để Dash, dùng Kỹ năng, mở Menu, Chế tạo và Đổi vũ khí.',
    TUT_COMBAT:'Chiến đấu',TUT_COMBAT_DESC:'Giữ khoảng cách, dồn địch vào góc, dùng dash khi bị bao vây và nâng cấp sớm. Mana dùng cho kỹ năng; tận dụng Overdrive khi năng lượng đầy.',
    TUT_CRAFT:'Chế tạo & Tài nguyên',TUT_CRAFT_DESC:'Vàng dùng cho nâng cấp vĩnh viễn trong Shop. Nguyên liệu dùng để chế tạo trụ. Cơ chế Pity sẽ hỗ trợ rơi loại nguyên liệu bạn đang thiếu.',
    TUT_SAVE:'Lưu / Tiếp tục',TUT_SAVE_DESC:'Tiến trình giữa trận được lưu cục bộ. Nếu nhân vật chết, dữ liệu tiếp tục sẽ bị xóa để tránh tải lại lượt chơi thất bại.',
    TUT_TIPS:'Mẹo nhỏ',TUT_TIPS_DESC:'Ưu tiên nâng HP/Mana sớm, luôn chuẩn bị sẵn một kỹ năng phòng thân và tháo dỡ trụ cũ để thu hồi nguyên liệu.',
    ARIA_PAUSE:'Tạm dừng',ARIA_CANVAS:'Màn chơi NEON PURGE — game bắn súng arena nhìn từ trên xuống',ARIA_MINIMAP:'Bản đồ nhỏ hiển thị vị trí kẻ địch và boss',ARIA_GFX_LOW:'Chất lượng đồ họa: Thấp',ARIA_GFX_MEDIUM:'Chất lượng đồ họa: Trung bình',ARIA_GFX_HIGH:'Chất lượng đồ họa: Cao',ARIA_GFX_ULTRA:'Chất lượng đồ họa: Rất cao',ARIA_DIFF_EASY:'Độ khó: Dễ',ARIA_DIFF_NORMAL:'Độ khó: Thường',ARIA_DIFF_HARD:'Độ khó: Khó',ARIA_DIFF_HELL:'Độ khó: Địa ngục',ARIA_SLOT_GUN:'Trang bị Súng (khe 1)',ARIA_SLOT_SWORD:'Trang bị Kiếm (khe 2)',ARIA_SLOT_ROCKET:'Trang bị Rocket (khe 3)',ARIA_SLOT_RAIL:'Trang bị Railgun (khe 4)',ARIA_SKILL_TIME:'Kỹ năng: Time Fracture (E)',ARIA_SKILL_NOVA:'Kỹ năng: Nova Burst (R)',ARIA_SKILL_PHANTOM:'Kỹ năng: Phantom Rush (F)',ARIA_SKILL_ORBITAL:'Kỹ năng: Orbital Shield (G)',ARIA_SKILL_PLASMA:'Kỹ năng: Plasma Storm (T)',ARIA_TOGGLE_QUESTS:'Ẩn hoặc hiện nhiệm vụ',ARIA_PLASMA_CANCEL:'Hủy Plasma Storm',ARIA_DAILY_PROGRESS:'Tiến độ nhiệm vụ hằng ngày',ARIA_ANNOUNCER:'Thông báo trò chơi',ARIA_STREAK_HISTORY:'Hoàn thành nhiệm vụ hằng ngày 7 ngày gần nhất',ARIA_STREAK_DONE:'đã hoàn thành',ARIA_STREAK_MISSED:'chưa hoàn thành',ARIA_STREAK_TODAY:'hôm nay',
    ANN_DAILY_STREAK:'CHUỖI HẰNG NGÀY',QUEST_MAIN:'CHÍNH',QUEST_SIDE:'PHỤ',QUEST_COMPLETE:'HOÀN THÀNH!',
    Q_kill_any:'TIÊU DIỆT',Q_kill_gun:'LUYỆN SÚNG',Q_kill_sword:'VŨ ĐIỆU LƯỠM KIẾM',Q_kill_rocket:'MƯA ROCKET',Q_kill_rail:'RAIL ĐỘT PHÁ',Q_kill_elite:'SĂN TINH ANH',Q_kill_miniboss:'DIỆT MINI BOSS',Q_kill_boss:'SĂN BOSS',Q_kill_skill:'HẠ GỤC BẰNG KỸ NĂNG',Q_dash_use:'LUYỆN DASH',Q_dash_hit:'DASH VA CHẠM',Q_skill_use:'LIÊN KỸ NĂNG',Q_pickup_mat:'THU THẬP NGUYÊN LIỆU',Q_craft_turret:'KỸ SƯ TRỤ',Q_craft_mine:'BÃI MÌN',Q_survive_wave:'SỐNG SÓT',Q_combo_reach:'CHUỖI COMBO',
    ART_MUTATED_NAME:'LÕI ĐỘT BIẾN',ART_MUTATED_DESC:'+15% máu tối đa',ART_SAHARA_NAME:'MẮT SA HARA',ART_SAHARA_DESC:'+15% tốc độ di chuyển',ART_UNLOCK_BANNER:'MỞ KHÓA THÁNH VẬT',ART_OWNED:'ĐÃ SỞ HỮU',ART_LOCKED:'CHƯA MỞ',ART_PANEL_TITLE:'THÁNH VẬT',ART_PROGRESS:'{0}/{1} đã mở',MISSION:'NHIỆM VỤ',
  }
};
let currentLang=(savedSettings.lang==='vi'||savedSettings.lang==='en')?savedSettings.lang:'en';
let __npQuestWidgetLanguage=currentLang; // Last locale rendered into quest reward labels.
function L(k){return (LANG[currentLang]&&LANG[currentLang][k])||(LANG.en&&LANG.en[k])||k;}
const VI_TEXT={"GOLD":"VÀNG","PERMANENT SHOP":"CỬA HÀNG VĨNH VIỄN","OWNED":"ĐÃ SỞ HỮU","applied every run":"áp dụng mỗi lượt chơi","tap/click to buy":"chạm/click để mua","MAXED":"ĐÃ TỐI ĐA","tap/click to upgrade":"chạm/click để nâng cấp","need":"cần thêm","ARSENAL":"KHO VŨ KHÍ","SURVIVAL":"SINH TỒN","ECONOMY":"KINH TẾ","OFFENSE / UTILITY":"TẤN CÔNG / TIỆN ÍCH","PLAYER STATISTICS":"CHỈ SỐ NGƯỜI CHƠI","TIME":"THỜI GIAN","SCORE":"ĐIỂM","LEVEL":"CẤP","KILLS":"HẠ GỤC","Gold":"Vàng","Gold Earned":"Vàng kiếm được","Wave":"Làn sóng","Weapon":"Vũ khí","Damage":"Sát thương","Speed":"Tốc độ","HP":"Máu","Max HP":"Máu tối đa","Shield":"Giáp","Max Shield":"Giáp tối đa","Crit Chance":"Tỉ lệ chí mạng","Crit Mult":"Bội chí mạng","SPD":"TĐ","Dash Cooldown":"Hồi Dash","Mana":"Năng lượng","Max Mana":"Năng lượng tối đa","Mana Regen/s":"Hồi năng lượng/s","Pierce":"Xuyên","Bounce":"Nảy","Multishot":"Đa đạn","Range":"Tầm","Magnet Range":"Tầm hút","DPS":"DPS","BEST SCORE":"ĐIỂM CAO","ULTIMATE EDITION":"PHIÊN BẢN TỐI THƯỢNG","FINAL EDITION":"PHIÊN BẢN CUỐI","INITIATE":"BẮT ĐẦU","CONTINUE":"TIẾP TỤC","HOW TO PLAY":"HƯỚNG DẪN","RESET ALL DATA":"XÓA TOÀN BỘ DỮ LIỆU","SESSION SUMMARY":"TÓM TẮT VẾN CHƠI","CLOSE":"ĐÓNG","EASY":"DỄ","NORMAL":"THƯỜNG","HARD":"KHÓ","HELL":"ĐỊA NGỤC","Relaxed":"Nhẹ nhàng","Balanced":"Cân bằng","No mercy":"Không khoan nhượng","Insanity":"Điên cuồng","Settings, accessibility and shop/profile progress are saved locally.":"Cài đặt, hỗ trợ tiếp cận và tiến trình shop/hồ sơ được lưu trên máy.","MUSIC OFF":"NHẠC TẮT","MUSIC ON":"NHẠC BẬT","MUSIC READY":"NHẠC SẴN SÀNG","AUTO-FIRE OFF":"TỰ BẮN TẮT","AUTO-FIRE ON":"TỰ BẮN BẬT","MOBILE OFF":"MOBILE TẮT","MOBILE ON":"MOBILE BẬT","SHAKE ON":"RUNG BẬT","SHAKE OFF":"RUNG TẮT","MOTION ON":"CHUYỂN ĐỘNG BẬT","MOTION REDUCED":"GIẢM CHUYỂN ĐỘNG","COLOR":"MÀU","TEXT":"CHỮ","MUSIC":"NHẠC","SFX":"ÂM HIỆU","FPS CAP":"GIỚI HẠN FPS","SELECT A BOON · 1-3":"CHỌN NÂNG CẤP · 1-3","BOSS REWARD · SUPER SKILL":"THƯỞNG BOSS · SIÊU KỸ NĂNG","MAX LEVEL · +EFFECT":"TỐI ĐA · +HIỆU ỨNG","new skill":"kỹ năng mới","upgrade":"nâng cấp","UPGRADE":"NÂNG CẤP","SUPER":"SIÊU CẤP","LVL":"CẤP","NO MATERIALS":"THIẾU NGUYÊN LIỆU","MAX 5":"TỐI ĐA 5","CRAFT":"CHẾ TẠO","Heals player in 200px range, 5 HP/s.":"Hồi máu cho người chơi trong phạm vi 200px, 5 HP/s.","Fires a high-damage laser at nearest enemy. 5s cooldown.":"Bắn laser sát thương cao vào kẻ địch gần nhất. Hồi 5 giây.","Fast low-damage shots at nearby enemies.":"Bắn nhanh sát thương thấp vào kẻ địch gần đó.","Explodes when enemies enter 60px trigger radius.":"Phát nổ khi kẻ địch vào bán kính kích hoạt 60px.","Heal Turret":"Trụ Hồi Máu","Laser Turret":"Trụ Laser","Rapid Turret":"Trụ Bắn Nhanh","Mine":"Mìn","Unlock explosive weapon (key 3)":"Mở khóa vũ khí nổ (phím 3)","Unlock piercing beam weapon (key 4)":"Mở khóa vũ khí tia xuyên (phím 4)","+30 max shield, regenerates slowly":"+30 giáp tối đa, hồi chậm","Double XP orb attraction range":"Gấp đôi tầm hút orb XP","+50 max HP, heal full":"+50 máu tối đa, hồi đầy","+40 max mana, +50% regen":"+40 năng lượng tối đa, +50% hồi","+15% crit chance, +0.5x crit multiplier":"+15% tỉ lệ chí mạng, +0.5x bội chí mạng","+20% movement speed":"+20% tốc độ di chuyển","Revive once with 50% HP on death":"Hồi sinh một lần với 50% máu khi chết","Gain 50% more XP from orbs":"Nhận thêm 50% XP từ orb","Dashing damages enemies on contact":"Dash gây sát thương khi va vào địch","Auto-collect all orbs on screen":"Tự thu thập mọi orb trên màn hình","All skill cooldowns -20%":"Hồi chiêu mọi kỹ năng -20%","10% chance enemies drop double gold":"10% cơ hội địch rơi gấp đôi vàng","Rocket explosions deal +40% damage":"Nổ rocket gây +40% sát thương","Rocket blast radius +35%":"Bán kính nổ rocket +35%","Rockets scatter +3 explosive bomblets":"Rocket tách +3 bom con phát nổ","Railgun beam deals +35% damage":"Tia railgun gây +35% sát thương","Railgun hits +2 extra targets":"Railgun trúng thêm +2 mục tiêu","Railgun beam reaches +40% farther":"Tia railgun xa hơn +40%","+12% chance to fully dodge a hit":"+12% cơ hội né hoàn toàn đòn đánh","Your hits slow enemies":"Đòn đánh của bạn làm chậm kẻ địch","+70% damage to enemies below 25% HP":"+70% sát thương lên địch dưới 25% máu","Plasma Storm deals +35% damage":"Plasma Storm gây +35% sát thương","Plasma Storm wider & longer (+30%)":"Plasma Storm rộng và dài hơn (+30%)","Fire one more projectile per shot.":"Bắn thêm một viên mỗi phát.","Bullets ricochet to a nearby enemy.":"Đạn nảy sang kẻ địch gần đó.","Bullets pass through one extra enemy.":"Đạn xuyên thêm một kẻ địch.","Faster attacks and movement.":"Tấn công và di chuyển nhanh hơn.","Increase all damage.":"Tăng toàn bộ sát thương.","Longer bullet range & wider sword.":"Đạn xa hơn và kiếm rộng hơn.","Lower weapon & skill cooldowns.":"Giảm hồi chiêu vũ khí và kỹ năng.","Add crit chance (x2 damage).":"Tăng tỉ lệ chí mạng (x2 sát thương).","Sword swings 22% faster.":"Kiếm vung nhanh hơn 22%.","Sword reach & arc greatly increased.":"Tăng mạnh tầm với và cung kiếm.","All hits deal +25% bonus damage.":"Mọi đòn đánh gây thêm +25% sát thương.","Hits cause bleeding damage over time.":"Đòn đánh gây chảy máu theo thời gian.","Sword slashes a full circle.":"Kiếm chém tròn 360°.","Hits poison enemies (DoT).":"Đòn đánh đầu độc kẻ địch (DoT).","+25 max mana, faster regen.":"+25 năng lượng tối đa, hồi nhanh hơn.","Drain HP near foes. +10 max hull.":"Hút máu gần kẻ địch. +10 vỏ tàu tối đa.","+25 max hull, heal 25.":"+25 vỏ tàu tối đa, hồi 25.","Enemies drop 50% more gold.":"Kẻ địch rơi thêm 50% vàng.","+20 shield, faster regen.":"+20 giáp, hồi nhanh hơn.","Kills zap nearby enemies for 30% dmg.":"Hạ gục sẽ giật điện địch gần đó bằng 30% sát thương.","Reflect 20% damage back to attackers.":"Phản lại 20% sát thương cho kẻ tấn công.","Moving fast increases damage up to +40%.":"Di chuyển nhanh tăng sát thương tối đa +40%.","Rocket explosions deal +35% damage.":"Nổ rocket gây +35% sát thương.","Rocket blast radius +30%.":"Bán kính nổ rocket +30%.","Rockets scatter +3 explosive bomblets on impact.":"Rocket tách +3 bom con phát nổ khi va chạm.","Railgun beam deals +30% damage.":"Tia railgun gây +30% sát thương.","Railgun hits +2 extra targets per shot.":"Mỗi phát railgun trúng thêm +2 mục tiêu.","Railgun beam reaches +35% farther.":"Tia railgun xa hơn +35%.","Railgun charge time -30%.":"Thời gian nạp railgun -30%.","Railgun beam pierces 2 more enemies.":"Tia railgun xuyên thêm 2 kẻ địch.","+15% critical hit chance.":"+15% tỉ lệ chí mạng.","Chance to fully dodge an incoming hit.":"Có cơ hội né hoàn toàn đòn đánh tới.","Your hits chill enemies, slowing them.":"Đòn đánh làm lạnh và làm chậm kẻ địch.","+60% damage to enemies below 25% HP.":"+60% sát thương lên địch dưới 25% máu.","Dodging a hit restores some hull. Pairs with EVASION.":"Né đòn hồi một ít vỏ tàu. Kết hợp với EVASION.","Plasma Storm deals +30% damage.":"Plasma Storm gây +30% sát thương.","Plasma Storm is wider & longer.":"Plasma Storm rộng và dài hơn.","+3 flat damage reduction per hit.":"Giảm cố định 3 sát thương mỗi đòn.","+15% movement speed.":"+15% tốc độ di chuyển.","+40% pickup magnet range.":"+40% tầm hút vật phẩm.","+25% XP gain from all sources.":"+25% XP từ mọi nguồn.","+50% shield regeneration rate.":"+50% tốc độ hồi giáp.","+15% weapon attack speed.":"+15% tốc độ tấn công vũ khí.","Kills trigger a small area explosion.":"Hạ gục kích hoạt vụ nổ nhỏ theo vùng.","Every 10 kills: +0.1 DMG forever.":"Mỗi 10 kẻ địch bị hạ: +0.1 DMG vĩnh viễn.","Every 5 dashes: +0.05 SPD forever.":"Mỗi 5 lần dash: +0.05 SPD vĩnh viễn.","Every survived wave: +2 Max HP forever.":"Mỗi wave sống sót: +2 máu tối đa vĩnh viễn.","+25 max shield & +8% shield regen per level.":"+25 giáp tối đa & +8% hồi giáp mỗi cấp.","-12% weapon cooldown per level.":"-12% hồi chiêu vũ khí mỗi cấp.","+8% crit chance & +0.25x crit dmg per level.":"+8% tỉ lệ chí mạng & +0.25x sát thương chí mạng mỗi cấp.","+8% dodge chance per level.":"+8% tỉ lệ né mỗi cấp.","+25 max mana & +15% mana regen per level.":"+25 năng lượng tối đa & +15% hồi năng lượng mỗi cấp.","+18% damage & +6% execute threshold per level.":"+18% sát thương & +6% ngưỡng kết liễu mỗi cấp.","+20% XP gain per level.":"+20% XP nhận được mỗi cấp.","+4 flat damage reduction per level.":"+4 giảm sát thương cố định mỗi cấp.","+25% gold drops & +20% pickup range per level.":"+25% vàng rơi & +20% tầm hút mỗi cấp.","+30 chain range & +0.15 chain dmg per level.":"+30 tầm dây chuyền & +0.15 sát thương dây chuyền mỗi cấp.","+15% plasma damage & +10% plasma area per level.":"+15% sát thương plasma & +10% vùng plasma mỗi cấp.","+25% rail damage & +1 rail target per level.":"+25% sát thương rail & +1 mục tiêu rail mỗi cấp.","Complete your first takedown":"Hạ gục mục tiêu đầu tiên","Reach wave 5":"Đạt wave 5","Reach wave 10":"Đạt wave 10","Defeat your first boss":"Đánh bại boss đầu tiên","Get a 10x combo":"Đạt combo 10x","Earn 100 gold total":"Kiếm tổng 100 vàng","Reach level 10":"Đạt cấp 10","Score 5000 points":"Đạt 5000 điểm","Complete a wave without taking damage":"Hoàn thành wave mà không nhận sát thương","Reach wave 20":"Đạt wave 20","Defeat 500 enemies in one run":"Hạ 500 kẻ địch trong một lượt","Score 10000 points":"Đạt 10000 điểm","Use every unlocked weapon (minimum 3) in one run":"Dùng mọi vũ khí đã mở (ít nhất 3) trong một lượt","Get a 20x combo":"Đạt combo 20x","MAIN MENU":"MENU CHÍNH","RETRY":"THỬ LẠI","TERMINATED":"ĐÃ BỊ HẠ","SIGNAL LOST":"MẤT TÍN HIỆU","NEW RECORD":"KỶ LỤC MỚI","BOSSES":"BOSS","BOSS":"BOSS","DMG DEALT":"SÁT THƯƠNG GÂY RA","DMG TAKEN":"SÁT THƯƠNG NHẬN","MAX COMBO":"COMBO CAO NHẤT","DIFFICULTY":"ĐỘ KHÓ","UPGRADES":"NÂNG CẤP","None":"Không có","WEATHER CLEAR":"THỜI TIẾT QUANG ĐÃNG","NEON RAIN":"MƯA NEON","DENSE FOG":"SƯƠNG MÙ DÀY","METEOR STORM":"MƯA THIÊN THẠCH","ION STORM":"BÃO ION","THUNDERSTORM":"MƯA GIÔNG","SNOWFALL":"TUYẾT RƠI","BLIZZARD":"BÃO TUYẾT","ACID RAIN":"MƯA AXIT","EVENT CLEARED":"SỰ KIỆN HOÀN TẤT","ANOMALY":"DỊ THƯỜNG","LOOT RUSH":"CƠN MƯA CHIẾN LỢI PHẨM","FRENZY WAVE":"LÀN SÓNG CUỒNG NỘ","DARK ZONE":"VÙNG TỐI","ELITE SURGE":"ĐỢT ELITE","WEATHER":"THỜI TIẾT","No glow":"Không glow","Light glow":"Glow nhẹ","Full FX":"Hiệu ứng đầy đủ","Max bloom":"Bloom tối đa","NIGHT":"ĐÊM","DAY":"NGÀY","Dodge Chance":"Tỉ lệ né","Armor":"Giáp giảm sát thương","Lifesteal":"Hút máu","Engineer":"Kĩ thuật","Gold Mult":"Hệ số vàng","XP Mult":"Hệ số XP","Thorns":"Phản sát thương","+15% turret efficiency and turret durability.":"+15% hiệu quả và độ bền trụ.","TURRET+":"TRỤ+","Bolt":"Linh kiện B","Screw":"Linh kiện S","Feather":"Linh kiện F","Crystal":"Tinh thể C","Chip":"Chip P","KILLED BY":"BỊ HẠ BỞI","VS BEST":"SO VỚI KỶ LỤC","enemy":"địch","tank":"xe tăng","bomber":"bomber","laser":"laser","beam":"chùm tia boss","bullet":"đạn địch","hazard":"vùng nguy hiểm","meteor":"thiên thạch","lightning":"sét","weather":"thời tiết","twister":"lốc xoáy","unknown":"không rõ","LEFT-HANDED OFF":"TAY TRÁI TẮT","LEFT-HANDED ON":"TAY TRÁI BẬT","SCALE":"TỶ LỆ","OPACITY":"ĐỘ MỜ","RELOAD":"ĐANG NẠP","SWING":"ĐANG VUNG","CHARGE":"ĐANG SẠC","NO MANA":"HẾT NĂNG LƯỢNG","TOP RUNS":"LƯỢT CHƠI HÀNG ĐẦU","NO RUNS YET":"CHƯA CÓ LƯỢT CHƠI","ARCHIVE RANK":"HẠNG LƯU TRỮ","DAMAGE BREAKDOWN":"PHÂN TÍCH SÁT THƯƠNG","CLASSIC":"CỔ ĐIỂN","ADVENTURE":"PHIÊU LƯU","VICTORY":"CHIẾN THẮNG","PRESS R TO RETRY":"NHẤN R ĐỂ CHƠI LẠI","TARGET: NEAREST":"MỤC TIÊU: GẦN NHẤT","TARGET: ELITE":"MỤC TIÊU: TINH ANH","TARGET: BOSS":"MỤC TIÊU: BOSS","FIRST STRIKE":"ĐÒN ĐẦU TIÊN","SURVIVOR":"NGƯỜI SỐNG SÓT","VETERAN":"CỰU BINH","BOSS BREAKER":"KẺ HẠ BOSS","COMBO MASTER":"BẬC THẦY COMBO","WEALTHY":"GIÀU CÓ","ASCENDED":"THĂNG HOA","HIGH SCORER":"ĐIỂM CAO","HEAVY ARMS":"VŨ KHÍ HẠNG NẶNG","LIGHTNING ROD":"CỘT SÉT","UNTOUCHABLE":"BẤT KHẢ XÂM PHẠM","IMMORTAL":"BẤT TỬ","OVERRUN":"CÀN QUÉT","LEGENDARY":"HUYỀN THOẠI","UNSTOPPABLE":"KHÔNG THỂ CẢN PHÁ","ACHIEVEMENTS":"THÀNH TỰU","LOCKED ONLY":"CHỈ XEM CHƯA MỞ","SHOW ALL":"XEM TẤT CẢ","Show locked achievements only":"Chỉ xem thành tựu chưa mở","Show all achievements":"Hiển thị tất cả thành tựu","LOCKED":"CHƯA MỞ","UNLOCKED":"ĐÃ MỞ","VIEW":"XEM","HIDE":"ẨN","DAILY CONTRACT":"NHIỆM VỤ HẰNG NGÀY","DAILY DRIVER":"CHĂM CHỈ HẰNG NGÀY","DEDICATED":"KIÊN TRÌ","DAILY LEGEND":"HUYỀN THOẠI HẰNG NGÀY","Complete a daily contract":"Hoàn thành một nhiệm vụ hằng ngày","Complete daily contracts on 7 consecutive UTC days":"Hoàn thành nhiệm vụ hằng ngày trong 7 ngày UTC liên tiếp","Complete daily contracts on 30 consecutive UTC days":"Hoàn thành nhiệm vụ hằng ngày trong 30 ngày UTC liên tiếp","UTC":"UTC","COMPLETED":"HOÀN THÀNH","PROGRESS":"TIẾN ĐỘ","STREAK":"CHUỖI","DAYS":"NGÀY","RESET IN":"LÀM MỚI SAU","SLAYER":"THỢ SĂN","GOLD RUSH":"SĂN VÀNG","SCORE CHASER":"SĂN ĐIỂM","WAVE RUNNER":"CHINH PHỤC SÓNG","COMBO STREAK":"CHUỖI COMBO","BOSS HUNTER":"SĂN BOSS","Defeat 10 enemies before UTC reset.":"Hạ 10 kẻ địch trước khi sang ngày UTC mới.","Collect 75 gold before UTC reset.":"Thu thập 75 vàng trước khi sang ngày UTC mới.","Score 5000 points before UTC reset.":"Đạt 5000 điểm trước khi sang ngày UTC mới.","Reach wave 5 before UTC reset.":"Đạt wave 5 trước khi sang ngày UTC mới.","Reach a 10x combo before UTC reset.":"Đạt combo 10x trước khi sang ngày UTC mới.","Defeat one boss before UTC reset.":"Đánh bại một boss trước khi sang ngày UTC mới.",
 "MINI-BOSS APPEARED!":"BOSS NHỎ XUẤT HIỆN!",
 "UFO RESCUE INCOMING!":"UFO GIẢI CỨU ĐANG TỚI!",
 "NANO REVIVE!":"HỒI SINH NANO!",
 "REWARD REVIVE!":"HỒI SINH THƯỞNG!",
 "GOLD REVIVE!":"HỒI SINH BẰNG VÀNG!",
 "CHAIN BONUS · MANA":"THƯỞNG CHUỖI · NĂNG LƯỢNG",
 "OVERCHARGE · DAMAGE":"QUÁ TẢI · SÁT THƯƠNG",
 "NEON GODLIKE":"THẦN THOẠI NEON",
 "A C E  ·  S W E E P":"QUÉT SẠCH · A C E",
 "SAVE FAILED – STORAGE FULL":"LƯU THẤT BẠI – BỘ NHỚ ĐẦY",
 "DODGE":"NÉ ĐƯỢC",
 "SPEED!":"TỐC ĐỘ!",
 "DAMAGE!":"SÁT THƯƠNG!",
 "TIME FREEZE":"ĐÓNG BĂNG THỜI GIAN",
 "TEMPORAL LANCE":"THƯƠNG THỜI GIAN",
 "MAX · +DMG":"TỐI ĐA · SÁT THƯƠNG",
 "HOLD X TO DISMANTLE":"GIỮ X ĐỂ THÁO DỠ",
 "DISMANTLED":"ĐÃ THÁO DỠ",
 "MATERIAL PITY":"BẢO TRỢ NGUYÊN LIỆU",
 "PITY DROP":"RƠI BẢO TRỢ",
 "LUCKY":"MAY MẮN",
 "LUCKY!":"MAY MẮN!",
 "TIME READY":"KỸ NĂNG 1 SẴN SÀNG",
 "NOVA READY":"KỸ NĂNG 2 SẴN SÀNG",
 "PHANTOM READY":"KỸ NĂNG 3 SẴN SÀNG",
 "ORBITAL READY":"KỸ NĂNG 4 SẴN SÀNG",
 "PLASMA READY":"KỸ NĂNG 5 SẴN SÀNG"
};
function TT(s){if(currentLang!=='vi'||s==null)return s;return VI_TEXT[s]||s;}
function __npDailyResetCountdown(now=Date.now()){
  const timestamp=now instanceof Date?now.getTime():now;
  if(!Number.isFinite(timestamp))return'--h --m';
  const date=new Date(timestamp);
  if(!Number.isFinite(date.getTime()))return'--h --m';
  const next=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1);
  if(!Number.isFinite(next))return'--h --m';
  const minutes=Math.ceil(Math.max(0,next-timestamp)/60000),hours=Math.floor(minutes/60),remainder=minutes%60;
  return String(hours).padStart(2,'0')+'h '+String(remainder).padStart(2,'0')+'m';
}
function __npUTCDateKey(date=new Date()){return date.toISOString().slice(0,10);}
function __npIsUTCDateKey(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const parsed=new Date(value+'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
}
const DAILY_CONTRACT_POOL=Object.freeze([
  Object.freeze({id:'slayer',title:'SLAYER',description:'Defeat 10 enemies before UTC reset.',target:10,metric:'kills'}),
  Object.freeze({id:'gold_rush',title:'GOLD RUSH',description:'Collect 75 gold before UTC reset.',target:75,metric:'gold'}),
  Object.freeze({id:'score_chaser',title:'SCORE CHASER',description:'Score 5000 points before UTC reset.',target:5000,metric:'score'}),
  Object.freeze({id:'wave_runner',title:'WAVE RUNNER',description:'Reach wave 5 before UTC reset.',target:5,metric:'wave'}),
  Object.freeze({id:'combo_streak',title:'COMBO STREAK',description:'Reach a 10x combo before UTC reset.',target:10,metric:'combo'}),
  Object.freeze({id:'boss_hunter',title:'BOSS HUNTER',description:'Defeat one boss before UTC reset.',target:1,metric:'bosses'}),
]);
const DAILY_CONTRACT_VERSION=1;
function __npDailyContractForDate(dateKey){
  let hash=2166136261;
  for(let i=0;i<dateKey.length;i++){hash^=dateKey.charCodeAt(i);hash=Math.imul(hash,16777619);}
  return DAILY_CONTRACT_POOL[(hash>>>0)%DAILY_CONTRACT_POOL.length];
}
function __npSanitizeCompletedDates(value){
  if(!Array.isArray(value))return[];
  const dates=new Set();
  for(let i=Math.max(0,value.length-400);i<value.length;i++){const entry=value[i];if(__npIsUTCDateKey(entry))dates.add(entry);}
  return Array.from(dates).sort().slice(-400);
}
function __npReadDailyContract(now=new Date()){
  const today=__npUTCDateKey(now),contract=__npDailyContractForDate(today);
  let raw=null;try{raw=loadJSON(STORE.daily,null);}catch(_){}
  const valid=raw&&typeof raw==='object'&&!Array.isArray(raw);
  const completedDates=__npSanitizeCompletedDates(valid?raw.completedDates:null);
  const sameDay=valid&&raw.version===DAILY_CONTRACT_VERSION&&raw.date===today&&raw.id===contract.id;
  let progress=sameDay&&Number.isFinite(raw.progress)?Math.min(contract.target,Math.max(0,Math.floor(raw.progress))):0;
  const complete=!!(sameDay&&(raw.completed===true||progress>=contract.target||completedDates.includes(today)));
  if(complete)progress=contract.target;
  return{date:today,contract,progress,completedDates,complete};
}
let dailyContract=__npReadDailyContract();
let __npDailySaveTimer=0,__npDailySaveDirty=false,__npDailySaveRetryCount=0;
function __npScheduleDailyContractRetry(){
  if(!__npDailySaveDirty||__npDailySaveTimer)return;
  const delay=Math.min(30000,500*Math.pow(2,Math.min(__npDailySaveRetryCount++,6)));
  __npDailySaveTimer=setTimeout(__npPersistDailyContract,delay);
}
function __npPersistDailyContract(){
  clearTimeout(__npDailySaveTimer);__npDailySaveTimer=0;
  let saved=false;
  try{saved=saveJSON(STORE.daily,{version:DAILY_CONTRACT_VERSION,date:dailyContract.date,id:dailyContract.contract.id,progress:dailyContract.progress,completed:dailyContract.complete,completedDates:dailyContract.completedDates.slice(-400)});}catch(_){}
  __npDailySaveDirty=!saved;
  if(saved)__npDailySaveRetryCount=0;
  else __npScheduleDailyContractRetry(); // Completion must retry even when no later progress event can re-queue it.
  return saved;
}
function __npRetryDailyContractSave(){
  if(!__npDailySaveDirty)return true;
  clearTimeout(__npDailySaveTimer);__npDailySaveTimer=0;__npDailySaveRetryCount=0;
  return __npPersistDailyContract();
}
function __npQueueDailyContractSave(){__npDailySaveDirty=true;if(__npDailySaveTimer)return;__npDailySaveTimer=setTimeout(__npPersistDailyContract,350);}
function __npReadDailyContractPreservingDirty(now){
  const previous=dailyContract,next=__npReadDailyContract(now||new Date());
  if(!__npDailySaveDirty)return next;
  const dates=new Set((next.completedDates||[]).concat(previous.completedDates||[]));
  if(next.date===previous.date&&next.contract.id===previous.contract.id){
    next.progress=Math.min(next.contract.target,Math.max(next.progress,previous.progress));
    next.complete=next.complete||previous.complete||next.progress>=next.contract.target;
    if(next.complete)next.progress=next.contract.target;
  }
  if(next.complete)dates.add(next.date);
  next.completedDates=Array.from(dates).sort().slice(-400);
  return next;
}
function __npDailyStreakCount(dates,today){
  const done=new Set(dates),cursor=new Date(today+'T00:00:00.000Z');let count=0;
  if(!done.has(today))cursor.setUTCDate(cursor.getUTCDate()-1);
  while(Number.isFinite(cursor.getTime())&&done.has(__npUTCDateKey(cursor))){count++;cursor.setUTCDate(cursor.getUTCDate()-1);}
  return count;
}
function renderDailyContract(){
  const title=document.getElementById('dailyContractTitle'),date=document.getElementById('dailyContractDate'),countdown=document.getElementById('dailyContractCountdown'),desc=document.getElementById('dailyContractDescription');
  const progress=document.getElementById('dailyContractProgress'),fill=document.getElementById('dailyContractFill'),streakEl=document.getElementById('dailyContractStreak');
  if(!title||!date||!countdown||!desc||!progress||!fill||!streakEl)return;
  const titleText=TT(dailyContract.contract.title),dateText=TT('UTC')+' · '+dailyContract.date;
  const countdownText=TT('RESET IN')+' · '+__npDailyResetCountdown();
  const descText=TT(dailyContract.contract.description);
  const progressText=dailyContract.complete?TT('COMPLETED')+' · '+dailyContract.contract.target+'/'+dailyContract.contract.target:Math.min(dailyContract.progress,dailyContract.contract.target)+'/'+dailyContract.contract.target+' '+TT('PROGRESS');
  const streakText=TT('STREAK')+' · '+__npDailyStreakCount(dailyContract.completedDates,dailyContract.date)+' '+TT('DAYS');
  if(title.textContent!==titleText)title.textContent=titleText;
  if(date.textContent!==dateText)date.textContent=dateText;
  if(countdown.textContent!==countdownText)countdown.textContent=countdownText;
  if(desc.textContent!==descText)desc.textContent=descText;
  if(progress.textContent!==progressText)progress.textContent=progressText;
  const width=(dailyContract.contract.target?Math.min(100,dailyContract.progress/dailyContract.contract.target*100):0)+'%';
  if(fill.style.width!==width)fill.style.width=width;
  const bar=fill.parentElement,max=String(dailyContract.contract.target),now=String(dailyContract.progress);
  if(bar&&bar.getAttribute('aria-valuemax')!==max)bar.setAttribute('aria-valuemax',max);
  if(bar&&bar.getAttribute('aria-valuenow')!==now)bar.setAttribute('aria-valuenow',now);
  if(streakEl.textContent!==streakText)streakEl.textContent=streakText;
  const panel=document.getElementById('dailyContractPanel');if(panel&&panel.classList.contains('complete')!==dailyContract.complete)panel.classList.toggle('complete',dailyContract.complete);
  renderDailyStreakStrip();
}
// The streak was previously only a number. The underlying completedDates set
// already holds up to 400 UTC days, so the panel can show the last week of
// actual history: which days were hit, which were missed, and where "today" is
// while it is still in progress. Rebuilt only when the rendered state changes
// (a stale-while-hidden menu can call renderDailyContract() many times).
const __NP_STREAK_WINDOW_DAYS=7;
let __npStreakStripSignature='';
function __npDailyStreakWindow(now){
  const base=now instanceof Date?now:new Date(Number.isFinite(now)?now:Date.now());
  const done=new Set(Array.isArray(dailyContract.completedDates)?dailyContract.completedDates:[]);
  const todayKey=dailyContract.date;
  const days=[];
  for(let offset=__NP_STREAK_WINDOW_DAYS-1;offset>=0;offset--){
    const cursor=new Date(base.getTime());
    cursor.setUTCDate(cursor.getUTCDate()-offset);
    const key=__npUTCDateKey(cursor);
    days.push({key,dayOfMonths:cursor.getUTCDate(),completed:done.has(key),today:key===todayKey});
  }
  return days;
}
function renderDailyStreakStrip(){
  const strip=document.getElementById('dailyContractStreakStrip');
  if(!strip)return;
  const days=__npDailyStreakWindow(new Date());
  const signature=currentLang+'|'+days.map(day=>day.key+(day.completed?'1':'0')+(day.today?'t':'')).join(',');
  if(signature===__npStreakStripSignature)return;
  __npStreakStripSignature=signature;
  const label=document.getElementById('dailyContractStreakLabel');
  if(label)label.textContent=L('ANN_DAILY_STREAK');
  const doneLabel=L('ARIA_STREAK_DONE'),missedLabel=L('ARIA_STREAK_MISSED'),todayLabel=L('ARIA_STREAK_TODAY');
  strip.textContent='';
  for(const day of days){
    const cell=document.createElement('span');
    cell.className='npStreakDay'+(day.completed?' done':'')+(day.today?' today':'');
    cell.dataset.date=day.key;
    // dayOfMonths is getUTCDate(), already 1-31 with no leading zero, so it renders
    // as-is. An earlier %10 here collapsed the 10th, 20th and 30th to "0" (and made
    // 1/11/21 indistinguishable), which silently misrepresented the history.
    cell.textContent=day.completed?'\u2713':String(day.dayOfMonths);
    cell.setAttribute('aria-label',day.key+' \u00b7 '+(day.completed?doneLabel:missedLabel)+(day.today?' \u00b7 '+todayLabel:''));
    strip.appendChild(cell);
  }
  const historyLabel=L('ARIA_STREAK_HISTORY');
  if(strip.getAttribute('aria-label')!==historyLabel)strip.setAttribute('aria-label',historyLabel);
}
function __npTrackDailyContract(metric,value){
  if(!Number.isFinite(value)||value<=0)return false;
  __npRefreshDailyContractDate();
  const today=dailyContract.date,contract=dailyContract.contract;
  if(dailyContract.complete||metric!==contract.metric)return false;
  const previous=dailyContract.progress;
  const next=(metric==='wave'||metric==='combo')?Math.max(previous,Math.floor(value)):Math.min(contract.target,previous+Math.floor(value));
  if(next<=previous)return false;
  dailyContract.progress=Math.min(contract.target,next);
  __npDailySaveDirty=true;
  if(dailyContract.progress>=contract.target){
    dailyContract.complete=true;
    if(!dailyContract.completedDates.includes(today))dailyContract.completedDates=__npSanitizeCompletedDates(dailyContract.completedDates.concat(today));
    __npPersistDailyContract();
    unlockAchievement('daily_contract');
    const streak=__npDailyStreakCount(dailyContract.completedDates,today);
    if(streak>=7)unlockAchievement('daily_streak7');
    if(streak>=30)unlockAchievement('daily_streak30');
  }else __npQueueDailyContractSave();
  if(document.body&&document.body.dataset.state==='menu')renderDailyContract();
  return true;
}
window.addEventListener('pagehide',()=>{if(__npDailySaveDirty||__npDailySaveTimer)__npRetryDailyContractSave();});
let __npDailyDateSerial=Math.floor(Date.now()/86400000);
function __npRefreshDailyContractDate(now=Date.now()){
  if(!Number.isFinite(now)||!Number.isFinite(new Date(now).getTime()))now=Date.now();
  const serial=Math.floor(now/86400000);
  if(serial===__npDailyDateSerial)return false;
  __npDailyDateSerial=serial;
  const today=__npUTCDateKey(new Date(now));
  if(today===dailyContract.date)return false;
  dailyContract=__npReadDailyContractPreservingDirty(new Date(now));
  if(__npDailySaveDirty)__npQueueDailyContractSave();
  if(document.body&&document.body.dataset.state==='menu')renderDailyContract();
  return true;
}
let __npDailyResetTimer=0;
function __npScheduleDailyReset(){
  clearTimeout(__npDailyResetTimer);
  const timestamp=Date.now(),now=new Date(timestamp),next=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1);
  const delay=Math.min(60000,Math.max(25,next-timestamp+25));
  __npDailyResetTimer=setTimeout(()=>{const changed=__npRefreshDailyContractDate();renderDailyContract();if(changed&&typeof renderAchievementGallery==='function')renderAchievementGallery();__npScheduleDailyReset();},delay);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(__npDailySaveDirty)__npRetryDailyContractSave();const changed=__npRefreshDailyContractDate();renderDailyContract();if(changed&&typeof renderAchievementGallery==='function')renderAchievementGallery();__npScheduleDailyReset();}});
renderDailyContract();
__npScheduleDailyReset();
// I18N FIX: /GOLD/g was missing, so float-text strings like 'GOLD +20' and
// 'REROLLED · GOLD -30' kept the English word in the vi UI. It runs AFTER the
// 'NOT ENOUGH GOLD' replacement so that phrase is translated as a whole and the
// leftover word replacement cannot mangle it.
// Gameplay feedback text (floating combat numbers, banners) is authored in
// English and translated by exact phrase. The previous implementation chained
// eight global regex passes over every string, which (a) cost eight scans per
// floater on a hot path and (b) was order-sensitive — a phrase added later could
// be half-consumed by an earlier short pattern. One precompiled alternation,
// longest-first, fixes both: 'NOT ENOUGH GOLD' can never be reached by the 'GOLD'
// alternative because the engine takes the earliest-longest match first.
//
// The table is rebuilt only when the language changes, so the steady-state cost
// is a single RegExp#replace plus a Map lookup per matched phrase.
const __NP_GAMEPLAY_PHRASES=Object.freeze([
  'NOT ENOUGH GOLD','NO MANA','REROLLED','READY','WAVE','NO MATERIALS','MAX 5','GOLD',
  'SAVE FAILED – STORAGE FULL','DODGE','SPEED!','DAMAGE!','TIME FREEZE','TEMPORAL LANCE',
  'MAX · +DMG','HOLD X TO DISMANTLE','DISMANTLED','MATERIAL PITY','PITY DROP','LUCKY!','LUCKY',
  'TIME READY','NOVA READY','PHANTOM READY','ORBITAL READY','PLASMA READY'
]);
function __npRegexEscape(s){return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
function __npGameplayPhrase(english){
  // L() keys are settings-panels strings whose English value differs from the
  // in-game literal (e.g. NO_MANA renders 'INSUFFICIENT ENERGY'), so they must
  // keep going through L rather than the literal-keyed VI_TEXT table.
  if(english==='NOT ENOUGH GOLD')return L('NOT_ENOUGH_GOLD');
  if(english==='NO MANA')return L('NO_MANA');
  if(english==='REROLLED')return L('REROLLED');
  if(english==='READY')return L('READY');
  if(english==='WAVE')return L('WAVE');
  return TT(english);
}
let __npGameplayTable=null,__npGameplayTableLang=null;
function __npGameplayLookup(){
  if(__npGameplayTable&&__npGameplayTableLang===currentLang)return __npGameplayTable;
  const map=new Map();
  for(const phrase of __NP_GAMEPLAY_PHRASES){const value=__npGameplayPhrase(phrase);if(value&&value!==phrase)map.set(phrase,value);}
  const ordered=Array.from(map.keys()).sort((a,b)=>b.length-a.length);
  __npGameplayTable={map,pattern:ordered.length?new RegExp(ordered.map(__npRegexEscape).join('|'),'g'):null};
  __npGameplayTableLang=currentLang;
  return __npGameplayTable;
}
function trGameplayText(txt){
  if(currentLang!=='vi'||typeof txt!=='string'||!txt)return txt;
  const table=__npGameplayLookup();
  if(!table.pattern)return txt;
  return txt.replace(table.pattern,phrase=>table.map.get(phrase));
}
// Banner copy is a whole phrase, never a fragment of a longer sentence, so an
// exact table hit is preferred; an unknown banner still falls through to the
// phrase scanner so interpolated text ('UNLOCK ARTIFACT: …') keeps working.
function trBannerText(txt){
  if(currentLang!=='vi'||typeof txt!=='string'||!txt)return txt;
  const exact=VI_TEXT[txt];
  return exact||trGameplayText(txt);
}
// Banners and achievement toasts are visually-only before this: without a live
// region a screen reader never hears "MINI-BOSS APPEARED!" or an unlock. One
// polite announcer covers both, and duplicates within a short window are dropped
// so a kill burst cannot starve other announcements out of the queue.
let __npAnnounceLast='',__npAnnounceLastAt=0;
let __npAnnounceFlip=false;
function announceGameplay(txt,now){
  if(typeof txt!=='string'||!txt)return false;
  const at=Number.isFinite(now)?now:Date.now();
  if(txt===__npAnnounceLast&&at-__npAnnounceLastAt<700)return false;
  __npAnnounceLast=txt;__npAnnounceLastAt=at;
  const el=document.getElementById('npAnnouncer');
  if(!el)return false;
  // A live region only announces a *change*. Writing the identical string again is
  // ignored by much of the assistive-tech population, so a legitimately repeated
  // event ('MINI-BOSS INCOMING' on the second boss of a run) would go silent even
  // though the dedupe window had passed. Alternating a zero-width space makes every
  // write a text mutation; the character is not rendered and not spoken.
  __npAnnounceFlip=!__npAnnounceFlip;
  el.textContent=__npAnnounceFlip?txt:'\u200B'+txt;
  return true;
}
// Static markup carries data-aria-key instead of a hard-coded English aria-label
// so the 24 labelled controls follow the language toggle. Elements that only
// exist to be labelled in one language used to be invisible to a Vietnamese
// screen-reader user, and applyLang() had no way to reach them.
function applyLocalizedAriaLabels(){
  const nodes=document.querySelectorAll('[data-aria-key]');
  for(let i=0;i<nodes.length;i++){
    const node=nodes[i],key=node.getAttribute('data-aria-key');
    if(!key)continue;
    const label=L(key);
    if(node.getAttribute('aria-label')!==label)node.setAttribute('aria-label',label);
  }
}
function applyLang(){
  // Keep the document metadata English-first for CrazyGames review/SEO.
  // The in-game language toggle may switch UI strings, but the submitted
  // build remains advertised as English by default.
  document.documentElement.lang=(currentLang==='vi'?'vi':'en');
  applyLocalizedAriaLabels();
  const announcer=document.getElementById('npAnnouncer');
  if(announcer){const liveLabel=L('ARIA_ANNOUNCER');if(announcer.getAttribute('aria-label')!==liveLabel)announcer.setAttribute('aria-label',liveLabel);}
  const labels=document.querySelectorAll('#bars .bar-label');
  if(labels[0])labels[0].textContent=L('HULL');if(labels[1])labels[1].textContent=L('SHIELD');if(labels[2])labels[2].textContent=L('MANA');if(labels[3])labels[3].textContent=L('XP');
  const map={resumeBtn:'RESUME',shopBtn:'SHOP',pSettingsBtn:'SETTINGS',menuBtn:'MAIN_MENU',shopBack:'BACK',gfxBack:'BACK',craftBack:'BACK',statClose:'CLOSE',settingsMenuBtn:'MAIN_MENU',deathMenuBtn:'MAIN_MENU'};
  for(const id in map)setTextIf(id,L(map[id]));
  setTextIf('deathRetryBtn',TT('RETRY'));
  setTextIf('deathMenuBtn2',L('MAIN_MENU'));
  setTextIf('pStatsBtn',L('STATS'));
  setTextIf('statBtn',L('STATS'));
  const cp=document.querySelector('#craftPanel .panelTitle');if(cp)cp.textContent=L('CRAFT_STATION');
  const stp=document.querySelector('#statPanel .panelTitle');if(stp)stp.textContent=L('STATS');
  const pt=document.querySelector('#pause .panelTitle');if(pt)pt.textContent=L('PAUSED');
  const setT=document.querySelector('#settings .panelTitle');if(setT)setT.textContent=L('SETTINGS');
  const langBtn=document.getElementById('langToggle');if(langBtn){langBtn.textContent=currentLang.toUpperCase();langBtn.classList.toggle('on',currentLang==='vi');__npSetPressedState(langBtn,currentLang==='vi');}
  const mcraft=document.getElementById('mCraft');if(mcraft)mcraft.textContent=currentLang==='vi'?'CHẾ':'CRAFT';
  const startBtn=document.getElementById('startBtn');if(startBtn)startBtn.textContent=TT('INITIATE');
  const contBtn=document.getElementById('continueBtn');
  if(contBtn){
    // The CONTINUE label carries the saved-run summary (wave/map + time, see
    // __npContinueLabel). updateContinueButton() is its single writer; the
    // plain-text fallback below only runs at boot, before that module's `let`
    // state exists (calling it there would hit the TDZ).
    let __contLabelled=false;
    try{if(typeof updateContinueButton==='function'){updateContinueButton();__contLabelled=true;}}catch(_){}
    if(!__contLabelled)contBtn.textContent=TT('CONTINUE');
  }
  const tutBtn=document.getElementById('tutorialBtn');if(tutBtn)tutBtn.textContent=TT('HOW TO PLAY');
  const clearBtn=document.getElementById('clearDataBtn');if(clearBtn)clearBtn.textContent=TT('RESET ALL DATA');
  const sub=document.getElementById('subtitle');if(sub)sub.textContent='';
  const ms=document.getElementById('menuSettingsBtn');if(ms)ms.textContent=L('SETTINGS');const msh=document.getElementById('menuShopBtn');if(msh)msh.textContent=L('SHOP');if(typeof syncPlatformButtons==='function')syncPlatformButtons();
  const sh=document.querySelector('.settingHint');if(sh)sh.textContent=TT('Settings, accessibility and shop/profile progress are saved locally.');
  const sTitle=document.getElementById('splashStatsTitle');if(sTitle)sTitle.textContent=TT('SESSION SUMMARY');
  renderDailyContract();if(typeof renderAchievementGallery==='function')renderAchievementGallery();
  const shareFallback=document.getElementById('runShareFallback');if(shareFallback)shareFallback.setAttribute('aria-label',L('SHARE_FALLBACK_LABEL'));
  const tClose=document.getElementById('tutorialCloseBtn');if(tClose)tClose.textContent=L('CLOSE');
  const artTitle=document.getElementById('artifactPanelTitle');if(artTitle)artTitle.textContent=L('ART_PANEL_TITLE');
  const artGrid=document.getElementById('artifactGrid');if(artGrid&&artGrid.children.length&&typeof renderArtifacts==='function')renderArtifacts();
  renderTutorialPanel();
  const audioSpans = document.querySelectorAll('.audioRow span');
  if (audioSpans[0]) audioSpans[0].textContent = currentLang === 'vi' ? 'NHẠC' : 'MUSIC';
  if (audioSpans[1]) audioSpans[1].textContent = currentLang === 'vi' ? 'ÂM HIỆU' : 'SFX';
  if(typeof renderMusicControls==='function')renderMusicControls();
  if(typeof setPhase==='function'&&player)setPhase();
  document.querySelectorAll('.dbtn').forEach(b=>{const dn=b.querySelector('.dn'),dd=b.querySelector('.dd');const names=['EASY','NORMAL','HARD','HELL'],descs=['Relaxed','Balanced','No mercy','Insanity'];const idx=Number(b.dataset.d)||0;if(dn)dn.textContent=TT(names[idx]||names[0]);if(dd)dd.textContent=TT(descs[idx]||descs[0]);});
  const gfxDescs = document.querySelectorAll('.gfxBtn .gd');
  const gfxDescsEn = ['No glow', 'Light glow', 'Full FX', 'Max bloom'];
  const gfxDescsVi = ['Không glow', 'Glow nhẹ', 'Hiệu ứng đầy đủ', 'Bloom tối đa'];
  gfxDescs.forEach((g, idx) => {
    if (g && gfxDescsEn[idx]) {
      g.textContent = currentLang === 'vi' ? gfxDescsVi[idx] : gfxDescsEn[idx];
    }
  });
  const fr=document.querySelector('#fpsRow span');if(fr)fr.textContent=TT('FPS CAP');
  const hints=document.getElementById('hints');if(hints){hints.innerHTML=currentLang==='vi'?'<span class="hint"><b>WASD</b> Di chuyển</span><span class="hint"><b>LMB</b> Bắn</span><span class="hint"><b>SPACE</b> Dash</span><span class="hint"><b>Q/1/2/3/4</b> Vũ khí</span><span class="hint sk"><b>E</b> Time Fracture</span><span class="hint sk"><b>R</b> Nova Burst</span><span class="hint sk"><b>F</b> Phantom Rush</span><span class="hint sk"><b>G</b> Orbital Shield</span><span class="hint sk"><b>T</b> Plasma Storm</span><span class="hint"><b>B</b> Shop</span><span class="hint"><b>K</b> Chế tạo</span><span class="hint"><b>TAB</b> Chỉ số</span><span class="hint"><b>ESC</b> Tạm dừng</span>':'<span class="hint"><b>WASD</b> Move</span><span class="hint"><b>LMB</b> Attack</span><span class="hint"><b>SPACE</b> Dash</span><span class="hint"><b>Q/1/2/3/4</b> Weapon</span><span class="hint sk"><b>E</b> Time Fracture</span><span class="hint sk"><b>R</b> Nova Burst</span><span class="hint sk"><b>F</b> Phantom Rush</span><span class="hint sk"><b>G</b> Orbital Shield</span><span class="hint sk"><b>T</b> Plasma Storm</span><span class="hint"><b>B</b> Shop</span><span class="hint"><b>K</b> Craft</span><span class="hint"><b>TAB</b> Stats</span><span class="hint"><b>ESC</b> Pause</span>';}
  const si=document.getElementById('skillInfo');if(si){si.innerHTML=currentLang==='vi'?'<b>E · TIME FRACTURE</b> — Đóng băng kẻ địch trong vùng ảnh hưởng 4s.<br><b>R · NOVA BURST</b> — Vụ nổ xuyên tâm cực lớn.<br><b>F · PHANTOM RUSH</b> — Cơn bão dash bất tử.<br>Kỹ năng & Dash dùng <b style="color:#3aa0ff">NĂNG LƯỢNG</b> (tự hồi).<br><b>G · ORBITAL SHIELD</b> — Triệu hồi 5 khiên quỹ đạo gây sát thương & chặn đạn.<br><b>T · PLASMA STORM</b> — Tia năng lượng rộng. Tốn nhiều năng lượng, hồi 35s. Cộng hưởng theo số kill: kill càng nhiều → sát thương càng cao & tia chuyển từ xanh sang đỏ đậm.<br><b>B · SHOP</b> — Mua nâng cấp vĩnh viễn bằng vàng.<br><b>K · CRAFT</b> — Mở bàn chế tạo turret/mine.':'<b>E · TIME FRACTURE</b> — Freezes nearby enemies for 4s.<br><b>R · NOVA BURST</b> — Huge radial explosion.<br><b>F · PHANTOM RUSH</b> — Invulnerable dash storm.<br>Skills & Dash use <b style="color:#3aa0ff">MANA</b> (regenerates).<br><b>G · ORBITAL SHIELD</b> — Summon 5 orbiting shields that damage enemies & block bullets.<br><b>T · PLASMA STORM</b> — Wide energy beam. High mana, 35s cooldown. Resonates with total kills: more kills → more damage & beam turns from blue to deep red.<br><b>B · SHOP</b> — Buy permanent upgrades with gold.<br><b>K · CRAFT</b> — Open turret/mine craft station.';}
  currentHowtoMode='';refreshHowto&&refreshHowto();if(typeof window.renderShop==='function'&&document.getElementById('shopPanel')&&(document.getElementById('shopPanel')||__npNullEl).classList.contains('show'))window.renderShop();if(typeof renderCraftPanel==='function'&&document.getElementById('craftPanel')&&(document.getElementById('craftPanel')||__npNullEl).classList.contains('show'))renderCraftPanel();if(typeof rerenderUpgradeCards==='function'&&state==='levelup')rerenderUpgradeCards();updateHUD&&player&&updateHUD();
  if(currentLang!==__npQuestWidgetLanguage){__npQuestWidgetLanguage=currentLang;if(typeof updateQuestUI==='function')updateQuestUI();}
  if(typeof updateShipClassButtons==='function')updateShipClassButtons();
  renderRunArchive();
  const retryHint=document.getElementById('deathRetryHint');if(retryHint)retryHint.textContent='R · '+TT('RETRY');
}
// Escape every value that ever came from storage before it enters innerHTML.
// Archive rows are built from a sanitised record, but this keeps the renderer
// safe if a future field (or a CrazyGames cloud value) is added without
// re-auditing the HTML template.
function __npEsc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
/* ---------------------------------------------------------------------------
   FEATURE: bounded run archive (top-5 leaderboard).

   Every completed run (death or Adventure victory) is reduced to a small,
   validated record and kept in one storage key. The archive is deliberately
   O(5): inserting a run is a linear scan of five entries, and rendering is
   only triggered on death / victory / menu / language change — never per frame.
   Invariants: entries are sorted by score desc, wave desc, time asc; at most 5
   entries are kept; every field is a finite number or a whitelisted string, so
   a hostile/corrupt blob cannot inject markup, NaN or unbounded arrays.
   --------------------------------------------------------------------------- */
const __npRunArchiveKey='np_run_archive_v1';
const __npRunArchiveLimit=5;
let __npRunArchiveCache=null;
let __npLastRunRank=0;
// A death is recorded immediately, but a gold/ad revive can put the SAME run
// back into play. Keep the exact entry object so the revive can withdraw its
// provisional record instead of letting one run occupy two leaderboard slots.
let __npProvisionalArchiveEntry=null;
function __npArchiveInt(v,fb,min,max){return (typeof v==='number'&&Number.isFinite(v))?Math.min(max,Math.max(min,Math.round(v))):fb;}
function __npSanitizeRunEntry(e){
  if(!e||typeof e!=='object'||Array.isArray(e))return null;
  const score=e.score;
  if(typeof score!=='number'||!Number.isFinite(score)||score<0)return null;
  return {
    score:Math.min(Math.floor(score),99999999),
    wave:__npArchiveInt(e.wave,1,1,9999),
    kills:__npArchiveInt(e.kills,0,0,999999),
    time:__npArchiveInt(e.time,0,0,86400),
    mode:e.mode==='adventure'?'adventure':'classic',
    map:e.map==='sahara'?'sahara':'mutated',
    difficulty:__npArchiveInt(e.difficulty,1,0,3),
    victory:e.victory===true,
    shipClass:__npHasShipClass(e.shipClass)?e.shipClass:'balanced',
    cause:typeof e.cause==='string'?e.cause.slice(0,24).replace(/[^a-z0-9_-]/gi,''):'',
    at:__npArchiveInt(e.at,0,0,8640000000000000)
  };
}
function __npArchiveBetter(a,b){return a.score>b.score||(a.score===b.score&&(a.wave>b.wave||(a.wave===b.wave&&a.time<b.time)));}
function __npLoadRunArchive(){
  if(__npRunArchiveCache)return __npRunArchiveCache;
  const raw=loadJSON(__npRunArchiveKey,[]);
  // Cap BEFORE sanitising: a hostile blob with 100k entries must not be walked.
  const list=(Array.isArray(raw)?raw.slice(0,__npRunArchiveLimit*4):[]).map(__npSanitizeRunEntry).filter(Boolean);
  list.sort((a,b)=>__npArchiveBetter(a,b)?-1:(__npArchiveBetter(b,a)?1:(a.at-b.at)));
  __npRunArchiveCache=list.slice(0,__npRunArchiveLimit);
  return __npRunArchiveCache;
}
function __npRecordCompletedRun(run){
  if(!run||typeof run!=='object'){__npLastRunRank=0;return 0;}
  const entry=__npSanitizeRunEntry(Object.assign({at:Date.now()},run));
  if(!entry){__npLastRunRank=0;return 0;}
  const list=__npLoadRunArchive();
  let rank=0;
  while(rank<list.length&&!__npArchiveBetter(entry,list[rank]))rank++;
  if(rank>=__npRunArchiveLimit){__npLastRunRank=0;return 0;}
  // Build the next top-five WITHOUT mutating the live cache: a quota failure
  // must not publish a rank for a record that will not exist after reload.
  const next=list.slice();
  next.splice(rank,0,entry);
  if(next.length>__npRunArchiveLimit)next.length=__npRunArchiveLimit;
  if(!saveJSON(__npRunArchiveKey,next)){__npLastRunRank=0;return 0;}
  __npRunArchiveCache=next;
  __npLastRunRank=rank+1;
  __npProvisionalArchiveEntry=entry;
  renderRunArchive();
  return __npLastRunRank;
}
// Called by BOTH revive paths (ad + gold) and by a fresh run: withdrawing the
// provisional entry keeps one archive row per completed run. A genuinely new
// run just drops the reference; its earlier completed rows stay archived.
function __npDiscardProvisionalArchive(){
  const entry=__npProvisionalArchiveEntry;
  __npProvisionalArchiveEntry=null;__npLastRunRank=0;
  if(!entry)return false;
  const list=__npLoadRunArchive();
  const i=list.indexOf(entry);
  if(i<0)return false;
  const next=list.slice();next.splice(i,1);
  if(!saveJSON(__npRunArchiveKey,next)){__npRunArchiveCache=list;return false;}
  __npRunArchiveCache=next;
  renderRunArchive();
  return true;
}
function __npClearRunArchive(){
  __npRunArchiveCache=null;__npLastRunRank=0;__npProvisionalArchiveEntry=null;
  try{__cgRemoveUserData(__npRunArchiveKey);}catch(_){}
  renderRunArchive();
}
function __npRunArchiveRow(r,i){
  const tm=String(Math.floor(r.time/60)).padStart(2,'0')+':'+String(r.time%60).padStart(2,'0');
  const where=r.mode==='adventure'?L(r.map==='sahara'?'MAP_SAHARA_TITLE':'MAP_MUTATED_TITLE'):L('WAVE')+' '+r.wave;
  const diff=TT(['EASY','NORMAL','HARD','HELL'][r.difficulty]||'NORMAL');
  const mode=TT(r.mode==='adventure'?'ADVENTURE':'CLASSIC');
  const pilot=L('SHIP_CLASS_'+r.shipClass.toUpperCase());
  const outcome=r.victory?' · '+__npEsc(TT('VICTORY')):'';
  const cause=r.cause?' title="'+__npEsc(TT(r.cause))+'"':'';
  return '<div class="archRow"'+cause+'><span class="archRank">#'+(i+1)+' · '+__npEsc(mode)+' · '+__npEsc(where)+' · '+__npEsc(diff)+' · '+__npEsc(pilot)+outcome+'</span><span class="archScore">'+TT('SCORE')+' '+r.score+' · '+tm+'</span></div>';
}
function renderRunArchive(){
  const box=document.getElementById('runArchive');if(!box)return;
  const title=document.getElementById('runArchiveTitle');if(title)title.textContent=TT('TOP RUNS');
  const body=document.getElementById('runArchiveBody');
  const shareBtn=document.getElementById('runShareBtn');
  const shareStatus=document.getElementById('runShareStatus');
  const fallback=document.getElementById('runShareFallback');
  const list=__npLoadRunArchive();
  if(shareBtn){shareBtn.textContent=L('SHARE_BEST');shareBtn.disabled=!list.length;}
  if(shareStatus)shareStatus.textContent='';
  if(fallback){fallback.value='';fallback.hidden=true;}
  if(!list.length){
    box.classList.add('hidden');box.classList.remove('expanded');box.classList.add('collapsed');
    box.setAttribute('aria-hidden','true');
    if(body)body.innerHTML='';
    return;
  }
  box.classList.remove('hidden');box.setAttribute('aria-hidden','false');
  const expanded=box.classList.contains('expanded');
  const btn=document.getElementById('runArchiveToggle');
  if(btn){btn.textContent=expanded?'↓':'↑';btn.setAttribute('aria-expanded',expanded?'true':'false');}
  if(body){const html=list.map(__npRunArchiveRow).join('');if(body.innerHTML!==html)body.innerHTML=html;}
}
function toggleRunArchive(){
  const box=document.getElementById('runArchive');if(!box||box.classList.contains('hidden'))return;
  const expanded=!box.classList.contains('expanded');
  box.classList.toggle('expanded',expanded);box.classList.toggle('collapsed',!expanded);
  renderRunArchive();
}
function __npRunShareText(r){
  const totalSecs=Math.max(0,Math.floor(r.time));
  const tm=String(Math.floor(totalSecs/60)).padStart(2,'0')+':'+String(totalSecs%60).padStart(2,'0');
  const where=r.mode==='adventure'?L(r.map==='sahara'?'MAP_SAHARA_TITLE':'MAP_MUTATED_TITLE'):L('CLASSIC')+' · '+L('WAVE')+' '+r.wave;
  const diff=TT(['EASY','NORMAL','HARD','HELL'][r.difficulty]||'NORMAL');
  const pilot=L('SHIP_CLASS_'+r.shipClass.toUpperCase());
  return [
    'NEON PURGE v'+GAME_VERSION+' · '+L('BEST_RUN'),
    L('SCORE')+': '+r.score+' · '+L('KILLS')+': '+r.kills,
    where+' · '+TT('DIFFICULTY')+': '+diff,
    L('SHIP_CLASS_LABEL')+': '+pilot+' · '+L('RUN_TIME')+': '+tm,
    r.victory?L('VICTORY'):L('DEFEAT')
  ].join('\n');
}
async function shareBestRun(){
  const best=__npLoadRunArchive()[0];
  const status=document.getElementById('runShareStatus');
  const fallback=document.getElementById('runShareFallback');
  if(!best){if(status)status.textContent=L('SHARE_NO_RUN');return false;}
  if(fallback)fallback.hidden=true;
  const text=__npRunShareText(best),nav=window.navigator||{};
  if(typeof nav.share==='function'){
    try{await nav.share({title:'NEON PURGE · '+L('BEST_RUN'),text});if(status)status.textContent=L('SHARE_OPENED');return true;}
    catch(error){if(error&&error.name==='AbortError'){if(status)status.textContent=L('SHARE_CANCELLED');return false;}}
  }
  if(nav.clipboard&&typeof nav.clipboard.writeText==='function'){
    try{await nav.clipboard.writeText(text);if(status)status.textContent=L('SHARE_COPIED');return true;}catch(_){}
  }
  if(fallback){
    fallback.value=text;fallback.hidden=false;
    try{fallback.focus();fallback.select();if(document.execCommand&&document.execCommand('copy')){fallback.hidden=true;if(status)status.textContent=L('SHARE_COPIED');return true;}}catch(_){}
    if(status)status.textContent=L('SHARE_SELECT_COPY');
  }
  return false;
}
window.shareBestRun=shareBestRun;
const WORLD=3200;
let GFX=Number.isFinite(savedSettings.gfx)?savedSettings.gfx:2;
let screenShakeEnabled=savedSettings.shake!==false;
let __npReducedMotionMedia=null;
try{__npReducedMotionMedia=window.matchMedia('(prefers-reduced-motion: reduce)');}catch(_){}
function prefersReducedMotion(){return !!(__npReducedMotionMedia&&__npReducedMotionMedia.matches);}
// Keep the OS-derived default implicit; unrelated saves must not turn it into a user choice.
let __npReduceMotionExplicit=typeof savedSettings.reduceMotion==='boolean';
let reduceMotion=__npReduceMotionExplicit?savedSettings.reduceMotion:prefersReducedMotion();
function __npApplySystemReducedMotion(event){
  if(__npReduceMotionExplicit)return;
  const next=event&&typeof event.matches==='boolean'?event.matches:prefersReducedMotion();
  if(next===reduceMotion)return;
  reduceMotion=next;
  if(typeof window.applySettingsVisuals==='function')window.applySettingsVisuals();
  if(typeof window.updateSettingsButtons==='function')window.updateSettingsButtons();
}
if(__npReducedMotionMedia){
  try{
    if(typeof __npReducedMotionMedia.addEventListener==='function')__npReducedMotionMedia.addEventListener('change',__npApplySystemReducedMotion);
    else if(typeof __npReducedMotionMedia.addListener==='function')__npReducedMotionMedia.addListener(__npApplySystemReducedMotion);
  }catch(_){}
}
let colorIntensity=Number.isFinite(savedSettings.colorIntensity)?savedSettings.colorIntensity:1;
let textScale=Number.isFinite(savedSettings.textScale)?savedSettings.textScale:1;
let highContrast=savedSettings.highContrast===true;
let keyBindings=__npSanitizeKeyBindings(savedSettings.keyBindings);
const glowOn=()=>GFX>=1;
// The per-GFX-level lookup tables are module constants, not fresh array literals.
// Written inline (`[0,0.55,1,1.25][GFX]`) each call allocated a new 4-element
// array: measured 0.17 bytes/call telemetry on V8, and glowAlphaMul() runs once
// per glow blit and maxParticleMul() once per particle burst. values are
// identical, so every caller's arithmetic is unchanged.
const __npGlowAlphaPC=[0,0.55,1,1.25],__npGlowAlphaMobile=[0,0.3,0.55,0.7];
const __npMaxPartPC=[0.35,0.6,1,1.4],__npMaxPartMobile=[0.2,0.35,0.55,0.7];
const glowAlphaMul=()=>mobileLowPerf&&mobileMode?__npGlowAlphaMobile[GFX]:__npGlowAlphaPC[GFX];
const maxParticleMul=()=>mobileLowPerf&&mobileMode?__npMaxPartMobile[GFX]:__npMaxPartPC[GFX];

const glowCache={};let _glowCacheCount=0;
function getGlow(color,size){
  size=Math.max(1, Math.round(size));
  const key=color+size;
  const cached=glowCache[key];
  if(cached){cached._used=true;return cached;}
  if(_glowCacheCount>=256){
    const keys=Object.keys(glowCache);
    for(const k of keys){const v=glowCache[k];if(v._used){v._used=false;}else{delete glowCache[k];_glowCacheCount--;}}
    if(_glowCacheCount>=256){const ks=Object.keys(glowCache);for(let i=0;i<48&&i<ks.length;i++){delete glowCache[ks[i]];_glowCacheCount--;}}
  }
  const c=document.createElement('canvas');c.width=c.height=size*2;c._used=true;const g=c.getContext('2d');
  const grd=g.createRadialGradient(size,size,0,size,size,size);
  grd.addColorStop(0,color);grd.addColorStop(0.35,color);grd.addColorStop(1,'rgba(0,0,0,0)');
  g.globalAlpha=0.9;g.fillStyle=grd;g.beginPath();g.arc(size,size,size,0,TAU);g.fill();
  glowCache[key]=c;_glowCacheCount++;return c;
}
function glow(sx,sy,color,size,alpha=1){
  if(!glowOn()||lowQuality)return;
  const s=getGlow(color,size);
  ctx.globalAlpha=clamp(alpha*glowAlphaMul(),0,1);
  ctx.drawImage(s,sx-size,sy-size);
  ctx.globalAlpha=1;
}

/* AUDIO */
/* ── Nhạc nền OFFLINE từ thư mục Assets ─────────────────────────────
   Dùng 3 file nhạc thật trong Assets/ theo yêu cầu. Giữ đường dẫn tương đối
   để chạy được khi folder Assets nằm cạnh file HTML. */
