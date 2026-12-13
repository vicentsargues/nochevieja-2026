'use strict';

function normBasic(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function normPhonetic(s) {
  return normBasic(s)
    .replace(/h/g, '')
    .replace(/v/g, 'b')
    .replace(/z/g, 's')
    .replace(/ce/g, 'se')
    .replace(/ci/g, 'si')
    .replace(/ll/g, 'y')
    .replace(/qu/g, 'k')
    .replace(/c(?=[aou])/g, 'k')
    .replace(/ge/g, 'je')
    .replace(/gi/g, 'ji');
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Uint16Array(n + 1);
  let curr = new Uint16Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

function wordSimilarity(w1, w2) {
  const a = normBasic(w1);
  const b = normBasic(w2);
  if (!a || !b) return 0;
  if (a === b) return 1.0;
  const pa = normPhonetic(w1);
  const pb = normPhonetic(w2);
  if (pa && pa === pb) return 0.96;
  const maxLen = Math.max(a.length, b.length);
  const simBasic = 1 - levenshtein(a, b) / maxLen;
  const maxPh = Math.max(pa.length, pb.length) || 1;
  const simPh = 1 - levenshtein(pa, pb) / maxPh;
  return Math.max(simBasic, simPh * 0.95);
}

function parseAndCleanTildes(rawTxt) {
  const lines = String(rawTxt || '').replace(/\r\n/g, '\n').split('\n');
  const headers = [];
  const items = [];
  let removedTildes = 0;

  for (const line of lines) {
    if (line.startsWith('#')) {
      headers.push(line);
      continue;
    }
    const noteMatch = line.match(/^([:*FR])\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s(.*)$/);
    if (noteMatch) {
      const [, type, startStr, lenStr, pitchStr, text] = noteMatch;
      const start = Number(startStr);
      const length = Math.max(1, Number(lenStr));
      const pitch = Number(pitchStr);
      if (text.trim() === '~') {
        removedTildes++;
        const prev = items.length ? items[items.length - 1] : null;
        if (prev && prev.kind === 'note') {
          const prevEnd = prev.start + prev.length;
          const gap = start - prevEnd;
          if (gap >= -2 && gap <= 6) {
            const newEnd = Math.min(Math.max(prevEnd, start + length), prev.start + Math.max(prev.length, 28));
            prev.length = Math.max(prev.length, newEnd - prev.start);
          }
          if (text.endsWith(' ') && !prev.text.endsWith(' ')) prev.text += ' ';
        }
        continue;
      }
      items.push({ kind: 'note', type, start, length, pitch, text });
      continue;
    }
    if (/^-\s*-?\d+/.test(line)) {
      items.push({ kind: 'break', raw: line });
    } else if (line.trim() === 'E') {
      items.push({ kind: 'end', raw: 'E' });
    } else if (line.trim()) {
      items.push({ kind: 'other', raw: line });
    }
  }

  for (let i = 0; i < items.length; i++) {
    if (items[i].kind !== 'note') continue;
    for (let j = i + 1; j < items.length; j++) {
      if (items[j].kind === 'note') {
        const maxLen = items[j].start - items[i].start;
        if (maxLen > 0 && items[i].length > maxLen) items[i].length = Math.max(1, maxLen);
        break;
      }
      if (items[j].kind === 'break') break;
    }
  }
  return { headers, items, removedTildes };
}

function serializeTxt(headers, items) {
  const out = [...headers];
  for (const it of items) {
    if (it.kind === 'note') out.push(`${it.type} ${it.start} ${it.length} ${it.pitch} ${it.text}`);
    else out.push(it.raw);
  }
  if (!out.length || out[out.length - 1].trim() !== 'E') out.push('E');
  return out.join('\n');
}

function cleanTildesInTxt(rawTxt) {
  const { headers, items, removedTildes } = parseAndCleanTildes(rawTxt);
  return { txt: serializeTxt(headers, items), removedTildes };
}

async function fetchBestLrclib(artist, title, ytDurationSec = 0) {
  try {
    const q = `${artist || ''} ${title || ''}`.trim();
    if (q.length < 3) return null;
    const resp = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
      headers: { 'User-Agent': 'SonoraKaraokeStudio/1.0' },
      signal: AbortSignal.timeout(7000),
    });
    if (!resp.ok) return null;
    const list = await resp.json();
    if (!Array.isArray(list) || !list.length) return null;

    const withLyrics = list.filter((x) => x && (x.syncedLyrics || x.plainLyrics));
    if (!withLyrics.length) return null;

    const studio = withLyrics.filter(
      (x) => !/\b(live|directo|en\s*vivo|concert|concierto|ultima\s*volta|acustico|acoustic)\b/i.test(`${x.trackName} ${x.albumName}`)
    );
    const pool = studio.length ? studio : withLyrics;

    const tw = normBasic(title);
    const aw = normBasic(artist);
    let best = null;
    let bestScore = -999;
    for (const x of pool) {
      let sc = 0;
      const xt = normBasic(x.trackName);
      const xa = normBasic(x.artistName);
      if (tw && xt === tw) sc += 20;
      else if (tw && (xt.includes(tw) || tw.includes(xt))) sc += 12;
      if (aw && (xa.includes(aw) || aw.includes(xa))) sc += 12;
      if (x.syncedLyrics) sc += 6;
      const d = Number(x.duration) || 0;
      if (ytDurationSec > 20 && d > 20) {
        const diff = Math.abs(d - ytDurationSec);
        if (diff <= 6) sc += 6;
        else if (diff > 35) sc -= 8;
      }
      if (sc > bestScore) {
        bestScore = sc;
        best = x;
      }
    }
    if (!best || bestScore < 16) return null;
    return {
      id: best.id,
      artistName: best.artistName || '',
      trackName: best.trackName || '',
      albumName: best.albumName || '',
      duration: Number(best.duration) || 0,
      syncedLyrics: typeof best.syncedLyrics === 'string' && best.syncedLyrics.trim().length > 50 ? best.syncedLyrics : '',
      plainLyrics: typeof best.plainLyrics === 'string' ? best.plainLyrics : '',
    };
  } catch {
    return null;
  }
}

function splitWordIntoParts(word, origParts) {
  const k = origParts.length;
  if (k <= 1) return [word];
  const origTotal = origParts.reduce((s, p) => s + Math.max(1, p.length), 0);
  const out = [];
  let pos = 0;
  const isVowel = (ch) => /[aeiouáéíóúüàèìòùïAEIOUÁÉÍÓÚÜÀÈÌÒÙÏ]/.test(ch || '');
  for (let i = 0; i < k; i++) {
    if (i === k - 1) {
      out.push(word.slice(pos));
    } else {
      const remaining = k - i - 1;
      const maxTake = Math.max(1, word.length - pos - remaining);
      let take = Math.min(maxTake, Math.max(1, Math.round((word.length * Math.max(1, origParts[i].length)) / origTotal)));
      if (pos + take < word.length && !isVowel(word[pos + take - 1]) && isVowel(word[pos + take]) && take + 1 <= maxTake) {
        take += 1;
      }
      out.push(word.slice(pos, pos + take));
      pos += take;
    }
  }
  return out;
}

function alignAndFixLyrics(items, lrcWords) {
  const wordGroups = [];
  let cur = null;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind !== 'note') {
      if (cur) { wordGroups.push(cur); cur = null; }
      continue;
    }
    const raw = it.text;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const startsSpace = raw.startsWith(' ');
    const endsSpace = raw.endsWith(' ');
    if (startsSpace && cur) { wordGroups.push(cur); cur = null; }
    if (!cur) cur = { indices: [i], origParts: [trimmed], word: trimmed, leadingSpace: startsSpace, trailingSpace: endsSpace };
    else { cur.indices.push(i); cur.origParts.push(trimmed); cur.word += trimmed; cur.trailingSpace = endsSpace; }
    if (endsSpace) { wordGroups.push(cur); cur = null; }
  }
  if (cur) wordGroups.push(cur);

  const txtWords = wordGroups.map((g) => g.word);
  const N = txtWords.length;
  const M = lrcWords.length;
  if (N < 15 || M < 15) return { wordsFixed: 0, matchedPct: 0 };

  const ratio = M / N;
  const BAND = Math.max(85, Math.round(Math.max(N, M) * 0.25));
  const NEG_INF = -1e9;
  const GAP_PEN = -0.35;
  const rowWidth = 2 * BAND + 1;
  const dp = new Float32Array((N + 1) * rowWidth);
  const bt = new Uint8Array((N + 1) * rowWidth);
  dp.fill(NEG_INF);

  const centerOf = (i) => Math.round(i * ratio);
  const idx = (i, j) => {
    const off = j - centerOf(i) + BAND;
    if (off < 0 || off >= rowWidth) return -1;
    return i * rowWidth + off;
  };

  dp[idx(0, 0)] = 0;
  for (let j = 1; j <= Math.min(M, BAND); j++) {
    const k = idx(0, j);
    if (k >= 0) { dp[k] = j * GAP_PEN; bt[k] = 3; }
  }

  for (let i = 1; i <= N; i++) {
    const c = centerOf(i);
    const jMin = Math.max(0, c - BAND);
    const jMax = Math.min(M, c + BAND);
    for (let j = jMin; j <= jMax; j++) {
      const k = idx(i, j);
      let bestVal = NEG_INF;
      let bestMove = 0;
      const kUp = idx(i - 1, j);
      if (kUp >= 0 && dp[kUp] > NEG_INF / 2) {
        const v = dp[kUp] + GAP_PEN;
        if (v > bestVal) { bestVal = v; bestMove = 2; }
      }
      if (j > 0) {
        const kLeft = idx(i, j - 1);
        if (kLeft >= 0 && dp[kLeft] > NEG_INF / 2) {
          const v = dp[kLeft] + GAP_PEN;
          if (v > bestVal) { bestVal = v; bestMove = 3; }
        }
        const kDiag = idx(i - 1, j - 1);
        if (kDiag >= 0 && dp[kDiag] > NEG_INF / 2) {
          const sim = wordSimilarity(txtWords[i - 1], lrcWords[j - 1]);
          const score = sim >= 0.85 ? 2.0 : sim >= 0.5 ? sim * 1.6 : -0.5 + sim * 0.6;
          const v = dp[kDiag] + score;
          if (v > bestVal) { bestVal = v; bestMove = 1; }
        }
      }
      dp[k] = bestVal;
      bt[k] = bestMove;
    }
  }

  let bestEndJ = M;
  let bestEndVal = NEG_INF;
  for (let j = Math.max(0, M - BAND); j <= M; j++) {
    const k = idx(N, j);
    if (k >= 0 && dp[k] > bestEndVal) { bestEndVal = dp[k]; bestEndJ = j; }
  }
  if (bestEndVal <= NEG_INF / 2) return { wordsFixed: 0, matchedPct: 0 };

  const mapping = new Array(N).fill(null);
  let i = N;
  let j = bestEndJ;
  while (i > 0 || j > 0) {
    const k = idx(i, j);
    if (k < 0) break;
    const move = bt[k];
    if (move === 1 && i > 0 && j > 0) {
      mapping[i - 1] = { lrcWord: lrcWords[j - 1], sim: wordSimilarity(txtWords[i - 1], lrcWords[j - 1]) };
      i--; j--;
    } else if (move === 2 && i > 0) i--;
    else if (move === 3 && j > 0) j--;
    else break;
  }

  const strongMatches = mapping.filter((m) => m && m.sim >= 0.70).length;
  const matchedPct = Math.round((strongMatches / N) * 100);
  if (matchedPct < 55) return { wordsFixed: 0, matchedPct };

  let wordsFixed = 0;
  for (let idxW = 0; idxW < N; idxW++) {
    const m = mapping[idxW];
    if (!m) continue;
    const grp = wordGroups[idxW];
    const origWord = grp.word;
    const targetWord = m.lrcWord;
    if (origWord === targetWord || targetWord.length < grp.indices.length) continue;

    const prevStrong = idxW > 0 && mapping[idxW - 1] && mapping[idxW - 1].sim >= 0.78;
    const nextStrong = idxW + 1 < N && mapping[idxW + 1] && mapping[idxW + 1].sim >= 0.78;
    const sameNormalized = normBasic(origWord) === normBasic(targetWord);

    if (sameNormalized || m.sim >= 0.56 || (prevStrong && nextStrong && Math.abs(origWord.length - targetWord.length) <= 5)) {
      let finalWord = targetWord;
      if (/^[A-ZÁÉÍÓÚÑ]/.test(origWord) && /^[a-zà-ÿ]/.test(finalWord)) {
        finalWord = finalWord[0].toUpperCase() + finalWord.slice(1);
      }
      if (finalWord === origWord) continue;
      const newParts = splitWordIntoParts(finalWord, grp.origParts);
      for (let p = 0; p < grp.indices.length; p++) {
        const note = items[grp.indices[p]];
        const lead = p === 0 && grp.leadingSpace ? ' ' : '';
        const trail = p === grp.indices.length - 1 && grp.trailingSpace ? ' ' : '';
        note.text = `${lead}${newParts[p]}${trail}`;
      }
      wordsFixed++;
    }
  }
  return { wordsFixed, matchedPct };
}

async function polishTxtWithLrclib(rawTxt, { artist = '', title = '' } = {}) {
  const { headers, items, removedTildes } = parseAndCleanTildes(rawTxt);
  const getH = (name) => {
    const pref = `#${name}:`;
    const found = headers.find((h) => h.toUpperCase().startsWith(pref));
    return found ? found.slice(pref.length).trim() : '';
  };
  const finalArtist = artist || getH('ARTIST');
  const finalTitle = title || getH('TITLE');

  let wordsFixed = 0;
  let matchedPct = 0;
  let lrcSource = '';

  const lrc = await fetchBestLrclib(finalArtist, finalTitle, 0);
  if (lrc) {
    let rawLyrics = lrc.syncedLyrics || lrc.plainLyrics || '';
    rawLyrics = rawLyrics.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, ' ').replace(/\[[^\]]+\]/g, ' ');
    const words = rawLyrics
      .split(/\s+/)
      .map((w) => w.replace(/^[¡¿"'«»(\[]+|[.,;:!?"'»)\]]+$/g, '').trim())
      .filter((w) => w && /[a-zA-Z0-9áéíóúüñçàèìòùïÁÉÍÓÚÜÑÇÀÈÌÒÙÏ]/.test(w));
    const res = alignAndFixLyrics(items, words);
    wordsFixed = res.wordsFixed;
    matchedPct = res.matchedPct;
    if (matchedPct >= 55) lrcSource = `${lrc.artistName} - ${lrc.trackName}`;
  }

  return {
    txt: serializeTxt(headers, items),
    removedTildes,
    wordsFixed,
    matchedPct,
    lrcSource,
  };
}

module.exports = {
  fetchBestLrclib,
  cleanTildesInTxt,
  polishTxtWithLrclib,
};
