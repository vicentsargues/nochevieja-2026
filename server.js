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
const { execFile, spawn } = require('child_process');
const {
  isValidUltraStarTxt,
  convertTxtToAllKaraokeSong,
  searchUsdbSongs,
  fetchUsdbSongTxtAndMeta
} = require('./lib/usdb-ultrastar');
const {
  fetchBestLrclib,
  cleanTildesInTxt,
  polishTxtWithLrclib
} = require('./lib/ultrastar-polish');

// Load local .env file if present (never overrides already-set process.env)
try {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf-8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
      }
    }
  }
} catch (_) {}

const PORT = Number(process.env.PORT || 8080);
const ROOT_DIR = __dirname;
const ALLKARAOKE_SONGS_DIR = (process.env.ALLKARAOKE_SONGS_DIR || '').trim();
const ALLKARAOKE_PUBLIC_URL = (process.env.ALLKARAOKE_PUBLIC_URL || '').trim().replace(/\/+$/, '');
const ULTRASINGER_PYTHON = (process.env.ULTRASINGER_PYTHON || '').trim();
const ULTRASINGER_SCRIPT = (process.env.ULTRASINGER_SCRIPT || '').trim();
const ULTRASINGER_WORK_DIR = (process.env.ULTRASINGER_WORK_DIR || path.join(os.tmpdir(), 'nochevieja-ultrasinger')).trim();
const SINGSTAR_INDEX_PATHS = [
  ...(ALLKARAOKE_SONGS_DIR ? [path.join(ALLKARAOKE_SONGS_DIR, 'index.json')] : []),
  path.join(ROOT_DIR, 'singstar-local', 'public', 'songs', 'index.json'),
  path.join(ROOT_DIR, 'data', 'singstar-catalog.json')
];
const APP_STATE_FILE = path.join(ROOT_DIR, 'party-app-state.json');
const MUSIC_STATE_FILE = path.join(ROOT_DIR, 'party-music-state.json');
const PHOTOS_STATE_FILE = path.join(ROOT_DIR, 'party-photos-state.json');
const CUSTOM_SONGS_FILE = path.join(ROOT_DIR, 'party-custom-songs.json');
const STATIC_ULTRASTAR_DIR = path.join(ROOT_DIR, 'data', 'ultrastar');
const PHOTOS_DIR = path.join(ROOT_DIR, 'fotos-nochevieja');
const TAPAS_PHOTOS_DIR = path.join(PHOTOS_DIR, 'tapas');
const YTDLP_EXE = path.join(ROOT_DIR, 'karaoke-local', '.venv', 'Scripts', 'yt-dlp.exe');
const DEFAULT_DRIVE_FOLDER_URL = process.env.DRIVE_FOLDER_URL || 'https://drive.google.com/drive/folders/1Ai3rBVMgl2M7oKG50gfbzPRKqSjr9RIb';
const DEFAULT_DRIVE_WEBHOOK_URL = process.env.DRIVE_WEBHOOK_URL || '';
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
const UPSTASH_TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
const UPSTASH_KEY = 'nochevieja_2026_db_v5';
const SPOTIFY_CLIENT_ID = (process.env.SPOTIFY_CLIENT_ID || '').trim();
const SPOTIFY_CLIENT_SECRET = (process.env.SPOTIFY_CLIENT_SECRET || '').trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GROQ_API_KEY = (process.env.GROQ_API_KEY || '').trim();
const OPENAI_API_KEY = (process.env.OPENAI_API_KEY || '').trim();
const USDB_USER = (process.env.USDB_USER || '').trim();
const USDB_PASSWORD = (process.env.USDB_PASSWORD || '').trim();

if (!fs.existsSync(PHOTOS_DIR)) {
  fs.mkdirSync(PHOTOS_DIR, { recursive: true });
}
if (!fs.existsSync(TAPAS_PHOTOS_DIR)) {
  fs.mkdirSync(TAPAS_PHOTOS_DIR, { recursive: true });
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

/* ---------- SingStar / AllKaraoke Catalog Loader + Custom UltraStar Songs ---------- */
let singstarCatalog = [];
let singstarLoadedAt = 0;
let customUltraStarSongs = [];

function normalizeCustomSongRecord(rec) {
  if (!rec || !rec.txt) return null;
  try {
    const converted = convertTxtToAllKaraokeSong(rec.txt, {
      overrideVideo: rec.video || '',
      fixSpanish: false,
      sourceUrl: rec.sourceUrl || ''
    });
    const s = converted.song;
    return {
      id: rec.id || s.id,
      title: s.title || rec.title || 'Sin título',
      artist: s.artist || rec.artist || 'Artista',
      year: s.year || rec.year || '',
      genre: s.genre || rec.genre || '',
      language: Array.isArray(s.language) && s.language.length ? s.language : ['Spanish'],
      isDuet: Boolean(converted.isDuet),
      video: s.video || '',
      source: rec.source || 'txt',
      usdbId: rec.usdbId || '',
      sourceUrl: rec.sourceUrl || s.sourceUrl || '',
      addedBy: rec.addedBy || 'Bisent',
      addedAt: rec.addedAt || new Date().toISOString(),
      txt: converted.cleanTxt
    };
  } catch (_) {
    return null;
  }
}

function loadCustomUltraStarSongsLocal() {
  const map = new Map();
  // 1. Static repo .txt files in data/ultrastar/
  try {
    if (fs.existsSync(STATIC_ULTRASTAR_DIR)) {
      for (const file of fs.readdirSync(STATIC_ULTRASTAR_DIR)) {
        if (!file.toLowerCase().endsWith('.txt')) continue;
        const raw = fs.readFileSync(path.join(STATIC_ULTRASTAR_DIR, file), 'utf-8');
        const rec = normalizeCustomSongRecord({ txt: raw, source: 'repo', addedBy: 'Catálogo Fiesta' });
        if (rec) map.set(rec.id, rec);
      }
    }
  } catch (_) {}

  // 2. Runtime JSON file
  try {
    if (fs.existsSync(CUSTOM_SONGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CUSTOM_SONGS_FILE, 'utf-8'));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const rec = normalizeCustomSongRecord(item);
          if (rec) map.set(rec.id, rec);
        }
      }
    }
  } catch (_) {}

  customUltraStarSongs = Array.from(map.values());
  return customUltraStarSongs;
}

function saveCustomUltraStarSongs(skipCloud = false) {
  try {
    fs.writeFileSync(CUSTOM_SONGS_FILE, JSON.stringify(customUltraStarSongs, null, 2), 'utf-8');
  } catch (_) {}
  if (!skipCloud) scheduleCloudDbSave();
}

function isAllKaraokeDirectSyncEnabled() {
  return Boolean(ALLKARAOKE_SONGS_DIR && fs.existsSync(ALLKARAOKE_SONGS_DIR));
}

function isAiUltraSingerAvailable() {
  return Boolean(
    ULTRASINGER_PYTHON &&
    ULTRASINGER_SCRIPT &&
    fs.existsSync(ULTRASINGER_PYTHON) &&
    fs.existsSync(ULTRASINGER_SCRIPT)
  );
}

function syncCustomSongToAllKaraokeDir(rec) {
  if (!isAllKaraokeDirectSyncEnabled() || !rec || !rec.id || !rec.txt) return false;
  try {
    const safeId = String(rec.id).replace(/[^a-z0-9-_]/gi, '-');
    const txtPath = path.join(ALLKARAOKE_SONGS_DIR, `${safeId}.txt`);
    fs.writeFileSync(txtPath, rec.txt, 'utf-8');

    const indexPath = path.join(ALLKARAOKE_SONGS_DIR, 'index.json');
    if (fs.existsSync(indexPath)) {
      const converted = convertTxtToAllKaraokeSong(rec.txt, {
        overrideVideo: rec.video || '',
        fixSpanish: false,
        sourceUrl: rec.sourceUrl || ''
      });
      const s = converted.song;
      const list = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
      if (Array.isArray(list)) {
        const searchKey = `${s.artist || ''}${s.title || ''}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '');
        const existingIdx = list.findIndex((x) => x && x.id === safeId);
        const maxShortId = list.reduce((m, x) => Math.max(m, Number(x && x.shortId) || 0), 90000);
        const entry = {
          id: safeId,
          title: s.title || rec.title || 'Sin título',
          artist: s.artist || rec.artist || 'Artista',
          video: s.video || rec.video || '',
          language: Array.isArray(s.language) && s.language.length ? s.language : ['Spanish'],
          bpm: Number(s.bpm) || 240,
          gap: Number(s.gap) || 0,
          year: String(s.year || rec.year || '2026'),
          lastUpdate: new Date().toISOString(),
          genre: s.genre || rec.genre || 'Sonora Studio',
          volume: 0.5,
          author: rec.addedBy ? `Sonora (${rec.addedBy})` : 'Sonora Studio',
          sourceUrl: rec.sourceUrl || '',
          tracks: Array.isArray(s.tracks) && s.tracks.length ? s.tracks.map(() => ({ start: 0 })) : [{ start: 0 }],
          shortId: existingIdx >= 0 && list[existingIdx].shortId ? list[existingIdx].shortId : maxShortId + 1,
          tracksCount: Array.isArray(s.tracks) && s.tracks.length ? s.tracks.length : 1,
          search: searchKey,
          local: false
        };
        if (existingIdx >= 0) {
          list[existingIdx] = entry;
        } else {
          list.unshift(entry);
        }
        fs.writeFileSync(indexPath, JSON.stringify(list), 'utf-8');
        singstarLoadedAt = 0;
      }
    }
    return true;
  } catch (err) {
    console.warn('[AllKaraoke Direct Sync] Error escribiendo canción:', err.message);
    return false;
  }
}

function removeCustomSongFromAllKaraokeDir(id) {
  if (!isAllKaraokeDirectSyncEnabled() || !id) return;
  try {
    const safeId = String(id).replace(/[^a-z0-9-_]/gi, '-');
    const txtPath = path.join(ALLKARAOKE_SONGS_DIR, `${safeId}.txt`);
    if (fs.existsSync(txtPath)) fs.unlinkSync(txtPath);
    const indexPath = path.join(ALLKARAOKE_SONGS_DIR, 'index.json');
    if (fs.existsSync(indexPath)) {
      const list = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
      if (Array.isArray(list)) {
        const filtered = list.filter((x) => x && x.id !== safeId);
        if (filtered.length !== list.length) {
          fs.writeFileSync(indexPath, JSON.stringify(filtered), 'utf-8');
          singstarLoadedAt = 0;
        }
      }
    }
  } catch (_) {}
}

function upsertCustomUltraStarSong(record) {
  const clean = normalizeCustomSongRecord(record);
  if (!clean) throw new Error('Archivo UltraStar .txt no válido');
  const idx = customUltraStarSongs.findIndex((s) => s.id === clean.id);
  if (idx >= 0) {
    customUltraStarSongs[idx] = clean;
  } else {
    customUltraStarSongs.unshift(clean);
  }
  saveCustomUltraStarSongs();
  syncCustomSongToAllKaraokeDir(clean);
  return clean;
}

/* ---------- AI UltraSinger Job Queue (YouTube -> SingStar .txt) ---------- */
const aiSingStarJobs = [];
let aiSingStarWorkerBusy = false;
let currentAiChild = null;
let currentAiJobId = null;

function isPidAlive(pid) {
  if (!pid || typeof pid !== 'number') return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (_) {
    return false;
  }
}

const LIVE_OR_BAD_YT_RE =
  /\b(live|directo|en\s*directo|en\s*vivo|concierto|concert|vistalegre|wizink|estadio|bernabeu|velez|river|festival|vina\s*rock|vinarock|arenal|tour|gira|sala\s*apolo|la\s*riviera|acustico|acoustic|unplugged|cover|reaction|reacci|tutorial|guitarra|bateria|bass|karaoke|instrumental|nightcore|speed\s*up|sped\s*up|slowed|reverb|8d|mashup|bootleg|remix)\b/i;

function pickBestYouTubeMatch(ytResults, desiredTitle = '', desiredArtist = '') {
  if (!Array.isArray(ytResults) || !ytResults.length) return null;
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const titleWords = norm(desiredTitle).split(' ').filter((w) => w.length >= 2);
  const artistWords = norm(desiredArtist).split(' ').filter((w) => w.length >= 2);

  // Hard anti-concert filter: if studio/official candidates exist, exclude concerts/live videos completely
  const cleanPool = ytResults.filter((v) => !LIVE_OR_BAD_YT_RE.test(norm(`${v.title} ${v.artist}`)));
  const pool = cleanPool.length ? cleanPool : ytResults;

  let best = pool[0];
  let bestScore = -999;

  for (let i = 0; i < pool.length; i++) {
    const v = pool[i];
    const hay = norm(`${v.title} ${v.artist}`);
    let score = -i * 0.5;
    if (titleWords.length) {
      const matched = titleWords.filter((w) => hay.includes(w)).length;
      score += (matched / titleWords.length) * 14;
      if (matched === titleWords.length) score += 6;
      if (matched === 0) score -= 14;
    }
    if (artistWords.length) {
      const matchedA = artistWords.filter((w) => hay.includes(w)).length;
      score += (matchedA / artistWords.length) * 5;
    }
    if (/official|oficial|audio|letra|lyric|videoclip|topic|visualizer/i.test(`${v.title} ${v.artist}`)) score += 3;
    if (LIVE_OR_BAD_YT_RE.test(hay)) score -= 30;
    const durParts = String(v.duration || '').split(':').map(Number);
    if (durParts.length === 3 || (durParts.length === 2 && durParts[0] >= 8)) score -= 15;

    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best;
}

function findTxtFilesRecursive(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) findTxtFilesRecursive(full, out);
    else if (entry.name.toLowerCase().endsWith('.txt')) out.push(full);
  }
  return out;
}

function patchUltraStarHeader(rawTxt, { title, artist, language, videoId }) {
  const lines = String(rawTxt || '').replace(/\r\n/g, '\n').split('\n');
  const filtered = lines.filter((l) => {
    const up = l.toUpperCase();
    if (title && up.startsWith('#TITLE:')) return false;
    if (artist && up.startsWith('#ARTIST:')) return false;
    if (language && up.startsWith('#LANGUAGE:')) return false;
    if (videoId && up.startsWith('#VIDEO:')) return false;
    if (up.startsWith('#MP3:') || up.startsWith('#AUDIO:') || up.startsWith('#COVER:') || up.startsWith('#BACKGROUND:')) return false;
    return true;
  });
  const header = [];
  if (title) header.push(`#TITLE:${title}`);
  if (artist) header.push(`#ARTIST:${artist}`);
  if (language) header.push(`#LANGUAGE:${language}`);
  if (videoId) header.push(`#VIDEO:v=${videoId}`);
  return [...header, ...filtered].join('\n');
}

async function processNextAiSingStarJob() {
  if (aiSingStarWorkerBusy) return;
  const job = aiSingStarJobs.find((j) => j.status === 'queued');
  if (!job) return;

  if (!isAiUltraSingerAvailable()) {
    job.status = 'error';
    job.stage = 'IA UltraSinger no está instalada en este servidor.';
    job.finishedAt = Date.now();
    return;
  }

  aiSingStarWorkerBusy = true;
  job.status = 'running';
  job.startedAt = Date.now();
  job.stage = 'Consultando letras sincronizadas en LRCLIB y preparando IA...';

  const jobOutDir = path.join(ULTRASINGER_WORK_DIR, job.id);
  try {
    fs.mkdirSync(jobOutDir, { recursive: true });
  } catch (_) {}

  // Pre-fetch synced lyrics from LRCLIB for WhisperX forced alignment!
  const childEnv = { ...process.env, PYTHONUNBUFFERED: '1' };
  try {
    const lrc = await fetchBestLrclib(job.artist, job.title, job.durationSec || 0);
    if (lrc && lrc.syncedLyrics) {
      const lrcPath = path.join(jobOutDir, 'lyrics.lrc');
      fs.writeFileSync(lrcPath, lrc.syncedLyrics, 'utf-8');
      childEnv.ULTRASINGER_LRC_PATH = lrcPath;
      childEnv.ULTRASINGER_LRC_DURATION = String(lrc.duration || 0);
      job.lrclibUsed = `${lrc.artistName} - ${lrc.trackName}`;
      job.stage = `Letra sincronizada encontrada (LRCLIB) · Descargando audio...`;
    } else {
      job.stage = 'Descargando audio de YouTube y preparando IA...';
    }
  } catch (_) {
    job.stage = 'Descargando audio de YouTube y preparando IA...';
  }

  const ytUrl = `https://www.youtube.com/watch?v=${job.youtubeId}`;
  const aiMode = job.mode === 'fast' ? 'fast' : 'precise';
  const args = [
    ULTRASINGER_SCRIPT,
    '-i', ytUrl,
    '-o', jobOutDir,
    '--whisper', process.env.ULTRASINGER_WHISPER_MODEL || 'base',
    '--whisper_compute_type', 'int8',
    '--whisper_batch_size', '4',
    '--crepe', 'tiny',
    '--language', job.langCode || 'es',
    '--quantize_to_key',
    '--format_version', '1.0.0'
  ];
  if (aiMode === 'fast') {
    args.push('--disable_separation');
  } else {
    args.push('--demucs', 'mdx_q');
  }
  if ((process.env.ULTRASINGER_DEVICE || 'cpu').toLowerCase() === 'cpu') {
    args.push('--force_cpu');
  }

  const child = spawn(ULTRASINGER_PYTHON, args, {
    cwd: path.dirname(ULTRASINGER_SCRIPT),
    env: childEnv
  });
  currentAiChild = child;
  currentAiJobId = job.id;
  job.pid = child.pid || null;

  const handleLogChunk = (chunk) => {
    const text = String(chunk || '');
    job.lastLog = (job.lastLog + '\n' + text).slice(-1200);
    job.lastOutputAt = Date.now();
    const low = text.toLowerCase();
    if (low.includes('lrclib forced alignment')) job.stage = 'Alineando letra real palabra por palabra (LRCLIB + WhisperX)...';
    else if (low.includes('download') || low.includes('yt-dlp')) job.stage = 'Descargando audio de YouTube...';
    else if (low.includes('demucs') || low.includes('separat')) job.stage = 'Separando voz de la música (mdx_q)...';
    else if (low.includes('whisper') || low.includes('transcrib')) job.stage = 'Transcribiendo letra y tiempos...';
    else if (low.includes('pitch') || low.includes('crepe') || low.includes('swiftf0') || low.includes('f0')) job.stage = 'Detectando notas musicales...';
    else if (low.includes('creating') || low.includes('ultrastar') || low.includes('saving')) job.stage = 'Generando archivo (.txt)...';
  };

  child.stdout.on('data', handleLogChunk);
  child.stderr.on('data', handleLogChunk);

  const timeoutTimer = setTimeout(() => {
    job.timedOut = true;
    try { child.kill('SIGKILL'); } catch (_) {}
  }, 30 * 60 * 1000);

  child.on('close', async (code) => {
    clearTimeout(timeoutTimer);
    if (currentAiJobId === job.id) {
      currentAiChild = null;
      currentAiJobId = null;
    }
    try {
      const txtFiles = findTxtFilesRecursive(jobOutDir).filter((p) => !/\[karaoke\]\.txt$/i.test(p));
      if (job.cancelled) {
        job.status = 'error';
        job.stage = 'Cancelado manualmente.';
      } else if (code === 0 && txtFiles.length > 0) {
        job.stage = 'Post-verificando letra con LRCLIB y limpiando símbolos "~"...';
        const rawTxt = fs.readFileSync(txtFiles[0], 'utf-8');
        const patched = patchUltraStarHeader(rawTxt, {
          title: job.title,
          artist: job.artist,
          language: job.language || 'Spanish',
          videoId: job.youtubeId
        });
        const polished = await polishTxtWithLrclib(patched, {
          artist: job.artist,
          title: job.title
        });
        const converted = convertTxtToAllKaraokeSong(polished.txt, {
          overrideVideo: job.youtubeId,
          fixSpanish: false,
          sourceUrl: ytUrl
        });
        const saved = upsertCustomUltraStarSong({
          id: converted.song.id,
          title: job.title || converted.song.title,
          artist: job.artist || converted.song.artist,
          year: converted.song.year || '2026',
          genre: converted.song.genre || 'IA SingStar',
          language: [job.language || 'Spanish'],
          video: job.youtubeId,
          source: 'ai-ultrasinger',
          sourceUrl: ytUrl,
          addedBy: job.addedBy || 'Studio',
          txt: converted.cleanTxt
        });
        job.status = 'done';
        job.polish = {
          removedTildes: polished.removedTildes,
          wordsFixed: polished.wordsFixed,
          matchedPct: polished.matchedPct,
          lrcSource: polished.lrcSource || job.lrclibUsed || ''
        };
        const details = [];
        if (polished.removedTildes > 0) details.push(`${polished.removedTildes} "~" limpiados`);
        if (polished.wordsFixed > 0) details.push(`${polished.wordsFixed} palabras verificadas con LRCLIB`);
        else if (job.lrclibUsed) details.push('letra real LRCLIB');
        job.stage = details.length ? `Lista para cantar (${details.join(' · ')})` : 'Lista para cantar';
        job.song = buildPublicCustomSongSummary(saved);
      } else {
        job.status = 'error';
        job.stage = job.timedOut
          ? 'Superó el límite de 30 minutos. Prueba con el modo Rápido.'
          : `UltraSinger terminó con código ${code}. Prueba el modo Rápido o selecciona otro vídeo.`;
      }
    } catch (err) {
      job.status = 'error';
      job.stage = `Error procesando el .txt generado: ${err.message}`;
    } finally {
      job.finishedAt = Date.now();
      job.pid = null;
      try { fs.rmSync(jobOutDir, { recursive: true, force: true }); } catch (_) {}
      aiSingStarWorkerBusy = false;
      setImmediate(processNextAiSingStarJob);
    }
  });

  child.on('error', (err) => {
    clearTimeout(timeoutTimer);
    job.status = 'error';
    job.stage = `Error lanzando UltraSinger: ${err.message}`;
    job.finishedAt = Date.now();
    aiSingStarWorkerBusy = false;
    setImmediate(processNextAiSingStarJob);
  });
}

function buildPublicCustomSongSummary(rec) {
  return {
    id: rec.id,
    title: rec.title,
    artist: rec.artist,
    year: rec.year || '',
    genre: rec.genre || '',
    language: rec.language || ['Spanish'],
    isDuet: Boolean(rec.isDuet),
    isCustom: true,
    video: rec.video || '',
    source: rec.source || 'txt',
    usdbId: rec.usdbId || '',
    sourceUrl: rec.sourceUrl || '',
    addedBy: rec.addedBy || 'Bisent',
    addedAt: rec.addedAt || '',
    txt: rec.txt
  };
}

loadCustomUltraStarSongsLocal();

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

const resolvingYouTubeTrackIds = new Set();

function resolveYouTubeIdForTrack(track) {
  if (!track || track.youtubeId || resolvingYouTubeTrackIds.has(track.id)) return;
  resolvingYouTubeTrackIds.add(track.id);
  const queryText = `${track.title} ${track.artist || ''} official audio`;

  const applyVid = (vid) => {
    resolvingYouTubeTrackIds.delete(track.id);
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
        resolveYouTubeIdViaWeb(queryText).then(applyVid).catch(() => resolvingYouTubeTrackIds.delete(track.id));
      }
    );
  } else {
    resolveYouTubeIdViaWeb(queryText).then(applyVid).catch(() => resolvingYouTubeTrackIds.delete(track.id));
  }
}

function prefetchUpcomingYouTubeIds(ahead = 3) {
  const q = musicState.queue || [];
  if (!q.length) return;
  const start = Math.max(0, Math.min(musicState.currentIndex || 0, q.length - 1));
  const limit = Math.min(ahead, q.length);
  for (let offset = 0; offset < limit; offset++) {
    const idx = (start + offset) % q.length;
    const tr = q[idx];
    if (tr && !tr.youtubeId) {
      resolveYouTubeIdForTrack(tr);
    }
  }
}

/* ---------- AI DJ Mega Playlist Generator (LLM + Smart Zero-Key Multi-Clause Engine) ---------- */
const GENRE_ARTIST_SEEDS = [
  {
    id: 'pop_clasico_es',
    label: 'Pop clásico español',
    patterns: [/\bpop\b.*\bclasic/, /\bclasic.*\bpop\b/, /\bpop\b.*\b80/, /\bpop\b.*\b90/, /\bpop\s+espa[nñ]ol\b/, /\bclasicos?\s+espa[nñ]ol/],
    artists: ['Mecano', 'Hombres G', 'Estopa', 'El Canto del Loco', 'La Oreja de Van Gogh', 'Loquillo', 'Alaska y Dinarama', 'Duncan Dhu', 'Joaquin Sabina', 'Jarabe de Palo', 'Pereza', 'Amaral', 'Fito y Fitipaldis', 'Nacha Pop', 'Radio Futura', 'Seguridad Social', 'La Union', 'Melendi']
  },
  {
    id: 'pop_rock_2000',
    label: 'Pop-Rock 2000s',
    patterns: [/\bpop[\s-]*rock\b.*\b2000/, /\bpop[\s-]*rock\b/, /\b2000s?\b.*\b(rock|pop)\b/, /\b(rock|pop)\b.*\b2000/],
    artists: ['El Canto del Loco', 'Pereza', 'Amaral', 'Estopa', 'Fito y Fitipaldis', 'La Oreja de Van Gogh', 'Melendi', 'Despistaos', 'Pignoise', 'M-Clan', 'La Fuga', 'Marea', 'Green Day', 'Blink-182', 'Avril Lavigne', 'The Killers', 'Linkin Park', 'Coldplay', 'Red Hot Chili Peppers', 'Arctic Monkeys']
  },
  {
    id: 'rock_es',
    label: 'Rock / Punk español',
    patterns: [/\brock\b.*\bespa[nñ]ol/, /\bpunk\b/, /\brock\s+urbano\b/, /\brock\s+nacional\b/, /\brock\s+kalimotx/, /\bmetal\s+espa[nñ]ol/],
    artists: ['Extremoduro', 'Marea', 'Desakato', 'Sons of Aguirre', 'La Fuga', 'Platero y Tu', 'Boikot', 'Ska-P', 'La Polla Records', 'Barricada', 'Robe', 'Fito y Fitipaldis', 'Los Suaves', 'Reincidentes', 'Kaotiko', 'Lendakaris Muertos', 'Heroes del Silencio', 'Sober']
  },
  {
    id: 'reggaeton_viejo',
    label: 'Reggaeton antiguo',
    patterns: [/\breggaeton\b.*\b(viej|antigu|clasic|2000|old)/, /\bperreo\b.*\b(viej|antigu|clasic)/, /\bold\s+school\b.*\breggaeton/],
    artists: ['Daddy Yankee', 'Don Omar', 'Wisin y Yandel', 'Tego Calderon', 'Hector El Father', 'Zion y Lennox', 'Plan B', 'Nicky Jam', 'Tito El Bambino', 'Calle 13', 'Alexis y Fido', 'Arcangel']
  },
  {
    id: 'reggaeton_actual',
    label: 'Reggaeton & Hits Fiesta',
    patterns: [/\breggaeton\b/, /\bperreo\b/, /\burbano\b/, /\bhits?\s+actual/, /\btemazos?\s+actual/],
    artists: ['Bad Bunny', 'Quevedo', 'Karol G', 'Feid', 'Rauw Alejandro', 'Myke Towers', 'Bizarrap', 'Rosalia', 'J Balvin', 'Ozuna', 'Mora', 'Saiko', 'Lola Indigo', 'Aitana', 'Vicco']
  },
  {
    id: 'indie_es',
    label: 'Indie español',
    patterns: [/\bindie\b/],
    artists: ['Vetusta Morla', 'Izal', 'Arde Bogota', 'Viva Suecia', 'Love of Lesbian', 'Lori Meyers', 'Supersubmarina', 'Leiva', 'Dorian', 'Shinova', 'Carolina Durante', 'Rigoberta Bandini', 'Sidonie', 'Miss Caffeina']
  },
  {
    id: 'verbena',
    label: 'Verbena & Pachangueo',
    patterns: [/\bverbena\b/, /\bpachangueo\b/, /\bfiesta\s+espa[nñ]ol/, /\bnochevieja\b/, /\bguateque\b/],
    artists: ['Camela', 'Estopa', 'King Africa', 'Raffaella Carra', 'Sonia y Selena', 'David Bisbal', 'Chayanne', 'Juan Magan', 'Pitbull', 'La Pegatina', 'Los Del Rio', 'Las Ketchup', 'Nino Bravo', 'Camilo Sesto', 'Mecano']
  },
  {
    id: 'rumba_flamenco',
    label: 'Rumba & Flamenquito',
    patterns: [/\brumba\b/, /\bflamenc/, /\bflamenquit/],
    artists: ['Estopa', 'El Barrio', 'Melendi', 'Fondo Flamenco', 'Los Delinqüentes', 'Andy y Lucas', 'Camela', 'Kiko Veneno', 'Gipsy Kings', 'Rosario', 'Ketama', 'Demarco Flamenco', 'Maka']
  },
  {
    id: 'electronica_remember',
    label: 'Remember & Electrónica',
    patterns: [/\btechno\b/, /\belectronic/, /\bremember\b/, /\bdance\b/, /\bedm\b/, /\bhouse\b/, /\bmakina\b/],
    artists: ['Avicii', 'David Guetta', 'Calvin Harris', 'Daft Punk', 'Safri Duo', 'Gigi D Agostino', 'Cascada', 'Vengaboys', 'Eiffel 65', 'Tiesto', 'Swedish House Mafia', 'Alice Deejay', 'Chimo Bayo', 'Martin Garrix']
  },
  {
    id: 'rap_es',
    label: 'Rap español',
    patterns: [/\brap\b/, /\bhip[\s-]*hop\b/],
    artists: ['Kase.O', 'Violadores del Verso', 'SFDK', 'Natos y Waor', 'Ayax y Prok', 'Nach', 'ToteKing', 'C. Tangana', 'Cruz Cafune', 'Delaossa', 'Trueno', 'Wos', 'Kaze', 'Falsalarma']
  },
  {
    id: 'rock_int',
    label: 'Rock internacional',
    patterns: [/\brock\b/],
    artists: ['Queen', 'AC/DC', 'Nirvana', 'Guns N Roses', 'Red Hot Chili Peppers', 'Arctic Monkeys', 'Green Day', 'Linkin Park', 'Bon Jovi', 'Foo Fighters', 'The Rolling Stones', 'Oasis', 'Blur', 'Metallica']
  },
  {
    id: 'pop_int',
    label: 'Pop internacional',
    patterns: [/\bpop\b/],
    artists: ['Dua Lipa', 'The Weeknd', 'Bruno Mars', 'Lady Gaga', 'Rihanna', 'Coldplay', 'Katy Perry', 'Michael Jackson', 'Madonna', 'ABBA', 'Shakira', 'Ed Sheeran', 'Taylor Swift', 'Harry Styles']
  },
  {
    id: 'salsa_bachata',
    label: 'Salsa & Bachata',
    patterns: [/\bsalsa\b/, /\bbachata\b/, /\blatino\b/],
    artists: ['Marc Anthony', 'Romeo Santos', 'Aventura', 'Juan Luis Guerra', 'Manuel Turizo', 'Prince Royce', 'Celia Cruz', 'Hector Lavoe', 'Ruben Blades', 'Gente de Zona']
  }
];

function shuffleArray(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function fixCommonSpanishMusicTypos(text) {
  return String(text || '')
    .replace(/\bpoop\b/gi, 'pop')
    .replace(/\bporp\b/gi, 'pop')
    .replace(/\besopa[nñ]ol(a|es|as)?\b/gi, 'español$1')
    .replace(/\bespanol(a|es|as)?\b/gi, 'español$1')
    .replace(/\breguet[oó]n\b/gi, 'reggaeton')
    .replace(/\breget[oó]n\b/gi, 'reggaeton')
    .replace(/\bo\s+f\b/gi, 'of')
    .replace(/\bcancio\s+es\b/gi, 'canciones')
    .replace(/\bcancione\b/gi, 'canciones')
    .replace(/\bquiro\b/gi, 'quiero')
    .replace(/\bdespues\b/gi, 'después')
    .replace(/\btambien\b/gi, 'también')
    .replace(/\brok\b/gi, 'rock')
    .replace(/\btekno\b/gi, 'techno')
    .replace(/\bindi\b/gi, 'indie')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePromptClauses(rawPrompt) {
  const fixed = fixCommonSpanishMusicTypos(rawPrompt);
  // Split into natural Spanish sub-requests while preserving artist names like "Alaska y Dinarama" or "Wisin y Yandel"
  const splitter = /(?:\s*[;,\n]\s*|\s+(?:y\s+)?(?:después|luego|también|además|añade|añádeme|mete|méteme|ponme|pon|seguido\s+de)\s+|\s+y\s+(?=(?:un\s+par|unas?\s+cuantas?|varias?|muchas?|algunas?|algo|un\s+poco|más|otras?|\d+|pop|rock|punk|metal|reggaeton|perreo|indie|verbena|pachangueo|techno|electr[oó]nic|remember|rap|hip[\s-]*hop|rumba|flamenc|salsa|bachata|hits?|temazos?|cl[aá]sicos?)\b))/i;
  const rawParts = fixed.split(splitter).map((s) => s.trim()).filter(Boolean);

  const clauses = [];
  for (const part of rawParts) {
    let text = part
      .replace(/^(?:hola\s*,?\s*)?(?:por\s+favor\s*,?\s*)?(?:quiero\s+que\s+(?:me\s+)?)?(?:puedas?\s+)?(?:ponme|póngame|pongas|ponga|añade|añádeme|añadas|mete|méteme|genera|genérame|hazme|crea|dame|busca|búscame)\s+/i, '')
      .replace(/^(?:y\s+|con\s+|también\s+|después\s+|luego\s+|además\s+)+/i, '')
      .trim();

    if (!text || text.length < 2) continue;

    let exactCount = null;
    let weight = 1.5;

    const numMatch = text.match(/^(?:unas?\s+)?(\d{1,2})\s+(?:canciones?\s+|temas?\s+|temazos?\s+)?(?:de\s+)?/i);
    if (numMatch) {
      exactCount = Math.max(1, Math.min(50, Number(numMatch[1])));
      text = text.slice(numMatch[0].length);
    } else if (/^un\s+par\b/i.test(text)) {
      exactCount = 2;
      text = text.replace(/^un\s+par\s+(?:de\s+)?(?:canciones?\s+|temas?\s+|temazos?\s+)?(?:de\s+)?/i, '');
    } else if (/^(?:dos)\s+(?:canciones?|temas?|temazos?|de)\b/i.test(text)) {
      exactCount = 2;
      text = text.replace(/^dos\s+(?:canciones?\s+|temas?\s+|temazos?\s+)?(?:de\s+)?/i, '');
    } else if (/^(?:tres)\s+(?:canciones?|temas?|temazos?|de)\b/i.test(text)) {
      exactCount = 3;
      text = text.replace(/^tres\s+(?:canciones?\s+|temas?\s+|temazos?\s+)?(?:de\s+)?/i, '');
    } else if (/^(?:cuatro)\s+(?:canciones?|temas?|temazos?|de)\b/i.test(text)) {
      exactCount = 4;
      text = text.replace(/^cuatro\s+(?:canciones?\s+|temas?\s+|temazos?\s+)?(?:de\s+)?/i, '');
    } else if (/^(?:cinco)\s+(?:canciones?|temas?|temazos?|de)\b/i.test(text)) {
      exactCount = 5;
      text = text.replace(/^cinco\s+(?:canciones?\s+|temas?\s+|temazos?\s+)?(?:de\s+)?/i, '');
    } else if (/^(?:una\s+sola|un\s+tema|una\s+canci[oó]n)\b/i.test(text)) {
      exactCount = 1;
      text = text.replace(/^(?:una\s+sola|un\s+tema|una\s+canci[oó]n)\s+(?:de\s+)?/i, '');
    } else if (/^(?:much[ao]s?|bastantes?|sobre\s+todo)\b/i.test(text)) {
      weight = 3.0;
      text = text.replace(/^(?:much[ao]s?|bastantes?|sobre\s+todo)\s+(?:canciones?\s+|temas?\s+|temazos?\s+)?(?:de\s+)?/i, '');
    } else if (/^(?:unas?\s+cuantas?|varias?|varios)\b/i.test(text)) {
      weight = 2.4;
      text = text.replace(/^(?:unas?\s+cuantas?|varias?|varios)\s+(?:canciones?\s+|temas?\s+|temazos?\s+)?(?:de\s+)?/i, '');
    } else if (/^(?:algo|un\s+poco|alguna|algunas|alguno|algunos)\b/i.test(text)) {
      weight = 1.25;
      text = text.replace(/^(?:algo|un\s+poco|algunas?|algunos?)\s+(?:as[ií]\s+)?(?:como\s+)?(?:canciones?\s+|temas?\s+|temazos?\s+)?(?:de\s+)?/i, '');
    }

    // Strip remaining Spanish filler words at start/end
    text = text
      .replace(/^(?:canciones?|temas?|temazos?|m[uú]sica|playlist|algo|as[ií]|como|tipo|estilo|del?\s+estilo|rollo|del?\s+rollo)\s+(?:de\s+)?/i, '')
      .replace(/^(?:de\s+|del\s+|la\s+|el\s+)/i, '')
      .replace(/\s+(?:por\s+favor|pls|please|gracias)$/i, '')
      .trim();

    if (text.length >= 2) {
      clauses.push({ query: text, exactCount, weight });
    }
  }

  if (!clauses.length) {
    clauses.push({ query: fixed, exactCount: null, weight: 1 });
  }
  return clauses;
}

function allocateClauseCounts(clauses, totalCount) {
  const n = clauses.length;
  const allocated = new Array(n).fill(0);
  let remaining = totalCount;

  // 1. Honor exact counts first (scaling down only if user asked for more exact items than totalCount)
  const exactIndices = [];
  let exactSum = 0;
  clauses.forEach((c, i) => {
    if (c.exactCount != null) {
      exactIndices.push(i);
      exactSum += c.exactCount;
    }
  });

  const flexIndices = clauses.map((_, i) => i).filter((i) => clauses[i].exactCount == null);

  if (exactIndices.length > 0) {
    const reserveForFlex = flexIndices.length;
    const maxForExact = Math.max(1, totalCount - reserveForFlex);
    if (exactSum <= maxForExact) {
      exactIndices.forEach((i) => {
        allocated[i] = clauses[i].exactCount;
        remaining -= allocated[i];
      });
    } else {
      exactIndices.forEach((i) => {
        allocated[i] = Math.max(1, Math.round((clauses[i].exactCount / exactSum) * maxForExact));
        remaining -= allocated[i];
      });
    }
  }

  // 2. Distribute remaining across flexible clauses by weight
  if (flexIndices.length > 0 && remaining > 0) {
    const totalWeight = flexIndices.reduce((acc, i) => acc + (clauses[i].weight || 1), 0);
    let assigned = 0;
    const fracs = flexIndices.map((i) => {
      const ideal = (clauses[i].weight / totalWeight) * remaining;
      const base = Math.max(1, Math.floor(ideal));
      allocated[i] = base;
      assigned += base;
      return { i, frac: ideal - Math.floor(ideal) };
    });

    let diff = remaining - assigned;
    if (diff > 0) {
      fracs.sort((a, b) => b.frac - a.frac);
      for (let k = 0; k < diff; k++) {
        allocated[fracs[k % fracs.length].i]++;
      }
    } else if (diff < 0) {
      fracs.sort((a, b) => a.frac - b.frac);
      for (let k = 0; k < -diff; k++) {
        const idx = fracs[k % fracs.length].i;
        if (allocated[idx] > 1) allocated[idx]--;
      }
    }
  } else if (remaining > 0) {
    // All clauses were exact but summed to less than totalCount -> distribute remainder cleanly
    for (let k = 0; k < remaining; k++) {
      allocated[k % n]++;
    }
  }

  return clauses.map((c, i) => ({ ...c, targetCount: Math.max(1, allocated[i]) }));
}

function matchGenreSeed(clauseQuery) {
  const norm = normalizeSearchKey(clauseQuery);
  for (const g of GENRE_ARTIST_SEEDS) {
    if (g.patterns.some((re) => re.test(norm))) {
      return g;
    }
  }
  return null;
}

async function fetchDeezerArtistTopTracks(artistQuery, limit = 10) {
  try {
    const arResp = await fetch(`https://api.deezer.com/search/artist?q=${encodeURIComponent(artistQuery)}&limit=5`);
    if (!arResp.ok) return { artistName: '', tracks: [] };
    const arData = await arResp.json();
    const candidates = Array.isArray(arData && arData.data) ? arData.data : [];
    if (!candidates.length) return { artistName: '', tracks: [] };

    const qNorm = normalizeSearchKey(artistQuery);
    const qWords = qNorm.split(' ').filter(Boolean);
    let bestArtist = null;
    for (const c of candidates) {
      const aNorm = normalizeSearchKey(c.name || '');
      if (!aNorm) continue;
      const exactOrContains = aNorm === qNorm || aNorm.includes(qNorm) || qNorm.includes(aNorm);
      const wordOverlap = qWords.length > 0 && qWords.every((w) => aNorm.includes(w));
      if (exactOrContains || wordOverlap) {
        bestArtist = c;
        break;
      }
    }
    if (!bestArtist) return { artistName: '', tracks: [] };

    const topLimit = Math.min(Math.max(limit * 2, 15), 50);
    const topResp = await fetch(`https://api.deezer.com/artist/${bestArtist.id}/top?limit=${topLimit}`);
    if (!topResp.ok) return { artistName: bestArtist.name, tracks: [] };
    const topData = await topResp.json();
    const items = Array.isArray(topData && topData.data) ? topData.data : [];
    const seen = new Set();
    const tracks = [];
    for (const t of items) {
      if (!t || !t.title) continue;
      const artist = (t.artist && t.artist.name) || bestArtist.name;
      const key = `${normalizeSearchKey(t.title)}|${normalizeSearchKey(artist)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tracks.push({
        title: t.title,
        artist,
        artwork: (t.album && (t.album.cover_medium || t.album.cover)) || bestArtist.picture_medium || '',
        previewUrl: t.preview || '',
        spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(`${t.title} ${artist}`)}`,
        youtubeId: ''
      });
    }
    return { artistName: bestArtist.name, tracks };
  } catch (_) {
    return { artistName: '', tracks: [] };
  }
}

async function fetchGenreSeedTracks(genreSeed, count, globalSeen) {
  const pickedArtists = shuffleArray(genreSeed.artists);
  const perArtist = count <= 10 ? 1 : count <= 25 ? 2 : 4;
  const neededArtists = pickedArtists.slice(0, Math.min(pickedArtists.length, Math.max(count + 2, 12)));

  const results = [];
  const batchSize = 6;
  for (let i = 0; i < neededArtists.length && results.length < count; i += batchSize) {
    const chunk = neededArtists.slice(i, i + batchSize);
    const fetched = await Promise.all(chunk.map((a) => fetchDeezerArtistTopTracks(a, perArtist + 3)));
    for (const res of fetched) {
      if (!res.tracks.length) continue;
      // Pick from top hits with slight variety so repeated generations stay fresh
      const pool = shuffleArray(res.tracks.slice(0, Math.min(res.tracks.length, 6)));
      let addedForArtist = 0;
      for (const tr of pool) {
        const k = `${normalizeSearchKey(tr.title)}|${normalizeSearchKey(tr.artist)}`;
        if (globalSeen.has(k)) continue;
        globalSeen.add(k);
        results.push(tr);
        addedForArtist++;
        if (addedForArtist >= perArtist || results.length >= count) break;
      }
      if (results.length >= count) break;
    }
  }
  return results;
}

async function fetchDeezerMultiPlaylistTracks(query, count, globalSeen) {
  try {
    const plResp = await fetch(`https://api.deezer.com/search/playlist?q=${encodeURIComponent(query)}&limit=5`);
    if (!plResp.ok) return [];
    const plData = await plResp.json();
    const playlists = Array.isArray(plData && plData.data) ? plData.data.slice(0, 3) : [];
    if (!playlists.length) return [];

    const tracksLists = await Promise.all(
      playlists.map((p) =>
        fetch(`https://api.deezer.com/playlist/${p.id}/tracks?limit=40`)
          .then((r) => (r.ok ? r.json() : { data: [] }))
          .then((d) => (Array.isArray(d && d.data) ? d.data : []))
          .catch(() => [])
      )
    );

    const combined = shuffleArray(tracksLists.flat());
    const artistCount = new Map();
    const out = [];
    const maxPerArtist = count <= 15 ? 1 : 2;

    for (const t of combined) {
      if (!t || !t.title) continue;
      const artist = (t.artist && t.artist.name) || 'Artista';
      const aKey = normalizeSearchKey(artist);
      if ((artistCount.get(aKey) || 0) >= maxPerArtist) continue;
      const k = `${normalizeSearchKey(t.title)}|${aKey}`;
      if (globalSeen.has(k)) continue;
      globalSeen.add(k);
      artistCount.set(aKey, (artistCount.get(aKey) || 0) + 1);
      out.push({
        title: t.title,
        artist,
        artwork: (t.album && (t.album.cover_medium || t.album.cover)) || '',
        previewUrl: t.preview || '',
        spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(`${t.title} ${artist}`)}`,
        youtubeId: ''
      });
      if (out.length >= count) break;
    }
    return out;
  } catch (_) {
    return [];
  }
}

async function callLLMForPlaylist(prompt, count) {
  const sysPrompt = `Eres un DJ experto en música de fiesta en España y del mundo.
El usuario te dará una petición en lenguaje coloquial (puede tener faltas de ortografía).
Devuelve ÚNICAMENTE un JSON válido con el formato:
{"songs":[{"title":"Nombre exacto de la canción","artist":"Artista exacto"}]}
Reglas estrictas:
1. Devuelve EXACTAMENTE ${count} canciones reales, famosas y muy disfrutables (nada de inventar canciones).
2. Respeta escrupulosamente las cantidades, proporciones, artistas, géneros y orden que pida el usuario (ej. "un par de X" = 2 de X; "después..." = en ese orden).
3. No repitas ninguna canción.
4. Corrige mentalmente faltas de ortografía del usuario (ej. "poop clasico esopañol" = pop clásico español, "sons o f aguirre" = Sons of Aguirre).`;

  const userMsg = `Genera una playlist de EXACTAMENTE ${count} canciones para esta petición:\n"${prompt}"`;

  // 1. Google Gemini (free tier via GEMINI_API_KEY)
  if (GEMINI_API_KEY) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${sysPrompt}\n\n${userMsg}` }] }],
            generationConfig: {
              temperature: 0.7,
              responseMimeType: 'application/json'
            }
          })
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = JSON.parse(rawText);
        if (parsed && Array.isArray(parsed.songs) && parsed.songs.length > 0) {
          return { engine: 'gemini', songs: parsed.songs.slice(0, count) };
        }
      }
    } catch (e) {
      console.warn('[AI DJ] Gemini fallback:', e.message);
    }
  }

  // 2. Groq (free tier via GROQ_API_KEY)
  if (GROQ_API_KEY) {
    try {
      const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          temperature: 0.7,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: userMsg }
          ]
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const rawText = data?.choices?.[0]?.message?.content || '';
        const parsed = JSON.parse(rawText);
        if (parsed && Array.isArray(parsed.songs) && parsed.songs.length > 0) {
          return { engine: 'groq', songs: parsed.songs.slice(0, count) };
        }
      }
    } catch (e) {
      console.warn('[AI DJ] Groq fallback:', e.message);
    }
  }

  // 3. OpenAI (OPENAI_API_KEY)
  if (OPENAI_API_KEY) {
    try {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${OPENAI_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.7,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: userMsg }
          ]
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const rawText = data?.choices?.[0]?.message?.content || '';
        const parsed = JSON.parse(rawText);
        if (parsed && Array.isArray(parsed.songs) && parsed.songs.length > 0) {
          return { engine: 'openai', songs: parsed.songs.slice(0, count) };
        }
      }
    } catch (e) {
      console.warn('[AI DJ] OpenAI fallback:', e.message);
    }
  }

  return null;
}

async function resolveTrackMetadataQuick(title, artist) {
  try {
    const res = await searchMusicUnified(`${title} ${artist}`, 'auto', 3);
    if (res && Array.isArray(res.results) && res.results.length > 0) {
      const hit = res.results[0];
      return {
        title: hit.title || title,
        artist: hit.artist || artist,
        artwork: hit.artwork || '',
        previewUrl: hit.previewUrl || '',
        spotifyUrl: hit.spotifyUrl || `https://open.spotify.com/search/${encodeURIComponent(`${title} ${artist}`)}`,
        youtubeId: hit.youtubeId || ''
      };
    }
  } catch (_) {}
  return {
    title,
    artist,
    artwork: '',
    previewUrl: '',
    spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(`${title} ${artist}`)}`,
    youtubeId: ''
  };
}

async function generateAiMegaPlaylist(prompt, requestedCount, shuffle = false, existingQueue = []) {
  const count = [10, 25, 50].includes(Number(requestedCount))
    ? Number(requestedCount)
    : Math.max(1, Math.min(50, Number(requestedCount) || 10));

  const globalSeen = new Set();
  for (const t of existingQueue || []) {
    globalSeen.add(`${normalizeSearchKey(t.title)}|${normalizeSearchKey(t.artist)}`);
  }

  // Tier 1: Real LLM if API key is configured
  const llmRes = await callLLMForPlaylist(prompt, count);
  if (llmRes && llmRes.songs.length > 0) {
    const resolved = [];
    const batchSize = 6;
    for (let i = 0; i < llmRes.songs.length; i += batchSize) {
      const chunk = llmRes.songs.slice(i, i + batchSize);
      const batch = await Promise.all(
        chunk.map((s) => resolveTrackMetadataQuick(String(s.title || '').trim(), String(s.artist || '').trim() || 'Artista'))
      );
      for (const tr of batch) {
        if (!tr.title) continue;
        const k = `${normalizeSearchKey(tr.title)}|${normalizeSearchKey(tr.artist)}`;
        if (globalSeen.has(k)) continue;
        globalSeen.add(k);
        resolved.push(tr);
      }
    }
    const finalList = shuffle ? shuffleArray(resolved) : resolved;
    return {
      engine: llmRes.engine,
      breakdown: [`IA ${llmRes.engine.toUpperCase()} (${finalList.length} temas)`],
      tracks: finalList.slice(0, count)
    };
  }

  // Tier 2: Built-in Zero-Key Smart Spanish Multi-Clause DJ Engine
  const rawClauses = parsePromptClauses(prompt);
  const plannedClauses = allocateClauseCounts(rawClauses, count);
  const allTracks = [];
  const breakdown = [];

  for (const clause of plannedClauses) {
    const need = clause.targetCount;
    let picked = [];
    let label = clause.query;

    // A) Check curated Spanish/Party genre seeds first (prevents off-genre playlist spam)
    const genreSeed = matchGenreSeed(clause.query);
    if (genreSeed) {
      label = genreSeed.label;
      picked = await fetchGenreSeedTracks(genreSeed, need, globalSeen);
    }

    // B) Otherwise try exact artist top tracks (e.g. Desakato, Sons of Aguirre, Marea, Estopa...)
    if (picked.length < need && !genreSeed) {
      const artistRes = await fetchDeezerArtistTopTracks(clause.query, need + 4);
      if (artistRes.tracks.length > 0) {
        label = artistRes.artistName || clause.query;
        // Take top hits with subtle shuffle inside top pool so every generation feels alive
        const topPool = artistRes.tracks.slice(0, Math.max(need + 5, 10));
        const ordered = need >= topPool.length ? topPool : topPool.slice(0, Math.ceil(need * 0.6)).concat(shuffleArray(topPool.slice(Math.ceil(need * 0.6))));
        for (const tr of ordered) {
          const k = `${normalizeSearchKey(tr.title)}|${normalizeSearchKey(tr.artist)}`;
          if (globalSeen.has(k)) continue;
          globalSeen.add(k);
          picked.push(tr);
          if (picked.length >= need) break;
        }
      }
    }

    // C) Multi-playlist search fallback for niche styles/eras/themes
    if (picked.length < need) {
      const extra = await fetchDeezerMultiPlaylistTracks(clause.query, need - picked.length, globalSeen);
      picked.push(...extra);
    }

    // D) Direct unified track search fallback (Spotify / Deezer / YouTube)
    if (picked.length < need) {
      const direct = await searchMusicUnified(clause.query, 'auto', Math.min(15, (need - picked.length) + 4));
      for (const tr of (direct.results || [])) {
        const k = `${normalizeSearchKey(tr.title)}|${normalizeSearchKey(tr.artist)}`;
        if (globalSeen.has(k)) continue;
        globalSeen.add(k);
        picked.push({
          title: tr.title,
          artist: tr.artist,
          artwork: tr.artwork || '',
          previewUrl: tr.previewUrl || '',
          spotifyUrl: tr.spotifyUrl || `https://open.spotify.com/search/${encodeURIComponent(`${tr.title} ${tr.artist}`)}`,
          youtubeId: tr.youtubeId || ''
        });
        if (picked.length >= need) break;
      }
    }

    if (picked.length > 0) {
      breakdown.push(`${label} (${picked.length})`);
      allTracks.push(...picked);
    }
  }

  // If any clause yielded fewer tracks than needed, top up cleanly using the first clause/genre so user gets exact count
  if (allTracks.length < count && plannedClauses.length > 0) {
    const deficit = count - allTracks.length;
    const extra = await fetchDeezerMultiPlaylistTracks(fixCommonSpanishMusicTypos(prompt), deficit, globalSeen);
    if (extra.length) {
      allTracks.push(...extra);
      breakdown.push(`Extra (${extra.length})`);
    }
  }

  const finalList = shuffle ? shuffleArray(allTracks) : allTracks;
  return {
    engine: 'smart-dj',
    breakdown,
    tracks: finalList.slice(0, count)
  };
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
const REMOVED_GUEST_IDS = new Set(['keka', 'husband']);

const DEFAULT_SCHEDULE_V53 = [
  {
    id: 'plan-1',
    time: '13:30',
    emoji: '🥂',
    title: 'Llegada y Copa de Bienvenida',
    desc: 'Llegada del grupo (si Marcos consigue cuadrar los transbordos a tiempo) y copa de bienvenida para empezar el día.',
    category: 'comida',
    host: 'Todos',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-2',
    time: '14:00',
    emoji: '🥘',
    title: 'La Paella de Koki',
    desc: 'Paella a cargo de Koki, que hoy viene con noche libre y ganas de liarla.',
    category: 'comida',
    host: 'Koki',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-3',
    time: '15:45',
    emoji: '🎲',
    title: 'Juegos de Mesa',
    desc: 'Sobremesa con los juegos de mesa que elijamos ese día. Puntos en juego para el ganador (+50 pts) y el subcampeón (+25 pts).',
    category: 'juegos',
    host: 'Todos',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-mtg',
    time: '16:30',
    emoji: '🃏',
    title: 'Partiditas de Magic (MTG)',
    desc: 'Partidas de Magic: The Gathering en la sobremesa. Prohibido que Rodrigo apueste sobres de cartitas. Puntos en juego para el ganador y el subcampeón.',
    category: 'juegos',
    host: 'Rodrigo & Bisent',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-4',
    time: '17:00',
    emoji: '🍸',
    title: 'Concurso de Cócteles y Cata',
    desc: 'Arranca la barra a las 17:00. Cada invitado prepara su cóctel de autor y los vamos probando y puntuando durante la tarde, siempre bajo el visto bueno de Lucía.',
    category: 'cocteles',
    host: 'Los 8 Invitados',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-6',
    time: '19:45',
    emoji: '🎤',
    title: 'Karaoke y Duelo Musical',
    desc: 'Duelos 1 vs 1 estilo SingStar usando los móviles como micrófono y karaoke libre. Si Josito se porta bien, se lleva chuche.',
    category: 'karaoke',
    host: 'Todos',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-7',
    time: '22:15',
    emoji: '🏆',
    title: 'Gala de Premios de Cócteles',
    desc: 'Entrega de premios y podio en directo según las votaciones de la tarde: mejor cóctel y categorías especiales.',
    category: 'cocteles',
    host: 'Bisent & Lucía',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-tapas',
    time: '22:30',
    emoji: '🍽️',
    title: 'Momento Tapitas',
    desc: 'Antes del chuletón, cada invitado puede traer su tapa para compartir. Registra la tuya con foto si te animas o consulta las tapas del grupo.',
    category: 'comida',
    host: 'Los 8 Invitados',
    status: 'pending',
    isPaella: false,
    isTapas: true,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-8',
    time: '22:45',
    emoji: '🥩',
    title: 'Cena de Chuletón',
    desc: 'Cena de chuletón para reponer fuerzas antes de las campanadas y foto de grupo.',
    category: 'comida',
    host: 'Todos',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-9',
    time: '23:55',
    emoji: '🍇',
    title: 'Las 12 Campanadas y Brindis 2027',
    desc: 'Reparto de uvas, silencio en los cuartos (aguanta un minuto sin chapa, Cristian), las 12 campanadas y brindis por el 2027.',
    category: 'climax',
    host: 'Todos',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  },
  {
    id: 'plan-10',
    time: '00:30',
    emoji: '🎵',
    title: 'Fiesta Post-Uvas',
    desc: 'Revancha musical con karaoke, música compartida y copas hasta que aguante el cuerpo.',
    category: 'karaoke',
    host: 'Todos',
    status: 'pending',
    isPaella: false,
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  }
];

function sanitizeSharedAppState(st) {
  if (!st || !Array.isArray(st.guests)) return st;
  let changed = false;

  const nextGuests = st.guests.filter((g) => !REMOVED_GUEST_IDS.has(g && g.id));
  if (nextGuests.length !== st.guests.length) {
    st.guests = nextGuests;
    changed = true;
  }

  if (Array.isArray(st.cocktails)) {
    const nextCocktails = st.cocktails.filter((c) => !REMOVED_GUEST_IDS.has(c && c.guestId));
    if (nextCocktails.length !== st.cocktails.length) {
      st.cocktails = nextCocktails;
      changed = true;
    }
  }

  if (Array.isArray(st.pendingDrinks)) {
    const nextDrinks = st.pendingDrinks.filter(
      (d) => !REMOVED_GUEST_IDS.has(d && d.toGuestId) && !REMOVED_GUEST_IDS.has(d && d.fromGuestId)
    );
    if (nextDrinks.length !== st.pendingDrinks.length) {
      st.pendingDrinks = nextDrinks;
      changed = true;
    }
  }

  if (Array.isArray(st.schedule)) {
    const needsScheduleUpgrade =
      st.version !== '5.3' ||
      !st.schedule.some((p) => p && p.id === 'plan-mtg') ||
      !st.schedule.some((p) => p && p.id === 'plan-tapas') ||
      st.schedule.some((p) => p && /ruleta del caos|bollera|alfombra roja|puntuar el socarrat/i.test(`${p.title || ''} ${p.desc || ''}`));

    if (needsScheduleUpgrade) {
      const statusMap = {};
      st.schedule.forEach((p) => { if (p && p.id) statusMap[p.id] = p; });
      const customPlans = st.schedule.filter((p) => p && p.custom);
      st.schedule = DEFAULT_SCHEDULE_V53.map((defPlan) => {
        const prev = statusMap[defPlan.id];
        if (!prev) return { ...defPlan };
        return {
          ...defPlan,
          status: prev.status || 'pending',
          winnerId: prev.winnerId || null,
          runnerUpId: prev.runnerUpId || null,
          pointsAwarded: Boolean(prev.pointsAwarded)
        };
      }).concat(customPlans);
      changed = true;
    }
  }

  if (!Array.isArray(st.tapas)) {
    st.tapas = [];
    changed = true;
  } else {
    const nextTapas = st.tapas.filter((t) => t && t.guestId && !REMOVED_GUEST_IDS.has(t.guestId));
    if (nextTapas.length !== st.tapas.length) {
      st.tapas = nextTapas;
      changed = true;
    }
  }

  if (Array.isArray(st.rouletteChallenges) && st.rouletteChallenges.length > 0) {
    st.rouletteChallenges = [];
    changed = true;
  }

  if (st.version !== '5.3') {
    st.version = '5.3';
    changed = true;
  }

  if (Array.isArray(st.karaoke)) {
    st.karaoke.forEach((k) => {
      if (!k || typeof k.singer !== 'string') return;
      if (/keka|husband/i.test(k.singer)) {
        k.singer = k.singer
          .replace(/Lucía Fagoaga\s*&\s*La China Keka/i, 'Lucía Fagoaga & Esther')
          .replace(/Cristian\s*&\s*Keka's Husband/i, 'Cristian & Josito')
          .replace(/La China Keka|Keka's Husband/gi, 'Todos');
        changed = true;
      }
      if (/Los 10 a coro/i.test(k.singer)) {
        k.singer = 'Los 8 a coro';
        changed = true;
      }
    });
  }

  if (Array.isArray(st.karaokeTwists)) {
    st.karaokeTwists = st.karaokeTwists.map((t) => {
      if (typeof t === 'string' && /keka|husband/i.test(t)) {
        changed = true;
        return '🥚 Dedicándosela a la calva brillante de Marcos';
      }
      return t;
    });
  }

  if (Array.isArray(st.rouletteChallenges) && st.rouletteChallenges.length) {
    st.rouletteChallenges = [];
    changed = true;
  }

  if ('husbandUnlocked' in st) {
    delete st.husbandUnlocked;
    changed = true;
  }

  return { state: st, changed };
}

function loadAppStateLocal() {
  try {
    if (fs.existsSync(APP_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(APP_STATE_FILE, 'utf-8'));
      if (parsed && Array.isArray(parsed.guests) && Array.isArray(parsed.schedule)) {
        const res = sanitizeSharedAppState(parsed);
        if (res.changed) {
          try { fs.writeFileSync(APP_STATE_FILE, JSON.stringify(res.state, null, 2), 'utf-8'); } catch (_) {}
        }
        return res.state;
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
    },
    customUltraStarSongs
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
    const cleaned = sanitizeSharedAppState(db.appState);
    sharedAppState = cleaned.state;
    try { fs.writeFileSync(APP_STATE_FILE, JSON.stringify(sharedAppState, null, 2), 'utf-8'); } catch (_) {}
    if (cleaned.changed) {
      scheduleCloudDbSave();
    }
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

  if (Array.isArray(db.customUltraStarSongs) && db.customUltraStarSongs.length > 0) {
    const map = new Map(customUltraStarSongs.map((s) => [s.id, s]));
    for (const item of db.customUltraStarSongs) {
      const rec = normalizeCustomSongRecord(item);
      if (rec && !map.has(rec.id)) map.set(rec.id, rec);
    }
    customUltraStarSongs = Array.from(map.values());
    saveCustomUltraStarSongs(true);
    console.log(`[CloudDB] ${customUltraStarSongs.length} canciones UltraStar custom restauradas`);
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
let lastHttpActivityTouch = 0;
const server = http.createServer(async (req, res) => {
  const nowTs = Date.now();
  if (nowTs - lastHttpActivityTouch > 30000) {
    lastHttpActivityTouch = nowTs;
    try { fs.writeFileSync('/tmp/nochevieja_last_http', String(nowTs)); } catch (_) {}
  }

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
      allkaraokePublicUrl: ALLKARAOKE_PUBLIC_URL,
      allkaraokeDirectSync: isAllKaraokeDirectSyncEnabled(),
      aiUltraSingerReady: isAiUltraSingerAvailable(),
      connectedClients: sseClients.size
    });
    return;
  }

  /* ---- API: SingStar / AllKaraoke Catalog Search (built-in + custom UltraStar) ---- */
  if (pathname === '/api/singstar/search' && req.method === 'GET') {
    const builtInCatalog = loadSingStarCatalog();
    const customEntries = customUltraStarSongs.map((s) => ({
      id: s.id,
      title: s.title,
      artist: s.artist,
      year: s.year || '',
      genre: s.genre || '',
      language: Array.isArray(s.language) ? s.language : ['Spanish'],
      isDuet: Boolean(s.isDuet),
      isCustom: true,
      video: s.video || '',
      searchBlob: `${s.title || ''} ${s.artist || ''} ${s.genre || ''} ${(s.language || []).join(' ')}`.toLowerCase()
    }));
    const customIds = new Set(customEntries.map((c) => c.id));
    const catalog = [...customEntries, ...builtInCatalog.filter((b) => !customIds.has(b.id))];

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
      customCount: customEntries.length,
      totalMatches,
      results
    });
    return;
  }

  /* ---- API: Custom UltraStar Songs List ---- */
  if (pathname === '/api/singstar/custom-songs' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      usdbConfigured: Boolean(USDB_USER && USDB_PASSWORD),
      allkaraokePublicUrl: ALLKARAOKE_PUBLIC_URL,
      allkaraokeDirectSync: isAllKaraokeDirectSyncEnabled(),
      aiUltraSingerReady: isAiUltraSingerAvailable(),
      songs: customUltraStarSongs.map(buildPublicCustomSongSummary)
    });
    return;
  }

  /* ---- API: AI UltraSinger Jobs List ---- */
  if (pathname === '/api/singstar/ai-jobs' && req.method === 'GET') {
    const nowMs = Date.now();
    sendJson(res, 200, {
      ok: true,
      aiUltraSingerReady: isAiUltraSingerAvailable(),
      jobs: aiSingStarJobs.slice(0, 12).map((j) => {
        const endRef = j.finishedAt || nowMs;
        const elapsedSec = j.startedAt ? Math.max(0, Math.floor((endRef - j.startedAt) / 1000)) : 0;
        const alive = j.status === 'running' ? isPidAlive(j.pid) : false;
        return {
          id: j.id,
          title: j.title,
          artist: j.artist,
          youtubeId: j.youtubeId,
          youtubeTitle: j.youtubeTitle || '',
          mode: j.mode || 'precise',
          status: j.status,
          stage: j.stage,
          alive,
          elapsedSec,
          addedBy: j.addedBy,
          createdAt: j.createdAt,
          startedAt: j.startedAt || null,
          finishedAt: j.finishedAt || null,
          song: j.song || null
        };
      })
    });
    return;
  }

  /* ---- API: Cancel an AI UltraSinger Job ---- */
  if (pathname === '/api/singstar/ai-jobs/cancel' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      const job = aiSingStarJobs.find((j) => j.id === id);
      if (job) {
        job.cancelled = true;
        if (job.status === 'queued') {
          job.status = 'error';
          job.stage = 'Cancelado manualmente.';
          job.finishedAt = Date.now();
        } else if (job.status === 'running' && currentAiJobId === job.id && currentAiChild) {
          try { currentAiChild.kill('SIGKILL'); } catch (_) {}
        }
      }
      sendJson(res, 200, { ok: true });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message });
    }
    return;
  }

  /* ---- API: Generate SingStar song from YouTube using AI UltraSinger ---- */
  if (pathname === '/api/singstar/ai-generate' && req.method === 'POST') {
    try {
      if (!isAiUltraSingerAvailable()) {
        sendJson(res, 503, {
          ok: false,
          error: 'La IA UltraSinger aún no está instalada en este servidor.'
        });
        return;
      }
      const body = await readJsonBody(req);
      const rawInput = String(body.youtubeUrl || body.query || '').trim();
      let title = String(body.title || '').trim();
      let artist = String(body.artist || '').trim();
      const mode = body.mode === 'fast' ? 'fast' : 'precise';
      const rawLang = String(body.language || 'Spanish').trim();
      const lowLang = rawLang.toLowerCase();
      const langCode = lowLang.startsWith('ca') || lowLang.startsWith('val') ? 'ca' : lowLang.startsWith('en') ? 'en' : 'es';
      const language = langCode === 'en' ? 'English' : 'Spanish';
      const addedBy = String(body.addedBy || 'Studio').trim().slice(0, 60);

      if (rawInput.length < 3) {
        sendJson(res, 400, { ok: false, error: 'Pega un enlace de YouTube o escribe el nombre de la canción y artista.' });
        return;
      }

      let youtubeId = extractYouTubeId(rawInput);
      let youtubeTitle = '';
      if (!youtubeId) {
        const searchQuery = title && artist ? `${artist} ${title}` : rawInput;
        const ytResults = await searchYouTubeVideos(searchQuery, 8);
        const picked = pickBestYouTubeMatch(ytResults, title || rawInput, artist);
        if (!picked || !picked.youtubeId) {
          sendJson(res, 404, { ok: false, error: 'No encontré el vídeo exacto en YouTube. Cambia a YouTube Directo y selecciónalo.' });
          return;
        }
        youtubeId = picked.youtubeId;
        youtubeTitle = picked.title || '';
        if (!title) title = picked.title;
        if (!artist) artist = picked.artist;
      } else if (!title) {
        try {
          const oe = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}&format=json`);
          if (oe.ok) {
            const meta = await oe.json();
            youtubeTitle = meta.title || '';
            if (meta.title) {
              const parts = meta.title.split(/\s+[-–—]\s+/);
              if (parts.length >= 2 && !artist) {
                artist = parts[0].trim();
                title = parts.slice(1).join(' - ').replace(/\(.*?(official|oficial|video|lyric|audio).*?\)/gi, '').trim();
              } else {
                title = meta.title.replace(/\(.*?(official|oficial|video|lyric|audio).*?\)/gi, '').trim();
              }
            }
            if (!artist && meta.author_name) artist = meta.author_name.replace(/\s*-\s*Topic$/i, '').trim();
          }
        } catch (_) {}
      }

      if (!title) title = rawInput;
      if (!artist) artist = 'Artista';

      const job = {
        id: 'ai-ss-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
        youtubeId,
        youtubeTitle,
        title,
        artist,
        mode,
        language,
        langCode,
        addedBy,
        status: 'queued',
        stage: 'En cola para procesar con IA UltraSinger...',
        pid: null,
        lastLog: '',
        createdAt: Date.now(),
        startedAt: null,
        finishedAt: null,
        song: null
      };

      aiSingStarJobs.unshift(job);
      if (aiSingStarJobs.length > 20) aiSingStarJobs.pop();
      setImmediate(processNextAiSingStarJob);

      sendJson(res, 200, {
        ok: true,
        job: {
          id: job.id,
          title: job.title,
          artist: job.artist,
          youtubeId: job.youtubeId,
          youtubeTitle: job.youtubeTitle,
          mode: job.mode,
          status: job.status,
          stage: job.stage,
          addedBy: job.addedBy
        }
      });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message || 'Error iniciando IA UltraSinger' });
    }
    return;
  }

  /* ---- API: Export Custom Songs as AllKaraoke IndexedDB Song Objects (for Bookmarklet) ---- */
  if (pathname === '/api/singstar/custom-songs/export' && req.method === 'GET') {
    const exported = [];
    for (const rec of customUltraStarSongs) {
      try {
        const { song } = convertTxtToAllKaraokeSong(rec.txt, {
          overrideVideo: rec.video || '',
          fixSpanish: false,
          sourceUrl: rec.sourceUrl || ''
        });
        exported.push(song);
      } catch (_) {}
    }
    sendJson(res, 200, {
      ok: true,
      count: exported.length,
      songs: exported
    });
    return;
  }

  /* ---- API: Download Custom UltraStar .txt ---- */
  if (pathname === '/api/singstar/custom-songs/download' && req.method === 'GET') {
    const id = (parsedUrl.searchParams.get('id') || '').trim();
    const found = customUltraStarSongs.find((s) => s.id === id);
    if (!found) {
      sendJson(res, 404, { error: 'Canción custom no encontrada' });
      return;
    }
    const safeName = `${found.id.replace(/[^a-z0-9-_]/gi, '_')}.txt`;
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Access-Control-Allow-Origin': '*'
    });
    res.end(found.txt);
    return;
  }

  /* ---- API: Search USDB (usdb.animux.de) ---- */
  if (pathname === '/api/singstar/usdb/search' && req.method === 'GET') {
    const q = (parsedUrl.searchParams.get('q') || '').trim();
    const lang = (parsedUrl.searchParams.get('lang') || 'all').trim();
    const limit = Math.min(40, Math.max(10, Number(parsedUrl.searchParams.get('limit') || 25)));

    if (!USDB_USER || !USDB_PASSWORD) {
      sendJson(res, 503, {
        ok: false,
        usdbConfigured: false,
        error: 'Falta configurar USDB_USER y USDB_PASSWORD en las variables de entorno de Render (con tu cuenta gratuita de usdb.animux.de).'
      });
      return;
    }
    if (q.length < 2) {
      sendJson(res, 200, { ok: true, usdbConfigured: true, results: [] });
      return;
    }
    try {
      const results = await searchUsdbSongs(q, { lang, limit, user: USDB_USER, pass: USDB_PASSWORD });
      sendJson(res, 200, { ok: true, usdbConfigured: true, results });
    } catch (e) {
      sendJson(res, 502, { ok: false, usdbConfigured: true, error: e.message || 'Error consultando USDB' });
    }
    return;
  }

  /* ---- API: Import song from USDB by songId ---- */
  if (pathname === '/api/singstar/usdb/import' && req.method === 'POST') {
    if (!USDB_USER || !USDB_PASSWORD) {
      sendJson(res, 503, {
        ok: false,
        error: 'Falta configurar USDB_USER y USDB_PASSWORD en Render.'
      });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const songId = String(body.songId || body.usdbId || body.id || '').trim();
      const fixSpanish = body.fixSpanish !== false;
      const addedBy = String(body.addedBy || 'Bisent').trim().slice(0, 60);

      const fetched = await fetchUsdbSongTxtAndMeta(songId, { user: USDB_USER, pass: USDB_PASSWORD });
      const initial = convertTxtToAllKaraokeSong(fetched.rawTxt, {
        fixSpanish,
        fallbackVideo: fetched.commentYoutubeId,
        sourceUrl: fetched.sourceUrl
      });

      let ytId = initial.song.video || fetched.commentYoutubeId || '';
      if (!ytId && (initial.song.artist || initial.song.title)) {
        ytId = await resolveYouTubeIdViaWeb(`${initial.song.artist} ${initial.song.title} official video`);
      }

      const finalConverted = convertTxtToAllKaraokeSong(fetched.rawTxt, {
        fixSpanish,
        overrideVideo: ytId,
        sourceUrl: fetched.sourceUrl
      });

      const saved = upsertCustomUltraStarSong({
        id: finalConverted.song.id,
        title: finalConverted.song.title,
        artist: finalConverted.song.artist,
        year: finalConverted.song.year,
        genre: finalConverted.song.genre,
        language: finalConverted.song.language,
        video: finalConverted.song.video,
        source: 'usdb',
        usdbId: fetched.songId,
        sourceUrl: fetched.sourceUrl,
        addedBy,
        txt: finalConverted.cleanTxt
      });

      sendJson(res, 200, {
        ok: true,
        song: buildPublicCustomSongSummary(saved),
        totalCustom: customUltraStarSongs.length
      });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message || 'No se pudo importar la canción desde USDB' });
    }
    return;
  }

  /* ---- API: Add custom UltraStar .txt manually (upload or paste) ---- */
  if (pathname === '/api/singstar/custom-songs/add' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 3e6);
      const rawTxt = String(body.txt || '').trim();
      const youtubeUrl = String(body.youtubeUrl || '').trim();
      const fixSpanish = body.fixSpanish !== false;
      const polishLrclib = body.polishLrclib === true;
      const cleanTildes = body.cleanTildes !== false;
      const addedBy = String(body.addedBy || 'Studio').trim().slice(0, 60);

      if (!isValidUltraStarTxt(rawTxt)) {
        sendJson(res, 400, {
          ok: false,
          error: 'El texto no parece un archivo UltraStar .txt válido (debe contener #TITLE, #ARTIST, #BPM y líneas de notas).'
        });
        return;
      }

      let processedTxt = rawTxt;
      let polishStats = null;
      if (polishLrclib) {
        const pRes = await polishTxtWithLrclib(rawTxt);
        processedTxt = pRes.txt;
        polishStats = {
          removedTildes: pRes.removedTildes,
          wordsFixed: pRes.wordsFixed,
          matchedPct: pRes.matchedPct,
          lrcSource: pRes.lrcSource
        };
      } else if (cleanTildes) {
        const cRes = cleanTildesInTxt(rawTxt);
        processedTxt = cRes.txt;
        if (cRes.removedTildes > 0) polishStats = { removedTildes: cRes.removedTildes, wordsFixed: 0 };
      }

      const initial = convertTxtToAllKaraokeSong(processedTxt, {
        fixSpanish,
        overrideVideo: youtubeUrl
      });

      let ytId = initial.song.video || '';
      if (!ytId && (initial.song.artist || initial.song.title)) {
        ytId = await resolveYouTubeIdViaWeb(`${initial.song.artist} ${initial.song.title} official video`);
      }

      const finalConverted = convertTxtToAllKaraokeSong(processedTxt, {
        fixSpanish,
        overrideVideo: ytId
      });

      const saved = upsertCustomUltraStarSong({
        id: finalConverted.song.id,
        title: finalConverted.song.title,
        artist: finalConverted.song.artist,
        year: finalConverted.song.year,
        genre: finalConverted.song.genre,
        language: finalConverted.song.language,
        video: finalConverted.song.video,
        source: String(body.source || 'txt'),
        sourceUrl: String(body.sourceUrl || ''),
        addedBy,
        txt: finalConverted.cleanTxt
      });

      sendJson(res, 200, {
        ok: true,
        song: buildPublicCustomSongSummary(saved),
        polish: polishStats,
        totalCustom: customUltraStarSongs.length
      });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message || 'Error guardando el archivo .txt' });
    }
    return;
  }

  /* ---- API: Check YouTube Video Availability (oEmbed + embeddable) ---- */
  if (pathname === '/api/singstar/youtube-check' && req.method === 'GET') {
    const rawV = (parsedUrl.searchParams.get('v') || '').trim();
    const videoId = extractYouTubeId(rawV) || (/^[a-zA-Z0-9_-]{11}$/.test(rawV) ? rawV : '');
    if (!videoId) {
      sendJson(res, 200, { ok: true, available: false, videoId: '', reason: 'ID de YouTube no válido.' });
      return;
    }
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
      const r = await fetch(oembedUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0' },
        signal: AbortSignal.timeout(5000)
      });
      if (r.status === 401 || r.status === 403) {
        sendJson(res, 200, { ok: true, available: false, videoId, reason: 'El propietario del vídeo ha bloqueado su reproducción externa.' });
        return;
      }
      if (r.status === 404 || r.status === 400) {
        sendJson(res, 200, { ok: true, available: false, videoId, reason: 'El vídeo de YouTube ha sido eliminado o es privado.' });
        return;
      }
      if (!r.ok) {
        // Transient upstream error: don't falsely mark unavailable
        sendJson(res, 200, { ok: true, available: true, videoId, uncertain: true });
        return;
      }
      const meta = await r.json();
      sendJson(res, 200, { ok: true, available: true, videoId, title: meta.title || '', author: meta.author_name || '' });
    } catch (_) {
      sendJson(res, 200, { ok: true, available: true, videoId, uncertain: true });
    }
    return;
  }

  /* ---- API: Update YouTube video URL for ANY song (custom OR built-in catalog) ---- */
  if (pathname === '/api/singstar/songs/update-video' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const songId = String(body.songId || body.id || '').trim();
      const rawUrl = String(body.youtubeUrl || body.video || '').trim();
      const videoId = extractYouTubeId(rawUrl) || (/^[a-zA-Z0-9_-]{11}$/.test(rawUrl) ? rawUrl : '');

      if (!songId || /[\/\\]|\.\./.test(songId)) {
        sendJson(res, 400, { ok: false, error: 'Identificador de canción no válido.' });
        return;
      }
      if (!videoId) {
        sendJson(res, 400, { ok: false, error: 'Enlace o ID de YouTube no válido. Pega una URL como https://www.youtube.com/watch?v=...' });
        return;
      }

      const rewriteVideoHeader = (txtStr) => {
        const lines = String(txtStr || '').replace(/\r\n/g, '\n').split('\n');
        let replaced = false;
        const out = lines.map((l) => {
          if (l.toUpperCase().startsWith('#VIDEO:')) {
            replaced = true;
            return `#VIDEO:v=${videoId}`;
          }
          return l;
        });
        if (!replaced) out.unshift(`#VIDEO:v=${videoId}`);
        return out.join('\n');
      };

      let updatedCustom = false;
      const cIdx = customUltraStarSongs.findIndex((s) => s.id === songId);
      if (cIdx >= 0) {
        customUltraStarSongs[cIdx].video = videoId;
        if (customUltraStarSongs[cIdx].txt) {
          customUltraStarSongs[cIdx].txt = rewriteVideoHeader(customUltraStarSongs[cIdx].txt);
        }
        saveCustomUltraStarSongs();
        updatedCustom = true;
      }

      let updatedDisk = false;
      if (isAllKaraokeDirectSyncEnabled()) {
        const txtPath = path.join(ALLKARAOKE_SONGS_DIR, `${songId}.txt`);
        if (fs.existsSync(txtPath)) {
          const oldTxt = fs.readFileSync(txtPath, 'utf-8');
          fs.writeFileSync(txtPath, rewriteVideoHeader(oldTxt), 'utf-8');
          updatedDisk = true;
        }
        const indexPath = path.join(ALLKARAOKE_SONGS_DIR, 'index.json');
        if (fs.existsSync(indexPath)) {
          const list = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
          if (Array.isArray(list)) {
            const idx = list.findIndex((x) => x && x.id === songId);
            if (idx >= 0) {
              list[idx].video = videoId;
              list[idx].lastUpdate = new Date().toISOString();
              fs.writeFileSync(indexPath, JSON.stringify(list), 'utf-8');
              singstarLoadedAt = 0;
              updatedDisk = true;
            }
          }
        }
      }

      if (!updatedCustom && !updatedDisk) {
        sendJson(res, 404, { ok: false, error: 'Canción no encontrada en el catálogo.' });
        return;
      }

      sendJson(res, 200, { ok: true, songId, video: videoId, updatedCustom, updatedDisk });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message || 'Error actualizando el vídeo de YouTube' });
    }
    return;
  }

  /* ---- API: Permanently delete ANY song (custom OR built-in catalog) ---- */
  if (pathname === '/api/singstar/songs/delete-permanent' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const songId = String(body.songId || body.id || '').trim();
      if (!songId || /[\/\\]|\.\./.test(songId)) {
        sendJson(res, 400, { ok: false, error: 'Identificador de canción no válido.' });
        return;
      }

      const cIdx = customUltraStarSongs.findIndex((s) => s.id === songId);
      if (cIdx >= 0) {
        customUltraStarSongs.splice(cIdx, 1);
        saveCustomUltraStarSongs();
      }
      removeCustomSongFromAllKaraokeDir(songId);

      sendJson(res, 200, { ok: true, songId, deleted: true, totalCustom: customUltraStarSongs.length });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message || 'Error eliminando la canción' });
    }
    return;
  }

  /* ---- API: Delete custom UltraStar song ---- */
  if (pathname === '/api/singstar/custom-songs/delete' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      const idx = customUltraStarSongs.findIndex((s) => s.id === id);
      if (idx >= 0) {
        customUltraStarSongs.splice(idx, 1);
        saveCustomUltraStarSongs();
        removeCustomSongFromAllKaraokeDir(id);
      }
      sendJson(res, 200, { ok: true, totalCustom: customUltraStarSongs.length });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message });
    }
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
      if (action === 'next' || action === 'prev' || action === 'jump' || action === 'play') {
        prefetchUpcomingYouTubeIds(3);
      }
      sendJson(res, 200, { ok: true, state: musicState });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  /* ---- API: AI DJ Mega Playlist Generator (10 / 25 / 50 songs -> shared queue) ---- */
  if (pathname === '/api/music/ai-playlist' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const prompt = String(body.prompt || '').trim();
      const count = [10, 25, 50].includes(Number(body.count)) ? Number(body.count) : 10;
      const shuffle = Boolean(body.shuffle);
      const actor = String(body.actor || 'Invitado').trim().slice(0, 60);

      if (prompt.length < 3) {
        sendJson(res, 400, { error: 'Escribe qué tipo de música o artistas quieres en tu playlist.' });
        return;
      }

      const generated = await generateAiMegaPlaylist(prompt, count, shuffle, musicState.queue);
      if (!generated.tracks.length) {
        sendJson(res, 404, { error: 'No encontré canciones para esa descripción. Prueba indicando algún artista o género.' });
        return;
      }

      const nowStr = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
      const wasEmpty = musicState.queue.length === 0;
      const newTracks = generated.tracks.map((tr, i) => ({
        id: `ai-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        title: tr.title,
        artist: tr.artist || 'Artista',
        artwork: tr.artwork || '',
        previewUrl: tr.previewUrl || '',
        spotifyUrl: tr.spotifyUrl || `https://open.spotify.com/search/${encodeURIComponent(`${tr.title} ${tr.artist || ''}`)}`,
        youtubeId: tr.youtubeId || '',
        addedBy: `🤖 ${actor}`,
        addedAt: nowStr
      }));

      musicState.queue.push(...newTracks);
      if (wasEmpty && musicState.queue.length > 0) {
        musicState.currentIndex = 0;
        musicState.isPlaying = true;
      }
      musicState.lastActionBy = actor;
      musicState.lastActionText = `generó ${newTracks.length} temazos con IA DJ 🤖`;
      broadcastMusicState('state', true);

      // Prefetch current + next 2 tracks right away (rest resolve lazily as queue advances!)
      prefetchUpcomingYouTubeIds(3);

      sendJson(res, 200, {
        ok: true,
        engine: generated.engine,
        addedCount: newTracks.length,
        breakdown: generated.breakdown,
        tracks: newTracks,
        state: musicState
      });
    } catch (e) {
      sendJson(res, 500, { error: e.message || 'Error generando playlist' });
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

  /* ---- API: Upload Tapa Photo ---- */
  if (pathname === '/api/tapas/photo' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 15e6);
      const dataUrl = String(body.dataUrl || '');
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        sendJson(res, 400, { error: 'Formato de imagen no válido' });
        return;
      }
      const mimeType = match[1].toLowerCase();
      const extMap = {
        'image/jpeg': '.jpg',
        'image/jpg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp'
      };
      const ext = extMap[mimeType] || '.jpg';
      const guestSlug = sanitizeSlug(String(body.guestId || 'invitado').slice(0, 32));
      const rand = Math.random().toString(36).slice(2, 6);
      const filename = `tapa_${guestSlug}_${Date.now()}_${rand}${ext}`;
      const buf = Buffer.from(match[2], 'base64');
      fs.writeFileSync(path.join(TAPAS_PHOTOS_DIR, filename), buf);
      sendJson(res, 200, {
        ok: true,
        url: `/fotos-nochevieja/tapas/${encodeURIComponent(filename)}`,
        sizeKb: Math.round(buf.length / 1024)
      });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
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
      sanitizeSharedAppState(nextState);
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

        // Merge tapas by guestId (preserve newer updates from other clients)
        const tapaMap = new Map();
        (nextState.tapas || []).forEach((t) => {
          if (t && t.guestId) tapaMap.set(t.guestId, t);
        });
        (sharedAppState.tapas || []).forEach((prevT) => {
          if (!prevT || !prevT.guestId) return;
          const nextT = tapaMap.get(prevT.guestId);
          if (!nextT) {
            if (Number(prevT.updatedAt || 0) > baseRevision) {
              tapaMap.set(prevT.guestId, prevT);
            }
          } else if (Number(prevT.updatedAt || 0) > Number(nextT.updatedAt || 0)) {
            tapaMap.set(prevT.guestId, prevT);
          }
        });
        merged.tapas = Array.from(tapaMap.values());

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
