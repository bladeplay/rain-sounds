// =========================================================================
// 1. AUDIO-DPS.JS - BULLETPROOF SLIDERS, RAIN WAV, C418 MP3 & THUNDER DSP
// =========================================================================

// Clear any stale Service Worker caches so updates apply immediately
if ('caches' in window) {
  caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
}

// --- 1. NATIVE HARDWARE AUDIO PLAYERS (LOCK-SCREEN SAFE OFF-SCREEN ANCHORS) ---
function applyLockScreenSafeAudioStyles(el) {
  if (!el) return;
  el.loop = true;
  el.playsInline = true;
  el.setAttribute('playsinline', 'true');
  el.setAttribute('webkit-playsinline', 'true');
  el.setAttribute('x-webkit-airplay', 'allow');
  el.preload = 'auto';
  el.style.position = 'fixed';
  el.style.top = '-9999px';
  el.style.left = '-9999px';
  el.style.width = '1px';
  el.style.height = '1px';
  el.style.opacity = '0.01';
  el.style.pointerEvents = 'none';
}

var rainPlayer = document.getElementById('rainPlayer')
  || document.getElementById('rainPlayerA')
  || document.getElementById('silentAudioAnchor');
if (!rainPlayer) {
  rainPlayer = document.createElement('audio');
  rainPlayer.id = 'rainPlayer';
  document.body.appendChild(rainPlayer);
}
applyLockScreenSafeAudioStyles(rainPlayer);

var c418Player = document.getElementById('c418Player');
if (!c418Player) {
  c418Player = document.createElement('audio');
  c418Player.id = 'c418Player';
  document.body.appendChild(c418Player);
}
applyLockScreenSafeAudioStyles(c418Player);

var alarmPlayer = document.getElementById('alarmPlayer');
if (!alarmPlayer) {
  alarmPlayer = document.createElement('audio');
  alarmPlayer.id = 'alarmPlayer';
  document.body.appendChild(alarmPlayer);
}
applyLockScreenSafeAudioStyles(alarmPlayer);

var thunderPlayer = document.getElementById('thunderPlayer');
if (!thunderPlayer) {
  thunderPlayer = document.createElement('audio');
  thunderPlayer.id = 'thunderPlayer';
  document.body.appendChild(thunderPlayer);
}
applyLockScreenSafeAudioStyles(thunderPlayer);
thunderPlayer.loop = false;

// --- 2. GLOBAL SHARED STATE & CONSTANTS ---
var currentRainBlob = null;
var currentRainBlobUrl = null;
var previousRainBlobUrl = null;
var currentAlarmBlob = null;
var currentAlarmBlobUrl = null;
var currentThunderBlobUrl = null;

var trackedRainBlobUrls = new Set();
var trackedThunderBlobUrls = new Set();

function cleanupStaleBlobUrls(urlSet, activeUrl) {
  urlSet.forEach(url => {
    if (url !== activeUrl) {
      urlSet.delete(url);
      setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch (e) {}
      }, 6000);
    }
  });
}

function canUseSetSinkId(audioEl) {
  return Boolean(
    audioEl &&
    typeof audioEl.setSinkId === 'function' &&
    'setSinkId' in HTMLMediaElement.prototype
  );
}

var isAudioUnlocked = false;
var pendingHiddenRebuild = false;

var SAMPLE_RATE = 24000;
var BLOCK_SECONDS = 20.0;
var CHAIN_BLOCKS = 6;

var STORAGE_KEYS = {
  ALARMS: 'gnr_alarms_v1',
  SETTINGS: 'gnr_settings_v1',
  SINK_ID: 'gnr_audio_sink_v1',
  THEME: 'gnr_theme',
  BG_URL: 'gnr_bg_url',
  BG_OPACITY: 'gnr_bg_opacity',
  FAV_GIFS: 'gnr_fav_gifs',
  THUNDER: 'gnr_thunder_mode',
  THUNDER_VOL: 'gnr_thunder_vol_v1',
  C418_MODE: 'gnr_c418_mode_v1',
  C418_VOL: 'gnr_c418_vol_v1'
};

var currentThunderMode = 'off';
var currentThunderVol = 80;
var currentC418Mode = 'sweden';
var currentC418Vol = 75;
var thunderAutoTimer = null;
var lightningFlashAlpha = 0;
var selectedAudioSinkId = 'default';

try {
  currentThunderMode = localStorage.getItem(STORAGE_KEYS.THUNDER) || 'off';
  const savedTVol = Number(localStorage.getItem(STORAGE_KEYS.THUNDER_VOL));
  if (!isNaN(savedTVol) && savedTVol >= 10 && savedTVol <= 100) currentThunderVol = savedTVol;

  currentC418Mode = localStorage.getItem(STORAGE_KEYS.C418_MODE) || 'sweden';
  const savedCVol = Number(localStorage.getItem(STORAGE_KEYS.C418_VOL));
  if (!isNaN(savedCVol) && savedCVol >= 10 && savedCVol <= 100) currentC418Vol = savedCVol;

  selectedAudioSinkId = localStorage.getItem(STORAGE_KEYS.SINK_ID) || 'default';
} catch (e) {}

window.currentC418Mode = currentC418Mode;
window.currentC418Vol = currentC418Vol;
window.currentThunderMode = currentThunderMode;
window.currentThunderVol = currentThunderVol;

var isPlaying = false;
var isDimmed = false;
var currentLocation = 'night';
var activeSurfaces = new Set(['none']);
var isNaturalCycle = false;
var weatherCycleTimer = null;
var currentPhaseIndex = 1;
var weatherEnvelopeScale = 1.0;
var isSwappingRainSource = false;
var isTransitioningWakeLock = false;

var isAlarmRinging = false;
var isMaxVolPreview = false;

// Primary DOM Cache
var powerBtn = document.getElementById('powerBtn');
var synthPanel = document.getElementById('synthPanel');
var masterSlider = document.getElementById('masterVol');
var bedSlider = document.getElementById('bedVol');
var toneSlider = document.getElementById('rainTone');
var foliageSlider = document.getElementById('foliageVol');
var distanceSlider = document.getElementById('distanceSlider');
var depthSlider = document.getElementById('depthVol');

// Injected CSS override: Guarantees sliders are fully touchable & draggable
(function injectSliderTouchFix() {
  if (document.getElementById('gnrSliderTouchFix')) return;
  const style = document.createElement('style');
  style.id = 'gnrSliderTouchFix';
  style.textContent = `
    input[type="range"] {
      pointer-events: auto !important;
      touch-action: pan-y !important;
      user-select: auto !important;
      -webkit-user-select: auto !important;
      cursor: pointer !important;
      position: relative;
      z-index: 10;
    }
    .control-group {
      pointer-events: auto !important;
      opacity: 1 !important;
    }
  `;
  document.head.appendChild(style);
})();

// =========================================================================
// 3. ACTUAL C418 MP3 AUDIO PIPELINE (LOCAL GITHUB FILES + STREAM FALLBACK)
// =========================================================================
var C418_LOCAL_SOURCES = {
  sweden:   './sweden.mp3',
  lullaby:  './lullaby.mp3',
  wethands: './wethands.mp3'
};

var C418_FALLBACK_SOURCES = {
  sweden:   'https://ia800504.us.archive.org/33/items/MinecraftVolumeAlpha/18%20Sweden.mp3',
  lullaby:  'https://ia800504.us.archive.org/33/items/MinecraftVolumeAlpha/03%20Subwoofer%20Lullaby.mp3',
  wethands: 'https://ia800504.us.archive.org/33/items/MinecraftVolumeAlpha/14%20Wet%20Hands.mp3'
};

var activeC418TrackKey = null;
var usingFallbackStream = {};

function getTargetC418Volume() {
  const activeMode = window.currentC418Mode || currentC418Mode;
  if (!activeMode || activeMode === 'off') return 0.0;
  const baseRainVol = getTargetRainVolume();
  const cVol = window.currentC418Vol ?? currentC418Vol ?? 75;
  const mixNorm = Math.max(0.05, Math.min(1.0, Number(cVol) / 100));
  return Math.min(1.0, Math.max(0.01, baseRainVol * mixNorm * 0.90));
}

async function syncC418PlayerState() {
  if (!c418Player) return;
  const activeMode = window.currentC418Mode || currentC418Mode;

  if (!isPlaying || !activeMode || activeMode === 'off') {
    if (!c418Player.paused) c418Player.pause();
    return;
  }

  const desiredSrc = usingFallbackStream[activeMode]
    ? C418_FALLBACK_SOURCES[activeMode]
    : C418_LOCAL_SOURCES[activeMode];

  if (!desiredSrc) return;

  if (activeC418TrackKey !== activeMode || !c418Player.src) {
    activeC418TrackKey = activeMode;
    c418Player.src = desiredSrc;
    c418Player.loop = true;
    c418Player.load();
  }

  if (selectedAudioSinkId && selectedAudioSinkId !== 'default' && canUseSetSinkId(c418Player)) {
    try { await c418Player.setSinkId(selectedAudioSinkId); } catch (e) {}
  }

  c418Player.volume = getTargetC418Volume();

  if (c418Player.paused) {
    const p = c418Player.play();
    if (p !== undefined) p.catch(() => {});
  }
}

c418Player.addEventListener('error', () => {
  const activeMode = window.currentC418Mode || currentC418Mode;
  if (activeMode && activeMode !== 'off' && !usingFallbackStream[activeMode]) {
    usingFallbackStream[activeMode] = true;
    activeC418TrackKey = null;
    if (isPlaying) syncC418PlayerState();
  }
});

c418Player.addEventListener('ended', () => {
  if (isPlaying && currentC418Mode !== 'off') {
    c418Player.currentTime = 0;
    const p = c418Player.play();
    if (p !== undefined) p.catch(() => {});
  }
});

function synthesizeC418AmbientIntoBuffers() {
  return;
}

// =========================================================================
// 4. PROCEDURAL RAIN SYNTHESIS & BUILT-IN REBUILD PIPELINE
// =========================================================================
function generateSeamlessRainWavBlob(params = {}) {
  const sr = SAMPLE_RATE;
  const numSamples = Math.floor(sr * BLOCK_SECONDS);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  masterSlider = masterSlider || document.getElementById('masterVol');
  bedSlider = bedSlider || document.getElementById('bedVol');
  toneSlider = toneSlider || document.getElementById('rainTone');
  foliageSlider = foliageSlider || document.getElementById('foliageVol');
  distanceSlider = distanceSlider || document.getElementById('distanceSlider');
  depthSlider = depthSlider || document.getElementById('depthVol');

  const locKey = params.location || currentLocation || 'night';
  const thunderMode = params.thunderMode || currentThunderMode || 'off';
  const bedNorm = Math.min(1.25, Math.max(0, (params.bed ?? (bedSlider ? Number(bedSlider.value) : 75)) / 100));
  const toneHz = Math.min(3200, Math.max(350, params.tone ?? (toneSlider ? Number(toneSlider.value) : 1150)));
  const foliageNorm = params.isNone ? 0 : Math.min(1.35, Math.max(0, (params.foliage ?? (foliageSlider ? Number(foliageSlider.value) : 75)) / 100));
  const distNorm = Math.min(1.0, Math.max(0, (params.distance ?? (distanceSlider ? Number(distanceSlider.value) : 55)) / 100));
  const depthNorm = Math.min(1.35, Math.max(0, (params.depth ?? (depthSlider ? Number(depthSlider.value) : 40)) / 100));

  const proximity = 1.0 - distNorm;
  const distAtten = 0.30 + (proximity * 0.85);
  const airDamp = 0.42 + (proximity * 0.68);
  const fadeSamples = Math.floor(sr * 1.5);
  const totalGen = numSamples + fadeSamples;

  let washLowpassMult = 1.0, washGainMult = 1.0, chamberFreq = 420, chamberGainMult = 0.08;
  let subDepthMult = 1.0, stereoCrossMix = 0.0, breezeDepth = 0.08, breezeSpeed = 1;

  if (locKey === 'night') {
    washLowpassMult = 1.25; washGainMult = 1.15; chamberFreq = 320; chamberGainMult = 0.05;
    subDepthMult = 1.35; stereoCrossMix = 0.0; breezeDepth = 0.14; breezeSpeed = 1;
  } else if (locKey === 'canopy') {
    washLowpassMult = 1.35; washGainMult = 0.82; chamberFreq = 680; chamberGainMult = 0.09;
    subDepthMult = 0.85; stereoCrossMix = 0.08; breezeDepth = 0.24; breezeSpeed = 3;
  } else if (locKey === 'window') {
    washLowpassMult = 0.52; washGainMult = 0.58; chamberFreq = 360; chamberGainMult = 0.16;
    subDepthMult = 0.95; stereoCrossMix = 0.28; breezeDepth = 0.05; breezeSpeed = 1;
  } else if (locKey === 'roof') {
    washLowpassMult = 0.68; washGainMult = 0.72; chamberFreq = 195; chamberGainMult = 0.26;
    subDepthMult = 1.45; stereoCrossMix = 0.22; breezeDepth = 0.09; breezeSpeed = 2;
  }

  let b0L = 0, b1L = 0, b2L = 0, b3L = 0, b4L = 0, b5L = 0, b6L = 0;
  let b0R = 0, b1R = 0, b2R = 0, b3R = 0, b4R = 0, b5R = 0, b6R = 0;
  let lp1L = 0, lp2L = 0, hpL = 0, subLpL = 0, midBodyL = 0;
  let lp1R = 0, lp2R = 0, hpR = 0, subLpR = 0, midBodyR = 0;

  const effectiveToneHz = Math.min(4800, Math.max(280, toneHz * washLowpassMult * (0.55 + 0.45 * proximity)));
  const toneAlpha = Math.min(0.82, Math.max(0.04, (2 * Math.PI * effectiveToneHz) / (sr + 2 * Math.PI * effectiveToneHz)));
  const hpFreq = params.bedHighpassFreq || 175;
  const hpAlpha = Math.min(0.45, Math.max(0.015, (2 * Math.PI * hpFreq) / (sr + 2 * Math.PI * hpFreq)));
  const dFreq = params.depthFreq || 140;
  const depthAlpha = Math.min(0.35, Math.max(0.008, (2 * Math.PI * dFreq) / (sr + 2 * Math.PI * dFreq)));
  const bodyAlpha = Math.min(0.5, (2 * Math.PI * chamberFreq) / (sr + 2 * Math.PI * chamberFreq));

  const washGain = bedNorm * 0.165 * washGainMult;
  const bodyGain = (bedNorm * 0.06 + depthNorm * 0.12) * chamberGainMult * 6.0;
  const subDepthGain = depthNorm * 0.25 * subDepthMult;
  const breathOmega1 = (2 * Math.PI * breezeSpeed) / numSamples;
  const breathOmega2 = (2 * Math.PI * (breezeSpeed + 1)) / numSamples;

  for (let i = 0; i < totalGen; i++) {
    const wL = Math.random() * 2 - 1;
    const wR = Math.random() * 2 - 1;
    const modL = 1.0 + breezeDepth * Math.sin(i * breathOmega1) + (breezeDepth * 0.5) * Math.cos(i * breathOmega2);
    const modR = 1.0 + breezeDepth * Math.cos(i * breathOmega1) + (breezeDepth * 0.5) * Math.sin(i * breathOmega2);

    b0L = 0.99886 * b0L + wL * 0.0555179; b1L = 0.99332 * b1L + wL * 0.0750759;
    b2L = 0.96900 * b2L + wL * 0.1538520; b3L = 0.86650 * b3L + wL * 0.3104856;
    b4L = 0.55000 * b4L + wL * 0.5329522; b5L = -0.7616 * b5L - wL * 0.0168980;
    const pinkL = (b0L + b1L + b2L + b3L + b4L + b5L + b6L + wL * 0.5362) * 0.38;
    b6L = wL * 0.115926;

    hpL += hpAlpha * (pinkL - hpL); lp1L += toneAlpha * ((pinkL - hpL) - lp1L);
    lp2L += toneAlpha * (lp1L - lp2L); midBodyL += bodyAlpha * (pinkL - midBodyL);
    subLpL += depthAlpha * (midBodyL - subLpL);
    const rawL = ((lp2L * washGain) + ((midBodyL - subLpL) * bodyGain)) * modL + (subLpL * subDepthGain);

    b0R = 0.99886 * b0R + wR * 0.0555179; b1R = 0.99332 * b1R + wR * 0.0750759;
    b2R = 0.96900 * b2R + wR * 0.1538520; b3R = 0.86650 * b3R + wR * 0.3104856;
    b4R = 0.55000 * b4R + wR * 0.5329522; b5R = -0.7616 * b5R - wR * 0.0168980;
    const pinkR = (b0R + b1R + b2R + b3R + b4R + b5R + b6R + wR * 0.5362) * 0.38;
    b6R = wR * 0.115926;

    hpR += hpAlpha * (pinkR - hpR); lp1R += toneAlpha * ((pinkR - hpR) - lp1R);
    lp2R += toneAlpha * (lp1R - lp2R); midBodyR += bodyAlpha * (pinkR - midBodyR);
    subLpR += depthAlpha * (midBodyR - subLpR);
    const rawR = ((lp2R * washGain) + ((midBodyR - subLpR) * bodyGain)) * modR + (subLpR * subDepthGain);

    const sampleL = rawL * (1 - stereoCrossMix) + rawR * stereoCrossMix;
    const sampleR = rawR * (1 - stereoCrossMix) + rawL * stereoCrossMix;

    if (i < numSamples) {
      chL[i] = sampleL; chR[i] = sampleR;
    } else {
      const fadeIdx = i - numSamples;
      const theta = (fadeIdx / fadeSamples) * (Math.PI / 2);
      chL[fadeIdx] = (chL[fadeIdx] * Math.sin(theta)) + (sampleL * Math.cos(theta));
      chR[fadeIdx] = (chR[fadeIdx] * Math.sin(theta)) + (sampleR * Math.cos(theta));
    }
  }

  // Droplet Grains
  if (foliageNorm > 0.01) {
    const numDrops = Math.floor(2200 * foliageNorm);
    const patterBase = locKey === 'window' ? 1450 : (locKey === 'roof' ? 680 : 950);
    for (let n = 0; n < numDrops; n++) {
      const startIdx = Math.floor(Math.random() * numSamples);
      const len = Math.floor(sr * (0.004 + Math.random() * 0.007));
      const pan = Math.random();
      const dropDepth = Math.pow(Math.random(), 1.4);
      const amp = (0.022 + 0.045 * dropDepth) * foliageNorm * distAtten;
      const startFreq = (patterBase * 0.6 + Math.random() * 850) * airDamp;
      const endFreq = startFreq * 0.52;
      let phase = 0, envDecay = 1.0;
      const decayStep = Math.exp(-3.1 / len);

      for (let j = 0; j < len; j++) {
        const idx = (startIdx + j) % numSamples;
        const prog = j / len;
        const win = Math.sin(prog * Math.PI) * envDecay;
        envDecay *= decayStep;
        const currFreq = startFreq + (endFreq - startFreq) * prog;
        phase += (2 * Math.PI * currFreq) / sr;
        const s = Math.sin(phase) * amp * win;
        chL[idx] += s * (1 - pan * 0.75);
        chR[idx] += s * (0.25 + pan * 0.75);
      }
    }
  }

  // Spatial Reverb
  let verbMix = 0.16, d1Sec = 0.033, d2Sec = 0.071, revAlpha = 0.25;
  const delay1 = Math.floor(sr * d1Sec);
  const delay2 = Math.floor(sr * d2Sec);
  let revLpL = 0, revLpR = 0;

  for (let i = 0; i < numSamples; i++) {
    const idx1 = (i - delay1 + numSamples) % numSamples;
    const idx2 = (i - delay2 + numSamples) % numSamples;
    const reflL = chR[idx1] * 0.65 + chL[idx2] * 0.35;
    const reflR = chL[idx1] * 0.65 + chR[idx2] * 0.35;
    revLpL += revAlpha * (reflL - revLpL);
    revLpR += revAlpha * (reflR - revLpR);
    chL[i] += revLpL * verbMix;
    chR[i] += revLpR * verbMix;
  }

  // Baked Thunder Check
  if (thunderMode !== 'off' && typeof synthesizePhysicalThunderIntoBuffers === 'function') {
    const eventsToBake = thunderMode === 'storm' ? 2 : 1;
    const thunderUserGain = (currentThunderVol / 100);
    for (let ev = 0; ev < eventsToBake; ev++) {
      const eventOffsetSec = (ev === 0 ? 3.8 : 14.2) + (Math.random() * 1.4);
      const startSampleOffset = Math.floor(eventOffsetSec * sr);
      synthesizePhysicalThunderIntoBuffers(
        chL, chR, sr, startSampleOffset,
        thunderMode, distNorm, depthNorm * 0.75 * thunderUserGain, true
      );
    }
  }

  // 16-bit PCM WAV Formatting
  const numChannels = 2, blockAlign = 4;
  const singleChunkByteSize = numSamples * blockAlign;
  const totalDataByteSize = singleChunkByteSize * CHAIN_BLOCKS;
  const headerBuffer = new ArrayBuffer(44);
  const view = new DataView(headerBuffer);
  function writeStr(offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }
  writeStr(0, 'RIFF'); view.setUint32(4, 36 + totalDataByteSize, true);
  writeStr(8, 'WAVE'); writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true); view.setUint32(24, sr, true);
  view.setUint32(28, sr * blockAlign, true); view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); writeStr(36, 'data');
  view.setUint32(40, totalDataByteSize, true);

  const pcmBuffer = new ArrayBuffer(singleChunkByteSize);
  const pcmView = new DataView(pcmBuffer);
  let offset = 0;
  const warmGain = 1.58;
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.tanh(chL[i] * warmGain) * 0.95;
    const sR = Math.tanh(chR[i] * warmGain) * 0.95;
    pcmView.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true); offset += 2;
    pcmView.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true); offset += 2;
  }

  const pcmBlob = new Blob([pcmBuffer]);
  const parts = [headerBuffer];
  for (let r = 0; r < CHAIN_BLOCKS; r++) parts.push(pcmBlob);
  return new Blob(parts, { type: 'audio/wav' });
}

function rebuildRainTrackNow(forcePlay = false) {
  try {
    isSwappingRainSource = true;
    previousRainBlobUrl = currentRainBlobUrl;
    currentRainBlob = generateSeamlessRainWavBlob({
      location: currentLocation,
      thunderMode: currentThunderMode,
      isNone: false
    });
    currentRainBlobUrl = URL.createObjectURL(currentRainBlob);
    trackedRainBlobUrls.add(currentRainBlobUrl);

    if (rainPlayer) {
      rainPlayer.src = currentRainBlobUrl;
      rainPlayer.volume = getTargetRainVolume();
      if (isPlaying || forcePlay) {
        const p = rainPlayer.play();
        if (p !== undefined) p.catch(() => {});
      }
    }
    cleanupStaleBlobUrls(trackedRainBlobUrls, currentRainBlobUrl);
  } catch (e) {
    console.error('Error rebuilding rain track:', e);
  } finally {
    isSwappingRainSource = false;
  }
}
window.rebuildRainTrackNow = rebuildRainTrackNow;

// --- 5. VOLUME CURVE WITH DUCKING ---
function getTargetRainVolume() {
  masterSlider = masterSlider || document.getElementById('masterVol');
  const masterVal = masterSlider ? Number(masterSlider.value) : 75;
  if (masterVal <= 0) return 0.0;
  const norm = Math.max(0.03, Math.min(1.0, masterVal / 100));
  const pleasantVol = Math.min(1.0, Math.pow(norm, 0.68) * weatherEnvelopeScale);
  if (isMaxVolPreview) return Math.max(0.22, pleasantVol * 0.22);
  if (isAlarmRinging) {
    const swellProgress = typeof getAlarmSwellProgress === 'function' ? getAlarmSwellProgress() : 0;
    const duck = Math.max(0.22, 1.0 - swellProgress * 0.78);
    return Math.max(0.22, pleasantVol * duck);
  }
  return Math.max(0.03, pleasantVol);
}

// --- 6. HARDENED AUDIO WATCHDOGS ---
function ensureRainPlaying() {
  if (!isPlaying || isSwappingRainSource || isTransitioningWakeLock) return;
  if (!rainPlayer.src || !currentRainBlobUrl) {
    rebuildRainTrackNow(true);
  } else {
    rainPlayer.volume = getTargetRainVolume();
    if (rainPlayer.paused || rainPlayer.ended) {
      const p = rainPlayer.play();
      if (p !== undefined) p.catch(() => {});
    }
  }
  syncC418PlayerState();
}

rainPlayer.addEventListener('play', () => { syncC418PlayerState(); });
rainPlayer.addEventListener('pause', () => {
  if (!isPlaying && c418Player && !c418Player.paused) c418Player.pause();
  if (isPlaying && !isSwappingRainSource && !isTransitioningWakeLock && document.visibilityState === 'visible') {
    setTimeout(ensureRainPlaying, 80);
  }
});
rainPlayer.addEventListener('volumechange', () => {
  if (c418Player && !c418Player.paused) c418Player.volume = getTargetC418Volume();
});
rainPlayer.addEventListener('ended', () => {
  if (isPlaying) {
    rainPlayer.currentTime = 0;
    const p = rainPlayer.play();
    if (p !== undefined) p.catch(() => {});
  }
});
rainPlayer.addEventListener('playing', () => {
  syncC418PlayerState();
  if (typeof setupMediaSession === 'function') setupMediaSession();
});
rainPlayer.addEventListener('timeupdate', () => {
  if (typeof updateClockAndCheckAlarms === 'function') updateClockAndCheckAlarms();
});

// =========================================================================
// 7. PHYSICAL N-WAVE THUNDER DSP
// =========================================================================
function synthesizePhysicalThunderIntoBuffers(chL, chR, sr, startSampleOffset, mode, distNorm, depthNorm, isCircular = false) {
  const totalLen = chL.length;
  const proximity = Math.max(0.05, Math.min(1.0, 1.0 - distNorm));
  const startPan = (Math.random() * 2 - 1) * 0.75;
  const endPan = Math.max(-0.88, Math.min(0.88, startPan + (Math.random() * 2 - 1) * 0.65));
  const maxDurationSec = mode === 'storm' ? 9.2 : 7.8;
  const durSamples = Math.min(isCircular ? totalLen : totalLen - startSampleOffset, Math.floor(sr * maxDurationSec));
  if (durSamples <= 0) return;

  const tL = new Float32Array(durSamples), tR = new Float32Array(durSamples);
  const strikeGainL = Math.cos((startPan + 1) * Math.PI / 4);
  const strikeGainR = Math.sin((startPan + 1) * Math.PI / 4);

  if (mode === 'storm' || (mode === 'rolling' && proximity > 0.45)) {
    const leaderDur = Math.floor(sr * (mode === 'storm' ? 0.055 : 0.032));
    const snapIntensity = mode === 'storm' ? (0.85 + 0.35 * proximity) : (0.32 * proximity);
    const nWaveOffset = leaderDur;
    const nWaveLen = Math.floor(sr * (mode === 'storm' ? 0.042 : 0.028));
    const tau = sr * (mode === 'storm' ? 0.0045 : 0.0075);
    let tearLp = 0;
    for (let i = 0; i < nWaveLen && (nWaveOffset + i) < durSamples; i++) {
      const u = (i - tau * 1.35) / tau;
      const bipolarN = -u * Math.exp(-0.5 * u * u);
      tearLp += 0.38 * ((Math.random() * 2 - 1) - tearLp);
      const env = Math.exp(-i / (nWaveLen * 0.42));
      const impulse = (bipolarN * 0.75 + tearLp * 0.65 * env) * snapIntensity * 1.35;
      tL[nWaveOffset + i] += impulse * strikeGainL;
      tR[nWaveOffset + i] += impulse * strikeGainR;
    }
  }

  const numSegments = mode === 'storm' ? 20 : 14;
  let cursorSec = mode === 'storm' ? 0.05 : 0.18;
  let brownL = 0, brownR = 0, svfLowL = 0, svfBandL = 0, svfLowR = 0, svfBandR = 0;

  for (let s = 0; s < numSegments; s++) {
    const normIdx = s / numSegments;
    const startCutoff = mode === 'storm' ? (1950 * Math.pow(0.18, normIdx) + 58) : (780 * Math.pow(0.24, normIdx) + 50);
    const fEnd = Math.max(32, startCutoff * 0.26);
    const fStart = startCutoff * (0.72 + 0.38 * proximity);
    const attackSamples = Math.max(8, Math.floor((0.02 + normIdx * 0.18) * sr));
    const decaySec = 0.28 + normIdx * 1.05;
    const segSamples = Math.floor((attackSamples / sr + decaySec * 2.5) * sr);
    const segStart = Math.floor(cursorSec * sr);
    const segAmp = Math.pow(1.0 - normIdx * 0.68, 1.3) * 0.85;
    const pan = Math.max(-0.9, Math.min(0.9, startPan + (endPan - startPan) * normIdx));
    const gainL = Math.cos((pan + 1) * Math.PI / 4);
    const gainR = Math.sin((pan + 1) * Math.PI / 4);
    const decayRate = Math.exp(-1 / (sr * decaySec * 0.44));
    let envDecay = 1.0, boomPhase = 0;

    for (let i = 0; i < segSamples; i++) {
      const idx = segStart + i;
      if (idx >= durSamples) break;
      const prog = i / segSamples;
      const currCutoff = fEnd + (fStart - fEnd) * Math.pow(1.0 - prog, 1.9);
      const f = Math.min(0.62, 2 * Math.sin((Math.PI * currCutoff) / sr));
      const wL = Math.random() * 2 - 1, wR = Math.random() * 2 - 1;
      brownL = (brownL + wL * 0.12) * 0.988;
      brownR = (brownR + wR * 0.12) * 0.988;

      svfLowL += f * svfBandL; svfBandL += f * (brownL - svfLowL - 0.68 * svfBandL);
      svfLowR += f * svfBandR; svfBandR += f * (brownR - svfLowR - 0.68 * svfBandR);

      const env = i < attackSamples ? 0.5 * (1.0 - Math.cos(Math.PI * (i / attackSamples))) : (envDecay *= decayRate);
      const instBoomFreq = 28 + (75 * (1.0 - normIdx * 0.35) - 28) * Math.exp(-prog * 4.2);
      boomPhase += (2 * Math.PI * instBoomFreq) / sr;
      const subBoom = Math.sin(boomPhase) * 0.32 * env * Math.exp(-prog * 2.1);

      tL[idx] += (svfLowL * 1.5 + subBoom) * segAmp * env * gainL;
      tR[idx] += (svfLowR * 1.5 + subBoom) * segAmp * env * gainR;
    }
    cursorSec += 0.09 + normIdx * 0.38;
    if (cursorSec > maxDurationSec - 1.4) break;
  }

  const masterScale = (mode === 'storm' ? 0.96 : 0.75) * (0.70 + depthNorm * 0.48);
  for (let i = 0; i < durSamples; i++) {
    const targetIdx = isCircular ? (startSampleOffset + i) % totalLen : (startSampleOffset + i);
    if (targetIdx < totalLen) {
      chL[targetIdx] += Math.tanh(tL[i] * 1.45) * masterScale;
      chR[targetIdx] += Math.tanh(tR[i] * 1.45) * masterScale;
    }
  }
}

function generateThunderStrikeWavBlob(mode = 'rolling') {
  const sr = SAMPLE_RATE;
  const dur = mode === 'storm' ? 9.4 : 8.5;
  const numSamples = Math.floor(sr * dur);
  const chL = new Float32Array(numSamples), chR = new Float32Array(numSamples);
  distanceSlider = distanceSlider || document.getElementById('distanceSlider');
  depthSlider = depthSlider || document.getElementById('depthVol');
  const distNorm = distanceSlider ? Number(distanceSlider.value) / 100 : 0.45;
  const depthNorm = depthSlider ? Number(depthSlider.value) / 100 : 0.65;
  synthesizePhysicalThunderIntoBuffers(chL, chR, sr, 0, mode, distNorm, depthNorm, false);

  const dataSize = numSamples * 4;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF'); view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE'); writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 2, true); view.setUint32(24, sr, true);
  view.setUint32(28, sr * 4, true); view.setUint16(32, 4, true);
  view.setUint16(34, 16, true); writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.max(-0.98, Math.min(0.98, chL[i]));
    const sR = Math.max(-0.98, Math.min(0.98, chR[i]));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true); offset += 2;
    view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true); offset += 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}

function triggerLightningFlash(intensity = 0.22, mode = 'rolling') {
  if (isDimmed || document.visibilityState !== 'visible') return;
  lightningFlashAlpha = intensity;
  if (mode === 'storm' || mode === 'rolling') {
    setTimeout(() => {
      if (!isDimmed && document.visibilityState === 'visible') {
        lightningFlashAlpha = Math.max(lightningFlashAlpha, intensity * 0.68);
      }
    }, 95);
  }
}

async function triggerThunderRumbleNow(manualStrike = false) {
  const modeToUse = currentThunderMode === 'off' ? 'rolling' : currentThunderMode;
  if (!manualStrike && (!isPlaying || currentThunderMode === 'off' || isAlarmRinging)) return;
  const wavBlob = generateThunderStrikeWavBlob(modeToUse);
  currentThunderBlobUrl = URL.createObjectURL(wavBlob);
  trackedThunderBlobUrls.add(currentThunderBlobUrl);
  cleanupStaleBlobUrls(trackedThunderBlobUrls, currentThunderBlobUrl);

  if (selectedAudioSinkId && selectedAudioSinkId !== 'default' && canUseSetSinkId(thunderPlayer)) {
    try { await thunderPlayer.setSinkId(selectedAudioSinkId); } catch (e) {}
  }
  thunderPlayer.src = currentThunderBlobUrl;
  const baseRainVol = getTargetRainVolume();
  const userThunderScale = Math.max(0.1, Math.min(1.0, currentThunderVol / 100));
  const modeMult = modeToUse === 'storm' ? 1.20 : (modeToUse === 'rolling' ? 0.95 : 0.72);
  thunderPlayer.volume = Math.min(1.0, Math.max(0.08, baseRainVol * modeMult * userThunderScale));

  if (!isDimmed && document.visibilityState === 'visible') {
    const flashInt = modeToUse === 'storm' ? 0.32 : (modeToUse === 'rolling' ? 0.16 : 0.07);
    triggerLightningFlash(flashInt * userThunderScale, modeToUse);
  }
  const p = thunderPlayer.play();
  if (p !== undefined) p.catch(() => {});
}

function scheduleNextThunder() {
  clearTimeout(thunderAutoTimer);
  if (currentThunderMode === 'off') return;
  const minMs = currentThunderMode === 'storm' ? 11000 : 20000;
  const nextDelay = minMs + Math.random() * 14000;
  thunderAutoTimer = setTimeout(() => {
    if (isPlaying && currentThunderMode !== 'off' && !isAlarmRinging && document.visibilityState === 'visible') {
      triggerThunderRumbleNow(false);
    }
    scheduleNextThunder();
  }, nextDelay);
}

// =========================================================================
// 8. UNIFIED SELF-CONTAINED SLIDER & CONTROL BINDER
// =========================================================================
var rainRebuildDebounceTimer = null;

function bindAllSlidersAndControls() {
  masterSlider = document.getElementById('masterVol');
  bedSlider = document.getElementById('bedVol');
  toneSlider = document.getElementById('rainTone');
  foliageSlider = document.getElementById('foliageVol');
  distanceSlider = document.getElementById('distanceSlider');
  depthSlider = document.getElementById('depthVol');

  const valMaster = document.getElementById('val-master');
  const valBed = document.getElementById('val-bed');
  const valTone = document.getElementById('val-tone');
  const valFoliage = document.getElementById('val-foliage');
  const valDistance = document.getElementById('val-distance');
  const valDepth = document.getElementById('val-depth');

  function scheduleRainRebuild() {
    clearTimeout(rainRebuildDebounceTimer);
    rainRebuildDebounceTimer = setTimeout(() => {
      if (isPlaying) {
        rebuildRainTrackNow(true);
      }
    }, 220);
  }

  // 1. Master Volume
  if (masterSlider && !masterSlider.dataset.gnrBound) {
    masterSlider.dataset.gnrBound = 'true';
    const updateMaster = () => {
      const val = masterSlider.value;
      if (valMaster) valMaster.textContent = `${val}%`;
      if (rainPlayer) rainPlayer.volume = getTargetRainVolume();
      if (c418Player && !c418Player.paused) c418Player.volume = getTargetC418Volume();
    };
    masterSlider.addEventListener('input', updateMaster);
    masterSlider.addEventListener('change', updateMaster);
    updateMaster();
  }

  // 2. Continuous Rain Wash (Bed)
  if (bedSlider && !bedSlider.dataset.gnrBound) {
    bedSlider.dataset.gnrBound = 'true';
    const updateBed = () => {
      if (valBed) valBed.textContent = `${bedSlider.value}%`;
      scheduleRainRebuild();
    };
    bedSlider.addEventListener('input', updateBed);
    bedSlider.addEventListener('change', updateBed);
    if (valBed) valBed.textContent = `${bedSlider.value}%`;
  }

  // 3. Surface Tone
  if (toneSlider && !toneSlider.dataset.gnrBound) {
    toneSlider.dataset.gnrBound = 'true';
    const updateTone = () => {
      if (valTone) valTone.textContent = `${toneSlider.value} Hz`;
      scheduleRainRebuild();
    };
    toneSlider.addEventListener('input', updateTone);
    toneSlider.addEventListener('change', updateTone);
    if (valTone) valTone.textContent = `${toneSlider.value} Hz`;
  }

  // 4. Surface Droplets & Patter
  if (foliageSlider && !foliageSlider.dataset.gnrBound) {
    foliageSlider.dataset.gnrBound = 'true';
    const updateFoliage = () => {
      if (valFoliage) valFoliage.textContent = `${foliageSlider.value}%`;
      scheduleRainRebuild();
    };
    foliageSlider.addEventListener('input', updateFoliage);
    foliageSlider.addEventListener('change', updateFoliage);
    if (valFoliage) valFoliage.textContent = `${foliageSlider.value}%`;
  }

  // 5. Environmental Distance
  if (distanceSlider && !distanceSlider.dataset.gnrBound) {
    distanceSlider.dataset.gnrBound = 'true';
    const updateDistance = () => {
      if (valDistance) valDistance.textContent = `${distanceSlider.value}%`;
      scheduleRainRebuild();
    };
    distanceSlider.addEventListener('input', updateDistance);
    distanceSlider.addEventListener('change', updateDistance);
    if (valDistance) valDistance.textContent = `${distanceSlider.value}%`;
  }

  // 6. Ground & Air Depth
  if (depthSlider && !depthSlider.dataset.gnrBound) {
    depthSlider.dataset.gnrBound = 'true';
    const updateDepth = () => {
      if (valDepth) valDepth.textContent = `${depthSlider.value}%`;
      scheduleRainRebuild();
    };
    depthSlider.addEventListener('input', updateDepth);
    depthSlider.addEventListener('change', updateDepth);
    if (valDepth) valDepth.textContent = `${depthSlider.value}%`;
  }

  // 7. C418 & Thunder Docks
  ensureC418MusicBarExists();
  ensureThunderBarExists();
  ensureAudioOutputBarExists();

  // 8. Bulletproof #powerBtn handler
  powerBtn = powerBtn || document.getElementById('powerBtn');
  if (powerBtn && !powerBtn.dataset.gnrMainBound) {
    powerBtn.dataset.gnrMainBound = 'true';
    powerBtn.addEventListener('click', () => {
      triggerHaptic([40]);
      if (isPlaying) {
        isPlaying = false;
        powerBtn.classList.remove('active');
        powerBtn.textContent = '▶ Start';
        if (rainPlayer) rainPlayer.pause();
        if (c418Player) c418Player.pause();
        if (thunderPlayer) thunderPlayer.pause();
      } else {
        isPlaying = true;
        powerBtn.classList.add('active');
        powerBtn.textContent = '⏸ Pause';
        ensureRainPlaying();
      }
    });
  }
}

function ensureC418MusicBarExists() {
  const trackTitles = {
    off: 'Rain Only',
    lullaby: 'C418 - Subwoofer Lullaby',
    sweden: 'C418 - Sweden',
    wethands: 'C418 - Wet Hands'
  };

  const bar = document.getElementById('c418ControlBar');
  const descEl = document.getElementById('c418ModeDesc');
  const volRowEl = document.getElementById('c418VolRow');
  const cVolSlider = document.getElementById('c418VolSlider');
  const cVolLabel = document.getElementById('val-c418-vol');

  function updateC418UI() {
    if (!bar) return;
    bar.querySelectorAll('[data-c418]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-c418') === currentC418Mode);
    });
    if (descEl) descEl.textContent = `(${trackTitles[currentC418Mode] || 'Rain Only'})`;
    if (volRowEl) volRowEl.classList.toggle('hidden-row', currentC418Mode === 'off');
    if (cVolSlider) cVolSlider.value = currentC418Vol;
    if (cVolLabel) cVolLabel.textContent = `${currentC418Vol}%`;
  }

  if (bar && !bar.dataset.c418Bound) {
    bar.dataset.c418Bound = 'true';
    bar.addEventListener('click', (e) => {
      const modeBtn = e.target.closest('[data-c418]');
      if (!modeBtn) return;
      triggerHaptic([35]);
      currentC418Mode = modeBtn.getAttribute('data-c418') || 'off';
      window.currentC418Mode = currentC418Mode;
      try { localStorage.setItem(STORAGE_KEYS.C418_MODE, currentC418Mode); } catch (err) {}
      updateC418UI();

      if (currentC418Mode !== 'off' && !isPlaying && powerBtn) {
        powerBtn.click();
      } else {
        syncC418PlayerState();
      }
    });
  }

  if (cVolSlider && !cVolSlider.dataset.c418Bound) {
    cVolSlider.dataset.c418Bound = 'true';
    const updateCVol = () => {
      currentC418Vol = Number(cVolSlider.value);
      window.currentC418Vol = currentC418Vol;
      if (cVolLabel) cVolLabel.textContent = `${currentC418Vol}%`;
      try { localStorage.setItem(STORAGE_KEYS.C418_VOL, String(currentC418Vol)); } catch (e) {}
      if (c418Player) c418Player.volume = getTargetC418Volume();
    };
    cVolSlider.addEventListener('input', updateCVol);
    cVolSlider.addEventListener('change', updateCVol);
  }

  updateC418UI();
}

function ensureThunderBarExists() {
  const modeDescriptions = {
    off: 'Silent Sky',
    distant: 'Horizon Roll',
    rolling: 'Cloud Rumble',
    storm: 'Close N-Wave'
  };

  const bar = document.getElementById('thunderControlBar');
  const descEl = document.getElementById('thunderModeDesc');
  const volRowEl = document.getElementById('thunderVolRow');
  const tVolSlider = document.getElementById('thunderVolSlider');
  const tVolLabel = document.getElementById('val-thunder-vol');

  function updateThunderUI() {
    if (!bar) return;
    bar.querySelectorAll('[data-thunder]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-thunder') === currentThunderMode);
    });
    if (descEl) descEl.textContent = `(${modeDescriptions[currentThunderMode] || 'Silent Sky'})`;
    if (volRowEl) volRowEl.classList.toggle('hidden-row', currentThunderMode === 'off');
    if (tVolSlider) tVolSlider.value = currentThunderVol;
    if (tVolLabel) tVolLabel.textContent = `${currentThunderVol}%`;
  }

  if (bar && !bar.dataset.thunderBound) {
    bar.dataset.thunderBound = 'true';
    bar.addEventListener('click', (e) => {
      const modeBtn = e.target.closest('[data-thunder]');
      if (modeBtn) {
        triggerHaptic([35]);
        currentThunderMode = modeBtn.getAttribute('data-thunder') || 'off';
        window.currentThunderMode = currentThunderMode;
        try { localStorage.setItem(STORAGE_KEYS.THUNDER, currentThunderMode); } catch (err) {}
        updateThunderUI();
        if (isPlaying) rebuildRainTrackNow(true);

        if (currentThunderMode !== 'off') {
          if (!isPlaying && powerBtn) powerBtn.click();
          triggerThunderRumbleNow(true);
          scheduleNextThunder();
        } else {
          clearTimeout(thunderAutoTimer);
          if (thunderPlayer) thunderPlayer.pause();
        }
        return;
      }
      if (e.target.closest('#manualThunderStrikeBtn')) {
        triggerHaptic([60, 40, 80]);
        if (!isPlaying && powerBtn) powerBtn.click();
        triggerThunderRumbleNow(true);
      }
    });
  }

  if (tVolSlider && !tVolSlider.dataset.thunderBound) {
    tVolSlider.dataset.thunderBound = 'true';
    const updateTVol = () => {
      currentThunderVol = Number(tVolSlider.value);
      window.currentThunderVol = currentThunderVol;
      if (tVolLabel) tVolLabel.textContent = `${currentThunderVol}%`;
      try { localStorage.setItem(STORAGE_KEYS.THUNDER_VOL, String(currentThunderVol)); } catch (e) {}
    };
    tVolSlider.addEventListener('input', updateTVol);
    tVolSlider.addEventListener('change', updateTVol);
  }

  updateThunderUI();
  if (currentThunderMode !== 'off') scheduleNextThunder();
}

function ensureAudioOutputBarExists() {
  synthPanel = synthPanel || document.getElementById('synthPanel');
  if (!synthPanel || document.getElementById('audioOutputBar')) return;
  const anchorEl = synthPanel.querySelector('.theme-bar') || synthPanel.querySelector('.header');
  const outBar = document.createElement('div');
  outBar.className = 'theme-bar';
  outBar.id = 'audioOutputBar';
  outBar.style.gridColumn = '1 / -1';
  outBar.innerHTML = `
    <span class="theme-label">🔊 Output</span>
    <div style="display:flex;gap:6px;flex:1;align-items:center;min-width:0;width:100%;">
      <select id="audioOutputSelect" style="flex:1;min-width:0;padding:4px 8px;font-size:0.66rem;">
        <option value="default">🎧 System Default Output</option>
      </select>
      <button type="button" id="scanAudioDevicesBtn" class="mini-btn">🔄 Scan</button>
    </div>
  `;
  if (anchorEl && anchorEl.nextSibling) {
    synthPanel.insertBefore(outBar, anchorEl.nextSibling);
  } else {
    synthPanel.prepend(outBar);
  }

  const selectEl = document.getElementById('audioOutputSelect');
  const scanBtn = document.getElementById('scanAudioDevicesBtn');

  async function applyAudioSink(sinkId) {
    selectedAudioSinkId = sinkId || 'default';
    try { localStorage.setItem(STORAGE_KEYS.SINK_ID, selectedAudioSinkId); } catch (e) {}
    const targetId = selectedAudioSinkId === 'default' ? '' : selectedAudioSinkId;
    if (canUseSetSinkId(rainPlayer)) { try { await rainPlayer.setSinkId(targetId); } catch (e) {} }
    if (canUseSetSinkId(alarmPlayer)) { try { await alarmPlayer.setSinkId(targetId); } catch (e) {} }
    if (canUseSetSinkId(thunderPlayer)) { try { await thunderPlayer.setSinkId(targetId); } catch (e) {} }
    if (canUseSetSinkId(c418Player)) { try { await c418Player.setSinkId(targetId); } catch (e) {} }
  }

  async function refreshAudioOutputs(requestPermission = false) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      if (requestPermission && navigator.mediaDevices.getUserMedia) {
        try {
          const s = await navigator.mediaDevices.getUserMedia({ audio: true });
          s.getTracks().forEach(t => t.stop());
        } catch (e) {}
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter(d => d.kind === 'audiooutput');
      if (!selectEl) return;
      selectEl.innerHTML = '';
      if (outputs.length === 0) {
        selectEl.innerHTML = `<option value="default">🎧 System Default Output</option>`;
        return;
      }
      outputs.forEach((dev, idx) => {
        const opt = document.createElement('option');
        opt.value = dev.deviceId || 'default';
        const cleanLabel = dev.label || `Audio Output #${idx + 1}`;
        opt.textContent = dev.deviceId === 'default' ? `🎧 ${cleanLabel}` : `🔊 ${cleanLabel}`;
        selectEl.appendChild(opt);
      });
      const hasSaved = outputs.some(d => d.deviceId === selectedAudioSinkId);
      selectEl.value = hasSaved ? selectedAudioSinkId : (outputs[0]?.deviceId || 'default');
      await applyAudioSink(selectEl.value);
    } catch (e) {}
  }

  if (selectEl) selectEl.addEventListener('change', () => { triggerHaptic([30]); applyAudioSink(selectEl.value); });
  if (scanBtn) scanBtn.addEventListener('click', () => { triggerHaptic([40]); refreshAudioOutputs(true); });
  refreshAudioOutputs(false);
}

// --- 9. BOOTSTRAP ATTACHMENT ---
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindAllSlidersAndControls);
} else {
  bindAllSlidersAndControls();
}
// =========================================================================
// 1. AUDIO-DPS.JS - SHARED STATE, RAIN WAV, EXACT C418 MP3 & THUNDER DSP
// =========================================================================

// Clear any stale Service Worker caches so updates apply immediately
if ('caches' in window) {
  caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
}

// --- 1. NATIVE HARDWARE AUDIO PLAYERS (LOCK-SCREEN SAFE OFF-SCREEN ANCHORS) ---
function applyLockScreenSafeAudioStyles(el) {
  el.loop = true;
  el.playsInline = true;
  el.setAttribute('playsinline', 'true');
  el.setAttribute('webkit-playsinline', 'true');
  el.setAttribute('x-webkit-airplay', 'allow');
  el.preload = 'auto';
  el.style.position = 'fixed';
  el.style.top = '-9999px';
  el.style.left = '-9999px';
  el.style.width = '1px';
  el.style.height = '1px';
  el.style.opacity = '0.01';
  el.style.pointerEvents = 'none';
}

var rainPlayer = document.getElementById('rainPlayer')
  || document.getElementById('rainPlayerA')
  || document.getElementById('silentAudioAnchor');
if (!rainPlayer) {
  rainPlayer = document.createElement('audio');
  rainPlayer.id = 'rainPlayer';
  document.body.appendChild(rainPlayer);
}
applyLockScreenSafeAudioStyles(rainPlayer);

var c418Player = document.getElementById('c418Player');
if (!c418Player) {
  c418Player = document.createElement('audio');
  c418Player.id = 'c418Player';
  document.body.appendChild(c418Player);
}
applyLockScreenSafeAudioStyles(c418Player);

var alarmPlayer = document.getElementById('alarmPlayer');
if (!alarmPlayer) {
  alarmPlayer = document.createElement('audio');
  alarmPlayer.id = 'alarmPlayer';
  document.body.appendChild(alarmPlayer);
}
applyLockScreenSafeAudioStyles(alarmPlayer);

var thunderPlayer = document.getElementById('thunderPlayer');
if (!thunderPlayer) {
  thunderPlayer = document.createElement('audio');
  thunderPlayer.id = 'thunderPlayer';
  document.body.appendChild(thunderPlayer);
}
applyLockScreenSafeAudioStyles(thunderPlayer);
thunderPlayer.loop = false;

// --- 2. GLOBAL SHARED STATE & CONSTANTS ---
var currentRainBlob = null;
var currentRainBlobUrl = null;
var previousRainBlobUrl = null;
var currentAlarmBlob = null;
var currentAlarmBlobUrl = null;
var currentThunderBlobUrl = null;

var trackedRainBlobUrls = new Set();
var trackedThunderBlobUrls = new Set();

function cleanupStaleBlobUrls(urlSet, activeUrl) {
  urlSet.forEach(url => {
    if (url !== activeUrl) {
      urlSet.delete(url);
      setTimeout(() => {
        try { URL.revokeObjectURL(url); } catch (e) {}
      }, 6000);
    }
  });
}

function canUseSetSinkId(audioEl) {
  return Boolean(
    audioEl &&
    typeof audioEl.setSinkId === 'function' &&
    'setSinkId' in HTMLMediaElement.prototype
  );
}

var isAudioUnlocked = false;
var pendingHiddenRebuild = false;

var SAMPLE_RATE = 24000;
var BLOCK_SECONDS = 20.0;
var CHAIN_BLOCKS = 6;

var STORAGE_KEYS = {
  ALARMS: 'gnr_alarms_v1',
  SETTINGS: 'gnr_settings_v1',
  SINK_ID: 'gnr_audio_sink_v1',
  THEME: 'gnr_theme',
  BG_URL: 'gnr_bg_url',
  BG_OPACITY: 'gnr_bg_opacity',
  FAV_GIFS: 'gnr_fav_gifs',
  THUNDER: 'gnr_thunder_mode',
  THUNDER_VOL: 'gnr_thunder_vol_v1',
  C418_MODE: 'gnr_c418_mode_v1',
  C418_VOL: 'gnr_c418_vol_v1'
};

var currentThunderMode = 'off';
var currentThunderVol = 80;
var currentC418Mode = 'sweden';
var currentC418Vol = 75;
var thunderAutoTimer = null;
var lightningFlashAlpha = 0;
var selectedAudioSinkId = 'default';

try {
  currentThunderMode = localStorage.getItem(STORAGE_KEYS.THUNDER) || 'off';
  const savedTVol = Number(localStorage.getItem(STORAGE_KEYS.THUNDER_VOL));
  if (!isNaN(savedTVol) && savedTVol >= 10 && savedTVol <= 100) currentThunderVol = savedTVol;

  currentC418Mode = localStorage.getItem(STORAGE_KEYS.C418_MODE) || 'sweden';
  const savedCVol = Number(localStorage.getItem(STORAGE_KEYS.C418_VOL));
  if (!isNaN(savedCVol) && savedCVol >= 10 && savedCVol <= 100) currentC418Vol = savedCVol;

  selectedAudioSinkId = localStorage.getItem(STORAGE_KEYS.SINK_ID) || 'default';
} catch (e) {}

window.currentC418Mode = currentC418Mode;
window.currentC418Vol = currentC418Vol;
window.currentThunderMode = currentThunderMode;
window.currentThunderVol = currentThunderVol;

var isPlaying = false;
var isDimmed = false;
var currentLocation = 'night';
var activeSurfaces = new Set(['none']);
var isNaturalCycle = false;
var weatherCycleTimer = null;
var currentPhaseIndex = 1;
var weatherEnvelopeScale = 1.0;
var isSwappingRainSource = false;
var isTransitioningWakeLock = false;

var isAlarmRinging = false;
var isMaxVolPreview = false;

var powerBtn = document.getElementById('powerBtn');
var synthPanel = document.getElementById('synthPanel');
var natureToggleBtn = document.getElementById('natureToggleBtn');
var statusDot = document.getElementById('statusDot');
var phaseLabel = document.getElementById('phaseLabel');
var dimModeBtn = document.getElementById('dimModeBtn');
var surfacesGridEl = document.getElementById('surfacesGrid');
var surfaceContextHintEl = document.getElementById('surfaceContextHint');
var dropletControlGroupEl = document.getElementById('dropletControlGroup');

var masterSlider = document.getElementById('masterVol');
var bedSlider = document.getElementById('bedVol');
var toneSlider = document.getElementById('rainTone');
var foliageSlider = document.getElementById('foliageVol');
var distanceSlider = document.getElementById('distanceSlider');
var depthSlider = document.getElementById('depthVol');

function triggerHaptic(pattern = [60]) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

// =========================================================================
// 3. ACTUAL C418 MP3 AUDIO PIPELINE (LOCAL GITHUB FILES + STREAM FALLBACK)
// =========================================================================

// Primary: Your local GitHub repository MP3 files
var C418_LOCAL_SOURCES = {
  sweden:   './sweden.mp3',
  lullaby:  './lullaby.mp3',
  wethands: './wethands.mp3'
};

// Automatic Backup: Direct Archive.org streams if local file returns 404
var C418_FALLBACK_SOURCES = {
  sweden:   'https://ia800504.us.archive.org/33/items/MinecraftVolumeAlpha/18%20Sweden.mp3',
  lullaby:  'https://ia800504.us.archive.org/33/items/MinecraftVolumeAlpha/03%20Subwoofer%20Lullaby.mp3',
  wethands: 'https://ia800504.us.archive.org/33/items/MinecraftVolumeAlpha/14%20Wet%20Hands.mp3'
};

var activeC418TrackKey = null;
var usingFallbackStream = {};

function getTargetC418Volume() {
  const activeMode = window.currentC418Mode || currentC418Mode;
  if (!activeMode || activeMode === 'off') return 0.0;
  const baseRainVol = getTargetRainVolume();
  const mixNorm = Math.max(0.05, Math.min(1.0, (window.currentC418Vol || currentC418Vol) / 100));
  return Math.min(1.0, Math.max(0.02, baseRainVol * mixNorm * 0.92));
}

async function syncC418PlayerState() {
  if (!c418Player) return;
  const activeMode = window.currentC418Mode || currentC418Mode;

  if (!isPlaying || !activeMode || activeMode === 'off') {
    if (!c418Player.paused) c418Player.pause();
    return;
  }

  const desiredSrc = usingFallbackStream[activeMode]
    ? C418_FALLBACK_SOURCES[activeMode]
    : C418_LOCAL_SOURCES[activeMode];

  if (!desiredSrc) return;

  if (activeC418TrackKey !== activeMode || !c418Player.src) {
    activeC418TrackKey = activeMode;
    c418Player.src = desiredSrc;
    c418Player.loop = true;
    c418Player.load();
  }

  if (selectedAudioSinkId && selectedAudioSinkId !== 'default' && canUseSetSinkId(c418Player)) {
    try { await c418Player.setSinkId(selectedAudioSinkId); } catch (e) {}
  }

  c418Player.volume = getTargetC418Volume();

  if (c418Player.paused) {
    const p = c418Player.play();
    if (p !== undefined) {
      p.catch(() => {});
    }
  }
}

// If './sweden.mp3' isn't found on GitHub yet, switch seamlessly to the backup stream
c418Player.addEventListener('error', () => {
  const activeMode = window.currentC418Mode || currentC418Mode;
  if (activeMode && activeMode !== 'off' && !usingFallbackStream[activeMode]) {
    usingFallbackStream[activeMode] = true;
    activeC418TrackKey = null;
    if (isPlaying) {
      syncC418PlayerState();
    }
  }
});

c418Player.addEventListener('ended', () => {
  if (isPlaying && currentC418Mode !== 'off') {
    c418Player.currentTime = 0;
    const p = c418Player.play();
    if (p !== undefined) p.catch(() => {});
  }
});

// Keep no-op function so external callers in app.js never throw ReferenceError
function synthesizeC418AmbientIntoBuffers() {
  return;
}

// =========================================================================
// 4. PROCEDURAL RAIN WAV GENERATOR
// =========================================================================
function generateSeamlessRainWavBlob(params = {}) {
  const sr = SAMPLE_RATE;
  const numSamples = Math.floor(sr * BLOCK_SECONDS);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const locKey = params.location || currentLocation || 'night';
  const thunderMode = params.thunderMode || currentThunderMode || 'off';
  const bedNorm = Math.min(1.25, Math.max(0, (params.bed ?? (bedSlider ? Number(bedSlider.value) : 75)) / 100));
  const toneHz = Math.min(3200, Math.max(400, params.tone || (toneSlider ? Number(toneSlider.value) : 1150)));
  const foliageNorm = params.isNone ? 0 : Math.min(1.35, Math.max(0, (params.foliage ?? (foliageSlider ? Number(foliageSlider.value) : 75)) / 100));
  const distNorm = Math.min(1.0, Math.max(0, (params.distance ?? (distanceSlider ? Number(distanceSlider.value) : 55)) / 100));
  const depthNorm = Math.min(1.35, Math.max(0, (params.depth ?? (depthSlider ? Number(depthSlider.value) : 40)) / 100));

  const proximity = 1.0 - distNorm;
  const distAtten = 0.30 + (proximity * 0.85);
  const airDamp = 0.42 + (proximity * 0.68);
  const fadeSamples = Math.floor(sr * 1.5);
  const totalGen = numSamples + fadeSamples;

  let washLowpassMult = 1.0, washGainMult = 1.0, chamberFreq = 420, chamberGainMult = 0.08;
  let subDepthMult = 1.0, stereoCrossMix = 0.0, breezeDepth = 0.08, breezeSpeed = 1;

  if (locKey === 'night') {
    washLowpassMult = 1.25; washGainMult = 1.15; chamberFreq = 320; chamberGainMult = 0.05;
    subDepthMult = 1.35; stereoCrossMix = 0.0; breezeDepth = 0.14; breezeSpeed = 1;
  } else if (locKey === 'canopy') {
    washLowpassMult = 1.35; washGainMult = 0.82; chamberFreq = 680; chamberGainMult = 0.09;
    subDepthMult = 0.85; stereoCrossMix = 0.08; breezeDepth = 0.24; breezeSpeed = 3;
  } else if (locKey === 'window') {
    washLowpassMult = 0.52; washGainMult = 0.58; chamberFreq = 360; chamberGainMult = 0.16;
    subDepthMult = 0.95; stereoCrossMix = 0.28; breezeDepth = 0.05; breezeSpeed = 1;
  } else if (locKey === 'roof') {
    washLowpassMult = 0.68; washGainMult = 0.72; chamberFreq = 195; chamberGainMult = 0.26;
    subDepthMult = 1.45; stereoCrossMix = 0.22; breezeDepth = 0.09; breezeSpeed = 2;
  }

  let b0L = 0, b1L = 0, b2L = 0, b3L = 0, b4L = 0, b5L = 0, b6L = 0;
  let b0R = 0, b1R = 0, b2R = 0, b3R = 0, b4R = 0, b5R = 0, b6R = 0;
  let lp1L = 0, lp2L = 0, hpL = 0, subLpL = 0, midBodyL = 0;
  let lp1R = 0, lp2R = 0, hpR = 0, subLpR = 0, midBodyR = 0;

  const effectiveToneHz = Math.min(4800, Math.max(280, toneHz * washLowpassMult * (0.55 + 0.45 * proximity)));
  const toneAlpha = Math.min(0.82, Math.max(0.04, (2 * Math.PI * effectiveToneHz) / (sr + 2 * Math.PI * effectiveToneHz)));
  const hpFreq = params.bedHighpassFreq || 175;
  const hpAlpha = Math.min(0.45, Math.max(0.015, (2 * Math.PI * hpFreq) / (sr + 2 * Math.PI * hpFreq)));
  const dFreq = params.depthFreq || 140;
  const depthAlpha = Math.min(0.35, Math.max(0.008, (2 * Math.PI * dFreq) / (sr + 2 * Math.PI * dFreq)));
  const bodyAlpha = Math.min(0.5, (2 * Math.PI * chamberFreq) / (sr + 2 * Math.PI * chamberFreq));

  const washGain = bedNorm * 0.165 * washGainMult;
  const bodyGain = (bedNorm * 0.06 + depthNorm * 0.12) * chamberGainMult * 6.0;
  const subDepthGain = depthNorm * 0.25 * subDepthMult;
  const breathOmega1 = (2 * Math.PI * breezeSpeed) / numSamples;
  const breathOmega2 = (2 * Math.PI * (breezeSpeed + 1)) / numSamples;

  for (let i = 0; i < totalGen; i++) {
    const wL = Math.random() * 2 - 1;
    const wR = Math.random() * 2 - 1;
    const modL = 1.0 + breezeDepth * Math.sin(i * breathOmega1) + (breezeDepth * 0.5) * Math.cos(i * breathOmega2);
    const modR = 1.0 + breezeDepth * Math.cos(i * breathOmega1) + (breezeDepth * 0.5) * Math.sin(i * breathOmega2);

    b0L = 0.99886 * b0L + wL * 0.0555179; b1L = 0.99332 * b1L + wL * 0.0750759;
    b2L = 0.96900 * b2L + wL * 0.1538520; b3L = 0.86650 * b3L + wL * 0.3104856;
    b4L = 0.55000 * b4L + wL * 0.5329522; b5L = -0.7616 * b5L - wL * 0.0168980;
    const pinkL = (b0L + b1L + b2L + b3L + b4L + b5L + b6L + wL * 0.5362) * 0.38;
    b6L = wL * 0.115926;

    hpL += hpAlpha * (pinkL - hpL); lp1L += toneAlpha * ((pinkL - hpL) - lp1L);
    lp2L += toneAlpha * (lp1L - lp2L); midBodyL += bodyAlpha * (pinkL - midBodyL);
    subLpL += depthAlpha * (midBodyL - subLpL);
    const rawL = ((lp2L * washGain) + ((midBodyL - subLpL) * bodyGain)) * modL + (subLpL * subDepthGain);

    b0R = 0.99886 * b0R + wR * 0.0555179; b1R = 0.99332 * b1R + wR * 0.0750759;
    b2R = 0.96900 * b2R + wR * 0.1538520; b3R = 0.86650 * b3R + wR * 0.3104856;
    b4R = 0.55000 * b4R + wR * 0.5329522; b5R = -0.7616 * b5R - wR * 0.0168980;
    const pinkR = (b0R + b1R + b2R + b3R + b4R + b5R + b6R + wR * 0.5362) * 0.38;
    b6R = wR * 0.115926;

    hpR += hpAlpha * (pinkR - hpR); lp1R += toneAlpha * ((pinkR - hpR) - lp1R);
    lp2R += toneAlpha * (lp1R - lp2R); midBodyR += bodyAlpha * (pinkR - midBodyR);
    subLpR += depthAlpha * (midBodyR - subLpR);
    const rawR = ((lp2R * washGain) + ((midBodyR - subLpR) * bodyGain)) * modR + (subLpR * subDepthGain);

    const sampleL = rawL * (1 - stereoCrossMix) + rawR * stereoCrossMix;
    const sampleR = rawR * (1 - stereoCrossMix) + rawL * stereoCrossMix;

    if (i < numSamples) {
      chL[i] = sampleL; chR[i] = sampleR;
    } else {
      const fadeIdx = i - numSamples;
      const theta = (fadeIdx / fadeSamples) * (Math.PI / 2);
      chL[fadeIdx] = (chL[fadeIdx] * Math.sin(theta)) + (sampleL * Math.cos(theta));
      chR[fadeIdx] = (chR[fadeIdx] * Math.sin(theta)) + (sampleR * Math.cos(theta));
    }
  }

  let verbMix = 0.16, d1Sec = 0.033, d2Sec = 0.071, revAlpha = 0.25;
  const delay1 = Math.floor(sr * d1Sec);
  const delay2 = Math.floor(sr * d2Sec);
  let revLpL = 0, revLpR = 0;

  for (let i = 0; i < numSamples; i++) {
    const idx1 = (i - delay1 + numSamples) % numSamples;
    const idx2 = (i - delay2 + numSamples) % numSamples;
    const reflL = chR[idx1] * 0.65 + chL[idx2] * 0.35;
    const reflR = chL[idx1] * 0.65 + chR[idx2] * 0.35;
    revLpL += revAlpha * (reflL - revLpL);
    revLpR += revAlpha * (reflR - revLpR);
    chL[i] += revLpL * verbMix;
    chR[i] += revLpR * verbMix;
  }

  if (thunderMode !== 'off' && typeof synthesizePhysicalThunderIntoBuffers === 'function') {
    const eventsToBake = thunderMode === 'storm' ? 2 : 1;
    const thunderUserGain = (currentThunderVol / 100);
    for (let ev = 0; ev < eventsToBake; ev++) {
      const eventOffsetSec = (ev === 0 ? 3.8 : 14.2) + (Math.random() * 1.4);
      const startSampleOffset = Math.floor(eventOffsetSec * sr);
      synthesizePhysicalThunderIntoBuffers(
        chL, chR, sr, startSampleOffset,
        thunderMode, distNorm, depthNorm * 0.75 * thunderUserGain, true
      );
    }
  }

  const numChannels = 2, blockAlign = 4;
  const singleChunkByteSize = numSamples * blockAlign;
  const totalDataByteSize = singleChunkByteSize * CHAIN_BLOCKS;
  const headerBuffer = new ArrayBuffer(44);
  const view = new DataView(headerBuffer);
  function writeStr(offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }
  writeStr(0, 'RIFF'); view.setUint32(4, 36 + totalDataByteSize, true);
  writeStr(8, 'WAVE'); writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true); view.setUint32(24, sr, true);
  view.setUint32(28, sr * blockAlign, true); view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); writeStr(36, 'data');
  view.setUint32(40, totalDataByteSize, true);

  const pcmBuffer = new ArrayBuffer(singleChunkByteSize);
  const pcmView = new DataView(pcmBuffer);
  let offset = 0;
  const warmGain = 1.58;
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.tanh(chL[i] * warmGain) * 0.95;
    const sR = Math.tanh(chR[i] * warmGain) * 0.95;
    pcmView.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true); offset += 2;
    pcmView.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true); offset += 2;
  }

  const pcmBlob = new Blob([pcmBuffer]);
  const parts = [headerBuffer];
  for (let r = 0; r < CHAIN_BLOCKS; r++) parts.push(pcmBlob);
  return new Blob(parts, { type: 'audio/wav' });
}

// --- 5. VOLUME CURVE WITH DUCKING ---
function getTargetRainVolume() {
  const masterVal = masterSlider ? Number(masterSlider.value) : 75;
  if (masterVal <= 0) return 0.0;
  const norm = Math.max(0.03, Math.min(1.0, masterVal / 100));
  const pleasantVol = Math.min(1.0, Math.pow(norm, 0.68) * weatherEnvelopeScale);
  if (isMaxVolPreview) return Math.max(0.22, pleasantVol * 0.22);
  if (isAlarmRinging) {
    const swellProgress = typeof getAlarmSwellProgress === 'function' ? getAlarmSwellProgress() : 0;
    const duck = Math.max(0.22, 1.0 - swellProgress * 0.78);
    return Math.max(0.22, pleasantVol * duck);
  }
  return Math.max(0.03, pleasantVol);
}

// --- 6. HARDENED AUDIO WATCHDOGS & STANDALONE FALLBACK STARTER ---
function ensureRainPlaying() {
  if (!isPlaying || isSwappingRainSource || isTransitioningWakeLock) return;
  if (!rainPlayer.src) {
    if (!currentRainBlobUrl) {
      currentRainBlob = generateSeamlessRainWavBlob({});
      currentRainBlobUrl = URL.createObjectURL(currentRainBlob);
    }
    rainPlayer.src = currentRainBlobUrl;
  }
  rainPlayer.volume = getTargetRainVolume();
  if (rainPlayer.paused || rainPlayer.ended) {
    const p = rainPlayer.play();
    if (p !== undefined) p.catch(() => {});
  }
  syncC418PlayerState();
}

rainPlayer.addEventListener('play', () => { syncC418PlayerState(); });
rainPlayer.addEventListener('pause', () => {
  if (!isPlaying && c418Player && !c418Player.paused) c418Player.pause();
  if (isPlaying && !isSwappingRainSource && !isTransitioningWakeLock && document.visibilityState === 'visible') {
    setTimeout(ensureRainPlaying, 80);
  }
});
rainPlayer.addEventListener('volumechange', () => {
  if (c418Player && !c418Player.paused) c418Player.volume = getTargetC418Volume();
});
rainPlayer.addEventListener('ended', () => {
  if (isPlaying) {
    rainPlayer.currentTime = 0;
    const p = rainPlayer.play();
    if (p !== undefined) p.catch(() => {});
  }
});
rainPlayer.addEventListener('playing', () => {
  if (currentRainBlobUrl) trackedRainBlobUrls.add(currentRainBlobUrl);
  if (previousRainBlobUrl && previousRainBlobUrl !== currentRainBlobUrl) {
    trackedRainBlobUrls.add(previousRainBlobUrl);
    previousRainBlobUrl = null;
  }
  cleanupStaleBlobUrls(trackedRainBlobUrls, currentRainBlobUrl);
  syncC418PlayerState();
  if (typeof setupMediaSession === 'function') setupMediaSession();
});
rainPlayer.addEventListener('timeupdate', () => {
  if (typeof updateClockAndCheckAlarms === 'function') updateClockAndCheckAlarms();
});

// =========================================================================
// 7. PHYSICAL N-WAVE THUNDER DSP
// =========================================================================
function synthesizePhysicalThunderIntoBuffers(chL, chR, sr, startSampleOffset, mode, distNorm, depthNorm, isCircular = false) {
  const totalLen = chL.length;
  const proximity = Math.max(0.05, Math.min(1.0, 1.0 - distNorm));
  const startPan = (Math.random() * 2 - 1) * 0.75;
  const endPan = Math.max(-0.88, Math.min(0.88, startPan + (Math.random() * 2 - 1) * 0.65));
  const maxDurationSec = mode === 'storm' ? 9.2 : (mode === 'rolling' ? 8.6 : 7.8);
  const durSamples = Math.min(isCircular ? totalLen : totalLen - startSampleOffset, Math.floor(sr * maxDurationSec));
  if (durSamples <= 0) return;

  const tL = new Float32Array(durSamples), tR = new Float32Array(durSamples);
  const strikeGainL = Math.cos((startPan + 1) * Math.PI / 4);
  const strikeGainR = Math.sin((startPan + 1) * Math.PI / 4);

  if (mode === 'storm' || (mode === 'rolling' && proximity > 0.45)) {
    const leaderDur = Math.floor(sr * (mode === 'storm' ? 0.055 : 0.032));
    const snapIntensity = mode === 'storm' ? (0.85 + 0.35 * proximity) : (0.32 * proximity);
    const nWaveOffset = leaderDur;
    const nWaveLen = Math.floor(sr * (mode === 'storm' ? 0.042 : 0.028));
    const tau = sr * (mode === 'storm' ? 0.0045 : 0.0075);
    let tearLp = 0;
    for (let i = 0; i < nWaveLen && (nWaveOffset + i) < durSamples; i++) {
      const u = (i - tau * 1.35) / tau;
      const bipolarN = -u * Math.exp(-0.5 * u * u);
      tearLp += 0.38 * ((Math.random() * 2 - 1) - tearLp);
      const env = Math.exp(-i / (nWaveLen * 0.42));
      const impulse = (bipolarN * 0.75 + tearLp * 0.65 * env) * snapIntensity * 1.35;
      tL[nWaveOffset + i] += impulse * strikeGainL;
      tR[nWaveOffset + i] += impulse * strikeGainR;
    }
  }

  const numSegments = mode === 'storm' ? 20 : 14;
  let cursorSec = mode === 'storm' ? 0.05 : 0.18;
  let brownL = 0, brownR = 0, svfLowL = 0, svfBandL = 0, svfLowR = 0, svfBandR = 0;

  for (let s = 0; s < numSegments; s++) {
    const normIdx = s / numSegments;
    const startCutoff = mode === 'storm' ? (1950 * Math.pow(0.18, normIdx) + 58) : (780 * Math.pow(0.24, normIdx) + 50);
    const fEnd = Math.max(32, startCutoff * 0.26);
    const fStart = startCutoff * (0.72 + 0.38 * proximity);
    const attackSamples = Math.max(8, Math.floor((0.02 + normIdx * 0.18) * sr));
    const decaySec = 0.28 + normIdx * 1.05;
    const segSamples = Math.floor((attackSamples / sr + decaySec * 2.5) * sr);
    const segStart = Math.floor(cursorSec * sr);
    const segAmp = Math.pow(1.0 - normIdx * 0.68, 1.3) * 0.85;
    const pan = Math.max(-0.9, Math.min(0.9, startPan + (endPan - startPan) * normIdx));
    const gainL = Math.cos((pan + 1) * Math.PI / 4);
    const gainR = Math.sin((pan + 1) * Math.PI / 4);
    const decayRate = Math.exp(-1 / (sr * decaySec * 0.44));
    let envDecay = 1.0, boomPhase = 0;

    for (let i = 0; i < segSamples; i++) {
      const idx = segStart + i;
      if (idx >= durSamples) break;
      const prog = i / segSamples;
      const currCutoff = fEnd + (fStart - fEnd) * Math.pow(1.0 - prog, 1.9);
      const f = Math.min(0.62, 2 * Math.sin((Math.PI * currCutoff) / sr));
      const wL = Math.random() * 2 - 1, wR = Math.random() * 2 - 1;
      brownL = (brownL + wL * 0.12) * 0.988;
      brownR = (brownR + wR * 0.12) * 0.988;

      svfLowL += f * svfBandL; svfBandL += f * (brownL - svfLowL - 0.68 * svfBandL);
      svfLowR += f * svfBandR; svfBandR += f * (brownR - svfLowR - 0.68 * svfBandR);

      const env = i < attackSamples ? 0.5 * (1.0 - Math.cos(Math.PI * (i / attackSamples))) : (envDecay *= decayRate);
      const instBoomFreq = 28 + (75 * (1.0 - normIdx * 0.35) - 28) * Math.exp(-prog * 4.2);
      boomPhase += (2 * Math.PI * instBoomFreq) / sr;
      const subBoom = Math.sin(boomPhase) * 0.32 * env * Math.exp(-prog * 2.1);

      tL[idx] += (svfLowL * 1.5 + subBoom) * segAmp * env * gainL;
      tR[idx] += (svfLowR * 1.5 + subBoom) * segAmp * env * gainR;
    }
    cursorSec += 0.09 + normIdx * 0.38;
    if (cursorSec > maxDurationSec - 1.4) break;
  }

  const masterScale = (mode === 'storm' ? 0.96 : 0.75) * (0.70 + depthNorm * 0.48);
  for (let i = 0; i < durSamples; i++) {
    const targetIdx = isCircular ? (startSampleOffset + i) % totalLen : (startSampleOffset + i);
    if (targetIdx < totalLen) {
      chL[targetIdx] += Math.tanh(tL[i] * 1.45) * masterScale;
      chR[targetIdx] += Math.tanh(tR[i] * 1.45) * masterScale;
    }
  }
}

function generateThunderStrikeWavBlob(mode = 'rolling') {
  const sr = SAMPLE_RATE;
  const dur = mode === 'storm' ? 9.4 : 8.5;
  const numSamples = Math.floor(sr * dur);
  const chL = new Float32Array(numSamples), chR = new Float32Array(numSamples);
  const distNorm = distanceSlider ? Number(distanceSlider.value) / 100 : 0.45;
  const depthNorm = depthSlider ? Number(depthSlider.value) / 100 : 0.65;
  synthesizePhysicalThunderIntoBuffers(chL, chR, sr, 0, mode, distNorm, depthNorm, false);

  const dataSize = numSamples * 4;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF'); view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE'); writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 2, true); view.setUint32(24, sr, true);
  view.setUint32(28, sr * 4, true); view.setUint16(32, 4, true);
  view.setUint16(34, 16, true); writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.max(-0.98, Math.min(0.98, chL[i]));
    const sR = Math.max(-0.98, Math.min(0.98, chR[i]));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true); offset += 2;
    view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true); offset += 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}

function triggerLightningFlash(intensity = 0.22, mode = 'rolling') {
  if (isDimmed || document.visibilityState !== 'visible') return;
  lightningFlashAlpha = intensity;
  if (mode === 'storm' || mode === 'rolling') {
    setTimeout(() => {
      if (!isDimmed && document.visibilityState === 'visible') {
        lightningFlashAlpha = Math.max(lightningFlashAlpha, intensity * 0.68);
      }
    }, 95);
  }
}

async function triggerThunderRumbleNow(manualStrike = false) {
  const modeToUse = currentThunderMode === 'off' ? 'rolling' : currentThunderMode;
  if (!manualStrike && (!isPlaying || currentThunderMode === 'off' || isAlarmRinging)) return;
  const wavBlob = generateThunderStrikeWavBlob(modeToUse);
  currentThunderBlobUrl = URL.createObjectURL(wavBlob);
  trackedThunderBlobUrls.add(currentThunderBlobUrl);
  cleanupStaleBlobUrls(trackedThunderBlobUrls, currentThunderBlobUrl);

  if (selectedAudioSinkId && selectedAudioSinkId !== 'default' && canUseSetSinkId(thunderPlayer)) {
    try { await thunderPlayer.setSinkId(selectedAudioSinkId); } catch (e) {}
  }
  thunderPlayer.src = currentThunderBlobUrl;
  const baseRainVol = getTargetRainVolume();
  const userThunderScale = Math.max(0.1, Math.min(1.0, currentThunderVol / 100));
  const modeMult = modeToUse === 'storm' ? 1.20 : (modeToUse === 'rolling' ? 0.95 : 0.72);
  thunderPlayer.volume = Math.min(1.0, Math.max(0.08, baseRainVol * modeMult * userThunderScale));

  if (!isDimmed && document.visibilityState === 'visible') {
    const flashInt = modeToUse === 'storm' ? 0.32 : (modeToUse === 'rolling' ? 0.16 : 0.07);
    triggerLightningFlash(flashInt * userThunderScale, modeToUse);
  }
  const p = thunderPlayer.play();
  if (p !== undefined) p.catch(() => {});
}

function scheduleNextThunder() {
  clearTimeout(thunderAutoTimer);
  if (currentThunderMode === 'off') return;
  const minMs = currentThunderMode === 'storm' ? 11000 : 20000;
  const nextDelay = minMs + Math.random() * 14000;
  thunderAutoTimer = setTimeout(() => {
    if (isPlaying && currentThunderMode !== 'off' && !isAlarmRinging && document.visibilityState === 'visible') {
      triggerThunderRumbleNow(false);
    }
    scheduleNextThunder();
  }, nextDelay);
}

// =========================================================================
// 8. C418 MUSIC DOCK, THUNDER DOCK & GUARANTEED PLAYBACK TRIGGER
// =========================================================================
function ensureC418MusicBarExists() {
  synthPanel = synthPanel || document.getElementById('synthPanel');
  if (!synthPanel) return;

  const trackTitles = {
    off: 'Rain Only',
    lullaby: 'C418 - Subwoofer Lullaby',
    sweden: 'C418 - Sweden',
    wethands: 'C418 - Wet Hands'
  };

  let bar = document.getElementById('c418ControlBar');
  const descEl = document.getElementById('c418ModeDesc');
  const volRowEl = document.getElementById('c418VolRow');
  const cVolSlider = document.getElementById('c418VolSlider');
  const cVolLabel = document.getElementById('val-c418-vol');

  function updateC418UI() {
    if (!bar) return;
    bar.querySelectorAll('[data-c418]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-c418') === currentC418Mode);
    });
    if (descEl) descEl.textContent = `(${trackTitles[currentC418Mode] || 'Rain Only'})`;
    if (volRowEl) volRowEl.classList.toggle('hidden-row', currentC418Mode === 'off');
    if (cVolSlider) cVolSlider.value = currentC418Vol;
    if (cVolLabel) cVolLabel.textContent = `${currentC418Vol}%`;
  }

  if (bar && !bar.dataset.c418Bound) {
    bar.dataset.c418Bound = 'true';
    bar.addEventListener('click', (e) => {
      const modeBtn = e.target.closest('[data-c418]');
      if (!modeBtn) return;
      triggerHaptic([35]);
      currentC418Mode = modeBtn.getAttribute('data-c418') || 'off';
      window.currentC418Mode = currentC418Mode;
      try { localStorage.setItem(STORAGE_KEYS.C418_MODE, currentC418Mode); } catch (err) {}
      updateC418UI();

      // If not playing yet, start playback right on this user gesture!
      if (currentC418Mode !== 'off' && !isPlaying) {
        if (powerBtn) {
          powerBtn.click();
        }
        // Fallback if app.js didn't toggle isPlaying
        if (!isPlaying) {
          isPlaying = true;
          if (powerBtn) {
            powerBtn.classList.add('active');
            powerBtn.textContent = '⏸ Pause';
          }
          ensureRainPlaying();
        }
      }
      syncC418PlayerState();
    });
  }

  if (cVolSlider && !cVolSlider.dataset.c418Bound) {
    cVolSlider.dataset.c418Bound = 'true';
    cVolSlider.addEventListener('input', () => {
      currentC418Vol = Number(cVolSlider.value);
      window.currentC418Vol = currentC418Vol;
      if (cVolLabel) cVolLabel.textContent = `${currentC418Vol}%`;
      try { localStorage.setItem(STORAGE_KEYS.C418_VOL, String(currentC418Vol)); } catch (e) {}
      if (c418Player) c418Player.volume = getTargetC418Volume();
    });
  }

  updateC418UI();
}

function ensureThunderBarExists() {
  ensureC418MusicBarExists();
  synthPanel = synthPanel || document.getElementById('synthPanel');
  if (!synthPanel) return;

  const modeDescriptions = {
    off: 'Silent Sky',
    distant: 'Horizon Roll',
    rolling: 'Cloud Rumble',
    storm: 'Close N-Wave'
  };

  let bar = document.getElementById('thunderControlBar');
  const descEl = document.getElementById('thunderModeDesc');
  const volRowEl = document.getElementById('thunderVolRow');
  const tVolSlider = document.getElementById('thunderVolSlider');
  const tVolLabel = document.getElementById('val-thunder-vol');

  function updateThunderUI() {
    if (!bar) return;
    bar.querySelectorAll('[data-thunder]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-thunder') === currentThunderMode);
    });
    if (descEl) descEl.textContent = `(${modeDescriptions[currentThunderMode] || 'Silent Sky'})`;
    if (volRowEl) volRowEl.classList.toggle('hidden-row', currentThunderMode === 'off');
    if (tVolSlider) tVolSlider.value = currentThunderVol;
    if (tVolLabel) tVolLabel.textContent = `${currentThunderVol}%`;
  }

  if (bar && !bar.dataset.thunderBound) {
    bar.dataset.thunderBound = 'true';
    bar.addEventListener('click', (e) => {
      const modeBtn = e.target.closest('[data-thunder]');
      if (modeBtn) {
        triggerHaptic([35]);
        currentThunderMode = modeBtn.getAttribute('data-thunder') || 'off';
        window.currentThunderMode = currentThunderMode;
        try { localStorage.setItem(STORAGE_KEYS.THUNDER, currentThunderMode); } catch (err) {}
        updateThunderUI();
        if (typeof rebuildRainTrackNow === 'function') rebuildRainTrackNow(true);
        if (currentThunderMode !== 'off') {
          if (!isPlaying && powerBtn) powerBtn.click();
          triggerThunderRumbleNow(true);
          scheduleNextThunder();
        } else {
          clearTimeout(thunderAutoTimer);
          if (thunderPlayer) thunderPlayer.pause();
        }
        return;
      }
      if (e.target.closest('#manualThunderStrikeBtn')) {
        triggerHaptic([60, 40, 80]);
        if (!isPlaying && powerBtn) powerBtn.click();
        triggerThunderRumbleNow(true);
      }
    });
  }

  if (tVolSlider && !tVolSlider.dataset.thunderBound) {
    tVolSlider.dataset.thunderBound = 'true';
    tVolSlider.addEventListener('input', () => {
      currentThunderVol = Number(tVolSlider.value);
      window.currentThunderVol = currentThunderVol;
      if (tVolLabel) tVolLabel.textContent = `${currentThunderVol}%`;
      try { localStorage.setItem(STORAGE_KEYS.THUNDER_VOL, String(currentThunderVol)); } catch (e) {}
    });
  }
  updateThunderUI();
  if (currentThunderMode !== 'off') scheduleNextThunder();
}

// --- 9. AUDIO OUTPUT SELECTOR (SINK ROUTING) ---
function ensureAudioOutputBarExists() {
  synthPanel = synthPanel || document.getElementById('synthPanel');
  if (!synthPanel || document.getElementById('audioOutputBar')) return;
  const anchorEl = synthPanel.querySelector('.theme-bar') || synthPanel.querySelector('.header');
  const outBar = document.createElement('div');
  outBar.className = 'theme-bar';
  outBar.id = 'audioOutputBar';
  outBar.style.gridColumn = '1 / -1';
  outBar.innerHTML = `
    <span class="theme-label">🔊 Output</span>
    <div style="display:flex;gap:6px;flex:1;align-items:center;min-width:0;width:100%;">
      <select id="audioOutputSelect" style="flex:1;min-width:0;padding:4px 8px;font-size:0.66rem;">
        <option value="default">🎧 System Default Output</option>
      </select>
      <button type="button" id="scanAudioDevicesBtn" class="mini-btn">🔄 Scan</button>
    </div>
  `;
  if (anchorEl && anchorEl.nextSibling) {
    synthPanel.insertBefore(outBar, anchorEl.nextSibling);
  } else {
    synthPanel.prepend(outBar);
  }

  const selectEl = document.getElementById('audioOutputSelect');
  const scanBtn = document.getElementById('scanAudioDevicesBtn');

  async function applyAudioSink(sinkId) {
    selectedAudioSinkId = sinkId || 'default';
    try { localStorage.setItem(STORAGE_KEYS.SINK_ID, selectedAudioSinkId); } catch (e) {}
    const targetId = selectedAudioSinkId === 'default' ? '' : selectedAudioSinkId;
    if (canUseSetSinkId(rainPlayer)) { try { await rainPlayer.setSinkId(targetId); } catch (e) {} }
    if (canUseSetSinkId(c418Player)) { try { await c418Player.setSinkId(targetId); } catch (e) {} }
    if (canUseSetSinkId(alarmPlayer)) { try { await alarmPlayer.setSinkId(targetId); } catch (e) {} }
    if (canUseSetSinkId(thunderPlayer)) { try { await thunderPlayer.setSinkId(targetId); } catch (e) {} }
  }

  async function refreshAudioOutputs(requestPermission = false) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      if (requestPermission && navigator.mediaDevices.getUserMedia) {
        try {
          const s = await navigator.mediaDevices.getUserMedia({ audio: true });
          s.getTracks().forEach(t => t.stop());
        } catch (e) {}
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter(d => d.kind === 'audiooutput');
      if (!selectEl) return;
      selectEl.innerHTML = '';
      if (outputs.length === 0) {
        selectEl.innerHTML = `<option value="default">🎧 System Default Output</option>`;
        return;
      }
      outputs.forEach((dev, idx) => {
        const opt = document.createElement('option');
        opt.value = dev.deviceId || 'default';
        const cleanLabel = dev.label || `Audio Output #${idx + 1}`;
        opt.textContent = dev.deviceId === 'default' ? `🎧 ${cleanLabel}` : `🔊 ${cleanLabel}`;
        selectEl.appendChild(opt);
      });
      const hasSaved = outputs.some(d => d.deviceId === selectedAudioSinkId);
      selectEl.value = hasSaved ? selectedAudioSinkId : (outputs[0]?.deviceId || 'default');
      await applyAudioSink(selectEl.value);
    } catch (e) {}
  }

  if (selectEl) selectEl.addEventListener('change', () => { triggerHaptic([30]); applyAudioSink(selectEl.value); });
  if (scanBtn) scanBtn.addEventListener('click', () => { triggerHaptic([40]); refreshAudioOutputs(true); });
  refreshAudioOutputs(false);
}

// --- 10. AUTO-MOUNT CONTROLS & GUARANTEED POWER BUTTON SYNC ---
function initAudioDpsControls() {
  powerBtn = powerBtn || document.getElementById('powerBtn');
  masterSlider = masterSlider || document.getElementById('masterVol');

  ensureAudioOutputBarExists();
  ensureThunderBarExists();

  // Sync C418 player whenever #powerBtn is clicked
  if (powerBtn && !powerBtn.dataset.c418SyncBound) {
    powerBtn.dataset.c418SyncBound = 'true';
    powerBtn.addEventListener('click', () => {
      setTimeout(() => {
        syncC418PlayerState();
      }, 30);
    });
  }

  if (masterSlider && !masterSlider.dataset.c418VolBound) {
    masterSlider.dataset.c418VolBound = 'true';
    masterSlider.addEventListener('input', () => {
      if (c418Player && !c418Player.paused) {
        c418Player.volume = getTargetC418Volume();
      }
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAudioDpsControls);
} else {
  initAudioDpsControls();
}
