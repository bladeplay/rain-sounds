// =========================================================================
// 2. ALARMS.JS - CLOCK, MULTI-ALARM SWELL ENGINE & DECOUPLED WAKE LOCK
// =========================================================================

let wakeLockSentinel = null;
let wakeLockActive = false;
let userPrefersWakeLock = false;
let isTransitioningWakeLock = false;
const wakeLockBtn = document.getElementById('wakeLockBtn');

function triggerHaptic(pattern = [60]) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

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

// --- MULTI-ALARM MANAGER & CLOCK ---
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
let currentAlarmBlob = null;
let currentAlarmBlobUrl = null;
let isAudioUnlocked = false;

let alarms = [
  { id: 1, time: '07:00', sound: 'chimes', enabled: true, snoozeUntil: null, lastTriggeredKey: null }
];

try {
  const savedAlarmsRaw = localStorage.getItem(STORAGE_KEYS.ALARMS);
  if (savedAlarmsRaw) {
    const parsed = JSON.parse(savedAlarmsRaw);
    if (Array.isArray(parsed)) alarms = parsed;
  }
} catch (e) {}

function saveAlarmsToStorage() {
  try {
    localStorage.setItem(STORAGE_KEYS.ALARMS, JSON.stringify(alarms));
  } catch (e) {}
}

function getAlarmSwellProgress() {
  if (isMaxVolPreview) return 1.0;
  if (!isAlarmRinging) return 0;
  const elapsedSec = (Date.now() - alarmStartTimeMs) / 1000;
  return Math.min(1.0, Math.max(0.02, elapsedSec / SWELL_DURATION_SECONDS));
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
    setTimeout(() => { try { URL.revokeObjectURL(oldAlarmUrl); } catch (e) {} }, 5000);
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
      if (typeof rainPlayer !== 'undefined' && rainPlayer) {
        rainPlayer.volume = getTargetRainVolume();
        ensureRainPlaying();
      }
      if (prog >= 1.0) clearInterval(alarmSwellTimer);
    }, 250);
  } else {
    alarmPlayer.volume = 1.0;
    const p = alarmPlayer.play();
    if (p !== undefined) p.catch(() => {});
    if (typeof rainPlayer !== 'undefined' && rainPlayer) {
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
    if (typeof rainPlayer !== 'undefined' && rainPlayer && isPlaying) {
      rainPlayer.volume = getTargetRainVolume();
      ensureRainPlaying();
    }
  }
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

  if (typeof rainPlayer !== 'undefined' && rainPlayer && isPlaying) {
    rainPlayer.volume = getTargetRainVolume();
    ensureRainPlaying();
  }
}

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
