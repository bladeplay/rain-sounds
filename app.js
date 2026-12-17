// =========================================================================
// GENTLE NIGHT RAIN - 100% LOCK-SCREEN SAFE NATIVE HTML5 AUDIO ENGINE
// =========================================================================

// Native Hardware Audio Players (Immune to OS background tab suspension)
const rainPlayer = document.getElementById('rainPlayer');
const alarmPlayer = document.getElementById('alarmPlayer');

// --- 1. PROCEDURAL AUDIO-TO-WAV GENERATOR (IN-MEMORY WAV BLOBS) ---
function bufferToWaveBlob(samplesL, samplesR, sampleRate) {
  const numSamples = samplesL.length;
  const numChannels = samplesR ? 2 : 1;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  function writeStr(offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.max(-1, Math.min(1, samplesL[i]));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true);
    offset += 2;
    if (numChannels === 2) {
      const sR = Math.max(-1, Math.min(1, samplesR[i]));
      view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

// Generates seamless 10-second high-fidelity stereo rain loop
function generateRainWaveBlob(toneHz, foliageLevel, surfacesSet, distancePct) {
  const sampleRate = 22050;
  const duration = 10.0;
  const totalSamples = Math.floor(sampleRate * duration);
  const chL = new Float32Array(totalSamples);
  const chR = new Float32Array(totalSamples);

  // 1. Continuous Rain Bed (Pink Filtered Noise + Tone & Depth Shaping)
  let b0L = 0, b1L = 0, b2L = 0, lpL = 0;
  let b0R = 0, b1R = 0, b2R = 0, lpR = 0;
  const distAtten = 1.0 - (distancePct * 0.45);
  const washGain = 0.052 * (bedSlider.value / 100);
  const depthBoost = 1.0 + ((depthSlider.value / 100) * 0.45);
  const toneAlpha = Math.min(0.95, Math.max(0.12, (2 * Math.PI * toneHz) / (sampleRate + 2 * Math.PI * toneHz)));

  for (let i = 0; i < totalSamples; i++) {
    const wL = Math.random() * 2 - 1;
    const wR = Math.random() * 2 - 1;

    b0L = 0.992 * b0L + wL * 0.055 * depthBoost;
    b1L = 0.96 * b1L + wL * 0.11;
    b2L = 0.82 * b2L + wL * 0.22;
    const rawL = (b0L + b1L + b2L + wL * 0.28) * washGain;
    lpL = lpL + toneAlpha * (rawL - lpL);
    chL[i] = lpL;

    b0R = 0.992 * b0R + wR * 0.055 * depthBoost;
    b1R = 0.96 * b1R + wR * 0.11;
    b2R = 0.82 * b2R + wR * 0.22;
    const rawR = (b0R + b1R + b2R + wR * 0.28) * washGain;
    lpR = lpR + toneAlpha * (rawR - lpR);
    chR[i] = lpR;
  }

  // 2. High-Density Micro Patter
  const numPatter = Math.floor(3500 * (foliageLevel / 100));
  for (let n = 0; n < numPatter; n++) {
    const idx = Math.floor(Math.random() * (totalSamples - 400));
    const len = Math.floor(sampleRate * (0.003 + Math.random() * 0.005));
    const pan = Math.random();
    const amp = (0.012 + Math.random() * 0.022) * distAtten;

    for (let j = 0; j < len && (idx + j) < totalSamples; j++) {
      const env = Math.sin((j / len) * Math.PI);
      const val = (Math.random() * 2 - 1) * amp * env;
      chL[idx + j] += val * (1 - pan * 0.7);
      chR[idx + j] += val * (0.3 + pan * 0.7);
    }
  }

  // 3. Location-Specific Surface Impact Transients & Bubbles
  if (!surfacesSet.has('none') && surfacesSet.size > 0) {
    const activeList = Array.from(surfacesSet);
    const dropDensity = Math.floor(280 * (foliageLevel / 100));

    for (let n = 0; n < dropDensity; n++) {
      const idx = Math.floor(Math.random() * (totalSamples - sampleRate * 0.15));
      const surfKey = activeList[Math.floor(Math.random() * activeList.length)];
      const surf = SURFACES[surfKey];
      if (!surf || surf.snapAmp <= 0) continue;

      const pan = (Math.random() * 2 - 1) * 0.75;
      const gainL = Math.cos((pan + 1) * Math.PI / 4);
      const gainR = Math.sin((pan + 1) * Math.PI / 4);
      const amp = (0.035 + Math.random() * 0.04) * surf.snapAmp * distAtten;

      const dLen = Math.floor(sampleRate * surf.snapDecay);
      const freq = surf.snapFreq + (Math.random() * 200 - 100);
      const step = (2 * Math.PI * freq) / sampleRate;

      for (let j = 0; j < dLen && (idx + j) < totalSamples; j++) {
        const env = Math.exp(-j / (dLen * 0.35));
        const s = Math.sin(j * step) * amp * env;
        chL[idx + j] += s * gainL;
        chR[idx + j] += s * gainR;
      }

      if (Math.random() < surf.bubbleMix) {
        const bLen = Math.floor(sampleRate * 0.035);
        const bFreq = surf.bubbleFreq * 1.15;
        const bStep = (2 * Math.PI * bFreq) / sampleRate;
        for (let j = 0; j < bLen && (idx + j) < totalSamples; j++) {
          const env = Math.exp(-j / (bLen * 0.38));
          const s = Math.sin(j * bStep) * (amp * 0.35) * env;
          chL[idx + j] += s * gainL;
          chR[idx + j] += s * gainR;
        }
      }
    }
  }

  // Symmetrical Boundary Crossfade (Zero Clicks / Pops at Loop Wrap)
  const fadeLen = Math.floor(sampleRate * 0.35);
  for (let i = 0; i < fadeLen; i++) {
    const alpha = i / fadeLen;
    chL[i] = (chL[i] * alpha) + (chL[totalSamples - fadeLen + i] * (1 - alpha));
    chL[totalSamples - fadeLen + i] = chL[i];

    chR[i] = (chR[i] * alpha) + (chR[totalSamples - fadeLen + i] * (1 - alpha));
    chR[totalSamples - fadeLen + i] = chR[i];
  }

  return bufferToWaveBlob(chL, chR, sampleRate);
}

// Generates seamless alarm chime audio wave
function generateAlarmWaveBlob(soundKey) {
  const profile = ALARM_SOUND_PROFILES[soundKey] || ALARM_SOUND_PROFILES.chimes;
  const sampleRate = 22050;
  const duration = 12.0;
  const totalSamples = Math.floor(sampleRate * duration);
  const chL = new Float32Array(totalSamples);
  const chR = new Float32Array(totalSamples);

  const strikes = [0.1, 0.8, 2.2, 3.0, 4.4, 5.2, 6.6, 7.4, 8.8, 9.6, 11.0];
  strikes.forEach((sec, idx) => {
    const startIdx = Math.floor(sec * sampleRate);
    const freq = profile.notes[idx % profile.notes.length];
    const nSamples = Math.min(totalSamples - startIdx, Math.floor(sampleRate * profile.decay));
    const pan = (idx % 2 === 0 ? 0.35 : -0.35);
    const gainL = Math.cos((pan + 1) * Math.PI / 4);
    const gainR = Math.sin((pan + 1) * Math.PI / 4);

    for (let i = 0; i < nSamples; i++) {
      const t = i / sampleRate;
      const attack = Math.min(1.0, t / 0.05);
      const env = attack * Math.exp(-t / (profile.decay * 0.32));
      const s = Math.sin(2 * Math.PI * freq * t) * 0.35 * env;
      chL[startIdx + i] += s * gainL;
      chR[startIdx + i] += s * gainR;
    }
  });

  return bufferToWaveBlob(chL, chR, sampleRate);
}

// --- 2. LOCK-SCREEN MEDIASESSION INTEGRATION ---
function setupMediaSession() {
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'Gentle Night Rain',
      artist: 'Overnight Ambient & Smart Alarm',
      album: 'Sleep Space'
    });
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    navigator.mediaSession.setActionHandler('play', () => {
      if (!isPlaying) powerBtn.click();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      if (isPlaying) powerBtn.click();
    });
  }
}

// --- 3. WAKE LOCK & HAPTICS ---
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
    } catch (err) {}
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
  if (wakeLockActive) releaseWakeLock();
  else requestWakeLock();
});

document.addEventListener('visibilitychange', () => {
  if (isPlaying && rainPlayer && rainPlayer.paused) {
    rainPlayer.play().catch(() => {});
  }
  updateClockAndCheckAlarms();
});

function triggerHaptic(pattern = [60]) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

// --- 4. ALARM PROFILES ---
const ALARM_SOUND_PROFILES = {
  bowls: { name: 'Tibetan Bowls', notes: [216, 288, 384, 432, 512], decay: 4.2 },
  chimes: { name: 'Golden Chimes', notes: [261.63, 329.63, 392, 523.25, 659.25, 783.99], decay: 3.4 },
  harp: { name: 'Dawn Harp', notes: [329.63, 392, 440, 659.25, 880], decay: 2.4 },
  gong: { name: 'Zen Gong', notes: [110, 146.83, 220, 293.66], decay: 4.8 }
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
let alarmSwellInterval = null;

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

  if (!isPlaying) powerBtn.click();
});

function updateClockAndCheckAlarms() {
  const now = new Date();
  const detectedZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';

  const hours24 = String(now.getHours()).padStart(2, '0');
  const mins24 = String(now.getMinutes()).padStart(2, '0');
  const currentHM = `${hours24}:${mins24}`;
  const secondsStr = String(now.getSeconds()).padStart(2, '0');

  const dateStr = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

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
if (rainPlayer) {
  rainPlayer.addEventListener('timeupdate', updateClockAndCheckAlarms);
}
renderAlarms();
updateClockAndCheckAlarms();

// =========================================================================
// --- 6. PHYSICAL ACOUSTIC MATRICES & LOCATION PRESETS ---
// =========================================================================
let isPlaying = false;
let isDimmed = false;

let currentLocation = 'night';
let activeSurfaces = new Set(['none']);
let isNaturalCycle = false;
let weatherCycleTimer = null;
let currentPhaseIndex = 1;
let currentRainBlobUrl = null;
let currentAlarmBlobUrl = null;

const SURFACES = {
  none: { id: 'none', label: '🌌 Open Night Air', hint: 'No Close Surface (Pure Atmospheric Wash)', snapAmp: 0.0, snapFreq: 1100, snapDecay: 0.01, bubbleFreq: 400, bubbleMix: 0.0 },
  foliage: { id: 'foliage', label: '🌿 Wet Foliage', hint: 'Canopy Leaves & Forest Drip', snapAmp: 0.22, snapFreq: 1400, snapDecay: 0.035, bubbleFreq: 520, bubbleMix: 0.85 },
  puddle: { id: 'puddle', label: '🌊 Forest Puddle', hint: 'Deep Water Cavities & Ground Pools', snapAmp: 0.18, snapFreq: 850, snapDecay: 0.045, bubbleFreq: 380, bubbleMix: 0.95 },
  glass: { id: 'glass', label: '🪟 Window Glass', hint: 'Soft Damped Pane Ticks', snapAmp: 0.25, snapFreq: 2800, snapDecay: 0.016, bubbleFreq: 1050, bubbleMix: 0.65 },
  tin: { id: 'tin', label: '🥫 Roof Tin', hint: 'Overhang / Corrugated Metal Roof Chatter', snapAmp: 0.28, snapFreq: 1900, snapDecay: 0.048, bubbleFreq: 850, bubbleMix: 0.82 },
  stone: { id: 'stone', label: '🪨 Stone Slab', hint: 'Ledge Slab & Dense Shingle Slap', snapAmp: 0.25, snapFreq: 2100, snapDecay: 0.024, bubbleFreq: 700, bubbleMix: 0.65 }
};

const LOCATIONS = {
  night: { name: 'Gentle Night', allowedSurfaces: ['none'], defaultSurfaces: ['none'], multiSelect: false, bed: 78, tone: 1050, foliage: 0, distance: 75, depth: 50 },
  canopy: { name: 'Forest Canopy', allowedSurfaces: ['foliage', 'puddle'], defaultSurfaces: ['foliage'], multiSelect: true, bed: 62, tone: 980, foliage: 82, distance: 60, depth: 45 },
  window: { name: 'Window Side', allowedSurfaces: ['glass', 'tin', 'stone'], defaultSurfaces: ['glass'], multiSelect: true, bed: 55, tone: 1650, foliage: 78, distance: 45, depth: 25 },
  roof: { name: 'Cozy Roof', allowedSurfaces: ['tin', 'stone'], defaultSurfaces: ['stone'], multiSelect: false, bed: 76, tone: 820, foliage: 74, distance: 65, depth: 48 }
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

function renderLocationSurfaces() {
  const loc = LOCATIONS[currentLocation];
  surfacesGridEl.innerHTML = '';

  const validSurfaces = Array.from(activeSurfaces).filter(s => loc.allowedSurfaces.includes(s));
  activeSurfaces = new Set(validSurfaces.length === 0 ? loc.defaultSurfaces : validSurfaces);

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
          if (activeSurfaces.size > 1) activeSurfaces.delete(surfKey);
        } else {
          activeSurfaces.add(surfKey);
        }
      } else {
        activeSurfaces = new Set([surfKey]);
      }
      renderLocationSurfaces();
      rebuildRainAudioTrack();
    });

    surfacesGridEl.appendChild(btn);
  });
}

// Rebuilds the in-memory seamless WAV buffer and hot-swaps rainPlayer.src without stopping playback
let rebuildDebounceTimer = null;
function rebuildRainAudioTrack() {
  clearTimeout(rebuildDebounceTimer);
  rebuildDebounceTimer = setTimeout(() => {
    updateUiValues();
    const toneVal = Number(toneSlider.value);
    const foliageVal = activeSurfaces.has('none') ? 0 : Number(foliageSlider.value);
    const distNorm = Number(distanceSlider.value) / 100;

    const rainBlob = generateRainWaveBlob(toneVal, foliageVal, activeSurfaces, distNorm);
    const newUrl = URL.createObjectURL(rainBlob);

    if (rainPlayer) {
      const prevTime = rainPlayer.currentTime || 0;
      const wasPlaying = !rainPlayer.paused && isPlaying;
      rainPlayer.src = newUrl;
      rainPlayer.volume = Math.max(0.01, Math.min(1.0, (masterSlider.value / 100) * 0.95));
      if (wasPlaying) {
        rainPlayer.currentTime = prevTime % 10.0;
        rainPlayer.play().catch(() => {});
      }
    }

    if (currentRainBlobUrl) URL.revokeObjectURL(currentRainBlobUrl);
    currentRainBlobUrl = newUrl;
  }, 60);
}

function updateUiValues() {
  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;
  document.getElementById('val-master').textContent = `${masterSlider.value}%`;
  document.getElementById('val-bed').textContent = `${bedSlider.value}%`;
  document.getElementById('val-tone').textContent = `${toneSlider.value} Hz`;
  document.getElementById('val-foliage').textContent = isNone ? 'OFF' : `${foliageSlider.value}%`;
  document.getElementById('val-distance').textContent = `${distanceSlider.value}%`;
  document.getElementById('val-depth').textContent = `${depthSlider.value}%`;

  if (rainPlayer && !isAlarmRinging && !isMaxVolPreview) {
    rainPlayer.volume = Math.max(0.01, Math.min(1.0, (masterSlider.value / 100) * 0.95));
  }
}

// --- 7. HARDWARE NATIVE ALARM SWELL & TRIGGER ---
function getAlarmSwellProgress() {
  if (isMaxVolPreview) return 1.0;
  if (!isAlarmRinging) return 0;
  const elapsedSec = (Date.now() - alarmStartTimeMs) / 1000;
  return Math.min(1.0, Math.max(0.01, elapsedSec / SWELL_DURATION_SECONDS));
}

function startHardwareAlarmTrack(soundKey, swellSeconds) {
  if (!alarmPlayer) return;
  const alarmBlob = generateAlarmWaveBlob(soundKey);
  const alarmUrl = URL.createObjectURL(alarmBlob);

  if (currentAlarmBlobUrl) URL.revokeObjectURL(currentAlarmBlobUrl);
  currentAlarmBlobUrl = alarmUrl;

  alarmPlayer.src = alarmUrl;
  alarmPlayer.loop = true;

  if (swellSeconds > 0) {
    alarmPlayer.volume = 0.05;
    alarmPlayer.play().catch(() => {});

    clearInterval(alarmSwellInterval);
    const startVol = 0.05;
    const targetVol = Math.max(0.2, Math.min(1.0, masterSlider.value / 100));
    const startTime = Date.now();

    alarmSwellInterval = setInterval(() => {
      const elapsed = (Date.now() - startTime) / 1000;
      const prog = Math.min(1.0, elapsed / swellSeconds);
      alarmPlayer.volume = startVol + (targetVol - startVol) * prog;

      if (rainPlayer) {
        const duckFactor = Math.max(0.12, 1.0 - prog * 0.88);
        rainPlayer.volume = (masterSlider.value / 100) * 0.95 * duckFactor;
      }

      if (prog >= 1.0) clearInterval(alarmSwellInterval);
    }, 250);
  } else {
    alarmPlayer.volume = Math.max(0.2, Math.min(1.0, masterSlider.value / 100));
    alarmPlayer.play().catch(() => {});
    if (rainPlayer) rainPlayer.volume = (masterSlider.value / 100) * 0.12;
  }
}

function stopHardwareAlarmTrack() {
  clearInterval(alarmSwellInterval);
  if (alarmPlayer) {
    alarmPlayer.pause();
    alarmPlayer.currentTime = 0;
  }
  if (rainPlayer && isPlaying) {
    rainPlayer.volume = Math.max(0.01, Math.min(1.0, (masterSlider.value / 100) * 0.95));
  }
}

function stopMaxVolPreview() {
  isMaxVolPreview = false;
  clearTimeout(maxVolTimeout);
  testMaxVolBtn.classList.remove('active-max');
  testMaxVolBtn.textContent = '🔊 Max Vol';
  stopHardwareAlarmTrack();
}

testMaxVolBtn.addEventListener('click', () => {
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
  startHardwareAlarmTrack(snd, 0);

  maxVolTimeout = setTimeout(() => {
    if (isMaxVolPreview) stopMaxVolPreview();
  }, 8000);
});

function startGentleAlarm(alarmId = null, soundKey = null) {
  if (isAlarmRinging) return;
  if (isMaxVolPreview) stopMaxVolPreview();

  requestWakeLock();
  triggerHaptic([120, 60, 120]);

  isAlarmRinging = true;
  activeRingingAlarmId = alarmId;
  activeRingingSound = soundKey || alarmSoundSelect.value || 'chimes';
  alarmStartTimeMs = Date.now();

  fullscreenOverlay.classList.add('active');
  startHardwareAlarmTrack(activeRingingSound, SWELL_DURATION_SECONDS);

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
  stopHardwareAlarmTrack();

  fullscreenOverlay.classList.remove('active');
  overlaySwellFill.style.width = '1%';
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
  if (targetAlarm) targetAlarm.snoozeUntil = null;
  renderAlarms();
});

testAlarmBtn.addEventListener('click', () => {
  startGentleAlarm(alarms[0]?.id || null, alarmSoundSelect.value);
});

// --- 8. WEATHER SCENARIO MODIFIERS ---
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
  const targetDrop = currentLocation === 'night' ? 0 : Math.min(100, Math.max(20, Math.round(baseLoc.foliage * mod.dropScale)));
  const targetDepth = Math.min(100, Math.max(15, Math.round(baseLoc.depth * mod.depthScale)));

  bedSlider.value = targetBed;
  toneSlider.value = targetTone;
  foliageSlider.value = targetDrop;
  depthSlider.value = targetDepth;
  rebuildRainAudioTrack();

  const jitter = (Math.random() * 6000) - 3000;
  weatherCycleTimer = setTimeout(runWeatherCycle, mod.duration + jitter);
}

// --- 9. UI EVENT LISTENERS ---
powerBtn.addEventListener('click', () => {
  triggerHaptic([50]);
  if (isPlaying) {
    isPlaying = false;
    if (rainPlayer) rainPlayer.pause();
    powerBtn.textContent = '▶ Start';
    powerBtn.classList.remove('active');
    releaseWakeLock();
    setupMediaSession();
  } else {
    isPlaying = true;
    if (!rainPlayer.src || rainPlayer.src === '') {
      rebuildRainAudioTrack();
    }
    rainPlayer.play().then(() => {
      powerBtn.textContent = '⏹ Pause';
      powerBtn.classList.add('active');
      requestWakeLock();
      setupMediaSession();
    }).catch(err => {
      console.warn('Playback gesture required:', err);
    });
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

    if (isNaturalCycle) {
      clearTimeout(weatherCycleTimer);
      runWeatherCycle();
    } else {
      phaseLabel.textContent = `Steady (${loc.name})`;
      bedSlider.value = loc.bed;
      toneSlider.value = loc.tone;
      foliageSlider.value = loc.foliage;
      distanceSlider.value = loc.distance;
      depthSlider.value = loc.depth;
      rebuildRainAudioTrack();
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
  if (isDimmed && e.target === synthPanel) dimModeBtn.click();
});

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
    rebuildRainAudioTrack();
  });
});

// Initialize UI
renderLocationSurfaces();
rebuildRainAudioTrack();

// --- 10. LIGHTWEIGHT CANVAS RAIN VISUALIZER ---
const canvas = document.getElementById('rainCanvas');
const ctx = canvas.getContext('2d');
let drops = [];

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

const dropCount = window.innerWidth < 600 ? 90 : 160;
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

// --- 11. PWA SERVICE WORKER & ONE-TAP APP INSTALLER ---
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(err => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

let deferredInstallPrompt = null;
const installAppBtn = document.getElementById('installAppBtn');

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (installAppBtn) {
    installAppBtn.style.display = 'block';
  }
});

if (installAppBtn) {
  installAppBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      installAppBtn.style.display = 'none';
    }
    deferredInstallPrompt = null;
  });
}

window.addEventListener('appinstalled', () => {
  if (installAppBtn) installAppBtn.style.display = 'none';
  deferredInstallPrompt = null;
});
