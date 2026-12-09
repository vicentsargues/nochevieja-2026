/* =========================================================================
   NOCHEVIEJA 2026 -> 2027 • LOCAL PARTY SERVER (Zero Dependencies)
   - Sirve la web estática en http://localhost:8080 (y LAN Wi-Fi)
   - API del catálogo local de AllKaraoke / SingStar (8.300+ canciones)
   - Centro de Música Party en tiempo real (SSE) compartido entre móviles y PC
   - Resolución automática de YouTube ID vía yt-dlp para reproducir temas enteros
   ========================================================================= */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const PORT = Number(process.env.PORT || 8080);
const ROOT_DIR = __dirname;
const SINGSTAR_INDEX_PATHS = [
  path.join(ROOT_DIR, 'singstar-local', 'public', 'songs', 'index.json'),
  path.join(ROOT_DIR, 'data', 'singstar-catalog.json')
];
const APP_STATE_FILE = path.join(ROOT_DIR, 'party-app-state.json');
const MUSIC_STATE_FILE = path.join(ROOT_DIR, 'party-music-state.json');
const PHOTOS_STATE_FILE = path.join(ROOT_DIR, 'party-photos-state.json');
const PHOTOS_DIR = path.join(ROOT_DIR, 'fotos-nochevieja');
const YTDLP_EXE = path.join(ROOT_DIR, 'karaoke-local', '.venv', 'Scripts', 'yt-dlp.exe');
const DEFAULT_DRIVE_FOLDER_URL = process.env.DRIVE_FOLDER_URL || 'https://drive.google.com/drive/folders/1Ai3rBVMgl2M7oKG50gfbzPRKqSjr9RIb';
const DEFAULT_DRIVE_WEBHOOK_URL = process.env.DRIVE_WEBHOOK_URL || '';
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
const UPSTASH_TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
const UPSTASH_KEY = 'nochevieja_2026_db_v5';
const SPOTIFY_CLIENT_ID = (process.env.SPOTIFY_CLIENT_ID || '').trim();
const SPOTIFY_CLIENT_SECRET = (process.env.SPOTIFY_CLIENT_SECRET || '').trim();

if (!fs.existsSync(PHOTOS_DIR)) {
  fs.mkdirSync(PHOTOS_DIR, { recursive: true });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

/* ---------- LAN IP Helper ---------- */
function getLanIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(ifaces)) {
    const lowerName = name.toLowerCase();
    for (const info of ifaces[name] || []) {
      if (info.family === 'IPv4' && !info.internal) {
        const ip = info.address;
        if (ip.startsWith('169.254.')) continue; // skip APIPA link-local
        let score = 0;
        if (ip.startsWith('192.168.')) score += 10;
        else if (ip.startsWith('10.')) score += 5;
        if (lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('ethernet')) score += 5;
        if (lowerName.includes('vethernet') || lowerName.includes('wsl') || lowerName.includes('docker') || lowerName.includes('virtual')) score -= 10;
        candidates.push({ ip, score });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.length ? candidates[0].ip : 'localhost';
}

/* ---------- SingStar / AllKaraoke Catalog Loader ---------- */
let singstarCatalog = [];
let singstarLoadedAt = 0;

function loadSingStarCatalog() {
  try {
    const indexPath = SINGSTAR_INDEX_PATHS.find((p) => fs.existsSync(p));
    if (!indexPath) return [];
    const stat = fs.statSync(indexPath);
    if (singstarCatalog.length && stat.mtimeMs === singstarLoadedAt) {
      return singstarCatalog;
    }
    const raw = fs.readFileSync(indexPath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      singstarCatalog = parsed.map((s) => ({
        id: s.id || '',
        title: s.title || '',
        artist: s.artist || '',
        year: s.year || '',
        genre: s.genre || '',
        language: Array.isArray(s.language) ? s.language : [],
        isDuet: Boolean(s.isDuet || (Array.isArray(s.tracks) && s.tracks.length > 1) || s.tracksCount > 1),
        video: s.video || '',
        searchBlob: `${s.title || ''} ${s.artist || ''} ${s.genre || ''} ${(s.language || []).join(' ')}`.toLowerCase()
      }));
      singstarLoadedAt = stat.mtimeMs;
      console.log(`[SingStar] Catálogo cargado: ${singstarCatalog.length} canciones`);
    }
  } catch (err) {
    console.warn('[SingStar] No se pudo cargar index.json:', err.message);
  }
  return singstarCatalog;
}

/* ---------- Shared Real-Time Music Party State ---------- */
function defaultMusicState() {
  return {
    queue: [],
    currentIndex: 0,
    isPlaying: false,
    spotifyPlaylistUrl: '',
    actionId: 0,
    lastActionBy: null,
    lastActionText: '',
    updatedAt: Date.now()
  };
}

function loadMusicState() {
  try {
    if (fs.existsSync(MUSIC_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MUSIC_STATE_FILE, 'utf-8'));
      if (parsed && Array.isArray(parsed.queue)) {
        return { ...defaultMusicState(), ...parsed };
      }
    }
  } catch (_) {}
  return defaultMusicState();
}

let musicState = loadMusicState();
const sseClients = new Set();

function saveMusicState() {
  try {
    fs.writeFileSync(MUSIC_STATE_FILE, JSON.stringify(musicState, null, 2), 'utf-8');
  } catch (_) {}
  scheduleCloudDbSave();
}

function broadcastMusicClientsOnly() {
  const payload = JSON.stringify({ connectedClients: sseClients.size });
  for (const res of sseClients) {
    try {
      res.write(`event: clients\ndata: ${payload}\n\n`);
    } catch (_) {
      sseClients.delete(res);
    }
  }
}

function broadcastMusicState(eventType = 'state', isUserAction = true) {
  if (isUserAction) {
    musicState.actionId = Number(musicState.actionId || 0) + 1;
  }
  musicState.updatedAt = Date.now();
  saveMusicState();
  const payload = JSON.stringify({
    ...musicState,
    connectedClients: sseClients.size
  });
  for (const res of sseClients) {
    try {
      res.write(`event: ${eventType}\ndata: ${payload}\n\n`);
    } catch (_) {
      sseClients.delete(res);
    }
  }
}

/* ---------- Fast Multi-Engine Music Search (Spotify Official + Deezer + YouTube) ---------- */
const MUSIC_SEARCH_CACHE = new Map();
const MUSIC_SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
let spotifyTokenCache = { accessToken: '', expiresAt: 0 };

function formatDurationMsServer(ms) {
  const n = Number(ms || 0);
  if (!n || n <= 0) return '';
  const totalSec = Math.floor(n / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function normalizeSearchKey(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCachedMusicSearch(cacheKey) {
  const hit = MUSIC_SEARCH_CACHE.get(cacheKey);
  if (!hit) return null;
  if (Date.now() - hit.savedAt > MUSIC_SEARCH_CACHE_TTL_MS) {
    MUSIC_SEARCH_CACHE.delete(cacheKey);
    return null;
  }
  return hit.payload;
}

function setCachedMusicSearch(cacheKey, payload) {
  if (MUSIC_SEARCH_CACHE.size >= 300) {
    const oldestKey = MUSIC_SEARCH_CACHE.keys().next().value;
    if (oldestKey) MUSIC_SEARCH_CACHE.delete(oldestKey);
  }
  MUSIC_SEARCH_CACHE.set(cacheKey, { savedAt: Date.now(), payload });
}

async function getSpotifyAccessToken() {
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) return '';
  if (spotifyTokenCache.accessToken && Date.now() < spotifyTokenCache.expiresAt - 60000) {
    return spotifyTokenCache.accessToken;
  }
  try {
    const basic = Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64');
    const resp = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: 'grant_type=client_credentials'
    });
    if (!resp.ok) return '';
    const data = await resp.json();
    if (data && data.access_token) {
      spotifyTokenCache = {
        accessToken: data.access_token,
        expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000
      };
      return spotifyTokenCache.accessToken;
    }
  } catch (_) {}
  return '';
}

async function searchSpotifyTracks(query, limit = 10) {
  const token = await getSpotifyAccessToken();
  if (!token) return [];
  const cap = Math.min(Math.max(Number(limit) || 10, 1), 10);
  const url = `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=track&market=ES&limit=${cap}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!resp.ok) {
    if (resp.status === 401) spotifyTokenCache = { accessToken: '', expiresAt: 0 };
    return [];
  }
  const data = await resp.json();
  const items = data && data.tracks && Array.isArray(data.tracks.items) ? data.tracks.items : [];
  const seen = new Set();
  const out = [];
  for (const t of items) {
    if (!t || !t.name) continue;
    const artist = (t.artists || []).map((a) => a.name).filter(Boolean).join(', ') || 'Artista';
    const dedup = `${normalizeSearchKey(t.name)}|${normalizeSearchKey(artist)}`;
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    const imgs = (t.album && Array.isArray(t.album.images)) ? t.album.images : [];
    const artwork = (imgs[1] && imgs[1].url) || (imgs[0] && imgs[0].url) || '';
    out.push({
      title: t.name,
      artist,
      album: (t.album && t.album.name) || '',
      artwork,
      previewUrl: t.preview_url || '',
      duration: formatDurationMsServer(t.duration_ms),
      spotifyUrl: (t.external_urls && t.external_urls.spotify) || `https://open.spotify.com/search/${encodeURIComponent(`${t.name} ${artist}`)}`,
      youtubeId: '',
      source: 'spotify',
      popularity: Number(t.popularity || 0)
    });
  }
  return out;
}

async function searchDeezerTracks(query, limit = 10) {
  const fetchLimit = Math.min(Math.max((Number(limit) || 10) * 2, 12), 25);
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=${fetchLimit}`;
  const resp = await fetch(url, {
    headers: { 'Accept-Language': 'es-ES,es;q=0.9' }
  });
  if (!resp.ok) return [];
  const data = await resp.json();
  const items = Array.isArray(data && data.data) ? data.data : [];

  const dedupMap = new Map();
  items.forEach((t, idx) => {
    if (!t || !t.title) return;
    const artist = (t.artist && t.artist.name) || 'Artista';
    const key = `${normalizeSearchKey(t.title)}|${normalizeSearchKey(artist)}`;
    const rank = Number(t.rank || 0);
    const existing = dedupMap.get(key);
    if (!existing || rank > existing.rank) {
      dedupMap.set(key, {
        idx,
        rank,
        track: {
          title: t.title,
          artist,
          album: (t.album && t.album.title) || '',
          artwork: (t.album && (t.album.cover_medium || t.album.cover)) || '',
          previewUrl: t.preview || '',
          duration: formatDurationMsServer(Number(t.duration || 0) * 1000),
          spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(`${t.title} ${artist}`)}`,
          youtubeId: '',
          source: 'deezer',
          popularity: rank
        }
      });
    }
  });

  // Preserve strong relevance while boosting real top hits inside top results
  const merged = Array.from(dedupMap.values());
  merged.sort((a, b) => {
    const scoreA = (a.rank / 100000) - a.idx * 0.45;
    const scoreB = (b.rank / 100000) - b.idx * 0.45;
    return scoreB - scoreA;
  });

  return merged.slice(0, limit).map((x) => x.track);
}

async function searchYouTubeVideos(query, limit = 10) {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'es-ES,es;q=0.9'
      }
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const seen = new Set();
    const out = [];

    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const v = item && item.videoRenderer;
        if (!v || !v.videoId || !/^[a-zA-Z0-9_-]{11}$/.test(v.videoId)) continue;
        if (seen.has(v.videoId)) continue;
        const title = (v.title?.runs || []).map((r) => r.text).join('').trim();
        const channel = (v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || 'YouTube').trim();
        const dur = (v.lengthText?.simpleText || '').trim();
        if (!title || !dur) continue; // skip live streams without duration
        seen.add(v.videoId);
        out.push({
          title,
          artist: channel,
          album: 'YouTube',
          artwork: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          previewUrl: '',
          duration: dur,
          spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(title)}`,
          youtubeId: v.videoId,
          source: 'youtube'
        });
        if (out.length >= limit) break;
      }
      if (out.length >= limit) break;
    }
    return out;
  } catch (_) {
    return [];
  }
}

async function searchMusicUnified(rawQuery, rawSource = 'auto', limit = 10) {
  const q = String(rawQuery || '').trim();
  const source = rawSource === 'youtube' ? 'youtube' : 'auto';
  const spotifyConfigured = Boolean(SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_SECRET);
  if (q.length < 2) {
    return { source, spotifyConfigured, results: [] };
  }

  // Direct YouTube URL pasted into search bar
  const directYtId = extractYouTubeId(q);
  if (directYtId) {
    let title = 'Vídeo de YouTube';
    let artist = 'YouTube';
    try {
      const oembed = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${directYtId}`)}&format=json`);
      if (oembed.ok) {
        const meta = await oembed.json();
        if (meta.title) title = meta.title;
        if (meta.author_name) artist = meta.author_name;
      }
    } catch (_) {}
    return {
      source: 'youtube',
      spotifyConfigured,
      results: [{
        title,
        artist,
        album: 'YouTube',
        artwork: `https://i.ytimg.com/vi/${directYtId}/hqdefault.jpg`,
        previewUrl: '',
        duration: '',
        spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(title)}`,
        youtubeId: directYtId,
        source: 'youtube'
      }]
    };
  }

  const cacheKey = `${source}:${spotifyConfigured ? 'sp' : 'dz'}:${normalizeSearchKey(q)}:${limit}`;
  const cached = getCachedMusicSearch(cacheKey);
  if (cached) return { ...cached, cached: true };

  let usedSource = source;
  let results = [];

  if (source === 'youtube') {
    results = await searchYouTubeVideos(q, limit);
    usedSource = 'youtube';
  } else {
    if (spotifyConfigured) {
      results = await searchSpotifyTracks(q, limit);
      if (results.length > 0) usedSource = 'spotify';
    }
    if (results.length === 0) {
      results = await searchDeezerTracks(q, limit);
      if (results.length > 0) usedSource = 'deezer';
    }
    // Automatic YouTube fallback if neither Spotify nor Deezer found it (e.g. remixes / mashups / live)
    if (results.length === 0) {
      results = await searchYouTubeVideos(q, limit);
      usedSource = 'youtube';
    }
  }

  const payload = { source: usedSource, spotifyConfigured, results };
  if (results.length > 0) {
    setCachedMusicSearch(cacheKey, payload);
  }
  return payload;
}

/* ---------- YouTube Video ID Resolver via local yt-dlp / fast web search ---------- */
function extractYouTubeId(text) {
  if (!text) return null;
  const m = String(text).match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

async function resolveYouTubeIdViaWeb(queryText) {
  try {
    const vids = await searchYouTubeVideos(queryText, 5);
    if (vids.length > 0 && vids[0].youtubeId) {
      return vids[0].youtubeId;
    }
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(queryText)}`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'es-ES,es;q=0.9'
      }
    });
    if (!resp.ok) return '';
    const html = await resp.text();
    const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
    return match ? match[1] : '';
  } catch (_) {
    return '';
  }
}

function resolveYouTubeIdForTrack(track) {
  if (!track || track.youtubeId) return;
  const queryText = `${track.title} ${track.artist || ''} official audio`;

  const applyVid = (vid) => {
    if (/^[a-zA-Z0-9_-]{11}$/.test(vid)) {
      const found = musicState.queue.find((t) => t.id === track.id);
      if (found && !found.youtubeId) {
        found.youtubeId = vid;
        broadcastMusicState('meta', false);
      }
    }
  };

  if (fs.existsSync(YTDLP_EXE)) {
    execFile(
      YTDLP_EXE,
      ['--get-id', '--no-playlist', '--no-warnings', '--flat-playlist', `ytsearch1:${queryText}`],
      { timeout: 15000 },
      (err, stdout) => {
        if (!err && stdout) {
          const vid = stdout.trim().split(/\r?\n/)[0].trim();
          if (/^[a-zA-Z0-9_-]{11}$/.test(vid)) {
            applyVid(vid);
            return;
          }
        }
        resolveYouTubeIdViaWeb(queryText).then(applyVid);
      }
    );
  } else {
    resolveYouTubeIdViaWeb(queryText).then(applyVid);
  }
}

/* ---------- Shared Live Photo Wall & Google Drive Sync ---------- */
function defaultPhotosState() {
  return {
    photos: [],
    driveFolderUrl: DEFAULT_DRIVE_FOLDER_URL,
    driveWebhookUrl: DEFAULT_DRIVE_WEBHOOK_URL,
    driveLocalSyncDir: '',
    updatedAt: Date.now()
  };
}

function hydratePhotoUrls(photos) {
  return (Array.isArray(photos) ? photos : []).filter((p) => {
    if (!p) return false;
    const localExists = p.filename && fs.existsSync(path.join(PHOTOS_DIR, p.filename));
    if (localExists) {
      p.url = `/fotos-nochevieja/${encodeURIComponent(p.filename)}`;
      return true;
    }
    if (p.driveFileId) {
      p.url = `https://drive.google.com/thumbnail?id=${encodeURIComponent(p.driveFileId)}&sz=w1200`;
      p.driveStatus = 'synced';
      return true;
    }
    return false;
  });
}

function loadPhotosState() {
  try {
    if (fs.existsSync(PHOTOS_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PHOTOS_STATE_FILE, 'utf-8'));
      if (parsed && Array.isArray(parsed.photos)) {
        const merged = { ...defaultPhotosState(), ...parsed };
        merged.photos = hydratePhotoUrls(merged.photos);
        if (!merged.driveFolderUrl && DEFAULT_DRIVE_FOLDER_URL) merged.driveFolderUrl = DEFAULT_DRIVE_FOLDER_URL;
        if (!merged.driveWebhookUrl && DEFAULT_DRIVE_WEBHOOK_URL) merged.driveWebhookUrl = DEFAULT_DRIVE_WEBHOOK_URL;
        return merged;
      }
    }
  } catch (_) {}
  return defaultPhotosState();
}

let photosState = loadPhotosState();
const photoSseClients = new Set();

function savePhotosState() {
  try {
    fs.writeFileSync(PHOTOS_STATE_FILE, JSON.stringify(photosState, null, 2), 'utf-8');
  } catch (_) {}
  scheduleCloudDbSave();
}

/* ---------- Shared Real-Time App State (Points, Drinks, Cocktails, Duels, Schedule) ---------- */
function loadAppStateLocal() {
  try {
    if (fs.existsSync(APP_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(APP_STATE_FILE, 'utf-8'));
      if (parsed && Array.isArray(parsed.guests) && Array.isArray(parsed.schedule)) {
        return parsed;
      }
    }
  } catch (_) {}
  return null;
}

let sharedAppState = loadAppStateLocal();
let sharedAppRevision = Date.now();
const appSseClients = new Set();

function saveAppStateLocal() {
  if (!sharedAppState) return;
  try {
    fs.writeFileSync(APP_STATE_FILE, JSON.stringify(sharedAppState, null, 2), 'utf-8');
  } catch (_) {}
  scheduleCloudDbSave();
}

function broadcastAppState(originClientId = '') {
  sharedAppRevision = Date.now();
  saveAppStateLocal();
  const payload = JSON.stringify({
    state: sharedAppState,
    revision: sharedAppRevision,
    originClientId,
    connectedClients: appSseClients.size
  });
  for (const res of appSseClients) {
    try {
      res.write(`event: app\ndata: ${payload}\n\n`);
    } catch (_) {
      appSseClients.delete(res);
    }
  }
}

/* ---------- Cloud Mini-DB Persistence (Upstash Redis OR Google Drive JSON) ---------- */
let cloudDbMode = 'local-file';
let cloudDbLastSavedAt = null;
let cloudDbSaveTimer = null;

function getActiveDriveWebhook() {
  return (photosState.driveWebhookUrl || DEFAULT_DRIVE_WEBHOOK_URL || '').trim();
}

function scheduleCloudDbSave() {
  clearTimeout(cloudDbSaveTimer);
  cloudDbSaveTimer = setTimeout(() => {
    saveCloudDbNow().catch(() => {});
  }, 1600);
}

async function saveCloudDbNow() {
  const snapshot = {
    savedAt: Date.now(),
    appState: sharedAppState,
    musicState: {
      queue: musicState.queue,
      currentIndex: musicState.currentIndex,
      isPlaying: false,
      spotifyPlaylistUrl: musicState.spotifyPlaylistUrl || ''
    },
    photosState: {
      photos: photosState.photos,
      driveFolderUrl: photosState.driveFolderUrl || DEFAULT_DRIVE_FOLDER_URL
    }
  };

  if (UPSTASH_URL && UPSTASH_TOKEN) {
    try {
      const resp = await fetch(`${UPSTASH_URL}/set/${encodeURIComponent(UPSTASH_KEY)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${UPSTASH_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(snapshot)
      });
      if (resp.ok) {
        cloudDbMode = 'upstash-redis';
        cloudDbLastSavedAt = new Date().toISOString();
        return;
      }
    } catch (err) {
      console.warn('[CloudDB Upstash] Error guardando:', err.message);
    }
  }

  const webhook = getActiveDriveWebhook();
  if (webhook) {
    try {
      const resp = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'follow',
        body: JSON.stringify({ action: 'save_db', db: snapshot })
      });
      const txt = await resp.text();
      let parsed = null;
      try { parsed = JSON.parse(txt); } catch (_) {}
      if (resp.ok && parsed && parsed.ok) {
        cloudDbMode = 'google-drive-json';
        cloudDbLastSavedAt = new Date().toISOString();
      }
    } catch (err) {
      console.warn('[CloudDB Drive] Error guardando:', err.message);
    }
  }
}

async function loadCloudDbOnStartup() {
  let db = null;

  if (UPSTASH_URL && UPSTASH_TOKEN) {
    try {
      const resp = await fetch(`${UPSTASH_URL}/get/${encodeURIComponent(UPSTASH_KEY)}`, {
        headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` }
      });
      if (resp.ok) {
        const json = await resp.json();
        if (json && json.result) {
          db = typeof json.result === 'string' ? JSON.parse(json.result) : json.result;
          cloudDbMode = 'upstash-redis';
        }
      }
    } catch (err) {
      console.warn('[CloudDB Upstash] Error cargando:', err.message);
    }
  }

  if (!db) {
    const webhook = getActiveDriveWebhook();
    if (webhook) {
      try {
        const sep = webhook.includes('?') ? '&' : '?';
        const resp = await fetch(`${webhook}${sep}action=load_db`, { redirect: 'follow' });
        const txt = await resp.text();
        let json = null;
        try { json = JSON.parse(txt); } catch (_) {}
        if (resp.ok && json && json.ok) {
          cloudDbMode = 'google-drive-json';
          if (json.db && typeof json.db === 'object') {
            db = json.db;
          }
        }
      } catch (err) {
        console.warn('[CloudDB Drive] Error cargando (usa el script actualizado en DRIVE_APPS_SCRIPT.gs):', err.message);
      }
    }
  }

  if (!db) return;

  if (db.appState && Array.isArray(db.appState.guests) && Array.isArray(db.appState.schedule) && !sharedAppState) {
    sharedAppState = db.appState;
    try { fs.writeFileSync(APP_STATE_FILE, JSON.stringify(sharedAppState, null, 2), 'utf-8'); } catch (_) {}
    console.log(`[CloudDB] Estado compartido restaurado desde ${cloudDbMode}`);
  }

  if (db.musicState && Array.isArray(db.musicState.queue) && musicState.queue.length === 0) {
    musicState.queue = db.musicState.queue;
    musicState.currentIndex = Number(db.musicState.currentIndex || 0);
    if (db.musicState.spotifyPlaylistUrl) musicState.spotifyPlaylistUrl = db.musicState.spotifyPlaylistUrl;
  }

  if (db.photosState && Array.isArray(db.photosState.photos) && photosState.photos.length === 0) {
    photosState.photos = hydratePhotoUrls(db.photosState.photos);
    if (db.photosState.driveFolderUrl && !photosState.driveFolderUrl) {
      photosState.driveFolderUrl = db.photosState.driveFolderUrl;
    }
  }
}

function getPublicPhotosPayload() {
  return {
    photos: photosState.photos,
    driveFolderUrl: photosState.driveFolderUrl || '',
    driveWebhookConfigured: Boolean(photosState.driveWebhookUrl && photosState.driveWebhookUrl.trim()),
    driveWebhookUrl: photosState.driveWebhookUrl || '',
    driveLocalSyncDir: photosState.driveLocalSyncDir || '',
    localFolder: PHOTOS_DIR,
    updatedAt: photosState.updatedAt
  };
}

function broadcastPhotosState(eventType = 'photos') {
  photosState.updatedAt = Date.now();
  savePhotosState();
  const payload = JSON.stringify(getPublicPhotosPayload());
  for (const res of photoSseClients) {
    try {
      res.write(`event: ${eventType}\ndata: ${payload}\n\n`);
    } catch (_) {
      photoSseClients.delete(res);
    }
  }
}

function sanitizeSlug(str) {
  return String(str || 'invitado')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
    .slice(0, 24) || 'invitado';
}

function copyPhotoToLocalDriveDir(photo) {
  const targetDir = (photosState.driveLocalSyncDir || '').trim();
  if (!targetDir) return false;
  try {
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
    const src = path.join(PHOTOS_DIR, photo.filename);
    const dst = path.join(targetDir, photo.filename);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dst);
      return true;
    }
  } catch (err) {
    console.warn('[Drive Local Sync] Error copiando:', err.message);
  }
  return false;
}

async function uploadPhotoToDriveWebhook(photo) {
  const webhook = (photosState.driveWebhookUrl || '').trim();
  const copiedLocal = copyPhotoToLocalDriveDir(photo);

  if (!webhook) {
    if (copiedLocal) {
      photo.driveStatus = 'synced';
      photo.driveError = '';
      broadcastPhotosState('photos');
    }
    return;
  }

  const filePath = path.join(PHOTOS_DIR, photo.filename);
  if (!fs.existsSync(filePath)) return;

  photo.driveStatus = 'uploading';
  photo.driveError = '';
  broadcastPhotosState('photos');

  try {
    const base64 = fs.readFileSync(filePath).toString('base64');
    const resp = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'follow',
      body: JSON.stringify({
        filename: photo.filename,
        mimeType: photo.mimeType || 'image/jpeg',
        base64,
        author: photo.author || '',
        caption: photo.caption || ''
      })
    });

    const text = await resp.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}

    if (resp.ok && json && json.ok) {
      photo.driveStatus = 'synced';
      photo.driveFileId = json.fileId || '';
      photo.driveUrl = json.driveUrl || '';
      photo.driveError = '';
    } else if (resp.ok && !json) {
      // Some Apps Script deployments return HTML on redirect if misconfigured permissions
      photo.driveStatus = 'error';
      photo.driveError = 'Revisa que la Web App de Apps Script tenga acceso "Cualquier usuario".';
    } else {
      photo.driveStatus = 'error';
      photo.driveError = (json && json.error) || `Error HTTP ${resp.status}`;
    }
  } catch (err) {
    photo.driveStatus = 'error';
    photo.driveError = err.message || 'Error de conexión con Drive';
  }
  broadcastPhotosState('photos');
}

/* ---------- HTTP Helpers ---------- */
function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(obj));
}

function readJsonBody(req, maxBytes = 2e6) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        req.destroy();
        reject(new Error('Archivo demasiado grande'));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

/* ---------- HTTP Server ---------- */
const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  /* ---- API: Server info ---- */
  if (pathname === '/api/server-info' && req.method === 'GET') {
    const catalog = loadSingStarCatalog();
    const lanIp = getLanIp();
    sendJson(res, 200, {
      ok: true,
      lanIp,
      webUrl: `http://${lanIp}:${PORT}`,
      singstarCount: catalog.length,
      singstarSpanishCount: catalog.filter((s) => s.language.includes('Spanish')).length,
      connectedClients: sseClients.size
    });
    return;
  }

  /* ---- API: SingStar / AllKaraoke Catalog Search ---- */
  if (pathname === '/api/singstar/search' && req.method === 'GET') {
    const catalog = loadSingStarCatalog();
    const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
    const lang = (parsedUrl.searchParams.get('lang') || 'all').trim();
    const duetOnly = parsedUrl.searchParams.get('duet') === '1';
    const limit = Math.min(60, Math.max(1, Number(parsedUrl.searchParams.get('limit') || 24)));

    let filtered = catalog;
    if (lang && lang !== 'all') {
      filtered = filtered.filter((s) => s.language.includes(lang));
    }
    if (duetOnly) {
      filtered = filtered.filter((s) => s.isDuet);
    }
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      filtered = filtered.filter((s) => tokens.every((t) => s.searchBlob.includes(t)));
    }

    const totalMatches = filtered.length;
    const results = filtered.slice(0, limit).map(({ searchBlob, ...clean }) => clean);
    sendJson(res, 200, {
      totalCatalog: catalog.length,
      totalMatches,
      results
    });
    return;
  }

  /* ---- API: SingStar Random Song for Duel ---- */
  if (pathname === '/api/singstar/random' && req.method === 'GET') {
    const catalog = loadSingStarCatalog();
    const lang = (parsedUrl.searchParams.get('lang') || 'Spanish').trim();
    let pool = lang && lang !== 'all' ? catalog.filter((s) => s.language.includes(lang)) : catalog;
    if (!pool.length) pool = catalog;
    if (!pool.length) {
      sendJson(res, 404, { error: 'Catálogo SingStar no disponible todavía' });
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const { searchBlob, ...clean } = pick;
    sendJson(res, 200, { song: clean });
    return;
  }

  /* ---- API: Fast Multi-Engine Music Search (Spotify Official / Deezer / YouTube) ---- */
  if (pathname === '/api/music/search' && req.method === 'GET') {
    const q = (parsedUrl.searchParams.get('q') || '').trim();
    const source = (parsedUrl.searchParams.get('source') || 'auto').trim().toLowerCase();
    const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit') || 10), 1), 15);
    try {
      const payload = await searchMusicUnified(q, source, limit);
      sendJson(res, 200, payload);
    } catch (e) {
      sendJson(res, 500, { source, spotifyConfigured: Boolean(SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_SECRET), results: [], error: e.message });
    }
    return;
  }

  /* ---- API: Music Party State ---- */
  if (pathname === '/api/music/state' && req.method === 'GET') {
    sendJson(res, 200, {
      ...musicState,
      connectedClients: sseClients.size
    });
    return;
  }

  /* ---- API: Music Party Real-time SSE Stream ---- */
  if (pathname === '/api/music/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    sseClients.add(res);

    const initialPayload = JSON.stringify({
      ...musicState,
      connectedClients: sseClients.size
    });
    res.write(`event: state\ndata: ${initialPayload}\n\n`);
    broadcastMusicClientsOnly();

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch (_) {
        clearInterval(keepAlive);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
      broadcastMusicClientsOnly();
    });
    return;
  }

  /* ---- API: Add song to shared Music Party queue ---- */
  if (pathname === '/api/music/add' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const title = String(body.title || '').trim();
      const artist = String(body.artist || '').trim() || 'Artista';
      if (!title) {
        sendJson(res, 400, { error: 'Falta el título de la canción' });
        return;
      }

      const explicitYtId = extractYouTubeId(body.youtubeUrl || body.youtubeId || '');
      const track = {
        id: 'm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        title,
        artist,
        artwork: String(body.artwork || ''),
        previewUrl: String(body.previewUrl || ''),
        spotifyUrl: String(body.spotifyUrl || `https://open.spotify.com/search/${encodeURIComponent(`${title} ${artist}`)}`),
        youtubeId: explicitYtId || (body.youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(body.youtubeId) ? body.youtubeId : ''),
        addedBy: String(body.addedBy || 'Invitado'),
        addedAt: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
      };

      const wasEmpty = musicState.queue.length === 0;
      musicState.queue.push(track);
      if (wasEmpty) {
        musicState.currentIndex = 0;
        musicState.isPlaying = true;
      }
      musicState.lastActionBy = track.addedBy;
      musicState.lastActionText = `añadió "${track.title}" a la cola`;
      broadcastMusicState('state');

      if (!track.youtubeId) {
        resolveYouTubeIdForTrack(track);
      }

      sendJson(res, 200, { ok: true, track, state: musicState });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  /* ---- API: Control shared Music Party (next/prev/play/pause/jump/remove/clear/spotify) ---- */
  if (pathname === '/api/music/control' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const action = String(body.action || '');
      const actor = String(body.actor || 'Alguien');
      const expectedTrackId = String(body.expectedTrackId || '');
      const silent = Boolean(body.silent);
      const len = musicState.queue.length;
      const currentTrack = len > 0 ? musicState.queue[musicState.currentIndex] : null;

      // Guard against concurrent double-skip (e.g. 2 phones or Auto-DJ skipping same track)
      if ((action === 'next' || action === 'prev') && expectedTrackId && currentTrack && currentTrack.id !== expectedTrackId) {
        sendJson(res, 200, { ok: true, ignoredDuplicate: true, state: musicState });
        return;
      }

      if (action === 'next' && len > 0) {
        musicState.currentIndex = (musicState.currentIndex + 1) % len;
        musicState.isPlaying = true;
        musicState.lastActionBy = actor;
        musicState.lastActionText = `pasó a la siguiente canción ⏭️`;
      } else if (action === 'prev' && len > 0) {
        musicState.currentIndex = (musicState.currentIndex - 1 + len) % len;
        musicState.isPlaying = true;
        musicState.lastActionBy = actor;
        musicState.lastActionText = `volvió a la canción anterior ⏮️`;
      } else if (action === 'play' && len > 0) {
        musicState.isPlaying = true;
        musicState.lastActionBy = actor;
        musicState.lastActionText = `le dio al Play ▶️`;
      } else if (action === 'pause') {
        musicState.isPlaying = false;
        musicState.lastActionBy = actor;
        musicState.lastActionText = `pausó la música ⏸️`;
      } else if (action === 'jump') {
        const idx = Number(body.index);
        if (!Number.isNaN(idx) && idx >= 0 && idx < len) {
          musicState.currentIndex = idx;
          musicState.isPlaying = true;
          musicState.lastActionBy = actor;
          musicState.lastActionText = `puso "${musicState.queue[idx].title}" 🎵`;
        }
      } else if (action === 'remove') {
        const id = String(body.id || '');
        const idx = musicState.queue.findIndex((t) => t.id === id);
        if (idx >= 0) {
          const [removed] = musicState.queue.splice(idx, 1);
          if (musicState.queue.length === 0) {
            musicState.currentIndex = 0;
            musicState.isPlaying = false;
          } else if (idx < musicState.currentIndex) {
            musicState.currentIndex = Math.max(0, musicState.currentIndex - 1);
          } else if (musicState.currentIndex >= musicState.queue.length) {
            musicState.currentIndex = 0;
          }
          musicState.lastActionBy = actor;
          musicState.lastActionText = `quitó "${removed.title}" de la cola`;
        }
      } else if (action === 'clear') {
        musicState.queue = [];
        musicState.currentIndex = 0;
        musicState.isPlaying = false;
        if (silent) {
          musicState.lastActionBy = null;
          musicState.lastActionText = '';
        } else {
          musicState.lastActionBy = actor;
          musicState.lastActionText = `vació la cola musical 🧹`;
        }
      } else if (action === 'set_spotify') {
        musicState.spotifyPlaylistUrl = String(body.url || '').trim();
        musicState.lastActionBy = actor;
        musicState.lastActionText = musicState.spotifyPlaylistUrl
          ? `actualizó la playlist de Spotify 💚`
          : `quitó el enlace de Spotify`;
      } else {
        sendJson(res, 400, { error: 'Acción no reconocida' });
        return;
      }

      broadcastMusicState('state', !silent);
      sendJson(res, 200, { ok: true, state: musicState });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  /* ---- API: Photos Wall State ---- */
  if (pathname === '/api/photos/state' && req.method === 'GET') {
    sendJson(res, 200, getPublicPhotosPayload());
    return;
  }

  /* ---- API: Photos Real-Time SSE Stream ---- */
  if (pathname === '/api/photos/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    photoSseClients.add(res);
    res.write(`event: photos\ndata: ${JSON.stringify(getPublicPhotosPayload())}\n\n`);

    const keepAlive = setInterval(() => {
      try { res.write(': ping\n\n'); } catch (_) { clearInterval(keepAlive); }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      photoSseClients.delete(res);
    });
    return;
  }

  /* ---- API: Upload Photo (saves full-res locally + auto-uploads to Google Drive!) ---- */
  if (pathname === '/api/photos/upload' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 35e6);
      const dataUrl = String(body.dataUrl || '');
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        sendJson(res, 400, { error: 'Formato de imagen no válido' });
        return;
      }

      const mimeType = match[1].toLowerCase();
      const base64Data = match[2];
      const extMap = {
        'image/jpeg': '.jpg',
        'image/jpg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp',
        'image/gif': '.gif',
        'image/heic': '.heic'
      };
      const ext = extMap[mimeType] || '.jpg';
      const author = String(body.author || 'Invitado').trim().slice(0, 60);
      const caption = String(body.caption || '').trim().slice(0, 220);

      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
      const rand = Math.random().toString(36).slice(2, 6);
      const filename = `${stamp}_${sanitizeSlug(author)}_${rand}${ext}`;

      const buf = Buffer.from(base64Data, 'base64');
      fs.writeFileSync(path.join(PHOTOS_DIR, filename), buf);

      const photo = {
        id: 'ph-' + Date.now() + '-' + rand,
        filename,
        url: `/fotos-nochevieja/${encodeURIComponent(filename)}`,
        mimeType,
        sizeKb: Math.round(buf.length / 1024),
        author,
        caption,
        createdAt: now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
        likes: 0,
        driveStatus: (photosState.driveWebhookUrl || photosState.driveLocalSyncDir) ? 'uploading' : 'local',
        driveUrl: '',
        driveError: ''
      };

      photosState.photos.unshift(photo);
      broadcastPhotosState('photos');

      // Async upload to Google Drive (non-blocking so user sees photo immediately!)
      uploadPhotoToDriveWebhook(photo);

      sendJson(res, 200, { ok: true, photo });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  /* ---- API: Like Photo ---- */
  if (pathname === '/api/photos/like' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const p = photosState.photos.find((x) => x.id === body.id);
      if (!p) {
        sendJson(res, 404, { error: 'Foto no encontrada' });
        return;
      }
      p.likes = (p.likes || 0) + 1;
      broadcastPhotosState('photos');
      sendJson(res, 200, { ok: true, likes: p.likes });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  /* ---- API: Delete Photo ---- */
  if (pathname === '/api/photos/delete' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const idx = photosState.photos.findIndex((x) => x.id === body.id);
      if (idx >= 0) {
        const [removed] = photosState.photos.splice(idx, 1);
        try {
          const fp = path.join(PHOTOS_DIR, removed.filename);
          if (fs.existsSync(fp)) fs.unlinkSync(fp);
        } catch (_) {}
        broadcastPhotosState('photos');
      }
      sendJson(res, 200, { ok: true });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  /* ---- API: Save Google Drive Config ---- */
  if (pathname === '/api/photos/config' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (typeof body.driveFolderUrl === 'string') {
        photosState.driveFolderUrl = body.driveFolderUrl.trim();
      }
      if (typeof body.driveWebhookUrl === 'string') {
        photosState.driveWebhookUrl = body.driveWebhookUrl.trim();
      }
      if (typeof body.driveLocalSyncDir === 'string') {
        photosState.driveLocalSyncDir = body.driveLocalSyncDir.trim();
      }
      broadcastPhotosState('photos');
      sendJson(res, 200, { ok: true, config: getPublicPhotosPayload() });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  /* ---- API: Sync All Pending Local Photos to Google Drive ---- */
  if (pathname === '/api/photos/sync-all' && req.method === 'POST') {
    if (!photosState.driveWebhookUrl && !photosState.driveLocalSyncDir) {
      sendJson(res, 400, { error: 'Primero configura tu Google Drive (URL de Apps Script o carpeta local sincronizada).' });
      return;
    }
    const pending = photosState.photos.filter((p) => p.driveStatus !== 'synced');
    pending.forEach((p) => uploadPhotoToDriveWebhook(p));
    sendJson(res, 200, { ok: true, count: pending.length });
    return;
  }

  /* ---- API: Shared App State (Points, Drinks, Cocktails, Schedule, Duels) ---- */
  if (pathname === '/api/app/state' && req.method === 'GET') {
    sendJson(res, 200, {
      state: sharedAppState,
      revision: sharedAppRevision,
      connectedClients: appSseClients.size,
      dbMode: cloudDbMode,
      lastSavedAt: cloudDbLastSavedAt
    });
    return;
  }

  if (pathname === '/api/app/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    appSseClients.add(res);
    res.write(`event: app\ndata: ${JSON.stringify({
      state: sharedAppState,
      revision: sharedAppRevision,
      originClientId: 'server-init',
      connectedClients: appSseClients.size
    })}\n\n`);

    const keepAlive = setInterval(() => {
      try { res.write(': ping\n\n'); } catch (_) { clearInterval(keepAlive); }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      appSseClients.delete(res);
    });
    return;
  }

  if (pathname === '/api/app/state' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 5e6);
      const nextState = body && body.state;
      if (!nextState || !Array.isArray(nextState.guests) || !Array.isArray(nextState.schedule)) {
        sendJson(res, 400, { error: 'Estado inválido' });
        return;
      }
      const forceReset = Boolean(body.forceReset);
      const baseRevision = Number(body.baseRevision || 0);

      // Concurrent write protection: if another phone wrote more recently and this isn't an explicit reset,
      // merge collections (pendingDrinks, cocktail votes, duelHistory, karaoke) so nothing gets lost!
      if (sharedAppState && !forceReset && baseRevision > 0 && baseRevision < sharedAppRevision) {
        const merged = { ...nextState };

        // Merge pendingDrinks by id (preserve 'done' if either side marked it drunk)
        const drinkMap = new Map();
        (sharedAppState.pendingDrinks || []).forEach((d) => drinkMap.set(d.id, { ...d }));
        (nextState.pendingDrinks || []).forEach((d) => {
          const prev = drinkMap.get(d.id);
          if (!prev) drinkMap.set(d.id, { ...d });
          else if (d.status === 'done' || prev.status === 'done') drinkMap.set(d.id, { ...d, status: 'done' });
        });
        merged.pendingDrinks = Array.from(drinkMap.values());

        // Merge cocktail votes by voter + keep edited (non-placeholder) cocktails
        const prevCockMap = new Map((sharedAppState.cocktails || []).map((c) => [c.id, c]));
        merged.cocktails = (nextState.cocktails || []).map((c) => {
          const prevC = prevCockMap.get(c.id);
          if (!prevC) return c;
          const voteMap = new Map();
          (prevC.votes || []).forEach((v) => voteMap.set(v.voter, v));
          (c.votes || []).forEach((v) => voteMap.set(v.voter, v));
          const keepPrevMeta = c.isPlaceholder && !prevC.isPlaceholder;
          return {
            ...(keepPrevMeta ? prevC : c),
            votes: Array.from(voteMap.values())
          };
        });

        // Merge duelHistory by id
        const duelMap = new Map();
        (sharedAppState.duelHistory || []).forEach((d) => duelMap.set(d.id, d));
        (nextState.duelHistory || []).forEach((d) => duelMap.set(d.id, d));
        merged.duelHistory = Array.from(duelMap.values());

        sharedAppState = merged;
      } else {
        sharedAppState = nextState;
      }

      broadcastAppState(String(body.clientId || ''));
      sendJson(res, 200, { ok: true, revision: sharedAppRevision, dbMode: cloudDbMode });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  if (pathname === '/api/db/status' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      dbMode: cloudDbMode,
      hasSharedState: Boolean(sharedAppState),
      connectedAppClients: appSseClients.size,
      lastSavedAt: cloudDbLastSavedAt
    });
    return;
  }

  /* ---- Static File Serving ---- */
  let safePath = decodeURIComponent(pathname);
  if (safePath === '/' || safePath === '') safePath = '/index.html';

  // Block accessing private internal directories from static server
  if (
    safePath.startsWith('/karaoke-local') ||
    safePath.startsWith('/singstar-local') ||
    safePath.startsWith('/karaoke-songs') ||
    safePath.includes('..')
  ) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const fullPath = path.join(ROOT_DIR, safePath);
  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(fullPath).pipe(res);
  });
});

loadSingStarCatalog();
loadCloudDbOnStartup().finally(() => {
  server.listen(PORT, '0.0.0.0', () => {
    const lanIp = getLanIp();
    console.log('============================================================');
    console.log('  NOCHEVIEJA 2026 -> 2027 • SERVIDOR PARTY EN MARCHA');
    console.log(`  PC Local:  http://localhost:${PORT}`);
    console.log(`  Móviles:   http://${lanIp}:${PORT}`);
    console.log(`  Persistencia DB: ${cloudDbMode}`);
    console.log('============================================================');
  });
});
