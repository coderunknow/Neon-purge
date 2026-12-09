const STORE={settings:'np_settings_v3',shop:'np_shopOwned_v3',gold:'np_gold_v3',highscore:'np_highscore',achieve:'np_achieve'};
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
const savedSettings=loadJSON(STORE.settings,{});
const LANG={
  en:{
    HULL:'HULL INTEGRITY',SHIELD:'SHIELD',MANA:'ENERGY',XP:'EXPERIENCE',WAVE:'WAVE',TIME_LEFT:'TIME REMAINING',BOSS_ACTIVE:'BOSS ENGAGED',RESUME:'RESUME',SHOP:'ARMORY',SETTINGS:'SETTINGS',BACK:'BACK',MAIN_MENU:'MAIN MENU',PAUSED:'SYSTEM PAUSED',LEVEL_UP:'SYSTEM UPGRADE',READY:'READY',NO_MANA:'INSUFFICIENT ENERGY',NOT_ENOUGH_GOLD:'INSUFFICIENT CREDITS',REROLLED:'MODIFIED',STATS:'STATISTICS',CLOSE:'CLOSE',CRAFT:'CRAFT',CRAFT_STATION:'CRAFTING STATION',MATERIALS:'RESOURCES',HINT_PC:'<b>WASD/Arrows</b> Move · <b>Mouse</b> Aim · <b>LMB</b> Fire · <b>SPACE</b> Dash<br><b>Q/1-4</b> Weapon · <b>E/R/F/G/T</b> Skills · <b>B</b> Shop · <b>K</b> Craft · <b>TAB</b> Stats · <b>ESC</b> Pause',HINT_MOBILE:'<b>Touch</b> Move/Fire · <b>Left Stick</b> Move · <b>Right Stick</b> Aim & Fire<br><b>DASH</b> Dash · <b>E/R/F/G/T</b> Skills · <b>CRAFT</b> Craft · <b>WPN</b> Weapon · <b>MENU</b> Pause',
    SURE:'Are you sure?',RESTART_RUN:'Restart current run?',CLEAR_DATA:'Wipe all system data? This cannot be undone!',DELETE_ALL:'DELETE ALL',CANCEL:'CANCEL',YES:'YES',NO:'NO',VICTORY:'VICTORY ACHIEVED',EVACUATION_SUCCESS:'UFO EVACUATION SUCCESSFUL',SESSION_SUMMARY:'SESSION SUMMARY',WATCH_AD_REVIVE:'WATCH AD TO REVIVE',REWARD_REVIVE:'REWARD REVIVE!',TOTAL_BADGES:'TOTAL BADGES',SCORE:'SCORE',KILLS:'KILLS',GOLD_EARNED:'GOLD EARNED',
    BADGE_MUTATED:'MUTATED VICTORY BADGE',BADGE_SAHARA:'SAHARA ELITE BADGE',BADGE_MUTATED_EFF:'+15% Max HP & +15% Damage',BADGE_SAHARA_EFF:'+15% Move Speed & +15% Dodge',
    SURE_RESTART:'Restart current run?',SURE_CLEAR:'Wipe all system data? This cannot be undone!',
    VICTORY_ADV:'WON ADVENTURE MODE',PLAY_AGAIN:'PLAY AGAIN',
    MAP_MUTATED_TITLE:'MUTATED ZONE',MAP_MUTATED_MECH:'<b>MAP MECHANIC: GENETIC MUTATION</b><br>Dense Neon radiation in this zone has mutated all biological structures:<br>• <b>Mutated Threats:</b> All enemies have +50% size and collision radius.<br>• <b>Biological Fortification:</b> +25% Max HP for all active threats.<br>• <b>Recommended Strategy:</b> Maintain extreme distance, utilize piercing (Railgun) or wide-area (Plasma Storm) armament.',
    MAP_SAHARA_TITLE:'ENDLESS SAHARA',MAP_SAHARA_MECH:'<b>MAP MECHANIC: DESERT WASTELAND</b><br>Journey deep into the endless, unforgiving expanse of the Sahara Wasteland:<br>• <b>Fierce Sandstorm:</b> Replaces standard weather with blinding horizontal sandstorms.<br>• <b>Sand Twisters:</b> Colossal sand tornadoes wander the terrain, shredding anything in their path.<br>• <b>Recommended Strategy:</b> Maintain high mobility, monitor twister paths and avoid corner entrapment.',
    TUT_OBJ:'Objective',TUT_OBJ_DESC:'Survive each wave, upgrade your build, collect gold/materials, and deploy turrets to hold the line.',
    TUT_PC:'PC Controls',TUT_PC_DESC:'<b>WASD/Arrows</b> move · <b>Mouse</b> aim · <b>LMB</b> shoot/attack · <b>SPACE</b> dash.<br><b>Q/1-4</b> switch weapons · <b>E/R/F/G/T</b> use skills · <b>B</b> Shop · <b>K</b> Craft · <b>ESC</b> Pause.',
    TUT_MOB:'Mobile Controls',TUT_MOB_DESC:'Left joystick moves, right joystick aims. Right-side buttons handle Dash, Skills, Menu, Craft, and Weapon switching.',
    TUT_COMBAT:'Combat',TUT_COMBAT_DESC:'Keep distance, funnel enemies, dash when surrounded, and invest in upgrades early. Mana powers skills; use Overdrive when energy is full.',
    TUT_CRAFT:'Crafting & Resources',TUT_CRAFT_DESC:'Gold buys permanent shop upgrades. Materials craft turrets and defenses. A pity system ensures missing materials drop more frequently.',
    TUT_SAVE:'Save / Continue',TUT_SAVE_DESC:'Mid-run progress is saved locally. If you die, the continue save is cleared to prevent reloading a failed run.',
    TUT_TIPS:'Pro Tips',TUT_TIPS_DESC:'Prioritize HP/Mana early, keep a panic skill ready, and dismantle old turrets to recover materials.'
  },
  vi:{
    HULL:'VỎ TÀU',SHIELD:'GIÁP',MANA:'NĂNG LƯỢNG',XP:'KINH NGHIỆM',WAVE:'LÀN SÓNG',TIME_LEFT:'CÒN LẠI',BOSS_ACTIVE:'BOSS XUẤT HIỆN',RESUME:'TIẾP TỤC',SHOP:'CỬA HÀNG',SETTINGS:'CÀI ĐẶT',BACK:'QUAY LẠI',MAIN_MENU:'MENU CHÍNH',PAUSED:'TẠM DỪNG',LEVEL_UP:'NÂNG CẤP',READY:'SẴN SÀNG',NO_MANA:'HẾT NĂNG LƯỢNG',NOT_ENOUGH_GOLD:'KHÔNG ĐỦ VÀNG',REROLLED:'ĐÃ ĐỔI',STATS:'CHỈ SỐ',CLOSE:'ĐÓNG',CRAFT:'CHẾ TẠO',CRAFT_STATION:'BÀN CHẾ TẠO',MATERIALS:'NGUYÊN LIỆU',HINT_PC:'<b>WASD/Mũi tên</b> Di chuyển · <b>Chuột</b> Ngắm · <b>LMB</b> Bắn · <b>SPACE</b> Dash<br><b>Q/1-4</b> Vũ khí · <b>E/R/F/G/T</b> Kỹ năng · <b>B</b> Shop · <b>K</b> Chế tạo · <b>TAB</b> Chỉ số · <b>ESC</b> Tạm dừng',HINT_MOBILE:'<b>Touch</b> Di chuyển/Bắn · <b>Cần trái</b> Di chuyển · <b>Cần phải</b> Ngắm & giữ để bắn<br><b>DASH</b> Dash · <b>E/R/F/G/T</b> Kỹ năng · <b>CRAFT</b> Chế tạo · <b>WPN</b> Vũ khí · <b>MENU</b> Tạm dừng',
    SURE:'Bạn có chắc chắn không?',RESTART_RUN:'Khởi động lại lượt chơi hiện tại?',CLEAR_DATA:'Xóa toàn bộ dữ liệu game? Hành động này không thể hoàn tác!',DELETE_ALL:'XÓA TẤT CẢ',CANCEL:'HỦY',VICTORY:'CHIẾN THẮNG!',EVACUATION_SUCCESS:'SƠ TÁN THÀNH CÔNG',SESSION_SUMMARY:'TỔNG KẾT PHIÊN',WATCH_AD_REVIVE:'XEM QUẢNG CÁO ĐỂ HỒI SINH',REWARD_REVIVE:'HỒI SINH THÀNH CÔNG!',TOTAL_BADGES:'TỔNG HUY HIỆU',SCORE:'ĐIỂM',KILLS:'HẠ GỤC',GOLD_EARNED:'VÀNG KIẾM ĐƯỢC',
    BADGE_MUTATED:'HUY HIỆU CHIẾN THẮNG ĐỘT BIẾN',BADGE_SAHARA:'HUY HIỆU TINH NHUỆ SAHARA',BADGE_MUTATED_EFF:'+15% Máu tối đa & +15% Sát thương',BADGE_SAHARA_EFF:'+15% Tốc độ di chuyển & +15% Né tránh',
    SURE_RESTART:'Khởi động lại lượt chơi hiện tại?',SURE_CLEAR:'Xóa toàn bộ dữ liệu game? Hành động này không thể hoàn tác!',
    VICTORY_ADV:'CHIẾN THẮNG CHẾ ĐỘ PHIÊU LƯU',PLAY_AGAIN:'CHƠI LẠI',
    MAP_MUTATED_TITLE:'VÙNG ĐỘT BIẾN',MAP_MUTATED_MECH:'<b>CƠ CHẾ BẢN ĐỒ: ĐỘT BIẾN DI TRUYỀN</b><br>Bức xạ Neon dày đặc tại khu vực này đã làm biến đổi cấu trúc sinh học của mọi sinh vật:<br>• <b>Quái vật Đột biến:</b> Tăng 50% kích thước và phạm vi va chạm.<br>• <b>Cường hóa Sinh học:</b> Tăng 25% Máu tối đa cho toàn bộ kẻ địch.<br>• <b>Chiến thuật:</b> Giữ khoảng cách xa, ưu tiên súng xuyên thấu (Railgun) hoặc tấn công diện rộng (Plasma Storm).',
    MAP_SAHARA_TITLE:'SA HARA VÔ TẬN',MAP_SAHARA_MECH:'<b>CƠ CHẾ BẢN ĐỒ: HOANG MẠC KHẮC NGHIỆT</b><br>Hành trình tiến sâu vào vùng hoang mạc Sahara vô tận đầy ải khắc nghiệt:<br>• <b>Bão Cát Cuồng Nộ:</b> Thay thế thời tiết thông thường bằng bão cát mù mịt cản trở tầm nhìn.<br>• <b>Lốc Xoáy Cát:</b> Những cơn lốc khổng lồ di chuyển ngẫu nhiên, sẵn sàng xé toạc bất cứ ai lọt vào.<br>• <b>Chiến thuật:</b> Di chuyển linh hoạt, theo dõi hướng lốc xoáy và tránh bị kẹt góc.',
    TUT_OBJ:'Mục tiêu',TUT_OBJ_DESC:'Sống sót qua từng làn sóng, nâng cấp nhân vật, thu thập tài nguyên và xây dựng trụ để phòng thủ.',
    TUT_PC:'Điều khiển PC',TUT_PC_DESC:'<b>WASD/Mũi tên</b> di chuyển · <b>Chuột</b> ngắm · <b>LMB</b> bắn/tấn công · <b>SPACE</b> dash.<br><b>Q/1-4</b> đổi vũ khí · <b>E/R/F/G/T</b> dùng kỹ năng · <b>B</b> Shop · <b>K</b> Chế tạo · <b>ESC</b> Tạm dừng.',
    TUT_MOB:'Điều khiển Mobile',TUT_MOB_DESC:'Joystick trái để di chuyển, joystick phải để ngắm. Các nút bên phải dùng để Dash, dùng Kỹ năng, mở Menu, Chế tạo và Đổi vũ khí.',
    TUT_COMBAT:'Chiến đấu',TUT_COMBAT_DESC:'Giữ khoảng cách, dồn địch vào góc, dùng dash khi bị bao vây và nâng cấp sớm. Mana dùng cho kỹ năng; tận dụng Overdrive khi năng lượng đầy.',
    TUT_CRAFT:'Chế tạo & Tài nguyên',TUT_CRAFT_DESC:'Vàng dùng cho nâng cấp vĩnh viễn trong Shop. Nguyên liệu dùng để chế tạo trụ. Cơ chế Pity sẽ hỗ trợ rơi loại nguyên liệu bạn đang thiếu.',
    TUT_SAVE:'Save / Continue',TUT_SAVE_DESC:'Mid-run progress is saved locally. If you die, the continue save is cleared to prevent reloading a failed run.',
    TUT_TIPS:'Pro Tips',TUT_TIPS_DESC:'Prioritize HP/Mana early, keep a panic skill ready, and dismantle old turrets to recover materials.'
  },
  vi:{
    HULL:'VỎ TÀU',SHIELD:'GIÁP',MANA:'NĂNG LƯỢNG',XP:'KINH NGHIỆM',WAVE:'LÀN SÓNG',TIME_LEFT:'CÒN LẠI',BOSS_ACTIVE:'BOSS XUẤT HIỆN',RESUME:'TIẾP TỤC',SHOP:'CỬA HÀNG',SETTINGS:'CÀI ĐẶT',BACK:'QUAY LẠI',MAIN_MENU:'MENU CHÍNH',PAUSED:'TẠM DỪNG',LEVEL_UP:'NÂNG CẤP',READY:'SẴN SÀNG',NO_MANA:'HẾT NĂNG LƯỢNG',NOT_ENOUGH_GOLD:'KHÔNG ĐỦ VÀNG',REROLLED:'ĐÃ ĐỔI',STATS:'CHỈ SỐ',CLOSE:'ĐÓNG',CRAFT:'CHẾ TẠO',CRAFT_STATION:'BÀN CHẾ TẠO',MATERIALS:'NGUYÊN LIỆU',HINT_PC:'<b>WASD/Mũi tên</b> Di chuyển · <b>Chuột</b> Ngắm · <b>LMB</b> Bắn · <b>SPACE</b> Dash<br><b>Q/1-4</b> Vũ khí · <b>E/R/F/G/T</b> Kỹ năng · <b>B</b> Shop · <b>K</b> Chế tạo · <b>TAB</b> Chỉ số · <b>ESC</b> Tạm dừng',HINT_MOBILE:'<b>Touch</b> Di chuyển/Bắn · <b>Cần trái</b> Di chuyển · <b>Cần phải</b> Ngắm & giữ để bắn<br><b>DASH</b> Dash · <b>E/R/F/G/T</b> Kỹ năng · <b>CRAFT</b> Chế tạo · <b>WPN</b> Vũ khí · <b>MENU</b> Tạm dừng',
    SURE:'Bạn có chắc chắn không?',RESTART_RUN:'Khởi động lại lượt chơi hiện tại?',CLEAR_DATA:'Xóa toàn bộ dữ liệu game? Hành động này không thể hoàn tác!',DELETE_ALL:'XÓA TẤT CẢ',CANCEL:'HỦY',YES:'CÓ',NO:'KHÔNG',VICTORY:'CHIẾN THẮNG!',EVACUATION_SUCCESS:'SƠ TÁN THÀNH CÔNG',SESSION_SUMMARY:'TỔNG KẾT PHIÊN',WATCH_AD_REVIVE:'XEM QUẢNG CÁO ĐỂ HỒI SINH',REWARD_REVIVE:'HỒI SINH THÀNH CÔNG!',TOTAL_BADGES:'TỔNG HUY HIỆU',
    BADGE_MUTATED:'HUY HIỆU CHIẾN THẮNG ĐỘT BIẾN',BADGE_SAHARA:'HUY HIỆU TINH NHUỆ SAHARA',BADGE_MUTATED_EFF:'+15% Máu tối đa & +15% Sát thương',BADGE_SAHARA_EFF:'+15% Tốc độ di chuyển & +15% Né tránh',
    SURE_RESTART:'Khởi động lại lượt chơi hiện tại?',SURE_CLEAR:'Xóa toàn bộ dữ liệu game? Hành động này không thể hoàn tác!',
    VICTORY_ADV:'CHIẾN THẮNG CHẾ ĐỘ PHIÊU LƯU',PLAY_AGAIN:'CHƠI LẠI',
    MAP_MUTATED_TITLE:'VÙNG ĐỘT BIẾN',MAP_MUTATED_MECH:'<b>CƠ CHẾ BẢN ĐỒ: ĐỘT BIẾN DI TRUYỀN</b><br>Bức xạ Neon dày đặc tại khu vực này đã làm biến đổi cấu trúc sinh học của mọi sinh vật:<br>• <b>Quái vật Đột biến:</b> Tăng 50% kích thước và phạm vi va chạm.<br>• <b>Cường hóa Sinh học:</b> Tăng 25% Máu tối đa cho toàn bộ kẻ địch.<br>• <b>Chiến thuật:</b> Giữ khoảng cách xa, ưu tiên súng xuyên thấu (Railgun) hoặc tấn công diện rộng (Plasma Storm).',
    MAP_SAHARA_TITLE:'SA HARA VÔ TẬN',MAP_SAHARA_MECH:'<b>CƠ CHẾ BẢN ĐỒ: HOANG MẠC KHẮC NGHIỆT</b><br>Hành trình tiến sâu vào vùng hoang mạc Sahara vô tận đầy ải khắc nghiệt:<br>• <b>Bão Cát Cuồng Nộ:</b> Thay thế thời tiết thông thường bằng bão cát mù mịt cản trở tầm nhìn.<br>• <b>Lốc Xoáy Cát:</b> Những cơn lốc khổng lồ di chuyển ngẫu nhiên, sẵn sàng xé toạc bất cứ ai lọt vào.<br>• <b>Chiến thuật:</b> Di chuyển linh hoạt, theo dõi hướng lốc xoáy và tránh bị kẹt góc.',
    TUT_OBJ:'Mục tiêu',TUT_OBJ_DESC:'Sống sót qua từng làn sóng, nâng cấp nhân vật, thu thập tài nguyên và xây dựng trụ để phòng thủ.',
    TUT_PC:'Điều khiển PC',TUT_PC_DESC:'<b>WASD/Mũi tên</b> di chuyển · <b>Chuột</b> ngắm · <b>LMB</b> bắn/tấn công · <b>SPACE</b> dash.<br><b>Q/1-4</b> đổi vũ khí · <b>E/R/F/G/T</b> dùng kỹ năng · <b>B</b> Shop · <b>K</b> Chế tạo · <b>ESC</b> Tạm dừng.',
    TUT_MOB:'Điều khiển Mobile',TUT_MOB_DESC:'Joystick trái để di chuyển, joystick phải để ngắm. Các nút bên phải dùng để Dash, dùng Kỹ năng, mở Menu, Chế tạo và Đổi vũ khí.',
    TUT_COMBAT:'Chiến đấu',TUT_COMBAT_DESC:'Giữ khoảng cách, dồn địch vào góc, dùng dash khi bị bao vây và nâng cấp sớm. Mana dùng cho kỹ năng; tận dụng Overdrive khi năng lượng đầy.',
    TUT_CRAFT:'Chế tạo & Tài nguyên',TUT_CRAFT_DESC:'Vàng dùng cho nâng cấp vĩnh viễn trong Shop. Nguyên liệu dùng để chế tạo trụ. Cơ chế Pity sẽ hỗ trợ rơi loại nguyên liệu bạn đang thiếu.',
    TUT_SAVE:'Lưu / Tiếp tục',TUT_SAVE_DESC:'Tiến trình giữa trận được lưu cục bộ. Nếu nhân vật chết, dữ liệu tiếp tục sẽ bị xóa để tránh tải lại lượt chơi thất bại.',
    TUT_TIPS:'Mẹo nhỏ',TUT_TIPS_DESC:'Ưu tiên nâng HP/Mana sớm, luôn chuẩn bị sẵn một kỹ năng phòng thân và tháo dỡ trụ cũ để thu hồi nguyên liệu.'
  }
};
let currentLang=(savedSettings.lang==='vi'||savedSettings.lang==='en')?savedSettings.lang:'en';
function L(k){return (LANG[currentLang]&&LANG[currentLang][k])||(LANG.en&&LANG.en[k])||k;}
const VI_TEXT={"GOLD":"VÀNG","PERMANENT SHOP":"CỬA HÀNG VĨNH VIỄN","OWNED":"ĐÃ SỞ HỮU","applied every run":"áp dụng mỗi lượt chơi","tap/click to buy":"chạm/click để mua","need":"cần thêm","ARSENAL":"KHO VŨ KHÍ","SURVIVAL":"SINH TỒN","ECONOMY":"KINH TẾ","OFFENSE / UTILITY":"TẤN CÔNG / TIỆN ÍCH","PLAYER STATISTICS":"CHỈ SỐ NGƯỜI CHƠI","TIME":"THỜI GIAN","SCORE":"ĐIỂM","LEVEL":"CẤP","KILLS":"HẠ GỤC","Gold":"Vàng","Gold Earned":"Vàng kiếm được","Wave":"Làn sóng","Weapon":"Vũ khí","Damage":"Sát thương","Speed":"Tốc độ","HP":"Máu","Max HP":"Máu tối đa","Shield":"Giáp","Max Shield":"Giáp tối đa","Crit Chance":"Tỉ lệ chí mạng","Crit Mult":"Bội chí mạng","SPD":"TĐ","Dash Cooldown":"Hồi Dash","Mana":"Năng lượng","Max Mana":"Năng lượng tối đa","Mana Regen/s":"Hồi năng lượng/s","Pierce":"Xuyên","Bounce":"Nảy","Multishot":"Đa đạn","Range":"Tầm","Magnet Range":"Tầm hút","DPS":"DPS","BEST SCORE":"ĐIỂM CAO","ULTIMATE EDITION":"PHIÊN BẢN TỐI THƯỢNG","FINAL EDITION":"PHIÊN BẢN CUỐI","INITIATE":"BẮT ĐẦU","CONTINUE":"TIẾP TỤC","HOW TO PLAY":"HƯỚNG DẪN","RESET ALL DATA":"XÓA TOÀN BỘ DỮ LIỆU","SESSION SUMMARY":"TÓM TẮT VẾN CHƠI","CLOSE":"ĐÓNG","EASY":"DỄ","NORMAL":"THƯỜNG","HARD":"KHÓ","HELL":"ĐỊA NGỤC","Relaxed":"Nhẹ nhàng","Balanced":"Cân bằng","No mercy":"Không khoan nhượng","Insanity":"Điên cuồng","Settings, accessibility and shop/profile progress are saved locally.":"Cài đặt, hỗ trợ tiếp cận và tiến trình shop/hồ sơ được lưu trên máy.","MUSIC OFF":"NHẠC TẮT","MUSIC ON":"NHẠC BẬT","MUSIC READY":"NHẠC SẴN SÀNG","AUTO-FIRE OFF":"TỰ BẮN TẮT","AUTO-FIRE ON":"TỰ BẮN BẬT","MOBILE OFF":"MOBILE TẮT","MOBILE ON":"MOBILE BẬT","SHAKE ON":"RUNG BẬT","SHAKE OFF":"RUNG TẮT","MOTION ON":"CHUYỂN ĐỘNG BẬT","MOTION REDUCED":"GIẢM CHUYỂN ĐỘNG","COLOR":"MÀU","TEXT":"CHỮ","MUSIC":"NHẠC","SFX":"ÂM HIỆU","FPS CAP":"GIỚI HẠN FPS","SELECT A BOON · 1-3":"CHỌN NÂNG CẤP · 1-3","BOSS REWARD · SUPER SKILL":"THƯỞNG BOSS · SIÊU KỸ NĂNG","MAX LEVEL · +EFFECT":"TỐI ĐA · +HIỆU ỨNG","new skill":"kỹ năng mới","upgrade":"nâng cấp","UPGRADE":"NÂNG CẤP","SUPER":"SIÊU CẤP","LVL":"CẤP","NO MATERIALS":"THIẾU NGUYÊN LIỆU","MAX 5":"TỐI ĐA 5","CRAFT":"CHẾ TẠO","Heals player in 200px range, 5 HP/s.":"Hồi máu cho người chơi trong phạm vi 200px, 5 HP/s.","Fires a high-damage laser at nearest enemy. 5s cooldown.":"Bắn laser sát thương cao vào kẻ địch gần nhất. Hồi 5 giây.","Fast low-damage shots at nearby enemies.":"Bắn nhanh sát thương thấp vào kẻ địch gần đó.","Explodes when enemies enter 60px trigger radius.":"Phát nổ khi kẻ địch vào bán kính kích hoạt 60px.","Heal Turret":"Trụ Hồi Máu","Laser Turret":"Trụ Laser","Rapid Turret":"Trụ Bắn Nhanh","Mine":"Mìn","Unlock explosive weapon (key 3)":"Mở khóa vũ khí nổ (phím 3)","Unlock piercing beam weapon (key 4)":"Mở khóa vũ khí tia xuyên (phím 4)","+30 max shield, regenerates slowly":"+30 giáp tối đa, hồi chậm","Double XP orb attraction range":"Gấp đôi tầm hút orb XP","+50 max HP, heal full":"+50 máu tối đa, hồi đầy","+40 max mana, +50% regen":"+40 năng lượng tối đa, +50% hồi","+15% crit chance, +0.5x crit multiplier":"+15% tỉ lệ chí mạng, +0.5x bội chí mạng","+20% movement speed":"+20% tốc độ di chuyển","Revive once with 50% HP on death":"Hồi sinh một lần với 50% máu khi chết","Gain 50% more XP from orbs":"Nhận thêm 50% XP từ orb","Dashing damages enemies on contact":"Dash gây sát thương khi va vào địch","Auto-collect all orbs on screen":"Tự thu thập mọi orb trên màn hình","All skill cooldowns -20%":"Hồi chiêu mọi kỹ năng -20%","10% chance enemies drop double gold":"10% cơ hội địch rơi gấp đôi vàng","Rocket explosions deal +40% damage":"Nổ rocket gây +40% sát thương","Rocket blast radius +35%":"Bán kính nổ rocket +35%","Rockets scatter +3 explosive bomblets":"Rocket tách +3 bom con phát nổ","Railgun beam deals +35% damage":"Tia railgun gây +35% sát thương","Railgun hits +2 extra targets":"Railgun trúng thêm +2 mục tiêu","Railgun beam reaches +40% farther":"Tia railgun xa hơn +40%","+12% chance to fully dodge a hit":"+12% cơ hội né hoàn toàn đòn đánh","Your hits slow enemies":"Đòn đánh của bạn làm chậm kẻ địch","+70% damage to enemies below 25% HP":"+70% sát thương lên địch dưới 25% máu","Plasma Storm deals +35% damage":"Plasma Storm gây +35% sát thương","Plasma Storm wider & longer (+30%)":"Plasma Storm rộng và dài hơn (+30%)","Fire one more projectile per shot.":"Bắn thêm một viên mỗi phát.","Bullets ricochet to a nearby enemy.":"Đạn nảy sang kẻ địch gần đó.","Bullets pass through one extra enemy.":"Đạn xuyên thêm một kẻ địch.","Faster attacks and movement.":"Tấn công và di chuyển nhanh hơn.","Increase all damage.":"Tăng toàn bộ sát thương.","Longer bullet range & wider sword.":"Đạn xa hơn và kiếm rộng hơn.","Lower weapon & skill cooldowns.":"Giảm hồi chiêu vũ khí và kỹ năng.","Add crit chance (x2 damage).":"Tăng tỉ lệ chí mạng (x2 sát thương).","Sword swings 22% faster.":"Kiếm vung nhanh hơn 22%.","Sword reach & arc greatly increased.":"Tăng mạnh tầm với và cung kiếm.","All hits deal +25% bonus damage.":"Mọi đòn đánh gây thêm +25% sát thương.","Hits cause bleeding damage over time.":"Đòn đánh gây chảy máu theo thời gian.","Sword slashes a full circle.":"Kiếm chém tròn 360°.","Hits poison enemies (DoT).":"Đòn đánh đầu độc kẻ địch (DoT).","+25 max mana, faster regen.":"+25 năng lượng tối đa, hồi nhanh hơn.","Drain HP near foes. +10 max hull.":"Hút máu gần kẻ địch. +10 vỏ tàu tối đa.","+25 max hull, heal 25.":"+25 vỏ tàu tối đa, hồi 25.","Enemies drop 50% more gold.":"Kẻ địch rơi thêm 50% vàng.","+20 shield, faster regen.":"+20 giáp, hồi nhanh hơn.","Kills zap nearby enemies for 30% dmg.":"Hạ gục sẽ giật điện địch gần đó bằng 30% sát thương.","Reflect 20% damage back to attackers.":"Phản lại 20% sát thương cho kẻ tấn công.","Moving fast increases damage up to +40%.":"Di chuyển nhanh tăng sát thương tối đa +40%.","Rocket explosions deal +35% damage.":"Nổ rocket gây +35% sát thương.","Rocket blast radius +30%.":"Bán kính nổ rocket +30%.","Rockets scatter +3 explosive bomblets on impact.":"Rocket tách +3 bom con phát nổ khi va chạm.","Railgun beam deals +30% damage.":"Tia railgun gây +30% sát thương.","Railgun hits +2 extra targets per shot.":"Mỗi phát railgun trúng thêm +2 mục tiêu.","Railgun beam reaches +35% farther.":"Tia railgun xa hơn +35%.","Railgun charge time -30%.":"Thời gian nạp railgun -30%.","Railgun beam pierces 2 more enemies.":"Tia railgun xuyên thêm 2 kẻ địch.","+15% critical hit chance.":"+15% tỉ lệ chí mạng.","Chance to fully dodge an incoming hit.":"Có cơ hội né hoàn toàn đòn đánh tới.","Your hits chill enemies, slowing them.":"Đòn đánh làm lạnh và làm chậm kẻ địch.","+60% damage to enemies below 25% HP.":"+60% sát thương lên địch dưới 25% máu.","Dodging a hit restores some hull. Pairs with EVASION.":"Né đòn hồi một ít vỏ tàu. Kết hợp với EVASION.","Plasma Storm deals +30% damage.":"Plasma Storm gây +30% sát thương.","Plasma Storm is wider & longer.":"Plasma Storm rộng và dài hơn.","+3 flat damage reduction per hit.":"Giảm cố định 3 sát thương mỗi đòn.","+15% movement speed.":"+15% tốc độ di chuyển.","+40% pickup magnet range.":"+40% tầm hút vật phẩm.","+25% XP gain from all sources.":"+25% XP từ mọi nguồn.","+50% shield regeneration rate.":"+50% tốc độ hồi giáp.","+15% weapon attack speed.":"+15% tốc độ tấn công vũ khí.","Kills trigger a small area explosion.":"Hạ gục kích hoạt vụ nổ nhỏ theo vùng.","Every 10 kills: +0.1 DMG forever.":"Mỗi 10 kẻ địch bị hạ: +0.1 DMG vĩnh viễn.","Every 5 dashes: +0.05 SPD forever.":"Mỗi 5 lần dash: +0.05 SPD vĩnh viễn.","Every survived wave: +2 Max HP forever.":"Mỗi wave sống sót: +2 máu tối đa vĩnh viễn.","+25 max shield & +8% shield regen per level.":"+25 giáp tối đa & +8% hồi giáp mỗi cấp.","-12% weapon cooldown per level.":"-12% hồi chiêu vũ khí mỗi cấp.","+8% crit chance & +0.25x crit dmg per level.":"+8% tỉ lệ chí mạng & +0.25x sát thương chí mạng mỗi cấp.","+8% dodge chance per level.":"+8% tỉ lệ né mỗi cấp.","+25 max mana & +15% mana regen per level.":"+25 năng lượng tối đa & +15% hồi năng lượng mỗi cấp.","+18% damage & +6% execute threshold per level.":"+18% sát thương & +6% ngưỡng kết liễu mỗi cấp.","+20% XP gain per level.":"+20% XP nhận được mỗi cấp.","+4 flat damage reduction per level.":"+4 giảm sát thương cố định mỗi cấp.","+25% gold drops & +20% pickup range per level.":"+25% vàng rơi & +20% tầm hút mỗi cấp.","+30 chain range & +0.15 chain dmg per level.":"+30 tầm dây chuyền & +0.15 sát thương dây chuyền mỗi cấp.","+15% plasma damage & +10% plasma area per level.":"+15% sát thương plasma & +10% vùng plasma mỗi cấp.","+25% rail damage & +1 rail target per level.":"+25% sát thương rail & +1 mục tiêu rail mỗi cấp.","Complete your first takedown":"Hạ gục mục tiêu đầu tiên","Reach wave 5":"Đạt wave 5","Reach wave 10":"Đạt wave 10","Defeat your first boss":"Đánh bại boss đầu tiên","Get a 10x combo":"Đạt combo 10x","Earn 100 gold total":"Kiếm tổng 100 vàng","Reach level 10":"Đạt cấp 10","Score 5000 points":"Đạt 5000 điểm","Complete a wave without taking damage":"Hoàn thành wave mà không nhận sát thương","Reach wave 20":"Đạt wave 20","Defeat 500 enemies in one run":"Hạ 500 kẻ địch trong một lượt","Score 10000 points":"Đạt 10000 điểm","Use every unlocked weapon in one run":"Dùng mọi vũ khí đã mở trong một lượt","Get a 20x combo":"Đạt combo 20x","MAIN MENU":"MENU CHÍNH","RETRY":"THỬ LẠI","TERMINATED":"ĐÃ BỊ HẠ","SIGNAL LOST":"MẤT TÍN HIỆU","NEW RECORD":"KỶ LỤC MỚI","BOSSES":"BOSS","DMG DEALT":"SÁT THƯƠNG GÂY RA","DMG TAKEN":"SÁT THƯƠNG NHẬN","MAX COMBO":"COMBO CAO NHẤT","DIFFICULTY":"ĐỘ KHÓ","UPGRADES":"NÂNG CẤP","None":"Không có","WEATHER CLEAR":"THỜI TIẾT QUANG ĐÃNG","NEON RAIN":"MƯA NEON","DENSE FOG":"SƯƠNG MÙ DÀY","METEOR STORM":"MƯA THIÊN THẠCH","ION STORM":"BÃO ION","THUNDERSTORM":"MƯA GIÔNG","SNOWFALL":"TUYẾT RƠI","BLIZZARD":"BÃO TUYẾT","ACID RAIN":"MƯA AXIT","EVENT CLEARED":"SỰ KIỆN HOÀN TẤT","ANOMALY":"DỊ THƯỜNG","LOOT RUSH":"CƠN MƯA CHIẾN LỢI PHẨM","FRENZY WAVE":"LÀN SÓNG CUỒNG NỘ","DARK ZONE":"VÙNG TỐI","ELITE SURGE":"ĐỢT ELITE","WEATHER":"THỜI TIẾT","No glow":"Không glow","Light glow":"Glow nhẹ","Full FX":"Hiệu ứng đầy đủ","Max bloom":"Bloom tối đa","NIGHT":"ĐÊM","DAY":"NGÀY","Dodge Chance":"Tỉ lệ né","Armor":"Giáp giảm sát thương","Lifesteal":"Hút máu","Engineer":"Kĩ thuật","Gold Mult":"Hệ số vàng","XP Mult":"Hệ số XP","Thorns":"Phản sát thương","+15% turret efficiency and turret durability.":"+15% hiệu quả và độ bền trụ.","TURRET+":"TRỤ+","Bolt":"Linh kiện B","Screw":"Linh kiện S","Feather":"Linh kiện F","Crystal":"Tinh thể C","Chip":"Chip P","LEFT-HANDED OFF":"TAY TRÁI TẮT","LEFT-HANDED ON":"TAY TRÁI BẬT","SCALE":"TỶ LỆ","OPACITY":"ĐỘ MỜ"};
function TT(s){if(currentLang!=='vi'||s==null)return s;return VI_TEXT[s]||s;}
function trGameplayText(txt){if(currentLang!=='vi'||typeof txt!=='string')return txt;return txt.replace(/NOT ENOUGH GOLD/g,L('NOT_ENOUGH_GOLD')).replace(/NO MANA/g,L('NO_MANA')).replace(/REROLLED/g,L('REROLLED')).replace(/READY/g,L('READY')).replace(/WAVE/g,L('WAVE')).replace(/NO MATERIALS/g,TT('NO MATERIALS')).replace(/MAX 5/g,TT('MAX 5'));}
function applyLang(){
  // Keep the document metadata English-first for CrazyGames review/SEO.
  // The in-game language toggle may switch UI strings, but the submitted
  // build remains advertised as English by default.
  document.documentElement.lang=(currentLang==='vi'?'vi':'en');
  const labels=document.querySelectorAll('#bars .bar-label');
  if(labels[0])labels[0].textContent=L('HULL');if(labels[1])labels[1].textContent=L('SHIELD');if(labels[2])labels[2].textContent=L('MANA');if(labels[3])labels[3].textContent=L('XP');
  const map={resumeBtn:'RESUME',shopBtn:'SHOP',pSettingsBtn:'SETTINGS',menuBtn:'MAIN_MENU',shopBack:'BACK',gfxBack:'BACK',craftBack:'BACK',statClose:'CLOSE',settingsMenuBtn:'MAIN_MENU',deathMenuBtn:'MAIN_MENU'};
  for(const id in map)setTextIf(id,L(map[id]));
  setTextIf('pStatsBtn',L('STATS'));
  setTextIf('statBtn',L('STATS'));
  const cp=document.querySelector('#craftPanel .panelTitle');if(cp)cp.textContent=L('CRAFT_STATION');
  const stp=document.querySelector('#statPanel .panelTitle');if(stp)stp.textContent=L('STATS');
  const pt=document.querySelector('#pause .panelTitle');if(pt)pt.textContent=L('PAUSED');
  const setT=document.querySelector('#settings .panelTitle');if(setT)setT.textContent=L('SETTINGS');
  const langBtn=document.getElementById('langToggle');if(langBtn){langBtn.textContent=currentLang.toUpperCase();langBtn.classList.toggle('on',currentLang==='vi');}
  const mcraft=document.getElementById('mCraft');if(mcraft)mcraft.textContent=currentLang==='vi'?'CHẾ':'CRAFT';
  const startBtn=document.getElementById('startBtn');if(startBtn)startBtn.textContent=TT('INITIATE');
  const contBtn=document.getElementById('continueBtn');if(contBtn)contBtn.textContent=TT('CONTINUE');
  const tutBtn=document.getElementById('tutorialBtn');if(tutBtn)tutBtn.textContent=TT('HOW TO PLAY');
  const clearBtn=document.getElementById('clearDataBtn');if(clearBtn)clearBtn.textContent=TT('RESET ALL DATA');
  const sub=document.getElementById('subtitle');if(sub)sub.textContent='';
  const ms=document.getElementById('menuSettingsBtn');if(ms)ms.textContent=L('SETTINGS');const msh=document.getElementById('menuShopBtn');if(msh)msh.textContent=L('SHOP');if(typeof syncPlatformButtons==='function')syncPlatformButtons();
  const sh=document.querySelector('.settingHint');if(sh)sh.textContent=TT('Settings, accessibility and shop/profile progress are saved locally.');
  const sTitle=document.getElementById('splashStatsTitle');if(sTitle)sTitle.textContent=TT('SESSION SUMMARY');
  const tClose=document.getElementById('tutorialCloseBtn');if(tClose)tClose.textContent=L('CLOSE');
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
}
const WORLD=3200;
let GFX=Number.isFinite(savedSettings.gfx)?savedSettings.gfx:2;
let screenShakeEnabled=savedSettings.shake!==false;
let reduceMotion=!!savedSettings.reduceMotion;
let colorIntensity=Number.isFinite(savedSettings.colorIntensity)?savedSettings.colorIntensity:1;
let textScale=Number.isFinite(savedSettings.textScale)?savedSettings.textScale:1;
const glowOn=()=>GFX>=1;
const glowAlphaMul=()=>mobileLowPerf&&mobileMode?[0,0.3,0.55,0.7][GFX]:[0,0.55,1,1.25][GFX];
const maxParticleMul=()=>mobileLowPerf&&mobileMode?[0.2,0.35,0.55,0.7][GFX]:[0.35,0.6,1,1.4][GFX];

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
