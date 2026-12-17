// =========================================================================
// GENTLE NIGHT RAIN - 4-HOUR CIRCULAR CONTINUOUS WAV & SMART ALARM ENGINE
// =========================================================================

// --- 0. PURGE OLD SERVICE WORKER CACHES IMMEDIATELY ---
// Ensures old 10-second loop versions cached in 'night-rain-v1' are wiped
if ('caches' in window) {
  caches.keys().then(keys => {
    keys.forEach(k => {
      if (k !== 'night-rain-v4-4hr') caches.delete(k);
    });
  }).catch(() => {});
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(regs => {
    regs.forEach(r => r.update());
  }).catch(() => {});
}

// --- 1. HARDWARE AUDIO PLAYERS ---
let playerA = document.getElementById('rainPlayerA') || document.getElementById('rainPlayer') || document.getElementById('silentAudioAnchor');
let playerB = document.getElementById('rainPlayerB');
let alarmPlayer = document.getElementById('alarmPlayer');

if (!playerA) {
  playerA = document.createElement('audio');
  playerA.id = 'rainPlayerA';
  document.body.appendChild(playerA);
}
if (!playerB) {
  playerB = document.createElement('audio');
  playerB.id = 'rainPlayerB';
  document.body.appendChild(playerB);
}
if (!alarmPlayer) {
  alarmPlayer = document.createElement('audio');
  alarmPlayer.id = 'alarmPlayer';
  document.body.appendChild(alarmPlayer);
}

[playerA, playerB, alarmPlayer].forEach(el => {
  el.playsInline = true;
  el.preload = 'auto';
  el.style.display = 'none';
  el.loop = true;
});

let activePlayer = playerA;
let inactivePlayer = playerB;
let currentRainBlobUrl = null;
let currentAlarmBlobUrl = null;

// 16,000 Hz Stereo 16-bit:
// Base circular block = 60 seconds (3.84 MB RAM, zero seam via circular modulo DSP)
// Chained 240 times = 4 FULL HOURS (14,400 seconds / ~921 MB virtual stream, safely inside mobile limits)
const SAMPLE_RATE = 16000;
const BLOCK_SECONDS = 60.0; // 60-second circularly-wrapped base block
const TOTAL_HOURS = 4;      // 4 hours continuous stream before hardware loop
const CHAIN_COUNT = Math.floor((TOTAL_HOURS * 3600) / BLOCK_SECONDS); // 240 blocks = 4 hours

// --- 2. 4-HOUR CIRCULARLY-WRAPPED WAV STREAM GENERATOR ---
function buildFourHourCircularRainWavBlob(params) {
  const sr = SAMPLE_RATE;
  const numSamples = Math.floor(sr * BLOCK_SECONDS);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const bedNorm = params.bed / 100;
  const toneHz = params.tone;
  const foliageNorm = params.isNone ? 0 : (params.foliage / 100);
  const distNorm = params.distance / 100;
  const depthNorm = params.depth / 100;
  const distAtten = 1.0 - (distNorm * 0.45);

  // 1. CONTINUOUS RAIN WASH + DEPTH (With 2-Second Circular Filter State Warmup)
  // Running the filter for (numSamples + warmup) and writing modulo numSamples
  // guarantees that sample[numSamples - 1] flows into sample[0] with ZERO seam!
  const warmupSamples = sr * 2;
  let b0L = 0, b1L = 0, b2L = 0, b3L = 0, lpL = 0, hpL = 0, depthLpL = 0;
  let b0R = 0, b1R = 0, b2R = 0, b3R = 0, lpR = 0, hpR = 0, depthLpR = 0;

  const toneAlpha = Math.min(0.88, Math.max(0.08, (2 * Math.PI * toneHz) / (sr + 2 * Math.PI * toneHz)));
  const hpAlpha = Math.min(0.5, Math.max(0.02, (2 * Math.PI * params.bedHighpassFreq) / (sr + 2 * Math.PI * params.bedHighpassFreq)));
  const depthAlpha = Math.min(0.5, Math.max(0.02, (2 * Math.PI * params.depthFreq) / (sr + 2 * Math.PI * params.depthFreq)));

  const washGain = bedNorm * 0.045;
  const depthGain = depthNorm * 0.055;

  for (let i = 0; i < numSamples + warmupSamples; i++) {
    const wL = Math.random() * 2 - 1;
    const wR = Math.random() * 2 - 1;

    b0L = 0.99886 * b0L + wL * 0.0555179;
    b1L = 0.99332 * b1L + wL * 0.0750759;
    b2L = 0.96900 * b2L + wL * 0.1538520;
    b3L = 0.86650 * b3L + wL * 0.3104856;
    const pinkL = b0L + b1L + b2L + b3L + wL * 0.45;

    hpL = hpL + hpAlpha * (pinkL - hpL);
    const highpassedL = pinkL - hpL;
    lpL = lpL + toneAlpha * (highpassedL - lpL);
    depthLpL = depthLpL + depthAlpha * (pinkL - depthLpL);

    const outL = (lpL * washGain) + (depthLpL * depthGain);

    b0R = 0.99886 * b0R + wR * 0.0555179;
    b1R = 0.99332 * b1R + wR * 0.0750759;
    b2R = 0.96900 * b2R + wR * 0.1538520;
    b3R = 0.86650 * b3R + wR * 0.3104856;
    const pinkR = b0R + b1R + b2R + b3R + wR * 0.45;

    hpR = hpR + hpAlpha * (pinkR - hpR);
    const highpassedR = pinkR - hpR;
    lpR = lpR + toneAlpha * (highpassedR - lpR);
    depthLpR = depthLpR + depthAlpha * (pinkR - depthLpR);

    const outR = (lpR * washGain) + (depthLpR * depthGain);

    if (i >= warmupSamples) {
      const idx = i - warmupSamples;
      chL[idx] = outL;
      chR[idx] = outR;
    }
  }

  // Smoothly crossfade the final 1.5s of the continuous wash with the warmup tail
  // so the pink noise waveform itself has 0.0000 step discontinuity at index 0
  for (let i = 0; i < warmupSamples; i++) {
    const wL = Math.random() * 2 - 1;
    const wR = Math.random() * 2 - 1;

    b0L = 0.99886 * b0L + wL * 0.0555179;
    b1L = 0.99332 * b1L + wL * 0.0750759;
    b2L = 0.96900 * b2L + wL * 0.1538520;
    b3L = 0.86650 * b3L + wL * 0.3104856;
    const pinkL = b0L + b1L + b2L + b3L + wL * 0.45;
    hpL = hpL + hpAlpha * (pinkL - hpL);
    lpL = lpL + toneAlpha * ((pinkL - hpL) - lpL);
    depthLpL = depthLpL + depthAlpha * (pinkL - depthLpL);
    const tailL = (lpL * washGain) + (depthLpL * depthGain);

    b0R = 0.99886 * b0R + wR * 0.0555179;
    b1R = 0.99332 * b1R + wR * 0.0750759;
    b2R = 0.96900 * b2R + wR * 0.1538520;
    b3R = 0.86650 * b3R + wR * 0.3104856;
    const pinkR = b0R + b1R + b2R + b3R + wR * 0.45;
    hpR = hpR + hpAlpha * (pinkR - hpR);
    lpR = lpR + toneAlpha * ((pinkR - hpR) - lpR);
    depthLpR = depthLpR + depthAlpha * (pinkR - depthLpR);
    const tailR = (lpR * washGain) + (depthLpR * depthGain);

    const theta = (i / warmupSamples) * (Math.PI / 2);
    const fadeIn = Math.sin(theta);
    const fadeOut = Math.cos(theta);

    chL[i] = (chL[i] * fadeIn) + (tailL * fadeOut);
    chR[i] = (chR[i] * fadeIn) + (tailR * fadeOut);
  }

  // Helper: Circularly-wrapped modal strike (wraps around numSamples boundary seamlessly!)
  const airDamp = 1.0 - (distNorm * 0.38);
  function addCircularModalStrike(startIdx, startFreq, endFreq, decaySec, amp, gainL, gainR) {
    const samples = Math.floor(sr * decaySec * 2.5);
    const f0 = startFreq * airDamp;
    const f1 = endFreq * airDamp;
    let phase = 0;

    for (let i = 0; i < samples; i++) {
      const idx = (startIdx + i) % numSamples; // Circular wrap = zero boundary cutoff!
      const t = i / sr;
      const prog = Math.min(1.0, t / decaySec);
      const currFreq = f0 + (f1 - f0) * Math.pow(prog, 0.6);
      phase += (2 * Math.PI * currFreq) / sr;
      const attack = Math.min(1.0, t / 0.002);
      const env = attack * Math.exp(-t / (decaySec * 0.42));
      const s = Math.sin(phase) * amp * env;
      chL[idx] += s * gainL;
      chR[idx] += s * gainR;
    }
  }

  // 2. CIRCULAR MICRO-DROPLET PATTER & PHYSICAL SURFACE IMPACTS
  if (!params.isNone && foliageNorm > 0.01) {
    // Soft background patter grains across the 60s block
    const numPatterGrains = Math.floor(9500 * foliageNorm);
    for (let n = 0; n < numPatterGrains; n++) {
      const startIdx = Math.floor(Math.random() * numSamples);
      const len = Math.floor(sr * (0.004 + Math.random() * 0.006));
      const pan = Math.random();
      const amp = (0.006 + Math.random() * 0.013) * foliageNorm * distAtten;
      const startFreq = (680 + Math.random() * 1150) * airDamp;
      const endFreq = startFreq * 0.55;
      let phase = 0;

      for (let j = 0; j < len; j++) {
        const idx = (startIdx + j) % numSamples;
        const prog = j / len;
        const env = Math.sin(prog * Math.PI) * Math.exp(-prog * 3.0);
        const currFreq = startFreq + (endFreq - startFreq) * prog;
        phase += (2 * Math.PI * currFreq) / sr;
        const s = Math.sin(phase) * amp * env;
        chL[idx] += s * (1 - pan * 0.75);
        chR[idx] += s * (0.25 + pan * 0.75);
      }
    }

    // Location-Specific Surface Physics (Scaled for 60s block)
    const activeList = Array.from(params.surfaces);
    const countScale = activeList.length > 1 ? (1 / Math.sqrt(activeList.length)) : 1.0;
    const baseSurfaceGain = foliageNorm * distAtten * countScale;

    activeList.forEach(surfKey => {
      if (surfKey === 'foliage') {
        const hits = Math.floor(1450 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.80;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + Math.random() * 0.65) * baseSurfaceGain;

          const baseLeaf = 580 + Math.random() * 440;
          addCircularModalStrike(startIdx, baseLeaf, baseLeaf * 0.42, 0.026, 0.048 * vel, gainL, gainR);

          if (Math.random() < 0.68) {
            const dropStart = (startIdx + Math.floor(sr * 0.003)) % numSamples;
            const fStart = 490 + Math.random() * 360;
            addCircularModalStrike(dropStart, fStart, fStart * 1.35, 0.032, 0.034 * vel, gainL, gainR);
          }
        }
      } else if (surfKey === 'puddle') {
        const hits = Math.floor(1100 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.75;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.4 + Math.random() * 0.6) * baseSurfaceGain;

          const entryFreq = 400 + Math.random() * 260;
          addCircularModalStrike(startIdx, entryFreq, entryFreq * 0.5, 0.015, 0.034 * vel, gainL, gainR);

          const bubbleStart = (startIdx + Math.floor(sr * 0.0035)) % numSamples;
          const startFreq = 300 + Math.random() * 350;
          const endFreq = startFreq * (1.48 + Math.random() * 0.42);
          addCircularModalStrike(bubbleStart, startFreq, endFreq, 0.038, 0.052 * vel, gainL, gainR);
        }
      } else if (surfKey === 'glass') {
        const hits = Math.floor(1600 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.65;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (Math.pow(Math.random(), 1.4) * 0.85 + 0.15) * baseSurfaceGain;

          const glassFreq = 1750 + Math.random() * 1150;
          addCircularModalStrike(startIdx, glassFreq, glassFreq * 0.62, 0.012, 0.044 * vel, gainL, gainR);

          const frameFreq = 560 + Math.random() * 300;
          addCircularModalStrike(startIdx, frameFreq, frameFreq * 0.55, 0.018, 0.036 * vel, gainL, gainR);
        }
      } else if (surfKey === 'tin') {
        const hits = Math.floor(1350 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.72;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (Math.pow(Math.random(), 1.3) * 0.8 + 0.2) * baseSurfaceGain;

          const baseMetalFreq = (500 + Math.random() * 420) * airDamp;
          const f1 = baseMetalFreq;
          const f2 = baseMetalFreq * 1.47;
          const f3 = baseMetalFreq * 2.11;
          const metalSamples = Math.floor(sr * 0.068);

          for (let i = 0; i < metalSamples; i++) {
            const idx = (startIdx + i) % numSamples;
            const t = i / sr;
            const attack = Math.min(1.0, t / 0.0015);
            const env1 = attack * Math.exp(-t / 0.022);
            const env2 = attack * Math.exp(-t / 0.014);
            const env3 = attack * Math.exp(-t / 0.009);

            const metalWave = (
              Math.sin(2 * Math.PI * f1 * t) * 0.55 * env1 +
              Math.sin(2 * Math.PI * f2 * t) * 0.30 * env2 +
              Math.sin(2 * Math.PI * f3 * t) * 0.15 * env3
            ) * 0.055 * vel;

            chL[idx] += metalWave * gainL;
            chR[idx] += metalWave * gainR;
          }
        }
      } else if (surfKey === 'stone') {
        const hits = Math.floor(1450 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.70;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + Math.random() * 0.65) * baseSurfaceGain;

          const stoneFreq = 650 + Math.random() * 420;
          addCircularModalStrike(startIdx, stoneFreq, stoneFreq * 0.45, 0.015, 0.048 * vel, gainL, gainR);

          const wetFreq = 1280 + Math.random() * 680;
          addCircularModalStrike(startIdx, wetFreq, wetFreq * 0.65, 0.010, 0.030 * vel, gainL, gainR);
        }
      } else if (surfKey === 'shingles') {
        const hits = Math.floor(1750 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.85;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + Math.random() * 0.65) * baseSurfaceGain;

          const shingleFreq = 740 + Math.random() * 480;
          addCircularModalStrike(startIdx, shingleFreq, shingleFreq * 0.48, 0.020, 0.044 * vel, gainL, gainR);

          const rafterFreq = 180 + Math.random() * 130;
          addCircularModalStrike(startIdx, rafterFreq, rafterFreq * 0.62, 0.038, 0.058 * vel, gainL, gainR);
        }
      }
    });
  }

  // 3. ENCODE 60-SECOND SEAMLESS PCM BLOCK & CHAIN 240 TIMES INTO A 4-HOUR WAV BLOB
  const numChannels = 2;
  const blockAlign = numChannels * 2;
  const singleChunkByteSize = numSamples * blockAlign;
  const totalDataByteSize = singleChunkByteSize * CHAIN_COUNT;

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
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.tanh(chL[i]);
    const sR = Math.tanh(chR[i]);
    pcmView.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true);
    offset += 2;
    pcmView.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true);
    offset += 2;
  }

  const pcmBlob = new Blob([pcmBuffer]);
  const parts = [headerBuffer];
  for (let r = 0; r < CHAIN_COUNT; r++) {
    parts.push(pcmBlob);
  }

  return new Blob(parts, { type: 'audio/wav' });
}

// --- 3. SMOOTH TRACK TRANSITION & MEDIASESSION ---
function getTargetRainVolume() {
  const baseVol = Math.max(0.01, Math.min(1.0, masterSlider.value / 100));
  if (isMaxVolPreview) return Math.max(0.01, baseVol * 0.12);
  if (isAlarmRinging) {
    const duck = Math.max(0.12, 1.0 - getAlarmSwellProgress() * 0.88);
    return Math.max(0.01, baseVol * duck);
  }
  return baseVol;
}

let activeCrossfadeInterval = null;

function swapToNewTrackSmoothly(newBlobUrl) {
  if (!isPlaying) {
    activePlayer.src = newBlobUrl;
    return;
  }

  if (activeCrossfadeInterval) {
    clearInterval(activeCrossfadeInterval);
    activeCrossfadeInterval = null;
  }

  const outgoing = activePlayer;
  const incoming = inactivePlayer;

  incoming.src = newBlobUrl;
  incoming.volume = 0.001;

  incoming.play().then(() => {
    const startMs = Date.now();
    const fadeMs = 800;

    activeCrossfadeInterval = setInterval(() => {
      if (!isPlaying) {
        clearInterval(activeCrossfadeInterval);
        activeCrossfadeInterval = null;
        outgoing.pause();
        incoming.pause();
        return;
      }

      const prog = Math.min(1.0, (Date.now() - startMs) / fadeMs);
      const targetVol = getTargetRainVolume();

      outgoing.volume = Math.max(0.001, targetVol * Math.cos(prog * (Math.PI / 2)));
      incoming.volume = Math.max(0.001, targetVol * Math.sin(prog * (Math.PI / 2)));

      if (prog >= 1.0) {
        clearInterval(activeCrossfadeInterval);
        activeCrossfadeInterval = null;
        outgoing.pause();
        activePlayer = incoming;
        inactivePlayer = outgoing;
        activePlayer.volume = targetVol;
      }
    }, 35);
  }).catch(() => {
    activePlayer.src = newBlobUrl;
    activePlayer.volume = getTargetRainVolume();
    activePlayer.play().catch(() => {});
  });
}

[playerA, playerB].forEach(p => {
  p.addEventListener('timeupdate', () => {
    updateClockAndCheckAlarms();
  });
});

function setupMediaSession() {
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'Gentle Night Rain (4-Hour Stream)',
      artist: 'Spatial Rain & Smart Alarm',
      album: 'Ambient Sleep Space'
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

function startBackgroundWorkerClock() {
  try {
    const workerCode = `setInterval(() => postMessage('tick'), 1000);`;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    worker.onmessage = () => updateClockAndCheckAlarms();
  } catch (e) {}
}

// --- 4. MOBILE WAKE LOCK & HAPTICS ---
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
  if (isPlaying && activePlayer && activePlayer.paused) {
    activePlayer.play().catch(() => {});
  }
  updateClockAndCheckAlarms();
});

function triggerHaptic(pattern = [60]) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

// --- 5. MULTI-SOUND ALARM DEFINITIONS ---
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

// --- 6. MULTI-ALARM MANAGER & CLOCK ---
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
// --- 7. ACCURATE PHYSICAL SURFACE & LOCATION DEFINITIONS ---
// =========================================================================
let isPlaying = false;
let isDimmed = false;

let currentLocation = 'night';
let activeSurfaces = new Set(['none']);
let isNaturalCycle = false;
let weatherCycleTimer = null;
let currentPhaseIndex = 1;

const SURFACES = {
  none: {
    id: 'none',
    label: '🌌 Open Night Air',
    hint: 'No Close Surface (Pure Atmospheric Wash)',
    patterBoost: 0.0
  },
  foliage: {
    id: 'foliage',
    label: '🌿 Wet Foliage',
    hint: 'Soft Broadleaf Drips & Canopy Taps',
    patterBoost: 0.85
  },
  puddle: {
    id: 'puddle',
    label: '🌊 Forest Puddle',
    hint: 'Liquid Water Cavity Plops & Ripples',
    patterBoost: 0.75
  },
  glass: {
    id: 'glass',
    label: '🪟 Window Glass',
    hint: 'Soft Damped Pane Ticks (Cozy Room Interior)',
    patterBoost: 0.90
  },
  tin: {
    id: 'tin',
    label: '🥫 Roof Tin',
    hint: 'Resonant Corrugated Metal Overhang Drops',
    patterBoost: 1.05
  },
  stone: {
    id: 'stone',
    label: '🪨 Stone Slab',
    hint: 'Damped Wet Ledge Stone Drops',
    patterBoost: 0.95
  },
  shingles: {
    id: 'shingles',
    label: '🪨 Shingles',
    hint: 'Warm Overhead Slate Shingle & Rafter Thuds',
    patterBoost: 1.00
  }
};

const LOCATIONS = {
  night: {
    name: 'Gentle Night',
    allowedSurfaces: ['none'],
    defaultSurfaces: ['none'],
    multiSelect: false,
    bed: 80, tone: 1050, foliage: 0, distance: 75, depth: 52,
    patterFreq: 1000, depthFreq: 240, bedHighpassFreq: 210
  },
  canopy: {
    name: 'Forest Canopy',
    allowedSurfaces: ['foliage', 'puddle'],
    defaultSurfaces: ['foliage'],
    multiSelect: true,
    bed: 68, tone: 1150, foliage: 78, distance: 55, depth: 48,
    patterFreq: 1100, depthFreq: 260, bedHighpassFreq: 220
  },
  window: {
    name: 'Window Side',
    allowedSurfaces: ['glass', 'tin', 'stone'],
    defaultSurfaces: ['glass'],
    multiSelect: true,
    bed: 60, tone: 820, foliage: 76, distance: 40, depth: 38,
    patterFreq: 1450, depthFreq: 210, bedHighpassFreq: 180
  },
  roof: {
    name: 'Cozy Roof',
    allowedSurfaces: ['shingles', 'tin'],
    defaultSurfaces: ['shingles'],
    multiSelect: false,
    bed: 74, tone: 860, foliage: 76, distance: 50, depth: 62,
    patterFreq: 950, depthFreq: 185, bedHighpassFreq: 160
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
        if (k === 'glass') return 'Window Glass';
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
      else if (surfKey === 'shingles') btn.textContent = '🪨 Shingles';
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

// =========================================================================
// --- 8. PARAMETER UPDATER -> 4-HOUR CIRCULAR STREAM BUILDER ---
// =========================================================================

let renderDebounceTimer = null;

function updateParameters() {
  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;
  document.getElementById('val-master').textContent = `${masterSlider.value}%`;
  document.getElementById('val-bed').textContent = `${bedSlider.value}%`;
  document.getElementById('val-tone').textContent = `${toneSlider.value} Hz`;
  document.getElementById('val-foliage').textContent = isNone ? 'OFF' : `${foliageSlider.value}%`;
  document.getElementById('val-distance').textContent = `${distanceSlider.value}%`;
  document.getElementById('val-depth').textContent = `${depthSlider.value}%`;

  if (activePlayer) {
    activePlayer.volume = getTargetRainVolume();
  }

  // Wait 320ms after slider movement stops so dragging never interrupts playback
  clearTimeout(renderDebounceTimer);
  renderDebounceTimer = setTimeout(() => {
    const loc = LOCATIONS[currentLocation];
    const fourHourWavBlob = buildFourHourCircularRainWavBlob({
      bed: Number(bedSlider.value),
      tone: Number(toneSlider.value),
      foliage: Number(foliageSlider.value),
      distance: Number(distanceSlider.value),
      depth: Number(depthSlider.value),
      isNone: isNone,
      surfaces: activeSurfaces,
      bedHighpassFreq: loc.bedHighpassFreq,
      depthFreq: loc.depthFreq
    });

    const newUrl = URL.createObjectURL(fourHourWavBlob);
    const oldUrl = currentRainBlobUrl;
    currentRainBlobUrl = newUrl;

    swapToNewTrackSmoothly(newUrl);

    if (oldUrl) {
      setTimeout(() => URL.revokeObjectURL(oldUrl), 5000);
    }
  }, 320);
}

// =========================================================================
// --- 9. HARDWARE-SAFE ALARM SWELL & DUCKING ---
// =========================================================================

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
      const attack = Math.min(1.0, t / 0.08);
      const envMain = attack * Math.exp(-t / (profile.decay * 0.32));
      const envHarm = attack * Math.exp(-t / (profile.decay * 0.16));

      const mainWave = Math.sin(2 * Math.PI * freq * t);
      const harmWave = Math.sin(2 * Math.PI * harmFreq * t);
      const sample = (mainWave * 0.24 * envMain) + (harmWave * 0.06 * envHarm);

      chL[cIdx] += sample * gainL;
      chR[cIdx] += sample * gainR;
    }
  });

  const blockAlign = 4;
  const singleSize = numSamples * blockAlign;
  const repeat = 120; // ~28 minutes continuous alarm stream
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
    const sL = Math.tanh(chL[i]);
    const sR = Math.tanh(chR[i]);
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
  return Math.min(1.0, Math.max(0.01, elapsedSec / SWELL_DURATION_SECONDS));
}

function startHardwareAlarmLoop(soundKey, swellSeconds) {
  const profile = ALARM_SOUND_PROFILES[soundKey] || ALARM_SOUND_PROFILES.chimes;
  const wavBlob = buildAlarmLoopWavBlob(profile);
  const url = URL.createObjectURL(wavBlob);

  if (currentAlarmBlobUrl) URL.revokeObjectURL(currentAlarmBlobUrl);
  currentAlarmBlobUrl = url;

  alarmPlayer.src = url;
  alarmPlayer.loop = true;

  clearInterval(alarmSwellTimer);

  if (swellSeconds > 0) {
    alarmPlayer.volume = 0.02;
    alarmPlayer.play().catch(() => {});

    const startMs = Date.now();
    alarmSwellTimer = setInterval(() => {
      const prog = Math.min(1.0, (Date.now() - startMs) / (swellSeconds * 1000));
      alarmPlayer.volume = Math.max(0.02, Math.min(1.0, prog));

      if (activePlayer) {
        activePlayer.volume = getTargetRainVolume();
      }

      if (prog >= 1.0) clearInterval(alarmSwellTimer);
    }, 250);
  } else {
    alarmPlayer.volume = 1.0;
    alarmPlayer.play().catch(() => {});
    if (activePlayer) {
      activePlayer.volume = getTargetRainVolume();
    }
  }
}

function stopHardwareAlarmLoop() {
  clearInterval(alarmSwellTimer);
  if (alarmPlayer) {
    alarmPlayer.pause();
    alarmPlayer.currentTime = 0;
  }
  if (activePlayer && isPlaying) {
    activePlayer.volume = getTargetRainVolume();
  }
}

function stopMaxVolPreview() {
  isMaxVolPreview = false;
  clearTimeout(maxVolTimeout);
  testMaxVolBtn.classList.remove('active-max');
  testMaxVolBtn.textContent = '🔊 Max Vol';

  if (!isAlarmRinging) {
    stopHardwareAlarmLoop();
  }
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
  startHardwareAlarmLoop(snd, 0);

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
  startHardwareAlarmLoop(activeRingingSound, SWELL_DURATION_SECONDS);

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

// --- 10. WEATHER SCENARIO MODIFIERS ---
const WEATHER_MODIFIERS = [
  { name: 'Passing Drizzle', bedScale: 0.65, toneScale: 0.85, dropScale: 0.70, depthScale: 0.75, duration: 45000 },
  { name: 'Steady Shower', bedScale: 1.00, toneScale: 1.00, dropScale: 1.00, depthScale: 1.00, duration: 60000 },
  { name: 'Heavy Cloudburst', bedScale: 1.18, toneScale: 1.12, dropScale: 1.25, depthScale: 1.20, duration: 50000 },
  { name: 'Clearing Drip', bedScale: 0.55, toneScale: 0.90, dropScale: 1.15, depthScale: 0.65, duration: 45000 }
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

  bedSlider.value = targetBed;
  toneSlider.value = targetTone;
  foliageSlider.value = targetDrop;
  depthSlider.value = targetDepth;
  updateParameters();

  const jitter = (Math.random() * 10000) - 5000;
  weatherCycleTimer = setTimeout(runWeatherCycle, mod.duration + jitter);
}

// --- 11. UI EVENT LISTENERS ---
powerBtn.addEventListener('click', () => {
  triggerHaptic([50]);
  if (isPlaying) {
    isPlaying = false;
    playerA.pause();
    playerB.pause();
    powerBtn.textContent = '▶ Start';
    powerBtn.classList.remove('active');
    releaseWakeLock();
    setupMediaSession();
  } else {
    isPlaying = true;
    powerBtn.textContent = '⏹ Pause';
    powerBtn.classList.add('active');
    requestWakeLock();

    if (currentRainBlobUrl && activePlayer.src !== currentRainBlobUrl) {
      activePlayer.src = currentRainBlobUrl;
    }
    activePlayer.volume = getTargetRainVolume();
    activePlayer.play().catch(() => {});

    inactivePlayer.volume = 0.001;
    if (currentRainBlobUrl) inactivePlayer.src = currentRainBlobUrl;
    inactivePlayer.play().then(() => {
      inactivePlayer.pause();
      inactivePlayer.currentTime = 0;
    }).catch(() => {});

    if (!currentRainBlobUrl) {
      updateParameters();
    }
    setupMediaSession();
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
      updateParameters();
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

// Master Volume updates hardware volume immediately without touching the audio stream
masterSlider.addEventListener('input', () => {
  document.getElementById('val-master').textContent = `${masterSlider.value}%`;
  if (activePlayer) {
    activePlayer.volume = getTargetRainVolume();
  }
});

[bedSlider, toneSlider, foliageSlider, distanceSlider, depthSlider].forEach(el => {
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
updateParameters();

// --- 12. CANVAS RAIN VISUALIZER ---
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

// --- 13. PWA SERVICE WORKER & ONE-TAP APP INSTALLER ---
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
// =========================================================================
// GENTLE NIGHT RAIN - 6-HOUR CONTINUOUS STREAMING WAV & SMART ALARM ENGINE
// =========================================================================

// --- 1. HARDWARE AUDIO PLAYERS (6-HOUR CONTINUOUS STREAM) ---
let playerA = document.getElementById('rainPlayerA') || document.getElementById('rainPlayer') || document.getElementById('silentAudioAnchor');
let playerB = document.getElementById('rainPlayerB');
let alarmPlayer = document.getElementById('alarmPlayer');

if (!playerA) {
  playerA = document.createElement('audio');
  playerA.id = 'rainPlayerA';
  document.body.appendChild(playerA);
}
if (!playerB) {
  playerB = document.createElement('audio');
  playerB.id = 'rainPlayerB';
  document.body.appendChild(playerB);
}
if (!alarmPlayer) {
  alarmPlayer = document.createElement('audio');
  alarmPlayer.id = 'alarmPlayer';
  document.body.appendChild(alarmPlayer);
}

[playerA, playerB, alarmPlayer].forEach(el => {
  el.playsInline = true;
  el.preload = 'auto';
  el.style.display = 'none';
  el.loop = true; // Native hardware loop fallback after 6 hours
});

let activePlayer = playerA;
let inactivePlayer = playerB;
let currentRainBlobUrl = null;
let currentAlarmBlobUrl = null;

// 22,050 Hz Stereo 16-bit allows 6 full hours (21,600s) to fit safely inside
// the 32-bit WAV header limit (~1.90 GB virtual size, only 1.76 MB actual RAM!)
const SAMPLE_RATE = 22050;
const CHUNK_DURATION = 20.0; // 20-second base block with sample-locked crossfade
const HOURS_TO_CHAIN = 6;    // 6-hour continuous track (1,080 chained references)
const REPEAT_BLOCKS = Math.floor((HOURS_TO_CHAIN * 3600) / CHUNK_DURATION); // 1080 blocks

// --- 2. 6-HOUR ZERO-RAM REFERENCE-CHAINED WAV BUILDER ---
// Converts a 20-second seamless AudioBuffer into a 6-hour continuous WAV file
// by chaining 1,080 pointer references to the same 1.76 MB PCM Uint8Array.
function createMultiHourWavBlob(audioBuffer, repeatCount = REPEAT_BLOCKS) {
  const numChannels = 2;
  const sampleRate = audioBuffer.sampleRate;
  const numSamples = audioBuffer.length;
  const blockAlign = numChannels * 2;
  const singleChunkByteSize = numSamples * blockAlign;
  const totalDataByteSize = singleChunkByteSize * repeatCount;

  // 1. Build 44-byte WAV Header for the full 6-hour stream
  const headerBuffer = new ArrayBuffer(44);
  const view = new DataView(headerBuffer);

  function writeStr(offset, str) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  }

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalDataByteSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalDataByteSize, true);

  // 2. Encode the single 20-second seamless PCM block with soft-knee limiting
  const pcmBuffer = new ArrayBuffer(singleChunkByteSize);
  const pcmView = new DataView(pcmBuffer);
  const chL = audioBuffer.getChannelData(0);
  const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : chL;

  let offset = 0;
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.tanh(chL[i]);
    const sR = Math.tanh(chR[i]);
    pcmView.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true);
    offset += 2;
    pcmView.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true);
    offset += 2;
  }

  // 3. Chain 1,080 references to the same PCM block (uses only 1.76 MB of RAM!)
  const pcmChunkBlob = new Blob([pcmBuffer]);
  const blobParts = [headerBuffer];
  for (let r = 0; r < repeatCount; r++) {
    blobParts.push(pcmChunkBlob);
  }

  return new Blob(blobParts, { type: 'audio/wav' });
}

// --- 3. SMOOTH SETTING CHANGE CROSSFADER & MEDIASESSION ---
function getTargetRainVolume() {
  const baseVol = Math.max(0.01, Math.min(1.0, masterSlider.value / 100));
  if (isMaxVolPreview) return Math.max(0.01, baseVol * 0.12);
  if (isAlarmRinging) {
    const duck = Math.max(0.12, 1.0 - getAlarmSwellProgress() * 0.88);
    return Math.max(0.01, baseVol * duck);
  }
  return baseVol;
}

let activeCrossfadeInterval = null;

// Only used when the user changes a slider or surface button while playing
function swapToNewTrackSmoothly(newBlobUrl) {
  if (!isPlaying) {
    activePlayer.src = newBlobUrl;
    return;
  }

  if (activeCrossfadeInterval) {
    clearInterval(activeCrossfadeInterval);
    activeCrossfadeInterval = null;
  }

  const outgoing = activePlayer;
  const incoming = inactivePlayer;

  incoming.src = newBlobUrl;
  incoming.volume = 0.001;

  incoming.play().then(() => {
    const startMs = Date.now();
    const fadeMs = 700;

    activeCrossfadeInterval = setInterval(() => {
      if (!isPlaying) {
        clearInterval(activeCrossfadeInterval);
        activeCrossfadeInterval = null;
        outgoing.pause();
        incoming.pause();
        return;
      }

      const prog = Math.min(1.0, (Date.now() - startMs) / fadeMs);
      const targetVol = getTargetRainVolume();

      outgoing.volume = Math.max(0.001, targetVol * Math.cos(prog * (Math.PI / 2)));
      incoming.volume = Math.max(0.001, targetVol * Math.sin(prog * (Math.PI / 2)));

      if (prog >= 1.0) {
        clearInterval(activeCrossfadeInterval);
        activeCrossfadeInterval = null;
        outgoing.pause();
        activePlayer = incoming;
        inactivePlayer = outgoing;
        activePlayer.volume = targetVol;
      }
    }, 35);
  }).catch(() => {
    // Fallback if browser blocks secondary element play
    activePlayer.src = newBlobUrl;
    activePlayer.volume = getTargetRainVolume();
    activePlayer.play().catch(() => {});
  });
}

[playerA, playerB].forEach(p => {
  p.addEventListener('timeupdate', () => {
    updateClockAndCheckAlarms();
  });
});

function setupMediaSession() {
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'Gentle Night Rain (6-Hour Continuous)',
      artist: 'Spatial Rain & Smart Alarm',
      album: 'Ambient Sleep Space'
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

function startBackgroundWorkerClock() {
  try {
    const workerCode = `setInterval(() => postMessage('tick'), 1000);`;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    worker.onmessage = () => updateClockAndCheckAlarms();
  } catch (e) {}
}

// --- 4. MOBILE WAKE LOCK & HAPTICS ---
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
  if (isPlaying && activePlayer && activePlayer.paused) {
    activePlayer.play().catch(() => {});
  }
  updateClockAndCheckAlarms();
});

function triggerHaptic(pattern = [60]) {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

// --- 5. MULTI-SOUND ALARM DEFINITIONS ---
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

// --- 6. MULTI-ALARM MANAGER & CLOCK ---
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
// --- 7. ACCURATE PHYSICAL SURFACE & LOCATION DEFINITIONS ---
// =========================================================================
let isPlaying = false;
let isDimmed = false;

let currentLocation = 'night';
let activeSurfaces = new Set(['none']);
let isNaturalCycle = false;
let weatherCycleTimer = null;
let currentPhaseIndex = 1;

let cachedWashBuffer = null;
let cachedPatterBuffer = null;
let cachedSurfaceBuffers = {};

const SURFACES = {
  none: {
    id: 'none',
    label: '🌌 Open Night Air',
    hint: 'No Close Surface (Pure Atmospheric Wash)',
    patterBoost: 0.0
  },
  foliage: {
    id: 'foliage',
    label: '🌿 Wet Foliage',
    hint: 'Soft Broadleaf Drips & Canopy Taps',
    patterBoost: 0.85
  },
  puddle: {
    id: 'puddle',
    label: '🌊 Forest Puddle',
    hint: 'Liquid Water Cavity Plops & Ripples',
    patterBoost: 0.75
  },
  glass: {
    id: 'glass',
    label: '🪟 Window Glass',
    hint: 'Soft Damped Pane Ticks (Cozy Room Interior)',
    patterBoost: 0.90
  },
  tin: {
    id: 'tin',
    label: '🥫 Roof Tin',
    hint: 'Resonant Corrugated Metal Overhang Drops',
    patterBoost: 1.05
  },
  stone: {
    id: 'stone',
    label: '🪨 Stone Slab',
    hint: 'Damped Wet Ledge Stone Drops',
    patterBoost: 0.95
  },
  shingles: {
    id: 'shingles',
    label: '🪨 Shingles',
    hint: 'Warm Overhead Slate Shingle & Rafter Thuds',
    patterBoost: 1.00
  }
};

const LOCATIONS = {
  night: {
    name: 'Gentle Night',
    allowedSurfaces: ['none'],
    defaultSurfaces: ['none'],
    multiSelect: false,
    bed: 80, tone: 1050, foliage: 0, distance: 75, depth: 52,
    patterFreq: 1000, depthFreq: 240, bedHighpassFreq: 210
  },
  canopy: {
    name: 'Forest Canopy',
    allowedSurfaces: ['foliage', 'puddle'],
    defaultSurfaces: ['foliage'],
    multiSelect: true,
    bed: 68, tone: 1150, foliage: 78, distance: 55, depth: 48,
    patterFreq: 1100, depthFreq: 260, bedHighpassFreq: 220
  },
  window: {
    name: 'Window Side',
    allowedSurfaces: ['glass', 'tin', 'stone'],
    defaultSurfaces: ['glass'],
    multiSelect: true,
    bed: 60, tone: 820, foliage: 76, distance: 40, depth: 38,
    patterFreq: 1450, depthFreq: 210, bedHighpassFreq: 180
  },
  roof: {
    name: 'Cozy Roof',
    allowedSurfaces: ['shingles', 'tin'],
    defaultSurfaces: ['shingles'],
    multiSelect: false,
    bed: 74, tone: 860, foliage: 76, distance: 50, depth: 62,
    patterFreq: 950, depthFreq: 185, bedHighpassFreq: 160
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
        if (k === 'glass') return 'Window Glass';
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
      else if (surfKey === 'shingles') btn.textContent = '🪨 Shingles';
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

// =========================================================================
// --- 8. SAMPLE-ACCURATE CROSSFADED BASE BUFFERS ---
// =========================================================================

// Folds the last `fadeSec` tail into the start of the buffer and trims the tail
// so that sample[length - 1] transitions into sample[0] with 100% mathematical continuity.
function makeBufferSampleSeamless(ctx, rawBuffer, fadeSec = 1.5) {
  const sr = rawBuffer.sampleRate;
  const fadeSamples = Math.floor(sr * fadeSec);
  const outLength = rawBuffer.length - fadeSamples;
  const outBuffer = ctx.createBuffer(rawBuffer.numberOfChannels, outLength, sr);

  for (let ch = 0; ch < rawBuffer.numberOfChannels; ch++) {
    const raw = rawBuffer.getChannelData(ch);
    const out = outBuffer.getChannelData(ch);

    for (let i = 0; i < outLength; i++) {
      if (i < fadeSamples) {
        const theta = (i / fadeSamples) * (Math.PI / 2);
        const fadeIn = Math.sin(theta);
        const fadeOut = Math.cos(theta);
        out[i] = (raw[i] * fadeIn) + (raw[outLength + i] * fadeOut);
      } else {
        out[i] = raw[i];
      }
    }
  }
  return outBuffer;
}

function createSteadyRainWashBuffer(ctx) {
  const fadeSec = 1.5;
  const rawDuration = CHUNK_DURATION + fadeSec;
  const bufferSize = Math.floor(ctx.sampleRate * rawDuration);
  const rawBuffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
  const chL = rawBuffer.getChannelData(0);
  const chR = rawBuffer.getChannelData(1);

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
    chL[i] = (b0L + b1L + b2L + b3L + b4L + b5L + b6L + wL * 0.5362) * 0.032;
    b6L = wL * 0.115926;

    b0R = 0.99886 * b0R + wR * 0.0555179;
    b1R = 0.99332 * b1R + wR * 0.0750759;
    b2R = 0.96900 * b2R + wR * 0.1538520;
    b3R = 0.86650 * b3R + wR * 0.3104856;
    b4R = 0.55000 * b4R + wR * 0.5329522;
    b5R = -0.7616 * b5R - wR * 0.0168980;
    chR[i] = (b0R + b1R + b2R + b3R + b4R + b5R + b6R + wR * 0.5362) * 0.032;
    b6R = wR * 0.115926;
  }

  return makeBufferSampleSeamless(ctx, rawBuffer, fadeSec);
}

function createAcousticPatterBuffer(ctx) {
  const fadeSec = 1.5;
  const rawDuration = CHUNK_DURATION + fadeSec;
  const sr = ctx.sampleRate;
  const bufferSize = Math.floor(sr * rawDuration);
  const rawBuffer = ctx.createBuffer(2, bufferSize, sr);
  const chL = rawBuffer.getChannelData(0);
  const chR = rawBuffer.getChannelData(1);

  const numDrops = 4200;
  for (let n = 0; n < numDrops; n++) {
    const startIdx = Math.floor(Math.random() * (bufferSize - 1200));
    const len = Math.floor(sr * (0.004 + Math.random() * 0.006));
    const pan = Math.random();
    const amp = (0.008 + Math.random() * 0.016) * Math.pow(Math.random(), 1.3);
    const startFreq = 750 + Math.random() * 1350;
    const endFreq = startFreq * 0.55;
    let phase = 0;

    for (let j = 0; j < len && (startIdx + j) < bufferSize; j++) {
      const prog = j / len;
      const env = Math.sin(prog * Math.PI) * Math.exp(-prog * 3.2);
      const currFreq = startFreq + (endFreq - startFreq) * prog;
      phase += (2 * Math.PI * currFreq) / sr;
      const sample = Math.sin(phase) * amp * env;
      chL[startIdx + j] += sample * (1 - pan * 0.75);
      chR[startIdx + j] += sample * (0.25 + pan * 0.75);
    }
  }

  return makeBufferSampleSeamless(ctx, rawBuffer, fadeSec);
}

function createPhysicalSurfaceLoopBuffer(ctx, surfKey) {
  const fadeSec = 1.5;
  const rawDuration = CHUNK_DURATION + fadeSec;
  const sr = ctx.sampleRate;
  const bufferSize = Math.floor(sr * rawDuration);
  const rawBuffer = ctx.createBuffer(2, bufferSize, sr);
  const chL = rawBuffer.getChannelData(0);
  const chR = rawBuffer.getChannelData(1);

  function addModalStrike(startIdx, startFreq, endFreq, decaySec, amp, gainL, gainR) {
    const samples = Math.floor(sr * decaySec * 2.5);
    let phase = 0;
    for (let i = 0; i < samples && (startIdx + i) < bufferSize; i++) {
      const t = i / sr;
      const prog = Math.min(1.0, t / decaySec);
      const currFreq = startFreq + (endFreq - startFreq) * Math.pow(prog, 0.6);
      phase += (2 * Math.PI * currFreq) / sr;
      const attack = Math.min(1.0, t / 0.0018);
      const env = attack * Math.exp(-t / (decaySec * 0.42));
      const s = Math.sin(phase) * amp * env;
      chL[startIdx + i] += s * gainL;
      chR[startIdx + i] += s * gainR;
    }
  }

  if (surfKey === 'foliage') {
    const numImpacts = 520;
    for (let n = 0; n < numImpacts; n++) {
      const startIdx = Math.floor(Math.random() * (bufferSize - sr * 0.25));
      const pan = (Math.random() * 2 - 1) * 0.80;
      const gainL = Math.cos((pan + 1) * Math.PI / 4);
      const gainR = Math.sin((pan + 1) * Math.PI / 4);
      const vel = (0.35 + Math.random() * 0.65);

      const baseLeaf = 620 + Math.random() * 480;
      addModalStrike(startIdx, baseLeaf, baseLeaf * 0.42, 0.026, 0.045 * vel, gainL, gainR);

      if (Math.random() < 0.70) {
        const dropStart = startIdx + Math.floor(sr * 0.003);
        const fStart = 520 + Math.random() * 380;
        addModalStrike(dropStart, fStart, fStart * 1.35, 0.032, 0.032 * vel, gainL, gainR);
      }

      if (Math.random() < 0.40) {
        const delayIdx = startIdx + Math.floor(sr * (0.07 + Math.random() * 0.06));
        const dripFreq = 480 + Math.random() * 350;
        addModalStrike(delayIdx, dripFreq, dripFreq * 1.45, 0.030, 0.026 * vel, gainL, gainR);
      }
    }
  } else if (surfKey === 'puddle') {
    const numDrops = 380;
    for (let n = 0; n < numDrops; n++) {
      const startIdx = Math.floor(Math.random() * (bufferSize - sr * 0.2));
      const pan = (Math.random() * 2 - 1) * 0.75;
      const gainL = Math.cos((pan + 1) * Math.PI / 4);
      const gainR = Math.sin((pan + 1) * Math.PI / 4);
      const vel = 0.4 + Math.random() * 0.6;

      const entryFreq = 420 + Math.random() * 280;
      addModalStrike(startIdx, entryFreq, entryFreq * 0.5, 0.015, 0.032 * vel, gainL, gainR);

      const bubbleStart = startIdx + Math.floor(sr * 0.0035);
      const startFreq = 310 + Math.random() * 360;
      const endFreq = startFreq * (1.48 + Math.random() * 0.42);
      addModalStrike(bubbleStart, startFreq, endFreq, 0.038, 0.048 * vel, gainL, gainR);
    }
  } else if (surfKey === 'glass') {
    const numTicks = 560;
    for (let n = 0; n < numTicks; n++) {
      const startIdx = Math.floor(Math.random() * (bufferSize - sr * 0.1));
      const pan = (Math.random() * 2 - 1) * 0.65;
      const gainL = Math.cos((pan + 1) * Math.PI / 4);
      const gainR = Math.sin((pan + 1) * Math.PI / 4);
      const vel = Math.pow(Math.random(), 1.4) * 0.85 + 0.15;

      const glassFreq = 1850 + Math.random() * 1250;
      addModalStrike(startIdx, glassFreq, glassFreq * 0.62, 0.012, 0.042 * vel, gainL, gainR);

      const frameFreq = 580 + Math.random() * 320;
      addModalStrike(startIdx, frameFreq, frameFreq * 0.55, 0.018, 0.035 * vel, gainL, gainR);
    }
  } else if (surfKey === 'tin') {
    const numHits = 480;
    for (let n = 0; n < numHits; n++) {
      const startIdx = Math.floor(Math.random() * (bufferSize - sr * 0.2));
      const pan = (Math.random() * 2 - 1) * 0.72;
      const gainL = Math.cos((pan + 1) * Math.PI / 4);
      const gainR = Math.sin((pan + 1) * Math.PI / 4);
      const vel = Math.pow(Math.random(), 1.3) * 0.8 + 0.2;

      const baseMetalFreq = 520 + Math.random() * 440;
      const f1 = baseMetalFreq;
      const f2 = baseMetalFreq * 1.47;
      const f3 = baseMetalFreq * 2.11;
      const metalSamples = Math.floor(sr * 0.068);

      for (let i = 0; i < metalSamples && (startIdx + i) < bufferSize; i++) {
        const t = i / sr;
        const attack = Math.min(1.0, t / 0.0015);
        const env1 = attack * Math.exp(-t / 0.022);
        const env2 = attack * Math.exp(-t / 0.014);
        const env3 = attack * Math.exp(-t / 0.009);

        const metalWave = (
          Math.sin(2 * Math.PI * f1 * t) * 0.55 * env1 +
          Math.sin(2 * Math.PI * f2 * t) * 0.30 * env2 +
          Math.sin(2 * Math.PI * f3 * t) * 0.15 * env3
        ) * 0.052 * vel;

        chL[startIdx + i] += metalWave * gainL;
        chR[startIdx + i] += metalWave * gainR;
      }
    }
  } else if (surfKey === 'stone') {
    const numSplats = 510;
    for (let n = 0; n < numSplats; n++) {
      const startIdx = Math.floor(Math.random() * (bufferSize - sr * 0.12));
      const pan = (Math.random() * 2 - 1) * 0.70;
      const gainL = Math.cos((pan + 1) * Math.PI / 4);
      const gainR = Math.sin((pan + 1) * Math.PI / 4);
      const vel = 0.35 + Math.random() * 0.65;

      const stoneFreq = 680 + Math.random() * 450;
      addModalStrike(startIdx, stoneFreq, stoneFreq * 0.45, 0.015, 0.046 * vel, gainL, gainR);

      const wetFreq = 1350 + Math.random() * 750;
      addModalStrike(startIdx, wetFreq, wetFreq * 0.65, 0.010, 0.028 * vel, gainL, gainR);
    }
  } else if (surfKey === 'shingles') {
    const numHits = 620;
    for (let n = 0; n < numHits; n++) {
      const startIdx = Math.floor(Math.random() * (bufferSize - sr * 0.15));
      const pan = (Math.random() * 2 - 1) * 0.85;
      const gainL = Math.cos((pan + 1) * Math.PI / 4);
      const gainR = Math.sin((pan + 1) * Math.PI / 4);
      const vel = 0.35 + Math.random() * 0.65;

      const shingleFreq = 780 + Math.random() * 520;
      addModalStrike(startIdx, shingleFreq, shingleFreq * 0.48, 0.020, 0.042 * vel, gainL, gainR);

      const rafterFreq = 185 + Math.random() * 135;
      addModalStrike(startIdx, rafterFreq, rafterFreq * 0.62, 0.038, 0.055 * vel, gainL, gainR);
    }
  }

  return makeBufferSampleSeamless(ctx, rawBuffer, fadeSec);
}

function createAlarmProfileLoopBuffer(ctx, profile) {
  const fadeSec = 0.5;
  const rawDur = 14.0 + fadeSec;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * rawDur);
  const rawBuffer = ctx.createBuffer(2, len, sr);
  const chL = rawBuffer.getChannelData(0);
  const chR = rawBuffer.getChannelData(1);

  const allNotes = [...profile.lowNotes, ...profile.highNotes];
  const strikeTimes = [0.2, 0.85, 2.4, 3.2, 4.8, 5.5, 6.2, 7.9, 8.6, 10.2, 11.0, 12.3];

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
      const sample = (mainWave * 0.24 * envMain) + (harmWave * 0.06 * envHarm);

      chL[startIdx + i] += sample * gainL;
      chR[startIdx + i] += sample * gainR;
    }
  });

  return makeBufferSampleSeamless(ctx, rawBuffer, fadeSec);
}

// =========================================================================
// --- 9. OFFLINE RENDERER -> 6-HOUR CONTINUOUS WAV STREAM ---
// =========================================================================

function ensureBaseBuffersInitialized(offlineCtx) {
  if (!cachedWashBuffer) {
    cachedWashBuffer = createSteadyRainWashBuffer(offlineCtx);
    cachedPatterBuffer = createAcousticPatterBuffer(offlineCtx);
    ['foliage', 'puddle', 'glass', 'tin', 'stone', 'shingles'].forEach(surfKey => {
      cachedSurfaceBuffers[surfKey] = createPhysicalSurfaceLoopBuffer(offlineCtx, surfKey);
    });
  }
}

let renderDebounceTimer = null;

function updateParameters() {
  const isNone = activeSurfaces.has('none') || activeSurfaces.size === 0;
  document.getElementById('val-master').textContent = `${masterSlider.value}%`;
  document.getElementById('val-bed').textContent = `${bedSlider.value}%`;
  document.getElementById('val-tone').textContent = `${toneSlider.value} Hz`;
  document.getElementById('val-foliage').textContent = isNone ? 'OFF' : `${foliageSlider.value}%`;
  document.getElementById('val-distance').textContent = `${distanceSlider.value}%`;
  document.getElementById('val-depth').textContent = `${depthSlider.value}%`;

  if (activePlayer) {
    activePlayer.volume = getTargetRainVolume();
  }

  clearTimeout(renderDebounceTimer);
  renderDebounceTimer = setTimeout(async () => {
    try {
      const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const fadeExtraSec = 1.2;
      const totalRenderSec = CHUNK_DURATION + fadeExtraSec;
      const totalFrames = Math.floor(SAMPLE_RATE * totalRenderSec);
      const offlineCtx = new OfflineCtx(2, totalFrames, SAMPLE_RATE);

      ensureBaseBuffersInitialized(offlineCtx);

      const loc = LOCATIONS[currentLocation];
      const distNorm = Number(distanceSlider.value) / 100;
      const foliageNorm = Number(foliageSlider.value) / 100;
      const distanceAtten = 1.0 - (distNorm * 0.45);
      const avgPatterBoost = isNone ? 0 : Array.from(activeSurfaces).reduce((sum, k) => sum + (SURFACES[k]?.patterBoost || 0.9), 0) / activeSurfaces.size;
      const activeCountScale = activeSurfaces.size > 1 ? (1 / Math.sqrt(activeSurfaces.size)) : 1.0;

      // Clean Biquad Spatial Distance Bus
      const envLowpassFilter = offlineCtx.createBiquadFilter();
      envLowpassFilter.type = 'lowpass';
      envLowpassFilter.frequency.value = Math.max(850, 3800 - (distNorm * 2800));
      envLowpassFilter.Q.value = 0.35;

      const envWarmthShelf = offlineCtx.createBiquadFilter();
      envWarmthShelf.type = 'lowshelf';
      envWarmthShelf.frequency.value = 340;
      envWarmthShelf.gain.value = 1.5 + (distNorm * 2.5);

      envLowpassFilter.connect(envWarmthShelf);
      envWarmthShelf.connect(offlineCtx.destination);

      // Layer 1: Continuous Rain Wash
      const bedSource = offlineCtx.createBufferSource();
      bedSource.buffer = cachedWashBuffer;
      bedSource.loop = true;

      const bedHighpass = offlineCtx.createBiquadFilter();
      bedHighpass.type = 'highpass';
      bedHighpass.frequency.value = loc.bedHighpassFreq;
      bedHighpass.Q.value = 0.5;

      const bedFilter = offlineCtx.createBiquadFilter();
      bedFilter.type = 'lowpass';
      bedFilter.frequency.value = Number(toneSlider.value);
      bedFilter.Q.value = 0.3;

      const bedGain = offlineCtx.createGain();
      bedGain.gain.value = (bedSlider.value / 100) * 0.75;

      bedSource.connect(bedHighpass);
      bedHighpass.connect(bedFilter);
      bedFilter.connect(bedGain);
      bedGain.connect(offlineCtx.destination);
      bedSource.start(0);

      // Layer 2: Smooth Micro-Droplet Patter Bed
      if (!isNone) {
        const patterSource = offlineCtx.createBufferSource();
        patterSource.buffer = cachedPatterBuffer;
        patterSource.loop = true;

        const patterFilter = offlineCtx.createBiquadFilter();
        patterFilter.type = 'bandpass';
        patterFilter.frequency.value = loc.patterFreq;
        patterFilter.Q.value = 0.70;

        const patterGain = offlineCtx.createGain();
        patterGain.gain.value = foliageNorm * 0.55 * avgPatterBoost * distanceAtten;

        patterSource.connect(patterFilter);
        patterFilter.connect(patterGain);
        patterGain.connect(envLowpassFilter);
        patterSource.start(0);
      }

      // Layer 3: Low-Mid Atmospheric Depth
      const depthSource = offlineCtx.createBufferSource();
      depthSource.buffer = cachedWashBuffer;
      depthSource.loop = true;

      const depthFilter = offlineCtx.createBiquadFilter();
      depthFilter.type = 'bandpass';
      depthFilter.frequency.value = loc.depthFreq;
      depthFilter.Q.value = 0.9;

      const depthGain = offlineCtx.createGain();
      depthGain.gain.value = (depthSlider.value / 100) * 0.55;

      depthSource.connect(depthFilter);
      depthFilter.connect(depthGain);
      depthGain.connect(offlineCtx.destination);
      depthSource.start(0);

      // Layer 4: Clean Modal Surface Impact Channels
      if (!isNone) {
        Array.from(activeSurfaces).forEach(surfKey => {
          if (!cachedSurfaceBuffers[surfKey]) return;
          const surfSource = offlineCtx.createBufferSource();
          surfSource.buffer = cachedSurfaceBuffers[surfKey];
          surfSource.loop = true;

          const surfGain = offlineCtx.createGain();
          surfGain.gain.value = foliageNorm * 0.95 * distanceAtten * activeCountScale;

          surfSource.connect(surfGain);
          surfGain.connect(envLowpassFilter);
          surfSource.start(0);
        });
      }

      const rawRendered = await offlineCtx.startRendering();
      // Fold the 1.2s tail into the start so every 20s block connects with 0.0000 discontinuity
      const seamlessBlock = makeBufferSampleSeamless(offlineCtx, rawRendered, fadeExtraSec);

      // Build the 6-hour virtual WAV stream (1.76 MB RAM)
      const sixHourWavBlob = createMultiHourWavBlob(seamlessBlock, REPEAT_BLOCKS);
      const newUrl = URL.createObjectURL(sixHourWavBlob);
      const oldUrl = currentRainBlobUrl;
      currentRainBlobUrl = newUrl;

      swapToNewTrackSmoothly(newUrl);

      if (oldUrl) {
        setTimeout(() => URL.revokeObjectURL(oldUrl), 4000);
      }
    } catch (err) {
      console.error('Audio render error:', err);
    }
  }, 150);
}

// =========================================================================
// --- 10. HARDWARE-SAFE ALARM SWELL & DUCKING ---
// =========================================================================

function getAlarmSwellProgress() {
  if (isMaxVolPreview) return 1.0;
  if (!isAlarmRinging) return 0;
  const elapsedSec = (Date.now() - alarmStartTimeMs) / 1000;
  return Math.min(1.0, Math.max(0.01, elapsedSec / SWELL_DURATION_SECONDS));
}

function startHardwareAlarmLoop(soundKey, swellSeconds) {
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const dummyCtx = new OfflineCtx(2, SAMPLE_RATE * 15, SAMPLE_RATE);
  const profile = ALARM_SOUND_PROFILES[soundKey] || ALARM_SOUND_PROFILES.chimes;
  const alarmBuf = createAlarmProfileLoopBuffer(dummyCtx, profile);
  // Build a 1-hour continuous alarm WAV stream so alarm never stops
  const wavBlob = createMultiHourWavBlob(alarmBuf, 250);
  const url = URL.createObjectURL(wavBlob);

  if (currentAlarmBlobUrl) URL.revokeObjectURL(currentAlarmBlobUrl);
  currentAlarmBlobUrl = url;

  alarmPlayer.src = url;
  alarmPlayer.loop = true;

  clearInterval(alarmSwellTimer);

  if (swellSeconds > 0) {
    alarmPlayer.volume = 0.02;
    alarmPlayer.play().catch(() => {});

    const startMs = Date.now();
    alarmSwellTimer = setInterval(() => {
      const prog = Math.min(1.0, (Date.now() - startMs) / (swellSeconds * 1000));
      alarmPlayer.volume = Math.max(0.02, Math.min(1.0, prog));

      if (activePlayer) {
        activePlayer.volume = getTargetRainVolume();
      }

      if (prog >= 1.0) clearInterval(alarmSwellTimer);
    }, 250);
  } else {
    alarmPlayer.volume = 1.0;
    alarmPlayer.play().catch(() => {});
    if (activePlayer) {
      activePlayer.volume = getTargetRainVolume();
    }
  }
}

function stopHardwareAlarmLoop() {
  clearInterval(alarmSwellTimer);
  if (alarmPlayer) {
    alarmPlayer.pause();
    alarmPlayer.currentTime = 0;
  }
  if (activePlayer && isPlaying) {
    activePlayer.volume = getTargetRainVolume();
  }
}

function stopMaxVolPreview() {
  isMaxVolPreview = false;
  clearTimeout(maxVolTimeout);
  testMaxVolBtn.classList.remove('active-max');
  testMaxVolBtn.textContent = '🔊 Max Vol';

  if (!isAlarmRinging) {
    stopHardwareAlarmLoop();
  }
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
  startHardwareAlarmLoop(snd, 0);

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
  startHardwareAlarmLoop(activeRingingSound, SWELL_DURATION_SECONDS);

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

// --- 11. WEATHER SCENARIO MODIFIERS ---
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

  bedSlider.value = targetBed;
  toneSlider.value = targetTone;
  foliageSlider.value = targetDrop;
  depthSlider.value = targetDepth;
  updateParameters();

  const jitter = (Math.random() * 6000) - 3000;
  weatherCycleTimer = setTimeout(runWeatherCycle, mod.duration + jitter);
}

// --- 12. UI EVENT LISTENERS ---
powerBtn.addEventListener('click', () => {
  triggerHaptic([50]);
  if (isPlaying) {
    isPlaying = false;
    playerA.pause();
    playerB.pause();
    powerBtn.textContent = '▶ Start';
    powerBtn.classList.remove('active');
    releaseWakeLock();
    setupMediaSession();
  } else {
    isPlaying = true;
    powerBtn.textContent = '⏹ Pause';
    powerBtn.classList.add('active');
    requestWakeLock();

    if (currentRainBlobUrl && activePlayer.src !== currentRainBlobUrl) {
      activePlayer.src = currentRainBlobUrl;
    }
    activePlayer.volume = getTargetRainVolume();
    activePlayer.play().catch(() => {});

    // Pre-unlock inactivePlayer inside the user gesture for smooth slider swaps
    inactivePlayer.volume = 0.001;
    if (currentRainBlobUrl) inactivePlayer.src = currentRainBlobUrl;
    inactivePlayer.play().then(() => {
      inactivePlayer.pause();
      inactivePlayer.currentTime = 0;
    }).catch(() => {});

    if (!currentRainBlobUrl) {
      updateParameters();
    }
    setupMediaSession();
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
      updateParameters();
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

// Master Volume adjusts hardware volume immediately without re-rendering the WAV
masterSlider.addEventListener('input', () => {
  document.getElementById('val-master').textContent = `${masterSlider.value}%`;
  if (activePlayer) {
    activePlayer.volume = getTargetRainVolume();
  }
});

[bedSlider, toneSlider, foliageSlider, distanceSlider, depthSlider].forEach(el => {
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
updateParameters();

// --- 13. CANVAS RAIN VISUALIZER ---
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

// --- 14. PWA SERVICE WORKER & ONE-TAP APP INSTALLER ---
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
