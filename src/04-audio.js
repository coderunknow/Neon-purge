const MUSIC_OFFLINE_URLS=[
  'Assets/Favela Cyberware.m4a',
  'Assets/Nebula Night Drive - Heavens Above Sao Paulo.m4a',
  'Assets/Nebula Night Drive - Underground Ascendance.m4a'
];
const MUSIC_URL=MUSIC_OFFLINE_URLS[0];
const MUSIC_REMOTE_URLS=[MUSIC_OFFLINE_URLS[1],MUSIC_OFFLINE_URLS[2]];
const MUSIC_MODES={MANUAL:'manual',REPEAT_ONE:'repeat-one',PLAYLIST:'playlist'};
const MUSIC_MODE_LABELS={
  manual:{en:'MANUAL',vi:'PHÁT ĐƠN'},
  'repeat-one':{en:'REPEAT ONE',vi:'LẶP 1 BÀI'},
  playlist:{en:'PLAYLIST',vi:'LUÂN PHIÊN'}
};
const BGM_PLAYLIST=[
  {id:'track1',title:'Favela Cyberware',titleEn:'Favela Cyberware',src:MUSIC_OFFLINE_URLS[0],system:false,ready:true,status:'ready'},
  {id:'track2',title:'Heavens Above São Paulo',titleEn:'Heavens Above São Paulo',src:MUSIC_OFFLINE_URLS[1],system:false,ready:true,status:'ready'},
  {id:'track3',title:'Underground Ascendance',titleEn:'Underground Ascendance',src:MUSIC_OFFLINE_URLS[2],system:false,ready:true,status:'ready'}
];
let musicMode=Object.values(MUSIC_MODES).includes(savedSettings.musicMode)?savedSettings.musicMode:MUSIC_MODES.PLAYLIST;
let currentMusicIndex=Number.isInteger(savedSettings.musicIndex)?Math.max(0,Math.min(BGM_PLAYLIST.length-1,savedSettings.musicIndex)):0;
let musicLoadPromise=null;
let AC=null,sfxGain=null,sfxComp=null,musicEl=null,musicOn=false,vol=Number.isFinite(savedSettings.vol)?savedSettings.vol:0.45,sfxVol=Number.isFinite(savedSettings.sfxVol)?savedSettings.sfxVol:0.5,autoFire=!!savedSettings.autoFire,musicWanted=savedSettings.musicWanted===false?false:true; /* FIX B: music ON by default for new users */
let sfxPerFrame=0;const MAX_SFX_PER_FRAME=10;
function musicLang(en,vi){return currentLang==='vi'?vi:en;}
function getTrackLabel(i){const t=BGM_PLAYLIST[i];return currentLang==='vi'?t.title:t.titleEn;}
// A-HIGH-2 FIX: previously this function was async dead-code — it just set
// track.ready=true without actually fetching anything, so the "preload" was
// theater. We now do a real HEAD/GET fetch to warm the browser cache for the
// remote URL, with one retry. Failures are non-fatal (the track still loads
// on-demand when setMusicSource runs).
async function preloadRemoteMusicTrack(track){
  if(!track||track.ready)return track;
  track.src=track.remoteUrl||track.src;
  if(track.remoteUrl){
    track.status='loading';renderMusicControls();
    let ok=false;
    for(let attempt=0;attempt<2&&!ok;attempt++){
      try{
        const resp=await fetch(track.remoteUrl,{method:'GET',mode:'no-cors',cache:'force-cache'});
        ok=resp.ok||resp.type==='opaque';
      }catch(_){
        // network error — wait briefly before retry
        await new Promise(r=>setTimeout(r,400*(attempt+1)));
      }
    }
    if(!ok)track.error='load-failed';
  }
  track.ready=true;track.status=track.error?'fallback':'ready';
  renderMusicControls();
  return track;
}
function loadAdditionalMusicTracks(){
  if(musicLoadPromise)return musicLoadPromise;
  // Warm only tracks that need warming: remote, not yet ready. The old
  // `t=>t.system` filter matched nothing (all tracks are system:false) and
  // preloaded nothing; with every current track local + pre-marked ready this
  // is still a no-op today, but correct for future remote additions.
  musicLoadPromise=Promise.all(BGM_PLAYLIST.filter(t=>t.remoteUrl&&!t.ready).map(preloadRemoteMusicTrack)).then(()=>BGM_PLAYLIST);
  return musicLoadPromise;
}
async function ensureMusicTrack(index){
  index=(index+BGM_PLAYLIST.length)%BGM_PLAYLIST.length;
  const t=BGM_PLAYLIST[index];
  if(!t.ready&&t.remoteUrl)await preloadRemoteMusicTrack(t);
  return t;
}
function configureMusicElement(){
  if(!musicEl)return;
  musicEl.volume=vol;
  musicEl.loop=musicMode===MUSIC_MODES.REPEAT_ONE;
  musicEl.onended=handleMusicEnded;
  // Audio error recovery: skip to the next track on load failure.
  // (The old same-name .mp3 fallback pointed at files that were never bundled,
  // so every recovery attempt burned a guaranteed 404 before skipping.)
  musicEl.onerror=function(){
    if(!BGM_PLAYLIST||!BGM_PLAYLIST.length)return;
    if(BGM_PLAYLIST.length<2||musicEl._npErrRecovering)return;
    musicEl._npErrRecovering=true;
    setTimeout(()=>{
      musicEl._npErrRecovering=false;
      try{currentMusicIndex=(currentMusicIndex+1)%BGM_PLAYLIST.length;setMusicSource(currentMusicIndex);if(musicWanted&&state==='playing'&&!window.__cgIsAdPlaying&&!window.__cgAdPending)musicEl.play().catch(()=>{});}catch(_){}
    },250);
  };
}
function setMusicSource(trackIndex){
  if(!musicEl)return;
  const t=BGM_PLAYLIST[trackIndex]||BGM_PLAYLIST[0];
  const src=t.src||t.remoteUrl||MUSIC_URL;
  // FIX A: browser resolves relative → absolute in musicEl.src, so direct
  // comparison always fails and load() fires every call, resetting playback.
  // Use a separate _lastSrcKey to track what's actually loaded.
  if(musicEl._lastSrcKey!==src){
    musicEl._lastSrcKey=src;
    musicEl.src=src;
    musicEl.load();
  }
  configureMusicElement();
}
function initAudio(){
  if(AC){
    if(AC.state==='suspended')AC.resume().catch(()=>{});
    loadAdditionalMusicTracks();
    tryStartMusic();
    return;
  }
  try{
    AC=new (window.AudioContext||window.webkitAudioContext)();
    if(AC.state==='suspended')AC.resume().catch(()=>{});
    sfxGain=AC.createGain();
    sfxGain.gain.value=sfxVol*0.56;
    // A-HIGH-1 FIX: insert DynamicsCompressorNode between sfxGain and destination.
    // Without this, dense combat (multishot + turret + enemy shot + explosion)
    // can stack 10+ SFX voices and exceed 1.0 amplitude, causing harsh clipping.
    // The compressor acts as a transparent limiter — quiet sounds pass through
    // unchanged, loud peaks are tamed. Settings tuned for game SFX (fast attack,
    // gentle ratio, low threshold).
    sfxComp=AC.createDynamicsCompressor();
    sfxComp.threshold.value=-10;
    sfxComp.knee.value=20;
    sfxComp.ratio.value=4;
    sfxComp.attack.value=0.003;
    sfxComp.release.value=0.1;
    sfxGain.connect(sfxComp);
    sfxComp.connect(AC.destination);
  }catch(e){}
  // FIX D: always create musicEl here if missing, then load + start
  if(!musicEl){
    musicEl=new Audio();
    musicEl.preload='metadata';
    musicEl.setAttribute('playsinline','');
    configureMusicElement();
    // Do NOT call setMusicSource here — tryStartMusic() below will do it
    // after ensureMusicTrack() resolves, avoiding double-load race.
  }
  loadAdditionalMusicTracks();
  tryStartMusic();
}
async function tryStartMusic(){
  if(!musicWanted||window.__cgAudioMutedBySDK||window.__cgIsAdPlaying||window.__cgAdPending)return;
  if(!musicEl){musicEl=new Audio();musicEl.preload='metadata';musicEl.setAttribute('playsinline','');configureMusicElement();}
  try{
    await ensureMusicTrack(currentMusicIndex);
    setMusicSource(currentMusicIndex);
    musicEl.volume=vol;
    // FIX C: resume AudioContext if suspended (required after user gesture)
    if(AC&&AC.state==='suspended')await AC.resume().catch(()=>{});
    await musicEl.play();
    musicOn=true;updMusicBtn();renderMusicControls();
  }catch(err){
    musicOn=false;updMusicBtn();renderMusicControls();
    // Autoplay blocked → will retry on next user interaction via window.initAudio()
  }
}
function handleMusicEnded(){
  musicOn=false;
  if(musicMode===MUSIC_MODES.PLAYLIST){
    currentMusicIndex=(currentMusicIndex+1)%BGM_PLAYLIST.length;
    if(typeof window.saveSettings==='function')window.saveSettings();
    musicWanted=true;
    tryStartMusic();
  }else if(musicMode===MUSIC_MODES.REPEAT_ONE){
    // Normally handled by audio.loop; this fallback covers browsers that still fire ended.
    if(musicEl){musicEl.currentTime=0;tryStartMusic();}
  }else{
    // Manual mode: play selected track once, then stop.
    musicWanted=false;updMusicBtn();renderMusicControls();if(typeof window.saveSettings==='function')window.saveSettings();
  }
}
function selectMusicTrack(index,autoPlay=true){
  currentMusicIndex=(index+BGM_PLAYLIST.length)%BGM_PLAYLIST.length;
  renderMusicControls();
  if(autoPlay){musicWanted=true;window.initAudio();tryStartMusic();}
  if(typeof window.saveSettings==='function')window.saveSettings();
}
function setMusicMode(mode){
  if(!Object.values(MUSIC_MODES).includes(mode))mode=MUSIC_MODES.MANUAL;
  musicMode=mode;configureMusicElement();renderMusicControls();if(typeof window.saveSettings==='function')window.saveSettings();
}
function renderMusicControls(){
  const row=document.getElementById('musicTrackRow');
  if(row){
    row.innerHTML='';
    BGM_PLAYLIST.forEach((t,i)=>{
      const b=document.createElement('button');
      b.className='musicTrackBtn';
      b.classList.toggle('sel',i===currentMusicIndex);
      b.setAttribute('aria-pressed',i===currentMusicIndex?'true':'false');
      b.classList.toggle('loading',t.status==='loading');
      b.classList.toggle('error',t.status==='fallback');
      const suffix=t.status==='loading'?' …':(t.status==='fallback'?' ERROR':'');
      b.textContent=getTrackLabel(i)+suffix;
      b.title=t.remoteUrl||t.src||'';
      b.onclick=()=>selectMusicTrack(i,true);
      row.appendChild(b);
    });
  }
  document.querySelectorAll('.musicModeBtn').forEach(b=>{
    const mode=b.dataset.mode;
    const lab=MUSIC_MODE_LABELS[mode]||{en:mode,vi:mode};
    b.textContent=currentLang==='vi'?lab.vi:lab.en;
    b.classList.toggle('on',musicMode===mode);
    b.setAttribute('aria-pressed',musicMode===mode?'true':'false');
  });
  const title=document.getElementById('musicPanelTitle');if(title)title.textContent=musicLang('BACKGROUND MUSIC PLAYLIST','DANH SÁCH NHẠC NỀN');
  const st=document.getElementById('musicStatus');
  if(st){
    const loading=BGM_PLAYLIST.filter(t=>t.status==='loading').length;
    const ready=BGM_PLAYLIST.filter(t=>t.ready).length;
    const modeLabel=(MUSIC_MODE_LABELS[musicMode]||{});const ml=currentLang==='vi'?modeLabel.vi:modeLabel.en;
    st.textContent=loading?musicLang('Loading system tracks…','Đang tải nhạc hệ thống…'):`${getTrackLabel(currentMusicIndex)} · ${ml} · ${ready}/${BGM_PLAYLIST.length} ${musicLang('ready','sẵn sàng')}`;
  }
}
let sharedNoiseBuffer=null;
function getSharedNoiseBuffer(){if(!AC)return null;if(sharedNoiseBuffer)return sharedNoiseBuffer;const len=AC.sampleRate;const buf=AC.createBuffer(1,len,AC.sampleRate);const d=buf.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.random()*2-1;sharedNoiseBuffer=buf;return buf;}
function blip(freq,dur,type,v,slide){
  if(!AC||sfxPerFrame>=MAX_SFX_PER_FRAME||window.__cgIsAdPlaying||window.__cgAdPending||window.__cgAudioMutedBySDK)return;
  sfxPerFrame++;
  try {
    const o=AC.createOscillator(),g=AC.createGain();
    freq=Math.min(freq,1200);
    if(type==='square') type='triangle';
    if(type==='sawtooth') v=(v||0.2)*0.62;
    o.type=type||'triangle';
    o.frequency.value=freq;
    if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(40,Math.min(1200,freq*slide)),AC.currentTime+dur);
    const amp=Math.min(0.18,(v||0.15))*0.38;
    g.gain.setValueAtTime(amp,AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001,AC.currentTime+dur);
    const lp=AC.createBiquadFilter();
    lp.type='lowpass';
    lp.frequency.value=2200;
    o.connect(g);g.connect(lp);lp.connect(sfxGain);
    o.onended=()=>{try{o.disconnect();g.disconnect();lp.disconnect();}catch(e){}};
    o.start();o.stop(AC.currentTime+dur);
  } catch(e){}
}
function noise(dur,v){
  if(!AC||sfxPerFrame>=MAX_SFX_PER_FRAME||window.__cgIsAdPlaying||window.__cgAdPending||window.__cgAudioMutedBySDK)return;
  sfxPerFrame++;
  try {
    const buf=getSharedNoiseBuffer();if(!buf)return;
    const n=AC.createBufferSource();n.buffer=buf;
    const g=AC.createGain();
    g.gain.setValueAtTime(Math.min(0.16,(v||0.18))*0.35,AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001,AC.currentTime+dur);
    const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=780;f.Q.value=0.55;
    n.connect(f);f.connect(g);g.connect(sfxGain);
    n.onended=()=>{try{n.disconnect();f.disconnect();g.disconnect();}catch(e){}};
    n.start();n.stop(AC.currentTime+dur);
  } catch(e){}
}
const SFX={
  gun:()=>blip(620,0.08,'square',0.08,0.4),
  sword:()=>{blip(300,0.11,'sawtooth',0.09,1.8);noise(0.06,0.08);},
  hit:()=>blip(180,0.045,'square',0.06,0.6),
  kill:()=>{const now=performance.now();if(now-SFX._lastKill<120)return;SFX._lastKill=now;blip(440,0.1,'triangle',0.08,1.4);},
  hurt:()=>{blip(140,0.16,'sawtooth',0.1,0.4);noise(0.1,0.1);},
  level:()=>{blip(523,0.09,'triangle',0.12,1);setTimeout(()=>blip(784,0.12,'triangle',0.12,1),90);},
  skill:()=>{blip(220,0.2,'sawtooth',0.12,2.4);noise(0.14,0.12);},
  nova:()=>{blip(110,0.38,'sawtooth',0.16,3.2);noise(0.26,0.18);},
  boss:()=>{blip(70,0.7,'sawtooth',0.18,1.35);noise(0.34,0.18);},
  nomana:()=>blip(160,0.1,'sine',0.08,0.6),
  bossdie:()=>{blip(180,0.8,'sawtooth',0.2,0.15);noise(0.5,0.2);setTimeout(()=>blip(90,0.7,'square',0.16,0.2),200);},
  streak:(lvl)=>{const base=440+lvl*120;blip(base,0.14,'square',0.11+lvl*0.03,1.4);setTimeout(()=>blip(base*1.5,0.16,'triangle',0.12+lvl*0.03,1.4),80);if(lvl>=3)setTimeout(()=>blip(base*2,0.18,'sawtooth',0.14,1.2),160);},
  banner:()=>{blip(660,0.16,'square',0.12,1.3);setTimeout(()=>blip(990,0.18,'triangle',0.14,1.3),100);},
  rocket:()=>{blip(90,0.24,'sawtooth',0.12,0.5);noise(0.14,0.12);},
  rail:()=>{blip(920,0.08,'triangle',0.1,1.6);setTimeout(()=>blip(1480,0.1,'sine',0.08,0.85),40);},
  explosion:()=>{blip(60,0.44,'sawtooth',0.2,0.3);noise(0.3,0.18);},
  coin:()=>{blip(880,0.07,'triangle',0.1,1.4);setTimeout(()=>blip(1320,0.08,'triangle',0.08),60);},
  shop:()=>{blip(660,0.1,'triangle',0.12,1.1);setTimeout(()=>blip(880,0.12,'sine',0.1),80);},
  shield:()=>blip(440,0.11,'sine',0.12,1.2),
  ready:()=>blip(880,0.1,'sine',0.12,1.4),
  _lastKill:0,
  achieve:()=>{blip(660,0.12,'square',0.14,1.4);setTimeout(()=>blip(880,0.14,'triangle',0.14,1.2),100);setTimeout(()=>blip(1100,0.15,'sine',0.12,1.1),200);}
};
function toggleMusic(){musicWanted=!musicWanted;window.initAudio();if(musicWanted){tryStartMusic();}else{if(musicEl)musicEl.pause();musicOn=false;updMusicBtn();renderMusicControls();}if(typeof window.saveSettings==='function')window.saveSettings();}
function updMusicBtn(){const b=document.getElementById('musicToggle');if(!b)return;b.textContent=TT(musicWanted?(musicOn?'MUSIC ON':'MUSIC READY'):'MUSIC OFF');b.classList.toggle('on',musicWanted);b.setAttribute('aria-pressed',musicWanted?'true':'false');b.title=musicWanted&&!musicOn?'Music will start after browser/network allows playback.':'';}
updMusicBtn();
renderMusicControls();

