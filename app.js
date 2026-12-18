// =========================================================================
// GENTLE NIGHT RAIN - 32kHz HIGH-DEFINITION SPATIAL RAIN & ALARM ENGINE
// =========================================================================

// Clear any stale Service Worker caches so updates apply immediately
if ('caches' in window) {
  caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
}

// --- 1. NATIVE HARDWARE AUDIO PLAYERS (DESKTOP & LOCK-SCREEN SAFE) ---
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
rainPlayer.setAttribute('playsinline', '');
rainPlayer.setAttribute('webkit-playsinline', '');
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
alarmPlayer.setAttribute('playsinline', '');
alarmPlayer.setAttribute('webkit-playsinline', '');
alarmPlayer.preload = 'auto';
alarmPlayer.style.display = 'none';

// Persistent Blob references
let currentRainBlob = null;
let currentRainBlobUrl = null;
let previousRainBlobUrl = null;
let currentAlarmBlob = null;
let currentAlarmBlobUrl = null;
let isAudioUnlocked = false;
let pendingHiddenRebuild = false;

// 32kHz unlocks crisp 16kHz high-frequency air & droplet transients while staying fast
const SAMPLE_RATE = 32000;
const BLOCK_SECONDS = 20.0;
const CHAIN_BLOCKS = 12;

// --- 2. HIGH-DEFINITION SEAMLESS CIRCULAR WAV GENERATOR ---
function generateSeamlessRainWavBlob(params) {
  const sr = SAMPLE_RATE;
  const numSamples = Math.floor(sr * BLOCK_SECONDS);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const locKey = params.location || 'night';
  const bedNorm = Math.min(1.35, ((params.bed ?? 70) / 100));
  const toneHz = Math.min(6500, Math.max(350, params.tone || 1000));
  const foliageNorm = params.isNone ? 0 : Math.min(1.4, ((params.foliage ?? 70) / 100));
  const distNorm = (params.distance ?? 50) / 100; // 0 = very close & crisp, 1 = distant & atmospheric
  const depthNorm = Math.min(1.35, ((params.depth ?? 50) / 100));

  // Proximity boost: closer distance = louder, crisper transients
  const proximity = 1.0 - distNorm;
  const distAtten = 0.55 + (proximity * 0.65);
  const airDamp = 0.62 + (proximity * 0.58);

  // Tone norm (0 = warm, 1 = ultra-crisp)
  const crispNorm = Math.min(1.0, Math.max(0.0, (toneHz - 400) / 2600));
  const masterBoost = 2.15;

  const fadeSamples = Math.floor(sr * 1.25);
  const totalGen = numSamples + fadeSamples;

  // Filter states for stereo pink + white crisp air wash
  let b0L = 0, b1L = 0, b2L = 0, b3L = 0, lpL = 0, hpL = 0, depthLpL = 0, airHpL = 0;
  let b0R = 0, b1R = 0, b2R = 0, b3R = 0, lpR = 0, hpR = 0, depthLpR = 0, airHpR = 0;

  // Filter coefficients scaled for 32kHz
  const lpCutoff = Math.min(9500, toneHz * 2.4);
  const toneAlpha = Math.min(0.92, Math.max(0.06, (2 * Math.PI * lpCutoff) / (sr + 2 * Math.PI * lpCutoff)));

  const hpFreq = params.bedHighpassFreq || 220;
  const hpAlpha = Math.min(0.55, Math.max(0.015, (2 * Math.PI * hpFreq) / (sr + 2 * Math.PI * hpFreq)));

  const dFreq = params.depthFreq || 190;
  const depthAlpha = Math.min(0.45, Math.max(0.01, (2 * Math.PI * dFreq) / (sr + 2 * Math.PI * dFreq)));

  // High-frequency crisp air sizzle filter (~4200 Hz high-pass)
  const airAlpha = (2 * Math.PI * 4200) / (sr + 2 * Math.PI * 4200);

  // Location-specific acoustic gains
  const locWashMult = locKey === 'window' ? 0.82 : (locKey === 'roof' ? 0.95 : 1.12);
  const washGain = bedNorm * 0.26 * locWashMult;
  const sizzleGain = bedNorm * (0.045 + crispNorm * 0.14) * proximity * (locKey === 'window' ? 0.65 : 1.15);
  const depthGain = depthNorm * 0.30 * (locKey === 'roof' ? 1.25 : 1.0);

  // Subtle natural breeze swell LFO (seamless over BLOCK_SECONDS)
  const breezeCycles = locKey === 'canopy' ? 3 : 2;
  const breezeOmega = (2 * Math.PI * breezeCycles) / numSamples;

  for (let i = 0; i < totalGen; i++) {
    const wL = Math.random() * 2 - 1;
    const wR = Math.random() * 2 - 1;

    const breezeL = 1.0 + 0.12 * Math.sin(i * breezeOmega);
    const breezeR = 1.0 + 0.12 * Math.cos(i * breezeOmega);

    // Left Channel Pink + Crisp Air Wash
    b0L = 0.99886 * b0L + wL * 0.0555179;
    b1L = 0.99332 * b1L + wL * 0.0750759;
    b2L = 0.96900 * b2L + wL * 0.1538520;
    b3L = 0.86650 * b3L + wL * 0.3104856;
    const pinkL = b0L + b1L + b2L + b3L + wL * 0.52;
    hpL += hpAlpha * (pinkL - hpL);
    lpL += toneAlpha * ((pinkL - hpL) - lpL);
    depthLpL += depthAlpha * (pinkL - depthLpL);
    airHpL += airAlpha * (wL - airHpL);
    const crispSizzleL = (wL - airHpL) * sizzleGain;
    const sampleL = ((lpL * washGain) + crispSizzleL) * breezeL + (depthLpL * depthGain);

    // Right Channel Pink + Crisp Air Wash
    b0R = 0.99886 * b0R + wR * 0.0555179;
    b1R = 0.99332 * b1R + wR * 0.0750759;
    b2R = 0.96900 * b2R + wR * 0.1538520;
    b3R = 0.86650 * b3R + wR * 0.3104856;
    const pinkR = b0R + b1R + b2R + b3R + wR * 0.52;
    hpR += hpAlpha * (pinkR - hpR);
    lpR += toneAlpha * ((pinkR - hpR) - lpR);
    depthLpR += depthAlpha * (pinkR - depthLpR);
    airHpR += airAlpha * (wR - airHpR);
    const crispSizzleR = (wR - airHpR) * sizzleGain;
    const sampleR = ((lpR * washGain) + crispSizzleR) * breezeR + (depthLpR * depthGain);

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

  // Helper 1: Modal resonant strike with optional crisp impact click
  function addCircularModalStrike(startIdx, startFreq, endFreq, decaySec, amp, gainL, gainR, clickAmp = 0) {
    const samples = Math.floor(sr * decaySec * 2.6);
    const f0 = Math.min(sr * 0.44, startFreq * airDamp * (0.85 + crispNorm * 0.35));
    const f1 = Math.min(sr * 0.44, endFreq * airDamp * (0.85 + crispNorm * 0.35));
    let phase = 0;

    for (let i = 0; i < samples; i++) {
      const idx = (startIdx + i) % numSamples;
      const t = i / sr;
      const prog = Math.min(1.0, t / decaySec);
      const currFreq = f0 + (f1 - f0) * Math.pow(prog, 0.55);
      phase += (2 * Math.PI * currFreq) / sr;
      const attack = Math.min(1.0, t / 0.0008);
      const env = attack * Math.exp(-t / (decaySec * 0.40));
      let s = Math.sin(phase) * amp * env;

      // Ultra-short broadband transient snap on initial impact (first 1.8ms)
      if (clickAmp > 0 && t < 0.0018) {
        const clickEnv = 1.0 - (t / 0.0018);
        s += (Math.random() * 2 - 1) * clickAmp * clickEnv * airDamp;
      }

      chL[idx] += s * gainL;
      chR[idx] += s * gainR;
    }
  }

  // Helper 2: High-definition micro-splatter burst for crisp wet texture
  function addCrispWetSplatter(startIdx, durationSec, centerFreq, amp, gainL, gainR) {
    const samples = Math.floor(sr * durationSec);
    const freq = Math.min(sr * 0.42, centerFreq * airDamp * (0.8 + crispNorm * 0.45));
    let phase = Math.random() * Math.PI * 2;
    for (let i = 0; i < samples; i++) {
      const idx = (startIdx + i) % numSamples;
      const prog = i / samples;
      const env = Math.sin(prog * Math.PI) * Math.exp(-prog * 3.4);
      phase += (2 * Math.PI * freq) / sr;
      const carrier = Math.sin(phase) * 0.55 + (Math.random() * 2 - 1) * 0.45;
      const s = carrier * amp * env;
      chL[idx] += s * gainL;
      chR[idx] += s * gainR;
    }
  }

  // Open Night Sky still gets subtle, crisp distant micro-mist droplets when closeness > 15%
  if (params.isNone && proximity > 0.15) {
    const mistDrops = Math.floor(1800 * bedNorm * proximity * (BLOCK_SECONDS / 20));
    for (let n = 0; n < mistDrops; n++) {
      const startIdx = Math.floor(Math.random() * numSamples);
      const pan = (Math.random() * 2 - 1) * 0.9;
      const gainL = Math.cos((pan + 1) * Math.PI / 4);
      const gainR = Math.sin((pan + 1) * Math.PI / 4);
      const freq = 2400 + Math.random() * 3200;
      addCrispWetSplatter(startIdx, 0.0035, freq, 0.045 * bedNorm * proximity, gainL, gainR);
    }
  }

  // Physical Surface Droplets & Patter Synthesis
  if (!params.isNone && foliageNorm > 0.01) {
    const timeScale = BLOCK_SECONDS / 20.0;
    const patterBaseFreq = params.patterFreq || 1200;
    const numPatterGrains = Math.floor(5200 * foliageNorm * timeScale);

    for (let n = 0; n < numPatterGrains; n++) {
      const startIdx = Math.floor(Math.random() * numSamples);
      const len = Math.floor(sr * (0.0025 + Math.random() * 0.0045));
      const pan = Math.random();
      const amp = (0.032 + Math.random() * 0.055) * foliageNorm * distAtten;
      const startFreq = (patterBaseFreq + Math.random() * 2200) * airDamp * (0.85 + crispNorm * 0.35);
      const endFreq = startFreq * 0.52;
      let phase = 0;

      for (let j = 0; j < len; j++) {
        const idx = (startIdx + j) % numSamples;
        const prog = j / len;
        const env = Math.sin(prog * Math.PI) * Math.exp(-prog * 3.2);
        const currFreq = startFreq + (endFreq - startFreq) * prog;
        phase += (2 * Math.PI * currFreq) / sr;
        const s = (Math.sin(phase) * 0.7 + (Math.random() * 2 - 1) * 0.3) * amp * env;
        chL[idx] += s * (1 - pan * 0.78);
        chR[idx] += s * (0.22 + pan * 0.78);
      }
    }

    const activeList = Array.from(params.surfaces || []);
    const countScale = activeList.length > 1 ? (1 / Math.pow(activeList.length, 0.42)) : 1.0;
    const baseSurfaceGain = foliageNorm * distAtten * countScale * 1.45;

    activeList.forEach(surfKey => {
      if (surfKey === 'foliage') {
        // CRISP WET BROADLEAF SNAP + CANOPY DRIP
        const hits = Math.floor(680 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.85;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.4 + Math.random() * 0.6) * baseSurfaceGain;

          const baseLeaf = 620 + Math.random() * 580;
          addCircularModalStrike(startIdx, baseLeaf, baseLeaf * 0.38, 0.022, 0.19 * vel, gainL, gainR, 0.16 * vel);
          addCrispWetSplatter(startIdx, 0.008, 2800 + Math.random() * 2200, 0.11 * vel, gainL, gainR);

          if (Math.random() < 0.72) {
            const delaySec = 0.055 + Math.random() * 0.075;
            const dropStart = (startIdx + Math.floor(sr * delaySec)) % numSamples;
            const fStart = 580 + Math.random() * 480;
            addCircularModalStrike(dropStart, fStart, fStart * 1.42, 0.028, 0.14 * vel, gainL, gainR, 0.08 * vel);
          }
        }
      } else if (surfKey === 'puddle') {
        // LIQUID PLOP + HELMHOLTZ CAVITY BUBBLE RESONANCE
        const hits = Math.floor(540 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.80;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.45 + Math.random() * 0.55) * baseSurfaceGain;

          const entryFreq = 480 + Math.random() * 340;
          addCircularModalStrike(startIdx, entryFreq, entryFreq * 0.45, 0.012, 0.15 * vel, gainL, gainR, 0.14 * vel);
          addCrispWetSplatter(startIdx, 0.006, 3400 + Math.random() * 1800, 0.09 * vel, gainL, gainR);

          const bubbleStart = (startIdx + Math.floor(sr * 0.003)) % numSamples;
          const startFreq = 320 + Math.random() * 240;
          const endFreq = startFreq * (1.65 + Math.random() * 0.55);
          addCircularModalStrike(bubbleStart, startFreq, endFreq, 0.036, 0.22 * vel, gainL, gainR, 0);
        }
      } else if (surfKey === 'glass') {
        // CRISP WINDOW PANE TICK + WOODEN SILL RESONANCE
        const hits = Math.floor(780 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.70;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (Math.pow(Math.random(), 1.25) * 0.85 + 0.15) * baseSurfaceGain;

          const glassFreq = 2200 + Math.random() * 2400;
          addCircularModalStrike(startIdx, glassFreq, glassFreq * 0.58, 0.009, 0.19 * vel, gainL, gainR, 0.22 * vel);

          const frameFreq = 520 + Math.random() * 300;
          addCircularModalStrike(startIdx, frameFreq, frameFreq * 0.52, 0.016, 0.15 * vel, gainL, gainR, 0);
        }
      } else if (surfKey === 'tin') {
        // RESONANT CORRUGATED METAL ROOF OVERHANG (5 INHARMONIC MODES)
        const hits = Math.floor(640 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.78;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (Math.pow(Math.random(), 1.2) * 0.82 + 0.18) * baseSurfaceGain;

          const baseMetalFreq = (480 + Math.random() * 460) * airDamp;
          const f1 = baseMetalFreq;
          const f2 = baseMetalFreq * 1.49;
          const f3 = baseMetalFreq * 2.14;
          const f4 = baseMetalFreq * 2.87;
          const strikePingFreq = (2800 + Math.random() * 1400) * airDamp;
          const metalSamples = Math.floor(sr * 0.065);

          for (let i = 0; i < metalSamples; i++) {
            const idx = (startIdx + i) % numSamples;
            const t = i / sr;
            const attack = Math.min(1.0, t / 0.0007);
            const env1 = attack * Math.exp(-t / 0.022);
            const env2 = attack * Math.exp(-t / 0.014);
            const env3 = attack * Math.exp(-t / 0.009);
            const env4 = attack * Math.exp(-t / 0.005);
            const envPing = attack * Math.exp(-t / 0.0025);

            const metalWave = (
              Math.sin(2 * Math.PI * f1 * t) * 0.45 * env1 +
              Math.sin(2 * Math.PI * f2 * t) * 0.28 * env2 +
              Math.sin(2 * Math.PI * f3 * t) * 0.16 * env3 +
              Math.sin(2 * Math.PI * f4 * t) * 0.10 * env4 +
              Math.sin(2 * Math.PI * strikePingFreq * t) * 0.22 * envPing
            ) * 0.24 * vel;

            chL[idx] += metalWave * gainL;
            chR[idx] += metalWave * gainR;
          }
        }
      } else if (surfKey === 'stone') {
        // WET STONE SLAB SPLATTER & MINERAL THUD
        const hits = Math.floor(700 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.75;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.4 + Math.random() * 0.6) * baseSurfaceGain;

          const stoneFreq = 680 + Math.random() * 480;
          addCircularModalStrike(startIdx, stoneFreq, stoneFreq * 0.42, 0.013, 0.18 * vel, gainL, gainR, 0.18 * vel);
          addCrispWetSplatter(startIdx, 0.0055, 2900 + Math.random() * 2100, 0.15 * vel, gainL, gainR);
        }
      } else if (surfKey === 'shingles') {
        // OVERHEAD SLATE SHINGLE SNAP + DEEP WOODEN RAFTER THUD
        const hits = Math.floor(820 * foliageNorm * timeScale);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.85;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.4 + Math.random() * 0.6) * baseSurfaceGain;

          const shingleFreq = 820 + Math.random() * 580;
          addCircularModalStrike(startIdx, shingleFreq, shingleFreq * 0.46, 0.018, 0.17 * vel, gainL, gainR, 0.15 * vel);

          const rafterFreq = 155 + Math.random() * 115;
          addCircularModalStrike(startIdx, rafterFreq, rafterFreq * 0.58, 0.042, 0.24 * vel, gainL, gainR, 0);
        }
      }
    });
  }

  // WAV Encoding (16-bit Stereo @ 32000 Hz)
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
  for (let i = 0; i < numSamples; i++) {
    const sL = Math.tanh(chL[i] * masterBoost * 1.95) * 0.985;
    const sR = Math.tanh(chR[i] * masterBoost * 1.95) * 0.985;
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

// --- 3. LOUDER, PUNCHIER VOLUME CURVE (DUCKING FLOOR >= 0.22) ---
let weatherEnvelopeScale = 1.0;

function getTargetRainVolume() {
  const masterVal = masterSlider ? Number(masterSlider.value) : 75;
  if (masterVal <= 0) return 0.0;
  const norm = Math.max(0.02, Math.min(1.0, masterVal / 100));
  const boostedVol = Math.min(1.0, Math.pow(norm, 0.52) * weatherEnvelopeScale);

  if (isMaxVolPreview) {
    return Math.max(0.22, boostedVol * 0.22);
  }
  if (isAlarmRinging) {
    const swellProgress = getAlarmSwellProgress();
    const duck = Math.max(0.22, 1.0 - swellProgress * 0.78);
    return Math.max(0.22, boostedVol * duck);
  }
  return Math.max(0.04, boostedVol);
}

// --- 4. HARDENED AUDIO WATCHDOGS (DESKTOP + MOBILE) ---
let isSwappingRainSource = false;

function ensureRainPlaying() {
  if (!isPlaying || isSwappingRainSource) return;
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
  if (isPlaying && !isSwappingRainSource) {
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
  if (isPlaying) setTimeout(ensureRainPlaying, 100);
});

rainPlayer.addEventListener('waiting', () => {
  if (isPlaying) setTimeout(ensureRainPlaying, 150);
});

rainPlayer.addEventListener('error', () => {
  if (isPlaying && !isSwappingRainSource) {
    setTimeout(() => rebuildRainTrackNow(true), 200);
  }
});

rainPlayer.addEventListener('playing', () => {
  if (previousRainBlobUrl && previousRainBlobUrl !== currentRainBlobUrl) {
    const urlToRevoke = previousRainBlobUrl;
    previousRainBlobUrl = null;
    setTimeout(() => {
      try { URL.revokeObjectURL(urlToRevoke); } catch (e) {}
    }, 5000);
  }
  setupMediaSession();
});

rainPlayer.addEventListener('timeupdate', () => {
  if (rainPlayer.duration && rainPlayer.currentTime > rainPlayer.duration - 0.35) {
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
        artist: 'Continuous Spatial Rain & Smart Alarm',
        album: 'Ambient Sleep Space'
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

// --- 5. WAKE LOCK & HAPTICS ---
let wakeLockSentinel = null;
let wakeLockActive = false;
const wakeLockBtn = document.getElementById('wakeLockBtn');

async function requestWakeLock() {
  if ('wakeLock' in navigator && document.visibilityState === 'visible') {
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockActive = true;
      if (wakeLockBtn) {
        wakeLockBtn.textContent = '⚡ Screen: ON';
        wakeLockBtn.classList.add('active-dark');
      }
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockActive = false;
        if (wakeLockBtn) {
          wakeLockBtn.textContent = '🔋 Sleep: OK';
          wakeLockBtn.classList.remove('active-dark');
        }
      });
    } catch (err) {}
  }
}

function releaseWakeLock() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
  wakeLockActive = false;
  if (wakeLockBtn) {
    wakeLockBtn.textContent = '🔋 Sleep: OK';
    wakeLockBtn.classList.remove('active-dark');
  }
}

if (wakeLockBtn) {
  wakeLockBtn.addEventListener('click', () => {
    if (wakeLockActive) releaseWakeLock();
    else requestWakeLock();
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (isPlaying) {
      requestWakeLock();
      if (pendingHiddenRebuild) {
        pendingHiddenRebuild = false;
        rebuildRainTrackNow(true);
      } else {
        ensureRainPlaying();
      }
    }
  } else {
    ensureRainPlaying();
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

// --- 7. MULTI-ALARM MANAGER & CLOCK ---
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
    renderAlarms();

    if (!isPlaying && powerBtn) {
      powerBtn.click();
    }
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

// --- 8. PHYSICAL SURFACES & LOCATIONS ---
let isPlaying = false;
let isDimmed = false;
let currentLocation = 'night';
let activeSurfaces = new Set(['none']);
let isNaturalCycle = false;
let weatherCycleTimer = null;
let currentPhaseIndex = 1;

const SURFACES = {
  none: { id: 'none', label: '🌌 Open Night Air', hint: 'No Close Surface (Pure Crisp Atmospheric Wash)' },
  foliage: { id: 'foliage', label: '🌿 Wet Foliage', hint: 'Crisp Broadleaf Snaps & Canopy Drips' },
  puddle: { id: 'puddle', label: '🌊 Forest Puddle', hint: 'Liquid Water Cavity Plops & Ripples' },
  glass: { id: 'glass', label: '🪟 Window Glass', hint: 'Crisp Crystalline Pane Ticks & Warm Sill' },
  tin: { id: 'tin', label: '🥫 Roof Tin', hint: 'Resonant Corrugated Metal Overhang Drops' },
  stone: { id: 'stone', label: '🪨 Stone Slab', hint: 'Wet Mineral Ledge Splatter & Drops' },
  shingles: { id: 'shingles', label: '🪨 Shingles', hint: 'Overhead Slate Shingle Snaps & Deep Rafter Thuds' }
};

const LOCATIONS = {
  night: {
    name: 'Gentle Night',
    allowedSurfaces: ['none'],
    defaultSurfaces: ['none'],
    multiSelect: false,
    bed: 82, tone: 1450, foliage: 0, distance: 45, depth: 58,
    patterFreq: 1350, depthFreq: 210, bedHighpassFreq: 240
  },
  canopy: {
    name: 'Forest Canopy',
    allowedSurfaces: ['foliage', 'puddle'],
    defaultSurfaces: ['foliage', 'puddle'],
    multiSelect: true,
    bed: 70, tone: 1650, foliage: 86, distance: 30, depth: 46,
    patterFreq: 1550, depthFreq: 250, bedHighpassFreq: 260
  },
  window: {
    name: 'Window Side',
    allowedSurfaces: ['glass', 'tin', 'stone'],
    defaultSurfaces: ['glass'],
    multiSelect: true,
    bed: 58, tone: 1250, foliage: 88, distance: 22, depth: 42,
    patterFreq: 1950, depthFreq: 175, bedHighpassFreq: 165
  },
  roof: {
    name: 'Cozy Roof',
    allowedSurfaces: ['shingles', 'tin'],
    defaultSurfaces: ['shingles', 'tin'],
    multiSelect: true,
    bed: 76, tone: 1150, foliage: 85, distance: 28, depth: 74,
    patterFreq: 1250, depthFreq: 145, bedHighpassFreq: 140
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
    pill.textContent = '🌌 Open Night Sky — Pure crisp rain wash & distant mist';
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
        : (SURFACES[Array.from(activeSurfaces)[0]]?.hint + ' (Multi-select enabled)');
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
      renderLocationSurfaces();
      rebuildRainTrackNow(true);
    });

    surfacesGridEl.appendChild(btn);
  });
}

// --- 9. SAFE TRACK BUILDER (LOCK-SCREEN & LAPTOP-SAFE) ---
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
  clearTimeout(sliderDebounceTimer);
  sliderDebounceTimer = setTimeout(() => {
    rebuildRainTrackNow(true);
  }, 220);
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
      const attack = Math.min(1.0, t / 0.04);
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
    const sL = Math.tanh(chL[i] * 1.9) * 0.98;
    const sR = Math.tanh(chR[i] * 1.9) * 0.98;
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

  requestWakeLock();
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
    renderAlarms();
  });
}

if (testAlarmBtn) {
  testAlarmBtn.addEventListener('click', () => {
    startGentleAlarm(alarms[0]?.id || null, alarmSoundSelect ? alarmSoundSelect.value : 'chimes');
  });
}

// --- 11. HIGH-CONTRAST WEATHER SCENARIO MODIFIERS ---
const WEATHER_MODIFIERS = [
  { name: 'Passing Drizzle',  bedScale: 0.58, toneScale: 0.92, dropScale: 0.65, distOffset: +15, depthScale: 0.65, volScale: 0.85, duration: 42000 },
  { name: 'Steady Shower',    bedScale: 1.00, toneScale: 1.05, dropScale: 1.00, distOffset: 0,   depthScale: 1.00, volScale: 1.00, duration: 55000 },
  { name: 'Heavy Cloudburst', bedScale: 1.32, toneScale: 1.28, dropScale: 1.35, distOffset: -18, depthScale: 1.35, volScale: 1.18, duration: 48000 },
  { name: 'Clearing Drip',    bedScale: 0.42, toneScale: 1.15, dropScale: 1.22, distOffset: -10, depthScale: 0.55, volScale: 0.82, duration: 40000 }
];

function runWeatherCycle() {
  if (!isNaturalCycle) return;
  const baseLoc = LOCATIONS[currentLocation];
  currentPhaseIndex = (currentPhaseIndex + 1 + Math.floor(Math.random() * 2)) % WEATHER_MODIFIERS.length;
  const mod = WEATHER_MODIFIERS[currentPhaseIndex];

  if (phaseLabel) phaseLabel.textContent = `${mod.name} (${baseLoc.name})`;

  const targetBed = Math.min(100, Math.max(25, Math.round(baseLoc.bed * mod.bedScale)));
  const targetTone = Math.min(3000, Math.max(450, Math.round(baseLoc.tone * mod.toneScale)));
  const targetDrop = currentLocation === 'night'
    ? 0
    : Math.min(100, Math.max(20, Math.round(baseLoc.foliage * mod.dropScale)));
  const targetDist = Math.min(95, Math.max(10, Math.round(baseLoc.distance + (mod.distOffset || 0))));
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
      powerBtn.textContent = '▶ Start';
      powerBtn.classList.remove('active');
      releaseWakeLock();
      setupMediaSession();
    } else {
      isPlaying = true;
      primeAlarmPlayerForLockScreen();
      if (!currentRainBlobUrl || !rainPlayer.src) {
        rebuildRainTrackNow(true);
      }
      rainPlayer.volume = getTargetRainVolume();
      const p = rainPlayer.play();
      if (p !== undefined) {
        p.then(() => {
          powerBtn.textContent = '⏹ Pause';
          powerBtn.classList.add('active');
          requestWakeLock();
          setupMediaSession();
        }).catch(() => {
          rebuildRainTrackNow(true);
        });
      }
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
      if (!isPlaying && powerBtn) powerBtn.click();
      runWeatherCycle();
    } else {
      weatherEnvelopeScale = 1.0;
      updateUiLabelsOnly();
      if (phaseLabel) phaseLabel.textContent = `Steady (${LOCATIONS[currentLocation].name})`;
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
        if (phaseLabel) phaseLabel.textContent = 'Custom Mix';
      }
      updateParameters();
    });
  }
});

// --- 13. UNIFIED THEME ENGINE & CANVAS RAIN VISUALIZER ---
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

try {
  currentTheme = localStorage.getItem('gnr_theme') || 'midnight';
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
    localStorage.setItem('gnr_theme', themeKey);
  } catch (e) {}

  const metaEl = document.getElementById('metaThemeColor') || document.querySelector('meta[name="theme-color"]');
  if (metaEl) {
    metaEl.setAttribute('content', cfg.metaColor);
  }

  document.querySelectorAll('.theme-pill').forEach(btn => {
    const isSelected = btn.getAttribute('data-theme') === themeKey;
    btn.classList.toggle('active', isSelected);
    btn.style.borderColor = isSelected ? cfg.cssVars['--accent'] : 'var(--border)';
    btn.style.color = isSelected ? cfg.cssVars['--accent'] : 'var(--text-muted)';
    btn.style.background = isSelected ? cfg.cssVars['--accent-glow'] : 'rgba(255,255,255,0.04)';
  });
}

ensureThemeBarExists();

document.addEventListener('click', (e) => {
  const pill = e.target.closest('.theme-pill');
  if (!pill) return;
  const selected = pill.getAttribute('data-theme');
  if (selected) {
    triggerHaptic([35]);
    applyTheme(selected);
  }
});

applyTheme(currentTheme);

// Single Unified Canvas Rain Visualizer (Supports transparent overlay when GIF BG is active)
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

// --- 15. DISCORD-STYLE AMBIENT GIF WALLPAPER, KLIPY LINK RESOLVER & SEARCH ENGINE ---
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
      id: 'pixel_city_chill',
      title: 'Pixel Aesthetic Rain (GIF)',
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

// Search Bar Elements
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

const TENOR_PUBLIC_KEY = 'LIVDSRZULELA';
const resolvedUrlCache = new Map();

try {
  currentActiveBgUrl = localStorage.getItem('gnr_bg_url') || '';
  currentBgOpacity = Number(localStorage.getItem('gnr_bg_opacity')) || 45;
  const savedFavs = localStorage.getItem('gnr_fav_gifs');
  favoriteGifs = savedFavs ? JSON.parse(savedFavs) : [
    PRESET_GIFS.rain[0],
    PRESET_GIFS.cyber[0],
    PRESET_GIFS.lofi[0]
  ];
} catch (e) {
  favoriteGifs = [PRESET_GIFS.rain[0]];
}

/**
 * Synchronous fast-path for direct image URLs and standard Giphy/Imgur links
 */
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

/**
 * Extracts a human-readable title/query from a Klipy, Tenor, or Giphy URL slug
 * e.g. "https://klipy.com/gifs/minecraft-rain-jIL" -> "Minecraft Rain"
 */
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

/**
 * Async resolver that turns share pages like:
 *   https://klipy.com/gifs/minecraft-rain-jIL
 *   https://tenor.com/view/...
 * into their direct static .gif media URLs.
 */
async function resolveSharePageToDirectGif(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { url: '', title: '' };

  if (resolvedUrlCache.has(trimmed)) {
    return resolvedUrlCache.get(trimmed);
  }

  const fallbackTitle = extractTitleFromGifUrl(trimmed);

  // 1. If already a direct media file (.gif, .webp, .png, .jpg, data:, static.klipy.com, media.giphy.com)
  if (
    /^data:image\//i.test(trimmed) ||
    /\.(gif|webp|png|jpe?g|avif)(\?.*)?$/i.test(trimmed) ||
    /static\.klipy\.com|media\d*\.giphy\.com|media\d*\.tenor\.com|images\.unsplash\.com/i.test(trimmed)
  ) {
    const res = { url: trimmed, title: fallbackTitle };
    resolvedUrlCache.set(trimmed, res);
    return res;
  }

  // 2. Synchronous Giphy / Imgur conversion
  const syncNormalized = normalizeDirectGifUrl(trimmed);
  if (syncNormalized !== trimmed) {
    const res = { url: syncNormalized, title: fallbackTitle };
    resolvedUrlCache.set(trimmed, res);
    return res;
  }

  // 3. Scrape OpenGraph / static.klipy.com / media.tenor.com via CORS-friendly resolvers
  const proxyAttempts = [
    async () => {
      const res = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(trimmed)}`);
      if (!res.ok) throw new Error('Microlink failed');
      const json = await res.json();
      const imgUrl = json?.data?.image?.url || json?.data?.logo?.url;
      const pageTitle = json?.data?.title ? json.data.title.replace(/\s*[-|].*$/, '').trim() : fallbackTitle;
      if (imgUrl && /^https?:\/\//i.test(imgUrl)) {
        return { url: imgUrl, title: pageTitle || fallbackTitle };
      }
      throw new Error('No image in Microlink');
    },
    async () => {
      const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(trimmed)}`);
      if (!res.ok) throw new Error('AllOrigins failed');
      const data = await res.json();
      const html = data?.contents || '';
      const klipyMatch = html.match(/https:\/\/static\.klipy\.com\/ii\/[a-zA-Z0-9/_-]+\.(?:gif|webp)/i);
      if (klipyMatch) return { url: klipyMatch[0], title: fallbackTitle };

      const tenorMatch = html.match(/https:\/\/media\d*\.tenor\.com\/[a-zA-Z0-9/_-]+\.gif/i);
      if (tenorMatch) return { url: tenorMatch[0], title: fallbackTitle };

      const ogMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (ogMatch && ogMatch[1]) return { url: ogMatch[1], title: fallbackTitle };

      throw new Error('No direct GIF match in HTML');
    },
    async () => {
      const res = await fetch(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(trimmed)}`);
      if (!res.ok) throw new Error('CodeTabs failed');
      const html = await res.text();
      const klipyMatch = html.match(/https:\/\/static\.klipy\.com\/ii\/[a-zA-Z0-9/_-]+\.(?:gif|webp)/i);
      if (klipyMatch) return { url: klipyMatch[0], title: fallbackTitle };

      const ogMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
      if (ogMatch && ogMatch[1]) return { url: ogMatch[1], title: fallbackTitle };

      throw new Error('No match in CodeTabs');
    }
  ];

  for (const attempt of proxyAttempts) {
    try {
      const resolved = await attempt();
      if (resolved && resolved.url) {
        resolvedUrlCache.set(trimmed, resolved);
        return resolved;
      }
    } catch (e) {}
  }

  // 4. Smart Slug Keyword Fallback (e.g. "minecraft-rain-jIL" -> searches "Minecraft Rain")
  if (fallbackTitle && fallbackTitle !== 'Custom Link GIF') {
    const searchHits = await fetchOnlineGifs(fallbackTitle, 1);
    if (searchHits.length > 0) {
      const resolved = { url: searchHits[0].url, title: `${fallbackTitle} (GIF)` };
      resolvedUrlCache.set(trimmed, resolved);
      return resolved;
    }
  }

  return { url: trimmed, title: fallbackTitle };
}

/**
 * Queries Tenor GIF API with automatic URL link detection & offline fallback
 */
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
  const url = `https://g.tenor.com/v1/search?q=${q}&key=${TENOR_PUBLIC_KEY}&limit=${limit}&media_filter=minimal`;

  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Status ${res.status}`);
    const data = await res.json();
    if (!data.results || !Array.isArray(data.results)) return [];

    return data.results.map((item, idx) => {
      const media = item.media && item.media[0];
      const fullGif = media?.gif?.url || item.url;
      const thumbGif = media?.tinygif?.url || media?.nanogif?.url || fullGif;
      return {
        id: `tenor_${item.id || idx}`,
        title: item.content_description || item.title || trimmed,
        url: fullGif,
        thumb: thumbGif
      };
    });
  } catch (err) {
    const lower = trimmed.toLowerCase();
    return Object.values(PRESET_GIFS).flat().filter(item =>
      item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower)
    );
  }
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
    localStorage.setItem('gnr_bg_url', currentActiveBgUrl);
    localStorage.setItem('gnr_bg_opacity', String(currentBgOpacity));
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
    localStorage.setItem('gnr_fav_gifs', JSON.stringify(favoriteGifs));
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

// --- 16. SECURE INITIALIZATION ---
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
rebuildRainTrackNow(false);
// =========================================================================
// GENTLE NIGHT RAIN - CONTINUOUS AUDIO & NON-STOPPING ALARM ENGINE
// =========================================================================

// Clear any stale Service Worker caches so updates apply immediately
if ('caches' in window) {
  caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
}

// --- 1. NATIVE HARDWARE AUDIO PLAYERS (DESKTOP & LOCK-SCREEN SAFE) ---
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
rainPlayer.setAttribute('playsinline', '');
rainPlayer.setAttribute('webkit-playsinline', '');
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
alarmPlayer.setAttribute('playsinline', '');
alarmPlayer.setAttribute('webkit-playsinline', '');
alarmPlayer.preload = 'auto';
alarmPlayer.style.display = 'none';

// Persistent Blob references
let currentRainBlob = null;
let currentRainBlobUrl = null;
let previousRainBlobUrl = null;

let currentAlarmBlob = null;
let currentAlarmBlobUrl = null;

let isAudioUnlocked = false;
let pendingHiddenRebuild = false;

const SAMPLE_RATE = 16000;
const BLOCK_SECONDS = 30.0;
const CHAIN_BLOCKS = 10;

// --- 2. SEAMLESS CIRCULAR WAV GENERATOR ---
function generateSeamlessRainWavBlob(params) {
  const sr = SAMPLE_RATE;
  const numSamples = Math.floor(sr * BLOCK_SECONDS);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const bedNorm = (params.bed || 70) / 100;
  const toneHz = params.tone || 1000;
  const foliageNorm = params.isNone ? 0 : ((params.foliage || 70) / 100);
  const distNorm = (params.distance || 50) / 100;
  const depthNorm = (params.depth || 50) / 100;

  const distAtten = 1.0 - (distNorm * 0.40);
  const masterBoost = 1.35;

  const fadeSamples = Math.floor(sr * 1.5);
  const totalGen = numSamples + fadeSamples;

  let b0L = 0, b1L = 0, b2L = 0, b3L = 0, lpL = 0, hpL = 0, depthLpL = 0;
  let b0R = 0, b1R = 0, b2R = 0, b3R = 0, lpR = 0, hpR = 0, depthLpR = 0;

  const toneAlpha = Math.min(0.88, Math.max(0.08, (2 * Math.PI * toneHz) / (sr + 2 * Math.PI * toneHz)));
  const hpFreq = params.bedHighpassFreq || 210;
  const hpAlpha = Math.min(0.5, Math.max(0.02, (2 * Math.PI * hpFreq) / (sr + 2 * Math.PI * hpFreq)));
  const dFreq = params.depthFreq || 240;
  const depthAlpha = Math.min(0.5, Math.max(0.02, (2 * Math.PI * dFreq) / (sr + 2 * Math.PI * dFreq)));

  const washGain = bedNorm * 0.165;
  const depthGain = depthNorm * 0.185;

  for (let i = 0; i < totalGen; i++) {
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
    const sampleL = (lpL * washGain) + (depthLpL * depthGain);

    b0R = 0.99886 * b0R + wR * 0.0555179;
    b1R = 0.99332 * b1R + wR * 0.0750759;
    b2R = 0.96900 * b2R + wR * 0.1538520;
    b3R = 0.86650 * b3R + wR * 0.3104856;
    const pinkR = b0R + b1R + b2R + b3R + wR * 0.45;

    hpR = hpR + hpAlpha * (pinkR - hpR);
    lpR = lpR + toneAlpha * ((pinkR - hpR) - lpR);
    depthLpR = depthLpR + depthAlpha * (pinkR - depthLpR);
    const sampleR = (lpR * washGain) + (depthLpR * depthGain);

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

  const airDamp = 1.0 - (distNorm * 0.38);

  function addCircularModalStrike(startIdx, startFreq, endFreq, decaySec, amp, gainL, gainR) {
    const samples = Math.floor(sr * decaySec * 2.4);
    const f0 = startFreq * airDamp;
    const f1 = endFreq * airDamp;
    let phase = 0;

    for (let i = 0; i < samples; i++) {
      const idx = (startIdx + i) % numSamples;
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

  if (!params.isNone && foliageNorm > 0.01) {
    const numPatterGrains = Math.floor(4500 * foliageNorm);
    for (let n = 0; n < numPatterGrains; n++) {
      const startIdx = Math.floor(Math.random() * numSamples);
      const len = Math.floor(sr * (0.004 + Math.random() * 0.006));
      const pan = Math.random();
      const amp = (0.018 + Math.random() * 0.036) * foliageNorm * distAtten;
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

    const activeList = Array.from(params.surfaces || []);
    const countScale = activeList.length > 1 ? (1 / Math.sqrt(activeList.length)) : 1.0;
    const baseSurfaceGain = foliageNorm * distAtten * countScale;

    activeList.forEach(surfKey => {
      if (surfKey === 'foliage') {
        const hits = Math.floor(720 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.80;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + Math.random() * 0.65) * baseSurfaceGain;
          const baseLeaf = 580 + Math.random() * 440;

          addCircularModalStrike(startIdx, baseLeaf, baseLeaf * 0.42, 0.026, 0.145 * vel, gainL, gainR);

          const rustleSamples = Math.floor(sr * 0.012);
          for (let r = 0; r < rustleSamples; r++) {
            const rIdx = (startIdx + r) % numSamples;
            const rEnv = Math.sin((r / rustleSamples) * Math.PI) * Math.exp(-(r / rustleSamples) * 2.5);
            const rNoise = (Math.random() * 2 - 1) * 0.045 * vel * rEnv * airDamp;
            chL[rIdx] += rNoise * gainL;
            chR[rIdx] += rNoise * gainR;
          }

          if (Math.random() < 0.68) {
            const delaySec = 0.070 + Math.random() * 0.060;
            const dropStart = (startIdx + Math.floor(sr * delaySec)) % numSamples;
            const fStart = 490 + Math.random() * 360;
            addCircularModalStrike(dropStart, fStart, fStart * 1.35, 0.032, 0.105 * vel, gainL, gainR);
          }
        }
      } else if (surfKey === 'puddle') {
        const hits = Math.floor(550 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.75;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.4 + Math.random() * 0.6) * baseSurfaceGain;
          const entryFreq = 400 + Math.random() * 260;

          addCircularModalStrike(startIdx, entryFreq, entryFreq * 0.5, 0.015, 0.105 * vel, gainL, gainR);

          const bubbleStart = (startIdx + Math.floor(sr * 0.0035)) % numSamples;
          const startFreq = 300 + Math.random() * 120;
          const endFreq = startFreq * (1.48 + Math.random() * 0.42);
          addCircularModalStrike(bubbleStart, startFreq, endFreq, 0.038, 0.155 * vel, gainL, gainR);
        }
      } else if (surfKey === 'glass') {
        const hits = Math.floor(800 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.65;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (Math.pow(Math.random(), 1.4) * 0.85 + 0.15) * baseSurfaceGain;
          const glassFreq = 1750 + Math.random() * 1150;

          addCircularModalStrike(startIdx, glassFreq, glassFreq * 0.62, 0.012, 0.135 * vel, gainL, gainR);

          const frameFreq = 560 + Math.random() * 300;
          addCircularModalStrike(startIdx, frameFreq, frameFreq * 0.55, 0.018, 0.110 * vel, gainL, gainR);
        }
      } else if (surfKey === 'tin') {
        const hits = Math.floor(680 * foliageNorm);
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
          const strikePingFreq = 2200 * airDamp;
          const metalSamples = Math.floor(sr * 0.068);

          for (let i = 0; i < metalSamples; i++) {
            const idx = (startIdx + i) % numSamples;
            const t = i / sr;
            const attack = Math.min(1.0, t / 0.0015);
            const env1 = attack * Math.exp(-t / 0.022);
            const env2 = attack * Math.exp(-t / 0.014);
            const env3 = attack * Math.exp(-t / 0.009);
            const envPing = attack * Math.exp(-t / 0.0035);
            const metalWave = (
              Math.sin(2 * Math.PI * f1 * t) * 0.50 * env1 +
              Math.sin(2 * Math.PI * f2 * t) * 0.28 * env2 +
              Math.sin(2 * Math.PI * f3 * t) * 0.14 * env3 +
              Math.sin(2 * Math.PI * strikePingFreq * t) * 0.12 * envPing
            ) * 0.165 * vel;
            chL[idx] += metalWave * gainL;
            chR[idx] += metalWave * gainR;
          }
        }
      } else if (surfKey === 'stone') {
        const hits = Math.floor(720 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.70;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + Math.random() * 0.65) * baseSurfaceGain;
          const stoneFreq = 650 + Math.random() * 420;

          addCircularModalStrike(startIdx, stoneFreq, stoneFreq * 0.45, 0.015, 0.145 * vel, gainL, gainR);

          const wetFreq = 1280 + Math.random() * 680;
          addCircularModalStrike(startIdx, wetFreq, wetFreq * 0.65, 0.010, 0.095 * vel, gainL, gainR);
        }
      } else if (surfKey === 'shingles') {
        const hits = Math.floor(880 * foliageNorm);
        for (let n = 0; n < hits; n++) {
          const startIdx = Math.floor(Math.random() * numSamples);
          const pan = (Math.random() * 2 - 1) * 0.85;
          const gainL = Math.cos((pan + 1) * Math.PI / 4);
          const gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + Math.random() * 0.65) * baseSurfaceGain;
          const shingleFreq = 740 + Math.random() * 480;

          addCircularModalStrike(startIdx, shingleFreq, shingleFreq * 0.48, 0.020, 0.135 * vel, gainL, gainR);

          const rafterFreq = 180 + Math.random() * 130;
          addCircularModalStrike(startIdx, rafterFreq, rafterFreq * 0.62, 0.038, 0.175 * vel, gainL, gainR);
        }
      }
    });
  }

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

  for (let i = 0; i < numSamples; i++) {
    const sL = Math.tanh(chL[i] * masterBoost * 1.75) * 0.98;
    const sR = Math.tanh(chR[i] * masterBoost * 1.75) * 0.98;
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

// --- 3. SAFE VOLUME CALCULATION (DUCKING FLOOR >= 0.22) ---
let weatherEnvelopeScale = 1.0;

function getTargetRainVolume() {
  const masterVal = masterSlider ? Number(masterSlider.value) : 75;
  const norm = Math.max(0.04, Math.min(1.0, masterVal / 100));
  const boostedVol = Math.min(1.0, Math.pow(norm, 0.7) * weatherEnvelopeScale);

  if (isMaxVolPreview) {
    return Math.max(0.22, boostedVol * 0.22);
  }
  if (isAlarmRinging) {
    const swellProgress = getAlarmSwellProgress();
    const duck = Math.max(0.22, 1.0 - swellProgress * 0.78);
    return Math.max(0.22, boostedVol * duck);
  }
  return Math.max(0.04, boostedVol);
}

// --- 4. HARDENED AUDIO WATCHDOGS (DESKTOP + MOBILE) ---
let isSwappingRainSource = false;

function ensureRainPlaying() {
  if (!isPlaying || isSwappingRainSource) return;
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
  if (isPlaying && !isSwappingRainSource) {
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
  if (isPlaying) setTimeout(ensureRainPlaying, 100);
});

rainPlayer.addEventListener('waiting', () => {
  if (isPlaying) setTimeout(ensureRainPlaying, 150);
});

rainPlayer.addEventListener('error', () => {
  if (isPlaying && !isSwappingRainSource) {
    setTimeout(() => rebuildRainTrackNow(true), 200);
  }
});

rainPlayer.addEventListener('playing', () => {
  if (previousRainBlobUrl && previousRainBlobUrl !== currentRainBlobUrl) {
    const urlToRevoke = previousRainBlobUrl;
    previousRainBlobUrl = null;
    setTimeout(() => {
      try { URL.revokeObjectURL(urlToRevoke); } catch (e) {}
    }, 5000);
  }
  setupMediaSession();
});

rainPlayer.addEventListener('timeupdate', () => {
  if (rainPlayer.duration && rainPlayer.currentTime > rainPlayer.duration - 0.35) {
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
        artist: 'Continuous Spatial Rain & Smart Alarm',
        album: 'Ambient Sleep Space'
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

// --- 5. WAKE LOCK & HAPTICS ---
let wakeLockSentinel = null;
let wakeLockActive = false;
const wakeLockBtn = document.getElementById('wakeLockBtn');

async function requestWakeLock() {
  if ('wakeLock' in navigator && document.visibilityState === 'visible') {
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockActive = true;
      if (wakeLockBtn) {
        wakeLockBtn.textContent = '⚡ Screen: ON';
        wakeLockBtn.classList.add('active-dark');
      }
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockActive = false;
        if (wakeLockBtn) {
          wakeLockBtn.textContent = '🔋 Sleep: OK';
          wakeLockBtn.classList.remove('active-dark');
        }
      });
    } catch (err) {}
  }
}

function releaseWakeLock() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
  wakeLockActive = false;
  if (wakeLockBtn) {
    wakeLockBtn.textContent = '🔋 Sleep: OK';
    wakeLockBtn.classList.remove('active-dark');
  }
}

if (wakeLockBtn) {
  wakeLockBtn.addEventListener('click', () => {
    if (wakeLockActive) releaseWakeLock();
    else requestWakeLock();
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (isPlaying) {
      requestWakeLock();
      if (pendingHiddenRebuild) {
        pendingHiddenRebuild = false;
        rebuildRainTrackNow(true);
      } else {
        ensureRainPlaying();
      }
    }
  } else {
    ensureRainPlaying();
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

// --- 7. MULTI-ALARM MANAGER & CLOCK ---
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
    renderAlarms();
    if (!isPlaying && powerBtn) {
      powerBtn.click();
    }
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

// --- 8. PHYSICAL SURFACES & LOCATIONS ---
let isPlaying = false;
let isDimmed = false;
let currentLocation = 'night';
let activeSurfaces = new Set(['none']);
let isNaturalCycle = false;
let weatherCycleTimer = null;
let currentPhaseIndex = 1;

const SURFACES = {
  none: { id: 'none', label: '🌌 Open Night Air', hint: 'No Close Surface (Pure Atmospheric Wash)' },
  foliage: { id: 'foliage', label: '🌿 Wet Foliage', hint: 'Soft Broadleaf Drips & Canopy Taps' },
  puddle: { id: 'puddle', label: '🌊 Forest Puddle', hint: 'Liquid Water Cavity Plops & Ripples' },
  glass: { id: 'glass', label: '🪟 Window Glass', hint: 'Soft Damped Pane Ticks (Cozy Room Interior)' },
  tin: { id: 'tin', label: '🥫 Roof Tin', hint: 'Resonant Corrugated Metal Overhang Drops' },
  stone: { id: 'stone', label: '🪨 Stone Slab', hint: 'Damped Wet Ledge Stone Drops' },
  shingles: { id: 'shingles', label: '🪨 Shingles', hint: 'Warm Overhead Slate Shingle & Rafter Thuds' }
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
    bed: 60, tone: 720, foliage: 76, distance: 40, depth: 38,
    patterFreq: 1450, depthFreq: 210, bedHighpassFreq: 180
  },
  roof: {
    name: 'Cozy Roof',
    allowedSurfaces: ['shingles', 'tin'],
    defaultSurfaces: ['shingles'],
    multiSelect: false,
    bed: 74, tone: 860, foliage: 76, distance: 50, depth: 62,
    patterFreq: 950, depthFreq: 180, bedHighpassFreq: 160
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
    pill.textContent = '🌌 Open Night Sky — Pure distant rain wash (No surface impacts)';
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
        : (SURFACES[Array.from(activeSurfaces)[0]]?.hint + ' (Multi-select enabled)');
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
      renderLocationSurfaces();
      rebuildRainTrackNow(true);
    });

    surfacesGridEl.appendChild(btn);
  });
}

// --- 9. SAFE TRACK BUILDER (LOCK-SCREEN & LAPTOP-SAFE) ---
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
    master: masterSlider ? Number(masterSlider.value) : 75,
    bed: bedSlider ? Number(bedSlider.value) : loc.bed,
    tone: toneSlider ? Number(toneSlider.value) : loc.tone,
    foliage: foliageSlider ? Number(foliageSlider.value) : loc.foliage,
    distance: distanceSlider ? Number(distanceSlider.value) : loc.distance,
    depth: depthSlider ? Number(depthSlider.value) : loc.depth,
    isNone: isNone,
    surfaces: activeSurfaces,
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
      }).catch(err => {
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
  clearTimeout(sliderDebounceTimer);
  sliderDebounceTimer = setTimeout(() => {
    rebuildRainTrackNow(true);
  }, 240);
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
  requestWakeLock();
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
    renderAlarms();
  });
}

if (testAlarmBtn) {
  testAlarmBtn.addEventListener('click', () => {
    startGentleAlarm(alarms[0]?.id || null, alarmSoundSelect ? alarmSoundSelect.value : 'chimes');
  });
}

// --- 11. WEATHER SCENARIO MODIFIERS ---
const WEATHER_MODIFIERS = [
  { name: 'Passing Drizzle', bedScale: 0.65, toneScale: 0.85, dropScale: 0.70, depthScale: 0.75, volScale: 0.82, duration: 45000 },
  { name: 'Steady Shower', bedScale: 1.00, toneScale: 1.00, dropScale: 1.00, depthScale: 1.00, volScale: 1.00, duration: 60000 },
  { name: 'Heavy Cloudburst', bedScale: 1.18, toneScale: 1.12, dropScale: 1.25, depthScale: 1.20, volScale: 1.12, duration: 50000 },
  { name: 'Clearing Drip', bedScale: 0.55, toneScale: 0.90, dropScale: 1.15, depthScale: 0.65, volScale: 0.76, duration: 45000 }
];

function runWeatherCycle() {
  if (!isNaturalCycle) return;
  const baseLoc = LOCATIONS[currentLocation];
  currentPhaseIndex = (currentPhaseIndex + 1 + Math.floor(Math.random() * 2)) % WEATHER_MODIFIERS.length;
  const mod = WEATHER_MODIFIERS[currentPhaseIndex];

  if (phaseLabel) phaseLabel.textContent = `${mod.name}`;

  const targetBed = Math.min(100, Math.max(30, Math.round(baseLoc.bed * mod.bedScale)));
  const targetTone = Math.min(3000, Math.max(400, Math.round(baseLoc.tone * mod.toneScale)));
  const targetDrop = currentLocation === 'night'
    ? 0
    : Math.min(100, Math.max(20, Math.round(baseLoc.foliage * mod.dropScale)));
  const targetDepth = Math.min(100, Math.max(15, Math.round(baseLoc.depth * mod.depthScale)));

  if (bedSlider) bedSlider.value = targetBed;
  if (toneSlider) toneSlider.value = targetTone;
  if (foliageSlider) foliageSlider.value = targetDrop;
  if (depthSlider) depthSlider.value = targetDepth;

  weatherEnvelopeScale = mod.volScale;
  updateUiLabelsOnly();

  if (document.visibilityState === 'visible') {
    rebuildRainTrackNow(false);
  } else {
    pendingHiddenRebuild = true;
  }

  const jitter = (Math.random() * 10000) - 5000;
  weatherCycleTimer = setTimeout(runWeatherCycle, mod.duration + jitter);
}

// --- 12. UI EVENT LISTENERS ---
if (powerBtn) {
  powerBtn.addEventListener('click', () => {
    triggerHaptic([50]);
    if (isPlaying) {
      isPlaying = false;
      rainPlayer.pause();
      powerBtn.textContent = '▶ Start';
      powerBtn.classList.remove('active');
      releaseWakeLock();
      setupMediaSession();
    } else {
      isPlaying = true;
      primeAlarmPlayerForLockScreen();
      if (!currentRainBlobUrl || !rainPlayer.src) {
        rebuildRainTrackNow(true);
      }
      rainPlayer.volume = getTargetRainVolume();
      const p = rainPlayer.play();
      if (p !== undefined) {
        p.then(() => {
          powerBtn.textContent = '⏹ Pause';
          powerBtn.classList.add('active');
          requestWakeLock();
          setupMediaSession();
        }).catch(err => {
          rebuildRainTrackNow(true);
        });
      }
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
      if (!isPlaying && powerBtn) powerBtn.click();
      runWeatherCycle();
    } else {
      weatherEnvelopeScale = 1.0;
      updateUiLabelsOnly();
      if (phaseLabel) phaseLabel.textContent = `Steady (${LOCATIONS[currentLocation].name})`;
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
        if (phaseLabel) phaseLabel.textContent = 'Custom Mix';
      }
      updateParameters();
    });
  }
});

// --- 13. UNIFIED THEME ENGINE & CANVAS RAIN VISUALIZER ---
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

try {
  currentTheme = localStorage.getItem('gnr_theme') || 'midnight';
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
    localStorage.setItem('gnr_theme', themeKey);
  } catch (e) {}

  const metaEl = document.getElementById('metaThemeColor') || document.querySelector('meta[name="theme-color"]');
  if (metaEl) {
    metaEl.setAttribute('content', cfg.metaColor);
  }

  document.querySelectorAll('.theme-pill').forEach(btn => {
    const isSelected = btn.getAttribute('data-theme') === themeKey;
    btn.classList.toggle('active', isSelected);
    btn.style.borderColor = isSelected ? cfg.cssVars['--accent'] : 'var(--border)';
    btn.style.color = isSelected ? cfg.cssVars['--accent'] : 'var(--text-muted)';
    btn.style.background = isSelected ? cfg.cssVars['--accent-glow'] : 'rgba(255,255,255,0.04)';
  });
}

ensureThemeBarExists();

document.addEventListener('click', (e) => {
  const pill = e.target.closest('.theme-pill');
  if (!pill) return;
  const selected = pill.getAttribute('data-theme');
  if (selected) {
    triggerHaptic([35]);
    applyTheme(selected);
  }
});

applyTheme(currentTheme);

// Single Unified Canvas Rain Visualizer (Supports transparent overlay when GIF BG is active)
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

// --- 15. DISCORD-STYLE AMBIENT GIF WALLPAPER, LIVE SEARCH & FAVORITES ENGINE ---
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
      id: 'cyber_edgerunners',
      title: 'Night City Neon Alley',
      url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=900&q=80',
      thumb: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=400&q=60'
    }
  ],
  pixel: [
    {
      id: 'pixel_city_chill',
      title: 'Pixel Aesthetic Rain (GIF)',
      url: 'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif',
      thumb: 'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif'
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

// Search Bar Elements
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

// Tenor v1 public client key (supports CORS on GitHub Pages without user registration)
const TENOR_PUBLIC_KEY = 'LIVDSRZULELA';

try {
  currentActiveBgUrl = localStorage.getItem('gnr_bg_url') || '';
  currentBgOpacity = Number(localStorage.getItem('gnr_bg_opacity')) || 45;
  const savedFavs = localStorage.getItem('gnr_fav_gifs');
  favoriteGifs = savedFavs ? JSON.parse(savedFavs) : [
    PRESET_GIFS.rain[0],
    PRESET_GIFS.cyber[0],
    PRESET_GIFS.lofi[0]
  ];
} catch (e) {
  favoriteGifs = [PRESET_GIFS.rain[0]];
}

/**
 * Resolves Giphy/Tenor page URLs into direct media links if a user pastes a share link
 */
function normalizeDirectGifUrl(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  // Convert Giphy page links like https://giphy.com/gifs/name-ID to direct media link
  const giphyMatch = trimmed.match(/giphy\.com\/gifs\/(?:.*-)?([a-zA-Z0-9]+)$/i);
  if (giphyMatch && giphyMatch[1]) {
    return `https://media.giphy.com/media/${giphyMatch[1]}/giphy.gif`;
  }
  return trimmed;
}

/**
 * Queries Tenor GIF API with automatic local fuzzy fallback when offline
 */
async function fetchOnlineGifs(query, limit = 24) {
  if (!query || !query.trim()) return [];
  const q = encodeURIComponent(query.trim());
  const url = `https://g.tenor.com/v1/search?q=${q}&key=${TENOR_PUBLIC_KEY}&limit=${limit}&media_filter=minimal`;

  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Status ${res.status}`);
    const data = await res.json();
    if (!data.results || !Array.isArray(data.results)) return [];

    return data.results.map((item, idx) => {
      const media = item.media && item.media[0];
      const fullGif = media?.gif?.url || item.url;
      const thumbGif = media?.tinygif?.url || media?.nanogif?.url || fullGif;
      return {
        id: `tenor_${item.id || idx}`,
        title: item.content_description || item.title || query.trim(),
        url: fullGif,
        thumb: thumbGif
      };
    });
  } catch (err) {
    // Offline fallback: search through local curated presets
    const lower = query.toLowerCase();
    return Object.values(PRESET_GIFS).flat().filter(item =>
      item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower)
    );
  }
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
    localStorage.setItem('gnr_bg_url', currentActiveBgUrl);
    localStorage.setItem('gnr_bg_opacity', String(currentBgOpacity));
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
    localStorage.setItem('gnr_fav_gifs', JSON.stringify(favoriteGifs));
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
      gifGrid.innerHTML = `<div class="gif-empty-notice">No GIFs found for "${activeSearchQuery}". Try keywords like <em>anime rain, lofi bedroom, cyberpunk, pixel</em>.</div>`;
    } else {
      gifGrid.innerHTML = `<div class="gif-empty-notice">No favorites yet! Tap 🤍 on any GIF or search above to bookmark wallpapers.</div>`;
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

if (applyCustomGifBtn && customGifInput) {
  applyCustomGifBtn.addEventListener('click', () => {
    const url = normalizeDirectGifUrl(customGifInput.value);
    if (!url) return;
    triggerHaptic([40]);
    applyWallpaperBackground(url, currentBgOpacity);
    customGifInput.value = '';
    renderCurrentGifGrid();
  });
}

if (favCustomGifBtn && customGifInput) {
  favCustomGifBtn.addEventListener('click', () => {
    const url = normalizeDirectGifUrl(customGifInput.value);
    if (!url) return;
    triggerHaptic([50]);
    toggleFavorite({
      title: 'Custom Link GIF',
      url: url,
      thumb: url
    });
    applyWallpaperBackground(url, currentBgOpacity);
    customGifInput.value = '';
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

// --- 16. SECURE INITIALIZATION ---
renderAlarms();
updateClockAndCheckAlarms();
renderLocationSurfaces();
updateUiLabelsOnly();
applyWallpaperBackground(currentActiveBgUrl, currentBgOpacity);
startBackgroundWorkerClock();
rebuildRainTrackNow(false);
