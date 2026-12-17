// =========================================================================
// GENTLE NIGHT RAIN - OVERNIGHT LOCK-SCREEN SAFE ENGINE (ZERO-JS AUDIO)
// =========================================================================

// --- 1. HARDWARE MEDIA ANCHOR (8-SEC NON-ZERO SUB-AUDIBLE WAV) ---
// Mobile OSes (iOS/Android) detect all-zero WAVs as silence and kill the tab.
// Using an 8-second WAV with a tiny sub-audible dither signal forces the OS
// media daemon to treat the page as an active music player all night.
const silentAudio = document.getElementById('silentAudioAnchor');

function createKeepAliveWavURI() {
  const sampleRate = 8000;
  const durationSeconds = 8;
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = sampleRate * durationSeconds;
  const blockAlign = numChannels * bitsPerSample / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  function writeString(offset, string) {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  }

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  // Fill with low-level filtered noise + 30Hz sub-wave so OS never flags "digital zero"
  let lastVal = 0;
  for (let i = 0; i < numSamples; i++) {
    const white = (Math.random() * 2 - 1);
    lastVal = (lastVal + (0.04 * white)) / 1.04;
    const subSine = Math.sin((2 * Math.PI * 30 * i) / sampleRate);
    const sampleInt = Math.max(-32768, Math.min(32767, Math.floor((lastVal * 18) + (subSine * 12))));
    view.setInt16(44 + (i * 2), sampleInt, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return 'data:audio/wav;base64,' + btoa(binary);
}

if (silentAudio) {
  silentAudio.src = createKeepAliveWavURI();
  silentAudio.loop = true;
  silentAudio.volume = 0.02; // Audible to OS hardware check, imperceptible to human ear
}

// Hardware Media Element Heartbeat: fires even when screen is off!
if (silentAudio) {
  silentAudio.addEventListener('timeupdate', () => {
    if (isPlaying && audioCtx && audioCtx.state !== 'running') {
      audioCtx.resume().catch(() => {});
    }
    updateClockAndCheckAlarms();
  });

  silentAudio.addEventListener('pause', () => {
    // If OS briefly pauses media during lock transition while app is supposed to play, auto-recover
    if (isPlaying) {
      silentAudio.play().catch(() => {});
    }
  });
}

function setupMediaSession() {
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'Gentle Night Rain (Overnight Active)',
      artist: 'Spatial Rain & Smart Alarm',
      album: 'Ambient Sleep Space'
    });

    navigator.mediaSession.setActionHandler('play', () => {
      if (!isPlaying) powerBtn.click();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      if (isPlaying) powerBtn.click();
    });
  }
}

function startBackgroundAnchor() {
  if (!silentAudio) return;
  silentAudio.play().then(() => {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }
  }).catch(err => console.warn('Background audio anchor warning:', err));
}

function stopBackgroundAnchor() {
  if (!silentAudio) return;
  silentAudio.pause();
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'paused';
  }
}

// --- 2. BACKGROUND WEB WORKER HEARTBEAT (SURVIVES UI THREAD THROTTLING) ---
function startBackgroundWorkerClock() {
  try {
    const workerCode = `
      setInterval(() => {
        postMessage('tick');
      }, 1000);
    `;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    worker.onmessage = () => {
      updateClockAndCheckAlarms();
      if (isPlaying && audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    };
  } catch (e) {
    console.warn('Worker fallback to standard interval:', e);
  }
}

// --- 3. MOBILE WAKE LOCK & HAPTIC FEEDBACK ---
let wakeLockSentinel = null;
let wakeLockActive = false;
const wakeLockBtn = document.getElementById('wakeLockBtn');

async function requestWakeLock() {
  if ('wakeLock' in navigator) {
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockActive = true;
      wakeLockBtn.textContent = '⚡ Keep Screen ON';
      wakeLockBtn.classList.add('active-dark');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockActive = false;
        wakeLockBtn.textContent = '🔋 Screen Sleep: Allowed';
        wakeLockBtn.classList.remove('active-dark');
      });
    } catch (err) {
      console.warn('Wake Lock error:', err);
    }
  }
}

function releaseWakeLock() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release();
    wakeLockSentinel = null;
  }
  wakeLockActive = false;
  wakeLockBtn.textContent = '🔋 Screen Sleep: Allowed';
  wakeLockBtn.classList.remove('active-dark');
}

wakeLockBtn.addEventListener('click', () => {
  if (wakeLockActive) {
    releaseWakeLock();
  } else {
    requestWakeLock();
  }
});

document.addEventListener('visibilitychange', () => {
  if (isPlaying) {
    if (audioCtx && audioCtx.state !== 'running') {
      audioCtx.resume().catch(() => {});
    }
    if (silentAudio && silentAudio.paused) {
      silentAudio.play().catch(() => {});
    }
    if (document.visibilityState === 'visible') {
      requestWakeLock();
    }
  }
  updateClockAndCheckAlarms();
});

function triggerHaptic(pattern = [60]) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

// --- 4. MULTI-SOUND ALARM DEFINITIONS ---
const ALARM_SOUND_PROFILES = {
  bowls: {
    name: 'Tibetan Bowls',
    lowNotes: [216.00, 256.00, 288.00, 324.00, 384.00],
    highNotes: [432.00, 512.00, 576.00, 648.00],
    harmRatio: 2.01,
    decay: 4.2
  },
  chimes: {
    name: 'Golden Chimes',
    lowNotes: [261.63, 293.66, 329.63, 392.00, 440.00],
    highNotes: [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50],
    harmRatio: 2.0,
    decay: 3.4
  },
  harp: {
    name: 'Dawn Harp',
    lowNotes: [329.63, 392.00, 440.00, 493.88],
    highNotes: [659.25, 783.99, 880.00, 987.77, 1174.66],
    harmRatio: 3.0,
    decay: 2.2
  },
  gong: {
    name: 'Zen Gong',
    lowNotes: [110.00, 130.81, 146.83, 164.81],
    highNotes: [220.00, 261.63, 293.66, 329.63],
    harmRatio: 1.48,
    decay: 4.8
  }
};

// --- 5. MULTI-ALARM MANAGER & CLOCK ---
const clockTimeEl = document.getElementById('clockTime');
const clockSecondsEl = document.getElementById('clockSeconds');
const clockDateEl = document.getElementById('clockDate');
const clockZoneEl = document.getElementById('clockZone');

const fullscreenOverlay = document.getElementById('fullscreenAlarmOverlay');
const overlayClockTime = document.getElementById('overlayClockTime');
const overlaySwellText = document.getElementById('overlaySwellText');
const overlaySwellFill = document.getElementById('overlaySwellFill');
const giantSnoozeBtn = document.getElementById('giantSnoozeBtn');
const giantStopBtn = document.getElementById('giantStopBtn');

const alarmTimeInput = document.getElementById('alarmTimeInput');
const alarmSoundSelect = document.getElementById('alarmSoundSelect');
const addAlarmBtn = document.getElementById('addAlarmBtn');
const testAlarmBtn = document.getElementById('testAlarmBtn');
const testMaxVolBtn = document.getElementById('testMaxVolBtn');
const alarmsListEl = document.getElementById('alarmsList');

const SWELL_DURATION_SECONDS = 60;
let isAlarmRinging = false;
let isMaxVolPreview = false;
let maxVolTimeout = null;

let activeRingingAlarmId = null;
let activeRingingSound = 'chimes';
let swellUiInterval = null;
let alarmStartTimeMs = 0;
let alarmMasterBus = null;
let activeAlarmLoopSource = null;
let prebakedAlarmBuffers = {};

let alarms = [
  { id: 1, time: '07:00', sound: 'chimes', enabled: true, snoozeUntil: null, lastTriggeredKey: null }
];

function renderAlarms() {
  alarmsListEl.innerHTML = '';
  if (alarms.length === 0) {
    alarmsListEl.innerHTML = `<div style="font-size:0.68rem;color:var(--text-muted);text-align:center;padding:5px;">No alarms set</div>`;
    return;
  }

  const nowMs = Date.now();
  alarms.forEach(a => {
    const row = document.createElement('div');
    row.className = 'alarm-item';

    let snoozeText = '';
    if (a.snoozeUntil && a.snoozeUntil > nowMs) {
      const rem = Math.ceil((a.snoozeUntil - nowMs) / 1000);
      const m = Math.floor(rem / 60);
      const s = String(rem % 60).padStart(2, '0');
      snoozeText = `💤 ${m}:${s}`;
    }

    const soundLabel = ALARM_SOUND_PROFILES[a.sound]?.name || 'Chimes';

    row.innerHTML = `
      <div class="alarm-item-left">
        <span class="alarm-item-time ${a.enabled ? '' : 'off'}">${a.time}</span>
        <span class="alarm-item-sound">🎵 ${soundLabel}</span>
        <span class="alarm-item-badge">${snoozeText}</span>
      </div>
      <div class="alarm-item-actions">
        <button class="toggle-pill ${a.enabled ? 'on' : ''}" data-id="${a.id}">
          ${a.enabled ? 'ON' : 'OFF'}
        </button>
        <button class="delete-alarm-btn" data-del="${a.id}">✕</button>
      </div>
    `;
    alarmsListEl.appendChild(row);
  });

  alarmsListEl.querySelectorAll('.toggle-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      unlockAudio();
      triggerHaptic([40]);
      const id = Number(btn.dataset.id);
      const target = alarms.find(x => x.id === id);
      if (target) {
        target.enabled = !target.enabled;
        if (!target.enabled) target.snoozeUntil = null;
        renderAlarms();
      }
    });
  });

  alarmsListEl.querySelectorAll('.delete-alarm-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      triggerHaptic([30]);
      const id = Number(btn.dataset.del);
      alarms = alarms.filter(x => x.id !== id);
      renderAlarms();
    });
  });
}

addAlarmBtn.addEventListener('click', () => {
  unlockAudio();
  triggerHaptic([40]);
  const val = alarmTimeInput.value || '07:00';
  const snd = alarmSoundSelect.value || 'chimes';
  alarms.push({
    id: Date.now(),
    time: val,
    sound: snd,
    enabled: true,
    snoozeUntil: null,
    lastTriggeredKey: null
  });
  alarms.sort((a, b) => a.time.localeCompare(b.time));
  renderAlarms();

  // Auto-start rain engine if user adds an alarm so the audio anchor stays armed overnight
  if (!isPlaying) {
    powerBtn.click();
  }
});

function updateClockAndCheckAlarms() {
  const now = new Date();
  const detectedZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';

  const hours24 = String(now.getHours()).padStart(2, '0');
  const mins24 = String(now.getMinutes()).padStart(2, '0');
  const currentHM = `${hours24}:${mins24}`;
  const secondsStr = String(now.getSeconds()).padStart(2, '0');

  const dateStr = now.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  });

  let zoneName = detectedZone.replace('_', ' ');
  try {
    const shortCode = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
      .formatToParts(now)
      .find(part => part.type === 'timeZoneName')?.value;
    if (shortCode) zoneName = `${detectedZone} (${shortCode})`;
  } catch (e) {}

  clockTimeEl.textContent = currentHM;
  clockSecondsEl.textContent = secondsStr;
  clockDateEl.textContent = dateStr;
  clockZoneEl.textContent = `📍 ${zoneName}`;
  overlayClockTime.textContent = `${currentHM}:${secondsStr}`;

  const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${currentHM}`;
  let needsListRefresh = false;

  alarms.forEach(alarm => {
    if (!alarm.enabled) return;

    if (alarm.snoozeUntil) {
      needsListRefresh = true;
      if (now.getTime() >= alarm.snoozeUntil) {
        alarm.snoozeUntil = null;
        if (!isAlarmRinging) startGentleAlarm(alarm.id, alarm.sound);
      }
    }

    if (!isAlarmRinging && !alarm.snoozeUntil) {
      if (currentHM === alarm.time && alarm.lastTriggeredKey !== minuteKey) {
        alarm.lastTriggeredKey = minuteKey;
        startGentleAlarm(alarm.id, alarm.sound);
      }
    }
  });

  if (needsListRefresh) renderAlarms();
}

setInterval(updateClockAndCheckAlarms, 1000);
startBackgroundWorkerClock();
renderAlarms();
updateClockAndCheckAlarms();

// =========================================================================
// --- 6. ZERO-JS HARDWARE-LOOPING SURFACE & ENVIRONMENTAL ENGINE ---
// =========================================================================
let audioCtx = null;
let isPlaying = false;
let masterGain, bedGain, bedFilter, patterGain, patterFilter, depthGain, depthFilter;
let envConvolver, envWetGain, envDryGain, envLowpassFilter;
let surfaceLoopGains = {}; // Dedicated gain node per surface (foliage, puddle, glass, tin, stone)
let isDimmed = false;

let currentLocation = 'night';
let activeSurfaces = new Set(['none']);
let isNaturalCycle = false;
let weatherCycleTimer = null;
let currentPhaseIndex = 1;

// Physical Surface Acoustic Profiles
const SURFACES = {
  none: {
    id: 'none',
    label: '🌌 Open Night Air',
    hint: 'No Close Surface (Pure Atmospheric Wash)',
    patterBoost: 0.0,
    snapMinFreq: 1000, snapRange: 500, snapQ: 1.0, snapDecay: 0.01,
    snapAmp: 0.0,
    bubbleMin: 400, bubbleRange: 200, bubbleMix: 0.0,
    ringDecay: 0.02, isMetallic: false
  },
  foliage: {
    id: 'foliage',
    label: '🌿 Wet Foliage',
    hint: 'Canopy Leaves & Forest Drip',
    patterBoost: 1.15,
    snapMinFreq: 1100, snapRange: 1100, snapQ: 2.1, snapDecay: 0.038,
    snapAmp: 0.22,
    bubbleMin: 480, bubbleRange: 520, bubbleMix: 0.92,
    ringDecay: 0.038, isMetallic: false
  },
  puddle: {
    id: 'puddle',
    label: '🌊 Forest Puddle',
    hint: 'Deep Water Cavities & Ground Pools',
    patterBoost: 0.95,
    snapMinFreq: 580, snapRange: 550, snapQ: 1.7, snapDecay: 0.046,
    snapAmp: 0.19,
    bubbleMin: 310, bubbleRange: 420, bubbleMix: 0.98,
    ringDecay: 0.046, isMetallic: false
  },
  glass: {
    id: 'glass',
    label: '🪟 Window Glass',
    hint: 'Soft Damped Pane Ticks',
    patterBoost: 1.25,
    snapMinFreq: 2500, snapRange: 2100, snapQ: 5.8, snapDecay: 0.018,
    snapAmp: 0.26,
    bubbleMin: 980, bubbleRange: 820, bubbleMix: 0.72,
    ringDecay: 0.024, isMetallic: false
  },
  tin: {
    id: 'tin',
    label: '🥫 Roof Tin',
    hint: 'Overhang / Corrugated Metal Roof Chatter',
    patterBoost: 1.40,
    snapMinFreq: 1550, snapRange: 1450, snapQ: 7.2, snapDecay: 0.050,
    snapAmp: 0.28,
    bubbleMin: 740, bubbleRange: 680, bubbleMix: 0.88,
    ringDecay: 0.056, isMetallic: true
  },
  stone: {
    id: 'stone',
    label: '🪨 Stone Slab',
    hint: 'Ledge Slab & Dense Shingle Slap',
    patterBoost: 1.35,
    snapMinFreq: 1850, snapRange: 1700, snapQ: 3.9, snapDecay: 0.026,
    snapAmp: 0.26,
    bubbleMin: 600, bubbleRange: 640, bubbleMix: 0.68,
    ringDecay: 0.022, isMetallic: false
  }
};

// Location Presets with Multi-Selection Rules & Environmental Distance
const LOCATIONS = {
  night: {
    name: 'Gentle Night',
    allowedSurfaces: ['none'],
    defaultSurfaces: ['none'],
    multiSelect: false,
    bed: 78, tone: 1050, foliage: 0, distance: 75, depth: 50,
    patterFreq: 1200, depthFreq: 260
  },
  canopy: {
    name: 'Forest Canopy',
    allowedSurfaces: ['foliage', 'puddle'],
    defaultSurfaces: ['foliage'],
    multiSelect: true,
    bed: 62, tone: 980, foliage: 82, distance: 60, depth: 45,
    patterFreq: 1300, depthFreq: 240
  },
  window: {
    name: 'Window Side',
    allowedSurfaces: ['glass', 'tin', 'stone'],
    defaultSurfaces: ['glass'],
    multiSelect: true,
    bed: 55, tone: 1650, foliage: 78, distance: 45, depth: 25,
    patterFreq: 1950, depthFreq: 340
  },
  roof: {
    name: 'Cozy Roof',
    allowedSurfaces: ['tin', 'stone'],
    defaultSurfaces: ['stone'],
    multiSelect: false,
    bed: 76, tone: 820, foliage: 74, distance: 65, depth: 48,
    patterFreq: 1050, depthFreq: 200
  }
};

const powerBtn = document.getElementById('powerBtn');
const synthPanel = document.getElementById('synthPanel');
const natureToggleBtn = document.getElementById('natureToggleBtn');
const statusDot = document.getElementById('statusDot');
const phaseLabel = document.getElementById('phaseLabel');
const dimModeBtn = document.getElementById('dimModeBtn');

const surfacesGridEl = document.getElementById('surfacesGrid');
const surfaceContextHintEl = document.getElementById('surfaceContextHint');
const dropletControlGroupEl = document.getElementById('dropletControlGroup');

const masterSlider = document.getElementById('masterVol');
const bedSlider = document.getElementById('bedVol');
const toneSlider = document.getElementById('rainTone');
const foliageSlider = document.getElementById('foliageVol');
const distanceSlider = document.getElementById('distanceSlider');
const depthSlider = document.getElementById('depthVol');

// Dynamically renders surfaces and supports multi-select toggling
function renderLocationSurfaces() {
  const loc = LOCATIONS[currentLocation];
  surfacesGridEl.innerHTML = '';

  const validSurfaces = Array.from(activeSurfaces).filter(s => loc.allowedSurfaces.includes(s));
  if (validSurfaces.length === 0) {
    activeSurfaces = new Set(loc.defaultSurfaces);
  } else {
    activeSurfaces = new Set(validSurfaces);
  }

  if (currentLocation === 'night' || activeSurfaces.has('none')) {
    surfaceContextHintEl.textContent = SURFACES.none.hint;
    dropletControlGroupEl.classList.add('disabled-group');
    const pill = document.createElement('div');
    pill.className = 'surface-none-pill';
    pill.textContent = '🌌 Open Night Sky — Pure distant rain wash (No surface impacts)';
    surfacesGridEl.appendChild(pill);
    return;
  }

  dropletControlGroupEl.classList.remove('disabled-group');

  if (loc.multiSelect) {
    const activeNames = Array.from(activeSurfaces).map(k => {
      if (currentLocation === 'window') {
        if (k === 'glass') return 'Glass';
        if (k === 'tin') return 'Roof Tin';
        if (k === 'stone') return 'Stone Slab';
      }
      return SURFACES[k]?.label || k;
    });
    surfaceContextHintEl.textContent = activeSurfaces.size > 1
      ? `Blend (${activeSurfaces.size} Active): ${activeNames.join(' + ')}`
      : (SURFACES[Array.from(activeSurfaces)[0]]?.hint + ' (Multi-select enabled)');
  } else {
    const activeKey = Array.from(activeSurfaces)[0] || loc.defaultSurfaces[0];
    surfaceContextHintEl.textContent = SURFACES[activeKey]?.hint || '';
  }

  loc.allowedSurfaces.forEach(surfKey => {
    const s = SURFACES[surfKey];
    const btn = document.createElement('button');
    const isSelected = activeSurfaces.has(surfKey);
    btn.className = `surface-btn ${isSelected ? 'selected' : ''}`;
    btn.dataset.surface = surfKey;

    if (currentLocation === 'window') {
      if (surfKey === 'glass') btn.textContent = '🪟 Window Glass';
      else if (surfKey === 'tin') btn.textContent = '🥫 Roof of Room (Tin)';
      else if (surfKey === 'stone') btn.textContent = '🪨 Stone Slab Below';
    } else if (currentLocation === 'roof') {
      if (surfKey === 'tin') btn.textContent = '🥫 Roof Tin';
      else if (surfKey === 'stone') btn.textContent = '🪨 Shingles';
    } else {
      btn.textContent = s.label;
    }

    btn.addEventListener('click', () => {
      triggerHaptic([30]);

      if (loc.multiSelect) {
        if (activeSurfaces.has(surfKey)) {
          if (activeSurfaces.size > 1) {
            activeSurfaces.delete(surfKey);
          }
        } else {
          activeSurfaces.add(surfKey);
        }
      } else {
        activeSurfaces = new Set([surfKey]);
      }

      renderLocationSurfaces();
      updateParameters();
    });

    surfacesGridEl.appendChild(btn);
  });
}

// --- 7. HARDWARE-SCHEDULED ALARM SWELL & DUCKING ---
// Uses Web Audio native linearRampToValueAtTime so the 60s swell & rain ducking
// happen entirely inside the audio hardware thread even when the screen is off!
function getAlarmSwellProgress() {
  if (isMaxVolPreview) return 1.0;
  if (!isAlarmRinging) return 0;
  const elapsedSec = (Date.now() - alarmStartTimeMs) / 1000;
  return Math.min(1.0, Math.max(0.01, elapsedSec / SWELL_DURATION_SECONDS));
}

function startHardwareAlarmLoop(soundKey, swellSeconds) {
  unlockAudio();
  stopHardwareAlarmLoop();

  const buf = prebakedAlarmBuffers[soundKey] || prebakedAlarmBuffers.chimes;
  if (!buf) return;

  const now = audioCtx.currentTime;
  activeAlarmLoopSource = audioCtx.createBufferSource();
  activeAlarmLoopSource.buffer = buf;
  activeAlarmLoopSource.loop = true;

  alarmMasterBus.gain.cancelScheduledValues(now);
  if (swellSeconds > 0) {
    alarmMasterBus.gain.setValueAtTime(0.02, now);
    alarmMasterBus.gain.linearRampToValueAtTime(1.0, now + swellSeconds);
  } else {
    alarmMasterBus.gain.setValueAtTime(1.0, now);
  }

  activeAlarmLoopSource.connect(alarmMasterBus);
  activeAlarmLoopSource.start(now);
}

function stopHardwareAlarmLoop() {
  if (activeAlarmLoopSource) {
    try { activeAlarmLoopSource.stop(); } catch (e) {}
    try { activeAlarmLoopSource.disconnect(); } catch (e) {}
    activeAlarmLoopSource = null;
  }
}

function scheduleHardwareRainDucking(targetDuckFactor, rampSeconds) {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const distNorm = Number(distanceSlider.value) / 100;
  const distanceAtten = 1.0 - (distNorm * 0.45);
  const foliageNorm = Number(foliageSlider.value) / 100;
  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;

  const avgPatterBoost = isNone ? 0 : Array.from(activeSurfaces).reduce((sum, k) => sum + (SURFACES[k]?.patterBoost || 1.0), 0) / activeSurfaces.size;
  const activeCountScale = activeSurfaces.size > 1 ? (1 / Math.sqrt(activeSurfaces.size)) : 1.0;

  const targetBed = (bedSlider.value / 100) * 0.75 * targetDuckFactor;
  const targetPatter = isNone ? 0.0001 : foliageNorm * 0.95 * avgPatterBoost * distanceAtten * targetDuckFactor;
  const targetDepth = (depthSlider.value / 100) * 0.55 * targetDuckFactor;

  if (bedGain) {
    bedGain.gain.cancelScheduledValues(now);
    bedGain.gain.setValueAtTime(bedGain.gain.value, now);
    bedGain.gain.linearRampToValueAtTime(targetBed, now + rampSeconds);
  }
  if (patterGain) {
    patterGain.gain.cancelScheduledValues(now);
    patterGain.gain.setValueAtTime(patterGain.gain.value, now);
    patterGain.gain.linearRampToValueAtTime(targetPatter, now + rampSeconds);
  }
  if (depthGain) {
    depthGain.gain.cancelScheduledValues(now);
    depthGain.gain.setValueAtTime(depthGain.gain.value, now);
    depthGain.gain.linearRampToValueAtTime(targetDepth, now + rampSeconds);
  }

  Object.keys(surfaceLoopGains).forEach(key => {
    const gNode = surfaceLoopGains[key];
    const isSelected = !isNone && activeSurfaces.has(key);
    const targetSurfGain = isSelected
      ? Math.max(0.0001, foliageNorm * 1.15 * distanceAtten * activeCountScale * targetDuckFactor)
      : 0.0001;
    gNode.gain.cancelScheduledValues(now);
    gNode.gain.setValueAtTime(gNode.gain.value, now);
    gNode.gain.linearRampToValueAtTime(targetSurfGain, now + rampSeconds);
  });
}

function stopMaxVolPreview() {
  isMaxVolPreview = false;
  clearTimeout(maxVolTimeout);
  testMaxVolBtn.classList.remove('active-max');
  testMaxVolBtn.textContent = '🔊 Max Vol';

  if (audioCtx && !isAlarmRinging) {
    stopHardwareAlarmLoop();
    const now = audioCtx.currentTime;
    if (alarmMasterBus) {
      alarmMasterBus.gain.cancelScheduledValues(now);
      alarmMasterBus.gain.setTargetAtTime(0.0001, now, 0.25);
    }
    updateParameters();
  }
}

testMaxVolBtn.addEventListener('click', () => {
  unlockAudio();
  triggerHaptic([60]);

  if (isMaxVolPreview) {
    stopMaxVolPreview();
    return;
  }

  if (isAlarmRinging) stopRingingChimes();

  isMaxVolPreview = true;
  testMaxVolBtn.classList.add('active-max');
  testMaxVolBtn.textContent = '⏹ Stop Max';

  const snd = alarmSoundSelect.value || 'chimes';
  startHardwareAlarmLoop(snd, 0);
  scheduleHardwareRainDucking(0.12, 0.25);

  maxVolTimeout = setTimeout(() => {
    if (isMaxVolPreview) stopMaxVolPreview();
  }, 8000);
});

function startGentleAlarm(alarmId = null, soundKey = null) {
  if (isAlarmRinging) return;
  if (isMaxVolPreview) stopMaxVolPreview();

  unlockAudio();
  if (audioCtx && audioCtx.state !== 'running') {
    audioCtx.resume().catch(() => {});
  }
  requestWakeLock();
  triggerHaptic([120, 60, 120]);

  isAlarmRinging = true;
  activeRingingAlarmId = alarmId;
  activeRingingSound = soundKey || alarmSoundSelect.value || 'chimes';
  alarmStartTimeMs = Date.now();

  fullscreenOverlay.classList.add('active');

  // Schedule the entire 60-second swell and rain ducking directly on the audio hardware clock!
  startHardwareAlarmLoop(activeRingingSound, SWELL_DURATION_SECONDS);
  scheduleHardwareRainDucking(0.12, SWELL_DURATION_SECONDS);

  const soundObj = ALARM_SOUND_PROFILES[activeRingingSound] || ALARM_SOUND_PROFILES.chimes;

  swellUiInterval = setInterval(() => {
    const prog = getAlarmSwellProgress();
    const pct = Math.max(1, Math.round(prog * 100));
    const rainPct = Math.max(12, Math.round((1.0 - prog * 0.88) * 100));

    overlaySwellText.textContent = `✨ ${soundObj.name}: ${pct}% | 🌧️ Rain: ${rainPct}%`;
    overlaySwellFill.style.width = `${pct}%`;
  }, 250);
}

function stopRingingChimes() {
  isAlarmRinging = false;
  clearInterval(swellUiInterval);
  stopHardwareAlarmLoop();

  fullscreenOverlay.classList.remove('active');
  overlaySwellFill.style.width = '1%';

  if (audioCtx) {
    const now = audioCtx.currentTime;
    if (alarmMasterBus) {
      alarmMasterBus.gain.cancelScheduledValues(now);
      alarmMasterBus.gain.setTargetAtTime(0.0001, now, 0.3);
    }
    updateParameters();
  }
}

giantSnoozeBtn.addEventListener('click', () => {
  triggerHaptic([70, 40, 70]);
  const targetId = activeRingingAlarmId;
  stopRingingChimes();

  const targetAlarm = alarms.find(a => a.id === targetId) || alarms[0];
  if (targetAlarm) {
    targetAlarm.enabled = true;
    targetAlarm.snoozeUntil = Date.now() + 5 * 60 * 1000;
  }
  renderAlarms();
});

giantStopBtn.addEventListener('click', () => {
  triggerHaptic([140]);
  const targetId = activeRingingAlarmId;
  stopRingingChimes();

  const targetAlarm = alarms.find(a => a.id === targetId);
  if (targetAlarm) {
    targetAlarm.snoozeUntil = null;
  }
  renderAlarms();
});

testAlarmBtn.addEventListener('click', () => {
  startGentleAlarm(alarms[0]?.id || null, alarmSoundSelect.value);
});

// =========================================================================
// --- 8. PRE-BAKED HARDWARE AUDIO BUFFERS (RAIN, SURFACES & ALARMS) ---
// =========================================================================

function createSteadyRainWashBuffer(ctx) {
  const duration = 8.0;
  const bufferSize = ctx.sampleRate * duration;
  const buffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
  const chL = buffer.getChannelData(0);
  const chR = buffer.getChannelData(1);

  let b0L=0, b1L=0, b2L=0, b3L=0, b4L=0, b5L=0, b6L=0;
  let b0R=0, b1R=0, b2R=0, b3R=0, b4R=0, b5R=0, b6R=0;

  for (let i = 0; i < bufferSize; i++) {
    const wL = Math.random() * 2 - 1;
    const wR = Math.random() * 2 - 1;

    b0L = 0.99886 * b0L + wL * 0.0555179;
    b1L = 0.99332 * b1L + wL * 0.0750759;
    b2L = 0.96900 * b2L + wL * 0.1538520;
    b3L = 0.86650 * b3L + wL * 0.3104856;
    b4L = 0.55000 * b4L + wL * 0.5329522;
    b5L = -0.7616 * b5L - wL * 0.0168980;
    chL[i] = (b0L + b1L + b2L + b3L + b4L + b5L + b6L + wL * 0.5362) * 0.035;
    b6L = wL * 0.115926;

    b0R = 0.99886 * b0R + wR * 0.0555179;
    b1R = 0.99332 * b1R + wR * 0.0750759;
    b2R = 0.96900 * b2R + wR * 0.1538520;
    b3R = 0.86650 * b3R + wR * 0.3104856;
    b4R = 0.55000 * b4R + wR * 0.5329522;
    b5R = -0.7616 * b5R - wR * 0.0168980;
    chR[i] = (b0R + b1R + b2R + b3R + b4R + b5R + b6R + wR * 0.5362) * 0.035;
    b6R = wR * 0.115926;
  }
  return buffer;
}

function createAcousticPatterBuffer(ctx) {
  const duration = 6.0;
  const bufferSize = ctx.sampleRate * duration;
  const buffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
  const chL = buffer.getChannelData(0);
  const chR = buffer.getChannelData(1);

  const numImpacts = 6200;
  for (let n = 0; n < numImpacts; n++) {
    const startIdx = Math.floor(Math.random() * (bufferSize - 800));
    const len = Math.floor(ctx.sampleRate * (0.003 + Math.random() * 0.008));
    const pan = Math.random();
    const amp = (0.028 + Math.random() * 0.068) * Math.pow(Math.random(), 1.2);
    const freq = 1100 + Math.random() * 2400;
    const phaseStep = (2 * Math.PI * freq) / ctx.sampleRate;

    let lp = 0;
    for (let j = 0; j < len; j++) {
      const env = Math.sin((j / len) * Math.PI) * Math.exp(-j / (len * 0.28));
      const noise = (Math.random() * 2 - 1);
      lp = lp + 0.45 * (noise - lp);
      const sample = (lp * 0.65 + Math.sin(j * phaseStep) * 0.35) * amp * env;
      chL[startIdx + j] += sample * (1 - pan * 0.8);
      chR[startIdx + j] += sample * (0.2 + pan * 0.8);
    }
  }
  return buffer;
}

// Pre-bakes a seamless 11-second stereo surface droplet buffer for each material
// Runs on Web Audio C++ thread with 0% JS timer dependency during lock screen!
function createSurfaceDropletLoopBuffer(ctx, surf) {
  const duration = 11.0;
  const sr = ctx.sampleRate;
  const bufferSize = Math.floor(sr * duration);
  const buffer = ctx.createBuffer(2, bufferSize, sr);
  const chL = buffer.getChannelData(0);
  const chR = buffer.getChannelData(1);

  const numDroplets = 390; // Rich natural density of close + rapid patter droplets
  for (let n = 0; n < numDroplets; n++) {
    const startIdx = Math.floor(Math.random() * (bufferSize - sr * 0.15));
    const pan = (Math.random() * 2 - 1) * 0.78;
    const gainL = Math.cos((pan + 1) * Math.PI / 4);
    const gainR = Math.sin((pan + 1) * Math.PI / 4);

    const isSecondary = Math.random() < 0.45;
    const velScale = (isSecondary ? 0.58 : 1.0) * (0.45 + Math.random() * 0.65);

    // 1. Surface Impact Snap Transient (2-pole Resonator Filter)
    const snapFreq = surf.snapMinFreq + Math.random() * surf.snapRange;
    const snapSamples = Math.floor(sr * (surf.snapDecay * 1.4));
    const omega = (2 * Math.PI * snapFreq) / sr;
    const r = Math.exp(-omega / (2 * surf.snapQ));
    const a1 = -2 * r * Math.cos(omega);
    const a2 = r * r;
    let y1 = 0, y2 = 0;

    for (let i = 0; i < snapSamples && (startIdx + i) < bufferSize; i++) {
      const tSec = i / sr;
      const env = Math.min(1.0, tSec / 0.002) * Math.exp(-tSec / (surf.snapDecay * 0.45));
      const x = (Math.random() * 2 - 1) * (1 - r);
      const y = x - a1 * y1 - a2 * y2;
      y2 = y1;
      y1 = y;

      const s = y * surf.snapAmp * velScale * env * 1.6;
      chL[startIdx + i] += s * gainL;
      chR[startIdx + i] += s * gainR;
    }

    // 2. Resonant Liquid Bubble / Metallic Structural Ring
    if (Math.random() < surf.bubbleMix) {
      const startFreq = surf.bubbleMin + Math.random() * surf.bubbleRange;
      const pitchRatio = surf.isMetallic ? 0.92 : (1.32 + Math.random() * 0.35);
      const endFreq = startFreq * pitchRatio;
      const ringDur = surf.ringDecay * (0.85 + Math.random() * 0.45);
      const ringSamples = Math.floor(sr * ringDur * 1.5);
      let phase = 0;

      for (let i = 0; i < ringSamples && (startIdx + i) < bufferSize; i++) {
        const prog = Math.min(1.0, i / (sr * ringDur));
        const currFreq = startFreq * Math.pow(endFreq / startFreq, prog);
        phase += (2 * Math.PI * currFreq) / sr;

        const tSec = i / sr;
        const env = Math.min(1.0, tSec / 0.0025) * Math.exp(-tSec / (ringDur * 0.42));
        const wave = surf.isMetallic
          ? (Math.sin(phase) * 0.7 + Math.sin(phase * 2.41) * 0.3)
          : Math.sin(phase);

        const bSample = wave * 0.065 * velScale * env;
        chL[startIdx + i] += bSample * gainL;
        chR[startIdx + i] += bSample * gainR;
      }
    }
  }
  return buffer;
}

// Pre-bakes a 14-second stereo alarm loop buffer for each alarm profile
function createAlarmProfileLoopBuffer(ctx, profile) {
  const duration = 14.0;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * duration);
  const buffer = ctx.createBuffer(2, len, sr);
  const chL = buffer.getChannelData(0);
  const chR = buffer.getChannelData(1);

  const allNotes = [...profile.lowNotes, ...profile.highNotes];
  const strikeTimes = [0.1, 0.75, 2.3, 3.1, 4.7, 5.4, 6.1, 7.8, 8.5, 10.1, 10.9, 12.2];

  strikeTimes.forEach((strikeSec, idx) => {
    const startIdx = Math.floor(strikeSec * sr);
    const freq = allNotes[(idx * 3 + Math.floor(Math.random() * 2)) % allNotes.length];
    const harmFreq = freq * profile.harmRatio;
    const noteSamples = Math.min(len - startIdx, Math.floor(sr * profile.decay));

    const pan = ((idx % 2 === 0 ? 1 : -1) * (0.25 + (idx % 3) * 0.18));
    const gainL = Math.cos((pan + 1) * Math.PI / 4);
    const gainR = Math.sin((pan + 1) * Math.PI / 4);

    for (let i = 0; i < noteSamples; i++) {
      const t = i / sr;
      const attack = Math.min(1.0, t / 0.08);
      const envMain = attack * Math.exp(-t / (profile.decay * 0.32));
      const envHarm = attack * Math.exp(-t / (profile.decay * 0.16));

      const mainWave = Math.sin(2 * Math.PI * freq * t);
      const harmWave = Math.sin(2 * Math.PI * harmFreq * t);
      const sample = (mainWave * 0.22 * envMain) + (harmWave * 0.05 * envHarm);

      chL[startIdx + i] += sample * gainL;
      chR[startIdx + i] += sample * gainR;
    }
  });

  return buffer;
}

function createEnvironmentalImpulseBuffer(ctx) {
  const duration = 1.35;
  const len = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
  const chL = buffer.getChannelData(0);
  const chR = buffer.getChannelData(1);

  let lpL = 0, lpR = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const earlyBoost = i < ctx.sampleRate * 0.08 ? 1.35 : 0.75;
    const env = Math.pow(1 - t, 2.8) * Math.exp(-t * 3.5) * earlyBoost;

    const wL = (Math.random() * 2 - 1);
    const wR = (Math.random() * 2 - 1);

    lpL = lpL + 0.24 * (wL - lpL);
    lpR = lpR + 0.24 * (wR - lpR);

    chL[i] = lpL * env * 0.38;
    chR[i] = lpR * env * 0.38;
  }
  return buffer;
}

function initAudio() {
  audioCtx = new (window.AudioContext || window.webkitAudioContext)({
    latencyHint: 'playback'
  });

  masterGain = audioCtx.createGain();
  masterGain.gain.value = masterSlider.value / 100;
  masterGain.connect(audioCtx.destination);

  alarmMasterBus = audioCtx.createGain();
  alarmMasterBus.gain.value = 0.0001;
  alarmMasterBus.connect(audioCtx.destination);

  // Pre-bake alarm loops for lock-screen-proof ringing
  Object.keys(ALARM_SOUND_PROFILES).forEach(key => {
    prebakedAlarmBuffers[key] = createAlarmProfileLoopBuffer(audioCtx, ALARM_SOUND_PROFILES[key]);
  });

  const washBuffer = createSteadyRainWashBuffer(audioCtx);
  const patterBuffer = createAcousticPatterBuffer(audioCtx);
  const impulseBuffer = createEnvironmentalImpulseBuffer(audioCtx);

  const loc = LOCATIONS[currentLocation];

  // --- SPATIAL ENVIRONMENTAL DISTANCE BUS ---
  envLowpassFilter = audioCtx.createBiquadFilter();
  envLowpassFilter.type = 'lowpass';
  envLowpassFilter.frequency.value = 2600;
  envLowpassFilter.Q.value = 0.4;

  envDryGain = audioCtx.createGain();
  envWetGain = audioCtx.createGain();

  envConvolver = audioCtx.createConvolver();
  envConvolver.buffer = impulseBuffer;

  envLowpassFilter.connect(envDryGain);
  envLowpassFilter.connect(envConvolver);
  envConvolver.connect(envWetGain);

  envDryGain.connect(masterGain);
  envWetGain.connect(masterGain);

  // --- LAYER 1: CLEAN DISTANT RAIN WASH ---
  const bedSource = audioCtx.createBufferSource();
  bedSource.buffer = washBuffer;
  bedSource.loop = true;

  const bedHighpass = audioCtx.createBiquadFilter();
  bedHighpass.type = 'highpass';
  bedHighpass.frequency.value = 220;
  bedHighpass.Q.value = 0.5;

  bedFilter = audioCtx.createBiquadFilter();
  bedFilter.type = 'lowpass';
  bedFilter.frequency.value = Number(toneSlider.value);
  bedFilter.Q.value = 0.3;

  bedGain = audioCtx.createGain();
  bedGain.gain.value = (bedSlider.value / 100) * 0.75;

  bedSource.connect(bedHighpass);
  bedHighpass.connect(bedFilter);
  bedFilter.connect(bedGain);
  bedGain.connect(masterGain);
  bedSource.start();

  // --- LAYER 2: SURFACE PATTER BED ---
  const patterSource = audioCtx.createBufferSource();
  patterSource.buffer = patterBuffer;
  patterSource.loop = true;

  patterFilter = audioCtx.createBiquadFilter();
  patterFilter.type = 'bandpass';
  patterFilter.frequency.value = loc.patterFreq;
  patterFilter.Q.value = 0.85;

  patterGain = audioCtx.createGain();
  patterGain.gain.value = 0.0001;

  patterSource.connect(patterFilter);
  patterFilter.connect(patterGain);
  patterGain.connect(envLowpassFilter);
  patterSource.start();

  // --- LAYER 3: LOW-MID ATMOSPHERIC DEPTH ---
  const depthSource = audioCtx.createBufferSource();
  depthSource.buffer = washBuffer;
  depthSource.loop = true;
  depthSource.playbackRate.value = 0.80;

  depthFilter = audioCtx.createBiquadFilter();
  depthFilter.type = 'bandpass';
  depthFilter.frequency.value = loc.depthFreq;
  depthFilter.Q.value = 1.0;

  depthGain = audioCtx.createGain();
  depthGain.gain.value = (depthSlider.value / 100) * 0.55;

  depthSource.connect(depthFilter);
  depthFilter.connect(depthGain);
  depthGain.connect(masterGain);
  depthSource.start();

  // --- LAYER 4: HARDWARE-LOOPING SURFACE DROPLET CHANNELS ---
  // Each physical surface runs its own continuous looping AudioBufferSourceNode.
  // Toggling surfaces or locking the phone never requires JS droplet timers!
  ['foliage', 'puddle', 'glass', 'tin', 'stone'].forEach((surfKey, idx) => {
    const surfBuf = createSurfaceDropletLoopBuffer(audioCtx, SURFACES[surfKey]);
    const surfSource = audioCtx.createBufferSource();
    surfSource.buffer = surfBuf;
    surfSource.loop = true;
    // Slight playback rate offset per surface prevents phase alignment when multi-selecting
    surfSource.playbackRate.value = 0.97 + (idx * 0.015);

    const surfGain = audioCtx.createGain();
    surfGain.gain.value = 0.0001;

    surfSource.connect(surfGain);
    surfGain.connect(envLowpassFilter);
    surfSource.start();

    surfaceLoopGains[surfKey] = surfGain;
  });

  updateParameters();
  setupMediaSession();
}

function unlockAudio() {
  if (!audioCtx) initAudio();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
}

// --- WEATHER SCENARIO MODIFIERS ---
const WEATHER_MODIFIERS = [
  { name: 'Passing Drizzle', bedScale: 0.65, toneScale: 0.85, dropScale: 0.70, depthScale: 0.75, duration: 18000 },
  { name: 'Steady Shower', bedScale: 1.00, toneScale: 1.00, dropScale: 1.00, depthScale: 1.00, duration: 24000 },
  { name: 'Heavy Cloudburst', bedScale: 1.18, toneScale: 1.12, dropScale: 1.25, depthScale: 1.20, duration: 20000 },
  { name: 'Clearing Drip', bedScale: 0.55, toneScale: 0.90, dropScale: 1.15, depthScale: 0.65, duration: 16000 }
];

function runWeatherCycle() {
  if (!isNaturalCycle) return;

  const baseLoc = LOCATIONS[currentLocation];
  currentPhaseIndex = (currentPhaseIndex + 1 + Math.floor(Math.random() * 2)) % WEATHER_MODIFIERS.length;
  const mod = WEATHER_MODIFIERS[currentPhaseIndex];

  phaseLabel.textContent = `${mod.name}`;

  const targetBed = Math.min(100, Math.max(30, Math.round(baseLoc.bed * mod.bedScale)));
  const targetTone = Math.min(3000, Math.max(400, Math.round(baseLoc.tone * mod.toneScale)));
  const targetDrop = currentLocation === 'night'
    ? 0
    : Math.min(100, Math.max(20, Math.round(baseLoc.foliage * mod.dropScale)));
  const targetDepth = Math.min(100, Math.max(15, Math.round(baseLoc.depth * mod.depthScale)));

  smoothRampSlider(bedSlider, targetBed, 4500);
  smoothRampSlider(toneSlider, targetTone, 4500);
  smoothRampSlider(foliageSlider, targetDrop, 4500);
  smoothRampSlider(depthSlider, targetDepth, 4500);

  const jitter = (Math.random() * 6000) - 3000;
  weatherCycleTimer = setTimeout(runWeatherCycle, mod.duration + jitter);
}

function smoothRampSlider(slider, targetValue, durationMs) {
  const startValue = Number(slider.value);
  const startTime = performance.now();

  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / durationMs, 1);
    const ease = 0.5 - Math.cos(progress * Math.PI) / 2;
    slider.value = Math.round(startValue + (targetValue - startValue) * ease);
    updateParameters();

    if (progress < 1) {
      requestAnimationFrame(step);
    }
  }
  requestAnimationFrame(step);
}

// --- UI EVENT LISTENERS ---
powerBtn.addEventListener('click', () => {
  unlockAudio();
  triggerHaptic([50]);
  if (isPlaying) {
    isPlaying = false;
    audioCtx.suspend();
    powerBtn.textContent = '▶ Start';
    powerBtn.classList.remove('active');
    releaseWakeLock();
    stopBackgroundAnchor();
  } else {
    isPlaying = true;
    audioCtx.resume();
    powerBtn.textContent = '⏹ Pause';
    powerBtn.classList.add('active');
    requestWakeLock();
    startBackgroundAnchor();
    updateParameters();
  }
});

document.querySelectorAll('.loc-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    triggerHaptic([30]);
    document.querySelectorAll('.loc-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    currentLocation = btn.dataset.loc;
    const loc = LOCATIONS[currentLocation];

    activeSurfaces = new Set(loc.defaultSurfaces);
    renderLocationSurfaces();

    if (audioCtx) {
      const now = audioCtx.currentTime;
      if (patterFilter) patterFilter.frequency.setTargetAtTime(loc.patterFreq, now, 0.3);
      if (depthFilter) depthFilter.frequency.setTargetAtTime(loc.depthFreq, now, 0.3);
    }

    if (isNaturalCycle) {
      clearTimeout(weatherCycleTimer);
      runWeatherCycle();
    } else {
      phaseLabel.textContent = `Steady (${loc.name})`;
      smoothRampSlider(bedSlider, loc.bed, 600);
      smoothRampSlider(toneSlider, loc.tone, 600);
      smoothRampSlider(foliageSlider, loc.foliage, 600);
      smoothRampSlider(distanceSlider, loc.distance, 600);
      smoothRampSlider(depthSlider, loc.depth, 600);
    }
  });
});

natureToggleBtn.addEventListener('click', () => {
  triggerHaptic([40]);
  isNaturalCycle = !isNaturalCycle;
  natureToggleBtn.classList.toggle('active', isNaturalCycle);
  statusDot.classList.toggle('pulsing', isNaturalCycle);
  natureToggleBtn.textContent = isNaturalCycle ? '🌱 Cycle: ON' : '🌱 Cycle: OFF';

  clearTimeout(weatherCycleTimer);
  if (isNaturalCycle) {
    if (!isPlaying) powerBtn.click();
    runWeatherCycle();
  } else {
    phaseLabel.textContent = `Steady (${LOCATIONS[currentLocation].name})`;
  }
});

dimModeBtn.addEventListener('click', () => {
  triggerHaptic([30]);
  isDimmed = !isDimmed;
  synthPanel.classList.toggle('dimmed', isDimmed);
  dimModeBtn.textContent = isDimmed ? '🕶️ Dim: ON (Tap to show)' : '🕶️ Screen Dim: OFF';
  dimModeBtn.classList.toggle('active-dark', isDimmed);
});

synthPanel.addEventListener('click', (e) => {
  if (isDimmed && e.target === synthPanel) {
    dimModeBtn.click();
  }
});

function updateParameters() {
  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;
  document.getElementById('val-master').textContent = `${masterSlider.value}%`;
  document.getElementById('val-bed').textContent = `${bedSlider.value}%`;
  document.getElementById('val-tone').textContent = `${toneSlider.value} Hz`;
  document.getElementById('val-foliage').textContent = isNone ? 'OFF' : `${foliageSlider.value}%`;
  document.getElementById('val-distance').textContent = `${distanceSlider.value}%`;
  document.getElementById('val-depth').textContent = `${depthSlider.value}%`;

  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const distNorm = Number(distanceSlider.value) / 100;
  const foliageNorm = Number(foliageSlider.value) / 100;

  masterGain.gain.setTargetAtTime(masterSlider.value / 100, now, 0.08);
  bedFilter.frequency.setTargetAtTime(Number(toneSlider.value), now, 0.08);

  if (envLowpassFilter && envDryGain && envWetGain) {
    const airCutoff = Math.max(900, 4200 - (distNorm * 3200));
    envLowpassFilter.frequency.setTargetAtTime(airCutoff, now, 0.12);

    const dryLevel = Math.max(0.12, 1.0 - (distNorm * 0.78));
    const wetLevel = Math.min(0.88, 0.14 + (distNorm * 0.68));

    envDryGain.gain.setTargetAtTime(dryLevel, now, 0.12);
    envWetGain.gain.setTargetAtTime(wetLevel, now, 0.12);
  }

  if (!isAlarmRinging && !isMaxVolPreview) {
    const distanceAtten = 1.0 - (distNorm * 0.45);
    const avgPatterBoost = isNone ? 0 : Array.from(activeSurfaces).reduce((sum, k) => sum + (SURFACES[k]?.patterBoost || 1.0), 0) / activeSurfaces.size;
    const activeCountScale = activeSurfaces.size > 1 ? (1 / Math.sqrt(activeSurfaces.size)) : 1.0;

    const targetPatter = isNone
      ? 0.0001
      : foliageNorm * 0.95 * avgPatterBoost * distanceAtten;

    bedGain.gain.setTargetAtTime((bedSlider.value / 100) * 0.75, now, 0.08);
    patterGain.gain.setTargetAtTime(targetPatter, now, 0.08);
    depthGain.gain.setTargetAtTime((depthSlider.value / 100) * 0.55, now, 0.08);

    // Smoothly mix active surface droplet loops on the hardware bus
    Object.keys(surfaceLoopGains).forEach(key => {
      const gNode = surfaceLoopGains[key];
      const isSelected = !isNone && activeSurfaces.has(key);
      const targetSurfGain = isSelected
        ? Math.max(0.0001, foliageNorm * 1.15 * distanceAtten * activeCountScale)
        : 0.0001;
      gNode.gain.setTargetAtTime(targetSurfGain, now, 0.12);
    });
  }
}

[masterSlider, bedSlider, toneSlider, foliageSlider, distanceSlider, depthSlider].forEach(el => {
  el.addEventListener('input', () => {
    if (isNaturalCycle) {
      isNaturalCycle = false;
      clearTimeout(weatherCycleTimer);
      natureToggleBtn.classList.remove('active');
      statusDot.classList.remove('pulsing');
      natureToggleBtn.textContent = '🌱 Cycle: OFF';
      phaseLabel.textContent = 'Custom Mix';
    }
    updateParameters();
  });
});

renderLocationSurfaces();

// --- 9. CANVAS RAIN VISUALIZER (PAUSES AUTOMATICALLY WHEN SCREEN IS OFF) ---
const canvas = document.getElementById('rainCanvas');
const ctx = canvas.getContext('2d');
let drops = [];

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

const dropCount = window.innerWidth < 600 ? 110 : 200;
for (let i = 0; i < dropCount; i++) {
  drops.push({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    length: 7 + Math.random() * 12,
    speed: 4 + Math.random() * 5,
    alpha: 0.08 + Math.random() * 0.16
  });
}

function animateNightRain() {
  if (document.visibilityState === 'visible') {
    ctx.fillStyle = 'rgba(7, 10, 18, 0.3)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const baseIntensity = isPlaying ? (Number(bedSlider.value) / 100) : 0.2;
    const duckFactor = (isAlarmRinging || isMaxVolPreview) ? Math.max(0.15, 1.0 - (getAlarmSwellProgress() * 0.85)) : 1.0;
    const intensity = baseIntensity * duckFactor;
    const activeCount = Math.floor(drops.length * intensity);

    for (let i = 0; i < activeCount; i++) {
      const d = drops[i];
      ctx.strokeStyle = (isAlarmRinging || isMaxVolPreview)
        ? `rgba(251, 191, 36, ${d.alpha * 0.9})`
        : `rgba(148, 180, 230, ${d.alpha * (0.5 + intensity * 0.7)})`;
      ctx.lineWidth = currentLocation === 'window' ? 1.3 : 1;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x, d.y + d.length * (0.7 + intensity * 0.5));
      ctx.stroke();

      d.y += d.speed * (0.7 + intensity * 0.6);
      if (d.y > canvas.height) {
        d.y = -20;
        d.x = Math.random() * canvas.width;
      }
    }
  }
  requestAnimationFrame(animateNightRain);
}
animateNightRain();
