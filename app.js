// =========================================================================
// GENTLE NIGHT RAIN - GLITCH-FREE MOBILE AUDIO & MULTI-ALARM ENGINE
// =========================================================================

// --- 1. SILENT BACKGROUND KEEPALIVE ANCHOR ---
const silentAudio = document.getElementById('silentAudioAnchor');

function createSimpleSilentWavURI() {
  // Ultra-lightweight 1-second clean PCM anchor
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  function writeStr(offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return 'data:audio/wav;base64,' + btoa(binary);
}

if (silentAudio) {
  silentAudio.src = createSimpleSilentWavURI();
  silentAudio.loop = true;
  silentAudio.volume = 0.001;
}

function setupMediaSession() {
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'Gentle Night Rain',
      artist: 'Spatial Rain & Multi-Alarm',
      album: 'Ambient Sleep Space'
    });
    navigator.mediaSession.setActionHandler('play', () => { if (!isPlaying) powerBtn.click(); });
    navigator.mediaSession.setActionHandler('pause', () => { if (isPlaying) powerBtn.click(); });
  }
}

// --- 2. WAKE LOCK & HAPTICS ---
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
  if (isPlaying && audioCtx && audioCtx.state !== 'running') {
    audioCtx.resume().catch(() => {});
  }
  updateClockAndCheckAlarms();
});

function triggerHaptic(pattern = [60]) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

// --- 3. ALARM PROFILES ---
const ALARM_SOUND_PROFILES = {
  bowls: { name: 'Tibetan Bowls', notes: [216, 288, 384, 432, 512], harm: 2.01, decay: 4.0 },
  chimes: { name: 'Golden Chimes', notes: [261.63, 329.63, 392, 523.25, 659.25, 783.99], harm: 2.0, decay: 3.2 },
  harp: { name: 'Dawn Harp', notes: [329.63, 392, 440, 659.25, 880], harm: 3.0, decay: 2.2 },
  gong: { name: 'Zen Gong', notes: [110, 146.83, 220, 293.66], harm: 1.48, decay: 4.8 }
};

// --- 4. MULTI-ALARM MANAGER & CLOCK ---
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
renderAlarms();
updateClockAndCheckAlarms();

// =========================================================================
// --- 5. ULTRA-LIGHTWEIGHT DSP ENGINE (NO CPU CONVOLUTION) ---
// =========================================================================
let audioCtx = null;
let isPlaying = false;
let masterGain, bedGain, bedFilter, patterGain, patterFilter, depthGain, depthFilter;
let envDistanceFilter;
let surfaceLoopGains = {};
let isDimmed = false;

let currentLocation = 'night';
let activeSurfaces = new Set(['none']);
let isNaturalCycle = false;
let weatherCycleTimer = null;
let currentPhaseIndex = 1;

const SURFACES = {
  none: { id: 'none', label: '🌌 Open Night Air', hint: 'No Close Surface (Pure Atmospheric Wash)', patterBoost: 0.0, snapFreq: 1100, snapDecay: 0.01, snapAmp: 0.0, bubbleFreq: 400, bubbleMix: 0.0 },
  foliage: { id: 'foliage', label: '🌿 Wet Foliage', hint: 'Canopy Leaves & Forest Drip', patterBoost: 1.15, snapFreq: 1400, snapDecay: 0.035, snapAmp: 0.22, bubbleFreq: 520, bubbleMix: 0.85 },
  puddle: { id: 'puddle', label: '🌊 Forest Puddle', hint: 'Deep Water Cavities & Ground Pools', patterBoost: 0.95, snapFreq: 850, snapDecay: 0.045, snapAmp: 0.18, bubbleFreq: 380, bubbleMix: 0.95 },
  glass: { id: 'glass', label: '🪟 Window Glass', hint: 'Soft Damped Pane Ticks', patterBoost: 1.25, snapFreq: 2800, snapDecay: 0.016, snapAmp: 0.25, bubbleFreq: 1050, bubbleMix: 0.65 },
  tin: { id: 'tin', label: '🥫 Roof Tin', hint: 'Overhang / Corrugated Metal Roof Chatter', patterBoost: 1.40, snapFreq: 1900, snapDecay: 0.048, snapAmp: 0.28, bubbleFreq: 850, bubbleMix: 0.82 },
  stone: { id: 'stone', label: '🪨 Stone Slab', hint: 'Ledge Slab & Dense Shingle Slap', patterBoost: 1.35, snapFreq: 2100, snapDecay: 0.024, snapAmp: 0.25, bubbleFreq: 700, bubbleMix: 0.65 }
};

const LOCATIONS = {
  night: { name: 'Gentle Night', allowedSurfaces: ['none'], defaultSurfaces: ['none'], multiSelect: false, bed: 78, tone: 1050, foliage: 0, distance: 75, depth: 50, patterFreq: 1200, depthFreq: 260 },
  canopy: { name: 'Forest Canopy', allowedSurfaces: ['foliage', 'puddle'], defaultSurfaces: ['foliage'], multiSelect: true, bed: 62, tone: 980, foliage: 82, distance: 60, depth: 45, patterFreq: 1300, depthFreq: 240 },
  window: { name: 'Window Side', allowedSurfaces: ['glass', 'tin', 'stone'], defaultSurfaces: ['glass'], multiSelect: true, bed: 55, tone: 1650, foliage: 78, distance: 45, depth: 25, patterFreq: 1950, depthFreq: 340 },
  roof: { name: 'Cozy Roof', allowedSurfaces: ['tin', 'stone'], defaultSurfaces: ['stone'], multiSelect: false, bed: 76, tone: 820, foliage: 74, distance: 65, depth: 48, patterFreq: 1050, depthFreq: 200 }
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
      updateParameters();
    });

    surfacesGridEl.appendChild(btn);
  });
}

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
  const distanceAtten = 1.0 - (distNorm * 0.4);
  const foliageNorm = Number(foliageSlider.value) / 100;
  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;

  const avgPatterBoost = isNone ? 0 : Array.from(activeSurfaces).reduce((sum, k) => sum + (SURFACES[k]?.patterBoost || 1.0), 0) / activeSurfaces.size;
  const activeCountScale = activeSurfaces.size > 1 ? (1 / Math.sqrt(activeSurfaces.size)) : 1.0;

  const targetBed = (bedSlider.value / 100) * 0.75 * targetDuckFactor;
  const targetPatter = isNone ? 0.0001 : foliageNorm * 0.9 * avgPatterBoost * distanceAtten * targetDuckFactor;
  const targetDepth = (depthSlider.value / 100) * 0.55 * targetDuckFactor;

  if (bedGain) {
    bedGain.gain.cancelScheduledValues(now);
    bedGain.gain.setTargetAtTime(targetBed, now, rampSeconds > 1 ? 0.5 : 0.08);
  }
  if (patterGain) {
    patterGain.gain.cancelScheduledValues(now);
    patterGain.gain.setTargetAtTime(targetPatter, now, rampSeconds > 1 ? 0.5 : 0.08);
  }
  if (depthGain) {
    depthGain.gain.cancelScheduledValues(now);
    depthGain.gain.setTargetAtTime(targetDepth, now, rampSeconds > 1 ? 0.5 : 0.08);
  }

  Object.keys(surfaceLoopGains).forEach(key => {
    const gNode = surfaceLoopGains[key];
    const isSelected = !isNone && activeSurfaces.has(key);
    const targetSurfGain = isSelected
      ? Math.max(0.0001, foliageNorm * 1.1 * distanceAtten * activeCountScale * targetDuckFactor)
      : 0.0001;
    gNode.gain.cancelScheduledValues(now);
    gNode.gain.setTargetAtTime(targetSurfGain, now, rampSeconds > 1 ? 0.5 : 0.08);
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
  if (audioCtx && audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
  requestWakeLock();
  triggerHaptic([120, 60, 120]);

  isAlarmRinging = true;
  activeRingingAlarmId = alarmId;
  activeRingingSound = soundKey || alarmSoundSelect.value || 'chimes';
  alarmStartTimeMs = Date.now();

  fullscreenOverlay.classList.add('active');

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
  if (targetAlarm) targetAlarm.snoozeUntil = null;
  renderAlarms();
});

testAlarmBtn.addEventListener('click', () => {
  startGentleAlarm(alarms[0]?.id || null, alarmSoundSelect.value);
});

// =========================================================================
// --- 6. SMOOTH ZERO-CLICK LOOP GENERATORS ---
// =========================================================================

function applySmoothCrossfade(buffer, fadeSec = 0.2) {
  const sr = buffer.sampleRate;
  const fadeLen = Math.floor(sr * fadeSec);
  const total = buffer.length;

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const d = buffer.getChannelData(ch);
    for (let i = 0; i < fadeLen; i++) {
      const alpha = i / fadeLen;
      const startVal = d[i];
      const endVal = d[total - fadeLen + i];
      d[i] = (startVal * alpha) + (endVal * (1 - alpha));
      d[total - fadeLen + i] = d[i];
    }
  }
}

function createCleanRainWashBuffer(ctx) {
  const duration = 6.0;
  const len = Math.floor(ctx.sampleRate * duration);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  let b0L=0, b1L=0, b2L=0;
  let b0R=0, b1R=0, b2R=0;

  for (let i = 0; i < len; i++) {
    const wL = Math.random() * 2 - 1;
    const wR = Math.random() * 2 - 1;

    b0L = 0.992 * b0L + wL * 0.058;
    b1L = 0.96 * b1L + wL * 0.12;
    b2L = 0.82 * b2L + wL * 0.24;
    L[i] = (b0L + b1L + b2L + wL * 0.3) * 0.04;

    b0R = 0.992 * b0R + wR * 0.058;
    b1R = 0.96 * b1R + wR * 0.12;
    b2R = 0.82 * b2R + wR * 0.24;
    R[i] = (b0R + b1R + b2R + wR * 0.3) * 0.04;
  }

  applySmoothCrossfade(buf, 0.25);
  return buf;
}

function createCleanPatterBuffer(ctx) {
  const duration = 8.0;
  const len = Math.floor(ctx.sampleRate * duration);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  const numImpacts = 4000;
  for (let n = 0; n < numImpacts; n++) {
    const idx = Math.floor(Math.random() * (len - 800));
    const pLen = Math.floor(ctx.sampleRate * (0.003 + Math.random() * 0.006));
    const pan = Math.random();
    const amp = (0.02 + Math.random() * 0.04);

    for (let j = 0; j < pLen && (idx + j) < len; j++) {
      const env = Math.sin((j / pLen) * Math.PI);
      const val = (Math.random() * 2 - 1) * amp * env;
      L[idx + j] += val * (1 - pan * 0.7);
      R[idx + j] += val * (0.3 + pan * 0.7);
    }
  }

  applySmoothCrossfade(buf, 0.25);
  return buf;
}

function createCleanSurfaceDropletBuffer(ctx, surf) {
  const duration = 10.0;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * duration);
  const buf = ctx.createBuffer(2, len, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  const numDrops = 240;
  for (let n = 0; n < numDrops; n++) {
    const idx = Math.floor(Math.random() * (len - sr * 0.1));
    const pan = (Math.random() * 2 - 1) * 0.7;
    const gainL = Math.cos((pan + 1) * Math.PI / 4);
    const gainR = Math.sin((pan + 1) * Math.PI / 4);
    const amp = (0.03 + Math.random() * 0.04) * (surf.snapAmp / 0.22);

    const dLen = Math.floor(sr * surf.snapDecay);
    const freq = surf.snapFreq + (Math.random() * 300 - 150);
    const step = (2 * Math.PI * freq) / sr;

    for (let j = 0; j < dLen && (idx + j) < len; j++) {
      const env = Math.exp(-j / (dLen * 0.35));
      const s = Math.sin(j * step) * amp * env;
      L[idx + j] += s * gainL;
      R[idx + j] += s * gainR;
    }

    if (Math.random() < surf.bubbleMix) {
      const bLen = Math.floor(sr * 0.04);
      const bFreq = surf.bubbleFreq * 1.2;
      const bStep = (2 * Math.PI * bFreq) / sr;
      for (let j = 0; j < bLen && (idx + j) < len; j++) {
        const env = Math.exp(-j / (bLen * 0.4));
        const s = Math.sin(j * bStep) * (amp * 0.35) * env;
        L[idx + j] += s * gainL;
        R[idx + j] += s * gainR;
      }
    }
  }

  applySmoothCrossfade(buf, 0.25);
  return buf;
}

function createCleanAlarmLoopBuffer(ctx, profile) {
  const duration = 12.0;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * duration);
  const buf = ctx.createBuffer(2, len, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  const strikes = [0.1, 0.8, 2.2, 3.0, 4.4, 5.2, 6.6, 7.4, 8.8, 9.6, 11.0];
  strikes.forEach((sec, idx) => {
    const startIdx = Math.floor(sec * sr);
    const freq = profile.notes[idx % profile.notes.length];
    const nSamples = Math.min(len - startIdx, Math.floor(sr * profile.decay));
    const pan = (idx % 2 === 0 ? 0.3 : -0.3);
    const gainL = Math.cos((pan + 1) * Math.PI / 4);
    const gainR = Math.sin((pan + 1) * Math.PI / 4);

    for (let i = 0; i < nSamples; i++) {
      const t = i / sr;
      const attack = Math.min(1.0, t / 0.05);
      const env = attack * Math.exp(-t / (profile.decay * 0.3));
      const s = Math.sin(2 * Math.PI * freq * t) * 0.22 * env;
      L[startIdx + i] += s * gainL;
      R[startIdx + i] += s * gainR;
    }
  });

  applySmoothCrossfade(buf, 0.25);
  return buf;
}

function initAudio() {
  audioCtx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });

  masterGain = audioCtx.createGain();
  masterGain.gain.value = masterSlider.value / 100;
  masterGain.connect(audioCtx.destination);

  alarmMasterBus = audioCtx.createGain();
  alarmMasterBus.gain.value = 0.0001;
  alarmMasterBus.connect(audioCtx.destination);

  // Pre-bake alarm loops
  Object.keys(ALARM_SOUND_PROFILES).forEach(key => {
    prebakedAlarmBuffers[key] = createCleanAlarmLoopBuffer(audioCtx, ALARM_SOUND_PROFILES[key]);
  });

  const washBuf = createCleanRainWashBuffer(audioCtx);
  const patterBuf = createCleanPatterBuffer(audioCtx);
  const loc = LOCATIONS[currentLocation];

  // --- FAST BIQUAD SPATIAL DISTANCE BUS (Zero CPU convolution) ---
  envDistanceFilter = audioCtx.createBiquadFilter();
  envDistanceFilter.type = 'lowpass';
  envDistanceFilter.frequency.value = 2600;
  envDistanceFilter.Q.value = 0.3;
  envDistanceFilter.connect(masterGain);

  // Layer 1: Wash
  const bedSource = audioCtx.createBufferSource();
  bedSource.buffer = washBuf;
  bedSource.loop = true;

  bedFilter = audioCtx.createBiquadFilter();
  bedFilter.type = 'lowpass';
  bedFilter.frequency.value = Number(toneSlider.value);
  bedFilter.Q.value = 0.3;

  bedGain = audioCtx.createGain();
  bedGain.gain.value = (bedSlider.value / 100) * 0.75;

  bedSource.connect(bedFilter);
  bedFilter.connect(bedGain);
  bedGain.connect(masterGain);
  bedSource.start();

  // Layer 2: Patter
  const patterSource = audioCtx.createBufferSource();
  patterSource.buffer = patterBuf;
  patterSource.loop = true;

  patterFilter = audioCtx.createBiquadFilter();
  patterFilter.type = 'bandpass';
  patterFilter.frequency.value = loc.patterFreq;
  patterFilter.Q.value = 0.85;

  patterGain = audioCtx.createGain();
  patterGain.gain.value = 0.0001;

  patterSource.connect(patterFilter);
  patterFilter.connect(patterGain);
  patterGain.connect(envDistanceFilter);
  patterSource.start();

  // Layer 3: Depth
  const depthSource = audioCtx.createBufferSource();
  depthSource.buffer = washBuf;
  depthSource.loop = true;
  depthSource.playbackRate.value = 0.82;

  depthFilter = audioCtx.createBiquadFilter();
  depthFilter.type = 'bandpass';
  depthFilter.frequency.value = loc.depthFreq;
  depthFilter.Q.value = 0.8;

  depthGain = audioCtx.createGain();
  depthGain.gain.value = (depthSlider.value / 100) * 0.55;

  depthSource.connect(depthFilter);
  depthFilter.connect(depthGain);
  depthGain.connect(masterGain);
  depthSource.start();

  // Layer 4: Clean Looping Surface Channels
  ['foliage', 'puddle', 'glass', 'tin', 'stone'].forEach((surfKey, idx) => {
    const surfBuf = createCleanSurfaceDropletBuffer(audioCtx, SURFACES[surfKey]);
    const surfSource = audioCtx.createBufferSource();
    surfSource.buffer = surfBuf;
    surfSource.loop = true;
    surfSource.playbackRate.value = 0.98 + (idx * 0.012);

    const surfGain = audioCtx.createGain();
    surfGain.gain.value = 0.0001;

    surfSource.connect(surfGain);
    surfGain.connect(envDistanceFilter);
    surfSource.start();

    surfaceLoopGains[surfKey] = surfGain;
  });

  updateParameters();
  setupMediaSession();
}

function unlockAudio() {
  if (!audioCtx) initAudio();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
}

// --- 7. WEATHER CYCLE ---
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
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// --- 8. UI EVENT LISTENERS ---
powerBtn.addEventListener('click', () => {
  unlockAudio();
  triggerHaptic([50]);
  if (isPlaying) {
    isPlaying = false;
    audioCtx.suspend();
    powerBtn.textContent = '▶ Start';
    powerBtn.classList.remove('active');
    releaseWakeLock();
    if (silentAudio) silentAudio.pause();
  } else {
    isPlaying = true;
    audioCtx.resume();
    powerBtn.textContent = '⏹ Pause';
    powerBtn.classList.add('active');
    requestWakeLock();
    if (silentAudio) silentAudio.play().catch(() => {});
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
  if (isDimmed && e.target === synthPanel) dimModeBtn.click();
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

  if (envDistanceFilter) {
    const airCutoff = Math.max(850, 4200 - (distNorm * 3200));
    envDistanceFilter.frequency.setTargetAtTime(airCutoff, now, 0.1);
  }

  if (!isAlarmRinging && !isMaxVolPreview) {
    const distanceAtten = 1.0 - (distNorm * 0.4);
    const avgPatterBoost = isNone ? 0 : Array.from(activeSurfaces).reduce((sum, k) => sum + (SURFACES[k]?.patterBoost || 1.0), 0) / activeSurfaces.size;
    const activeCountScale = activeSurfaces.size > 1 ? (1 / Math.sqrt(activeSurfaces.size)) : 1.0;

    const targetPatter = isNone ? 0.0001 : foliageNorm * 0.9 * avgPatterBoost * distanceAtten;

    bedGain.gain.setTargetAtTime((bedSlider.value / 100) * 0.75, now, 0.08);
    patterGain.gain.setTargetAtTime(targetPatter, now, 0.08);
    depthGain.gain.setTargetAtTime((depthSlider.value / 100) * 0.55, now, 0.08);

    Object.keys(surfaceLoopGains).forEach(key => {
      const gNode = surfaceLoopGains[key];
      const isSelected = !isNone && activeSurfaces.has(key);
      const targetSurfGain = isSelected
        ? Math.max(0.0001, foliageNorm * 1.1 * distanceAtten * activeCountScale)
        : 0.0001;
      gNode.gain.setTargetAtTime(targetSurfGain, now, 0.08);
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

// --- 9. RAIN VISUALIZER ---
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
