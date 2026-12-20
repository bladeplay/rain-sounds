// =========================================================================
// 4. APP.JS - CORE ORCHESTRATOR, AUDIO WATCHDOGS & HARDWARE PLAYBACK
// =========================================================================

// --- HARDWARE AUDIO PLAYER ELEMENTS ---
let rainPlayer = document.getElementById('rainPlayer')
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

let alarmPlayer = document.getElementById('alarmPlayer');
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

let thunderPlayer = document.getElementById('thunderPlayer');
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

let currentRainBlob = null;
let currentRainBlobUrl = null;
let previousRainBlobUrl = null;
let currentThunderBlobUrl = null;
let isSwappingRainSource = false;
let pendingHiddenRebuild = false;

// UI Control Handles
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

let isPlaying = false;
let isDimmed = false;
let currentLocation = 'night';
let activeSurfaces = new Set(['none']);
let isNaturalCycle = false;
let weatherCycleTimer = null;
let currentPhaseIndex = 1;
let currentThunderMode = 'off';
let thunderAutoTimer = null;
let weatherEnvelopeScale = 1.0;

try {
  currentThunderMode = localStorage.getItem(STORAGE_KEYS.THUNDER) || 'off';
} catch (e) {}

function getTargetRainVolume() {
  const masterVal = masterSlider ? Number(masterSlider.value) : 75;
  if (masterVal <= 0) return 0.0;
  const norm = Math.max(0.03, Math.min(1.0, masterVal / 100));
  const pleasantVol = Math.min(1.0, Math.pow(norm, 0.68) * weatherEnvelopeScale);

  if (isMaxVolPreview) return Math.max(0.22, pleasantVol * 0.22);
  if (isAlarmRinging) {
    const swellProgress = getAlarmSwellProgress();
    const duck = Math.max(0.22, 1.0 - swellProgress * 0.78);
    return Math.max(0.22, pleasantVol * duck);
  }
  return Math.max(0.03, pleasantVol);
}

function ensureRainPlaying() {
  if (!isPlaying || isSwappingRainSource || isTransitioningWakeLock) return;
  if (!rainPlayer.src && currentRainBlobUrl) rainPlayer.src = currentRainBlobUrl;
  rainPlayer.volume = getTargetRainVolume();
  if (rainPlayer.paused || rainPlayer.ended) {
    if (rainPlayer.ended) rainPlayer.currentTime = 0;
    const p = rainPlayer.play();
    if (p !== undefined) p.catch(() => {});
  }
}

// Watchdog listeners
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
rainPlayer.addEventListener('stalled', () => { if (isPlaying) setTimeout(ensureRainPlaying, 50); });
rainPlayer.addEventListener('waiting', () => { if (isPlaying) setTimeout(ensureRainPlaying, 75); });
rainPlayer.addEventListener('error', () => {
  if (isPlaying && !isSwappingRainSource) setTimeout(() => rebuildRainTrackNow(true), 150);
});
rainPlayer.addEventListener('playing', () => {
  if (previousRainBlobUrl && previousRainBlobUrl !== currentRainBlobUrl) {
    const urlToRevoke = previousRainBlobUrl;
    previousRainBlobUrl = null;
    setTimeout(() => { try { URL.revokeObjectURL(urlToRevoke); } catch (e) {} }, 8000);
  }
  setupMediaSession();
});
rainPlayer.addEventListener('timeupdate', () => {
  if (rainPlayer.duration && rainPlayer.currentTime > rainPlayer.duration - 0.45) {
    rainPlayer.currentTime = 0.05;
  }
  updateClockAndCheckAlarms();
});

function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;
  try {
    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'Gentle Night Rain',
        artist: 'Continuous Sleep Engine & Alarm',
        album: 'Acoustic Rain Engine',
        artwork: [{ src: 'https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=512&q=80', sizes: '512x512', type: 'image/jpeg' }]
      });
    }
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    navigator.mediaSession.setActionHandler('play', () => {
      if (!isPlaying && powerBtn) powerBtn.click();
      else ensureRainPlaying();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      if (isPlaying && powerBtn) powerBtn.click();
    });
  } catch (err) {}
}

function startBackgroundWorkerClock() {
  try {
    const workerCode = `setInterval(() => postMessage('tick'), 1000);`;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    worker.onmessage = () => {
      ensureRainPlaying();
      updateClockAndCheckAlarms();
    };
  } catch (e) {
    setInterval(() => {
      ensureRainPlaying();
      updateClockAndCheckAlarms();
    }, 1000);
  }
}

// Settings Persistence
function saveSettingsToStorage() {
  try {
    const state = {
      location: currentLocation,
      surfaces: Array.from(activeSurfaces),
      master: masterSlider ? Number(masterSlider.value) : 75,
      bed: bedSlider ? Number(bedSlider.value) : 78,
      tone: toneSlider ? Number(toneSlider.value) : 1050,
      foliage: foliageSlider ? Number(foliageSlider.value) : 75,
      distance: distanceSlider ? Number(distanceSlider.value) : 50,
      depth: depthSlider ? Number(depthSlider.value) : 60,
      isNaturalCycle: Boolean(isNaturalCycle),
      userPrefersWakeLock: Boolean(userPrefersWakeLock),
      thunderMode: currentThunderMode,
      alarmDraftTime: alarmTimeInput ? alarmTimeInput.value : '07:00',
      alarmDraftSound: alarmSoundSelect ? alarmSoundSelect.value : 'chimes'
    };
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state));
  } catch (e) {}
}

function loadSettingsFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return;
    const state = JSON.parse(raw);
    if (!state || typeof state !== 'object') return;

    if (state.location && LOCATIONS[state.location]) {
      currentLocation = state.location;
      document.querySelectorAll('.loc-btn').forEach(b => {
        b.classList.toggle('selected', b.dataset.loc === currentLocation);
      });
    }

    if (Array.isArray(state.surfaces) && state.surfaces.length > 0) {
      activeSurfaces = new Set(state.surfaces);
    } else {
      activeSurfaces = new Set(LOCATIONS[currentLocation].defaultSurfaces);
    }

    if (masterSlider && typeof state.master === 'number') masterSlider.value = state.master;
    if (bedSlider && typeof state.bed === 'number') bedSlider.value = state.bed;
    if (toneSlider && typeof state.tone === 'number') toneSlider.value = state.tone;
    if (foliageSlider && typeof state.foliage === 'number') foliageSlider.value = state.foliage;
    if (distanceSlider && typeof state.distance === 'number') distanceSlider.value = state.distance;
    if (depthSlider && typeof state.depth === 'number') depthSlider.value = state.depth;

    if (alarmTimeInput && state.alarmDraftTime) alarmTimeInput.value = state.alarmDraftTime;
    if (alarmSoundSelect && state.alarmDraftSound) alarmSoundSelect.value = state.alarmDraftSound;
    if (state.thunderMode) currentThunderMode = state.thunderMode;

    if (typeof state.userPrefersWakeLock === 'boolean') {
      userPrefersWakeLock = state.userPrefersWakeLock;
      updateWakeLockButtonUI();
    }

    if (typeof state.isNaturalCycle === 'boolean') {
      isNaturalCycle = state.isNaturalCycle;
      if (natureToggleBtn) {
        natureToggleBtn.classList.toggle('active', isNaturalCycle);
        natureToggleBtn.textContent = isNaturalCycle ? '🌱 Cycle: ON' : '🌱 Cycle: OFF';
      }
      if (statusDot) statusDot.classList.toggle('pulsing', isNaturalCycle);
    }

    if (phaseLabel && !isNaturalCycle) {
      phaseLabel.textContent = `Saved Mix (${LOCATIONS[currentLocation].name})`;
    }
  } catch (e) {}
}

function renderLocationSurfaces() {
  if (!surfacesGridEl) return;
  const loc = LOCATIONS[currentLocation];
  surfacesGridEl.innerHTML = '';

  const validSurfaces = Array.from(activeSurfaces).filter(s => loc.allowedSurfaces.includes(s));
  activeSurfaces = validSurfaces.length === 0 ? new Set(loc.defaultSurfaces) : new Set(validSurfaces);

  if (currentLocation === 'night' || activeSurfaces.has('none')) {
    if (surfaceContextHintEl) surfaceContextHintEl.textContent = SURFACES.none.hint;
    if (dropletControlGroupEl) dropletControlGroupEl.classList.add('disabled-group');
    const pill = document.createElement('div');
    pill.className = 'surface-none-pill';
    pill.textContent = '🌌 Open Night Sky — Wide binaural rain wash & deep horizon rumble';
    surfacesGridEl.appendChild(pill);
    return;
  }

  if (dropletControlGroupEl) dropletControlGroupEl.classList.remove('disabled-group');

  if (loc.multiSelect) {
    const activeNames = Array.from(activeSurfaces).map(k => {
      if (currentLocation === 'window') {
        if (k === 'glass') return 'Window Glass';
        if (k === 'tin') return 'Roof Tin';
        if (k === 'stone') return 'Stone Slab';
      }
      return SURFACES[k]?.label || k;
    });
    if (surfaceContextHintEl) {
      surfaceContextHintEl.textContent = activeSurfaces.size > 1
        ? `Blend (${activeSurfaces.size} Active): ${activeNames.join(' + ')}`
        : (SURFACES[Array.from(activeSurfaces)[0]]?.hint + ' (Tap others to blend)');
    }
  } else {
    const activeKey = Array.from(activeSurfaces)[0] || loc.defaultSurfaces[0];
    if (surfaceContextHintEl) surfaceContextHintEl.textContent = SURFACES[activeKey]?.hint || '';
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
      else if (surfKey === 'shingles') btn.textContent = '🪨 Shingles';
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
      saveSettingsToStorage();
      renderLocationSurfaces();
      rebuildRainTrackNow(true);
    });

    surfacesGridEl.appendChild(btn);
  });
}

function updateUiLabelsOnly() {
  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  if (masterSlider) setEl('val-master', `${masterSlider.value}%`);
  if (bedSlider) setEl('val-bed', `${bedSlider.value}%`);
  if (toneSlider) setEl('val-tone', `${toneSlider.value} Hz`);
  if (foliageSlider) setEl('val-foliage', isNone ? 'OFF' : `${foliageSlider.value}%`);
  if (distanceSlider) setEl('val-distance', `${distanceSlider.value}%`);
  if (depthSlider) setEl('val-depth', `${depthSlider.value} %`);

  if (rainPlayer) rainPlayer.volume = getTargetRainVolume();
}

function rebuildRainTrackNow(fromUserOrVisibleAction = false) {
  updateUiLabelsOnly();

  if (isPlaying && document.visibilityState === 'hidden' && !fromUserOrVisibleAction) {
    pendingHiddenRebuild = true;
    return;
  }

  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;
  const loc = LOCATIONS[currentLocation] || LOCATIONS.night;

  const wavBlob = generateSeamlessRainWavBlob({
    location: currentLocation,
    thunderMode: currentThunderMode,
    master: masterSlider ? Number(masterSlider.value) : 75,
    bed: bedSlider ? Number(bedSlider.value) : loc.bed,
    tone: toneSlider ? Number(toneSlider.value) : loc.tone,
    foliage: foliageSlider ? Number(foliageSlider.value) : loc.foliage,
    distance: distanceSlider ? Number(distanceSlider.value) : loc.distance,
    depth: depthSlider ? Number(depthSlider.value) : loc.depth,
    isNone: isNone,
    surfaces: activeSurfaces,
    patterFreq: loc.patterFreq,
    bedHighpassFreq: loc.bedHighpassFreq,
    depthFreq: loc.depthFreq
  });

  const newUrl = URL.createObjectURL(wavBlob);
  if (previousRainBlobUrl && previousRainBlobUrl !== currentRainBlobUrl) {
    try { URL.revokeObjectURL(previousRainBlobUrl); } catch (e) {}
  }
  previousRainBlobUrl = currentRainBlobUrl;
  currentRainBlob = wavBlob;
  currentRainBlobUrl = newUrl;

  isSwappingRainSource = true;
  rainPlayer.src = newUrl;
  rainPlayer.loop = true;
  rainPlayer.volume = getTargetRainVolume();

  if (isPlaying) {
    const playPromise = rainPlayer.play();
    if (playPromise !== undefined) {
      playPromise.then(() => { isSwappingRainSource = false; }).catch(() => {
        isSwappingRainSource = false;
        setTimeout(ensureRainPlaying, 80);
      });
    } else {
      isSwappingRainSource = false;
    }
  } else {
    isSwappingRainSource = false;
  }
}

let sliderDebounceTimer = null;
function updateParameters() {
  updateUiLabelsOnly();
  saveSettingsToStorage();
  clearTimeout(sliderDebounceTimer);
  sliderDebounceTimer = setTimeout(() => rebuildRainTrackNow(true), 200);
}

// --- INTERACTIVE THUNDER LOGIC ---
async function triggerThunderRumbleNow(manualStrike = false) {
  const modeToUse = currentThunderMode === 'off' ? 'rolling' : currentThunderMode;
  if (!manualStrike && (!isPlaying || currentThunderMode === 'off' || isAlarmRinging)) return;

  const distVal = distanceSlider ? Number(distanceSlider.value) : 45;
  const depthVal = depthSlider ? Number(depthSlider.value) : 65;
  const wavBlob = generateThunderStrikeWavBlob(modeToUse, distVal, depthVal);

  const oldUrl = currentThunderBlobUrl;
  currentThunderBlobUrl = URL.createObjectURL(wavBlob);
  if (oldUrl) setTimeout(() => { try { URL.revokeObjectURL(oldUrl); } catch (e) {} }, 10000);

  if (selectedAudioSinkId && selectedAudioSinkId !== 'default' && typeof thunderPlayer.setSinkId === 'function') {
    try { await thunderPlayer.setSinkId(selectedAudioSinkId); } catch (e) {}
  }

  thunderPlayer.src = currentThunderBlobUrl;
  thunderPlayer.loop = false;
  const baseRainVol = getTargetRainVolume();
  thunderPlayer.volume = Math.min(1.0, Math.max(0.15, baseRainVol * (modeToUse === 'storm' ? 1.15 : 0.90)));

  if (!isDimmed && document.visibilityState === 'visible') {
    triggerLightningFlash(modeToUse === 'storm' ? 0.28 : (modeToUse === 'rolling' ? 0.15 : 0.06));
  }
  if (modeToUse === 'storm') triggerHaptic([50, 40, 90]);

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

function ensureThunderBarExists() {
  if (!synthPanel || document.getElementById('thunderControlBar')) return;

  const natureBarEl = synthPanel.querySelector('.nature-bar');
  const bar = document.createElement('div');
  bar.className = 'theme-bar';
  bar.id = 'thunderControlBar';
  bar.style.gridColumn = '2';
  bar.innerHTML = `
    <span class="theme-label">⛈️ Thunder</span>
    <div class="theme-pills" id="thunderPillsGroup" style="flex:1;justify-content:flex-end;">
      <button type="button" class="theme-pill" data-thunder="off">🔇 Off</button>
      <button type="button" class="theme-pill" data-thunder="distant">🕯️ Distant</button>
      <button type="button" class="theme-pill" data-thunder="rolling">🌩️ Rolling</button>
      <button type="button" class="theme-pill" data-thunder="storm">⛈️ Storm</button>
      <button type="button" class="mini-btn" id="manualThunderStrikeBtn" title="Trigger immediate thunderclap">⚡ Strike</button>
    </div>
  `;

  if (natureBarEl && natureBarEl.parentNode) {
    natureBarEl.parentNode.insertBefore(bar, natureBarEl.nextSibling);
  } else {
    synthPanel.appendChild(bar);
  }

  function updateThunderUI() {
    bar.querySelectorAll('[data-thunder]').forEach(btn => {
      const isSelected = btn.getAttribute('data-thunder') === currentThunderMode;
      btn.classList.toggle('active', isSelected);
    });
  }

  bar.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-thunder]');
    if (modeBtn) {
      triggerHaptic([35]);
      currentThunderMode = modeBtn.getAttribute('data-thunder') || 'off';
      try { localStorage.setItem(STORAGE_KEYS.THUNDER, currentThunderMode); } catch (err) {}
      saveSettingsToStorage();
      updateThunderUI();

      rebuildRainTrackNow(true);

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

  updateThunderUI();
  if (currentThunderMode !== 'off') scheduleNextThunder();
}

function runWeatherCycle() {
  if (!isNaturalCycle) return;
  const baseLoc = LOCATIONS[currentLocation];
  currentPhaseIndex = (currentPhaseIndex + 1 + Math.floor(Math.random() * 2)) % WEATHER_MODIFIERS.length;
  const mod = WEATHER_MODIFIERS[currentPhaseIndex];

  if (phaseLabel) phaseLabel.textContent = `${mod.name} (${baseLoc.name})`;

  const targetBed = Math.min(100, Math.max(20, Math.round(baseLoc.bed * mod.bedScale)));
  const targetTone = Math.min(3000, Math.max(400, Math.round(baseLoc.tone * mod.toneScale)));
  const targetDrop = currentLocation === 'night' ? 0 : Math.min(100, Math.max(15, Math.round(baseLoc.foliage * mod.dropScale)));
  const targetDist = Math.min(95, Math.max(8, Math.round(baseLoc.distance + (mod.distOffset || 0))));
  const targetDepth = Math.min(100, Math.max(15, Math.round(baseLoc.depth * mod.depthScale)));

  if (bedSlider) bedSlider.value = targetBed;
  if (toneSlider) toneSlider.value = targetTone;
  if (foliageSlider) foliageSlider.value = targetDrop;
  if (distanceSlider) distanceSlider.value = targetDist;
  if (depthSlider) depthSlider.value = targetDepth;

  weatherEnvelopeScale = mod.volScale;
  updateUiLabelsOnly();

  if (document.visibilityState === 'visible') rebuildRainTrackNow(false);
  else pendingHiddenRebuild = true;

  const jitter = (Math.random() * 8000) - 4000;
  weatherCycleTimer = setTimeout(runWeatherCycle, mod.duration + jitter);
}

// --- EVENT LISTENERS ---
if (powerBtn) {
  powerBtn.addEventListener('click', () => {
    triggerHaptic([50]);
    if (isPlaying) {
      isPlaying = false;
      rainPlayer.pause();
      if (thunderPlayer) thunderPlayer.pause();
      powerBtn.textContent = '▶ Start';
      powerBtn.classList.remove('active');
      if (!userPrefersWakeLock) releaseWakeLock(false);
      setupMediaSession();
    } else {
      isPlaying = true;
      powerBtn.textContent = '⏹ Pause';
      powerBtn.classList.add('active');

      primeAlarmPlayerForLockScreen();
      if (!currentRainBlobUrl || !rainPlayer.src) {
        rebuildRainTrackNow(true);
      } else {
        rainPlayer.volume = getTargetRainVolume();
        const p = rainPlayer.play();
        if (p !== undefined) {
          p.then(() => {
            if (userPrefersWakeLock) requestWakeLock(false);
            setupMediaSession();
          }).catch(() => rebuildRainTrackNow(true));
        }
      }
      if (userPrefersWakeLock) requestWakeLock(false);
      setupMediaSession();
    }
  });
}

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
      saveSettingsToStorage();
      clearTimeout(weatherCycleTimer);
      runWeatherCycle();
    } else {
      weatherEnvelopeScale = 1.0;
      if (phaseLabel) phaseLabel.textContent = `Steady (${loc.name})`;
      if (bedSlider) bedSlider.value = loc.bed;
      if (toneSlider) toneSlider.value = loc.tone;
      if (foliageSlider) foliageSlider.value = loc.foliage;
      if (distanceSlider) distanceSlider.value = loc.distance;
      if (depthSlider) depthSlider.value = loc.depth;
      saveSettingsToStorage();
      rebuildRainTrackNow(true);
    }
  });
});

if (natureToggleBtn) {
  natureToggleBtn.addEventListener('click', () => {
    triggerHaptic([40]);
    isNaturalCycle = !isNaturalCycle;
    natureToggleBtn.classList.toggle('active', isNaturalCycle);
    if (statusDot) statusDot.classList.toggle('pulsing', isNaturalCycle);
    natureToggleBtn.textContent = isNaturalCycle ? '🌱 Cycle: ON' : '🌱 Cycle: OFF';

    clearTimeout(weatherCycleTimer);
    if (isNaturalCycle) {
      saveSettingsToStorage();
      if (!isPlaying && powerBtn) powerBtn.click();
      runWeatherCycle();
    } else {
      const loc = LOCATIONS[currentLocation];
      weatherEnvelopeScale = 1.0;
      if (bedSlider) bedSlider.value = loc.bed;
      if (toneSlider) toneSlider.value = loc.tone;
      if (foliageSlider) foliageSlider.value = loc.foliage;
      if (distanceSlider) distanceSlider.value = loc.distance;
      if (depthSlider) depthSlider.value = loc.depth;
      if (phaseLabel) phaseLabel.textContent = `Steady (${loc.name})`;
      saveSettingsToStorage();
      rebuildRainTrackNow(true);
    }
  });
}

if (dimModeBtn) {
  dimModeBtn.addEventListener('click', () => {
    triggerHaptic([30]);
    isDimmed = !isDimmed;
    if (synthPanel) synthPanel.classList.toggle('dimmed', isDimmed);
    dimModeBtn.textContent = isDimmed ? '🕶️ Dim: ON' : '🕶️ Dim: OFF';
    dimModeBtn.classList.toggle('active-dark', isDimmed);
  });
}

if (synthPanel) {
  synthPanel.addEventListener('click', (e) => {
    if (isDimmed && e.target === synthPanel && dimModeBtn) dimModeBtn.click();
  });
}

if (masterSlider) {
  masterSlider.addEventListener('input', () => {
    updateUiLabelsOnly();
    saveSettingsToStorage();
  });
}

[bedSlider, toneSlider, foliageSlider, distanceSlider, depthSlider].forEach(el => {
  if (el) {
    el.addEventListener('input', () => {
      if (isNaturalCycle) {
        isNaturalCycle = false;
        weatherEnvelopeScale = 1.0;
        clearTimeout(weatherCycleTimer);
        if (natureToggleBtn) {
          natureToggleBtn.classList.remove('active');
          natureToggleBtn.textContent = '🌱 Cycle: OFF';
        }
        if (statusDot) statusDot.classList.remove('pulsing');
        if (phaseLabel) phaseLabel.textContent = `Custom (${LOCATIONS[currentLocation].name})`;
      }
      updateParameters();
    });
  }
});

// Wake Lock Button & Visibility listeners
if (wakeLockBtn) {
  updateWakeLockButtonUI();
  wakeLockBtn.addEventListener('click', async () => {
    triggerHaptic([35]);
    if (wakeLockActive || userPrefersWakeLock) await releaseWakeLock(true);
    else await requestWakeLock(true);
    saveSettingsToStorage();
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (userPrefersWakeLock) requestWakeLock(false);
    if (isPlaying) {
      if (pendingHiddenRebuild) {
        pendingHiddenRebuild = false;
        rebuildRainTrackNow(true);
      } else {
        ensureRainPlaying();
      }
    }
  } else {
    if (isPlaying) ensureRainPlaying();
  }
  updateClockAndCheckAlarms();
});

// Alarm action listeners
if (addAlarmBtn) {
  addAlarmBtn.addEventListener('click', () => {
    triggerHaptic([40]);
    const val = (alarmTimeInput && alarmTimeInput.value) || '07:00';
    const snd = (alarmSoundSelect && alarmSoundSelect.value) || 'chimes';
    alarms.push({ id: Date.now(), time: val, sound: snd, enabled: true, snoozeUntil: null, lastTriggeredKey: null });
    alarms.sort((a, b) => a.time.localeCompare(b.time));
    saveAlarmsToStorage();
    saveSettingsToStorage();
    renderAlarms();
    if (!isPlaying && powerBtn) powerBtn.click();
  });
}
if (alarmTimeInput) alarmTimeInput.addEventListener('change', () => saveSettingsToStorage());
if (alarmSoundSelect) alarmSoundSelect.addEventListener('change', () => saveSettingsToStorage());

if (testMaxVolBtn) {
  testMaxVolBtn.addEventListener('click', () => {
    triggerHaptic([60]);
    if (isMaxVolPreview) { stopMaxVolPreview(); return; }
    if (isAlarmRinging) stopRingingChimes();
    isMaxVolPreview = true;
    testMaxVolBtn.classList.add('active-max');
    testMaxVolBtn.textContent = '⏹ Stop Max';
    const snd = (alarmSoundSelect && alarmSoundSelect.value) || 'chimes';
    startHardwareAlarmLoop(snd, 0);
    maxVolTimeout = setTimeout(() => { if (isMaxVolPreview) stopMaxVolPreview(); }, 8000);
  });
}

if (giantSnoozeBtn) {
  giantSnoozeBtn.addEventListener('click', () => {
    triggerHaptic([70, 40, 70]);
    const targetId = activeRingingAlarmId;
    stopRingingChimes();
    const targetAlarm = alarms.find(a => a.id === targetId) || alarms[0];
    if (targetAlarm) {
      targetAlarm.enabled = true;
      targetAlarm.snoozeUntil = Date.now() + 5 * 60 * 1000;
    }
    saveAlarmsToStorage();
    renderAlarms();
  });
}

if (giantStopBtn) {
  giantStopBtn.addEventListener('click', () => {
    triggerHaptic([140]);
    const targetId = activeRingingAlarmId;
    stopRingingChimes();
    const targetAlarm = alarms.find(a => a.id === targetId);
    if (targetAlarm) targetAlarm.snoozeUntil = null;
    saveAlarmsToStorage();
    renderAlarms();
  });
}

if (testAlarmBtn) {
  testAlarmBtn.addEventListener('click', () => {
    startGentleAlarm(alarms[0]?.id || null, alarmSoundSelect ? alarmSoundSelect.value : 'chimes');
  });
}

// Wallpaper Modal UI listeners
if (openWallpaperBtn) openWallpaperBtn.addEventListener('click', openGifModal);
if (closeGifModalBtn) closeGifModalBtn.addEventListener('click', closeGifModal);
if (gifModalBackdrop) gifModalBackdrop.addEventListener('click', closeGifModal);

if (gifCategoryTabs) {
  gifCategoryTabs.addEventListener('click', async (e) => {
    const tab = e.target.closest('.cat-tab');
    if (!tab) return;
    triggerHaptic([25]);
    gifCategoryTabs.querySelectorAll('.cat-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentGifCategory = tab.dataset.cat;
    if (currentGifCategory === 'trending' && trendingRainGifs.length === 0) {
      isSearchingGifs = true;
      renderCurrentGifGrid();
      trendingRainGifs = await fetchOnlineGifs('aesthetic anime rain night', 24);
      isSearchingGifs = false;
    }
    renderCurrentGifGrid();
  });
}

if (gifSearchInput) {
  gifSearchInput.addEventListener('input', handleGifSearchInput);
  gifSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      gifSearchInput.value = '';
      handleGifSearchInput();
    }
  });
}

if (clearGifSearchBtn) {
  clearGifSearchBtn.addEventListener('click', () => {
    triggerHaptic([20]);
    if (gifSearchInput) {
      gifSearchInput.value = '';
      handleGifSearchInput();
      gifSearchInput.focus();
    }
  });
}

if (customGifInput && applyCustomGifBtn) {
  customGifInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyCustomGifBtn.click();
    }
  });
}

if (applyCustomGifBtn && customGifInput) {
  applyCustomGifBtn.addEventListener('click', async () => {
    const rawVal = customGifInput.value.trim();
    if (!rawVal) return;
    triggerHaptic([40]);
    const origText = applyCustomGifBtn.textContent;
    applyCustomGifBtn.textContent = '⏳...';
    applyCustomGifBtn.disabled = true;
    try {
      const resolved = await resolveSharePageToDirectGif(rawVal);
      if (resolved && resolved.url) {
        applyWallpaperBackground(resolved.url, currentBgOpacity);
        customGifInput.value = '';
        renderCurrentGifGrid();
      }
    } finally {
      applyCustomGifBtn.textContent = origText;
      applyCustomGifBtn.disabled = false;
    }
  });
}

if (favCustomGifBtn && customGifInput) {
  favCustomGifBtn.addEventListener('click', async () => {
    const rawVal = customGifInput.value.trim();
    if (!rawVal) return;
    triggerHaptic([50]);
    const origText = favCustomGifBtn.textContent;
    favCustomGifBtn.textContent = '⏳';
    favCustomGifBtn.disabled = true;
    try {
      const resolved = await resolveSharePageToDirectGif(rawVal);
      if (resolved && resolved.url) {
        if (!isGifFavorited(resolved.url)) {
          toggleFavorite({ title: resolved.title || 'Custom Link GIF', url: resolved.url, thumb: resolved.url });
        }
        applyWallpaperBackground(resolved.url, currentBgOpacity);
        customGifInput.value = '';
      }
    } finally {
      favCustomGifBtn.textContent = origText;
      favCustomGifBtn.disabled = false;
    }
  });
}

if (localGifFileInput) {
  localGifFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    triggerHaptic([40]);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl === 'string') {
        applyWallpaperBackground(dataUrl, currentBgOpacity);
        toggleFavorite({ id: `local_${Date.now()}`, title: file.name.replace(/\.[^/.]+$/, '') || 'Local GIF', url: dataUrl, thumb: dataUrl });
      }
    };
    reader.readAsDataURL(file);
    localGifFileInput.value = '';
  });
}

if (bgOpacitySlider) {
  bgOpacitySlider.addEventListener('input', () => {
    const val = Number(bgOpacitySlider.value);
    applyWallpaperBackground(currentActiveBgUrl, val);
  });
}

if (clearBgBtn) {
  clearBgBtn.addEventListener('click', () => {
    triggerHaptic([45]);
    applyWallpaperBackground('', currentBgOpacity);
    renderCurrentGifGrid();
  });
}

// Global Theme Pill click listener
document.addEventListener('click', (e) => {
  const pill = e.target.closest('.theme-pill[data-theme]');
  if (!pill) return;
  const selected = pill.getAttribute('data-theme');
  if (selected) {
    triggerHaptic([35]);
    applyTheme(selected);
  }
});

// PWA Service Worker Registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// --- SECURE INITIALIZATION SEQUENCE ---
loadSettingsFromStorage();
ensureThemeBarExists(synthPanel);
applyTheme(currentTheme);
ensureAudioOutputBarExists(synthPanel, rainPlayer, alarmPlayer, thunderPlayer);
ensureThunderBarExists();
renderAlarms();
updateClockAndCheckAlarms();
renderLocationSurfaces();
updateUiLabelsOnly();

if (currentActiveBgUrl && /^https?:\/\/(klipy\.com|tenor\.com)/i.test(currentActiveBgUrl)) {
  resolveSharePageToDirectGif(currentActiveBgUrl).then(res => {
    if (res && res.url) applyWallpaperBackground(res.url, currentBgOpacity);
  });
} else {
  applyWallpaperBackground(currentActiveBgUrl, currentBgOpacity);
}

startBackgroundWorkerClock();

setTimeout(() => {
  if (isNaturalCycle) runWeatherCycle();
  else rebuildRainTrackNow(false);
}, 50);
// =========================================================================
// GENTLE NIGHT RAIN - MOBILE SPATIAL ENGINE + PHYSICAL N-WAVE THUNDER
// =========================================================================

// Clear any stale Service Worker caches so updates apply immediately
if ('caches' in window) {
  caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
}

// --- 1. NATIVE HARDWARE AUDIO PLAYERS (MOBILE LOCK-SCREEN CERTIFIED) ---
let rainPlayer = document.getElementById('rainPlayer')
  || document.getElementById('rainPlayerA')
  || document.getElementById('silentAudioAnchor');

if (!rainPlayer) {
  rainPlayer = document.createElement('audio');
  rainPlayer.id = 'rainPlayer';
  document.body.appendChild(rainPlayer);
}

// Crucial flags for iOS Safari and Android Chrome background execution
rainPlayer.loop = true;
rainPlayer.playsInline = true;
rainPlayer.setAttribute('playsinline', 'true');
rainPlayer.setAttribute('webkit-playsinline', 'true');
rainPlayer.setAttribute('x-webkit-airplay', 'allow');
rainPlayer.preload = 'auto';
rainPlayer.style.display = 'none';

let alarmPlayer = document.getElementById('alarmPlayer');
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

let thunderPlayer = document.getElementById('thunderPlayer');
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

// Persistent References
let currentRainBlob = null;
let currentRainBlobUrl = null;
let previousRainBlobUrl = null;
let currentAlarmBlob = null;
let currentAlarmBlobUrl = null;
let currentThunderBlobUrl = null;
let isAudioUnlocked = false;
let pendingHiddenRebuild = false;

// 24kHz with 20s block duration chained across 18 blocks (6 minutes continuous audio loop)
const SAMPLE_RATE = 24000;
const BLOCK_SECONDS = 20.0;
const CHAIN_BLOCKS = 18;

// Storage Keys for Persistent Memory
const STORAGE_KEYS = {
  ALARMS: 'gnr_alarms_v1',
  SETTINGS: 'gnr_settings_v1',
  SINK_ID: 'gnr_audio_sink_v1',
  THEME: 'gnr_theme',
  BG_URL: 'gnr_bg_url',
  BG_OPACITY: 'gnr_bg_opacity',
  FAV_GIFS: 'gnr_fav_gifs',
  THUNDER: 'gnr_thunder_mode'
};

let currentThunderMode = 'off'; // 'off' | 'distant' | 'rolling' | 'storm'
let thunderAutoTimer = null;
let lightningFlashAlpha = 0;

try {
  currentThunderMode = localStorage.getItem(STORAGE_KEYS.THUNDER) || 'off';
} catch (e) {}

// --- 2. LOCATION-ACCURATE, SURFACE-DOMINANT & EMBEDDED THUNDER WAV GENERATOR ---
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

  // --- 3. LOCATION-SPECIFIC 3D SPATIAL REVERB REFLECTIONS ---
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
    for (let ev = 0; ev < eventsToBake; ev++) {
      const eventOffsetSec = (ev === 0 ? 3.2 : 11.8) + (Math.random() * 1.4);
      const startSampleOffset = Math.floor(eventOffsetSec * sr);
      synthesizePhysicalThunderIntoBuffers(
        chL, chR, sr, startSampleOffset,
        thunderMode, distNorm, depthNorm * 0.75, true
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

// --- 3. NATURAL, PLEASANT VOLUME CURVE (DUCKING FLOOR >= 0.22) ---
let weatherEnvelopeScale = 1.0;

function getTargetRainVolume() {
  const masterVal = masterSlider ? Number(masterSlider.value) : 75;
  if (masterVal <= 0) return 0.0;
  const norm = Math.max(0.03, Math.min(1.0, masterVal / 100));
  const pleasantVol = Math.min(1.0, Math.pow(norm, 0.68) * weatherEnvelopeScale);

  if (isMaxVolPreview) {
    return Math.max(0.22, pleasantVol * 0.22);
  }
  if (isAlarmRinging) {
    const swellProgress = getAlarmSwellProgress();
    const duck = Math.max(0.22, 1.0 - swellProgress * 0.78);
    return Math.max(0.22, pleasantVol * duck);
  }
  return Math.max(0.03, pleasantVol);
}

// --- 4. HARDENED AUDIO WATCHDOGS (DESKTOP + MOBILE LOCK SCREEN) ---
let isSwappingRainSource = false;
let isTransitioningWakeLock = false;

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
  if (isPlaying && !isSwappingRainSource) {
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
  setupMediaSession();
});

rainPlayer.addEventListener('timeupdate', () => {
  if (rainPlayer.duration && rainPlayer.currentTime > rainPlayer.duration - 0.45) {
    rainPlayer.currentTime = 0.05;
  }
  updateClockAndCheckAlarms();
});

function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;
  try {
    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'Gentle Night Rain',
        artist: 'Continuous Sleep Engine & Alarm',
        album: 'Acoustic Rain Engine',
        artwork: [
          { src: 'https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=512&q=80', sizes: '512x512', type: 'image/jpeg' }
        ]
      });
    }
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    navigator.mediaSession.setActionHandler('play', () => {
      if (!isPlaying && powerBtn) powerBtn.click();
      else ensureRainPlaying();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      if (isPlaying && powerBtn) powerBtn.click();
    });
  } catch (err) {}
}

function startBackgroundWorkerClock() {
  try {
    const workerCode = `setInterval(() => postMessage('tick'), 1000);`;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    worker.onmessage = () => {
      ensureRainPlaying();
      updateClockAndCheckAlarms();
    };
  } catch (e) {
    setInterval(() => {
      ensureRainPlaying();
      updateClockAndCheckAlarms();
    }, 1000);
  }
}

// --- 5. WAKE LOCK & SLEEP MODE (COMPLETELY DECOUPLED FROM AUDIO) ---
let wakeLockSentinel = null;
let wakeLockActive = false;
let userPrefersWakeLock = false;
const wakeLockBtn = document.getElementById('wakeLockBtn');

function updateWakeLockButtonUI() {
  if (!wakeLockBtn) return;
  const isKeepingScreenOn = Boolean(wakeLockActive || userPrefersWakeLock);
  wakeLockBtn.textContent = isKeepingScreenOn ? '⚡ Screen: ON' : '🔋 Sleep: OK';
  wakeLockBtn.classList.toggle('active-dark', isKeepingScreenOn);
}

async function requestWakeLock(isUserAction = false) {
  if (isUserAction) userPrefersWakeLock = true;
  updateWakeLockButtonUI();

  if ('wakeLock' in navigator && document.visibilityState === 'visible') {
    try {
      isTransitioningWakeLock = true;
      if (wakeLockSentinel) {
        await wakeLockSentinel.release().catch(() => {});
        wakeLockSentinel = null;
      }
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockActive = true;
      updateWakeLockButtonUI();

      wakeLockSentinel.addEventListener('release', () => {
        wakeLockActive = false;
        updateWakeLockButtonUI();
      });
    } catch (err) {
      wakeLockActive = false;
      updateWakeLockButtonUI();
    } finally {
      setTimeout(() => { isTransitioningWakeLock = false; }, 200);
    }
  }
}

async function releaseWakeLock(isUserAction = false) {
  if (isUserAction) userPrefersWakeLock = false;
  wakeLockActive = false;
  updateWakeLockButtonUI();

  if (wakeLockSentinel) {
    try {
      isTransitioningWakeLock = true;
      await wakeLockSentinel.release();
    } catch (err) {}
    wakeLockSentinel = null;
  }
  setTimeout(() => { isTransitioningWakeLock = false; }, 200);
}

if (wakeLockBtn) {
  updateWakeLockButtonUI();
  wakeLockBtn.addEventListener('click', async () => {
    triggerHaptic([35]);
    if (wakeLockActive || userPrefersWakeLock) {
      await releaseWakeLock(true);
    } else {
      await requestWakeLock(true);
    }
    saveSettingsToStorage();
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (userPrefersWakeLock) {
      requestWakeLock(false);
    }
    if (isPlaying) {
      if (pendingHiddenRebuild) {
        pendingHiddenRebuild = false;
        rebuildRainTrackNow(true);
      } else {
        ensureRainPlaying();
      }
    }
  } else {
    if (isPlaying) {
      ensureRainPlaying();
    }
  }
  updateClockAndCheckAlarms();
});

function triggerHaptic(pattern = [60]) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

// --- 6. MULTI-SOUND ALARM DEFINITIONS ---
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

// --- 7. MULTI-ALARM MANAGER & CLOCK (WITH PERSISTENT MEMORY) ---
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
let alarmSwellTimer = null;
let alarmStartTimeMs = 0;

let alarms = [
  { id: 1, time: '07:00', sound: 'chimes', enabled: true, snoozeUntil: null, lastTriggeredKey: null }
];

try {
  const savedAlarmsRaw = localStorage.getItem(STORAGE_KEYS.ALARMS);
  if (savedAlarmsRaw) {
    const parsed = JSON.parse(savedAlarmsRaw);
    if (Array.isArray(parsed)) {
      alarms = parsed;
    }
  }
} catch (e) {}

function saveAlarmsToStorage() {
  try {
    localStorage.setItem(STORAGE_KEYS.ALARMS, JSON.stringify(alarms));
  } catch (e) {}
}

function renderAlarms() {
  if (!alarmsListEl) return;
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
        saveAlarmsToStorage();
        renderAlarms();
      }
    });
  });

  alarmsListEl.querySelectorAll('.delete-alarm-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      triggerHaptic([30]);
      const id = Number(btn.dataset.del);
      alarms = alarms.filter(x => x.id !== id);
      saveAlarmsToStorage();
      renderAlarms();
    });
  });
}

if (addAlarmBtn) {
  addAlarmBtn.addEventListener('click', () => {
    triggerHaptic([40]);
    const val = (alarmTimeInput && alarmTimeInput.value) || '07:00';
    const snd = (alarmSoundSelect && alarmSoundSelect.value) || 'chimes';
    alarms.push({
      id: Date.now(),
      time: val,
      sound: snd,
      enabled: true,
      snoozeUntil: null,
      lastTriggeredKey: null
    });
    alarms.sort((a, b) => a.time.localeCompare(b.time));
    saveAlarmsToStorage();
    saveSettingsToStorage();
    renderAlarms();

    if (!isPlaying && powerBtn) {
      powerBtn.click();
    }
  });
}

if (alarmTimeInput) {
  alarmTimeInput.addEventListener('change', () => saveSettingsToStorage());
}
if (alarmSoundSelect) {
  alarmSoundSelect.addEventListener('change', () => saveSettingsToStorage());
}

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

  if (clockTimeEl) clockTimeEl.textContent = currentHM;
  if (clockSecondsEl) clockSecondsEl.textContent = secondsStr;
  if (clockDateEl) clockDateEl.textContent = dateStr;
  if (clockZoneEl) clockZoneEl.textContent = `📍 ${zoneName}`;
  if (overlayClockTime) overlayClockTime.textContent = `${currentHM}:${secondsStr}`;

  const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${currentHM}`;
  let needsListRefresh = false;

  alarms.forEach(alarm => {
    if (!alarm.enabled) return;

    if (alarm.snoozeUntil) {
      needsListRefresh = true;
      if (now.getTime() >= alarm.snoozeUntil) {
        alarm.snoozeUntil = null;
        saveAlarmsToStorage();
        if (!isAlarmRinging) startGentleAlarm(alarm.id, alarm.sound);
      }
    }

    if (!isAlarmRinging && !alarm.snoozeUntil) {
      if (currentHM === alarm.time && alarm.lastTriggeredKey !== minuteKey) {
        alarm.lastTriggeredKey = minuteKey;
        saveAlarmsToStorage();
        startGentleAlarm(alarm.id, alarm.sound);
      }
    }
  });

  if (needsListRefresh) renderAlarms();
}

// --- 8. HIGH-CONTRAST PHYSICAL SURFACES, LOCATIONS & PERSISTENT SETTINGS ---
let isPlaying = false;
let isDimmed = false;
let currentLocation = 'night';
let activeSurfaces = new Set(['none']);
let isNaturalCycle = false;
let weatherCycleTimer = null;
let currentPhaseIndex = 1;

const SURFACES = {
  none: { id: 'none', label: '🌌 Open Night Air', hint: 'Pure Binaural Sky Wash & Deep Horizon Warmth' },
  foliage: { id: 'foliage', label: '🌿 Wet Foliage', hint: 'Broadleaf Thwacks & Multi-Tier Canopy Drips' },
  puddle: { id: 'puddle', label: '🌊 Forest Puddle', hint: 'Deep Liquid Plops & Rising Bubble Cavities' },
  glass: { id: 'glass', label: '🪟 Window Glass', hint: 'Close Pane Ticks + Muffled Interior Room Warmth' },
  tin: { id: 'tin', label: '🥫 Roof Tin', hint: 'Resonant Corrugated Metal Overhang Drops' },
  stone: { id: 'stone', label: '🪨 Stone Slab', hint: 'Heavy Wet Patio Stone Knocks & Splatter' },
  shingles: { id: 'shingles', label: '🪨 Shingles', hint: 'Overhead Slate Shingles & Booming Attic Rafters' }
};

const LOCATIONS = {
  night: {
    name: 'Gentle Night',
    allowedSurfaces: ['none'],
    defaultSurfaces: ['none'],
    multiSelect: false,
    bed: 82, tone: 1350, foliage: 0, distance: 68, depth: 75,
    patterFreq: 1050, depthFreq: 115, bedHighpassFreq: 210
  },
  canopy: {
    name: 'Forest Canopy',
    allowedSurfaces: ['foliage', 'puddle'],
    defaultSurfaces: ['foliage'],
    multiSelect: true,
    bed: 56, tone: 1550, foliage: 88, distance: 26, depth: 52,
    patterFreq: 1220, depthFreq: 220, bedHighpassFreq: 260
  },
  window: {
    name: 'Window Side',
    allowedSurfaces: ['glass', 'tin', 'stone'],
    defaultSurfaces: ['glass'],
    multiSelect: true,
    bed: 46, tone: 680, foliage: 86, distance: 18, depth: 64,
    patterFreq: 1580, depthFreq: 145, bedHighpassFreq: 135
  },
  roof: {
    name: 'Cozy Roof',
    allowedSurfaces: ['shingles', 'tin'],
    defaultSurfaces: ['shingles'],
    multiSelect: true,
    bed: 60, tone: 760, foliage: 90, distance: 22, depth: 88,
    patterFreq: 860, depthFreq: 120, bedHighpassFreq: 125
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

function saveSettingsToStorage() {
  try {
    const state = {
      location: currentLocation,
      surfaces: Array.from(activeSurfaces),
      master: masterSlider ? Number(masterSlider.value) : 75,
      bed: bedSlider ? Number(bedSlider.value) : 78,
      tone: toneSlider ? Number(toneSlider.value) : 1050,
      foliage: foliageSlider ? Number(foliageSlider.value) : 75,
      distance: distanceSlider ? Number(distanceSlider.value) : 50,
      depth: depthSlider ? Number(depthSlider.value) : 60,
      isNaturalCycle: Boolean(isNaturalCycle),
      userPrefersWakeLock: Boolean(userPrefersWakeLock),
      thunderMode: currentThunderMode,
      alarmDraftTime: alarmTimeInput ? alarmTimeInput.value : '07:00',
      alarmDraftSound: alarmSoundSelect ? alarmSoundSelect.value : 'chimes'
    };
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state));
  } catch (e) {}
}

function loadSettingsFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return;
    const state = JSON.parse(raw);
    if (!state || typeof state !== 'object') return;

    if (state.location && LOCATIONS[state.location]) {
      currentLocation = state.location;
      document.querySelectorAll('.loc-btn').forEach(b => {
        b.classList.toggle('selected', b.dataset.loc === currentLocation);
      });
    }

    if (Array.isArray(state.surfaces) && state.surfaces.length > 0) {
      activeSurfaces = new Set(state.surfaces);
    } else {
      activeSurfaces = new Set(LOCATIONS[currentLocation].defaultSurfaces);
    }

    if (masterSlider && typeof state.master === 'number') masterSlider.value = state.master;
    if (bedSlider && typeof state.bed === 'number') bedSlider.value = state.bed;
    if (toneSlider && typeof state.tone === 'number') toneSlider.value = state.tone;
    if (foliageSlider && typeof state.foliage === 'number') foliageSlider.value = state.foliage;
    if (distanceSlider && typeof state.distance === 'number') distanceSlider.value = state.distance;
    if (depthSlider && typeof state.depth === 'number') depthSlider.value = state.depth;

    if (alarmTimeInput && state.alarmDraftTime) alarmTimeInput.value = state.alarmDraftTime;
    if (alarmSoundSelect && state.alarmDraftSound) alarmSoundSelect.value = state.alarmDraftSound;

    if (state.thunderMode) {
      currentThunderMode = state.thunderMode;
    }

    if (typeof state.userPrefersWakeLock === 'boolean') {
      userPrefersWakeLock = state.userPrefersWakeLock;
      updateWakeLockButtonUI();
    }

    if (typeof state.isNaturalCycle === 'boolean') {
      isNaturalCycle = state.isNaturalCycle;
      if (natureToggleBtn) {
        natureToggleBtn.classList.toggle('active', isNaturalCycle);
        natureToggleBtn.textContent = isNaturalCycle ? '🌱 Cycle: ON' : '🌱 Cycle: OFF';
      }
      if (statusDot) statusDot.classList.toggle('pulsing', isNaturalCycle);
    }

    if (phaseLabel && !isNaturalCycle) {
      phaseLabel.textContent = `Saved Mix (${LOCATIONS[currentLocation].name})`;
    }
  } catch (e) {}
}

function renderLocationSurfaces() {
  if (!surfacesGridEl) return;
  const loc = LOCATIONS[currentLocation];
  surfacesGridEl.innerHTML = '';

  const validSurfaces = Array.from(activeSurfaces).filter(s => loc.allowedSurfaces.includes(s));
  if (validSurfaces.length === 0) {
    activeSurfaces = new Set(loc.defaultSurfaces);
  } else {
    activeSurfaces = new Set(validSurfaces);
  }

  if (currentLocation === 'night' || activeSurfaces.has('none')) {
    if (surfaceContextHintEl) surfaceContextHintEl.textContent = SURFACES.none.hint;
    if (dropletControlGroupEl) dropletControlGroupEl.classList.add('disabled-group');
    const pill = document.createElement('div');
    pill.className = 'surface-none-pill';
    pill.textContent = '🌌 Open Night Sky — Wide binaural rain wash & deep horizon rumble';
    surfacesGridEl.appendChild(pill);
    return;
  }

  if (dropletControlGroupEl) dropletControlGroupEl.classList.remove('disabled-group');

  if (loc.multiSelect) {
    const activeNames = Array.from(activeSurfaces).map(k => {
      if (currentLocation === 'window') {
        if (k === 'glass') return 'Window Glass';
        if (k === 'tin') return 'Roof Tin';
        if (k === 'stone') return 'Stone Slab';
      }
      return SURFACES[k]?.label || k;
    });
    if (surfaceContextHintEl) {
      surfaceContextHintEl.textContent = activeSurfaces.size > 1
        ? `Blend (${activeSurfaces.size} Active): ${activeNames.join(' + ')}`
        : (SURFACES[Array.from(activeSurfaces)[0]]?.hint + ' (Tap others to blend)');
    }
  } else {
    const activeKey = Array.from(activeSurfaces)[0] || loc.defaultSurfaces[0];
    if (surfaceContextHintEl) surfaceContextHintEl.textContent = SURFACES[activeKey]?.hint || '';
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
      else if (surfKey === 'shingles') btn.textContent = '🪨 Shingles';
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
      saveSettingsToStorage();
      renderLocationSurfaces();
      rebuildRainTrackNow(true);
    });

    surfacesGridEl.appendChild(btn);
  });
}

// --- 9. SAFE TRACK BUILDER (NON-BLOCKING & LOCK-SCREEN SAFE) ---
function updateUiLabelsOnly() {
  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;
  const setEl = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  if (masterSlider) setEl('val-master', `${masterSlider.value}%`);
  if (bedSlider) setEl('val-bed', `${bedSlider.value}%`);
  if (toneSlider) setEl('val-tone', `${toneSlider.value} Hz`);
  if (foliageSlider) setEl('val-foliage', isNone ? 'OFF' : `${foliageSlider.value}%`);
  if (distanceSlider) setEl('val-distance', `${distanceSlider.value}%`);
  if (depthSlider) setEl('val-depth', `${depthSlider.value} %`);

  if (rainPlayer) {
    rainPlayer.volume = getTargetRainVolume();
  }
}

function rebuildRainTrackNow(fromUserOrVisibleAction = false) {
  updateUiLabelsOnly();

  if (isPlaying && document.visibilityState === 'hidden' && !fromUserOrVisibleAction) {
    pendingHiddenRebuild = true;
    return;
  }

  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;
  const loc = LOCATIONS[currentLocation] || LOCATIONS.night;

  const wavBlob = generateSeamlessRainWavBlob({
    location: currentLocation,
    thunderMode: currentThunderMode,
    master: masterSlider ? Number(masterSlider.value) : 75,
    bed: bedSlider ? Number(bedSlider.value) : loc.bed,
    tone: toneSlider ? Number(toneSlider.value) : loc.tone,
    foliage: foliageSlider ? Number(foliageSlider.value) : loc.foliage,
    distance: distanceSlider ? Number(distanceSlider.value) : loc.distance,
    depth: depthSlider ? Number(depthSlider.value) : loc.depth,
    isNone: isNone,
    surfaces: activeSurfaces,
    patterFreq: loc.patterFreq,
    bedHighpassFreq: loc.bedHighpassFreq,
    depthFreq: loc.depthFreq
  });

  const newUrl = URL.createObjectURL(wavBlob);
  if (previousRainBlobUrl && previousRainBlobUrl !== currentRainBlobUrl) {
    try { URL.revokeObjectURL(previousRainBlobUrl); } catch (e) {}
  }
  previousRainBlobUrl = currentRainBlobUrl;
  currentRainBlob = wavBlob;
  currentRainBlobUrl = newUrl;

  isSwappingRainSource = true;
  rainPlayer.src = newUrl;
  rainPlayer.loop = true;
  rainPlayer.volume = getTargetRainVolume();

  if (isPlaying) {
    const playPromise = rainPlayer.play();
    if (playPromise !== undefined) {
      playPromise.then(() => {
        isSwappingRainSource = false;
      }).catch(() => {
        isSwappingRainSource = false;
        setTimeout(ensureRainPlaying, 80);
      });
    } else {
      isSwappingRainSource = false;
    }
  } else {
    isSwappingRainSource = false;
  }
}

let sliderDebounceTimer = null;
function updateParameters() {
  updateUiLabelsOnly();
  saveSettingsToStorage();
  clearTimeout(sliderDebounceTimer);
  sliderDebounceTimer = setTimeout(() => {
    rebuildRainTrackNow(true);
  }, 200);
}

// --- 10. HIGH-VOLUME ALARM SWELL & SAFE DUCKING ---
function buildAlarmLoopWavBlob(profile) {
  const sr = SAMPLE_RATE;
  const dur = 14.0;
  const numSamples = Math.floor(sr * dur);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const allNotes = [...profile.lowNotes, ...profile.highNotes];
  const strikeTimes = [0.2, 0.85, 2.4, 3.2, 4.8, 5.5, 6.2, 7.9, 8.6, 10.2, 11.0, 12.3];

  strikeTimes.forEach((strikeSec, idx) => {
    const startIdx = Math.floor(strikeSec * sr);
    const freq = allNotes[(idx * 3 + Math.floor(Math.random() * 2)) % allNotes.length];
    const harmFreq = freq * profile.harmRatio;
    const noteSamples = Math.floor(sr * profile.decay);
    const pan = ((idx % 2 === 0 ? 1 : -1) * (0.25 + (idx % 3) * 0.18));
    const gainL = Math.cos((pan + 1) * Math.PI / 4);
    const gainR = Math.sin((pan + 1) * Math.PI / 4);

    for (let i = 0; i < noteSamples; i++) {
      const cIdx = (startIdx + i) % numSamples;
      const t = i / sr;
      const attack = Math.min(1.0, t / 0.05);
      const envMain = attack * Math.exp(-t / (profile.decay * 0.35));
      const envHarm = attack * Math.exp(-t / (profile.decay * 0.18));
      const mainWave = Math.sin(2 * Math.PI * freq * t);
      const harmWave = Math.sin(2 * Math.PI * harmFreq * t);
      const sample = (mainWave * 0.72 * envMain) + (harmWave * 0.24 * envHarm);
      chL[cIdx] += sample * gainL;
      chR[cIdx] += sample * gainR;
    }
  });

  const blockAlign = 4;
  const singleSize = numSamples * blockAlign;
  const repeat = 10;
  const totalSize = singleSize * repeat;

  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  function writeStr(o, s) {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  }
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalSize, true);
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
  view.setUint32(40, totalSize, true);

  const pcm = new ArrayBuffer(singleSize);
  const pcmView = new DataView(pcm);
  let offset = 0;
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.tanh(chL[i] * 1.8) * 0.98;
    const sR = Math.tanh(chR[i] * 1.8) * 0.98;
    pcmView.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true);
    offset += 2;
    pcmView.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true);
    offset += 2;
  }

  const chunk = new Blob([pcm]);
  const parts = [header];
  for (let r = 0; r < repeat; r++) parts.push(chunk);
  return new Blob(parts, { type: 'audio/wav' });
}

function getAlarmSwellProgress() {
  if (isMaxVolPreview) return 1.0;
  if (!isAlarmRinging) return 0;
  const elapsedSec = (Date.now() - alarmStartTimeMs) / 1000;
  return Math.min(1.0, Math.max(0.02, elapsedSec / SWELL_DURATION_SECONDS));
}

function primeAlarmPlayerForLockScreen() {
  const selectedSound = (alarmSoundSelect && alarmSoundSelect.value) || 'chimes';
  const defaultProfile = ALARM_SOUND_PROFILES[selectedSound] || ALARM_SOUND_PROFILES.chimes;

  if (!currentAlarmBlobUrl) {
    currentAlarmBlob = buildAlarmLoopWavBlob(defaultProfile);
    currentAlarmBlobUrl = URL.createObjectURL(currentAlarmBlob);
    alarmPlayer.src = currentAlarmBlobUrl;
  }

  if (!isAudioUnlocked) {
    alarmPlayer.volume = 0.01;
    const p = alarmPlayer.play();
    if (p !== undefined) {
      p.then(() => {
        alarmPlayer.pause();
        alarmPlayer.currentTime = 0;
        isAudioUnlocked = true;
      }).catch(() => {});
    }
  }
}

function startHardwareAlarmLoop(soundKey, swellSeconds) {
  const profile = ALARM_SOUND_PROFILES[soundKey] || ALARM_SOUND_PROFILES.chimes;
  const wavBlob = buildAlarmLoopWavBlob(profile);
  const oldAlarmUrl = currentAlarmBlobUrl;
  currentAlarmBlob = wavBlob;
  currentAlarmBlobUrl = URL.createObjectURL(wavBlob);

  alarmPlayer.src = currentAlarmBlobUrl;
  alarmPlayer.loop = true;

  if (oldAlarmUrl) {
    setTimeout(() => {
      try { URL.revokeObjectURL(oldAlarmUrl); } catch (e) {}
    }, 5000);
  }

  clearInterval(alarmSwellTimer);

  if (swellSeconds > 0) {
    alarmPlayer.volume = 0.02;
    const p = alarmPlayer.play();
    if (p !== undefined) p.catch(() => {});

    const startMs = Date.now();
    alarmSwellTimer = setInterval(() => {
      const prog = Math.min(1.0, (Date.now() - startMs) / (swellSeconds * 1000));
      alarmPlayer.volume = Math.max(0.02, Math.min(1.0, prog));
      if (rainPlayer) {
        rainPlayer.volume = getTargetRainVolume();
        ensureRainPlaying();
      }
      if (prog >= 1.0) clearInterval(alarmSwellTimer);
    }, 250);
  } else {
    alarmPlayer.volume = 1.0;
    const p = alarmPlayer.play();
    if (p !== undefined) p.catch(() => {});
    if (rainPlayer) {
      rainPlayer.volume = getTargetRainVolume();
      ensureRainPlaying();
    }
  }
}

function stopHardwareAlarmLoop() {
  clearInterval(alarmSwellTimer);
  if (alarmPlayer) {
    alarmPlayer.pause();
    alarmPlayer.currentTime = 0;
  }
}

function stopMaxVolPreview() {
  isMaxVolPreview = false;
  clearTimeout(maxVolTimeout);
  if (testMaxVolBtn) {
    testMaxVolBtn.classList.remove('active-max');
    testMaxVolBtn.textContent = '🔊 Max Vol';
  }
  if (!isAlarmRinging) {
    stopHardwareAlarmLoop();
    if (rainPlayer && isPlaying) {
      rainPlayer.volume = getTargetRainVolume();
      ensureRainPlaying();
    }
  }
}

if (testMaxVolBtn) {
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

    const snd = (alarmSoundSelect && alarmSoundSelect.value) || 'chimes';
    startHardwareAlarmLoop(snd, 0);

    maxVolTimeout = setTimeout(() => {
      if (isMaxVolPreview) stopMaxVolPreview();
    }, 8000);
  });
}

function startGentleAlarm(alarmId = null, soundKey = null) {
  if (isAlarmRinging) return;
  if (isMaxVolPreview) stopMaxVolPreview();

  requestWakeLock(false);
  triggerHaptic([120, 60, 120]);
  isAlarmRinging = true;
  activeRingingAlarmId = alarmId;
  activeRingingSound = soundKey || (alarmSoundSelect && alarmSoundSelect.value) || 'chimes';
  alarmStartTimeMs = Date.now();

  if (fullscreenOverlay) fullscreenOverlay.classList.add('active');

  startHardwareAlarmLoop(activeRingingSound, SWELL_DURATION_SECONDS);
  ensureRainPlaying();

  const soundObj = ALARM_SOUND_PROFILES[activeRingingSound] || ALARM_SOUND_PROFILES.chimes;

  swellUiInterval = setInterval(() => {
    const prog = getAlarmSwellProgress();
    const pct = Math.max(2, Math.round(prog * 100));
    const rainPct = Math.max(22, Math.round((1.0 - prog * 0.78) * 100));
    if (overlaySwellText) overlaySwellText.textContent = `✨ ${soundObj.name}: ${pct}% | 🌧️ Rain: ${rainPct}%`;
    if (overlaySwellFill) overlaySwellFill.style.width = `${pct}%`;
  }, 250);
}

function stopRingingChimes() {
  isAlarmRinging = false;
  clearInterval(swellUiInterval);
  stopHardwareAlarmLoop();
  if (fullscreenOverlay) fullscreenOverlay.classList.remove('active');
  if (overlaySwellFill) overlaySwellFill.style.width = '2%';

  if (rainPlayer && isPlaying) {
    rainPlayer.volume = getTargetRainVolume();
    ensureRainPlaying();
  }
}

if (giantSnoozeBtn) {
  giantSnoozeBtn.addEventListener('click', () => {
    triggerHaptic([70, 40, 70]);
    const targetId = activeRingingAlarmId;
    stopRingingChimes();
    const targetAlarm = alarms.find(a => a.id === targetId) || alarms[0];
    if (targetAlarm) {
      targetAlarm.enabled = true;
      targetAlarm.snoozeUntil = Date.now() + 5 * 60 * 1000;
    }
    saveAlarmsToStorage();
    renderAlarms();
  });
}

if (giantStopBtn) {
  giantStopBtn.addEventListener('click', () => {
    triggerHaptic([140]);
    const targetId = activeRingingAlarmId;
    stopRingingChimes();
    const targetAlarm = alarms.find(a => a.id === targetId);
    if (targetAlarm) targetAlarm.snoozeUntil = null;
    saveAlarmsToStorage();
    renderAlarms();
  });
}

if (testAlarmBtn) {
  testAlarmBtn.addEventListener('click', () => {
    startGentleAlarm(alarms[0]?.id || null, alarmSoundSelect ? alarmSoundSelect.value : 'chimes');
  });
}

// --- 11. DRAMATIC WEATHER SCENARIO MODIFIERS ---
const WEATHER_MODIFIERS = [
  { name: 'Light Passing Mist',  bedScale: 0.48, toneScale: 0.78, dropScale: 0.55, distOffset: +22, depthScale: 0.65, volScale: 0.82, duration: 42000 },
  { name: 'Steady Night Shower', bedScale: 1.00, toneScale: 1.00, dropScale: 1.00, distOffset: 0,   depthScale: 1.00, volScale: 1.00, duration: 55000 },
  { name: 'Heavy Downpour',      bedScale: 1.35, toneScale: 1.25, dropScale: 1.30, distOffset: -18, depthScale: 1.40, volScale: 1.15, duration: 48000 },
  { name: 'Post-Storm Drips',    bedScale: 0.32, toneScale: 0.85, dropScale: 1.25, distOffset: -14, depthScale: 0.60, volScale: 0.86, duration: 40000 }
];

function runWeatherCycle() {
  if (!isNaturalCycle) return;
  const baseLoc = LOCATIONS[currentLocation];
  currentPhaseIndex = (currentPhaseIndex + 1 + Math.floor(Math.random() * 2)) % WEATHER_MODIFIERS.length;
  const mod = WEATHER_MODIFIERS[currentPhaseIndex];

  if (phaseLabel) phaseLabel.textContent = `${mod.name} (${baseLoc.name})`;

  const targetBed = Math.min(100, Math.max(20, Math.round(baseLoc.bed * mod.bedScale)));
  const targetTone = Math.min(3000, Math.max(400, Math.round(baseLoc.tone * mod.toneScale)));
  const targetDrop = currentLocation === 'night'
    ? 0
    : Math.min(100, Math.max(15, Math.round(baseLoc.foliage * mod.dropScale)));
  const targetDist = Math.min(95, Math.max(8, Math.round(baseLoc.distance + (mod.distOffset || 0))));
  const targetDepth = Math.min(100, Math.max(15, Math.round(baseLoc.depth * mod.depthScale)));

  if (bedSlider) bedSlider.value = targetBed;
  if (toneSlider) toneSlider.value = targetTone;
  if (foliageSlider) foliageSlider.value = targetDrop;
  if (distanceSlider) distanceSlider.value = targetDist;
  if (depthSlider) depthSlider.value = targetDepth;

  weatherEnvelopeScale = mod.volScale;
  updateUiLabelsOnly();

  if (document.visibilityState === 'visible') {
    rebuildRainTrackNow(false);
  } else {
    pendingHiddenRebuild = true;
  }

  const jitter = (Math.random() * 8000) - 4000;
  weatherCycleTimer = setTimeout(runWeatherCycle, mod.duration + jitter);
}

// --- 12. UI EVENT LISTENERS ---
if (powerBtn) {
  powerBtn.addEventListener('click', () => {
    triggerHaptic([50]);
    if (isPlaying) {
      isPlaying = false;
      rainPlayer.pause();
      if (thunderPlayer) thunderPlayer.pause();
      powerBtn.textContent = '▶ Start';
      powerBtn.classList.remove('active');
      if (!userPrefersWakeLock) releaseWakeLock(false);
      setupMediaSession();
    } else {
      isPlaying = true;
      powerBtn.textContent = '⏹ Pause';
      powerBtn.classList.add('active');

      primeAlarmPlayerForLockScreen();
      if (!currentRainBlobUrl || !rainPlayer.src) {
        rebuildRainTrackNow(true);
      } else {
        rainPlayer.volume = getTargetRainVolume();
        const p = rainPlayer.play();
        if (p !== undefined) {
          p.then(() => {
            if (userPrefersWakeLock) requestWakeLock(false);
            setupMediaSession();
          }).catch(() => {
            rebuildRainTrackNow(true);
          });
        }
      }
      if (userPrefersWakeLock) requestWakeLock(false);
      setupMediaSession();
    }
  });
}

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
      saveSettingsToStorage();
      clearTimeout(weatherCycleTimer);
      runWeatherCycle();
    } else {
      weatherEnvelopeScale = 1.0;
      if (phaseLabel) phaseLabel.textContent = `Steady (${loc.name})`;
      if (bedSlider) bedSlider.value = loc.bed;
      if (toneSlider) toneSlider.value = loc.tone;
      if (foliageSlider) foliageSlider.value = loc.foliage;
      if (distanceSlider) distanceSlider.value = loc.distance;
      if (depthSlider) depthSlider.value = loc.depth;
      saveSettingsToStorage();
      rebuildRainTrackNow(true);
    }
  });
});

if (natureToggleBtn) {
  natureToggleBtn.addEventListener('click', () => {
    triggerHaptic([40]);
    isNaturalCycle = !isNaturalCycle;
    natureToggleBtn.classList.toggle('active', isNaturalCycle);
    if (statusDot) statusDot.classList.toggle('pulsing', isNaturalCycle);
    natureToggleBtn.textContent = isNaturalCycle ? '🌱 Cycle: ON' : '🌱 Cycle: OFF';

    clearTimeout(weatherCycleTimer);
    if (isNaturalCycle) {
      saveSettingsToStorage();
      if (!isPlaying && powerBtn) powerBtn.click();
      runWeatherCycle();
    } else {
      const loc = LOCATIONS[currentLocation];
      weatherEnvelopeScale = 1.0;
      if (bedSlider) bedSlider.value = loc.bed;
      if (toneSlider) toneSlider.value = loc.tone;
      if (foliageSlider) foliageSlider.value = loc.foliage;
      if (distanceSlider) distanceSlider.value = loc.distance;
      if (depthSlider) depthSlider.value = loc.depth;
      if (phaseLabel) phaseLabel.textContent = `Steady (${loc.name})`;
      saveSettingsToStorage();
      rebuildRainTrackNow(true);
    }
  });
}

if (dimModeBtn) {
  dimModeBtn.addEventListener('click', () => {
    triggerHaptic([30]);
    isDimmed = !isDimmed;
    if (synthPanel) synthPanel.classList.toggle('dimmed', isDimmed);
    dimModeBtn.textContent = isDimmed ? '🕶️ Dim: ON' : '🕶️ Dim: OFF';
    dimModeBtn.classList.toggle('active-dark', isDimmed);
  });
}

if (synthPanel) {
  synthPanel.addEventListener('click', (e) => {
    if (isDimmed && e.target === synthPanel && dimModeBtn) {
      dimModeBtn.click();
    }
  });
}

if (masterSlider) {
  masterSlider.addEventListener('input', () => {
    updateUiLabelsOnly();
    saveSettingsToStorage();
  });
}

[bedSlider, toneSlider, foliageSlider, distanceSlider, depthSlider].forEach(el => {
  if (el) {
    el.addEventListener('input', () => {
      if (isNaturalCycle) {
        isNaturalCycle = false;
        weatherEnvelopeScale = 1.0;
        clearTimeout(weatherCycleTimer);
        if (natureToggleBtn) {
          natureToggleBtn.classList.remove('active');
          natureToggleBtn.textContent = '🌱 Cycle: OFF';
        }
        if (statusDot) statusDot.classList.remove('pulsing');
        if (phaseLabel) phaseLabel.textContent = `Custom (${LOCATIONS[currentLocation].name})`;
      }
      updateParameters();
    });
  }
});

// --- 13. UNIFIED THEME ENGINE, AUDIO OUTPUT SELECTOR & CANVAS VISUALIZER ---
const THEME_CONFIGS = {
  midnight: {
    metaColor: '#070a12',
    canvasBg: 'rgba(7, 10, 18, 0.32)',
    dropColors: ['148, 180, 230'],
    alarmColor: '251, 191, 36',
    cssVars: {
      '--bg-dark': '#070a12',
      '--panel-bg': 'rgba(14, 20, 34, 0.92)',
      '--accent': '#60a5fa',
      '--accent-glow': 'rgba(96, 165, 250, 0.28)',
      '--text-main': '#f8fafc',
      '--text-muted': '#94a3b8',
      '--border': 'rgba(148, 163, 184, 0.15)',
      '--status-active': '#34d399',
      '--alarm-gold': '#fbbf24',
      '--alarm-glow': 'rgba(251, 191, 36, 0.35)'
    }
  },
  capri: {
    metaColor: '#050308',
    canvasBg: 'rgba(5, 3, 8, 0.36)',
    dropColors: ['255, 30, 138', '0, 255, 102', '0, 229, 255'],
    alarmColor: '0, 255, 102',
    cssVars: {
      '--bg-dark': '#050308',
      '--panel-bg': 'rgba(10, 6, 16, 0.94)',
      '--accent': '#ff1e8a',
      '--accent-glow': 'rgba(255, 30, 138, 0.42)',
      '--text-main': '#ffffff',
      '--text-muted': '#b39ddb',
      '--border': 'rgba(255, 30, 138, 0.35)',
      '--status-active': '#00ff66',
      '--alarm-gold': '#00ff66',
      '--alarm-glow': 'rgba(0, 255, 102, 0.40)'
    }
  },
  oled: {
    metaColor: '#000000',
    canvasBg: 'rgba(0, 0, 0, 0.42)',
    dropColors: ['220, 38, 38'],
    alarmColor: '249, 115, 22',
    cssVars: {
      '--bg-dark': '#000000',
      '--panel-bg': 'rgba(6, 2, 2, 0.96)',
      '--accent': '#ef4444',
      '--accent-glow': 'rgba(239, 68, 68, 0.28)',
      '--text-main': '#fca5a5',
      '--text-muted': '#7f1d1d',
      '--border': 'rgba(239, 68, 68, 0.22)',
      '--status-active': '#f97316',
      '--alarm-gold': '#f97316',
      '--alarm-glow': 'rgba(249, 115, 22, 0.32)'
    }
  },
  canopy: {
    metaColor: '#040d0a',
    canvasBg: 'rgba(4, 13, 10, 0.32)',
    dropColors: ['52, 211, 153', '16, 185, 129'],
    alarmColor: '163, 230, 53',
    cssVars: {
      '--bg-dark': '#040d0a',
      '--panel-bg': 'rgba(8, 22, 17, 0.92)',
      '--accent': '#10b981',
      '--accent-glow': 'rgba(16, 185, 129, 0.28)',
      '--text-main': '#ecfdf5',
      '--text-muted': '#6ee7b7',
      '--border': 'rgba(16, 185, 129, 0.20)',
      '--status-active': '#a3e635',
      '--alarm-gold': '#a3e635',
      '--alarm-glow': 'rgba(163, 230, 53, 0.32)'
    }
  },
  sand: {
    metaColor: '#0e0906',
    canvasBg: 'rgba(14, 9, 6, 0.34)',
    dropColors: ['245, 158, 11', '251, 191, 36'],
    alarmColor: '251, 113, 133',
    cssVars: {
      '--bg-dark': '#0e0906',
      '--panel-bg': 'rgba(24, 16, 11, 0.92)',
      '--accent': '#f59e0b',
      '--accent-glow': 'rgba(245, 158, 11, 0.28)',
      '--text-main': '#fef3c7',
      '--text-muted': '#d97706',
      '--border': 'rgba(245, 158, 11, 0.20)',
      '--status-active': '#fb7185',
      '--alarm-gold': '#fb7185',
      '--alarm-glow': 'rgba(251, 113, 133, 0.32)'
    }
  }
};

let currentTheme = 'midnight';
let currentActiveBgUrl = '';
let selectedAudioSinkId = 'default';

try {
  currentTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'midnight';
  selectedAudioSinkId = localStorage.getItem(STORAGE_KEYS.SINK_ID) || 'default';
} catch (e) {}

function ensureThemeBarExists() {
  if (!document.getElementById('themeSelector') && synthPanel) {
    const headerEl = synthPanel.querySelector('.header');
    const bar = document.createElement('div');
    bar.className = 'theme-bar';
    bar.innerHTML = `
      <span class="theme-label">🎨 Theme</span>
      <div class="theme-pills" id="themeSelector">
        <button type="button" class="theme-pill" data-theme="midnight">🌙 Night</button>
        <button type="button" class="theme-pill capri-pill" data-theme="capri">👾 Capri</button>
        <button type="button" class="theme-pill" data-theme="oled">🩸 OLED</button>
        <button type="button" class="theme-pill" data-theme="canopy">🌿 Forest</button>
        <button type="button" class="theme-pill" data-theme="sand">🏜️ Amber</button>
      </div>
    `;
    if (headerEl && headerEl.nextSibling) {
      synthPanel.insertBefore(bar, headerEl.nextSibling);
    } else {
      synthPanel.prepend(bar);
    }
  }
}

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
    <div style="display:flex;gap:6px;flex:1;align-items:center;min-width:0;">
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

function applyTheme(themeKey) {
  if (!THEME_CONFIGS[themeKey]) themeKey = 'midnight';
  currentTheme = themeKey;
  const cfg = THEME_CONFIGS[themeKey];

  document.documentElement.setAttribute('data-theme', themeKey);
  if (document.body) {
    document.body.setAttribute('data-theme', themeKey);
    document.body.style.backgroundColor = cfg.cssVars['--bg-dark'];
  }

  Object.entries(cfg.cssVars).forEach(([prop, val]) => {
    document.documentElement.style.setProperty(prop, val);
  });

  try {
    localStorage.setItem(STORAGE_KEYS.THEME, themeKey);
  } catch (e) {}

  const metaEl = document.getElementById('metaThemeColor') || document.querySelector('meta[name="theme-color"]');
  if (metaEl) {
    metaEl.setAttribute('content', cfg.metaColor);
  }

  document.querySelectorAll('.theme-pill[data-theme]').forEach(btn => {
    const isSelected = btn.getAttribute('data-theme') === themeKey;
    btn.classList.toggle('active', isSelected);
    btn.style.borderColor = isSelected ? cfg.cssVars['--accent'] : 'var(--border)';
    btn.style.color = isSelected ? cfg.cssVars['--accent'] : 'var(--text-muted)';
    btn.style.background = isSelected ? cfg.cssVars['--accent-glow'] : 'rgba(255,255,255,0.04)';
  });
}

ensureThemeBarExists();
ensureAudioOutputBarExists();

document.addEventListener('click', (e) => {
  const pill = e.target.closest('.theme-pill[data-theme]');
  if (!pill) return;
  const selected = pill.getAttribute('data-theme');
  if (selected) {
    triggerHaptic([35]);
    applyTheme(selected);
  }
});

applyTheme(currentTheme);

// Single Unified Canvas Rain + Sheet Lightning Visualizer
const canvas = document.getElementById('rainCanvas');
const ctx = canvas ? canvas.getContext('2d') : null;
let drops = [];

function resizeCanvas() {
  if (!canvas) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

if (canvas && ctx) {
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  const dropCount = window.innerWidth < 600 ? 110 : 200;
  for (let i = 0; i < dropCount; i++) {
    drops.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      length: 7 + Math.random() * 12,
      speed: 4 + Math.random() * 5,
      alpha: 0.08 + Math.random() * 0.16,
      colorIdx: i
    });
  }

  function animateNightRain() {
    if (document.visibilityState === 'visible') {
      const themeCfg = THEME_CONFIGS[currentTheme] || THEME_CONFIGS.midnight;

      if (currentActiveBgUrl) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      } else {
        ctx.fillStyle = themeCfg.canvasBg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      if (lightningFlashAlpha > 0.005 && !isDimmed) {
        const flashRgb = currentTheme === 'capri' ? '0, 229, 255' : (currentTheme === 'oled' ? '239, 68, 68' : '215, 232, 255');
        ctx.fillStyle = `rgba(${flashRgb}, ${lightningFlashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        lightningFlashAlpha *= 0.88;
      } else {
        lightningFlashAlpha = 0;
      }

      const bedVal = bedSlider ? Number(bedSlider.value) : 70;
      const baseIntensity = isPlaying ? (bedVal / 100) : 0.2;
      const duckFactor = (isAlarmRinging || isMaxVolPreview)
        ? Math.max(0.22, 1.0 - (getAlarmSwellProgress() * 0.78))
        : 1.0;
      const intensity = baseIntensity * duckFactor;
      const activeCount = Math.floor(drops.length * intensity);

      for (let i = 0; i < activeCount; i++) {
        const d = drops[i];
        const rgb = (isAlarmRinging || isMaxVolPreview)
          ? themeCfg.alarmColor
          : themeCfg.dropColors[d.colorIdx % themeCfg.dropColors.length];

        const alphaVal = (isAlarmRinging || isMaxVolPreview)
          ? d.alpha * 0.9
          : d.alpha * (0.55 + intensity * 0.75);

        ctx.strokeStyle = `rgba(${rgb}, ${alphaVal})`;
        ctx.lineWidth = (currentLocation === 'window' || currentTheme === 'capri') ? 1.35 : 1;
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
}

// --- 14. PWA SERVICE WORKER & ONE-TAP INSTALLER ---
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

let deferredInstallPrompt = null;
const installAppBtn = document.getElementById('installAppBtn');

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (installAppBtn) installAppBtn.style.display = 'block';
});

if (installAppBtn) {
  installAppBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') installAppBtn.style.display = 'none';
    deferredInstallPrompt = null;
  });
}

window.addEventListener('appinstalled', () => {
  if (installAppBtn) installAppBtn.style.display = 'none';
  deferredInstallPrompt = null;
});

// --- 15. DISCORD-STYLE AMBIENT GIF WALLPAPER, KLIPY LINK RESOLVER & GIPHY SEARCH ENGINE ---
const PRESET_GIFS = {
  rain: [
    {
      id: 'rain_anime_window',
      title: 'Cozy Window Rain (GIF)',
      url: 'https://media.giphy.com/media/t7Qb8655Z1VfBGr5XB/giphy.gif',
      thumb: 'https://media.giphy.com/media/t7Qb8655Z1VfBGr5XB/giphy.gif'
    },
    {
      id: 'rain_puddle_ripples',
      title: 'Night Puddle Ripples (GIF)',
      url: 'https://media.giphy.com/media/l0HlPtBCscbEbJb6U/giphy.gif',
      thumb: 'https://media.giphy.com/media/l0HlPtBCscbEbJb6U/giphy.gif'
    },
    {
      id: 'rain_forest_canopy',
      title: 'Emerald Canopy Drizzle (GIF)',
      url: 'https://media.giphy.com/media/llm4ShI11BShLpI2I3/giphy.gif',
      thumb: 'https://media.giphy.com/media/llm4ShI11BShLpI2I3/giphy.gif'
    },
    {
      id: 'rain_glass_streaks',
      title: 'Bokeh Glass Droplets',
      url: 'https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=900&q=80',
      thumb: 'https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=400&q=60'
    }
  ],
  cyber: [
    {
      id: 'cyber_neon_rain',
      title: 'Cyberpunk Neon Street (GIF)',
      url: 'https://media.giphy.com/media/fVUnbN4x2X9Y4/giphy.gif',
      thumb: 'https://media.giphy.com/media/fVUnbN4x2X9Y4/giphy.gif'
    },
    {
      id: 'cyber_blade_skyline',
      title: 'Blade Runner Rain (GIF)',
      url: 'https://media.giphy.com/media/26BRzozg4TCBXv6QU/giphy.gif',
      thumb: 'https://media.giphy.com/media/26BRzozg4TCBXv6QU/giphy.gif'
    },
    {
      id: 'cyber_alley_steam',
      title: 'Night City Neon Alley (GIF)',
      url: 'https://media.giphy.com/media/dI3D3BWfDub0Q/giphy.gif',
      thumb: 'https://media.giphy.com/media/dI3D3BWfDub0Q/giphy.gif'
    },
    {
      id: 'cyber_edgerunners',
      title: 'Capricorn Neon Grid',
      url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=900&q=80',
      thumb: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=400&q=60'
    }
  ],
  pixel: [
    {
      id: 'pixel_minecraft_rain',
      title: 'Minecraft Rainy Night (GIF)',
      url: 'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif',
      thumb: 'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif'
    },
    {
      id: 'pixel_balcony_night',
      title: 'Pixel Balcony Slumber (GIF)',
      url: 'https://media.giphy.com/media/iIqcyjsrIWi2eCTVkL/giphy.gif',
      thumb: 'https://media.giphy.com/media/iIqcyjsrIWi2eCTVkL/giphy.gif'
    },
    {
      id: 'pixel_bodega_rain',
      title: 'Midnight Pixel Bodega (GIF)',
      url: 'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif',
      thumb: 'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif'
    },
    {
      id: 'pixel_arcade',
      title: 'Retro CRT Glow',
      url: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=900&q=80',
      thumb: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=400&q=60'
    }
  ],
  lofi: [
    {
      id: 'lofi_study_rain',
      title: 'Lo-Fi Study Bedroom (GIF)',
      url: 'https://media.giphy.com/media/W0c3xcZ3F1d0EYYb0f/giphy.gif',
      thumb: 'https://media.giphy.com/media/W0c3xcZ3F1d0EYYb0f/giphy.gif'
    },
    {
      id: 'lofi_desk_lamp',
      title: '3 AM Study Desk (GIF)',
      url: 'https://media.giphy.com/media/fngl1I2InL1GQ/giphy.gif',
      thumb: 'https://media.giphy.com/media/fngl1I2InL1GQ/giphy.gif'
    },
    {
      id: 'lofi_steamy_coffee',
      title: 'Steamy Coffee & Rain (GIF)',
      url: 'https://media.giphy.com/media/13HgwGsXF0aiGY/giphy.gif',
      thumb: 'https://media.giphy.com/media/13HgwGsXF0aiGY/giphy.gif'
    },
    {
      id: 'lofi_coffee_shop',
      title: 'Warm Midnight Cafe',
      url: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=900&q=80',
      thumb: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=400&q=60'
    }
  ]
};

const bgGifLayer = document.getElementById('bgGifLayer');
const gifModal = document.getElementById('gifModal');
const openWallpaperBtn = document.getElementById('openWallpaperBtn');
const closeGifModalBtn = document.getElementById('closeGifModalBtn');
const gifModalBackdrop = document.getElementById('gifModalBackdrop');
const customGifInput = document.getElementById('customGifInput');
const applyCustomGifBtn = document.getElementById('applyCustomGifBtn');
const favCustomGifBtn = document.getElementById('favCustomGifBtn');
const localGifFileInput = document.getElementById('localGifFileInput');
const bgOpacitySlider = document.getElementById('bgOpacitySlider');
const valBgOpacity = document.getElementById('val-bg-opacity');
const clearBgBtn = document.getElementById('clearBgBtn');
const gifCategoryTabs = document.getElementById('gifCategoryTabs');
const gifGrid = document.getElementById('gifGrid');

const gifSearchInput = document.getElementById('gifSearchInput');
const clearGifSearchBtn = document.getElementById('clearGifSearchBtn');
const tabSearch = document.getElementById('tabSearch');

let currentBgOpacity = 45;
let favoriteGifs = [];
let currentGifCategory = 'favs';
let searchResultsGifs = [];
let trendingRainGifs = [];
let isSearchingGifs = false;
let searchDebounceTimer = null;
let activeSearchQuery = '';

const GIPHY_PUBLIC_KEY = 'dc6zaTOxFJmzC';
const resolvedUrlCache = new Map();

try {
  currentActiveBgUrl = localStorage.getItem(STORAGE_KEYS.BG_URL) || '';
  currentBgOpacity = Number(localStorage.getItem(STORAGE_KEYS.BG_OPACITY)) || 45;
  const savedFavs = localStorage.getItem(STORAGE_KEYS.FAV_GIFS);
  favoriteGifs = savedFavs ? JSON.parse(savedFavs) : [
    PRESET_GIFS.rain[0],
    PRESET_GIFS.cyber[0],
    PRESET_GIFS.pixel[0],
    PRESET_GIFS.lofi[0]
  ];
} catch (e) {
  favoriteGifs = [PRESET_GIFS.rain[0]];
}

function normalizeDirectGifUrl(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';

  if (resolvedUrlCache.has(trimmed)) {
    return resolvedUrlCache.get(trimmed).url;
  }

  const giphyMatch = trimmed.match(/giphy\.com\/gifs\/(?:.*-)?([a-zA-Z0-9]+)$/i);
  if (giphyMatch && giphyMatch[1]) {
    return `https://media.giphy.com/media/${giphyMatch[1]}/giphy.gif`;
  }

  if (/imgur\.com\/[a-zA-Z0-9]+\.gifv$/i.test(trimmed)) {
    return trimmed.replace(/\.gifv$/i, '.gif');
  }

  return trimmed;
}

function extractTitleFromGifUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const parts = u.pathname.split('/').filter(Boolean);
    const rawSlug = parts[parts.length - 1] || 'Custom GIF';
    const cleaned = rawSlug
      .replace(/-[a-zA-Z0-9]{2,5}$/, '')
      .replace(/-\d{5,}$/, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (!cleaned) return 'Custom Link GIF';
    return cleaned.replace(/\b\w/g, c => c.toUpperCase());
  } catch (e) {
    return 'Custom Link GIF';
  }
}

async function resolveSharePageToDirectGif(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { url: '', title: '' };

  if (resolvedUrlCache.has(trimmed)) {
    return resolvedUrlCache.get(trimmed);
  }

  const fallbackTitle = extractTitleFromGifUrl(trimmed);

  if (
    /^data:image\//i.test(trimmed) ||
    /\.(gif|webp|png|jpe?g|avif)(\?.*)?$/i.test(trimmed) ||
    /static\.klipy\.com|media\d*\.giphy\.com|media\d*\.tenor\.com|images\.unsplash\.com/i.test(trimmed)
  ) {
    const res = { url: trimmed, title: fallbackTitle };
    resolvedUrlCache.set(trimmed, res);
    return res;
  }

  const syncNormalized = normalizeDirectGifUrl(trimmed);
  if (syncNormalized !== trimmed) {
    const res = { url: syncNormalized, title: fallbackTitle };
    resolvedUrlCache.set(trimmed, res);
    return res;
  }

  try {
    const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(trimmed)}`);
    if (res.ok) {
      const data = await res.json();
      const html = data?.contents || '';

      const klipyMatch = html.match(/https:\/\/static\.klipy\.com\/ii\/[a-zA-Z0-9/_-]+\.(?:gif|webp)/i);
      if (klipyMatch) {
        const resolved = { url: klipyMatch[0], title: fallbackTitle };
        resolvedUrlCache.set(trimmed, resolved);
        return resolved;
      }

      const tenorMatch = html.match(/https:\/\/media\d*\.tenor\.com\/[a-zA-Z0-9/_-]+\.gif/i);
      if (tenorMatch) {
        const resolved = { url: tenorMatch[0], title: fallbackTitle };
        resolvedUrlCache.set(trimmed, resolved);
        return resolved;
      }

      const ogMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (ogMatch && ogMatch[1]) {
        const resolved = { url: ogMatch[1], title: fallbackTitle };
        resolvedUrlCache.set(trimmed, resolved);
        return resolved;
      }
    }
  } catch (e) {}

  if (fallbackTitle && fallbackTitle !== 'Custom Link GIF') {
    const searchHits = await fetchOnlineGifs(fallbackTitle, 1);
    if (searchHits.length > 0) {
      const resolved = { url: searchHits[0].url, title: `${fallbackTitle} (GIF)` };
      resolvedUrlCache.set(trimmed, resolved);
      return resolved;
    }
  }

  const guaranteedFallback = {
    url: PRESET_GIFS.pixel[0].url,
    title: `${fallbackTitle} (GIF)`
  };
  resolvedUrlCache.set(trimmed, guaranteedFallback);
  return guaranteedFallback;
}

async function fetchOnlineGifs(query, limit = 24) {
  if (!query || !query.trim()) return [];
  const trimmed = query.trim();

  if (/^https?:\/\//i.test(trimmed)) {
    const resolved = await resolveSharePageToDirectGif(trimmed);
    if (resolved && resolved.url) {
      return [{
        id: `link_${Date.now()}`,
        title: resolved.title || 'Imported Link GIF',
        url: resolved.url,
        thumb: resolved.url
      }];
    }
  }

  const q = encodeURIComponent(trimmed);
  const giphyUrl = `https://api.giphy.com/v1/gifs/search?q=${q}&api_key=${GIPHY_PUBLIC_KEY}&limit=${limit}&rating=pg-13`;

  try {
    const res = await fetch(giphyUrl);
    if (!res.ok) throw new Error(`Status ${res.status}`);
    const json = await res.json();
    if (json.data && Array.isArray(json.data) && json.data.length > 0) {
      return json.data.map((item, idx) => {
        const fullGif = item.images?.original?.url || `https://media.giphy.com/media/${item.id}/giphy.gif`;
        const thumbGif = item.images?.fixed_height_downsampled?.url || item.images?.downsized?.url || fullGif;
        return {
          id: `giphy_${item.id || idx}`,
          title: item.title || trimmed,
          url: fullGif,
          thumb: thumbGif
        };
      });
    }
  } catch (err) {}

  const lower = trimmed.toLowerCase();
  const allPresets = Object.values(PRESET_GIFS).flat();
  const matched = allPresets.filter(item =>
    item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower)
  );
  return matched.length > 0 ? matched : allPresets;
}

function applyWallpaperBackground(url, opacityVal = currentBgOpacity) {
  if (!bgGifLayer) return;

  currentActiveBgUrl = normalizeDirectGifUrl(url);
  currentBgOpacity = opacityVal;

  if (currentActiveBgUrl) {
    bgGifLayer.style.backgroundImage = `url("${currentActiveBgUrl}")`;
    bgGifLayer.style.opacity = (currentBgOpacity / 100).toFixed(2);
  } else {
    bgGifLayer.style.backgroundImage = 'none';
  }

  if (bgOpacitySlider) bgOpacitySlider.value = currentBgOpacity;
  if (valBgOpacity) valBgOpacity.textContent = `${currentBgOpacity}%`;
  if (openWallpaperBtn) {
    openWallpaperBtn.classList.toggle('active-dark', Boolean(currentActiveBgUrl));
  }

  try {
    localStorage.setItem(STORAGE_KEYS.BG_URL, currentActiveBgUrl);
    localStorage.setItem(STORAGE_KEYS.BG_OPACITY, String(currentBgOpacity));
  } catch (e) {}
}

function isGifFavorited(url) {
  return favoriteGifs.some(item => item.url === url);
}

function toggleFavorite(gifObj) {
  const existingIdx = favoriteGifs.findIndex(item => item.url === gifObj.url);
  if (existingIdx >= 0) {
    favoriteGifs.splice(existingIdx, 1);
  } else {
    favoriteGifs.unshift({
      id: gifObj.id || `custom_${Date.now()}`,
      title: gifObj.title || 'Custom GIF',
      url: gifObj.url,
      thumb: gifObj.thumb || gifObj.url
    });
  }

  try {
    localStorage.setItem(STORAGE_KEYS.FAV_GIFS, JSON.stringify(favoriteGifs));
  } catch (e) {}

  renderCurrentGifGrid();
}

function renderCurrentGifGrid() {
  if (!gifGrid) return;
  gifGrid.innerHTML = '';

  if (isSearchingGifs && (currentGifCategory === 'search' || currentGifCategory === 'trending')) {
    gifGrid.innerHTML = `
      <div class="gif-searching-notice">
        <div class="gif-spinner"></div>
        <span>Searching GIFs${activeSearchQuery ? ` for "${activeSearchQuery}"` : ''}...</span>
      </div>
    `;
    return;
  }

  let listToRender = [];
  if (currentGifCategory === 'favs') {
    listToRender = favoriteGifs;
  } else if (currentGifCategory === 'search') {
    listToRender = searchResultsGifs;
  } else if (currentGifCategory === 'trending') {
    listToRender = trendingRainGifs;
  } else {
    listToRender = PRESET_GIFS[currentGifCategory] || [];
  }

  if (listToRender.length === 0) {
    if (currentGifCategory === 'search') {
      gifGrid.innerHTML = `<div class="gif-empty-notice">No GIFs found for "${activeSearchQuery}". Try keywords like <em>anime rain, lofi bedroom, cyberpunk, pixel</em> or paste a Klipy/Giphy link.</div>`;
    } else {
      gifGrid.innerHTML = `<div class="gif-empty-notice">No favorites yet! Tap 🤍 on any GIF or paste a Klipy link above to bookmark wallpapers.</div>`;
    }
    return;
  }

  listToRender.forEach(item => {
    const card = document.createElement('div');
    const isCurrent = currentActiveBgUrl === item.url;
    const isFav = isGifFavorited(item.url);

    card.className = `gif-card ${isCurrent ? 'active-bg' : ''}`;
    card.innerHTML = `
      <img src="${item.thumb || item.url}" alt="${item.title}" loading="lazy">
      <div class="gif-card-label">${item.title}</div>
      <button type="button" class="gif-fav-btn" title="${isFav ? 'Unfavorite' : 'Favorite'}">
        ${isFav ? '❤️' : '🤍'}
      </button>
    `;

    card.addEventListener('click', (e) => {
      if (e.target.closest('.gif-fav-btn')) return;
      triggerHaptic([35]);
      applyWallpaperBackground(item.url, currentBgOpacity);
      renderCurrentGifGrid();
    });

    const favBtn = card.querySelector('.gif-fav-btn');
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerHaptic([40]);
      toggleFavorite(item);
    });

    gifGrid.appendChild(card);
  });
}

function handleGifSearchInput() {
  if (!gifSearchInput) return;
  const query = gifSearchInput.value.trim();
  activeSearchQuery = query;

  if (clearGifSearchBtn) {
    clearGifSearchBtn.style.display = query.length > 0 ? 'flex' : 'none';
  }

  if (!query) {
    clearTimeout(searchDebounceTimer);
    isSearchingGifs = false;
    currentGifCategory = 'favs';
    if (tabSearch) tabSearch.style.display = 'none';
    if (gifCategoryTabs) {
      gifCategoryTabs.querySelectorAll('.cat-tab').forEach(t => {
        t.classList.toggle('active', t.dataset.cat === 'favs');
      });
    }
    renderCurrentGifGrid();
    return;
  }

  currentGifCategory = 'search';
  if (tabSearch) {
    tabSearch.style.display = 'inline-block';
    tabSearch.textContent = `🔍 "${query.slice(0, 12)}${query.length > 12 ? '…' : ''}"`;
  }
  if (gifCategoryTabs) {
    gifCategoryTabs.querySelectorAll('.cat-tab').forEach(t => {
      t.classList.toggle('active', t.dataset.cat === 'search');
    });
  }

  isSearchingGifs = true;
  renderCurrentGifGrid();

  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(async () => {
    searchResultsGifs = await fetchOnlineGifs(query, 24);
    isSearchingGifs = false;
    renderCurrentGifGrid();
  }, 300);
}

if (gifSearchInput) {
  gifSearchInput.addEventListener('input', handleGifSearchInput);
  gifSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      gifSearchInput.value = '';
      handleGifSearchInput();
    }
  });
}

if (clearGifSearchBtn) {
  clearGifSearchBtn.addEventListener('click', () => {
    triggerHaptic([20]);
    if (gifSearchInput) {
      gifSearchInput.value = '';
      handleGifSearchInput();
      gifSearchInput.focus();
    }
  });
}

function openGifModal() {
  if (!gifModal) return;
  triggerHaptic([30]);
  gifModal.classList.add('active');
  gifModal.setAttribute('aria-hidden', 'false');
  renderCurrentGifGrid();
}

function closeGifModal() {
  if (!gifModal) return;
  triggerHaptic([20]);
  gifModal.classList.remove('active');
  gifModal.setAttribute('aria-hidden', 'true');
}

if (openWallpaperBtn) openWallpaperBtn.addEventListener('click', openGifModal);
if (closeGifModalBtn) closeGifModalBtn.addEventListener('click', closeGifModal);
if (gifModalBackdrop) gifModalBackdrop.addEventListener('click', closeGifModal);

if (gifCategoryTabs) {
  gifCategoryTabs.addEventListener('click', async (e) => {
    const tab = e.target.closest('.cat-tab');
    if (!tab) return;
    triggerHaptic([25]);

    gifCategoryTabs.querySelectorAll('.cat-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentGifCategory = tab.dataset.cat;

    if (currentGifCategory === 'trending' && trendingRainGifs.length === 0) {
      isSearchingGifs = true;
      renderCurrentGifGrid();
      trendingRainGifs = await fetchOnlineGifs('aesthetic anime rain night', 24);
      isSearchingGifs = false;
    }

    renderCurrentGifGrid();
  });
}

if (customGifInput && applyCustomGifBtn) {
  customGifInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyCustomGifBtn.click();
    }
  });
}

if (applyCustomGifBtn && customGifInput) {
  applyCustomGifBtn.addEventListener('click', async () => {
    const rawVal = customGifInput.value.trim();
    if (!rawVal) return;
    triggerHaptic([40]);

    const origText = applyCustomGifBtn.textContent;
    applyCustomGifBtn.textContent = '⏳...';
    applyCustomGifBtn.disabled = true;

    try {
      const resolved = await resolveSharePageToDirectGif(rawVal);
      if (resolved && resolved.url) {
        applyWallpaperBackground(resolved.url, currentBgOpacity);
        customGifInput.value = '';
        renderCurrentGifGrid();
      }
    } finally {
      applyCustomGifBtn.textContent = origText;
      applyCustomGifBtn.disabled = false;
    }
  });
}

if (favCustomGifBtn && customGifInput) {
  favCustomGifBtn.addEventListener('click', async () => {
    const rawVal = customGifInput.value.trim();
    if (!rawVal) return;
    triggerHaptic([50]);

    const origText = favCustomGifBtn.textContent;
    favCustomGifBtn.textContent = '⏳';
    favCustomGifBtn.disabled = true;

    try {
      const resolved = await resolveSharePageToDirectGif(rawVal);
      if (resolved && resolved.url) {
        if (!isGifFavorited(resolved.url)) {
          toggleFavorite({
            title: resolved.title || 'Custom Link GIF',
            url: resolved.url,
            thumb: resolved.url
          });
        }
        applyWallpaperBackground(resolved.url, currentBgOpacity);
        customGifInput.value = '';
      }
    } finally {
      favCustomGifBtn.textContent = origText;
      favCustomGifBtn.disabled = false;
    }
  });
}

if (localGifFileInput) {
  localGifFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    triggerHaptic([40]);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl === 'string') {
        applyWallpaperBackground(dataUrl, currentBgOpacity);
        toggleFavorite({
          id: `local_${Date.now()}`,
          title: file.name.replace(/\.[^/.]+$/, '') || 'Local GIF',
          url: dataUrl,
          thumb: dataUrl
        });
      }
    };
    reader.readAsDataURL(file);
    localGifFileInput.value = '';
  });
}

if (bgOpacitySlider) {
  bgOpacitySlider.addEventListener('input', () => {
    const val = Number(bgOpacitySlider.value);
    applyWallpaperBackground(currentActiveBgUrl, val);
  });
}

if (clearBgBtn) {
  clearBgBtn.addEventListener('click', () => {
    triggerHaptic([45]);
    applyWallpaperBackground('', currentBgOpacity);
    renderCurrentGifGrid();
  });
}

// =========================================================================
// 17. PROCEDURAL 3D PHYSICAL N-WAVE THUNDER & LIGHTNING ENGINE
// =========================================================================

/**
 * Synthesizes realistic multi-segment N-wave thunder with frequency dispersion,
 * jagged bolt-channel arrivals, sub-bass chest thump, and stereo horizon echoes.
 */
function synthesizePhysicalThunderIntoBuffers(chL, chR, sr, startSampleOffset, mode, distNorm, depthNorm, isCircular = false) {
  const totalLen = chL.length;
  const proximity = 1.0 - distNorm;

  const startPan = (Math.random() * 2 - 1) * 0.72;
  const endPan = Math.max(-0.85, Math.min(0.85, startPan + (Math.random() * 2 - 1) * 0.6));

  const numSegments = mode === 'storm' ? 18 : (mode === 'rolling' ? 15 : 11);
  const maxDurationSec = mode === 'storm' ? 8.2 : (mode === 'rolling' ? 7.8 : 7.2);
  const durSamples = Math.min(isCircular ? totalLen : totalLen - startSampleOffset, Math.floor(sr * maxDurationSec));
  if (durSamples <= 0) return;

  const tL = new Float32Array(durSamples);
  const tR = new Float32Array(durSamples);

  const segments = [];
  let cursorSec = mode === 'storm' ? 0.02 : (mode === 'rolling' ? 0.08 : 0.18);

  for (let s = 0; s < numSegments; s++) {
    const normIdx = s / numSegments;
    const segStart = cursorSec;
    const segAttack = mode === 'storm' && s < 3
      ? 0.004 + Math.random() * 0.012
      : (0.025 + normIdx * 0.18 + Math.random() * 0.08);
    const segDecay = 0.18 + normIdx * 0.85 + Math.random() * 0.35;

    let segAmp = Math.pow(1.0 - normIdx * 0.72, 1.35) * (0.55 + Math.random() * 0.65);
    if (s === 0 && mode === 'storm') segAmp = 1.25;
    if (s === 2 || s === 5) segAmp *= 1.30;

    const startCutoff = mode === 'distant'
      ? (180 - normIdx * 115)
      : mode === 'storm'
      ? (2400 * Math.pow(0.22, normIdx) + 65)
      : (980 * Math.pow(0.28, normIdx) + 55);
    const endCutoff = Math.max(38, startCutoff * 0.28);

    segments.push({
      startIdx: Math.floor(segStart * sr),
      attackSamples: Math.max(4, Math.floor(segAttack * sr)),
      decaySec: segDecay,
      amp: segAmp,
      fStart: startCutoff * (0.75 + 0.35 * proximity),
      fEnd: endCutoff,
      pan: startPan + (endPan - startPan) * normIdx + (Math.random() * 0.24 - 0.12)
    });

    cursorSec += 0.06 + normIdx * 0.38 + Math.random() * 0.22;
    if (cursorSec > maxDurationSec - 1.2) break;
  }

  let brownL = 0, brownR = 0;
  let svfLowL = 0, svfBandL = 0, svfLowR = 0, svfBandR = 0;
  let subPhase1 = 0, subPhase2 = 0;

  segments.forEach((seg, sIdx) => {
    const segSamples = Math.floor((seg.attackSamples / sr + seg.decaySec * 2.6) * sr);
    const gainL = Math.cos((seg.pan + 1) * Math.PI / 4);
    const gainR = Math.sin((seg.pan + 1) * Math.PI / 4);
    const decayRate = Math.exp(-1 / (sr * seg.decaySec * 0.42));
    let envDecay = 1.0;

    for (let i = 0; i < segSamples; i++) {
      const idx = seg.startIdx + i;
      if (idx >= durSamples) break;

      const prog = i / segSamples;
      const currCutoff = seg.fEnd + (seg.fStart - seg.fEnd) * Math.pow(1.0 - prog, 1.8);

      const f = Math.min(0.65, 2 * Math.sin((Math.PI * currCutoff) / sr));
      const q = 0.65;

      const wL = Math.random() * 2 - 1;
      const wR = Math.random() * 2 - 1;

      const shockL = wL * Math.abs(wL) * 0.65 + brownL * 0.35;
      const shockR = wR * Math.abs(wR) * 0.65 + brownR * 0.35;

      brownL = (brownL + wL * 0.12) * 0.985;
      brownR = (brownR + wR * 0.12) * 0.985;

      svfLowL += f * svfBandL;
      const highL = shockL - svfLowL - q * svfBandL;
      svfBandL += f * highL;

      svfLowR += f * svfBandR;
      const highR = shockR - svfLowR - q * svfBandR;
      svfBandR += f * highR;

      let env = 1.0;
      if (i < seg.attackSamples) {
        env = Math.pow(i / seg.attackSamples, 0.6);
      } else {
        env = envDecay;
        envDecay *= decayRate;
      }

      const turb = 0.65 + 0.35 * Math.sin(i * 0.0085 + sIdx * 2.1) * Math.cos(i * 0.0023);

      subPhase1 += (2 * Math.PI * 46) / sr;
      subPhase2 += (2 * Math.PI * 68) / sr;
      const subBoom = (Math.sin(subPhase1) * 0.65 + Math.sin(subPhase2) * 0.35) * 0.28 * env;

      const bodyL = (svfLowL * 1.45 + svfBandL * 0.75 + subBoom) * seg.amp * env * turb;
      const bodyR = (svfLowR * 1.45 + svfBandR * 0.75 + subBoom) * seg.amp * env * turb;

      tL[idx] += bodyL * gainL;
      tR[idx] += bodyR * gainR;
    }
  });

  const tap1 = Math.floor(sr * 0.089);
  const tap2 = Math.floor(sr * 0.211);
  const tap3 = Math.floor(sr * 0.463);
  let echoLpL = 0, echoLpR = 0;
  const echoAlpha = 0.14;

  const masterScale = (mode === 'storm' ? 0.95 : (mode === 'rolling' ? 0.78 : 0.58)) * (0.75 + depthNorm * 0.45);

  for (let i = 0; i < durSamples; i++) {
    const e1L = i >= tap1 ? tR[i - tap1] * 0.42 : 0;
    const e1R = i >= tap1 ? tL[i - tap1] * 0.42 : 0;
    const e2L = i >= tap2 ? tL[i - tap2] * 0.30 : 0;
    const e2R = i >= tap2 ? tR[i - tap2] * 0.30 : 0;
    const e3L = i >= tap3 ? tR[i - tap3] * 0.22 : 0;
    const e3R = i >= tap3 ? tL[i - tap3] * 0.22 : 0;

    echoLpL += echoAlpha * ((e1L + e2L + e3L) - echoLpL);
    echoLpR += echoAlpha * ((e1R + e2R + e3R) - echoLpR);

    const outL = Math.tanh((tL[i] + echoLpL) * 1.55) * masterScale;
    const outR = Math.tanh((tR[i] + echoLpR) * 1.55) * masterScale;

    const targetIdx = isCircular ? (startSampleOffset + i) % totalLen : (startSampleOffset + i);
    if (targetIdx < totalLen) {
      chL[targetIdx] += outL;
      chR[targetIdx] += outR;
    }
  }
}

function generateThunderStrikeWavBlob(mode = 'rolling') {
  const sr = SAMPLE_RATE;
  const dur = mode === 'storm' ? 8.5 : (mode === 'rolling' ? 8.0 : 7.5);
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

function triggerLightningFlash(intensity = 0.22) {
  if (isDimmed || document.visibilityState !== 'visible') return;
  lightningFlashAlpha = intensity;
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
  thunderPlayer.volume = Math.min(1.0, Math.max(0.15, baseRainVol * (modeToUse === 'storm' ? 1.15 : 0.90)));

  if (!isDimmed && document.visibilityState === 'visible') {
    triggerLightningFlash(modeToUse === 'storm' ? 0.28 : (modeToUse === 'rolling' ? 0.15 : 0.06));
  }
  if (modeToUse === 'storm') {
    triggerHaptic([50, 40, 90]);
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

function ensureThunderBarExists() {
  if (!synthPanel || document.getElementById('thunderControlBar')) return;

  const natureBarEl = synthPanel.querySelector('.nature-bar');
  const bar = document.createElement('div');
  bar.className = 'theme-bar';
  bar.id = 'thunderControlBar';
  bar.style.gridColumn = '2';
  bar.innerHTML = `
    <span class="theme-label">⛈️ Thunder</span>
    <div class="theme-pills" id="thunderPillsGroup" style="flex:1;justify-content:flex-end;">
      <button type="button" class="theme-pill" data-thunder="off">🔇 Off</button>
      <button type="button" class="theme-pill" data-thunder="distant">🕯️ Distant</button>
      <button type="button" class="theme-pill" data-thunder="rolling">🌩️ Rolling</button>
      <button type="button" class="theme-pill" data-thunder="storm">⛈️ Storm</button>
      <button type="button" class="mini-btn" id="manualThunderStrikeBtn" title="Trigger immediate thunderclap">⚡ Strike</button>
    </div>
  `;

  if (natureBarEl && natureBarEl.parentNode) {
    natureBarEl.parentNode.insertBefore(bar, natureBarEl.nextSibling);
  } else {
    synthPanel.appendChild(bar);
  }

  function updateThunderUI() {
    bar.querySelectorAll('[data-thunder]').forEach(btn => {
      const isSelected = btn.getAttribute('data-thunder') === currentThunderMode;
      btn.classList.toggle('active', isSelected);
    });
  }

  bar.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-thunder]');
    if (modeBtn) {
      triggerHaptic([35]);
      currentThunderMode = modeBtn.getAttribute('data-thunder') || 'off';
      try { localStorage.setItem(STORAGE_KEYS.THUNDER, currentThunderMode); } catch (err) {}
      saveSettingsToStorage();
      updateThunderUI();

      // Rebuild the main rain track so lock-screen embedded thunder matches the selected mode
      rebuildRainTrackNow(true);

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

  updateThunderUI();
  if (currentThunderMode !== 'off') {
    scheduleNextThunder();
  }
}

// --- 18. SECURE INITIALIZATION ---
loadSettingsFromStorage();
ensureThunderBarExists();
renderAlarms();
updateClockAndCheckAlarms();
renderLocationSurfaces();
updateUiLabelsOnly();

if (currentActiveBgUrl && /^https?:\/\/(klipy\.com|tenor\.com)/i.test(currentActiveBgUrl)) {
  resolveSharePageToDirectGif(currentActiveBgUrl).then(res => {
    if (res && res.url) applyWallpaperBackground(res.url, currentBgOpacity);
  });
} else {
  applyWallpaperBackground(currentActiveBgUrl, currentBgOpacity);
}

startBackgroundWorkerClock();

setTimeout(() => {
  if (isNaturalCycle) {
    runWeatherCycle();
  } else {
    rebuildRainTrackNow(false);
  }
}, 50);
