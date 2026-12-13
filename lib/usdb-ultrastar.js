/* =========================================================================
   USDB (usdb.animux.de) CLIENT & ULTRASTAR .TXT -> ALLKARAOKE CONVERTER
   Zero external dependencies (Node 18+ built-in fetch).
   ========================================================================= */

const USDB_BASE = 'https://usdb.animux.de/';
const USDB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const SPANISH_DIACRITICS_MAP = {
  '\u00f8': '¿', // ø
  '\u00c8': 'é', // È
  '\u00cc': 'í', // Ì
  '\u00d2': 'ñ', // Ò
  '\u0144': 'ñ', // ń
  '\u00b7': 'á', // ·
  '\u00db': 'ó', // Û
  '\u00b0': '!', // °
  '\u02d9': 'ú', // ˙
  '\u015b': 'ú'  // ś
};

const NOTE_TYPES_MAP = {
  R: 'rap',
  F: 'freestyle',
  '*': 'star',
  ':': 'normal',
  G: 'rapstar'
};

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function stripTags(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function fixSpanishDiacritics(txt) {
  let out = String(txt || '');
  for (const [bad, good] of Object.entries(SPANISH_DIACRITICS_MAP)) {
    out = out.split(bad).join(good);
  }
  return out;
}

function removeAccents(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function slugifyAllKaraokeId(artist, title) {
  return removeAccents(`${artist || ''}-${title || ''}`)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+$/, '')
    .replace(/^-+/, '')
    .replace(/-+/g, '-') || `custom-song-${Date.now()}`;
}

function extractYouTubeIdFromText(text) {
  if (!text) return '';
  const str = String(text);
  const direct = str.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(direct)) return direct;

  const patterns = [
    /(?:youtube\.com\/watch\?(?:[^"'\s&]*&)*v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /#VIDEO:[^\r\n]*?\bv=([a-zA-Z0-9_-]{11})\b/i,
    /\bv=([a-zA-Z0-9_-]{11})(?:[,;\s\]"')&]|$)/i
  ];
  for (const re of patterns) {
    const m = str.match(re);
    if (m && m[1]) return m[1];
  }
  return '';
}

function getTxtTag(txt, keys) {
  for (const key of keys) {
    const re = new RegExp(`^#${key}:(.*)$`, 'im');
    const m = txt.match(re);
    if (m && m[1] !== undefined && m[1].trim() !== '') {
      return m[1].trim();
    }
  }
  return undefined;
}

function getTxtNumTag(txt, keys) {
  const val = getTxtTag(txt, keys);
  if (val === undefined) return undefined;
  const n = Number(val.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

function normalizeLanguages(rawLang) {
  if (!rawLang) return ['Spanish'];
  const parts = String(rawLang)
    .split(/[,;/]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((lang) => {
      const low = lang.toLowerCase();
      if (low === 'es' || low.startsWith('espa') || low === 'spanish' || low === 'castellano') return 'Spanish';
      if (low === 'en' || low === 'english' || low.startsWith('ingl')) return 'English';
      if (low === 'ca' || low.startsWith('catal')) return 'Catalan';
      if (low === 'eu' || low.startsWith('eusk') || low === 'basque') return 'Basque';
      if (low === 'gl' || low.startsWith('gal')) return 'Galician';
      if (low === 'fr' || low === 'french') return 'French';
      if (low === 'it' || low === 'italian') return 'Italian';
      if (low === 'pt' || low === 'portuguese') return 'Portuguese';
      if (low === 'de' || low === 'german') return 'German';
      return lang.charAt(0).toUpperCase() + lang.slice(1);
    });
  return parts.length ? Array.from(new Set(parts)) : ['Spanish'];
}

function isValidUltraStarTxt(rawTxt) {
  const txt = String(rawTxt || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (txt.length < 40) return false;
  const hasTitle = /^#TITLE:/im.test(txt);
  const hasArtist = /^#ARTIST:/im.test(txt);
  const hasBpm = /^#BPM:/im.test(txt);
  const noteLines = txt.split('\n').filter((line) => /^[:*FRG]\s+-?\d+\s+\d+\s+-?\d+/.test(line));
  return hasTitle && hasArtist && hasBpm && noteLines.length >= 3;
}

function upsertTxtHeader(rawTxt, key, value) {
  if (!value) return rawTxt;
  const normalized = String(rawTxt || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const re = new RegExp(`^#${key}:.*$`, 'im');
  if (re.test(normalized)) {
    return normalized.replace(re, `#${key}:${value}`);
  }
  const lines = normalized.split('\n');
  let insertIdx = 0;
  while (insertIdx < lines.length && lines[insertIdx].startsWith('#')) {
    insertIdx++;
  }
  lines.splice(insertIdx, 0, `#${key}:${value}`);
  return lines.join('\n');
}

function convertTxtToAllKaraokeSong(rawTxt, options = {}) {
  let cleanTxt = String(rawTxt || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  if (options.fixSpanish) {
    cleanTxt = fixSpanishDiacritics(cleanTxt);
  }

  const title = getTxtTag(cleanTxt, ['TITLE']) || options.fallbackTitle || '';
  const artist = getTxtTag(cleanTxt, ['ARTIST']) || options.fallbackArtist || '';
  const bpm = getTxtNumTag(cleanTxt, ['BPM']) || 0;
  const gap = getTxtNumTag(cleanTxt, ['GAP']) || 0;
  const videoGapRaw = getTxtNumTag(cleanTxt, ['VIDEOGAP']);
  const videoGap = videoGapRaw !== undefined ? Math.floor(videoGapRaw) : undefined;
  const year = getTxtTag(cleanTxt, ['YEAR']);
  const genre = getTxtTag(cleanTxt, ['GENRE']);
  const edition = getTxtTag(cleanTxt, ['EDITION']);
  const author = getTxtTag(cleanTxt, ['CREATOR']) || options.author || undefined;
  const sourceUrl = getTxtTag(cleanTxt, ['ALLKARAOKE_SOURCEURL', 'SOURCEURL']) || options.sourceUrl || undefined;
  const realBpm = getTxtNumTag(cleanTxt, ['ALLKARAOKE_REALBPM', 'REALBPM']);
  const previewStart = getTxtNumTag(cleanTxt, ['PREVIEWSTART']);
  const previewEnd = getTxtNumTag(cleanTxt, ['ALLKARAOKE_PREVIEWEND', 'PREVIEWEND']);
  const volume = getTxtNumTag(cleanTxt, ['ALLKARAOKE_VOLUME', 'VOLUME']);
  const duration = getTxtNumTag(cleanTxt, ['ALLKARAOKE_DURATION']);

  let video =
    extractYouTubeIdFromText(options.overrideVideo) ||
    getTxtTag(cleanTxt, ['ALLKARAOKE_VIDEOID', 'VIDEOID']) ||
    extractYouTubeIdFromText(getTxtTag(cleanTxt, ['AUDIOURL'])) ||
    extractYouTubeIdFromText(getTxtTag(cleanTxt, ['VIDEOURL'])) ||
    extractYouTubeIdFromText(getTxtTag(cleanTxt, ['VIDEO'])) ||
    extractYouTubeIdFromText(options.fallbackVideo) ||
    '';

  if (video && !/^[a-zA-Z0-9_-]{11}$/.test(video)) {
    video = extractYouTubeIdFromText(video);
  }

  // Ensure #VIDEO:v=<id> is inside the downloadable/copyable .txt so allkaraoke.party/convert picks it up automatically
  if (video) {
    const existingVideoTag = getTxtTag(cleanTxt, ['VIDEO']);
    if (!existingVideoTag || !extractYouTubeIdFromText(existingVideoTag)) {
      cleanTxt = upsertTxtHeader(cleanTxt, 'VIDEO', `v=${video}`);
    }
  }

  const language = normalizeLanguages(getTxtTag(cleanTxt, ['LANGUAGE']) || options.fallbackLanguage);
  if (!getTxtTag(cleanTxt, ['LANGUAGE']) && language.length) {
    cleanTxt = upsertTxtHeader(cleanTxt, 'LANGUAGE', language.join(', '));
  }

  const p1 = getTxtTag(cleanTxt, ['P1']);
  const p2 = getTxtTag(cleanTxt, ['P2']);
  const trackNames = p1 || p2 ? [p1, p2] : [];

  const LINE_BREAK_RELATIVE_REGEXP = /^-\s+-?\d+\s+-?\d+/;
  const tracks = [];
  let sections = [];
  let lastStart = 0;

  for (const rawLine of cleanTxt.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith('#') || line.trim() === 'E') continue;

    // Duet markers P1 / P2 (UltraStar DX duet syntax)
    if (/^P\s*2\b/i.test(line) && sections.length) {
      tracks.push({
        ...(trackNames[tracks.length] ? { name: trackNames[tracks.length] } : {}),
        sections,
        changes: []
      });
      sections = [];
      lastStart = 0;
      continue;
    }
    if (/^P\s*1\b/i.test(line)) continue;

    const split = line.split(' ');
    const startNum = Number(split[1]);

    if (Number.isFinite(startNum) && startNum < lastStart * 0.75 && sections.length) {
      tracks.push({
        ...(trackNames[tracks.length] ? { name: trackNames[tracks.length] } : {}),
        sections,
        changes: []
      });
      sections = [];
    }

    if (LINE_BREAK_RELATIVE_REGEXP.test(line)) {
      const start = Number(split[1]);
      const end = Number(split[2]);
      sections.push({ start, end, type: 'pause' });
      sections.push({ start: end, type: 'notes', notes: [] });
      lastStart = end;
    } else if (line.startsWith('-')) {
      const parts = line.slice(1).trim().split(/\s+/);
      const start = Number(parts[0]);
      if (Number.isFinite(start)) {
        sections.push({ start, notes: [], type: 'notes' });
      }
    } else if (Object.prototype.hasOwnProperty.call(NOTE_TYPES_MAP, line[0])) {
      if (sections.length === 0) {
        sections = [{ start: 0, notes: [], type: 'notes' }];
      }
      let lastSection = sections[sections.length - 1];
      if (lastSection.type !== 'notes') {
        lastSection = { start: startNum || 0, notes: [], type: 'notes' };
        sections.push(lastSection);
      }
      const [typeChar, startStr, lengthStr, pitchStr, ...lyricsParts] = split;
      const start = Number(startStr);
      const length = Number(lengthStr);
      const pitch = Number(pitchStr);
      if (typeChar && Number.isFinite(start) && Number.isFinite(length) && Number.isFinite(pitch)) {
        lastSection.notes.push({
          type: NOTE_TYPES_MAP[typeChar] || 'normal',
          start,
          length,
          pitch,
          lyrics: lyricsParts.join(' ')
        });
        lastStart = start;
      }
    }
  }

  tracks.push({
    ...(trackNames[tracks.length] ? { name: trackNames[tracks.length] } : {}),
    sections,
    changes: []
  });

  const cleanTracks = tracks
    .map((tr) => ({
      ...tr,
      sections: tr.sections.filter((sec) => sec.type === 'pause' || (sec.notes && sec.notes.length > 0)),
      changes: []
    }))
    .filter((tr) => tr.sections.length > 0);

  const id = getTxtTag(cleanTxt, ['ALLKARAOKE_ID', 'ID']) || slugifyAllKaraokeId(artist, title);

  const song = {
    id,
    shortId: -1,
    title,
    artist,
    video,
    language,
    bpm,
    bar: 4,
    gap,
    ...(videoGap !== undefined ? { videoGap } : {}),
    ...(year ? { year } : {}),
    ...(genre ? { genre } : {}),
    ...(edition ? { edition } : {}),
    ...(author ? { author } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(realBpm ? { realBpm } : {}),
    ...(previewStart !== undefined ? { previewStart } : {}),
    ...(previewEnd !== undefined ? { previewEnd } : {}),
    ...(volume !== undefined ? { volume } : {}),
    ...(duration !== undefined ? { duration } : {}),
    lastUpdate: new Date().toISOString(),
    local: true,
    tracks: cleanTracks,
    unsupportedProps: [],
    mergedTrack: cleanTracks[0] || { sections: [], changes: [] }
  };

  return {
    song,
    cleanTxt,
    isDuet: cleanTracks.length > 1
  };
}

/* =========================================================================
   USDB (usdb.animux.de) Authenticated Client
   ========================================================================= */
let usdbCookieHeader = '';
let usdbLoggedInAt = 0;
const USDB_SESSION_TTL_MS = 25 * 60 * 1000;

function extractCookiesFromResponse(resp) {
  let rawCookies = [];
  if (typeof resp.headers.getSetCookie === 'function') {
    rawCookies = resp.headers.getSetCookie();
  } else {
    const single = resp.headers.get('set-cookie');
    if (single) rawCookies = [single];
  }
  const map = new Map();
  if (usdbCookieHeader) {
    for (const pair of usdbCookieHeader.split(';')) {
      const idx = pair.indexOf('=');
      if (idx > 0) map.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
    }
  }
  for (const c of rawCookies) {
    const first = String(c).split(';')[0];
    const idx = first.indexOf('=');
    if (idx > 0) map.set(first.slice(0, idx).trim(), first.slice(idx + 1).trim());
  }
  return Array.from(map.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

function isUsdbLoggedOutHtml(html) {
  return /You are not logged in|Login or Password invalid|Bitte einloggen/i.test(html);
}

async function ensureUsdbSession(user, pass, forceRelogin = false) {
  if (!user || !pass) {
    throw new Error('USDB no está configurado todavía. Añade USDB_USER y USDB_PASSWORD en las variables de entorno de Render.');
  }
  if (!forceRelogin && usdbCookieHeader && Date.now() - usdbLoggedInAt < USDB_SESSION_TTL_MS) {
    return usdbCookieHeader;
  }

  usdbCookieHeader = '';
  // First GET to initialize PHPSESSID cookie
  const initResp = await fetch(`${USDB_BASE}index.php`, {
    method: 'GET',
    headers: { 'User-Agent': USDB_UA },
    redirect: 'manual'
  });
  usdbCookieHeader = extractCookiesFromResponse(initResp);

  const form = new URLSearchParams({
    user,
    pass,
    login: 'Login',
    remember: '1'
  });

  const loginResp = await fetch(`${USDB_BASE}index.php`, {
    method: 'POST',
    headers: {
      'User-Agent': USDB_UA,
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(usdbCookieHeader ? { Cookie: usdbCookieHeader } : {})
    },
    body: form.toString(),
    redirect: 'follow'
  });

  const postCookie = extractCookiesFromResponse(loginResp);
  if (postCookie) usdbCookieHeader = postCookie;
  const html = await loginResp.text();

  if (/Login or Password invalid|falsches Passwort/i.test(html)) {
    usdbCookieHeader = '';
    throw new Error('Usuario o contraseña de USDB (usdb.animux.de) incorrectos. Revisa USDB_USER y USDB_PASSWORD.');
  }

  if (!usdbCookieHeader) {
    throw new Error('No se pudo iniciar sesión en USDB (sin cookie de sesión).');
  }

  usdbLoggedInAt = Date.now();
  return usdbCookieHeader;
}

async function usdbRequest(relUrl, { method = 'GET', body = null, user, pass }, retry = true) {
  const cookie = await ensureUsdbSession(user, pass, false);
  const resp = await fetch(`${USDB_BASE}${relUrl}`, {
    method,
    headers: {
      'User-Agent': USDB_UA,
      Cookie: cookie,
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {})
    },
    ...(body ? { body } : {})
  });
  const updatedCookie = extractCookiesFromResponse(resp);
  if (updatedCookie) usdbCookieHeader = updatedCookie;

  if (!resp.ok) {
    throw new Error(`USDB respondió HTTP ${resp.status}`);
  }

  const html = await resp.text();
  if (isUsdbLoggedOutHtml(html)) {
    if (retry) {
      await ensureUsdbSession(user, pass, true);
      return usdbRequest(relUrl, { method, body, user, pass }, false);
    }
    throw new Error('Sesión de USDB rechazada. Comprueba USDB_USER y USDB_PASSWORD.');
  }
  return html;
}

function parseUsdbSongListHtml(html) {
  const results = [];
  const rowRegex = /<tr\s+class="list_tr\d"[^>]*?data-songid="(\d+)"[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRegex.exec(html)) !== null) {
    const songId = m[1];
    const rowHtml = m[2];
    const tds = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) => x[1]);
    // USDB list columns with details=1:
    // 0: audio sample, 1: cover img, 2: artist, 3: title (link), 4: genre, 5: year, 6: edition, 7: golden, 8: language, 9: creator, 10: rating, 11: views
    if (tds.length >= 9) {
      const artist = stripTags(tds[2]);
      const title = stripTags(tds[3]);
      if (!artist && !title) continue;
      const genre = stripTags(tds[4]);
      const year = stripTags(tds[5]);
      const edition = stripTags(tds[6]);
      const goldenNotes = /yes|ja|oui|golden/i.test(tds[7]);
      const language = stripTags(tds[8]);
      const creator = tds[9] ? stripTags(tds[9]) : '';
      const views = tds[11] ? Number(stripTags(tds[11]).replace(/[^0-9]/g, '')) || 0 : 0;
      const starCount = tds[10] ? (tds[10].match(/star\.png/gi) || []).length : 0;
      results.push({
        id: songId,
        songId,
        artist,
        title,
        genre,
        year,
        edition,
        goldenNotes,
        language,
        creator,
        rating: starCount,
        views
      });
    }
  }
  return results;
}

async function searchUsdbSongs(query, { lang = 'all', limit = 30, user, pass }) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];

  const baseParams = {
    order: 'views',
    ud: 'desc',
    limit: String(Math.min(Math.max(Number(limit) || 30, 10), 50)),
    details: '1',
    start: '0'
  };
  if (lang && lang !== 'all') {
    baseParams.language = lang;
  }

  const runSearch = async (fieldName) => {
    const form = new URLSearchParams({ ...baseParams, [fieldName]: q });
    const html = await usdbRequest('index.php?link=list', {
      method: 'POST',
      body: form.toString(),
      user,
      pass
    });
    return parseUsdbSongListHtml(html);
  };

  // Ensure single logged-in session before parallel searches so PHP session never races
  await ensureUsdbSession(user, pass, false);

  // Search by artist (interpret) and by title in parallel so both work seamlessly
  const [byArtist, byTitle] = await Promise.all([
    runSearch('interpret').catch(() => []),
    runSearch('title').catch(() => [])
  ]);

  const seen = new Map();
  for (const item of [...byArtist, ...byTitle]) {
    if (!seen.has(item.songId)) {
      seen.set(item.songId, item);
    }
  }

  const merged = Array.from(seen.values());
  merged.sort((a, b) => (b.views || 0) - (a.views || 0));
  return merged.slice(0, limit);
}

async function fetchUsdbSongTxtAndMeta(songId, { user, pass }) {
  const cleanId = String(songId || '').replace(/[^0-9]/g, '');
  if (!cleanId) throw new Error('ID de canción USDB inválido');

  const [txtPageHtml, detailHtml] = await Promise.all([
    usdbRequest(`index.php?link=gettxt&id=${cleanId}`, {
      method: 'POST',
      body: 'wd=1',
      user,
      pass
    }),
    usdbRequest(`index.php?link=detail&id=${cleanId}`, {
      method: 'GET',
      user,
      pass
    }).catch(() => '')
  ]);

  const taMatch = txtPageHtml.match(/<textarea[^>]*>([\s\S]*?)<\/textarea>/i);
  if (!taMatch || !taMatch[1] || taMatch[1].trim().length < 20) {
    throw new Error('No se pudo extraer el archivo .txt de USDB para esta canción.');
  }

  const rawTxt = decodeHtmlEntities(taMatch[1]).replace(/\r\n/g, '\n').trim();

  // Scan USDB detail page & comments for a YouTube video ID (USDB uploaders usually put v=... or youtube link in comments)
  let commentYoutubeId = '';
  if (detailHtml) {
    const commentMatches = [
      ...detailHtml.matchAll(/(?:youtube\.com\/watch\?(?:[^"'\s&<>]*&)*v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/gi),
      ...detailHtml.matchAll(/\bv=([a-zA-Z0-9_-]{11})(?:[,;\s\]"')&<]|$)/gi)
    ];
    for (const cm of commentMatches) {
      if (cm[1] && /^[a-zA-Z0-9_-]{11}$/.test(cm[1])) {
        commentYoutubeId = cm[1];
        break;
      }
    }
  }

  return {
    songId: cleanId,
    rawTxt,
    commentYoutubeId,
    sourceUrl: `${USDB_BASE}index.php?link=detail&id=${cleanId}`
  };
}

module.exports = {
  fixSpanishDiacritics,
  slugifyAllKaraokeId,
  extractYouTubeIdFromText,
  isValidUltraStarTxt,
  convertTxtToAllKaraokeSong,
  searchUsdbSongs,
  fetchUsdbSongTxtAndMeta
};
