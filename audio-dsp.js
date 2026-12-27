// =========================================================================
// 1. AUDIO-DPS.JS - SHARED STATE, RAIN WAV, 5-INSTRUMENT C418 ENSEMBLE & THUNDER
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

// --- 2. GLOBAL SHARED STATE & CONSTANTS (DECLARED ONCE) ---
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
// 30.0s allows a complete, unhurried 8-bar arrangement at ~44 BPM
var BLOCK_SECONDS = 30.0;
// 4 blocks * 30s = 2 minutes continuous seamless WAV (~11 MB RAM)
var CHAIN_BLOCKS = 4;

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

var currentThunderMode = 'off'; // 'off' | 'distant' | 'rolling' | 'storm'
var currentThunderVol = 80;
var currentC418Mode = 'sweden'; // 'off' | 'lullaby' | 'sweden' | 'wethands'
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

// --- INJECT MOBILE-FRIENDLY TOUCH STYLES ---
function injectMobileAccessibleBarStyles() {
  if (document.getElementById('gnrMobileAccessibleStyles')) return;
  const style = document.createElement('style');
  style.id = 'gnrMobileAccessibleStyles';
  style.textContent = `
    #thunderControlBar,
    #c418ControlBar {
      grid-column: 1 / -1 !important;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
      border-radius: var(--card-radius);
      background: var(--card-bg);
      border: 1px solid var(--border);
      margin-bottom: 10px;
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
      font-weight: 700;
      color: var(--text-main);
    }
    .thunder-mode-sub {
      font-size: 0.64rem;
      color: var(--accent);
      font-weight: 600;
      opacity: 0.95;
    }
    .thunder-strike-cta {
      min-height: 36px;
      padding: 6px 14px !important;
      border-radius: var(--btn-radius) !important;
      font-size: 0.72rem !important;
      font-weight: 700 !important;
      background: var(--accent-soft) !important;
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
      border-radius: var(--btn-radius);
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.04);
      color: var(--text-muted);
      font-size: 0.70rem;
      font-weight: 600;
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
      background: var(--accent-soft);
      color: var(--text-main);
      font-weight: 700;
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
      height: 20px;
      cursor: pointer;
    }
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

// =========================================================================
// 3. 5-INSTRUMENT C418 CHAMBER ENSEMBLE SYNTHESIZER
//    (Nylon Guitar + Felt Upright Piano + Bowed Cello/Viola + Celesta + Juno Pad)
// =========================================================================
function synthesizeC418AmbientIntoBuffers(chL, chR, sr, mode, musicGainNorm) {
  if (!mode || mode === 'off' || musicGainNorm <= 0.01) return;

  const numSamples = chL.length;
  const cycleSec = numSamples / sr;
  const secPerBeat = cycleSec / 32.0; // 32 beats over 30s = 64 BPM / half-time 44 BPM feel

  const mL = new Float32Array(numSamples);
  const mR = new Float32Array(numSamples);

  // Equal-Temperament Pitch Table (A4 = 440 Hz)
  const N = {
    D2: 73.42, E2: 82.41, F2: 87.31, Fsharp2: 92.50, G2: 98.00, Gsharp2: 103.83, A2: 110.00, B2: 123.47,
    C3: 130.81, Csharp3: 138.59, D3: 146.83, E3: 164.81, F3: 174.61, Fsharp3: 185.00, G3: 196.00, Gsharp3: 207.65, A3: 220.00, B3: 246.94,
    C4: 261.63, Csharp4: 277.18, D4: 293.66, E4: 329.63, F4: 349.23, Fsharp4: 369.99, G4: 392.00, Gsharp4: 415.30, A4: 440.00, B4: 493.88,
    C5: 523.25, Csharp5: 554.37, D5: 587.33, E5: 659.25, Fsharp5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77
  };

  // Multi-Instrument Event Queues
  const events = [];    // { sec, freq, vel, pan, dur, inst: 'nylon' | 'feltPiano' | 'celesta' }
  const bowedList = []; // { sec, dur, freqs, amp, isCello }

  // Helper to roll a nylon guitar chord naturally across strings
  function addNylonRoll(beat, freqs, vel, durBeats, spreadBeat = 0.08) {
    freqs.forEach((f, idx) => {
      events.push({
        sec: (beat + idx * spreadBeat) * secPerBeat,
        freq: f,
        vel: vel + (idx * 0.02),
        pan: -0.25 + (idx * 0.14),
        dur: durBeats * secPerBeat,
        inst: 'nylon'
      });
    });
  }

  if (mode === 'sweden') {
    // =====================================================================
    // 🏔️ C418 - "SWEDEN" (Multi-Instrument Score from Uploaded Guitar Tab)
    //    Chords: Em -> G/Gmaj7 -> F#m -> A/D (Bars 1-8)
    // =====================================================================

    // --- BAR 1 (Beats 0-4): Em (0-2-2-0) + Bass Walk (F#2 -> G2) ---
    addNylonRoll(0.0, [N.E2, N.E3, N.G3, N.B3], 0.56, 3.2);
    events.push(
      { sec: 0.0 * secPerBeat, freq: N.E2,      vel: 0.65, pan: -0.20, dur: 3.5 * secPerBeat, inst: 'feltPiano' },
      { sec: 2.0 * secPerBeat, freq: N.Fsharp2, vel: 0.54, pan: -0.25, dur: 1.1 * secPerBeat, inst: 'nylon' },
      { sec: 3.0 * secPerBeat, freq: N.G2,      vel: 0.58, pan: -0.22, dur: 1.1 * secPerBeat, inst: 'nylon' }
    );

    // --- BAR 2 (Beats 4-8): G -> F#m -> A/D ---
    addNylonRoll(4.0, [N.G2, N.D3, N.G3, N.B3], 0.56, 1.9);
    addNylonRoll(6.0, [N.Fsharp2, N.A2, N.Fsharp3, N.A3], 0.52, 1.0);
    addNylonRoll(7.0, [N.D3, N.A3, N.Csharp4, N.E4], 0.54, 1.2);
    events.push(
      { sec: 4.0 * secPerBeat, freq: N.G2,      vel: 0.62, pan: -0.25, dur: 1.9 * secPerBeat, inst: 'feltPiano' },
      { sec: 6.0 * secPerBeat, freq: N.Fsharp2, vel: 0.56, pan: -0.18, dur: 1.0 * secPerBeat, inst: 'feltPiano' },
      { sec: 7.0 * secPerBeat, freq: N.D3,      vel: 0.58, pan: -0.10, dur: 1.1 * secPerBeat, inst: 'feltPiano' }
    );

    // --- BAR 3 (Beats 8-12): Em + Felt Piano & Nylon Melody Phrase 1 ---
    addNylonRoll(8.0, [N.E2, N.E3, N.G3, N.B3], 0.56, 3.2);
    events.push(
      { sec: 10.0 * secPerBeat, freq: N.Fsharp2, vel: 0.52, pan: -0.25, dur: 1.0 * secPerBeat, inst: 'nylon' },
      { sec: 11.0 * secPerBeat, freq: N.G2,      vel: 0.55, pan: -0.20, dur: 1.0 * secPerBeat, inst: 'nylon' },
      // Iconic Melody Phrase 1 (Felt Piano + Nylon Unison): A4 -> B4 -> C#5 -> F#4
      { sec: 9.0  * secPerBeat, freq: N.A4,      vel: 0.84, pan: -0.12, dur: 1.8 * secPerBeat, inst: 'feltPiano' },
      { sec: 9.02 * secPerBeat, freq: N.A4,      vel: 0.62, pan:  0.18, dur: 1.6 * secPerBeat, inst: 'nylon' },
      { sec: 10.0 * secPerBeat, freq: N.B4,      vel: 0.88, pan:  0.14, dur: 1.8 * secPerBeat, inst: 'feltPiano' },
      { sec: 10.02* secPerBeat, freq: N.B4,      vel: 0.64, pan: -0.16, dur: 1.6 * secPerBeat, inst: 'nylon' },
      { sec: 11.0 * secPerBeat, freq: N.Csharp5, vel: 0.92, pan:  0.24, dur: 2.2 * secPerBeat, inst: 'feltPiano' },
      { sec: 11.0 * secPerBeat, freq: N.Csharp5, vel: 0.42, pan: -0.22, dur: 2.4 * secPerBeat, inst: 'celesta' }
    );

    // --- BAR 4 (Beats 12-16): Gmaj7 -> F#m -> A/D + Melody Resolution ---
    addNylonRoll(12.0, [N.G2, N.Fsharp3, N.B3, N.Fsharp4], 0.58, 1.9);
    addNylonRoll(14.0, [N.Fsharp2, N.A2, N.Fsharp3, N.A3], 0.52, 1.0);
    addNylonRoll(15.0, [N.D3, N.A3, N.Csharp4, N.E4], 0.54, 1.2);
    events.push(
      { sec: 12.15 * secPerBeat, freq: N.Fsharp4, vel: 0.82, pan: -0.08, dur: 2.6 * secPerBeat, inst: 'feltPiano' },
      { sec: 14.0  * secPerBeat, freq: N.D4,      vel: 0.74, pan:  0.12, dur: 1.2 * secPerBeat, inst: 'nylon' },
      { sec: 15.0  * secPerBeat, freq: N.E4,      vel: 0.78, pan: -0.10, dur: 1.8 * secPerBeat, inst: 'feltPiano' }
    );

    // --- BAR 5 (Beats 16-20): Em + Bowed Cello Enters + High Melody Phrase 2 ---
    addNylonRoll(16.0, [N.E2, N.E3, N.G3, N.B3], 0.56, 3.2);
    events.push(
      { sec: 18.0 * secPerBeat, freq: N.Fsharp2, vel: 0.52, pan: -0.25, dur: 1.0 * secPerBeat, inst: 'nylon' },
      { sec: 19.0 * secPerBeat, freq: N.G2,      vel: 0.55, pan: -0.20, dur: 1.0 * secPerBeat, inst: 'nylon' },
      // Melody Phrase 2: D5 -> B4 -> A4 (Tab Fret 10 -> 7 -> 5)
      { sec: 17.0 * secPerBeat, freq: N.D5,      vel: 0.92, pan:  0.20, dur: 1.9 * secPerBeat, inst: 'feltPiano' },
      { sec: 17.0 * secPerBeat, freq: N.D5,      vel: 0.48, pan: -0.20, dur: 2.2 * secPerBeat, inst: 'celesta' },
      { sec: 18.0 * secPerBeat, freq: N.B4,      vel: 0.86, pan: -0.14, dur: 1.6 * secPerBeat, inst: 'feltPiano' },
      { sec: 18.02* secPerBeat, freq: N.B4,      vel: 0.66, pan:  0.18, dur: 1.5 * secPerBeat, inst: 'nylon' },
      { sec: 19.0 * secPerBeat, freq: N.A4,      vel: 0.84, pan:  0.10, dur: 2.0 * secPerBeat, inst: 'feltPiano' }
    );

    // --- BAR 6 (Beats 20-24): Gmaj7 -> F#m -> A/D ---
    addNylonRoll(20.0, [N.G2, N.Fsharp3, N.B3, N.D4], 0.58, 1.9);
    addNylonRoll(22.0, [N.Fsharp2, N.A2, N.Fsharp3, N.A3], 0.52, 1.0);
    addNylonRoll(23.0, [N.D3, N.A3, N.Csharp4, N.E4], 0.54, 1.2);
    events.push(
      { sec: 20.15 * secPerBeat, freq: N.Fsharp4, vel: 0.82, pan: -0.12, dur: 2.2 * secPerBeat, inst: 'feltPiano' },
      { sec: 22.0  * secPerBeat, freq: N.E4,      vel: 0.76, pan:  0.15, dur: 1.4 * secPerBeat, inst: 'nylon' },
      { sec: 23.0  * secPerBeat, freq: N.A4,      vel: 0.80, pan: -0.05, dur: 1.8 * secPerBeat, inst: 'feltPiano' }
    );

    // --- BAR 7 (Beats 24-28): Bm -> E (Tab Bar 19 emotional bridge) ---
    addNylonRoll(24.0, [N.B2, N.Fsharp3, N.B3, N.D4], 0.60, 2.0);
    addNylonRoll(26.0, [N.E2, N.E3, N.Gsharp3, N.B3], 0.58, 2.0);
    events.push(
      { sec: 24.5 * secPerBeat, freq: N.Fsharp4, vel: 0.84, pan: -0.15, dur: 1.8 * secPerBeat, inst: 'feltPiano' },
      { sec: 25.5 * secPerBeat, freq: N.A4,      vel: 0.86, pan:  0.15, dur: 1.8 * secPerBeat, inst: 'feltPiano' },
      { sec: 26.5 * secPerBeat, freq: N.Gsharp4, vel: 0.82, pan:  0.22, dur: 2.2 * secPerBeat, inst: 'feltPiano' },
      { sec: 26.5 * secPerBeat, freq: N.Gsharp4, vel: 0.40, pan: -0.18, dur: 2.2 * secPerBeat, inst: 'celesta' }
    );

    // --- BAR 8 (Beats 28-32): A -> D -> Gmaj7 Warm Resolution ---
    addNylonRoll(28.0, [N.A2, N.E3, N.A3, N.Csharp4], 0.58, 1.8);
    addNylonRoll(30.0, [N.G2, N.D3, N.B3, N.Fsharp4], 0.60, 2.0);
    events.push(
      { sec: 28.5 * secPerBeat, freq: N.A4,      vel: 0.85, pan: -0.12, dur: 1.8 * secPerBeat, inst: 'feltPiano' },
      { sec: 29.5 * secPerBeat, freq: N.Fsharp4, vel: 0.80, pan:  0.16, dur: 1.8 * secPerBeat, inst: 'feltPiano' },
      { sec: 30.5 * secPerBeat, freq: N.D4,      vel: 0.76, pan: -0.10, dur: 2.0 * secPerBeat, inst: 'nylon' },
      { sec: 31.2 * secPerBeat, freq: N.E4,      vel: 0.78, pan:  0.00, dur: 2.4 * secPerBeat, inst: 'feltPiano' }
    );

    // Bowed Solo Cello & Warm Viola Section (Swells across Bars 3-8)
    bowedList.push(
      { sec: 8.0  * secPerBeat, dur: 4.0 * secPerBeat, freqs: [N.E2, N.B3, N.G3],      amp: 0.24, isCello: true },
      { sec: 12.0 * secPerBeat, dur: 4.0 * secPerBeat, freqs: [N.G2, N.D3, N.Fsharp3], amp: 0.28, isCello: true },
      { sec: 16.0 * secPerBeat, dur: 4.0 * secPerBeat, freqs: [N.E2, N.G3, N.B3],      amp: 0.32, isCello: true },
      { sec: 20.0 * secPerBeat, dur: 4.0 * secPerBeat, freqs: [N.G2, N.D3, N.A3],      amp: 0.32, isCello: true },
      { sec: 24.0 * secPerBeat, dur: 4.0 * secPerBeat, freqs: [N.B2, N.Fsharp3, N.D4], amp: 0.34, isCello: true },
      { sec: 28.0 * secPerBeat, dur: 4.0 * secPerBeat, freqs: [N.A2, N.E3, N.Csharp4], amp: 0.30, isCello: true }
    );

  } else if (mode === 'lullaby') {
    // =====================================================================
    // 🟩 C418 - "SUBWOOFER LULLABY" (Juno Pad + Nylon Ostinato + Felt Piano + Celesta)
    // =====================================================================
    const tScale = cycleSec / 24.0;
    bowedList.push(
      { sec: 0.0  * tScale, dur: 12.0 * tScale, freqs: [N.C3, N.G3, N.B3, N.E4], amp: 0.34, isCello: false },
      { sec: 12.0 * tScale, dur: 12.0 * tScale, freqs: [N.F2, N.C3, N.A3, N.E4], amp: 0.34, isCello: false }
    );

    const ostPattern1 = [N.G3, N.B3, N.C4, N.B3];
    const ostPattern2 = [N.A3, N.C4, N.E4, N.C4];
    for (let step = 0; step < 32; step++) {
      const sec = step * 0.75 * tScale;
      const f = step < 16 ? ostPattern1[step % 4] : ostPattern2[step % 4];
      events.push({
        sec,
        freq: f,
        vel: 0.44 + ((step % 4 === 0) ? 0.08 : 0),
        pan: (step % 2 === 0) ? -0.22 : 0.22,
        dur: 1.45 * tScale,
        inst: step % 2 === 0 ? 'nylon' : 'feltPiano'
      });
    }

    const lullabyLead = [
      { sec: 1.50,  freq: N.C5, vel: 0.88, pan:  0.18, dur: 2.2 },
      { sec: 3.00,  freq: N.D5, vel: 0.82, pan: -0.15, dur: 1.2 },
      { sec: 3.75,  freq: N.D5, vel: 0.78, pan: -0.12, dur: 1.2 },
      { sec: 4.50,  freq: N.E5, vel: 0.92, pan:  0.25, dur: 1.3 },
      { sec: 5.25,  freq: N.E5, vel: 0.86, pan:  0.20, dur: 1.3 },
      { sec: 6.00,  freq: N.D5, vel: 0.82, pan: -0.18, dur: 1.2 },
      { sec: 6.75,  freq: N.D5, vel: 0.78, pan: -0.14, dur: 1.2 },
      { sec: 7.50,  freq: N.B4, vel: 0.84, pan:  0.15, dur: 1.4 },
      { sec: 8.25,  freq: N.C5, vel: 0.90, pan: -0.20, dur: 1.5 },
      { sec: 9.00,  freq: N.B4, vel: 0.82, pan:  0.16, dur: 1.4 },
      { sec: 9.75,  freq: N.G4, vel: 0.86, pan: -0.10, dur: 3.2 },
      { sec: 13.50, freq: N.B4, vel: 0.84, pan:  0.18, dur: 1.2 },
      { sec: 14.25, freq: N.B4, vel: 0.80, pan:  0.14, dur: 1.2 },
      { sec: 15.00, freq: N.E5, vel: 0.94, pan: -0.24, dur: 2.2 },
      { sec: 16.50, freq: N.D5, vel: 0.88, pan:  0.20, dur: 2.8 },
      { sec: 18.75, freq: N.G4, vel: 0.78, pan: -0.18, dur: 1.2 },
      { sec: 19.50, freq: N.A4, vel: 0.82, pan:  0.12, dur: 1.2 },
      { sec: 20.25, freq: N.B4, vel: 0.86, pan: -0.15, dur: 1.4 },
      { sec: 21.00, freq: N.C5, vel: 0.90, pan:  0.20, dur: 2.2 },
      { sec: 22.50, freq: N.E4, vel: 0.80, pan:  0.00, dur: 3.0 }
    ];
    lullabyLead.forEach((m, idx) => {
      events.push({ ...m, sec: m.sec * tScale, dur: m.dur * tScale, inst: 'feltPiano' });
      if (idx % 3 === 0) {
        events.push({ ...m, sec: m.sec * tScale + 0.01, vel: m.vel * 0.45, dur: m.dur * tScale, inst: 'celesta' });
      }
    });

  } else if (mode === 'wethands') {
    // =====================================================================
    // 💧 C418 - "WET HANDS" (Nylon Guitar + Felt Piano Interlocking Arpeggios + Cello)
    // =====================================================================
    const tScale = cycleSec / 24.0;
    const wetNotes = [
      { sec: 0.20, freq: N.D3,      vel: 0.78, pan: -0.28, dur: 5.2, inst: 'nylon' },
      { sec: 0.80, freq: N.A3,      vel: 0.62, pan: -0.14, dur: 4.5, inst: 'nylon' },
      { sec: 1.40, freq: N.E4,      vel: 0.68, pan:  0.08, dur: 4.0, inst: 'feltPiano' },
      { sec: 2.00, freq: N.Fsharp4, vel: 0.74, pan:  0.18, dur: 3.8, inst: 'nylon' },
      { sec: 2.60, freq: N.A4,      vel: 0.82, pan: -0.12, dur: 3.4, inst: 'feltPiano' },
      { sec: 3.20, freq: N.Csharp5, vel: 0.90, pan:  0.26, dur: 3.2, inst: 'feltPiano' },
      { sec: 4.10, freq: N.B4,      vel: 0.84, pan: -0.18, dur: 2.6, inst: 'nylon' },
      { sec: 4.95, freq: N.A4,      vel: 0.78, pan:  0.12, dur: 2.6, inst: 'feltPiano' },
      { sec: 6.20,  freq: N.A2,      vel: 0.80, pan: -0.30, dur: 5.2, inst: 'nylon' },
      { sec: 6.80,  freq: N.E3,      vel: 0.62, pan: -0.12, dur: 4.5, inst: 'nylon' },
      { sec: 7.40,  freq: N.B3,      vel: 0.68, pan:  0.10, dur: 4.0, inst: 'feltPiano' },
      { sec: 8.00,  freq: N.Csharp4, vel: 0.74, pan:  0.20, dur: 3.8, inst: 'nylon' },
      { sec: 8.60,  freq: N.E4,      vel: 0.82, pan: -0.15, dur: 3.4, inst: 'feltPiano' },
      { sec: 9.20,  freq: N.A4,      vel: 0.90, pan:  0.24, dur: 3.2, inst: 'feltPiano' },
      { sec: 10.10, freq: N.Gsharp4, vel: 0.84, pan: -0.20, dur: 2.6, inst: 'nylon' },
      { sec: 10.95, freq: N.E4,      vel: 0.78, pan:  0.10, dur: 2.6, inst: 'feltPiano' },
      { sec: 12.20, freq: N.B2,      vel: 0.78, pan: -0.26, dur: 5.0, inst: 'nylon' },
      { sec: 12.80, freq: N.Fsharp3, vel: 0.62, pan: -0.10, dur: 4.4, inst: 'nylon' },
      { sec: 13.40, freq: N.A3,      vel: 0.66, pan:  0.12, dur: 4.0, inst: 'feltPiano' },
      { sec: 14.00, freq: N.D4,      vel: 0.82, pan:  0.22, dur: 3.4, inst: 'nylon' },
      { sec: 14.65, freq: N.E4,      vel: 0.86, pan: -0.18, dur: 3.2, inst: 'feltPiano' },
      { sec: 15.30, freq: N.Fsharp4, vel: 0.92, pan:  0.25, dur: 3.2, inst: 'feltPiano' },
      { sec: 16.20, freq: N.A4,      vel: 0.88, pan: -0.15, dur: 2.8, inst: 'nylon' },
      { sec: 17.05, freq: N.E4,      vel: 0.80, pan:  0.15, dur: 2.6, inst: 'feltPiano' },
      { sec: 18.20, freq: N.D3,      vel: 0.78, pan: -0.25, dur: 5.2, inst: 'nylon' },
      { sec: 18.80, freq: N.A3,      vel: 0.62, pan: -0.08, dur: 4.5, inst: 'nylon' },
      { sec: 19.40, freq: N.Csharp4, vel: 0.72, pan:  0.14, dur: 4.0, inst: 'feltPiano' },
      { sec: 20.05, freq: N.Fsharp4, vel: 0.86, pan:  0.22, dur: 3.4, inst: 'feltPiano' },
      { sec: 20.80, freq: N.E4,      vel: 0.84, pan: -0.16, dur: 3.2, inst: 'nylon' },
      { sec: 21.60, freq: N.Csharp4, vel: 0.78, pan:  0.12, dur: 3.0, inst: 'feltPiano' },
      { sec: 22.40, freq: N.B3,      vel: 0.74, pan: -0.10, dur: 2.8, inst: 'nylon' },
      { sec: 23.15, freq: N.A3,      vel: 0.72, pan:  0.00, dur: 2.8, inst: 'feltPiano' }
    ];
    wetNotes.forEach(n => events.push({ ...n, sec: n.sec * tScale, dur: n.dur * tScale }));
    bowedList.push(
      { sec: 12.0 * tScale, dur: 6.0 * tScale, freqs: [N.B2, N.Fsharp3, N.D4], amp: 0.25, isCello: true },
      { sec: 18.0 * tScale, dur: 6.0 * tScale, freqs: [N.D3, N.A3, N.Fsharp4], amp: 0.25, isCello: true }
    );
  }

  // --- 1. RENDER BOWED SOLO CELLO / VIOLA & WARM JUNO PAD ---
  bowedList.forEach(pad => {
    const startIdx = Math.floor(pad.sec * sr);
    const padSamples = Math.floor(pad.dur * sr);
    const attSamples = Math.floor(padSamples * 0.30);
    const relSamples = Math.floor(padSamples * 0.32);

    pad.freqs.forEach((f, fIdx) => {
      const pan = (fIdx % 2 === 0 ? -1 : 1) * (0.20 + fIdx * 0.08);
      const voiceAmp = pad.isCello ? (fIdx === 0 ? 0.26 : 0.17) : (pad.amp * 0.35);
      const gL = Math.cos((pan + 1) * Math.PI / 4) * voiceAmp;
      const gR = Math.sin((pan + 1) * Math.PI / 4) * voiceAmp;

      // 3-oscillator ensemble detuning
      const f1 = f * Math.pow(2, -8 / 1200);
      const f2 = f;
      const f3 = f * Math.pow(2, +8 / 1200);
      let p1 = Math.random(), p2 = Math.random(), p3 = Math.random();
      let lpL = 0, lpR = 0;

      for (let i = 0; i < padSamples; i++) {
        const cIdx = (startIdx + i) % numSamples;
        const t = i / sr;

        let env = 1.0;
        if (i < attSamples) {
          env = 0.5 * (1.0 - Math.cos(Math.PI * (i / attSamples)));
        } else if (i > padSamples - relSamples) {
          const rem = (padSamples - i) / relSamples;
          env = 0.5 * (1.0 - Math.cos(Math.PI * Math.max(0, rem)));
        }

        if (pad.isCello) {
          // Expressive 5.2 Hz cello finger vibrato after bow settles
          const vib = 1.0 + (0.0022 * Math.min(1.0, t / 0.8) * Math.sin(2 * Math.PI * 5.2 * t));
          p1 = (p1 + (f1 * vib) / sr) % 1.0;
          p2 = (p2 + (f2 * vib) / sr) % 1.0;
          p3 = (p3 + (f3 * vib) / sr) % 1.0;

          const saw1 = 2.0 * p1 - 1.0;
          const saw2 = 2.0 * p2 - 1.0;
          const saw3 = 2.0 * p3 - 1.0;

          const rawL = saw1 * 0.44 + saw2 * 0.36 + saw3 * 0.20;
          const rawR = saw3 * 0.44 + saw2 * 0.36 + saw1 * 0.20;

          const cutoff = 310 + 340 * env;
          const alpha = (2 * Math.PI * cutoff) / (sr + 2 * Math.PI * cutoff);
          lpL += alpha * (rawL - lpL);
          lpR += alpha * (rawR - lpR);

          mL[cIdx] += lpL * env * gL;
          mR[cIdx] += lpR * env * gR;
        } else {
          // Warm Analog Juno Sub-Pad
          const oscL = Math.sin(2 * Math.PI * (f - 0.30) * t) + 0.25 * Math.sin(2 * Math.PI * f * 0.5 * t);
          const oscR = Math.sin(2 * Math.PI * (f + 0.30) * t) + 0.25 * Math.sin(2 * Math.PI * f * 0.5 * t);
          mL[cIdx] += oscL * env * gL;
          mR[cIdx] += oscR * env * gR;
        }
      }
    });
  });

  // --- 2. RENDER NYLON GUITAR, FELT PIANO & GLASS CELESTA ---
  events.forEach(ev => {
    const startIdx = Math.floor(ev.sec * sr);
    const freq = ev.freq;
    const inst = ev.inst || 'feltPiano';
    const decaySec = ev.dur || 3.2;
    const noteSamples = Math.floor(sr * Math.min(BLOCK_SECONDS - 0.2, decaySec * 1.35));
    const fadeOutSamples = Math.floor(sr * 0.28);

    const gainL = Math.cos((ev.pan + 1) * Math.PI / 4) * ev.vel;
    const gainR = Math.sin((ev.pan + 1) * Math.PI / 4) * ev.vel;

    const p0 = Math.random() * Math.PI * 2;
    const p1 = Math.random() * Math.PI * 2;
    const p2 = Math.random() * Math.PI * 2;

    let lpL = 0, lpR = 0;
    let pluckLp = 0;

    for (let i = 0; i < noteSamples; i++) {
      const cIdx = (startIdx + i) % numSamples;
      const t = i / sr;

      let tailWin = 1.0;
      if (i > noteSamples - fadeOutSamples) {
        const rem = (noteSamples - i) / fadeOutSamples;
        tailWin = 0.5 * (1.0 - Math.cos(Math.PI * Math.max(0, rem)));
      }

      if (inst === 'nylon') {
        // Acoustic Nylon Guitar: Fast 6ms finger pluck + rich 2nd/3rd wood harmonics + fast brightness decay
        const attack = t < 0.006 ? (t / 0.006) : 1.0;
        const envBody = attack * (0.55 * Math.exp(-t / (decaySec * 0.24)) + 0.45 * Math.exp(-t / (decaySec * 0.58))) * tailWin;
        const envH2 = attack * Math.exp(-t / (decaySec * 0.22)) * tailWin;
        const envH3 = attack * Math.exp(-t / (decaySec * 0.10)) * tailWin;

        let fingerPluck = 0;
        if (t < 0.009) {
          pluckLp += 0.32 * ((Math.random() * 2 - 1) - pluckLp);
          fingerPluck = pluckLp * 0.18 * Math.sin((t / 0.009) * Math.PI);
        }

        const w1 = Math.sin(2 * Math.PI * freq * t + p0);
        const w2 = Math.sin(2 * Math.PI * (freq * 2.0008) * t + p1) * 0.36 * envH2;
        const w3 = Math.sin(2 * Math.PI * (freq * 3.002) * t + p2) * 0.14 * envH3;
        const bodyRes = Math.sin(2 * Math.PI * (freq * 0.5) * t) * 0.22 * envBody;

        const raw = (w1 * 0.65 * envBody) + w2 + w3 + bodyRes + fingerPluck;
        const cutoff = 320 + 1650 * Math.exp(-t / 0.38);
        const alpha = (2 * Math.PI * cutoff) / (sr + 2 * Math.PI * cutoff);
        lpL += alpha * (raw - lpL);

        mL[cIdx] += lpL * gainL;
        mR[cIdx] += lpL * gainR;

      } else if (inst === 'celesta') {
        // C418 Glass Celesta / Rhodes Tine Chime
        const attack = t < 0.008 ? (t / 0.008) : 1.0;
        const envBell = attack * Math.exp(-t / (decaySec * 0.42)) * tailWin;
        const envTine = attack * Math.exp(-t / 0.18);

        const fund = Math.sin(2 * Math.PI * freq * t + p0) * 0.55 * envBell;
        const tine = Math.sin(2 * Math.PI * (freq * 4.0) * t + p1) * 0.22 * envTine;
        const chime = Math.sin(2 * Math.PI * (freq * 5.98) * t + p2) * 0.08 * envTine;

        const sig = fund + tine + chime;
        mL[cIdx] += sig * gainL;
        mR[cIdx] += sig * gainR;

      } else {
        // Intimate Felt Upright Piano (3-string unison + keybed thump + felt damper LPF)
        const attack = t < 0.032 ? 0.5 * (1.0 - Math.cos(Math.PI * (t / 0.032))) : 1.0;
        const envMain = attack * (0.45 * Math.exp(-t / (decaySec * 0.22)) + 0.55 * Math.exp(-t / (decaySec * 0.65))) * tailWin;
        const envH2 = attack * Math.exp(-t / (decaySec * 0.25)) * tailWin;

        const sC = Math.sin(2 * Math.PI * freq * t + p0);
        const sL = Math.sin(2 * Math.PI * (freq - 0.32) * t + p1);
        const sR = Math.sin(2 * Math.PI * (freq + 0.32) * t + p2);
        const h2 = Math.sin(2 * Math.PI * (freq * 2.001) * t) * 0.15 * envH2;
        const sub = Math.sin(2 * Math.PI * (freq * 0.5) * t) * 0.26 * envMain;

        let thump = 0;
        if (t < 0.018) {
          pluckLp += 0.18 * ((Math.random() * 2 - 1) - pluckLp);
          thump = (pluckLp * 0.12 + Math.sin(2 * Math.PI * 112 * t) * 0.08) * Math.sin((t / 0.018) * Math.PI);
        }

        const rawL = ((sC * 0.38 + sL * 0.24) * envMain) + h2 + sub + thump;
        const rawR = ((sC * 0.38 + sR * 0.24) * envMain) + h2 + sub + thump;

        const cutoff = 260 + 880 * Math.exp(-t / 0.65);
        const alpha = (2 * Math.PI * cutoff) / (sr + 2 * Math.PI * cutoff);
        lpL += alpha * (rawL - lpL);
        lpR += alpha * (rawR - lpR);

        mL[cIdx] += lpL * gainL;
        mR[cIdx] += lpR * gainR;
      }
    }
  });

  // --- 3. DARK CAVERN CONCERT HALL REVERB (1650 Hz LPF) ---
  const tap1 = Math.floor(sr * 0.145);
  const tap2 = Math.floor(sr * 0.315);
  const tap3 = Math.floor(sr * 0.505);
  const tap4 = Math.floor(sr * 0.740);
  const lpAlpha = (2 * Math.PI * 1650) / (sr + 2 * Math.PI * 1650);

  let revL = 0, revR = 0;
  let filtL = 0, filtR = 0;
  const masterMusicScale = musicGainNorm * 0.34;

  const warmup = Math.floor(sr * 2.0);
  for (let pass = 0; pass < numSamples + warmup; pass++) {
    const i = pass % numSamples;
    const i1 = (i - tap1 + numSamples) % numSamples;
    const i2 = (i - tap2 + numSamples) % numSamples;
    const i3 = (i - tap3 + numSamples) % numSamples;
    const i4 = (i - tap4 + numSamples) % numSamples;

    const echoL = mR[i1] * 0.44 + mL[i2] * 0.32 + mR[i3] * 0.22 + mL[i4] * 0.14;
    const echoR = mL[i1] * 0.44 + mR[i2] * 0.32 + mL[i3] * 0.22 + mR[i4] * 0.14;

    revL += 0.20 * (echoL - revL);
    revR += 0.20 * (echoR - revR);

    filtL += lpAlpha * ((mL[i] + revL * 0.50) - filtL);
    filtR += lpAlpha * ((mR[i] + revR * 0.50) - filtR);

    if (pass >= warmup) {
      chL[i] += filtL * masterMusicScale;
      chR[i] += filtR * masterMusicScale;
    }
  }
}

// --- 4. LOCATION-ACCURATE, SURFACE-DOMINANT RAIN WAV GENERATOR ---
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

  function addPhysicalDrop(startIdx, startFreq, endFreq, decaySec, amp, gainL, gainR, snapMix = 0) {
    const samples = Math.floor(sr * decaySec * 2.3);
    const f0 = Math.min(sr * 0.44, startFreq * airDamp);
    const f1 = Math.min(sr * 0.44, endFreq * airDamp);
    const attackSamples = Math.max(4, Math.floor(sr * 0.0018));
    const snapSamples = Math.floor(sr * 0.0022);
    const decayStep = Math.exp(-1 / (sr * decaySec * 0.40));
    let envDecay = 1.0, phase = 0, snapLp = 0;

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
      chL[idx] += s * gainL; chR[idx] += s * gainR;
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
        chL[idx] += s * (1 - pan * 0.75); chR[idx] += s * (0.25 + pan * 0.75);
      }
    }

    activeList.forEach(surfKey => {
      const hits = Math.floor(640 * foliageNorm * timeScale);
      for (let n = 0; n < hits; n++) {
        const startIdx = Math.floor(Math.random() * numSamples);
        const pan = (Math.random() * 2 - 1) * 0.82;
        const gainL = Math.cos((pan + 1) * Math.PI / 4);
        const gainR = Math.sin((pan + 1) * Math.PI / 4);
        const vel = (0.35 + 0.65 * Math.pow(Math.random(), 1.25)) * baseSurfaceGain;
        const baseF = surfKey === 'glass' ? 1550 : (surfKey === 'puddle' ? 290 : 480);
        addPhysicalDrop(startIdx, baseF + Math.random() * 380, baseF * 0.45, 0.022, 0.16 * vel, gainL, gainR, 0.5);
      }
    });
  }

  // --- LOCATION-SPECIFIC 3D SPATIAL REVERB ---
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

  // --- LAYER IN 5-INSTRUMENT C418 MINECRAFT ENSEMBLE ---
  const activeC418 = window.currentC418Mode || currentC418Mode;
  const activeC418Vol = window.currentC418Vol || currentC418Vol;
  if (activeC418 && activeC418 !== 'off') {
    synthesizeC418AmbientIntoBuffers(chL, chR, sr, activeC418, activeC418Vol / 100);
  }

  // --- EMBEDDED THUNDER ---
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

  // WAV Encoding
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

// --- 6. HARDENED AUDIO WATCHDOGS ---
function ensureRainPlaying() {
  if (!isPlaying || isSwappingRainSource || isTransitioningWakeLock) return;
  if (!rainPlayer.src && currentRainBlobUrl) rainPlayer.src = currentRainBlobUrl;
  rainPlayer.volume = getTargetRainVolume();
  if (rainPlayer.paused || rainPlayer.ended) {
    const p = rainPlayer.play();
    if (p !== undefined) p.catch(() => {});
  }
}

rainPlayer.addEventListener('pause', () => {
  if (isPlaying && !isSwappingRainSource && !isTransitioningWakeLock && document.visibilityState === 'visible') {
    setTimeout(ensureRainPlaying, 80);
  }
});
rainPlayer.addEventListener('ended', () => {
  if (isPlaying) {
    rainPlayer.currentTime = 0;
    const p = rainPlayer.play();
    if (p !== undefined) p.catch(() => {});
  }
});
rainPlayer.addEventListener('stalled', () => { if (isPlaying) setTimeout(ensureRainPlaying, 50); });
rainPlayer.addEventListener('waiting', () => { if (isPlaying) setTimeout(ensureRainPlaying, 75); });
rainPlayer.addEventListener('error', () => {
  if (isPlaying && !isSwappingRainSource && typeof rebuildRainTrackNow === 'function') {
    setTimeout(() => rebuildRainTrackNow(true), 150);
  }
});
rainPlayer.addEventListener('playing', () => {
  if (currentRainBlobUrl) trackedRainBlobUrls.add(currentRainBlobUrl);
  if (previousRainBlobUrl && previousRainBlobUrl !== currentRainBlobUrl) {
    trackedRainBlobUrls.add(previousRainBlobUrl);
    previousRainBlobUrl = null;
  }
  cleanupStaleBlobUrls(trackedRainBlobUrls, currentRainBlobUrl);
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

  const numSegments = mode === 'storm' ? 20 : (mode === 'rolling' ? 16 : 12);
  const segments = [];
  let cursorSec = mode === 'storm' ? 0.05 : 0.18;
  for (let s = 0; s < numSegments; s++) {
    const normIdx = s / numSegments;
    const startCutoff = mode === 'distant' ? (155 - normIdx * 95) : (mode === 'storm' ? (1950 * Math.pow(0.18, normIdx) + 58) : (780 * Math.pow(0.24, normIdx) + 50));
    segments.push({
      startIdx: Math.floor(cursorSec * sr),
      attackSamples: Math.max(8, Math.floor((0.02 + normIdx * 0.18) * sr)),
      decaySec: 0.28 + normIdx * 1.05,
      amp: Math.pow(1.0 - normIdx * 0.68, 1.3) * 0.85,
      fStart: startCutoff * (0.72 + 0.38 * proximity),
      fEnd: Math.max(32, startCutoff * 0.26),
      boomStartHz: 75 * (1.0 - normIdx * 0.35),
      boomEndHz: 28,
      pan: Math.max(-0.9, Math.min(0.9, startPan + (endPan - startPan) * normIdx))
    });
    cursorSec += 0.09 + normIdx * 0.38;
    if (cursorSec > maxDurationSec - 1.4) break;
  }

  let brownL = 0, brownR = 0, svfLowL = 0, svfBandL = 0, svfLowR = 0, svfBandR = 0;
  segments.forEach((seg, sIdx) => {
    const segSamples = Math.floor((seg.attackSamples / sr + seg.decaySec * 2.5) * sr);
    const gainL = Math.cos((seg.pan + 1) * Math.PI / 4);
    const gainR = Math.sin((seg.pan + 1) * Math.PI / 4);
    const decayRate = Math.exp(-1 / (sr * seg.decaySec * 0.44));
    let envDecay = 1.0, boomPhase = 0;

    for (let i = 0; i < segSamples; i++) {
      const idx = seg.startIdx + i;
      if (idx >= durSamples) break;
      const prog = i / segSamples;
      const currCutoff = seg.fEnd + (seg.fStart - seg.fEnd) * Math.pow(1.0 - prog, 1.9);
      const f = Math.min(0.62, 2 * Math.sin((Math.PI * currCutoff) / sr));
      const wL = Math.random() * 2 - 1, wR = Math.random() * 2 - 1;
      brownL = (brownL + wL * 0.12) * 0.988;
      brownR = (brownR + wR * 0.12) * 0.988;

      svfLowL += f * svfBandL; svfBandL += f * (brownL - svfLowL - 0.68 * svfBandL);
      svfLowR += f * svfBandR; svfBandR += f * (brownR - svfLowR - 0.68 * svfBandR);

      const env = i < seg.attackSamples ? 0.5 * (1.0 - Math.cos(Math.PI * (i / seg.attackSamples))) : (envDecay *= decayRate);
      const instBoomFreq = seg.boomEndHz + (seg.boomStartHz - seg.boomEndHz) * Math.exp(-prog * 4.2);
      boomPhase += (2 * Math.PI * instBoomFreq) / sr;
      const subBoom = Math.sin(boomPhase) * 0.32 * env * Math.exp(-prog * 2.1);

      tL[idx] += (svfLowL * 1.5 + subBoom) * seg.amp * env * gainL;
      tR[idx] += (svfLowR * 1.5 + subBoom) * seg.amp * env * gainR;
    }
  });

  const masterScale = (mode === 'storm' ? 0.96 : (mode === 'rolling' ? 0.80 : 0.62)) * (0.70 + depthNorm * 0.48);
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
// 8. C418 MUSIC DOCK & THUNDER DOCK
// =========================================================================
var c418VolDebounce = null;
var thunderVolDebounce = null;

function ensureC418MusicBarExists() {
  synthPanel = synthPanel || document.getElementById('synthPanel');
  if (!synthPanel) return;
  const trackTitles = {
    off: 'Rain Only',
    lullaby: 'C418 - Subwoofer Lullaby (Ensemble)',
    sweden: 'C418 - Sweden (Nylon, Piano & Cello)',
    wethands: 'C418 - Wet Hands (Guitar & Piano)'
  };
  let bar = document.getElementById('c418ControlBar');
  if (!bar) {
    const natureBarEl = synthPanel.querySelector('.nature-bar');
    bar = document.createElement('div');
    bar.className = 'theme-bar c418-dock';
    bar.id = 'c418ControlBar';
    bar.innerHTML = `
      <div class="thunder-header-row">
        <div class="thunder-title-badge">
          <span>🎻 Minecraft C418 Ensemble</span>
          <span class="thunder-mode-sub" id="c418ModeDesc">(${trackTitles[currentC418Mode] || 'C418 - Sweden'})</span>
        </div>
      </div>
      <div class="thunder-grid-pills" id="c418PillsGroup">
        <button type="button" class="thunder-pill-btn" data-c418="off">
          <span class="t-icon">🔇</span><span>Off</span>
        </button>
        <button type="button" class="thunder-pill-btn" data-c418="lullaby">
          <span class="t-icon">🟩</span><span>Lullaby</span>
        </button>
        <button type="button" class="thunder-pill-btn" data-c418="sweden">
          <span class="t-icon">🏔️</span><span>Sweden</span>
        </button>
        <button type="button" class="thunder-pill-btn" data-c418="wethands">
          <span class="t-icon">💧</span><span>Wet Hands</span>
        </button>
      </div>
      <div class="thunder-vol-row ${currentC418Mode === 'off' ? 'hidden-row' : ''}" id="c418VolRow">
        <span>🎵 Ensemble Mix</span>
        <input type="range" id="c418VolSlider" min="10" max="100" step="5" value="${currentC418Vol}">
        <span id="val-c418-vol" style="min-width:34px;text-align:right;font-weight:700;color:var(--status-active);">${currentC418Vol}%</span>
      </div>
    `;
    if (natureBarEl && natureBarEl.parentNode) {
      natureBarEl.parentNode.insertBefore(bar, natureBarEl.nextSibling);
    } else {
      synthPanel.appendChild(bar);
    }
  }

  const descEl = document.getElementById('c418ModeDesc');
  const volRowEl = document.getElementById('c418VolRow');
  const cVolSlider = document.getElementById('c418VolSlider');
  const cVolLabel = document.getElementById('val-c418-vol');

  function updateC418UI() {
    bar.querySelectorAll('[data-c418]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-c418') === currentC418Mode);
    });
    if (descEl) descEl.textContent = `(${trackTitles[currentC418Mode] || 'Rain Only'})`;
    if (volRowEl) volRowEl.classList.toggle('hidden-row', currentC418Mode === 'off');
    if (cVolSlider) cVolSlider.value = currentC418Vol;
    if (cVolLabel) cVolLabel.textContent = `${currentC418Vol}%`;
  }

  if (!bar.dataset.c418Bound) {
    bar.dataset.c418Bound = 'true';
    bar.addEventListener('click', (e) => {
      const modeBtn = e.target.closest('[data-c418]');
      if (!modeBtn) return;
      triggerHaptic([35]);
      currentC418Mode = modeBtn.getAttribute('data-c418') || 'off';
      window.currentC418Mode = currentC418Mode;
      try { localStorage.setItem(STORAGE_KEYS.C418_MODE, currentC418Mode); } catch (err) {}
      updateC418UI();
      if (typeof rebuildRainTrackNow === 'function') rebuildRainTrackNow(true);
      if (currentC418Mode !== 'off' && !isPlaying && powerBtn) powerBtn.click();
    });
  }

  if (cVolSlider && !cVolSlider.dataset.c418Bound) {
    cVolSlider.dataset.c418Bound = 'true';
    cVolSlider.addEventListener('input', () => {
      currentC418Vol = Number(cVolSlider.value);
      window.currentC418Vol = currentC418Vol;
      if (cVolLabel) cVolLabel.textContent = `${currentC418Vol}%`;
      try { localStorage.setItem(STORAGE_KEYS.C418_VOL, String(currentC418Vol)); } catch (e) {}
      clearTimeout(c418VolDebounce);
      c418VolDebounce = setTimeout(() => {
        if (typeof rebuildRainTrackNow === 'function') rebuildRainTrackNow(true);
      }, 220);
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
  if (!bar) {
    const c418BarEl = document.getElementById('c418ControlBar') || synthPanel.querySelector('.nature-bar');
    bar = document.createElement('div');
    bar.className = 'theme-bar thunder-dock';
    bar.id = 'thunderControlBar';
    bar.innerHTML = `
      <div class="thunder-header-row">
        <div class="thunder-title-badge">
          <span>⛈️ Lightning & Thunder</span>
          <span class="thunder-mode-sub" id="thunderModeDesc">(${modeDescriptions[currentThunderMode] || 'Silent Sky'})</span>
        </div>
        <button type="button" class="thunder-strike-cta" id="manualThunderStrikeBtn">⚡ Strike Now</button>
      </div>
      <div class="thunder-grid-pills" id="thunderPillsGroup">
        <button type="button" class="thunder-pill-btn" data-thunder="off"><span class="t-icon">🔇</span><span>Off</span></button>
        <button type="button" class="thunder-pill-btn" data-thunder="distant"><span class="t-icon">🕯️</span><span>Distant</span></button>
        <button type="button" class="thunder-pill-btn" data-thunder="rolling"><span class="t-icon">🌩️</span><span>Rolling</span></button>
        <button type="button" class="thunder-pill-btn" data-thunder="storm"><span class="t-icon">⛈️</span><span>Storm</span></button>
      </div>
      <div class="thunder-vol-row ${currentThunderMode === 'off' ? 'hidden-row' : ''}" id="thunderVolRow">
        <span>🌩️ Thunder Intensity</span>
        <input type="range" id="thunderVolSlider" min="10" max="100" step="5" value="${currentThunderVol}">
        <span id="val-thunder-vol" style="min-width:34px;text-align:right;font-weight:700;color:var(--status-active);">${currentThunderVol}%</span>
      </div>
    `;
    if (c418BarEl && c418BarEl.parentNode) {
      c418BarEl.parentNode.insertBefore(bar, c418BarEl.nextSibling);
    } else {
      synthPanel.appendChild(bar);
    }
  }

  const descEl = document.getElementById('thunderModeDesc');
  const volRowEl = document.getElementById('thunderVolRow');
  const tVolSlider = document.getElementById('thunderVolSlider');
  const tVolLabel = document.getElementById('val-thunder-vol');

  function updateThunderUI() {
    bar.querySelectorAll('[data-thunder]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-thunder') === currentThunderMode);
    });
    if (descEl) descEl.textContent = `(${modeDescriptions[currentThunderMode] || 'Silent Sky'})`;
    if (volRowEl) volRowEl.classList.toggle('hidden-row', currentThunderMode === 'off');
    if (tVolSlider) tVolSlider.value = currentThunderVol;
    if (tVolLabel) tVolLabel.textContent = `${currentThunderVol}%`;
  }

  if (!bar.dataset.thunderBound) {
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
      clearTimeout(thunderVolDebounce);
      thunderVolDebounce = setTimeout(() => {
        if (typeof rebuildRainTrackNow === 'function') rebuildRainTrackNow(true);
      }, 250);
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

// --- 10. AUTO-MOUNT CONTROLS ---
function initAudioDpsControls() {
  ensureAudioOutputBarExists();
  ensureThunderBarExists();
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAudioDpsControls);
} else {
  initAudioDpsControls();
}
