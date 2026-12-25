// =========================================================================
// 1. AUDIO-DPS.JS - SHARED STATE, HARDWARE AUDIO, RAIN WAV & THUNDER DSP
// =========================================================================

// Clear any stale Service Worker caches so updates apply immediately
if ('caches' in window) {
  caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
}

// --- 1. NATIVE HARDWARE AUDIO PLAYERS (MOBILE LOCK-SCREEN CERTIFIED) ---
var rainPlayer = document.getElementById('rainPlayer')
  || document.getElementById('rainPlayerA')
  || document.getElementById('silentAudioAnchor');

if (!rainPlayer) {
  rainPlayer = document.createElement('audio');
  rainPlayer.id = 'rainPlayer';
  document.body.appendChild(rainPlayer);
}

rainPlayer.loop = true;
rainPlayer.playsInline = true;
rainPlayer.setAttribute('playsinline', 'true');
rainPlayer.setAttribute('webkit-playsinline', 'true');
rainPlayer.setAttribute('x-webkit-airplay', 'allow');
rainPlayer.preload = 'auto';
rainPlayer.style.display = 'none';

var alarmPlayer = document.getElementById('alarmPlayer');
if (!alarmPlayer) {
  alarmPlayer = document.createElement('audio');
  alarmPlayer.id = 'alarmPlayer';
  document.body.appendChild(alarmPlayer);
}

alarmPlayer.loop = true;
alarmPlayer.playsInline = true;
alarmPlayer.setAttribute('playsinline', 'true');
alarmPlayer.setAttribute('webkit-playsinline', 'true');
alarmPlayer.setAttribute('x-webkit-airplay', 'allow');
alarmPlayer.preload = 'auto';
alarmPlayer.style.display = 'none';

var thunderPlayer = document.getElementById('thunderPlayer');
if (!thunderPlayer) {
  thunderPlayer = document.createElement('audio');
  thunderPlayer.id = 'thunderPlayer';
  document.body.appendChild(thunderPlayer);
}

thunderPlayer.loop = false;
thunderPlayer.playsInline = true;
thunderPlayer.setAttribute('playsinline', 'true');
thunderPlayer.setAttribute('webkit-playsinline', 'true');
thunderPlayer.setAttribute('x-webkit-airplay', 'allow');
thunderPlayer.preload = 'auto';
thunderPlayer.style.display = 'none';

// --- 2. GLOBAL SHARED STATE & CONSTANTS (DECLARED ONCE) ---
var currentRainBlob = null;
var currentRainBlobUrl = null;
var previousRainBlobUrl = null;
var currentAlarmBlob = null;
var currentAlarmBlobUrl = null;
var currentThunderBlobUrl = null;
var isAudioUnlocked = false;
var pendingHiddenRebuild = false;

var SAMPLE_RATE = 24000;
var BLOCK_SECONDS = 20.0;
var CHAIN_BLOCKS = 18;

var STORAGE_KEYS = {
  ALARMS: 'gnr_alarms_v1',
  SETTINGS: 'gnr_settings_v1',
  SINK_ID: 'gnr_audio_sink_v1',
  THEME: 'gnr_theme',
  BG_URL: 'gnr_bg_url',
  BG_OPACITY: 'gnr_bg_opacity',
  FAV_GIFS: 'gnr_fav_gifs',
  THUNDER: 'gnr_thunder_mode',
  THUNDER_VOL: 'gnr_thunder_vol_v1'
};

var currentThunderMode = 'off'; // 'off' | 'distant' | 'rolling' | 'storm'
var currentThunderVol = 80;     // 10% to 100% independent thunder intensity
var thunderAutoTimer = null;
var lightningFlashAlpha = 0;
var selectedAudioSinkId = 'default';

try {
  currentThunderMode = localStorage.getItem(STORAGE_KEYS.THUNDER) || 'off';
  const savedTVol = Number(localStorage.getItem(STORAGE_KEYS.THUNDER_VOL));
  if (!isNaN(savedTVol) && savedTVol >= 10 && savedTVol <= 100) {
    currentThunderVol = savedTVol;
  }
  selectedAudioSinkId = localStorage.getItem(STORAGE_KEYS.SINK_ID) || 'default';
} catch (e) {}

// Shared Playback & UI State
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

// Shared Alarm State
var isAlarmRinging = false;
var isMaxVolPreview = false;

// Shared Primary DOM References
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

// --- INJECT MOBILE-FRIENDLY TOUCH STYLES FOR THUNDER, THEME & OUTPUT BARS ---
function injectMobileAccessibleBarStyles() {
  if (document.getElementById('gnrMobileAccessibleStyles')) return;
  const style = document.createElement('style');
  style.id = 'gnrMobileAccessibleStyles';
  style.textContent = `
    #thunderControlBar {
      grid-column: 1 / -1 !important;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.035);
      border: 1px solid var(--border);
      margin-top: 4px;
    }
    .thunder-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
    }
    .thunder-title-badge {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.74rem;
      font-weight: 600;
      color: var(--text-main);
    }
    .thunder-mode-sub {
      font-size: 0.64rem;
      color: var(--accent);
      font-weight: 500;
      opacity: 0.9;
    }
    .thunder-strike-cta {
      min-height: 36px;
      padding: 6px 14px !important;
      border-radius: 8px !important;
      font-size: 0.72rem !important;
      font-weight: 600 !important;
      background: var(--accent-glow) !important;
      border: 1px solid var(--accent) !important;
      color: var(--text-main) !important;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      touch-action: manipulation;
      transition: transform 0.12s ease, background 0.2s ease;
    }
    .thunder-strike-cta:active {
      transform: scale(0.95);
    }
    .thunder-grid-pills {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      width: 100%;
    }
    .thunder-pill-btn {
      min-height: 42px;
      padding: 6px 4px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.04);
      color: var(--text-muted);
      font-size: 0.70rem;
      font-weight: 500;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      cursor: pointer;
      touch-action: manipulation;
      transition: all 0.18s ease;
      user-select: none;
    }
    .thunder-pill-btn .t-icon {
      font-size: 0.92rem;
      line-height: 1;
    }
    .thunder-pill-btn.active {
      border-color: var(--accent);
      background: var(--accent-glow);
      color: var(--text-main);
      font-weight: 600;
      box-shadow: 0 0 12px var(--accent-glow);
    }
    .thunder-vol-row {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding-top: 4px;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
      font-size: 0.68rem;
      color: var(--text-muted);
    }
    .thunder-vol-row.hidden-row {
      display: none;
    }
    .thunder-vol-row input[type="range"] {
      flex: 1;
      height: 24px;
      cursor: pointer;
    }
    /* Mobile Responsive Enhancements for Phone Screens */
    @media (max-width: 540px) {
      .thunder-grid-pills {
        grid-template-columns: repeat(2, 1fr);
        gap: 7px;
      }
      .thunder-pill-btn {
        min-height: 44px;
        flex-direction: row;
        gap: 6px;
        font-size: 0.74rem;
      }
      #themeSelector {
        display: grid !important;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        width: 100%;
      }
      #themeSelector .theme-pill {
        min-height: 38px;
        justify-content: center;
        text-align: center;
        font-size: 0.70rem;
      }
      #audioOutputBar {
        flex-direction: column;
        align-items: stretch !important;
        gap: 6px;
        padding: 8px 10px;
      }
      #audioOutputSelect {
        min-height: 38px;
        font-size: 0.72rem !important;
      }
      #scanAudioDevicesBtn {
        min-height: 38px;
        padding: 0 12px !important;
      }
    }
  `;
  document.head.appendChild(style);
}

injectMobileAccessibleBarStyles();

// --- 3. LOCATION-ACCURATE, SURFACE-DOMINANT & EMBEDDED THUNDER WAV GENERATOR ---
function generateSeamlessRainWavBlob(params) {
  const sr = SAMPLE_RATE;
  const numSamples = Math.floor(sr * BLOCK_SECONDS);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const locKey = params.location || 'night';
  const thunderMode = params.thunderMode || currentThunderMode || 'off';
  const bedNorm = Math.min(1.25, Math.max(0, (params.bed ?? 70) / 100));
  const toneHz = Math.min(3200, Math.max(400, params.tone || 1000));
  const foliageNorm = params.isNone ? 0 : Math.min(1.35, Math.max(0, (params.foliage ?? 75) / 100));
  const distNorm = Math.min(1.0, Math.max(0, (params.distance ?? 50) / 100));
  const depthNorm = Math.min(1.35, Math.max(0, (params.depth ?? 50) / 100));

  const proximity = 1.0 - distNorm;
  const distAtten = 0.30 + (proximity * 0.85);
  const airDamp = 0.42 + (proximity * 0.68);
  const fadeSamples = Math.floor(sr * 1.5);
  const totalGen = numSamples + fadeSamples;

  let washLowpassMult = 1.0;
  let washGainMult = 1.0;
  let chamberFreq = 420;
  let chamberGainMult = 0.08;
  let subDepthMult = 1.0;
  let stereoCrossMix = 0.0;
  let breezeDepth = 0.08;
  let breezeSpeed = 1;

  if (locKey === 'night') {
    washLowpassMult = 1.25;
    washGainMult = 1.15;
    chamberFreq = 320;
    chamberGainMult = 0.05;
    subDepthMult = 1.35;
    stereoCrossMix = 0.0;
    breezeDepth = 0.14;
    breezeSpeed = 1;
  } else if (locKey === 'canopy') {
    washLowpassMult = 1.35;
    washGainMult = 0.82;
    chamberFreq = 680;
    chamberGainMult = 0.09;
    subDepthMult = 0.85;
    stereoCrossMix = 0.08;
    breezeDepth = 0.24;
    breezeSpeed = 3;
  } else if (locKey === 'window') {
    washLowpassMult = 0.52;
    washGainMult = 0.58;
    chamberFreq = 360;
    chamberGainMult = 0.16;
    subDepthMult = 0.95;
    stereoCrossMix = 0.28;
    breezeDepth = 0.05;
    breezeSpeed = 1;
  } else if (locKey === 'roof') {
    washLowpassMult = 0.68;
    washGainMult = 0.72;
    chamberFreq = 195;
    chamberGainMult = 0.26;
    subDepthMult = 1.45;
    stereoCrossMix = 0.22;
    breezeDepth = 0.09;
    breezeSpeed = 2;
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

    b0L = 0.99886 * b0L + wL * 0.0555179;
    b1L = 0.99332 * b1L + wL * 0.0750759;
    b2L = 0.96900 * b2L + wL * 0.1538520;
    b3L = 0.86650 * b3L + wL * 0.3104856;
    b4L = 0.55000 * b4L + wL * 0.5329522;
    b5L = -0.7616 * b5L - wL * 0.0168980;
    const pinkL = (b0L + b1L + b2L + b3L + b4L + b5L + b6L + wL * 0.5362) * 0.38;
    b6L = wL * 0.115926;

    hpL += hpAlpha * (pinkL - hpL);
    lp1L += toneAlpha * ((pinkL - hpL) - lp1L);
    lp2L += toneAlpha * (lp1L - lp2L);
    midBodyL += bodyAlpha * (pinkL - midBodyL);
    subLpL += depthAlpha * (midBodyL - subLpL);

    const rawL = ((lp2L * washGain) + ((midBodyL - subLpL) * bodyGain)) * modL + (subLpL * subDepthGain);

    b0R = 0.99886 * b0R + wR * 0.0555179;
    b1R = 0.99332 * b1R + wR * 0.0750759;
    b2R = 0.96900 * b2R + wR * 0.1538520;
    b3R = 0.86650 * b3R + wR * 0.3104856;
    b4R = 0.55000 * b4R + wR * 0.5329522;
    b5R = -0.7616 * b5R - wR * 0.0168980;
    const pinkR = (b0R + b1R + b2R + b3R + b4R + b5R + b6R + wR * 0.5362) * 0.38;
    b6R = wR * 0.115926;

    hpR += hpAlpha * (pinkR - hpR);
    lp1R += toneAlpha * ((pinkR - hpR) - lp1R);
    lp2R += toneAlpha * (lp1R - lp2R);
    midBodyR += bodyAlpha * (pinkR - midBodyR);
    subLpR += depthAlpha * (midBodyR - subLpR);

    const rawR = ((lp2R * washGain) + ((midBodyR - subLpR) * bodyGain)) * modR + (subLpR * subDepthGain);

    const sampleL = rawL * (1 - stereoCrossMix) + rawR * stereoCrossMix;
    const sampleR = rawR * (1 - stereoCrossMix) + rawL * stereoCrossMix;

    if (i < numSamples) {
      chL[i] = sampleL;
      chR[i] = sampleR;
    } else {
      const fadeIdx = i - numSamples;
      const theta = (fadeIdx / fadeSamples) * (Math.PI / 2);
      const fadeIn = Math.sin(theta);
      const fadeOut = Math.cos(theta);
      chL[fadeIdx] = (chL[fadeIdx] * fadeIn) + (sampleL * fadeOut);
      chR[fadeIdx] = (chR[fadeIdx] * fadeIn) + (sampleR * fadeOut);
    }
  }

  function addPhysicalDrop(startIdx, startFreq, endFreq, decaySec, amp, gainL, gainR, snapMix = 0) {
    const samples = Math.floor(sr * decaySec * 2.3);
    const f0 = Math.min(sr * 0.44, startFreq * airDamp);
    const f1 = Math.min(sr * 0.44, endFreq * airDamp);
    const attackSamples = Math.max(4, Math.floor(sr * 0.0018));
    const snapSamples = Math.floor(sr * 0.0022);
    const decayStep = Math.exp(-1 / (sr * decaySec * 0.40));
    let envDecay = 1.0;
    let phase = 0;
    let snapLp = 0;

    for (let i = 0; i < samples; i++) {
      const idx = (startIdx + i) % numSamples;
      const prog = i / samples;
      const currFreq = f0 + (f1 - f0) * prog;
      phase += (2 * Math.PI * currFreq) / sr;
      const attack = i < attackSamples ? 0.5 * (1 - Math.cos((Math.PI * i) / attackSamples)) : 1.0;
      let s = Math.sin(phase) * amp * attack * envDecay;
      envDecay *= decayStep;

      if (snapMix > 0 && i < snapSamples) {
        const snapEnv = 1.0 - (i / snapSamples);
        snapLp += 0.45 * ((Math.random() * 2 - 1) - snapLp);
        s += snapLp * amp * snapMix * snapEnv;
      }

      chL[idx] += s * gainL;
      chR[idx] += s * gainR;
    }
  }

  if (!params.isNone && foliageNorm > 0.01) {
    const timeScale = BLOCK_SECONDS / 20.0;
    const activeList = Array.from(params.surfaces || []);
    const countScale = activeList.length > 1 ? (1 / Math.pow(activeList.length, 0.38)) : 1.0;
    const baseSurfaceGain = foliageNorm * distAtten * countScale * 2.35;

    const patterBase = params.patterFreq || 950;
    const numPatterGrains = Math.floor(2600 * foliageNorm * timeScale);

    for (let n = 0; n < numPatterGrains; n++) {
      const startIdx = Math.floor(Math.random() * numSamples);
      const len = Math.floor(sr * (0.004 + Math.random() * 0.006));
      const pan = Math.random();
      const dropDepth = Math.pow(Math.random(), 1.5);
      const amp = (0.018 + 0.038 * dropDepth) * foliageNorm * distAtten;
      const startFreq = (patterBase * 0.6 + Math.random() * 900) * airDamp * (0.65 + 0.35 * dropDepth);
      const endFreq = startFreq * 0.55;
      let phase = 0;
      const decayStep = Math.exp(-3.1 / len);
      let envDecay = 1.0;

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

    activeList.forEach(surfKey => {
      if (surfKey === 'foliage') {
        const hits = Math.floor(680 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.88;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + 0.65 * Math.pow(Math.random(), 1.25)) * baseSurfaceGain;
          const leafFreq = 440 + Math.random() * 420;
          addPhysicalDrop(startIdx, leafFreq, leafFreq * 0.38, 0.026, 0.16 * vel, gainL, gainR, 0.55);

          if (Math.random() < 0.78) {
            const delay1 = Math.floor(sr * (0.045 + Math.random() * 0.065));
            const f1 = 580 + Math.random() * 460;
            addPhysicalDrop((startIdx + delay1) % numSamples, f1, f1 * 1.38, 0.028, 0.12 * vel, gainL, gainR, 0.25);

            if (Math.random() < 0.45) {
              const delay2 = delay1 + Math.floor(sr * (0.050 + Math.random() * 0.060));
              const f2 = 720 + Math.random() * 520;
              addPhysicalDrop((startIdx + delay2) % numSamples, f2, f2 * 1.45, 0.024, 0.085 * vel, gainR, gainL, 0.15);
            }
          }
        }
      } else if (surfKey === 'puddle') {
        const hits = Math.floor(580 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.80;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.40 + 0.60 * Math.pow(Math.random(), 1.2)) * baseSurfaceGain;
          const entryFreq = 290 + Math.random() * 190;
          addPhysicalDrop(startIdx, entryFreq, entryFreq * 0.48, 0.015, 0.13 * vel, gainL, gainR, 0.35);

          const bubbleStart = (startIdx + Math.floor(sr * 0.0035)) % numSamples;
          const startFreq = 260 + Math.random() * 220;
          const endFreq = startFreq * (1.75 + Math.random() * 0.65);
          addPhysicalDrop(bubbleStart, startFreq, endFreq, 0.044, 0.21 * vel, gainL, gainR, 0);

          if (Math.random() < 0.45) {
            const ripStart = (bubbleStart + Math.floor(sr * 0.022)) % numSamples;
            addPhysicalDrop(ripStart, endFreq * 0.85, endFreq * 1.25, 0.030, 0.10 * vel, gainL, gainR, 0);
          }
        }
      } else if (surfKey === 'glass') {
        const hits = Math.floor(740 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.65;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.30 + 0.70 * Math.pow(Math.random(), 1.35)) * baseSurfaceGain;
          const glassFreq = 1550 + Math.random() * 1200;
          addPhysicalDrop(startIdx, glassFreq, glassFreq * 0.58, 0.011, 0.17 * vel, gainL, gainR, 0.65);

          const frameFreq = 310 + Math.random() * 210;
          addPhysicalDrop(startIdx, frameFreq, frameFreq * 0.52, 0.024, 0.18 * vel, gainL, gainR, 0);

          if (Math.random() < 0.35) {
            const slideDelay = Math.floor(sr * (0.018 + Math.random() * 0.025));
            addPhysicalDrop((startIdx + slideDelay) % numSamples, glassFreq * 1.12, glassFreq * 0.68, 0.009, 0.11 * vel, gainL, gainR, 0.4);
          }
        }
      } else if (surfKey === 'tin') {
        const hits = Math.floor(580 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.78;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.32 + 0.68 * Math.pow(Math.random(), 1.3)) * baseSurfaceGain;
          const baseMetal = 390 + Math.random() * 340;
          addPhysicalDrop(startIdx, baseMetal, baseMetal * 0.92, 0.052, 0.15 * vel, gainL, gainR, 0.45);
          addPhysicalDrop(startIdx, baseMetal * 1.51, baseMetal * 1.44, 0.034, 0.11 * vel, gainL, gainR, 0);
          addPhysicalDrop(startIdx, baseMetal * 2.18, baseMetal * 2.05, 0.022, 0.08 * vel, gainL, gainR, 0);
          addPhysicalDrop(startIdx, 1850 + Math.random() * 750, 1150, 0.010, 0.09 * vel, gainL, gainR, 0.5);
        }
      } else if (surfKey === 'stone') {
        const hits = Math.floor(660 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.75;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + 0.65 * Math.pow(Math.random(), 1.3)) * baseSurfaceGain;
          const stoneFreq = 480 + Math.random() * 340;
          addPhysicalDrop(startIdx, stoneFreq, stoneFreq * 0.42, 0.015, 0.17 * vel, gainL, gainR, 0.85);
          const splashFreq = 1180 + Math.random() * 720;
          addPhysicalDrop(startIdx, splashFreq, splashFreq * 0.64, 0.012, 0.13 * vel, gainL, gainR, 0.70);
        }
      } else if (surfKey === 'shingles') {
        const hits = Math.floor(760 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.85;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + 0.65 * Math.pow(Math.random(), 1.25)) * baseSurfaceGain;
          const shingleFreq = 580 + Math.random() * 380;
          addPhysicalDrop(startIdx, shingleFreq, shingleFreq * 0.46, 0.020, 0.15 * vel, gainL, gainR, 0.45);
          const rafterFreq = 115 + Math.random() * 95;
          addPhysicalDrop(startIdx, rafterFreq, rafterFreq * 0.58, 0.055, 0.25 * vel, gainL, gainR, 0);
        }
      }
    });
  }

  // --- LOCATION-SPECIFIC 3D SPATIAL REVERB REFLECTIONS ---
  let verbMix = 0.15;
  let d1Sec = 0.024, d2Sec = 0.052;
  let revAlpha = 0.28;

  if (locKey === 'window') {
    verbMix = 0.24 + (depthNorm * 0.16);
    d1Sec = 0.013;
    d2Sec = 0.029;
    revAlpha = 0.22;
  } else if (locKey === 'roof') {
    verbMix = 0.28 + (depthNorm * 0.20);
    d1Sec = 0.019;
    d2Sec = 0.043;
    revAlpha = 0.18;
  } else if (locKey === 'canopy') {
    verbMix = 0.20 + (depthNorm * 0.18) + (distNorm * 0.12);
    d1Sec = 0.033;
    d2Sec = 0.071;
    revAlpha = 0.36;
  } else {
    verbMix = 0.14 + (depthNorm * 0.18) + (distNorm * 0.14);
    d1Sec = 0.041;
    d2Sec = 0.089;
    revAlpha = 0.25;
  }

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

  // --- EMBEDDED LOCK-SCREEN THUNDER (PHYSICAL N-WAVE SYNTHESIS) ---
  if (thunderMode !== 'off' && typeof synthesizePhysicalThunderIntoBuffers === 'function') {
    const eventsToBake = thunderMode === 'storm' ? 2 : 1;
    const thunderUserGain = (currentThunderVol / 100);
    for (let ev = 0; ev < eventsToBake; ev++) {
      const eventOffsetSec = (ev === 0 ? 3.2 : 11.8) + (Math.random() * 1.4);
      const startSampleOffset = Math.floor(eventOffsetSec * sr);
      synthesizePhysicalThunderIntoBuffers(
        chL, chR, sr, startSampleOffset,
        thunderMode, distNorm, depthNorm * 0.75 * thunderUserGain, true
      );
    }
  }

  // WAV Encoding (16-bit Stereo @ 24000 Hz)
  const numChannels = 2;
  const blockAlign = numChannels * 2;
  const singleChunkByteSize = numSamples * blockAlign;
  const totalDataByteSize = singleChunkByteSize * CHAIN_BLOCKS;

  const headerBuffer = new ArrayBuffer(44);
  const view = new DataView(headerBuffer);

  function writeStr(offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalDataByteSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalDataByteSize, true);

  const pcmBuffer = new ArrayBuffer(singleChunkByteSize);
  const pcmView = new DataView(pcmBuffer);
  let offset = 0;
  const warmGain = 1.75;

  for (let i = 0; i < numSamples; i++) {
    const sL = Math.tanh(chL[i] * warmGain) * 0.95;
    const sR = Math.tanh(chR[i] * warmGain) * 0.95;
    pcmView.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true);
    offset += 2;
    pcmView.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true);
    offset += 2;
  }

  const pcmBlob = new Blob([pcmBuffer]);
  const parts = [headerBuffer];
  for (let r = 0; r < CHAIN_BLOCKS; r++) {
    parts.push(pcmBlob);
  }

  return new Blob(parts, { type: 'audio/wav' });
}

// --- 4. NATURAL, PLEASANT VOLUME CURVE (DUCKING FLOOR >= 0.22) ---
function getTargetRainVolume() {
  const masterVal = masterSlider ? Number(masterSlider.value) : 75;
  if (masterVal <= 0) return 0.0;

  const norm = Math.max(0.03, Math.min(1.0, masterVal / 100));
  const pleasantVol = Math.min(1.0, Math.pow(norm, 0.68) * weatherEnvelopeScale);

  if (isMaxVolPreview) {
    return Math.max(0.22, pleasantVol * 0.22);
  }
  if (isAlarmRinging) {
    const swellProgress = typeof getAlarmSwellProgress === 'function' ? getAlarmSwellProgress() : 0;
    const duck = Math.max(0.22, 1.0 - swellProgress * 0.78);
    return Math.max(0.22, pleasantVol * duck);
  }
  return Math.max(0.03, pleasantVol);
}

// --- 5. HARDENED AUDIO WATCHDOGS (DESKTOP + MOBILE LOCK SCREEN) ---
function ensureRainPlaying() {
  if (!isPlaying || isSwappingRainSource || isTransitioningWakeLock) return;
  if (!rainPlayer.src && currentRainBlobUrl) {
    rainPlayer.src = currentRainBlobUrl;
  }
  rainPlayer.volume = getTargetRainVolume();
  if (rainPlayer.paused || rainPlayer.ended) {
    if (rainPlayer.ended) rainPlayer.currentTime = 0;
    const p = rainPlayer.play();
    if (p !== undefined) p.catch(() => {});
  }
}

rainPlayer.addEventListener('pause', () => {
  if (isPlaying && !isSwappingRainSource && !isTransitioningWakeLock) {
    setTimeout(ensureRainPlaying, 40);
  }
});

rainPlayer.addEventListener('ended', () => {
  if (isPlaying) {
    rainPlayer.currentTime = 0;
    const p = rainPlayer.play();
    if (p !== undefined) p.catch(() => {});
  }
});

rainPlayer.addEventListener('stalled', () => {
  if (isPlaying) setTimeout(ensureRainPlaying, 50);
});

rainPlayer.addEventListener('waiting', () => {
  if (isPlaying) setTimeout(ensureRainPlaying, 75);
});

rainPlayer.addEventListener('error', () => {
  if (isPlaying && !isSwappingRainSource && typeof rebuildRainTrackNow === 'function') {
    setTimeout(() => rebuildRainTrackNow(true), 150);
  }
});

rainPlayer.addEventListener('playing', () => {
  if (previousRainBlobUrl && previousRainBlobUrl !== currentRainBlobUrl) {
    const urlToRevoke = previousRainBlobUrl;
    previousRainBlobUrl = null;
    setTimeout(() => {
      try { URL.revokeObjectURL(urlToRevoke); } catch (e) {}
    }, 8000);
  }
  if (typeof setupMediaSession === 'function') setupMediaSession();
});

rainPlayer.addEventListener('timeupdate', () => {
  if (rainPlayer.duration && rainPlayer.currentTime > rainPlayer.duration - 0.45) {
    rainPlayer.currentTime = 0.05;
  }
  if (typeof updateClockAndCheckAlarms === 'function') updateClockAndCheckAlarms();
});

// =========================================================================
// 6. UPGRADED 4-STAGE PHYSICAL N-WAVE THUNDER & LIGHTNING ENGINE
// =========================================================================

/**
 * 4-Stage Physical Thunder Synthesis:
 * 1) Electrostatic stepped-leader pre-crackle (Storm/Close mode)
 * 2) Supersonic Bipolar N-Wave shockwave crack (t * exp(-t/tau))
 * 3) Pitch-dropping acoustic pressure boom (92 Hz -> 28 Hz) — zero artificial hum
 * 4) Multi-segment atmospheric rolling turbulence + 4-tap canyon stereo echoes
 */
function synthesizePhysicalThunderIntoBuffers(chL, chR, sr, startSampleOffset, mode, distNorm, depthNorm, isCircular = false) {
  const totalLen = chL.length;
  const proximity = Math.max(0.05, Math.min(1.0, 1.0 - distNorm));
  const startPan = (Math.random() * 2 - 1) * 0.75;
  const endPan = Math.max(-0.88, Math.min(0.88, startPan + (Math.random() * 2 - 1) * 0.65));

  const maxDurationSec = mode === 'storm' ? 9.2 : (mode === 'rolling' ? 8.6 : 7.8);
  const durSamples = Math.min(isCircular ? totalLen : totalLen - startSampleOffset, Math.floor(sr * maxDurationSec));
  if (durSamples <= 0) return;

  const tL = new Float32Array(durSamples);
  const tR = new Float32Array(durSamples);

  const strikeGainL = Math.cos((startPan + 1) * Math.PI / 4);
  const strikeGainR = Math.sin((startPan + 1) * Math.PI / 4);

  // --- STAGE 1: ELECTROSTATIC STEPPED-LEADER PRE-CRACKLE & N-WAVE SNAP (STORM / ROLLING) ---
  if (mode === 'storm' || (mode === 'rolling' && proximity > 0.45)) {
    const leaderDur = Math.floor(sr * (mode === 'storm' ? 0.055 : 0.032));
    const snapIntensity = mode === 'storm' ? (0.85 + 0.35 * proximity) : (0.32 * proximity);

    // Micro-arcs before main trunk discharge
    const numSparks = mode === 'storm' ? 14 : 6;
    for (let sp = 0; sp < numSparks; sp++) {
      const spStart = Math.floor(Math.random() * leaderDur);
      const spLen = Math.floor(sr * (0.0012 + Math.random() * 0.0025));
      const spFreq = 1600 + Math.random() * 2600;
      const spAmp = (0.12 + Math.random() * 0.22) * snapIntensity;
      for (let j = 0; j < spLen && (spStart + j) < durSamples; j++) {
        const win = Math.exp(-j / (spLen * 0.35));
        const crackle = (Math.random() * 2 - 1) * Math.sin((2 * Math.PI * spFreq * j) / sr) * spAmp * win;
        tL[spStart + j] += crackle * strikeGainL;
        tR[spStart + j] += crackle * strikeGainR;
      }
    }

    // Supersonic N-Wave Shock Impulse (Bipolar pressure wave)
    const nWaveOffset = leaderDur;
    const nWaveLen = Math.floor(sr * (mode === 'storm' ? 0.042 : 0.028));
    const tau = sr * (mode === 'storm' ? 0.0045 : 0.0075);
    let tearLp = 0;

    for (let i = 0; i < nWaveLen && (nWaveOffset + i) < durSamples; i++) {
      const u = (i - tau * 1.35) / tau;
      const bipolarN = -u * Math.exp(-0.5 * u * u);
      const white = Math.random() * 2 - 1;
      tearLp += 0.38 * (white - tearLp);
      const env = Math.exp(-i / (nWaveLen * 0.42));
      const impulse = (bipolarN * 0.75 + tearLp * 0.65 * env) * snapIntensity * 1.35;
      tL[nWaveOffset + i] += impulse * strikeGainL;
      tR[nWaveOffset + i] += impulse * strikeGainR;
    }
  }

  // --- STAGE 2: MULTI-SEGMENT TORTUOUS BOLT CHANNEL RUMBLE ---
  const numSegments = mode === 'storm' ? 20 : (mode === 'rolling' ? 16 : 12);
  const segments = [];
  let cursorSec = mode === 'storm' ? 0.05 : (mode === 'rolling' ? 0.12 : 0.28);

  for (let s = 0; s < numSegments; s++) {
    const normIdx = s / numSegments;
    const segStart = cursorSec;

    // Close segments arrive with fast attack; distant segments swell smoothly
    const segAttack = (mode === 'storm' && s < 4)
      ? 0.008 + normIdx * 0.04 + Math.random() * 0.015
      : (0.045 + normIdx * 0.24 + Math.random() * 0.09);

    const segDecay = 0.28 + normIdx * 1.05 + Math.random() * 0.42;

    // Natural clumping (secondary cloud-to-cloud branches at s=3 and s=7)
    let segAmp = Math.pow(1.0 - normIdx * 0.68, 1.30) * (0.55 + Math.random() * 0.60);
    if (s === 0 && mode === 'storm') segAmp = 1.32;
    if (s === 3 || s === 7) segAmp *= 1.35;

    // Atmospheric high-frequency absorption over distance
    const startCutoff = mode === 'distant'
      ? (155 - normIdx * 95)
      : mode === 'storm'
      ? (1950 * Math.pow(0.18, normIdx) + 58)
      : (780 * Math.pow(0.24, normIdx) + 50);

    const endCutoff = Math.max(32, startCutoff * 0.26);

    // Pitch-dropping chest thump parameters per segment (no static sine hum)
    const boomStartHz = (mode === 'storm' ? 88 : 68) * (1.0 - normIdx * 0.35);
    const boomEndHz = 26 + Math.random() * 8;

    segments.push({
      startIdx: Math.floor(segStart * sr),
      attackSamples: Math.max(8, Math.floor(segAttack * sr)),
      decaySec: segDecay,
      amp: segAmp,
      fStart: startCutoff * (0.72 + 0.38 * proximity),
      fEnd: endCutoff,
      boomStartHz,
      boomEndHz,
      pan: Math.max(-0.92, Math.min(0.92, startPan + (endPan - startPan) * normIdx + (Math.random() * 0.32 - 0.16)))
    });

    cursorSec += 0.07 + normIdx * 0.36 + Math.random() * 0.20;
    if (cursorSec > maxDurationSec - 1.4) break;
  }

  let brownL = 0, brownR = 0;
  let pink0L = 0, pink1L = 0, pink0R = 0, pink1R = 0;
  let svfLowL = 0, svfBandL = 0, svfLowR = 0, svfBandR = 0;

  segments.forEach((seg, sIdx) => {
    const segSamples = Math.floor((seg.attackSamples / sr + seg.decaySec * 2.7) * sr);
    const gainL = Math.cos((seg.pan + 1) * Math.PI / 4);
    const gainR = Math.sin((seg.pan + 1) * Math.PI / 4);
    const decayRate = Math.exp(-1 / (sr * seg.decaySec * 0.44));
    let envDecay = 1.0;
    let boomPhase = Math.random() * Math.PI * 2;

    for (let i = 0; i < segSamples; i++) {
      const idx = seg.startIdx + i;
      if (idx >= durSamples) break;

      const prog = i / segSamples;
      const currCutoff = seg.fEnd + (seg.fStart - seg.fEnd) * Math.pow(1.0 - prog, 1.9);
      const f = Math.min(0.62, 2 * Math.sin((Math.PI * currCutoff) / sr));
      const q = 0.68;

      const wL = Math.random() * 2 - 1;
      const wR = Math.random() * 2 - 1;

      // Blend non-linear shock turbulence with deep Brownian/Pink noise
      pink0L = 0.99 * pink0L + wL * 0.14;
      pink1L = 0.92 * pink1L + wL * 0.26;
      brownL = (brownL + wL * 0.10) * 0.988;

      pink0R = 0.99 * pink0R + wR * 0.14;
      pink1R = 0.92 * pink1R + wR * 0.26;
      brownR = (brownR + wR * 0.10) * 0.988;

      const shockL = (wL * Math.abs(wL) * 0.48) + ((pink0L + pink1L) * 0.22) + (brownL * 0.42);
      const shockR = (wR * Math.abs(wR) * 0.48) + ((pink0R + pink1R) * 0.22) + (brownR * 0.42);

      svfLowL += f * svfBandL;
      const highL = shockL - svfLowL - q * svfBandL;
      svfBandL += f * highL;

      svfLowR += f * svfBandR;
      const highR = shockR - svfLowR - q * svfBandR;
      svfBandR += f * highR;

      // Raised-cosine S-curve attack so rumbles never click
      let env = 1.0;
      if (i < seg.attackSamples) {
        env = 0.5 * (1.0 - Math.cos(Math.PI * (i / seg.attackSamples)));
      } else {
        env = envDecay;
        envDecay *= decayRate;
      }

      // Organic atmospheric pressure modulation
      const turb = 0.62 + 0.38 * Math.sin(i * 0.0072 + sIdx * 1.9) * Math.cos(i * 0.0019 + sIdx);

      // Pitch-dropping sub-bass pressure wave (glides down from 88Hz -> 28Hz)
      const instBoomFreq = seg.boomEndHz + (seg.boomStartHz - seg.boomEndHz) * Math.exp(-prog * 4.2);
      boomPhase += (2 * Math.PI * instBoomFreq) / sr;
      const subBoom = Math.sin(boomPhase) * 0.34 * env * Math.exp(-prog * 2.1);

      const bodyL = (svfLowL * 1.52 + svfBandL * 0.68 + subBoom) * seg.amp * env * turb;
      const bodyR = (svfLowR * 1.52 + svfBandR * 0.68 + subBoom) * seg.amp * env * turb;

      tL[idx] += bodyL * gainL;
      tR[idx] += bodyR * gainR;
    }
  });

  // --- STAGE 3: 4-TAP STEREO HORIZON CANYON ECHOES & WARM SATURATION ---
  const tap1 = Math.floor(sr * 0.095);
  const tap2 = Math.floor(sr * 0.235);
  const tap3 = Math.floor(sr * 0.510);
  const tap4 = Math.floor(sr * 0.880);
  let echoLpL = 0, echoLpR = 0;
  const echoAlpha = 0.12;
  const masterScale = (mode === 'storm' ? 0.96 : (mode === 'rolling' ? 0.80 : 0.62)) * (0.70 + depthNorm * 0.48);

  for (let i = 0; i < durSamples; i++) {
    const e1L = i >= tap1 ? tR[i - tap1] * 0.44 : 0;
    const e1R = i >= tap1 ? tL[i - tap1] * 0.44 : 0;
    const e2L = i >= tap2 ? tL[i - tap2] * 0.32 : 0;
    const e2R = i >= tap2 ? tR[i - tap2] * 0.32 : 0;
    const e3L = i >= tap3 ? tR[i - tap3] * 0.24 : 0;
    const e3R = i >= tap3 ? tL[i - tap3] * 0.24 : 0;
    const e4L = i >= tap4 ? tL[i - tap4] * 0.16 : 0;
    const e4R = i >= tap4 ? tR[i - tap4] * 0.16 : 0;

    echoLpL += echoAlpha * ((e1L + e2L + e3L + e4L) - echoLpL);
    echoLpR += echoAlpha * ((e1R + e2R + e3R + e4R) - echoLpR);

    const outL = Math.tanh((tL[i] + echoLpL) * 1.48) * masterScale;
    const outR = Math.tanh((tR[i] + echoLpR) * 1.48) * masterScale;

    const targetIdx = isCircular ? (startSampleOffset + i) % totalLen : (startSampleOffset + i);
    if (targetIdx < totalLen) {
      chL[targetIdx] += outL;
      chR[targetIdx] += outR;
    }
  }
}

function generateThunderStrikeWavBlob(mode = 'rolling') {
  const sr = SAMPLE_RATE;
  const dur = mode === 'storm' ? 9.4 : (mode === 'rolling' ? 8.8 : 8.0);
  const numSamples = Math.floor(sr * dur);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const distNorm = distanceSlider ? Number(distanceSlider.value) / 100 : 0.45;
  const depthNorm = depthSlider ? Number(depthSlider.value) / 100 : 0.65;

  synthesizePhysicalThunderIntoBuffers(chL, chR, sr, 0, mode, distNorm, depthNorm, false);

  const blockAlign = 4;
  const dataSize = numSamples * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.max(-0.98, Math.min(0.98, chL[i]));
    const sR = Math.max(-0.98, Math.min(0.98, chR[i]));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true);
    offset += 2;
    view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true);
    offset += 2;
  }

  return new Blob([buf], { type: 'audio/wav' });
}

// Multi-stroke realistic sheet-lightning flicker
function triggerLightningFlash(intensity = 0.22, mode = 'rolling') {
  if (isDimmed || document.visibilityState !== 'visible') return;
  lightningFlashAlpha = intensity;

  // Secondary return-stroke flickers in cloud layer
  if (mode === 'storm' || mode === 'rolling') {
    setTimeout(() => {
      if (!isDimmed && document.visibilityState === 'visible') {
        lightningFlashAlpha = Math.max(lightningFlashAlpha, intensity * 0.68);
      }
    }, 95);
    if (mode === 'storm') {
      setTimeout(() => {
        if (!isDimmed && document.visibilityState === 'visible') {
          lightningFlashAlpha = Math.max(lightningFlashAlpha, intensity * 0.42);
        }
      }, 210);
    }
  }
}

async function triggerThunderRumbleNow(manualStrike = false) {
  const modeToUse = currentThunderMode === 'off' ? 'rolling' : currentThunderMode;
  if (!manualStrike && (!isPlaying || currentThunderMode === 'off' || isAlarmRinging)) return;

  const wavBlob = generateThunderStrikeWavBlob(modeToUse);
  const oldUrl = currentThunderBlobUrl;
  currentThunderBlobUrl = URL.createObjectURL(wavBlob);

  if (oldUrl) {
    setTimeout(() => { try { URL.revokeObjectURL(oldUrl); } catch (e) {} }, 10000);
  }

  if (selectedAudioSinkId && selectedAudioSinkId !== 'default' && typeof thunderPlayer.setSinkId === 'function') {
    try { await thunderPlayer.setSinkId(selectedAudioSinkId); } catch (e) {}
  }

  thunderPlayer.src = currentThunderBlobUrl;
  thunderPlayer.loop = false;

  const baseRainVol = getTargetRainVolume();
  const userThunderScale = Math.max(0.1, Math.min(1.0, currentThunderVol / 100));
  const modeMult = modeToUse === 'storm' ? 1.20 : (modeToUse === 'rolling' ? 0.95 : 0.72);
  thunderPlayer.volume = Math.min(1.0, Math.max(0.08, baseRainVol * modeMult * userThunderScale));

  if (!isDimmed && document.visibilityState === 'visible') {
    const flashInt = modeToUse === 'storm' ? 0.32 : (modeToUse === 'rolling' ? 0.16 : 0.07);
    triggerLightningFlash(flashInt * userThunderScale, modeToUse);
  }
  if (modeToUse === 'storm') {
    triggerHaptic([45, 35, 95]);
  } else if (manualStrike) {
    triggerHaptic([40]);
  }

  const p = thunderPlayer.play();
  if (p !== undefined) p.catch(() => {});
}

function scheduleNextThunder() {
  clearTimeout(thunderAutoTimer);
  if (currentThunderMode === 'off') return;

  const minMs = currentThunderMode === 'storm' ? 11000 : (currentThunderMode === 'rolling' ? 18000 : 28000);
  const spanMs = currentThunderMode === 'storm' ? 12000 : 18000;
  const nextDelay = minMs + Math.random() * spanMs;

  thunderAutoTimer = setTimeout(() => {
    if (isPlaying && currentThunderMode !== 'off' && !isAlarmRinging && document.visibilityState === 'visible') {
      triggerThunderRumbleNow(false);
    }
    scheduleNextThunder();
  }, nextDelay);
}

// --- MOBILE-ACCESSIBLE THUNDER CONTROL DOCK ---
var thunderVolDebounce = null;

function ensureThunderBarExists() {
  if (!synthPanel || document.getElementById('thunderControlBar')) return;
  const natureBarEl = synthPanel.querySelector('.nature-bar');
  const bar = document.createElement('div');
  bar.className = 'theme-bar';
  bar.id = 'thunderControlBar';

  const modeDescriptions = {
    off: 'Silent Sky',
    distant: 'Horizon Roll',
    rolling: 'Cloud Rumble',
    storm: 'Close N-Wave'
  };

  bar.innerHTML = `
    <div class="thunder-header-row">
      <div class="thunder-title-badge">
        <span>⛈️ Lightning & Thunder</span>
        <span class="thunder-mode-sub" id="thunderModeDesc">(${modeDescriptions[currentThunderMode] || 'Silent Sky'})</span>
      </div>
      <button type="button" class="thunder-strike-cta" id="manualThunderStrikeBtn" title="Trigger immediate lightning & thunderclap">
        ⚡ Strike Now
      </button>
    </div>

    <div class="thunder-grid-pills" id="thunderPillsGroup">
      <button type="button" class="thunder-pill-btn" data-thunder="off">
        <span class="t-icon">🔇</span><span>Off</span>
      </button>
      <button type="button" class="thunder-pill-btn" data-thunder="distant">
        <span class="t-icon">🕯️</span><span>Distant</span>
      </button>
      <button type="button" class="thunder-pill-btn" data-thunder="rolling">
        <span class="t-icon">🌩️</span><span>Rolling</span>
      </button>
      <button type="button" class="thunder-pill-btn" data-thunder="storm">
        <span class="t-icon">⛈️</span><span>Storm</span>
      </button>
    </div>

    <div class="thunder-vol-row ${currentThunderMode === 'off' ? 'hidden-row' : ''}" id="thunderVolRow">
      <span>🌩️ Thunder Intensity</span>
      <input type="range" id="thunderVolSlider" min="10" max="100" step="5" value="${currentThunderVol}">
      <span id="val-thunder-vol" style="min-width:34px;text-align:right;font-weight:600;color:var(--text-main);">${currentThunderVol}%</span>
    </div>
  `;

  if (natureBarEl && natureBarEl.parentNode) {
    natureBarEl.parentNode.insertBefore(bar, natureBarEl.nextSibling);
  } else {
    synthPanel.appendChild(bar);
  }

  const descEl = document.getElementById('thunderModeDesc');
  const volRowEl = document.getElementById('thunderVolRow');
  const tVolSlider = document.getElementById('thunderVolSlider');
  const tVolLabel = document.getElementById('val-thunder-vol');

  function updateThunderUI() {
    bar.querySelectorAll('[data-thunder]').forEach(btn => {
      const isSelected = btn.getAttribute('data-thunder') === currentThunderMode;
      btn.classList.toggle('active', isSelected);
    });
    if (descEl) {
      descEl.textContent = `(${modeDescriptions[currentThunderMode] || 'Silent Sky'})`;
    }
    if (volRowEl) {
      volRowEl.classList.toggle('hidden-row', currentThunderMode === 'off');
    }
  }

  bar.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-thunder]');
    if (modeBtn) {
      triggerHaptic([35]);
      currentThunderMode = modeBtn.getAttribute('data-thunder') || 'off';
      try { localStorage.setItem(STORAGE_KEYS.THUNDER, currentThunderMode); } catch (err) {}
      if (typeof saveSettingsToStorage === 'function') saveSettingsToStorage();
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

  if (tVolSlider) {
    tVolSlider.addEventListener('input', () => {
      currentThunderVol = Number(tVolSlider.value);
      if (tVolLabel) tVolLabel.textContent = `${currentThunderVol}%`;
      try { localStorage.setItem(STORAGE_KEYS.THUNDER_VOL, String(currentThunderVol)); } catch (e) {}

      // Update live thunderPlayer volume immediately if currently rumbling
      if (thunderPlayer && !thunderPlayer.paused) {
        const baseRainVol = getTargetRainVolume();
        const modeToUse = currentThunderMode === 'off' ? 'rolling' : currentThunderMode;
        const modeMult = modeToUse === 'storm' ? 1.20 : (modeToUse === 'rolling' ? 0.95 : 0.72);
        thunderPlayer.volume = Math.min(1.0, Math.max(0.08, baseRainVol * modeMult * (currentThunderVol / 100)));
      }

      clearTimeout(thunderVolDebounce);
      thunderVolDebounce = setTimeout(() => {
        if (typeof rebuildRainTrackNow === 'function') rebuildRainTrackNow(true);
      }, 250);
    });
  }

  updateThunderUI();
  if (currentThunderMode !== 'off') {
    scheduleNextThunder();
  }
}

// --- 7. AUDIO OUTPUT SELECTOR (SINK ROUTING) ---
function ensureAudioOutputBarExists() {
  if (!synthPanel || document.getElementById('audioOutputBar')) return;
  const themeBar = synthPanel.querySelector('.theme-bar');
  const headerEl = synthPanel.querySelector('.header');
  const anchorEl = themeBar || headerEl;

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
      <button type="button" id="scanAudioDevicesBtn" class="mini-btn" title="Scan speakers, headphones & Bluetooth devices">
        🔄 Scan
      </button>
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
    try {
      localStorage.setItem(STORAGE_KEYS.SINK_ID, selectedAudioSinkId);
    } catch (e) {}

    const targetId = selectedAudioSinkId === 'default' ? '' : selectedAudioSinkId;
    if (typeof rainPlayer.setSinkId === 'function') {
      try { await rainPlayer.setSinkId(targetId); } catch (e) {}
    }
    if (typeof alarmPlayer.setSinkId === 'function') {
      try { await alarmPlayer.setSinkId(targetId); } catch (e) {}
    }
    if (typeof thunderPlayer.setSinkId === 'function') {
      try { await thunderPlayer.setSinkId(targetId); } catch (e) {}
    }
  }

  async function refreshAudioOutputs(requestPermission = false) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      if (selectEl) {
        selectEl.innerHTML = `<option value="default">🎧 System Default (OS Managed)</option>`;
      }
      return;
    }

    try {
      if (requestPermission) {
        if (typeof navigator.mediaDevices.selectAudioOutput === 'function') {
          try {
            const picked = await navigator.mediaDevices.selectAudioOutput();
            if (picked && picked.deviceId) {
              selectedAudioSinkId = picked.deviceId;
            }
          } catch (e) {}
        } else if (navigator.mediaDevices.getUserMedia) {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach(t => t.stop());
          } catch (e) {}
        }
      }

      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter(d => d.kind === 'audiooutput');
      if (!selectEl) return;
      selectEl.innerHTML = '';

      if (outputs.length === 0 || typeof rainPlayer.setSinkId !== 'function') {
        const opt = document.createElement('option');
        opt.value = 'default';
        opt.textContent = '🎧 System Default Output';
        selectEl.appendChild(opt);
        return;
      }

      outputs.forEach((dev, idx) => {
        const opt = document.createElement('option');
        opt.value = dev.deviceId || 'default';
        const cleanLabel = dev.label || `Audio Output #${idx + 1} (Tap 🔄 Scan for Name)`;
        opt.textContent = dev.deviceId === 'default' ? `🎧 ${cleanLabel}` : `🔊 ${cleanLabel}`;
        selectEl.appendChild(opt);
      });

      const hasSaved = outputs.some(d => d.deviceId === selectedAudioSinkId);
      selectEl.value = hasSaved ? selectedAudioSinkId : (outputs[0]?.deviceId || 'default');
      await applyAudioSink(selectEl.value);
    } catch (e) {}
  }

  if (selectEl) {
    selectEl.addEventListener('change', () => {
      triggerHaptic([30]);
      applyAudioSink(selectEl.value);
    });
  }
  if (scanBtn) {
    scanBtn.addEventListener('click', () => {
      triggerHaptic([40]);
      refreshAudioOutputs(true);
    });
  }
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', () => refreshAudioOutputs(false));
  }

  refreshAudioOutputs(false);
}
