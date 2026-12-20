// =========================================================================
// 4. APP.JS - CORE ORCHESTRATOR & UI EVENT LISTENERS
// =========================================================================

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
let currentAlarmBlob = null;
let currentAlarmBlobUrl = null;
let currentThunderBlobUrl = null;
let isAudioUnlocked = false;
let pendingHiddenRebuild = false;
let isSwappingRainSource = false;
let isTransitioningWakeLock = false;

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

// Watchdogs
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

// --- 10. ATTACH ALL UI LISTENERS ---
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
    if (e.key === 'Escape') { gifSearchInput.value = ''; handleGifSearchInput(); }
  });
}
if (clearGifSearchBtn) {
  clearGifSearchBtn.addEventListener('click', () => {
    triggerHaptic([20]);
    if (gifSearchInput) { gifSearchInput.value = ''; handleGifSearchInput(); gifSearchInput.focus(); }
  });
}

if (customGifInput && applyCustomGifBtn) {
  customGifInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); applyCustomGifBtn.click(); }
  });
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

document.addEventListener('click', (e) => {
  const pill = e.target.closest('.theme-pill[data-theme]');
  if (!pill) return;
  const selected = pill.getAttribute('data-theme');
  if (selected) {
    triggerHaptic([35]);
    applyTheme(selected);
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// --- 11. SECURE STARTUP INITIALIZATION ---
loadSettingsFromStorage();
ensureThemeBarExists();
applyTheme(currentTheme);
ensureAudioOutputBarExists();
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
