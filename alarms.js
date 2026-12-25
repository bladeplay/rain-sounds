// =========================================================================
// 2. ALARMS.JS - SMOOTH ACOUSTIC ALARM SYNTHESIS, SWELL ENGINE & CLOCK
// =========================================================================

var ALARM_SOUND_PROFILES = {
  bowls: {
    name: 'Tibetan Bowls',
    // Warm pentatonic fifths & octaves (A3, C4, D4, E4, G4, A4)
    lowNotes: [216.00, 256.00, 288.00, 324.00],
    highNotes: [384.00, 432.00, 512.00, 576.00],
    harmRatio: 2.004,     // Gently detuned octave for organic singing-bowl shimmer
    thirdRatio: 2.996,    // Soft twelfth overtone
    detuneHz: 0.85,       // Natural binaural beating
    attackSec: 0.24,      // Cushioned mallet bloom
    decay: 6.2,
    subMix: 0.32,
    harmMix: 0.16,
    thirdMix: 0.05,
    lpCutoffHz: 2100,
    reverbMix: 0.38
  },
  chimes: {
    name: 'Golden Chimes',
    // Lush C Major 9th / Lydian Pentatonic
    lowNotes: [261.63, 293.66, 329.63, 392.00],
    highNotes: [440.00, 493.88, 523.25, 587.33, 659.25, 783.99],
    harmRatio: 2.0,
    thirdRatio: 3.0,
    detuneHz: 0.65,
    attackSec: 0.095,     // Silk wind-chime touch (no harsh click)
    decay: 4.8,
    subMix: 0.22,
    harmMix: 0.15,
    thirdMix: 0.04,
    lpCutoffHz: 2900,
    reverbMix: 0.36
  },
  harp: {
    name: 'Dawn Harp',
    // Warm acoustic plucked harp voicing
    lowNotes: [220.00, 261.63, 293.66, 329.63, 392.00],
    highNotes: [440.00, 523.25, 587.33, 659.25, 783.99],
    harmRatio: 2.0,
    thirdRatio: 1.498,    // Gentle fifth resonance
    detuneHz: 0.45,
    attackSec: 0.065,     // Rounded finger-pluck envelope
    decay: 3.9,
    subMix: 0.28,
    harmMix: 0.18,
    thirdMix: 0.06,
    lpCutoffHz: 2400,
    reverbMix: 0.34
  },
  gong: {
    name: 'Zen Gong',
    // Deep, meditative temple resonance
    lowNotes: [110.00, 130.81, 146.83, 164.81],
    highNotes: [196.00, 220.00, 261.63, 293.66],
    harmRatio: 1.502,     // Warm fifth overtone instead of harsh metallic clash
    thirdRatio: 2.003,
    detuneHz: 0.70,
    attackSec: 0.34,      // Slow, swelling felt-mallet strike
    decay: 7.0,
    subMix: 0.42,
    harmMix: 0.18,
    thirdMix: 0.07,
    lpCutoffHz: 1450,
    reverbMix: 0.44
  }
};

var clockTimeEl = document.getElementById('clockTime');
var clockSecondsEl = document.getElementById('clockSeconds');
var clockDateEl = document.getElementById('clockDate');
var clockZoneEl = document.getElementById('clockZone');
var fullscreenOverlay = document.getElementById('fullscreenAlarmOverlay');
var overlayClockTime = document.getElementById('overlayClockTime');
var overlaySwellText = document.getElementById('overlaySwellText');
var overlaySwellFill = document.getElementById('overlaySwellFill');
var giantSnoozeBtn = document.getElementById('giantSnoozeBtn');
var giantStopBtn = document.getElementById('giantStopBtn');
var alarmTimeInput = document.getElementById('alarmTimeInput');
var alarmSoundSelect = document.getElementById('alarmSoundSelect');
var addAlarmBtn = document.getElementById('addAlarmBtn');
var testAlarmBtn = document.getElementById('testAlarmBtn');
var testMaxVolBtn = document.getElementById('testMaxVolBtn');
var alarmsListEl = document.getElementById('alarmsList');

var SWELL_DURATION_SECONDS = 60;
var maxVolTimeout = null;
var activeRingingAlarmId = null;
var activeRingingSound = 'chimes';
var swellUiInterval = null;
var alarmSwellTimer = null;
var alarmStartTimeMs = 0;

var alarms = [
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
    if (typeof saveSettingsToStorage === 'function') saveSettingsToStorage();
    renderAlarms();

    if (!isPlaying && powerBtn) {
      powerBtn.click();
    }
  });
}

if (alarmTimeInput) {
  alarmTimeInput.addEventListener('change', () => {
    if (typeof saveSettingsToStorage === 'function') saveSettingsToStorage();
  });
}

if (alarmSoundSelect) {
  alarmSoundSelect.addEventListener('change', () => {
    // Rebuild cached alarm preview blob whenever user switches sound profile
    currentAlarmBlobUrl = null;
    if (typeof saveSettingsToStorage === 'function') saveSettingsToStorage();
  });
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

// --- SMOOTH HARMONIC ALARM SYNTHESIS WITH SPATIAL REVERB & WARMTH FILTER ---
function buildAlarmLoopWavBlob(profile) {
  const sr = SAMPLE_RATE;
  const dur = 16.0; // Breathing room for lush, unhurried phrases
  const numSamples = Math.floor(sr * dur);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const lowPool = profile.lowNotes || [261.63, 329.63, 392.00];
  const highPool = profile.highNotes || [523.25, 659.25, 783.99];

  // Calm, musical phrase timings with gentle rests between chords
  const musicalEvents = [
    { sec: 0.25, pool: lowPool,  idx: 0, vel: 0.85, pan: -0.35 },
    { sec: 1.45, pool: highPool, idx: 0, vel: 0.72, pan:  0.35 },
    { sec: 2.85, pool: lowPool,  idx: 2, vel: 0.80, pan: -0.20 },
    { sec: 4.50, pool: highPool, idx: 2, vel: 0.68, pan:  0.42 },
    { sec: 6.40, pool: lowPool,  idx: 1, vel: 0.88, pan:  0.15 },
    { sec: 7.75, pool: highPool, idx: 1, vel: 0.74, pan: -0.40 },
    { sec: 9.35, pool: highPool, idx: 3, vel: 0.64, pan:  0.25 },
    { sec: 11.20, pool: lowPool, idx: 3, vel: 0.84, pan: -0.30 },
    { sec: 12.70, pool: highPool, idx: 0, vel: 0.70, pan: 0.30 },
    { sec: 14.20, pool: lowPool, idx: 0, vel: 0.76, pan:  0.00 }
  ];

  const attackSec = profile.attackSec || 0.12;
  const decaySec = profile.decay || 4.5;
  const harmRatio = profile.harmRatio || 2.0;
  const thirdRatio = profile.thirdRatio || 3.0;
  const detuneHz = profile.detuneHz || 0.6;
  const subMix = profile.subMix ?? 0.28;
  const harmMix = profile.harmMix ?? 0.16;
  const thirdMix = profile.thirdMix ?? 0.05;

  musicalEvents.forEach((ev) => {
    const startIdx = Math.floor(ev.sec * sr);
    const freq = ev.pool[ev.idx % ev.pool.length];
    const subFreq = freq * 0.5;
    const harmFreq = freq * harmRatio;
    const thirdFreq = freq * thirdRatio;

    const noteDurSec = Math.min(dur - 0.2, decaySec * 1.65);
    const noteSamples = Math.floor(sr * noteDurSec);
    const fadeOutSamples = Math.floor(sr * 0.35);

    const gainL = Math.cos((ev.pan + 1) * Math.PI / 4) * ev.vel;
    const gainR = Math.sin((ev.pan + 1) * Math.PI / 4) * ev.vel;

    // Randomize initial phases slightly to prevent constructive phase spikes
    const p0 = Math.random() * Math.PI * 2;
    const p1 = Math.random() * Math.PI * 2;

    for (let i = 0; i < noteSamples; i++) {
      const cIdx = (startIdx + i) % numSamples;
      const t = i / sr;

      // 1. Raised-cosine S-curve attack (100% click-free onset)
      const attack = t < attackSec
        ? 0.5 * (1.0 - Math.cos(Math.PI * (t / attackSec)))
        : 1.0;

      // 2. Smooth cosine tail window so note endings never truncate abruptly
      let tailWindow = 1.0;
      if (i > noteSamples - fadeOutSamples) {
        const rem = (noteSamples - i) / fadeOutSamples;
        tailWindow = 0.5 * (1.0 - Math.cos(Math.PI * Math.max(0, rem)));
      }

      // 3. Natural exponential acoustic damping (higher partials decay faster)
      const envMain = attack * Math.exp(-t / (decaySec * 0.48)) * tailWindow;
      const envSub  = attack * Math.exp(-t / (decaySec * 0.58)) * tailWindow;
      const envHarm = attack * Math.exp(-t / (decaySec * 0.26)) * tailWindow;
      const envThird = attack * Math.exp(-t / (decaySec * 0.16)) * tailWindow;

      // 4. Stereo-detuned fundamental pair for warm acoustic chorus shimmer
      const fundL = Math.sin(2 * Math.PI * (freq - detuneHz * 0.5) * t + p0);
      const fundR = Math.sin(2 * Math.PI * (freq + detuneHz * 0.5) * t + p1);
      const subWave = Math.sin(2 * Math.PI * subFreq * t);
      const harmWave = Math.sin(2 * Math.PI * harmFreq * t);
      const thirdWave = Math.sin(2 * Math.PI * thirdFreq * t);

      // Gentle slow vibrato warmth in the sustain tail
      const shimmer = 1.0 + 0.035 * Math.sin(2 * Math.PI * 3.2 * t);

      const sigL = (
        fundL * 0.54 * envMain +
        subWave * subMix * envSub +
        harmWave * harmMix * envHarm +
        thirdWave * thirdMix * envThird
      ) * shimmer;

      const sigR = (
        fundR * 0.54 * envMain +
        subWave * subMix * envSub +
        harmWave * harmMix * envHarm +
        thirdWave * thirdMix * envThird
      ) * shimmer;

      chL[cIdx] += sigL * gainL;
      chR[cIdx] += sigR * gainR;
    }
  });

  // --- CIRCULAR STEREO PING-PONG REVERB & WARM LOW-PASS FILTER ---
  const tap1 = Math.floor(sr * 0.112);
  const tap2 = Math.floor(sr * 0.247);
  const tap3 = Math.floor(sr * 0.418);
  const revMix = profile.reverbMix ?? 0.36;

  const cutoffHz = profile.lpCutoffHz || 2400;
  const lpAlpha = Math.min(0.75, (2 * Math.PI * cutoffHz) / (sr + 2 * Math.PI * cutoffHz));
  let revLpL = 0, revLpR = 0;
  let masterLpL = 0, masterLpR = 0;

  // Two passes around the circular buffer boundary so reverb tails wrap seamlessly
  const warmupSamples = Math.floor(sr * 1.5);
  for (let pass = 0; pass < numSamples + warmupSamples; pass++) {
    const i = pass % numSamples;
    const i1 = (i - tap1 + numSamples) % numSamples;
    const i2 = (i - tap2 + numSamples) % numSamples;
    const i3 = (i - tap3 + numSamples) % numSamples;

    const echoL = chR[i1] * 0.46 + chL[i2] * 0.32 + chR[i3] * 0.22;
    const echoR = chL[i1] * 0.46 + chR[i2] * 0.32 + chL[i3] * 0.22;

    revLpL += 0.22 * (echoL - revLpL);
    revLpR += 0.22 * (echoR - revLpR);

    if (pass >= warmupSamples) {
      const mixedL = chL[i] + revLpL * revMix;
      const mixedR = chR[i] + revLpR * revMix;

      masterLpL += lpAlpha * (mixedL - masterLpL);
      masterLpR += lpAlpha * (mixedR - masterLpR);

      chL[i] = masterLpL;
      chR[i] = masterLpR;
    }
  }

  // WAV Encoding (16-bit Stereo @ 24000 Hz)
  const blockAlign = 4;
  const singleSize = numSamples * blockAlign;
  const repeat = 9;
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
    // Gentle analog-style saturation (1.15x instead of harsh 1.8x clipping)
    const sL = Math.tanh(chL[i] * 1.15) * 0.92;
    const sR = Math.tanh(chR[i] * 1.15) * 0.92;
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
  const linearProg = Math.min(1.0, Math.max(0.0, elapsedSec / SWELL_DURATION_SECONDS));
  // Perceptual exponential curve so the first 15 seconds whisper in gently
  return Math.min(1.0, Math.max(0.02, Math.pow(linearProg, 1.65)));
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
      const linearProg = Math.min(1.0, (Date.now() - startMs) / (swellSeconds * 1000));
      const smoothVol = Math.pow(linearProg, 1.65);
      alarmPlayer.volume = Math.max(0.02, Math.min(1.0, smoothVol));
      if (rainPlayer) {
        rainPlayer.volume = getTargetRainVolume();
        ensureRainPlaying();
      }
      if (linearProg >= 1.0) clearInterval(alarmSwellTimer);
    }, 200);
  } else {
    // Even for Max Vol preview, do a brief 350ms micro-fade to avoid speaker pop
    alarmPlayer.volume = 0.15;
    const p = alarmPlayer.play();
    if (p !== undefined) p.catch(() => {});
    const fadeStart = Date.now();
    alarmSwellTimer = setInterval(() => {
      const fProg = Math.min(1.0, (Date.now() - fadeStart) / 350);
      alarmPlayer.volume = 0.15 + 0.85 * fProg;
      if (fProg >= 1.0) clearInterval(alarmSwellTimer);
    }, 40);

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
  if (typeof requestWakeLock === 'function') requestWakeLock(false);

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
