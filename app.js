// =========================================================================
// 4. APP.JS - CORE CONTROLLER, WAKE LOCK, WEATHER CYCLES & INITIALIZATION
// =========================================================================

// --- MEDIA SESSION & BACKGROUND WORKER CLOCK ---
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
      if (typeof updateClockAndCheckAlarms === 'function') updateClockAndCheckAlarms();
    };
  } catch (e) {
    setInterval(() => {
      ensureRainPlaying();
      if (typeof updateClockAndCheckAlarms === 'function') updateClockAndCheckAlarms();
    }, 1000);
  }
}

// --- WAKE LOCK & SLEEP MODE (COMPLETELY DECOUPLED FROM AUDIO) ---
var wakeLockSentinel = null;
var wakeLockActive = false;
var userPrefersWakeLock = false;
var wakeLockBtn = document.getElementById('wakeLockBtn');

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
  if (typeof updateClockAndCheckAlarms === 'function') updateClockAndCheckAlarms();
});

// --- HIGH-CONTRAST PHYSICAL SURFACES, LOCATIONS & PERSISTENT SETTINGS ---
var SURFACES = {
  none: { id: 'none', label: '🌌 Open Night Air', hint: 'Pure Binaural Sky Wash & Deep Horizon Warmth' },
  foliage: { id: 'foliage', label: '🌿 Wet Foliage', hint: 'Broadleaf Thwacks & Multi-Tier Canopy Drips' },
  puddle: { id: 'puddle', label: '🌊 Forest Puddle', hint: 'Deep Liquid Plops & Rising Bubble Cavities' },
  glass: { id: 'glass', label: '🪟 Window Glass', hint: 'Close Pane Ticks + Muffled Interior Room Warmth' },
  tin: { id: 'tin', label: '🥫 Roof Tin', hint: 'Resonant Corrugated Metal Overhang Drops' },
  stone: { id: 'stone', label: '🪨 Stone Slab', hint: 'Heavy Wet Patio Stone Knocks & Splatter' },
  shingles: { id: 'shingles', label: '🪨 Shingles', hint: 'Overhead Slate Shingles & Booming Attic Rafters' }
};

var LOCATIONS = {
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
      alarmDraftTime: (typeof alarmTimeInput !== 'undefined' && alarmTimeInput) ? alarmTimeInput.value : '07:00',
      alarmDraftSound: (typeof alarmSoundSelect !== 'undefined' && alarmSoundSelect) ? alarmSoundSelect.value : 'chimes'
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
    if (typeof alarmTimeInput !== 'undefined' && alarmTimeInput && state.alarmDraftTime) alarmTimeInput.value = state.alarmDraftTime;
    if (typeof alarmSoundSelect !== 'undefined' && alarmSoundSelect && state.alarmDraftSound) alarmSoundSelect.value = state.alarmDraftSound;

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

// --- SAFE TRACK BUILDER (NON-BLOCKING & LOCK-SCREEN SAFE) ---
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

var sliderDebounceTimer = null;

function updateParameters() {
  updateUiLabelsOnly();
  saveSettingsToStorage();
  clearTimeout(sliderDebounceTimer);
  sliderDebounceTimer = setTimeout(() => {
    rebuildRainTrackNow(true);
  }, 200);
}

// --- DRAMATIC WEATHER SCENARIO MODIFIERS ---
var WEATHER_MODIFIERS = [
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

// --- UI EVENT LISTENERS ---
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
      if (typeof primeAlarmPlayerForLockScreen === 'function') primeAlarmPlayerForLockScreen();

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

// --- PWA SERVICE WORKER & ONE-TAP INSTALLER ---
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

var deferredInstallPrompt = null;
var installAppBtn = document.getElementById('installAppBtn');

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

// --- SECURE INITIALIZATION ---
loadSettingsFromStorage();
if (typeof ensureThunderBarExists === 'function') ensureThunderBarExists();
if (typeof renderAlarms === 'function') renderAlarms();
if (typeof updateClockAndCheckAlarms === 'function') updateClockAndCheckAlarms();
renderLocationSurfaces();
updateUiLabelsOnly();

if (typeof applyWallpaperBackground === 'function') {
  if (currentActiveBgUrl && /^https?:\/\/(klipy\.com|tenor\.com)/i.test(currentActiveBgUrl) && typeof resolveSharePageToDirectGif === 'function') {
    resolveSharePageToDirectGif(currentActiveBgUrl).then(res => {
      if (res && res.url) applyWallpaperBackground(res.url, currentBgOpacity);
    });
  } else {
    applyWallpaperBackground(currentActiveBgUrl, currentBgOpacity);
  }
}

startBackgroundWorkerClock();

setTimeout(() => {
  if (isNaturalCycle) {
    runWeatherCycle();
  } else {
    rebuildRainTrackNow(false);
  }
}, 50);
