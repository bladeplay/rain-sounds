// =========================================================================
// 3. VISULISE-GIF.JS - THEME ENGINE, CANVAS VISUALIZER & GIF WALLPAPER ENGINE
// =========================================================================

var THEME_CONFIGS = {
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

var currentTheme = 'midnight';
var currentActiveBgUrl = '';

try {
  currentTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'midnight';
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
    btn.style.color = isSelected ? cfg.cssVars['--accent'] : 'var(--text-muted)';
    btn.style.background = isSelected ? cfg.cssVars['--accent-glow'] : 'rgba(255,255,255,0.04)';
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

// --- SINGLE UNIFIED CANVAS RAIN + SHEET LIGHTNING VISUALIZER ---
var canvas = document.getElementById('rainCanvas');
var ctx = canvas ? canvas.getContext('2d') : null;
var drops = [];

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

      if (lightningFlashAlpha > 0.005 && !isDimmed) {
        const flashRgb = currentTheme === 'capri' ? '0, 229, 255' : (currentTheme === 'oled' ? '239, 68, 68' : '215, 232, 255');
        ctx.fillStyle = `rgba(${flashRgb}, ${lightningFlashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        lightningFlashAlpha *= 0.88;
      } else {
        lightningFlashAlpha = 0;
      }

      const bedVal = bedSlider ? Number(bedSlider.value) : 70;
      const baseIntensity = isPlaying ? (bedVal / 100) : 0.2;
      const swellVal = typeof getAlarmSwellProgress === 'function' ? getAlarmSwellProgress() : 0;
      const duckFactor = (isAlarmRinging || isMaxVolPreview)
        ? Math.max(0.22, 1.0 - (swellVal * 0.78))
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

// --- DISCORD-STYLE AMBIENT GIF WALLPAPER, KLIPY LINK RESOLVER & GIPHY SEARCH ENGINE ---
var PRESET_GIFS = {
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
      id: 'pixel_minecraft_rain',
      title: 'Minecraft Rainy Night (GIF)',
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
    /static\.klipy\.com|media\d*\.giphy\.com|media\d*\.tenor\.com|images\.unsplash\.com/i.test(trimmed)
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

      const tenorMatch = html.match(/https:\/\/media\d*\.tenor\.com\/[a-zA-Z0-9/_-]+\.gif/i);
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
  const giphyUrl = `https://api.giphy.com/v1/gifs/search?q=${q}&api_key=${GIPHY_PUBLIC_KEY}&limit=${limit}&rating=pg-13`;

  try {
    const res = await fetch(giphyUrl);
    if (!res.ok) throw new Error(`Status ${res.status}`);
    const json = await res.json();
    if (json.data && Array.isArray(json.data) && json.data.length > 0) {
      return json.data.map((item, idx) => {
        const fullGif = item.images?.original?.url || `https://media.giphy.com/media/${item.id}/giphy.gif`;
        const thumbGif = item.images?.fixed_height_downsampled?.url || item.images?.downsized?.url || fullGif;
        return {
          id: `giphy_${item.id || idx}`,
          title: item.title || trimmed,
          url: fullGif,
          thumb: thumbGif
        };
      });
    }
  } catch (err) {}

  const lower = trimmed.toLowerCase();
  const allPresets = Object.values(PRESET_GIFS).flat();
  const matched = allPresets.filter(item =>
    item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower)
  );
  return matched.length > 0 ? matched : allPresets;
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
    localStorage.setItem(STORAGE_KEYS.BG_URL, currentActiveBgUrl);
    localStorage.setItem(STORAGE_KEYS.BG_OPACITY, String(currentBgOpacity));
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
    localStorage.setItem(STORAGE_KEYS.FAV_GIFS, JSON.stringify(favoriteGifs));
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
