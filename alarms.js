// =========================================================================
// 2. ALARMS.JS - SMOOTH ACOUSTIC ALARMS, C418 JUKEBOX ENGINE & CLOCK
// =========================================================================

var ALARM_SOUND_PROFILES = {
  c418: {
    name: 'C418 - Subwoofer Lullaby',
    isC418: true,
    lowNotes: [130.81, 164.81, 196.00, 246.94, 261.63], // C3, E3, G3, B3, C4
    highNotes: [293.66, 329.63, 392.00, 493.88, 523.25, 587.33, 659.25], // D4, E4, G4, B4, C5, D5, E5
    decay: 5.2,
    attackSec: 0.038,     // Soft felt upright hammer
    lpCutoffHz: 2150,     // Mellow acoustic piano warmth
    reverbMix: 0.44       // Cathedral hall reverb
  },
  bowls: {
    name: 'Tibetan Bowls',
    lowNotes: [216.00, 256.00, 288.00, 324.00],
    highNotes: [384.00, 432.00, 512.00, 576.00],
    harmRatio: 2.004,
    thirdRatio: 2.996,
    detuneHz: 0.85,
    attackSec: 0.24,
    decay: 6.2,
    subMix: 0.32,
    harmMix: 0.16,
    thirdMix: 0.05,
    lpCutoffHz: 2100,
    reverbMix: 0.38
  },
  chimes: {
    name: 'Golden Chimes',
    lowNotes: [261.63, 293.66, 329.63, 392.00],
    highNotes: [440.00, 493.88, 523.25, 587.33, 659.25, 783.99],
    harmRatio: 2.0,
    thirdRatio: 3.0,
    detuneHz: 0.65,
    attackSec: 0.095,
    decay: 4.8,
    subMix: 0.22,
    harmMix: 0.15,
    thirdMix: 0.04,
    lpCutoffHz: 2900,
    reverbMix: 0.36
  },
  harp: {
    name: 'Dawn Harp',
    lowNotes: [220.00, 261.63, 293.66, 329.63, 392.00],
    highNotes: [440.00, 523.25, 587.33, 659.25, 783.99],
    harmRatio: 2.0,
    thirdRatio: 1.498,
    detuneHz: 0.45,
    attackSec: 0.065,
    decay: 3.9,
    subMix: 0.28,
    harmMix: 0.18,
    thirdMix: 0.06,
    lpCutoffHz: 2400,
    reverbMix: 0.34
  },
  gong: {
    name: 'Zen Gong',
    lowNotes: [110.00, 130.81, 146.83, 164.81],
    highNotes: [196.00, 220.00, 261.63, 293.66],
    harmRatio: 1.502,
    thirdRatio: 2.003,
    detuneHz: 0.70,
    attackSec: 0.34,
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
var activeRingingSound = 'c418';
var swellUiInterval = null;
var alarmSwellTimer = null;
var alarmStartTimeMs = 0;
var isJukeboxPlaying = false;

var alarms = [
  { id: 1, time: '07:00', sound: 'c418', enabled: true, snoozeUntil: null, lastTriggeredKey: null }
];

try {
  const savedAlarmsRaw = localStorage.getItem(STORAGE_KEYS.ALARMS);
  if (savedAlarmsRaw) {
    const parsed = JSON.parse(savedAlarmsRaw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      alarms = parsed;
    }
  }
} catch (e) {}

// Ensure C418 option is injected into the sound selector
function ensureC418InSoundSelect() {
  if (!alarmSoundSelect) return;
  if (!alarmSoundSelect.querySelector('option[value="c418"]')) {
    const opt = document.createElement('option');
    opt.value = 'c418';
    opt.textContent = '🟩 C418 - Subwoofer Lullaby';
    alarmSoundSelect.prepend(opt);
  }
  // Inject dedicated Jukebox button next to Test buttons if missing
  if (testAlarmBtn && !document.getElementById('c418JukeboxBtn')) {
    const jBtn = document.createElement('button');
    jBtn.type = 'button';
    jBtn.id = 'c418JukeboxBtn';
    jBtn.className = 'mini-btn';
    jBtn.textContent = '💿 Jukebox';
    jBtn.title = 'Play C418 Subwoofer Lullaby over the rain';
    jBtn.addEventListener('click', toggleC418Jukebox);
    testAlarmBtn.parentNode.appendChild(jBtn);
  }
}

ensureC418InSoundSelect();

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

    const soundLabel = ALARM_SOUND_PROFILES[a.sound]?.name || 'C418';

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
    const snd = (alarmSoundSelect && alarmSoundSelect.value) || 'c418';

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

// =========================================================================
// PROCEDURAL C418 "SUBWOOFER LULLABY" & ACOUSTIC HARMONIC LOOP SYNTHESIZER
// =========================================================================
function buildAlarmLoopWavBlob(profile) {
  const sr = SAMPLE_RATE;
  const dur = 16.0;
  const numSamples = Math.floor(sr * dur);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const isC418 = Boolean(profile.isC418);
  const events = [];

  if (isC418) {
    // --- C418 "SUBWOOFER LULLABY" SCORE: WARM BASS + HEARTBEAT OSTINATO + NOSTALGIC MELODY ---
    // Key Frequencies
    const G2 = 98.00, C3 = 130.81, E3 = 164.81, G3 = 196.00, B3 = 246.94;
    const C4 = 261.63, E4 = 329.63, G4 = 392.00, B4 = 493.88;
    const C5 = 523.25, D5 = 587.33, E5 = 659.25;

    // 1. Deep "Subwoofer" Sustained Bass Roots (Rich low-end warmth)
    events.push(
      { sec: 0.15, freq: C3, subFreq: G2, vel: 0.92, pan: -0.15, dur: 7.2 },
      { sec: 7.80, freq: C3, subFreq: G2, vel: 0.88, pan:  0.15, dur: 7.8 }
    );

    // 2. Pulse Ostinato: C4 -> B3 -> G3 -> B3 (Repeated gentle heartbeat)
    const ostinato = [
      { beat: 0.20, f: C4 }, { beat: 0.95, f: B3 }, { beat: 1.70, f: G3 }, { beat: 2.45, f: B3 },
      { beat: 3.20, f: C4 }, { beat: 3.95, f: B3 }, { beat: 4.70, f: G3 }, { beat: 5.45, f: B3 },
      { beat: 6.20, f: C4 }, { beat: 6.95, f: B3 }, { beat: 7.70, f: G3 }, { beat: 8.45, f: B3 },
      { beat: 9.20, f: C4 }, { beat: 9.95, f: B3 }, { beat: 10.70, f: G3 }, { beat: 11.45, f: B3 },
      { beat: 12.20, f: C4 }, { beat: 12.95, f: B3 }, { beat: 13.70, f: G3 }, { beat: 14.45, f: B3 }
    ];
    ostinato.forEach((o, idx) => {
      events.push({
        sec: o.beat,
        freq: o.f,
        subFreq: o.f * 0.5,
        vel: 0.44 + (idx % 2 === 0 ? 0.08 : 0),
        pan: idx % 2 === 0 ? -0.28 : 0.28,
        dur: 1.8
      });
    });

    // 3. The Iconic Subwoofer Lullaby High Melody
    const c418Melody = [
      { sec: 2.80, f: C5, vel: 0.95, pan:  0.22, dur: 3.8 },
      { sec: 4.10, f: D5, vel: 0.88, pan: -0.18, dur: 2.4 },
      { sec: 4.85, f: D5, vel: 0.84, pan: -0.15, dur: 2.2 },
      { sec: 5.60, f: E5, vel: 0.98, pan:  0.30, dur: 3.5 },
      { sec: 6.35, f: E5, vel: 0.92, pan:  0.25, dur: 3.2 },
      { sec: 7.10, f: D5, vel: 0.86, pan: -0.20, dur: 2.4 },
      { sec: 7.85, f: D5, vel: 0.82, pan: -0.18, dur: 2.2 },
      { sec: 8.60, f: B4, vel: 0.88, pan:  0.15, dur: 2.8 },
      { sec: 9.35, f: C5, vel: 0.94, pan: -0.25, dur: 3.6 },
      { sec: 10.15, f: B4, vel: 0.85, pan:  0.18, dur: 2.2 },
      { sec: 10.90, f: G4, vel: 0.89, pan: -0.15, dur: 3.4 },
      { sec: 11.75, f: B4, vel: 0.84, pan:  0.22, dur: 2.4 },
      { sec: 12.65, f: E5, vel: 0.96, pan: -0.32, dur: 3.8 },
      { sec: 13.55, f: D5, vel: 0.88, pan:  0.25, dur: 3.2 },
      { sec: 14.45, f: C5, vel: 0.92, pan:  0.00, dur: 3.5 }
    ];
    c418Melody.forEach(m => events.push(m));
  } else {
    // Other profiles (Chimes, Bowls, Harp, Gong)
    const lowPool = profile.lowNotes || [261.63, 329.63];
    const highPool = profile.highNotes || [523.25, 659.25];
    const seq = [
      { sec: 0.25, f: lowPool[0], vel: 0.85, pan: -0.35 },
      { sec: 1.45, f: highPool[0], vel: 0.72, pan: 0.35 },
      { sec: 2.85, f: lowPool[2 % lowPool.length], vel: 0.80, pan: -0.20 },
      { sec: 4.50, f: highPool[2 % highPool.length], vel: 0.68, pan: 0.42 },
      { sec: 6.40, f: lowPool[1 % lowPool.length], vel: 0.88, pan: 0.15 },
      { sec: 7.75, f: highPool[1 % highPool.length], vel: 0.74, pan: -0.40 },
      { sec: 9.35, f: highPool[3 % highPool.length], vel: 0.64, pan: 0.25 },
      { sec: 11.20, f: lowPool[3 % lowPool.length], vel: 0.84, pan: -0.30 },
      { sec: 12.70, f: highPool[0], vel: 0.70, pan: 0.30 },
      { sec: 14.20, f: lowPool[0], vel: 0.76, pan: 0.00 }
    ];
    seq.forEach(s => events.push({
      sec: s.sec,
      freq: s.f,
      subFreq: s.f * 0.5,
      vel: s.vel,
      pan: s.pan,
      dur: (profile.decay || 4.2) * 1.5
    }));
  }

  const attackSec = profile.attackSec || 0.045;
  const decaySec = profile.decay || 4.8;
  const detuneHz = isC418 ? 0.48 : (profile.detuneHz || 0.65);

  events.forEach(ev => {
    const startIdx = Math.floor(ev.sec * sr);
    const freq = ev.freq;
    const subF = ev.subFreq || (freq * 0.5);
    const noteDurSec = Math.min(dur - 0.1, ev.dur || (decaySec * 1.5));
    const noteSamples = Math.floor(sr * noteDurSec);
    const fadeOutSamples = Math.floor(sr * 0.28);

    const gainL = Math.cos((ev.pan + 1) * Math.PI / 4) * ev.vel;
    const gainR = Math.sin((ev.pan + 1) * Math.PI / 4) * ev.vel;

    const p0 = Math.random() * Math.PI * 2;
    const p1 = Math.random() * Math.PI * 2;

    for (let i = 0; i < noteSamples; i++) {
      const cIdx = (startIdx + i) % numSamples;
      const t = i / sr;

      // S-curve felt hammer attack
      const attack = t < attackSec
        ? 0.5 * (1.0 - Math.cos(Math.PI * (t / attackSec)))
        : 1.0;

      let tailWindow = 1.0;
      if (i > noteSamples - fadeOutSamples) {
        const rem = (noteSamples - i) / fadeOutSamples;
        tailWindow = 0.5 * (1.0 - Math.cos(Math.PI * Math.max(0, rem)));
      }

      // Felt piano physics: soft fundamental + warm octave + subtle third harmonic
      const envMain = attack * Math.exp(-t / (decaySec * 0.46)) * tailWindow;
      const envSub = attack * Math.exp(-t / (decaySec * 0.62)) * tailWindow;
      const envHarm = attack * Math.exp(-t / (decaySec * 0.24)) * tailWindow;

      const fundL = Math.sin(2 * Math.PI * (freq - detuneHz * 0.5) * t + p0);
      const fundR = Math.sin(2 * Math.PI * (freq + detuneHz * 0.5) * t + p1);
      const sub = Math.sin(2 * Math.PI * subF * t);
      const harm = Math.sin(2 * Math.PI * (freq * 2.002) * t);

      // Warm vinyl/tape flutter
      const tapeFlutter = 1.0 + 0.02 * Math.sin(2 * Math.PI * 4.2 * t);

      const sigL = (fundL * 0.58 * envMain + sub * 0.34 * envSub + harm * 0.12 * envHarm) * tapeFlutter;
      const sigR = (fundR * 0.58 * envMain + sub * 0.34 * envSub + harm * 0.12 * envHarm) * tapeFlutter;

      chL[cIdx] += sigL * gainL;
      chR[cIdx] += sigR * gainR;
    }
  });

  // --- CIRCULAR SPATIAL CONCERT REVERB & WARM LOW-PASS ---
  const tap1 = Math.floor(sr * 0.125);
  const tap2 = Math.floor(sr * 0.280);
  const tap3 = Math.floor(sr * 0.440);
  const revMix = profile.reverbMix ?? 0.42;

  const cutoffHz = profile.lpCutoffHz || 2200;
  const lpAlpha = Math.min(0.72, (2 * Math.PI * cutoffHz) / (sr + 2 * Math.PI * cutoffHz));
  let revLpL = 0, revLpR = 0;
  let masterLpL = 0, masterLpR = 0;

  const warmup = Math.floor(sr * 1.5);
  for (let pass = 0; pass < numSamples + warmup; pass++) {
    const i = pass % numSamples;
    const i1 = (i - tap1 + numSamples) % numSamples;
    const i2 = (i - tap2 + numSamples) % numSamples;
    const i3 = (i - tap3 + numSamples) % numSamples;

    const echoL = chR[i1] * 0.45 + chL[i2] * 0.30 + chR[i3] * 0.20;
    const echoR = chL[i1] * 0.45 + chR[i2] * 0.30 + chL[i3] * 0.20;

    revLpL += 0.24 * (echoL - revLpL);
    revLpR += 0.24 * (echoR - revLpR);

    if (pass >= warmup) {
      const mixL = chL[i] + revLpL * revMix;
      const mixR = chR[i] + revLpR * revMix;

      masterLpL += lpAlpha * (mixL - masterLpL);
      masterLpR += lpAlpha * (mixR - masterLpR);

      chL[i] = masterLpL;
      chR[i] = masterLpR;
    }
  }

  // WAV Encoding
  const blockAlign = 4;
  const singleSize = numSamples * blockAlign;
  const repeat = 9;
  const totalSize = singleSize * repeat;
  const header = new ArrayBuffer(44);
  const view = new DataView(header);

  function writeStr(o, s) { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); }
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
    const sL = Math.tanh(chL[i] * 1.12) * 0.90;
    const sR = Math.tanh(chR[i] * 1.12) * 0.90;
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
  return Math.min(1.0, Math.max(0.02, Math.pow(linearProg, 1.65)));
}

function primeAlarmPlayerForLockScreen() {
  const selectedSound = (alarmSoundSelect && alarmSoundSelect.value) || 'c418';
  const defaultProfile = ALARM_SOUND_PROFILES[selectedSound] || ALARM_SOUND_PROFILES.c418;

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
  const profile = ALARM_SOUND_PROFILES[soundKey] || ALARM_SOUND_PROFILES.c418;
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

// Dedicated Ambient C418 Jukebox Disc Player
function toggleC418Jukebox() {
  triggerHaptic([45]);
  const jBtn = document.getElementById('c418JukeboxBtn');
  if (isJukeboxPlaying) {
    isJukeboxPlaying = false;
    stopHardwareAlarmLoop();
    if (jBtn) {
      jBtn.classList.remove('active-max');
      jBtn.textContent = '💿 Jukebox';
    }
    if (rainPlayer && isPlaying) {
      rainPlayer.volume = getTargetRainVolume();
    }
  } else {
    if (isAlarmRinging) stopRingingChimes();
    isJukeboxPlaying = true;
    if (jBtn) {
      jBtn.classList.add('active-max');
      jBtn.textContent = '⏹ Stop C418';
    }
    // Start calm, pleasant C418 background music loop at 70% volume
    startHardwareAlarmLoop('c418', 0);
    setTimeout(() => {
      if (alarmPlayer) alarmPlayer.volume = 0.65;
    }, 400);
    if (!isPlaying && powerBtn) powerBtn.click();
  }
}

function stopMaxVolPreview() {
  isMaxVolPreview = false;
  clearTimeout(maxVolTimeout);
  if (testMaxVolBtn) {
    testMaxVolBtn.classList.remove('active-max');
    testMaxVolBtn.textContent = '🔊 Max Vol';
  }
  if (!isAlarmRinging && !isJukeboxPlaying) {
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
    if (isJukeboxPlaying) toggleC418Jukebox();

    isMaxVolPreview = true;
    testMaxVolBtn.classList.add('active-max');
    testMaxVolBtn.textContent = '⏹ Stop Max';

    const snd = (alarmSoundSelect && alarmSoundSelect.value) || 'c418';
    startHardwareAlarmLoop(snd, 0);

    maxVolTimeout = setTimeout(() => {
      if (isMaxVolPreview) stopMaxVolPreview();
    }, 8000);
  });
}

function startGentleAlarm(alarmId = null, soundKey = null) {
  if (isAlarmRinging) return;
  if (isMaxVolPreview) stopMaxVolPreview();
  if (isJukeboxPlaying) toggleC418Jukebox();
  if (typeof requestWakeLock === 'function') requestWakeLock(false);

  triggerHaptic([120, 60, 120]);
  isAlarmRinging = true;
  activeRingingAlarmId = alarmId;
  activeRingingSound = soundKey || (alarmSoundSelect && alarmSoundSelect.value) || 'c418';
  alarmStartTimeMs = Date.now();

  if (fullscreenOverlay) fullscreenOverlay.classList.add('active');
  startHardwareAlarmLoop(activeRingingSound, SWELL_DURATION_SECONDS);
  ensureRainPlaying();

  const soundObj = ALARM_SOUND_PROFILES[activeRingingSound] || ALARM_SOUND_PROFILES.c418;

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
    startGentleAlarm(alarms[0]?.id || null, alarmSoundSelect ? alarmSoundSelect.value : 'c418');
  });
}
