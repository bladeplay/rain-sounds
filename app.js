// =========================================================================
// 4. APP.JS - CORE ORCHESTRATOR, AUDIO WATCHDOGS & HARDWARE PLAYBACK
// =========================================================================

// Clear stale Service Worker caches so updates apply immediately
if ('caches' in window) {
  caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
}

// --- Initialize Hardware Players ---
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

// --- Volume & Watchdog System ---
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

// --- Settings Persistence ---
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
      isNaturalCycle: BooleanI'm ready to provide more information, but I've reached my response limit. Do you have any specific questions you'd like me to address?
