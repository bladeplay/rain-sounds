// =========================================================================
// 1. AUDIO-DSP.JS - 24kHz SPATIAL RAIN, SURFACES & N-WAVE THUNDER SYNTHESIS
// =========================================================================

const SAMPLE_RATE = 24000;
const BLOCK_SECONDS = 20.0;
const CHAIN_BLOCKS = 18; // 6-minute chained loop for mobile lock-screen stability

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

const WEATHER_MODIFIERS = [
  { name: 'Light Passing Mist',  bedScale: 0.48, toneScale: 0.78, dropScale: 0.55, distOffset: +22, depthScale: 0.65, volScale: 0.82, duration: 42000 },
  { name: 'Steady Night Shower', bedScale: 1.00, toneScale: 1.00, dropScale: 1.00, distOffset: 0,   depthScale: 1.00, volScale: 1.00, duration: 55000 },
  { name: 'Heavy Downpour',      bedScale: 1.35, toneScale: 1.25, dropScale: 1.30, distOffset: -18, depthScale: 1.40, volScale: 1.15, duration: 48000 },
  { name: 'Post-Storm Drips',    bedScale: 0.32, toneScale: 0.85, dropScale: 1.25, distOffset: -14, depthScale: 0.60, volScale: 0.86, duration: 40000 }
];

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

/**
 * Generates an on-demand 3D stereo thunderclap WAV blob
 */
function generateThunderStrikeWavBlob(mode = 'rolling', distVal = 45, depthVal = 65) {
  const sr = SAMPLE_RATE;
  const dur = mode === 'storm' ? 8.5 : (mode === 'rolling' ? 8.0 : 7.5);
  const numSamples = Math.floor(sr * dur);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  synthesizePhysicalThunderIntoBuffers(chL, chR, sr, 0, mode, distVal / 100, depthVal / 100, false);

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

/**
 * Generates the 6-minute seamless circular rain + surface + embedded thunder WAV blob
 */
function generateSeamlessRainWavBlob(params) {
  const sr = SAMPLE_RATE;
  const numSamples = Math.floor(sr * BLOCK_SECONDS);
  const chL = new Float32Array(numSamples);
  const chR = new Float32Array(numSamples);

  const locKey = params.location || 'night';
  const thunderMode = params.thunderMode || 'off';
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

  let washLowpassMult = 1.0, washGainMult = 1.0, chamberFreq = 420;
  let chamberGainMult = 0.08, subDepthMult = 1.0, stereoCrossMix = 0.0;
  let breezeDepth = 0.08, breezeSpeed = 1;

  if (locKey === 'night') {
    washLowpassMult = 1.25; washGainMult = 1.15; chamberFreq = 320;
    chamberGainMult = 0.05; subDepthMult = 1.35; stereoCrossMix = 0.0;
    breezeDepth = 0.14; breezeSpeed = 1;
  } else if (locKey === 'canopy') {
    washLowpassMult = 1.35; washGainMult = 0.82; chamberFreq = 680;
    chamberGainMult = 0.09; subDepthMult = 0.85; stereoCrossMix = 0.08;
    breezeDepth = 0.24; breezeSpeed = 3;
  } else if (locKey === 'window') {
    washLowpassMult = 0.52; washGainMult = 0.58; chamberFreq = 360;
    chamberGainMult = 0.16; subDepthMult = 0.95; stereoCrossMix = 0.28;
    breezeDepth = 0.05; breezeSpeed = 1;
  } else if (locKey === 'roof') {
    washLowpassMult = 0.68; washGainMult = 0.72; chamberFreq = 195;
    chamberGainMult = 0.26; subDepthMult = 1.45; stereoCrossMix = 0.22;
    breezeDepth = 0.09; breezeSpeed = 2;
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
      chL[fadeIdx] = (chL[fadeIdx] * Math.sin(theta)) + (sampleL * Math.cos(theta));
      chR[fadeIdx] = (chR[fadeIdx] * Math.sin(theta)) + (sampleR * Math.cos(theta));
    }
  }

  function addPhysicalDrop(startIdx, startFreq, endFreq, decaySec, amp, gainL, gainR, snapMix = 0) {
    const samples = Math.floor(sr * decaySec * 2.3);
    const f0 = Math.min(sr * 0.44, startFreq * airDamp);
    const f1 = Math.min(sr * 0.44, endFreq * airDamp);
    const attackSamples = Math.max(4, Math.floor(sr * 0.0018));
    const snapSamples = Math.floor(sr * 0.0022);
    const decayStep = Math.exp(-1 / (sr * decaySec * 0.40));
    let envDecay = 1.0, phase = 0, snapLp = 0;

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
      let phase = 0, envDecay = 1.0;
      const decayStep = Math.exp(-3.1 / len);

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
          const gainL = Math.cos((pan + 1) * Math.PI / 4), gainR = Math.sin((pan + 1) * Math.PI / 4);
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
          const gainL = Math.cos((pan + 1) * Math.PI / 4), gainR = Math.sin((pan + 1) * Math.PI / 4);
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
          const gainL = Math.cos((pan + 1) * Math.PI / 4), gainR = Math.sin((pan + 1) * Math.PI / 4);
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
          const gainL = Math.cos((pan + 1) * Math.PI / 4), gainR = Math.sin((pan + 1) * Math.PI / 4);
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
          const gainL = Math.cos((pan + 1) * Math.PI / 4), gainR = Math.sin((pan + 1) * Math.PI / 4);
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
          const gainL = Math.cos((pan + 1) * Math.PI / 4), gainR = Math.sin((pan + 1) * Math.PI / 4);
          const vel = (0.35 + 0.65 * Math.pow(Math.random(), 1.25)) * baseSurfaceGain;
          const shingleFreq = 580 + Math.random() * 380;
          addPhysicalDrop(startIdx, shingleFreq, shingleFreq * 0.46, 0.020, 0.15 * vel, gainL, gainR, 0.45);
          const rafterFreq = 115 + Math.random() * 95;
          addPhysicalDrop(startIdx, rafterFreq, rafterFreq * 0.58, 0.055, 0.25 * vel, gainL, gainR, 0);
        }
      }
    });
  }

  let verbMix = 0.15, d1Sec = 0.024, d2Sec = 0.052, revAlpha = 0.28;
  if (locKey === 'window') {
    verbMix = 0.24 + (depthNorm * 0.16); d1Sec = 0.013; d2Sec = 0.029; revAlpha = 0.22;
  } else if (locKey === 'roof') {
    verbMix = 0.28 + (depthNorm * 0.20); d1Sec = 0.019; d2Sec = 0.043; revAlpha = 0.18;
  } else if (locKey === 'canopy') {
    verbMix = 0.20 + (depthNorm * 0.18) + (distNorm * 0.12); d1Sec = 0.033; d2Sec = 0.071; revAlpha = 0.36;
  } else {
    verbMix = 0.14 + (depthNorm * 0.18) + (distNorm * 0.14); d1Sec = 0.041; d2Sec = 0.089; revAlpha = 0.25;
  }

  const delay1 = Math.floor(sr * d1Sec), delay2 = Math.floor(sr * d2Sec);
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

  // Embedded lock-screen physical thunder
  if (thunderMode !== 'off') {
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

  const numChannels = 2, blockAlign = numChannels * 2;
  const singleChunkByteSize = numSamples * blockAlign;
  const totalDataByteSize = singleChunkByteSize * CHAIN_BLOCKS;

  const headerBuffer = new ArrayBuffer(44);
  const view = new DataView(headerBuffer);
  const writeStr = (offset, str) => { for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i)); };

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
  for (let r = 0; r < CHAIN_BLOCKS; r++) parts.push(pcmBlob);
  return new Blob(parts, { type: 'audio/wav' });
}

/**
 * Generates the harmonic alarm loop WAV blob
 */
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
      const sample = (Math.sin(2 * Math.PI * freq * t) * 0.72 * envMain) + (Math.sin(2 * Math.PI * harmFreq * t) * 0.24 * envHarm);
      chL[cIdx] += sample * gainL;
      chR[cIdx] += sample * gainR;
    }
  });

  const blockAlign = 4, singleSize = numSamples * blockAlign, repeat = 10, totalSize = singleSize * repeat;
  const header = new ArrayBuffer(44), view = new DataView(header);
  const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };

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

  const pcm = new ArrayBuffer(singleSize), pcmView = new DataView(pcm);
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
