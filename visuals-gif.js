// =========================================================================
// 3. VISULISE-GIF.JS - THEME ENGINE, PARALLAX RAIN & HD GIF WALLPAPER ENGINE
// =========================================================================

var THEME_CONFIGS = {
  midnight: {
    metaColor: '#090c12',
    canvasBg: 'rgba(9, 12, 18, 0.40)',
    // Classic Minecraft Overworld blocky blue-gray rain streaks
    dropColors: ['110, 145, 205', '88, 125, 190', '150, 180, 230'],
    alarmColor: '255, 170, 0', // Redstone Lamp / Torch Gold
    cssVars: {
      '--bg-dark': '#090c12',
      '--panel-bg': 'rgba(32, 32, 38, 0.94)',
      '--card-bg': '#1c1c22',
      '--input-bg': '#121216',
      '--accent': '#5bb338',
      '--accent-secondary': '#3b8523',
      '--accent-glow': 'rgba(91, 179, 56, 0.38)',
      '--accent-soft': 'rgba(91, 179, 56, 0.20)',
      '--text-main': '#f0f0f2',
      '--text-muted': '#9696a0',
      '--border': '#3c3c44',
      '--status-active': '#55ff55',
      '--alarm-gold': '#ffaa00',
      '--alarm-glow': 'rgba(255, 170, 0, 0.42)',
      '--alarm-soft': 'rgba(255, 170, 0, 0.20)',
      '--panel-radius': '0px',
      '--card-radius': '0px',
      '--btn-radius': '0px'
    }
  },
  capri: {
    metaColor: '#050308',
    canvasBg: 'rgba(5, 3, 8, 0.36)',
    dropColors: ['255, 30, 138', '0, 255, 102', '0, 229, 255'],
    alarmColor: '0, 255, 102',
    cssVars: {
      '--bg-dark': '#050308',
      '--panel-bg': 'rgba(10, 6, 16, 0.92)',
      '--card-bg': 'rgba(255, 30, 138, 0.045)',
      '--input-bg': 'rgba(8, 5, 14, 0.95)',
      '--accent': '#ff1e8a',
      '--accent-secondary': '#00e5ff',
      '--accent-glow': 'rgba(255, 30, 138, 0.42)',
      '--accent-soft': 'rgba(255, 30, 138, 0.22)',
      '--text-main': '#ffffff',
      '--text-muted': '#b39ddb',
      '--border': 'rgba(255, 30, 138, 0.35)',
      '--status-active': '#00ff66',
      '--alarm-gold': '#00ff66',
      '--alarm-glow': 'rgba(0, 255, 102, 0.40)',
      '--alarm-soft': 'rgba(0, 255, 102, 0.18)',
      '--panel-radius': '14px',
      '--card-radius': '10px',
      '--btn-radius': '7px'
    }
  },
  oled: {
    metaColor: '#000000',
    canvasBg: 'rgba(0, 0, 0, 0.42)',
    dropColors: ['220, 38, 38', '248, 113, 113'],
    alarmColor: '249, 115, 22',
    cssVars: {
      '--bg-dark': '#000000',
      '--panel-bg': 'rgba(6, 2, 2, 0.95)',
      '--card-bg': 'rgba(239, 68, 68, 0.04)',
      '--input-bg': 'rgba(12, 3, 3, 0.95)',
      '--accent': '#ef4444',
      '--accent-secondary': '#991b1b',
      '--accent-glow': 'rgba(239, 68, 68, 0.28)',
      '--accent-soft': 'rgba(239, 68, 68, 0.18)',
      '--text-main': '#fca5a5',
      '--text-muted': '#7f1d1d',
      '--border': 'rgba(239, 68, 68, 0.22)',
      '--status-active': '#f97316',
      '--alarm-gold': '#f97316',
      '--alarm-glow': 'rgba(249, 115, 22, 0.32)',
      '--alarm-soft': 'rgba(249, 115, 22, 0.18)',
      '--panel-radius': '20px',
      '--card-radius': '14px',
      '--btn-radius': '9px'
    }
  },
  canopy: {
    metaColor: '#040d0a',
    canvasBg: 'rgba(4, 13, 10, 0.32)',
    dropColors: ['52, 211, 153', '16, 185, 129'],
    alarmColor: '163, 230, 53',
    cssVars: {
      '--bg-dark': '#040d0a',
      '--panel-bg': 'rgba(8, 22, 17, 0.90)',
      '--card-bg': 'rgba(16, 185, 129, 0.04)',
      '--input-bg': 'rgba(6, 18, 14, 0.90)',
      '--accent': '#10b981',
      '--accent-secondary': '#059669',
      '--accent-glow': 'rgba(16, 185, 129, 0.28)',
      '--accent-soft': 'rgba(16, 185, 129, 0.18)',
      '--text-main': '#ecfdf5',
      '--text-muted': '#6ee7b7',
      '--border': 'rgba(16, 185, 129, 0.20)',
      '--status-active': '#a3e635',
      '--alarm-gold': '#a3e635',
      '--alarm-glow': 'rgba(163, 230, 53, 0.32)',
      '--alarm-soft': 'rgba(163, 230, 53, 0.18)',
      '--panel-radius': '20px',
      '--card-radius': '14px',
      '--btn-radius': '9px'
    }
  },
  sand: {
    metaColor: '#0e0906',
    canvasBg: 'rgba(14, 9, 6, 0.34)',
    dropColors: ['245, 158, 11', '251, 191, 36'],
    alarmColor: '251, 113, 133',
    cssVars: {
      '--bg-dark': '#0e0906',
      '--panel-bg': 'rgba(24, 16, 11, 0.90)',
      '--card-bg': 'rgba(245, 158, 11, 0.04)',
      '--input-bg': 'rgba(18, 12, 8, 0.90)',
      '--accent': '#f59e0b',
      '--accent-secondary': '#d97706',
      '--accent-glow': 'rgba(245, 158, 11, 0.28)',
      '--accent-soft': 'rgba(245, 158, 11, 0.18)',
      '--text-main': '#fef3c7',
      '--text-muted': '#d97706',
      '--border': 'rgba(245, 158, 11, 0.20)',
      '--status-active': '#fb7185',
      '--alarm-gold': '#fb7185',
      '--alarm-glow': 'rgba(251, 113, 133, 0.32)',
      '--alarm-soft': 'rgba(251, 113, 133, 0.18)',
      '--panel-radius': '20px',
      '--card-radius': '14px',
      '--btn-radius': '9px'
    }
  }
};

var currentTheme = 'midnight';
var currentActiveBgUrl = '';
var currentBgFitMode = 'cover'; // 'cover' | 'contain' | 'pixel'
var currentBgBlur = false;

try {
  currentTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'midnight';
  currentBgFitMode = localStorage.getItem('gnr_bg_fit_v1') || 'cover';
  currentBgBlur = localStorage.getItem('gnr_bg_blur_v1') === 'true';
} catch (e) {}

// Inject Scoped Styles for Enhanced GIF Display & Cards
function injectGifEnhancementStyles() {
  if (document.getElementById('gnrGifEnhancedStyles')) return;
  const style = document.createElement('style');
  style.id = 'gnrGifEnhancedStyles';
  style.textContent = `
    #bgGifLayer {
      position: fixed;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      background-position: center center;
      background-repeat: no-repeat;
      background-size: cover;
      transition: opacity 0.45s cubic-bezier(0.22, 1, 0.36, 1), filter 0.35s ease;
      will-change: opacity, filter;
    }
    #bgGifLayer::after {
      content: '';
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 50% 45%, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.62) 100%);
      pointer-events: none;
    }
    #bgGifLayer.fit-cover { background-size: cover; image-rendering: auto; }
    #bgGifLayer.fit-contain { background-size: contain; background-color: rgba(4, 6, 12, 0.95); image-rendering: auto; }
    #bgGifLayer.fit-pixel { background-size: cover; image-rendering: pixelated; }
    #bgGifLayer.blur-soft { filter: blur(4px) saturate(1.18) contrast(1.04); transform: scale(1.03); }
    #bgGifLayer:not(.blur-soft) { filter: saturate(1.12) contrast(1.03); transform: scale(1); }

    .gif-display-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      justify-content: space-between;
      padding: 6px 8px;
      margin-bottom: 8px;
      border-radius: var(--btn-radius);
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid var(--border);
      font-size: 0.68rem;
    }
    .gif-fit-pills {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
    }
    .gif-fit-btn {
      padding: 3px 8px;
      border-radius: var(--btn-radius);
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.04);
      color: var(--text-muted);
      font-size: 0.64rem;
      cursor: pointer;
      transition: all 0.18s ease;
    }
    .gif-fit-btn.active {
      color: var(--accent);
      border-color: var(--accent);
      background: var(--accent-glow);
      font-weight: 600;
    }
    .gif-card {
      position: relative;
      border-radius: var(--btn-radius);
      overflow: hidden;
      aspect-ratio: 16 / 10;
      background: linear-gradient(110deg, rgba(255,255,255,0.03) 8%, rgba(255,255,255,0.09) 18%, rgba(255,255,255,0.03) 33%);
      background-size: 200% 100%;
      animation: gnrShimmer 1.6s linear infinite;
      border: 1.5px solid rgba(255,255,255,0.08);
      transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
      cursor: pointer;
    }
    .gif-card.loaded {
      animation: none;
      background: #090d16;
    }
    .gif-card:hover {
      transform: translateY(-2px);
      border-color: var(--accent);
    }
    .gif-card.active-bg {
      border-color: var(--status-active) !important;
      box-shadow: 0 0 14px rgba(52, 211, 153, 0.35);
    }
    .gif-card img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      opacity: 0;
      transition: opacity 0.28s ease, transform 0.35s ease;
    }
    .gif-card.loaded img {
      opacity: 1;
    }
    .gif-card:hover img {
      transform: scale(1.05);
    }
    .gif-active-badge {
      position: absolute;
      top: 6px;
      left: 6px;
      padding: 2px 6px;
      border-radius: var(--btn-radius);
      background: rgba(16, 185, 129, 0.92);
      color: #04130e;
      font-size: 0.58rem;
      font-weight: 700;
      letter-spacing: 0.03em;
      pointer-events: none;
      box-shadow: 0 2px 6px rgba(0,0,0,0.4);
    }
    @keyframes gnrShimmer {
      to { background-position-x: -200%; }
    }
  `;
  document.head.appendChild(style);
}

injectGifEnhancementStyles();

function ensureThemeBarExists() {
  if (!document.getElementById('themeSelector') && synthPanel) {
    const headerEl = synthPanel.querySelector('.header');
    const bar = document.createElement('div');
    bar.className = 'theme-bar';
    bar.innerHTML = `
      <span class="theme-label">🎨 Theme</span>
      <div class="theme-pills" id="themeSelector">
        <button type="button" class="theme-pill" data-theme="midnight">⛏️ MC Night</button>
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
  } else {
    const nightPill = document.querySelector('.theme-pill[data-theme="midnight"]');
    if (nightPill) nightPill.textContent = '⛏️ MC Night';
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
    btn.style.color = isSelected ? '#ffffff' : 'var(--text-muted)';
    btn.style.background = isSelected ? cfg.cssVars['--accent'] : 'rgba(255,255,255,0.04)';
  });
}

ensureThemeBarExists();
if (typeof ensureAudioOutputBarExists === 'function') {
  ensureAudioOutputBarExists();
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

applyTheme(currentTheme);

// --- 3-LAYER PARALLAX CANVAS RAIN + SPLASH RIPPLES + SHEET LIGHTNING ---
var canvas = document.getElementById('rainCanvas');
var ctx = canvas ? canvas.getContext('2d') : null;
var drops = [];
var splashes = [];

function resizeCanvas() {
  if (!canvas) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

if (canvas && ctx) {
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  const dropCount = window.innerWidth < 600 ? 125 : 220;
  for (let i = 0; i < dropCount; i++) {
    const layer = i % 3; // 0 = far, 1 = mid, 2 = close foreground
    drops.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      length: layer === 2 ? (14 + Math.random() * 12) : (layer === 1 ? (9 + Math.random() * 8) : (5 + Math.random() * 6)),
      speed: layer === 2 ? (7.5 + Math.random() * 4.5) : (layer === 1 ? (5 + Math.random() * 3.5) : (3.2 + Math.random() * 2.2)),
      alpha: layer === 2 ? (0.18 + Math.random() * 0.16) : (layer === 1 ? (0.11 + Math.random() * 0.12) : (0.05 + Math.random() * 0.08)),
      width: layer === 2 ? 1.45 : (layer === 1 ? 1.05 : 0.75),
      drift: (Math.random() - 0.35) * 0.35,
      colorIdx: i
    });
  }

  function animateNightRain() {
    if (document.visibilityState === 'visible') {
      const themeCfg = THEME_CONFIGS[currentTheme] || THEME_CONFIGS.midnight;
      const isMinecraftNight = currentTheme === 'midnight';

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
      const baseIntensity = isPlaying ? (bedVal / 100) : 0.22;
      const swellVal = typeof getAlarmSwellProgress === 'function' ? getAlarmSwellProgress() : 0;
      const duckFactor = (isAlarmRinging || isMaxVolPreview)
        ? Math.max(0.22, 1.0 - (swellVal * 0.78))
        : 1.0;
      const intensity = baseIntensity * duckFactor;
      const activeCount = Math.floor(drops.length * intensity);

      // Crisp square pixel ends in Minecraft Night mode; rounded in others
      ctx.lineCap = isMinecraftNight ? 'butt' : 'round';

      for (let i = 0; i < activeCount; i++) {
        const d = drops[i];
        const rgb = (isAlarmRinging || isMaxVolPreview)
          ? themeCfg.alarmColor
          : themeCfg.dropColors[d.colorIdx % themeCfg.dropColors.length];

        const bgBoost = currentActiveBgUrl ? 1.25 : 1.0;
        const alphaVal = Math.min(0.85, ((isAlarmRinging || isMaxVolPreview)
          ? d.alpha * 0.95
          : d.alpha * (0.55 + intensity * 0.75)) * bgBoost);

        ctx.strokeStyle = `rgba(${rgb}, ${alphaVal.toFixed(3)})`;
        ctx.lineWidth = isMinecraftNight ? Math.ceil(d.width * 1.35) : ((currentLocation === 'window' || currentTheme === 'capri') ? d.width * 1.15 : d.width);

        const len = d.length * (0.7 + intensity * 0.55);
        const driftX = isMinecraftNight ? 0 : d.drift * len;

        ctx.beginPath();
        ctx.moveTo(Math.round(d.x), Math.round(d.y));
        ctx.lineTo(Math.round(d.x + driftX), Math.round(d.y + len));
        ctx.stroke();

        d.y += d.speed * (0.7 + intensity * 0.6);
        if (!isMinecraftNight) d.x += d.drift;

        if (d.y > canvas.height) {
          if (Math.random() < 0.22 && splashes.length < 28) {
            splashes.push({
              x: d.x,
              y: canvas.height - (2 + Math.random() * 14),
              r: 1.5,
              maxR: 5 + Math.random() * 7,
              alpha: alphaVal * 0.85,
              rgb: rgb
            });
          }
          d.y = -20;
          d.x = Math.random() * canvas.width;
        }
        if (d.x > canvas.width) d.x = 0;
        if (d.x < 0) d.x = canvas.width;
      }

      // Render splash ripples (blocky rectangles in Minecraft mode, ellipses in others)
      for (let s = splashes.length - 1; s >= 0; s--) {
        const sp = splashes[s];
        ctx.strokeStyle = `rgba(${sp.rgb}, ${sp.alpha.toFixed(3)})`;
        ctx.lineWidth = isMinecraftNight ? 1.5 : 0.85;
        ctx.beginPath();
        if (isMinecraftNight) {
          ctx.strokeRect(Math.round(sp.x - sp.r), Math.round(sp.y - sp.r * 0.3), Math.round(sp.r * 2), Math.round(sp.r * 0.6));
        } else {
          ctx.ellipse(sp.x, sp.y, sp.r, sp.r * 0.32, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        sp.r += 0.45;
        sp.alpha *= 0.88;
        if (sp.r >= sp.maxR || sp.alpha < 0.015) {
          splashes.splice(s, 1);
        }
      }
    }
    requestAnimationFrame(animateNightRain);
  }
  animateNightRain();
}

// --- HIGH-RELIABILITY PRESET GIFS & DUAL-ENGINE SEARCH (TENOR + GIPHY) ---
var PRESET_GIFS = {
  rain: [
    {
      id: 'rain_anime_window',
      title: 'Cozy Window Rain (GIF)',
      url: 'https://media.giphy.com/media/t7Qb8655Z1VfBGr5XB/giphy.gif',
      thumb: 'https://media.giphy.com/media/t7Qb8655Z1VfBGr5XB/200w.gif',
      fit: 'cover'
    },
    {
      id: 'rain_puddle_ripples',
      title: 'Night Puddle Ripples (GIF)',
      url: 'https://media.giphy.com/media/l0HlPtBCscbEbJb6U/giphy.gif',
      thumb: 'https://media.giphy.com/media/l0HlPtBCscbEbJb6U/200w.gif',
      fit: 'cover'
    },
    {
      id: 'rain_forest_canopy',
      title: 'Emerald Canopy Drizzle (GIF)',
      url: 'https://media.giphy.com/media/llm4ShI11BShLpI2I3/giphy.gif',
      thumb: 'https://media.giphy.com/media/llm4ShI11BShLpI2I3/200w.gif',
      fit: 'cover'
    },
    {
      id: 'rain_glass_streaks',
      title: 'Bokeh Glass Droplets',
      url: 'https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=1200&q=85',
      thumb: 'https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=400&q=60',
      fit: 'cover'
    }
  ],
  cyber: [
    {
      id: 'cyber_neon_rain',
      title: 'Cyberpunk Neon Street (GIF)',
      url: 'https://media.giphy.com/media/fVUnbN4x2X9Y4/giphy.gif',
      thumb: 'https://media.giphy.com/media/fVUnbN4x2X9Y4/200w.gif',
      fit: 'cover'
    },
    {
      id: 'cyber_blade_skyline',
      title: 'Blade Runner Rain (GIF)',
      url: 'https://media.giphy.com/media/26BRzozg4TCBXv6QU/giphy.gif',
      thumb: 'https://media.giphy.com/media/26BRzozg4TCBXv6QU/200w.gif',
      fit: 'cover'
    },
    {
      id: 'cyber_alley_steam',
      title: 'Night City Neon Alley (GIF)',
      url: 'https://media.giphy.com/media/dI3D3BWfDub0Q/giphy.gif',
      thumb: 'https://media.giphy.com/media/dI3D3BWfDub0Q/200w.gif',
      fit: 'cover'
    },
    {
      id: 'cyber_edgerunners',
      title: 'Capricorn Neon Grid',
      url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=1200&q=85',
      thumb: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=400&q=60',
      fit: 'cover'
    }
  ],
  pixel: [
    {
      id: 'pixel_minecraft_rain',
      title: 'Minecraft Rainy Night (GIF)',
      url: 'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif',
      thumb: 'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/200w.gif',
      fit: 'pixel'
    },
    {
      id: 'pixel_balcony_night',
      title: 'Pixel Balcony Slumber (GIF)',
      url: 'https://media.giphy.com/media/iIqcyjsrIWi2eCTVkL/giphy.gif',
      thumb: 'https://media.giphy.com/media/iIqcyjsrIWi2eCTVkL/200w.gif',
      fit: 'pixel'
    },
    {
      id: 'pixel_bodega_rain',
      title: 'Midnight Pixel Bodega (GIF)',
      url: 'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif',
      thumb: 'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/200w.gif',
      fit: 'pixel'
    },
    {
      id: 'pixel_arcade',
      title: 'Retro CRT Glow',
      url: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=1200&q=85',
      thumb: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=400&q=60',
      fit: 'cover'
    }
  ],
  lofi: [
    {
      id: 'lofi_study_rain',
      title: 'Lo-Fi Study Bedroom (GIF)',
      url: 'https://media.giphy.com/media/W0c3xcZ3F1d0EYYb0f/giphy.gif',
      thumb: 'https://media.giphy.com/media/W0c3xcZ3F1d0EYYb0f/200w.gif',
      fit: 'cover'
    },
    {
      id: 'lofi_desk_lamp',
      title: '3 AM Study Desk (GIF)',
      url: 'https://media.giphy.com/media/fngl1I2InL1GQ/giphy.gif',
      thumb: 'https://media.giphy.com/media/fngl1I2InL1GQ/200w.gif',
      fit: 'cover'
    },
    {
      id: 'lofi_steamy_coffee',
      title: 'Steamy Coffee & Rain (GIF)',
      url: 'https://media.giphy.com/media/13HgwGsXF0aiGY/giphy.gif',
      thumb: 'https://media.giphy.com/media/13HgwGsXF0aiGY/200w.gif',
      fit: 'cover'
    },
    {
      id: 'lofi_coffee_shop',
      title: 'Warm Midnight Cafe',
      url: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=1200&q=85',
      thumb: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=400&q=60',
      fit: 'cover'
    }
  ]
};

var bgGifLayer = document.getElementById('bgGifLayer');
var gifModal = document.getElementById('gifModal');
var openWallpaperBtn = document.getElementById('openWallpaperBtn');
var closeGifModalBtn = document.getElementById('closeGifModalBtn');
var gifModalBackdrop = document.getElementById('gifModalBackdrop');
var customGifInput = document.getElementById('customGifInput');
var applyCustomGifBtn = document.getElementById('applyCustomGifBtn');
var favCustomGifBtn = document.getElementById('favCustomGifBtn');
var localGifFileInput = document.getElementById('localGifFileInput');
var bgOpacitySlider = document.getElementById('bgOpacitySlider');
var valBgOpacity = document.getElementById('val-bg-opacity');
var clearBgBtn = document.getElementById('clearBgBtn');
var gifCategoryTabs = document.getElementById('gifCategoryTabs');
var gifGrid = document.getElementById('gifGrid');
var gifSearchInput = document.getElementById('gifSearchInput');
var clearGifSearchBtn = document.getElementById('clearGifSearchBtn');
var tabSearch = document.getElementById('tabSearch');

var currentBgOpacity = 45;
var favoriteGifs = [];
var currentGifCategory = 'favs';
var searchResultsGifs = [];
var trendingRainGifs = [];
var isSearchingGifs = false;
var searchDebounceTimer = null;
var activeSearchQuery = '';

var TENOR_PUBLIC_KEY = 'LIVDSRZULELA';
var GIPHY_PUBLIC_KEY = 'dc6zaTOxFJmzC';
var resolvedUrlCache = new Map();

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

// Inject Fit Mode & Soft Blur Toolbar inside GIF Modal
function ensureGifDisplayToolbarExists() {
  if (!gifGrid || document.getElementById('gifDisplayToolbar')) return;
  const toolbar = document.createElement('div');
  toolbar.id = 'gifDisplayToolbar';
  toolbar.className = 'gif-display-toolbar';
  toolbar.innerHTML = `
    <span style="color:var(--text-muted);font-weight:600;">🖼️ Display Mode</span>
    <div class="gif-fit-pills">
      <button type="button" class="gif-fit-btn" data-fit="cover" title="Fill entire screen">⛶ Cover</button>
      <button type="button" class="gif-fit-btn" data-fit="contain" title="Show full uncropped GIF">🗔 Fit Entire</button>
      <button type="button" class="gif-fit-btn" data-fit="pixel" title="Sharp nearest-neighbor pixel art">👾 Pixel Crisp</button>
      <button type="button" class="gif-fit-btn" id="toggleBgBlurBtn" title="Soft ambient depth-of-field blur">💧 Soft Blur</button>
    </div>
  `;
  gifGrid.parentNode.insertBefore(toolbar, gifGrid);

  function syncToolbarUI() {
    toolbar.querySelectorAll('[data-fit]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.fit === currentBgFitMode);
    });
    const blurBtn = document.getElementById('toggleBgBlurBtn');
    if (blurBtn) blurBtn.classList.toggle('active', currentBgBlur);
  }

  toolbar.addEventListener('click', (e) => {
    const fitBtn = e.target.closest('[data-fit]');
    if (fitBtn) {
      triggerHaptic([25]);
      currentBgFitMode = fitBtn.dataset.fit;
      try { localStorage.setItem('gnr_bg_fit_v1', currentBgFitMode); } catch (err) {}
      applyBgLayerClasses();
      syncToolbarUI();
      return;
    }
    if (e.target.closest('#toggleBgBlurBtn')) {
      triggerHaptic([25]);
      currentBgBlur = !currentBgBlur;
      try { localStorage.setItem('gnr_bg_blur_v1', String(currentBgBlur)); } catch (err) {}
      applyBgLayerClasses();
      syncToolbarUI();
    }
  });

  syncToolbarUI();
}

function applyBgLayerClasses() {
  if (!bgGifLayer) return;
  bgGifLayer.classList.remove('fit-cover', 'fit-contain', 'fit-pixel', 'blur-soft');
  bgGifLayer.classList.add(`fit-${currentBgFitMode || 'cover'}`);
  if (currentBgBlur) bgGifLayer.classList.add('blur-soft');
}

ensureGifDisplayToolbarExists();
applyBgLayerClasses();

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
    /static\.klipy\.com|media\d*\.giphy\.com|media\d*\.tenor\.com|c\.tenor\.com|images\.unsplash\.com/i.test(trimmed)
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

      const tenorMatch = html.match(/https:\/\/(?:media\d*|c)\.tenor\.com\/[a-zA-Z0-9/_-]+\.gif/i);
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

// Dual-Engine Online GIF Search (Tenor v1 Public API + Giphy Fallback)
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

  // 1. Primary Engine: Tenor Public GIF API
  try {
    const tenorUrl = `https://g.tenor.com/v1/search?q=${q}&key=${TENOR_PUBLIC_KEY}&limit=${limit}&media_filter=minimal`;
    const res = await fetch(tenorUrl);
    if (res.ok) {
      const json = await res.json();
      if (json.results && Array.isArray(json.results) && json.results.length > 0) {
        return json.results.map((item, idx) => {
          const media = (item.media && item.media[0]) || {};
          const fullGif = media.gif?.url || media.mediumgif?.url || media.tinygif?.url;
          const thumbGif = media.tinygif?.url || media.nanogif?.url || fullGif;
          const cleanTitle = (item.content_description || item.title || trimmed)
            .replace(/\s*GIF$/i, '')
            .slice(0, 32);
          return {
            id: `tenor_${item.id || idx}`,
            title: cleanTitle || trimmed,
            url: fullGif,
            thumb: thumbGif
          };
        }).filter(x => Boolean(x.url));
      }
    }
  } catch (err) {}

  // 2. Secondary Engine: Giphy API Fallback
  try {
    const giphyUrl = `https://api.giphy.com/v1/gifs/search?q=${q}&api_key=${GIPHY_PUBLIC_KEY}&limit=${limit}&rating=pg-13`;
    const res = await fetch(giphyUrl);
    if (res.ok) {
      const json = await res.json();
      if (json.data && Array.isArray(json.data) && json.data.length > 0) {
        return json.data.map((item, idx) => {
          const fullGif = item.images?.original?.url || `https://media.giphy.com/media/${item.id}/giphy.gif`;
          const thumbGif = item.images?.fixed_width?.url || item.images?.downsized?.url || fullGif;
          return {
            id: `giphy_${item.id || idx}`,
            title: (item.title || trimmed).replace(/\s*GIF.*$/i, '').slice(0, 32),
            url: fullGif,
            thumb: thumbGif
          };
        });
      }
    }
  } catch (err) {}

  // 3. Offline Curated Fallback
  const lower = trimmed.toLowerCase();
  const allPresets = Object.values(PRESET_GIFS).flat();
  const matched = allPresets.filter(item =>
    item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower)
  );
  return matched.length > 0 ? matched : allPresets;
}

var pendingBgPreloadUrl = '';

function applyWallpaperBackground(url, opacityVal = currentBgOpacity, autoFit = null) {
  if (!bgGifLayer) return;
  const normalizedUrl = normalizeDirectGifUrl(url);
  currentBgOpacity = opacityVal;

  if (autoFit) {
    currentBgFitMode = autoFit;
    try { localStorage.setItem('gnr_bg_fit_v1', currentBgFitMode); } catch (e) {}
  }
  applyBgLayerClasses();

  if (bgOpacitySlider) bgOpacitySlider.value = currentBgOpacity;
  if (valBgOpacity) valBgOpacity.textContent = `${currentBgOpacity}%`;

  if (!normalizedUrl) {
    currentActiveBgUrl = '';
    pendingBgPreloadUrl = '';
    bgGifLayer.style.opacity = '0';
    setTimeout(() => {
      if (!currentActiveBgUrl) bgGifLayer.style.backgroundImage = 'none';
    }, 300);
    if (openWallpaperBtn) openWallpaperBtn.classList.remove('active-dark');
    try {
      localStorage.setItem(STORAGE_KEYS.BG_URL, '');
      localStorage.setItem(STORAGE_KEYS.BG_OPACITY, String(currentBgOpacity));
    } catch (e) {}
    return;
  }

  if (normalizedUrl === currentActiveBgUrl && bgGifLayer.style.backgroundImage.includes(normalizedUrl.slice(0, 24))) {
    bgGifLayer.style.opacity = (currentBgOpacity / 100).toFixed(2);
    try { localStorage.setItem(STORAGE_KEYS.BG_OPACITY, String(currentBgOpacity)); } catch (e) {}
    return;
  }

  currentActiveBgUrl = normalizedUrl;
  pendingBgPreloadUrl = normalizedUrl;

  if (openWallpaperBtn) {
    openWallpaperBtn.classList.add('active-dark');
  }

  try {
    if (!normalizedUrl.startsWith('data:') || normalizedUrl.length < 2200000) {
      localStorage.setItem(STORAGE_KEYS.BG_URL, currentActiveBgUrl);
    }
    localStorage.setItem(STORAGE_KEYS.BG_OPACITY, String(currentBgOpacity));
  } catch (e) {}

  const preloader = new Image();
  preloader.onload = () => {
    if (pendingBgPreloadUrl !== normalizedUrl) return;
    bgGifLayer.style.backgroundImage = `url("${normalizedUrl}")`;
    bgGifLayer.style.opacity = (currentBgOpacity / 100).toFixed(2);
  };
  preloader.onerror = () => {
    if (pendingBgPreloadUrl !== normalizedUrl) return;
    bgGifLayer.style.backgroundImage = `url("${normalizedUrl}")`;
    bgGifLayer.style.opacity = (currentBgOpacity / 100).toFixed(2);
  };
  preloader.src = normalizedUrl;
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
    const storableFavs = favoriteGifs.filter(f => !f.url.startsWith('data:') || f.url.length < 1500000);
    localStorage.setItem(STORAGE_KEYS.FAV_GIFS, JSON.stringify(storableFavs));
  } catch (e) {}
  renderCurrentGifGrid();
}

function renderCurrentGifGrid() {
  if (!gifGrid) return;
  ensureGifDisplayToolbarExists();
  gifGrid.innerHTML = '';

  if (isSearchingGifs && (currentGifCategory === 'search' || currentGifCategory === 'trending')) {
    gifGrid.innerHTML = `
      <div class="gif-searching-notice">
        <div class="gif-spinner"></div>
        <span>Searching HD GIFs${activeSearchQuery ? ` for "${activeSearchQuery}"` : ''}...</span>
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
      gifGrid.innerHTML = `<div class="gif-empty-notice">No GIFs found for "${activeSearchQuery}". Try keywords like <em>anime rain, lofi bedroom, cyberpunk, pixel</em> or paste a Klipy/Tenor/Giphy link.</div>`;
    } else {
      gifGrid.innerHTML = `<div class="gif-empty-notice">No favorites yet! Tap 🤍 on any GIF or paste a link above to bookmark wallpapers.</div>`;
    }
    return;
  }

  listToRender.forEach(item => {
    const card = document.createElement('div');
    const isCurrent = currentActiveBgUrl === item.url;
    const isFav = isGifFavorited(item.url);

    card.className = `gif-card ${isCurrent ? 'active-bg' : ''}`;
    card.innerHTML = `
      ${isCurrent ? '<div class="gif-active-badge">✓ ACTIVE</div>' : ''}
      <img src="${item.thumb || item.url}" alt="${item.title}" loading="lazy" decoding="async">
      <div class="gif-card-label">${item.title}</div>
      <button type="button" class="gif-fav-btn" title="${isFav ? 'Unfavorite' : 'Favorite'}">
        ${isFav ? '❤️' : '🤍'}
      </button>
    `;

    const imgEl = card.querySelector('img');
    if (imgEl) {
      imgEl.addEventListener('load', () => card.classList.add('loaded'));
      imgEl.addEventListener('error', () => {
        if (imgEl.src !== item.url) {
          imgEl.src = item.url;
        } else {
          imgEl.src = PRESET_GIFS.rain[3].thumb;
          card.classList.add('loaded');
        }
      });
    }

    card.addEventListener('click', (e) => {
      if (e.target.closest('.gif-fav-btn')) return;
      triggerHaptic([35]);
      const suggestedFit = item.fit || (currentGifCategory === 'pixel' ? 'pixel' : null);
      applyWallpaperBackground(item.url, currentBgOpacity, suggestedFit);
      const toolbar = document.getElementById('gifDisplayToolbar');
      if (toolbar && suggestedFit) {
        toolbar.querySelectorAll('[data-fit]').forEach(b => b.classList.toggle('active', b.dataset.fit === currentBgFitMode));
      }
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
  }, 280);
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
      trendingRainGifs = await fetchOnlineGifs('aesthetic anime rain night lofi', 24);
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
