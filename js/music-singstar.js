/* =========================================================================
   NOCHEVIEJA 2026 -> 2027 • SINGSTAR DUEL ARENA & SHARED MUSIC PARTY (v4.0)
   ========================================================================= */

(function () {
  if (!window.NYE_APP) return;

  const APP = window.NYE_APP;
  const FALLBACK_SINGSTAR_WEB = 'https://allkaraoke.party';
  const IS_HTTP_SERVER = window.location.protocol === 'http:' || window.location.protocol === 'https:';

  /* =========================================================
     PART 1: SINGSTAR DUEL ARENA (AllKaraoke Local / Web)
     ========================================================= */
  let singstarLocalOnline = false;
  let serverAllKaraokePublicUrl = '';
  let serverAllKaraokeDirectSync = false;
  let aiUltraSingerReady = false;
  let aiSingStarPollTimer = null;
  let singstarLangFilter = 'Spanish';
  let singstarDuetOnly = false;
  let singstarQuery = '';
  let singstarSearchTimer = null;
  let singstarSongs = [];
  let selectedDuelSong = null;

  function isLocalOrLanHost(host) {
    const h = String(host || '').toLowerCase();
    if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
    if (/^192\.168\.\d+\.\d+$/.test(h)) return true;
    if (/^10\.\d+\.\d+\.\d+$/.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(h)) return true;
    return false;
  }

  function isLoopbackUrl(url) {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(String(url || '').trim());
  }

  function isRemotePublicDeployment() {
    return IS_HTTP_SERVER && !isLocalOrLanHost(window.location.hostname);
  }

  function getConfiguredSingStarUrl() {
    const st = APP.getState();
    const raw = (st.singstarServerUrl || 'http://localhost:3000').trim().replace(/\/+$/, '') || 'http://localhost:3000';
    if (IS_HTTP_SERVER && isLocalOrLanHost(window.location.hostname) && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1' && isLoopbackUrl(raw)) {
      return raw.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)/i, `$1${window.location.hostname}`);
    }
    return raw;
  }

  function getActiveSingStarBaseUrl() {
    if (serverAllKaraokePublicUrl) return serverAllKaraokePublicUrl;
    return singstarLocalOnline ? getConfiguredSingStarUrl() : FALLBACK_SINGSTAR_WEB;
  }

  function buildSingStarSongUrl(songId) {
    const base = getActiveSingStarBaseUrl();
    if (!songId) return `${base}/game/?playlist=All`;
    return `${base}/game/?song=${encodeURIComponent(songId)}&playlist=All`;
  }

  function updateSingStarLinks() {
    const base = getActiveSingStarBaseUrl();
    const gameBtn = document.getElementById('btn-open-singstar-game');
    const micBtn = document.getElementById('btn-open-singstar-mic');
    const convertBtn = document.getElementById('btn-open-singstar-convert');
    const setupBtn = document.getElementById('btn-open-singstar-setup');
    const settingsInput = document.getElementById('settings-singstar-url');
    const launchDuelBtn = document.getElementById('btn-launch-duel-singstar');

    if (gameBtn) gameBtn.href = `${base}/game`;
    if (micBtn) micBtn.href = `${base}/remote-mic`;
    if (convertBtn) convertBtn.href = `${base}/convert`;
    if (setupBtn) setupBtn.href = `${base}/quick-setup`;
    if (settingsInput) settingsInput.value = (APP.getState().singstarServerUrl || 'http://localhost:3000').trim();
    if (launchDuelBtn) {
      launchDuelBtn.href = selectedDuelSong
        ? buildSingStarSongUrl(selectedDuelSong.id)
        : `${base}/game`;
    }
  }

  function checkSingStarStatus(showToastMsg = false) {
    const statusEl = document.getElementById('singstar-server-status');
    const hintEl = document.getElementById('singstar-server-hint');
    const configured = getConfiguredSingStarUrl();
    const shortHost = configured.replace(/^https?:\/\//, '');

    // If server provides a private self-hosted AllKaraoke URL (e.g. gcp-lab), use it directly!
    if (serverAllKaraokePublicUrl) {
      singstarLocalOnline = true;
      updateSingStarLinks();
      renderSingStarSongs();
      const pubHost = serverAllKaraokePublicUrl.replace(/^https?:\/\//, '');
      if (statusEl) {
        statusEl.className = 'badge badge-emerald';
        statusEl.textContent = `🟢 Tu SingStar Privado (${pubHost})`;
      }
      if (hintEl) {
        hintEl.innerHTML = 'Conectado a <strong>tu propio AllKaraoke privado con HTTPS</strong> (móviles como micro inalámbrico + 8.374 canciones + sincronización directa con USDB e IA).';
      }
      if (showToastMsg) APP.showToast('🟢', `SingStar Privado activo en ${pubHost}`);
      return;
    }

    // On public cloud deployments (Render/HTTPS), skip localhost:3000 check and use allkaraoke.party immediately
    if (isRemotePublicDeployment() && isLoopbackUrl(configured)) {
      singstarLocalOnline = false;
      updateSingStarLinks();
      renderSingStarSongs();
      if (statusEl) {
        statusEl.className = 'badge badge-cyan';
        statusEl.textContent = '🌐 Web Activa (allkaraoke.party)';
      }
      if (hintEl) {
        hintEl.innerHTML = 'Conectado a <strong>allkaraoke.party</strong> online (8.374 canciones, barras de afinación y móviles como micro desde cualquier sitio). Usa <strong>➕ Añadir .txt</strong> para importar canciones UltraStar.';
      }
      if (showToastMsg) APP.showToast('🌐', 'Usando allkaraoke.party online (funciona desde cualquier móvil/PC).');
      return;
    }

    if (statusEl) {
      statusEl.className = 'badge badge-muted';
      statusEl.textContent = '⏳ Comprobando...';
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => { if (controller) controller.abort(); }, 3500);

    fetch(`${configured}/`, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    })
      .then(() => {
        clearTimeout(timer);
        singstarLocalOnline = true;
        updateSingStarLinks();
        renderSingStarSongs();
        if (statusEl) {
          statusEl.className = 'badge badge-emerald';
          statusEl.textContent = `🟢 Activo (${shortHost})`;
        }
        if (hintEl) {
          hintEl.innerHTML = `Servidor <strong>AllKaraoke SingStar</strong> conectado en <code>${APP.esc(shortHost)}</code>. Barras de afinación en tiempo real, modo duelo 1v1 y <strong>móviles como micrófonos inalámbricos</strong>.`;
        }
        if (showToastMsg) APP.showToast('🟢', `SingStar activo en ${shortHost}`);
      })
      .catch(() => {
        clearTimeout(timer);
        singstarLocalOnline = false;
        updateSingStarLinks();
        renderSingStarSongs();
        if (statusEl) {
          statusEl.className = 'badge badge-cyan';
          statusEl.textContent = '🌐 Web Activa (allkaraoke.party)';
        }
        if (hintEl) {
          hintEl.innerHTML = 'Usando <strong>allkaraoke.party</strong> online automáticamente (8.374 canciones y móviles-micro). Usa <strong>➕ Añadir .txt</strong> para importar temas UltraStar.';
        }
        if (showToastMsg) APP.showToast('🌐', 'SingStar local apagado; enlazando a allkaraoke.party automáticamente.');
      });
  }

  async function fetchSingStarSongs() {
    const listEl = document.getElementById('singstar-songs-list');
    const countEl = document.getElementById('singstar-match-count');
    const badgeEl = document.getElementById('singstar-catalog-badge');

    if (!IS_HTTP_SERVER) {
      // Fallback when opened directly via file://
      const st = APP.getState();
      const q = singstarQuery.trim().toLowerCase();
      singstarSongs = st.karaokeCatalog
        .filter((m) => !q || m.song.toLowerCase().includes(q) || m.artist.toLowerCase().includes(q))
        .map((m) => ({
          id: '',
          title: m.song,
          artist: m.artist,
          year: '',
          genre: m.genre,
          language: ['Spanish'],
          isDuet: false
        }));
      if (countEl) countEl.textContent = `${singstarSongs.length} temas`;
      renderSingStarSongs();
      return;
    }

    try {
      const params = new URLSearchParams({
        q: singstarQuery.trim(),
        lang: singstarLangFilter,
        duet: singstarDuetOnly ? '1' : '0',
        limit: '30'
      });
      const resp = await fetch(`/api/singstar/search?${params.toString()}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      singstarSongs = Array.isArray(data.results) ? data.results : [];
      if (countEl) countEl.textContent = `${data.totalMatches || singstarSongs.length} temas`;
      if (badgeEl && data.totalCatalog) {
        badgeEl.textContent = `${data.totalCatalog.toLocaleString('es-ES')} temas SingStar`;
      }
      renderSingStarSongs();
    } catch (_) {
      if (listEl) {
        listEl.innerHTML = `<div class="empty-state-box">⚠️ Inicia <code>INICIAR_NOCHEVIEJA.bat</code> para buscar en las 8.374 canciones locales de SingStar.</div>`;
      }
    }
  }

  function renderSingStarSongs() {
    const listEl = document.getElementById('singstar-songs-list');
    if (!listEl) return;

    if (!singstarSongs.length) {
      listEl.innerHTML = `
        <div class="empty-state-box">
          🔎 No hay canciones en SingStar que coincidan con "${APP.esc(singstarQuery)}". ¡Prueba otro término o cántala en <b>🎤 Karaoke Libre (YouTube)</b>!
        </div>
      `;
      return;
    }

    listEl.innerHTML = singstarSongs.map((s) => {
      const url = buildSingStarSongUrl(s.id);
      const isSelected = selectedDuelSong && selectedDuelSong.id === s.id && selectedDuelSong.title === s.title;
      const langTag = (s.language && s.language.includes('Spanish')) ? '🇪🇸' : (s.language && s.language[0] ? s.language[0] : '🌍');
      return `
        <div class="singstar-song-row ${isSelected ? 'selected-duel' : ''}">
          <div style="min-width:190px; flex:1;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <strong style="font-size:0.92rem;">${APP.esc(s.title)}</strong>
              ${s.isCustom ? `<span class="badge badge-gold" style="font-size:0.66rem; padding:2px 7px;">⭐ Custom</span>` : ''}
              <span class="badge badge-muted" style="font-size:0.66rem; padding:2px 7px;">${APP.esc(langTag)}</span>
              ${s.isDuet ? `<span class="badge badge-magenta" style="font-size:0.66rem; padding:2px 7px;">👯 Dúo</span>` : ''}
            </div>
            <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:2px;">
              ${APP.esc(s.artist)}${s.year ? ` • ${APP.esc(s.year)}` : ''}${s.genre ? ` • ${APP.esc(s.genre)}` : ''}
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <a class="btn btn-magenta btn-xs" href="${APP.esc(url)}" target="_blank" rel="noopener" title="Abrir esta canción directamente en SingStar">⚔️ Cantar</a>
            <button type="button" class="btn btn-gold btn-xs" data-pick-duel-song="${APP.esc(s.id)}" data-pick-duel-title="${APP.esc(s.title)}" data-pick-duel-artist="${APP.esc(s.artist)}">🎯 Duelo</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function updateDuelArenaDisplay() {
    const p1Sel = document.getElementById('duel-p1');
    const p2Sel = document.getElementById('duel-p2');
    const winP1Btn = document.getElementById('btn-duel-win-p1');
    const winP2Btn = document.getElementById('btn-duel-win-p2');
    const titleEl = document.getElementById('duel-song-title');
    const artistEl = document.getElementById('duel-song-artist');
    const launchBtn = document.getElementById('btn-launch-duel-singstar');

    if (p1Sel && winP1Btn) {
      const g1 = APP.getGuestById(p1Sel.value);
      winP1Btn.textContent = `🏆 Ganó ${g1.emoji} ${g1.name.split(' ')[0]}`;
    }
    if (p2Sel && winP2Btn) {
      const g2 = APP.getGuestById(p2Sel.value);
      winP2Btn.textContent = `🏆 Ganó ${g2.emoji} ${g2.name.split(' ')[0]}`;
    }

    if (selectedDuelSong) {
      if (titleEl) titleEl.textContent = `🎤 ${selectedDuelSong.title}`;
      if (artistEl) artistEl.textContent = `${selectedDuelSong.artist}${selectedDuelSong.year ? ' • ' + selectedDuelSong.year : ''}`;
      if (launchBtn) launchBtn.href = buildSingStarSongUrl(selectedDuelSong.id);
    } else {
      if (titleEl) titleEl.textContent = 'Pulsa "🎲 Sortear Duelo" o elige un tema a la izquierda';
      if (artistEl) artistEl.textContent = '';
      if (launchBtn) launchBtn.href = `${getActiveSingStarBaseUrl()}/game`;
    }
  }

  function renderDuelHistory() {
    const listEl = document.getElementById('duel-history-list');
    const countEl = document.getElementById('duel-count-badge');
    const st = APP.getState();
    const duels = Array.isArray(st.duelHistory) ? st.duelHistory : [];

    if (countEl) countEl.textContent = `${duels.length} duelo${duels.length === 1 ? '' : 's'}`;
    if (!listEl) return;

    if (!duels.length) {
      listEl.innerHTML = `<div class="empty-state-box">⚔️ Aún no se ha jugado ningún duelo SingStar. ¡Sortea el primero y reparte puntos!</div>`;
      return;
    }

    listEl.innerHTML = duels.slice(0, 12).map((d) => {
      const w = APP.getGuestById(d.winnerId);
      const l = APP.getGuestById(d.loserId);
      return `
        <div class="scoreboard-row" style="flex-direction:column; align-items:flex-start; gap:4px;">
          <div style="display:flex; justify-content:space-between; width:100%; gap:8px; flex-wrap:wrap;">
            <span>🏆 <strong>${APP.esc(w.emoji)} ${APP.esc(w.name)}</strong> venció a ${APP.esc(l.emoji)} ${APP.esc(l.name)}</span>
            <span class="badge badge-gold">+30 / +15 pts</span>
          </div>
          <div style="font-size:0.76rem; color:var(--text-muted);">
            🎶 ${APP.esc(d.song)} ${d.artist ? `— ${APP.esc(d.artist)}` : ''} • ${APP.esc(d.time || '')}
          </div>
        </div>
      `;
    }).join('');
  }

  async function rollRandomDuel() {
    const st = APP.getState();
    const guests = st.guests;
    if (guests.length >= 2) {
      const idx1 = Math.floor(Math.random() * guests.length);
      let idx2 = Math.floor(Math.random() * (guests.length - 1));
      if (idx2 >= idx1) idx2++;
      const p1Sel = document.getElementById('duel-p1');
      const p2Sel = document.getElementById('duel-p2');
      if (p1Sel) p1Sel.value = guests[idx1].id;
      if (p2Sel) p2Sel.value = guests[idx2].id;
    }

    if (IS_HTTP_SERVER) {
      try {
        const resp = await fetch(`/api/singstar/random?lang=${encodeURIComponent(singstarLangFilter)}`);
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.song) {
            selectedDuelSong = data.song;
          }
        }
      } catch (_) {}
    }

    if (!selectedDuelSong && singstarSongs.length) {
      selectedDuelSong = singstarSongs[Math.floor(Math.random() * singstarSongs.length)];
    }

    updateDuelArenaDisplay();
    renderSingStarSongs();
    if (window.NYE_FX) window.NYE_FX.confettiPop();
    const g1 = APP.getGuestById(document.getElementById('duel-p1').value);
    const g2 = APP.getGuestById(document.getElementById('duel-p2').value);
    APP.showToast('⚔️', `¡Duelo sorteado: ${g1.name} VS ${g2.name}!`);
  }

  function recordDuelWinner(winnerSlot) {
    const p1Id = document.getElementById('duel-p1').value;
    const p2Id = document.getElementById('duel-p2').value;
    if (p1Id === p2Id) {
      APP.showToast('⚠️', 'Elige dos jugadores distintos para el duelo.');
      return;
    }
    const winnerId = winnerSlot === 1 ? p1Id : p2Id;
    const loserId = winnerSlot === 1 ? p2Id : p1Id;
    const st = APP.getState();
    const winner = APP.getGuestById(winnerId);
    const loser = APP.getGuestById(loserId);

    winner.points = (winner.points || 0) + 30;
    loser.points = (loser.points || 0) + 15;
    if (!Array.isArray(st.duelHistory)) st.duelHistory = [];
    st.duelHistory.unshift({
      id: 'duel-' + Date.now(),
      winnerId,
      loserId,
      song: selectedDuelSong ? selectedDuelSong.title : 'Duelo Libre SingStar',
      artist: selectedDuelSong ? selectedDuelSong.artist : '',
      time: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
    });

    APP.saveState();
    APP.renderAll();
    updateDuelArenaDisplay();
    renderDuelHistory();
    if (window.NYE_FX) window.NYE_FX.launchFireworksShow(4);
    APP.showToast('🏆', `¡${winner.name} gana el duelo SingStar (+30 pts) y ${loser.name} suma +15 pts!`);
  }

  /* =========================================================
     PART 1B: USDB IMPORTER, CUSTOM .TXT LIBRARY & ALLKARAOKE SYNC
     ========================================================= */
  let customUltraStarSongs = [];
  let usdbConfigured = false;
  let usdbLangFilter = 'all';
  let usdbResults = [];

  function buildAllKaraokeSyncBookmarklet() {
    const apiUrl = `${window.location.origin}/api/singstar/custom-songs/export`;
    const code = `(async()=>{if(!/allkaraoke|localhost|127\\.0\\.0\\.1/i.test(location.hostname)){alert('Primero abre https://allkaraoke.party en el PC de la tele y pulsa este favorito allí.');return;}try{const r=await fetch(${JSON.stringify(apiUrl)});const d=await r.json();if(!d.ok||!Array.isArray(d.songs)||!d.songs.length){alert('Todavía no hay canciones custom guardadas en tu web de Nochevieja.');return;}const db=await new Promise((res,rej)=>{const q=indexedDB.open('songs_v2');q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains('keyvaluepairs'))q.result.createObjectStore('keyvaluepairs');};q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});await new Promise((res,rej)=>{const tx=db.transaction('keyvaluepairs','readwrite');const st=tx.objectStore('keyvaluepairs');d.songs.forEach(s=>st.put(s,s.id));tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});alert('✅ ¡'+d.songs.length+' canciones sincronizadas con AllKaraoke! Se recargará la página para que aparezcan en el juego.');location.reload();}catch(e){alert('❌ Error sincronizando con tu web: '+(e&&e.message?e.message:e));}})();`;
    return `javascript:${encodeURIComponent(code)}`;
  }

  function updateBookmarkletButton() {
    const btn = document.getElementById('btn-allkaraoke-bookmarklet');
    if (btn && IS_HTTP_SERVER) {
      btn.setAttribute('href', buildAllKaraokeSyncBookmarklet());
    }
  }

  function renderCustomUltraStarList() {
    const listEl = document.getElementById('custom-ultrastar-list');
    const countBadge = document.getElementById('custom-songs-count-badge');
    const usdbBadge = document.getElementById('usdb-status-badge');

    if (countBadge) {
      countBadge.textContent = `${customUltraStarSongs.length} custom`;
    }
    if (usdbBadge) {
      if (usdbConfigured) {
        usdbBadge.className = 'badge badge-emerald';
        usdbBadge.textContent = '🟢 USDB Conectado';
      } else {
        usdbBadge.className = 'badge badge-gold';
        usdbBadge.textContent = '🔑 USDB sin credenciales';
      }
    }
    if (!listEl) return;

    if (!customUltraStarSongs.length) {
      listEl.innerHTML = `
        <div class="empty-state-box" style="padding:14px; font-size:0.82rem;">
          🎵 Todavía no has añadido canciones custom. Busca en USDB o sube archivos <code>.txt</code> arriba.
        </div>
      `;
      return;
    }

    listEl.innerHTML = customUltraStarSongs.map((s) => {
      const singUrl = buildSingStarSongUrl(s.id);
      const ytBadge = s.video
        ? `<span class="badge badge-emerald" style="font-size:0.66rem; padding:2px 7px;">▶️ YT listo</span>`
        : `<span class="badge badge-magenta" style="font-size:0.66rem; padding:2px 7px;">⚠️ Sin vídeo</span>`;
      const srcTag = s.source === 'ai-ultrasinger' ? '🤖 IA' : s.source === 'usdb' ? 'USDB' : s.source === 'repo' ? 'Repo' : '.txt';
      const copyConvertBtn = serverAllKaraokeDirectSync
        ? ''
        : `<button type="button" class="btn btn-cyan btn-xs" data-custom-copy-convert="${APP.esc(s.id)}" title="Copia el .txt listo y abre allkaraoke.party/convert">📋 Copiar + Convert</button>`;
      return `
        <div class="singstar-song-row">
          <div style="min-width:180px; flex:1;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <strong style="font-size:0.9rem;">${APP.esc(s.title)}</strong>
              <span class="badge badge-gold" style="font-size:0.66rem; padding:2px 7px;">⭐ ${APP.esc(srcTag)}</span>
              ${ytBadge}
              ${s.isDuet ? `<span class="badge badge-magenta" style="font-size:0.66rem; padding:2px 7px;">👯 Dúo</span>` : ''}
            </div>
            <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">
              ${APP.esc(s.artist)}${s.year ? ` • ${APP.esc(s.year)}` : ''}${s.addedBy ? ` • por ${APP.esc(s.addedBy)}` : ''}
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${copyConvertBtn}
            <a class="btn btn-magenta btn-xs" href="${APP.esc(singUrl)}" target="_blank" rel="noopener" title="Abrir y cantar en SingStar">⚔️ Cantar</a>
            <button type="button" class="btn btn-gold btn-xs" data-pick-duel-song="${APP.esc(s.id)}" data-pick-duel-title="${APP.esc(s.title)}" data-pick-duel-artist="${APP.esc(s.artist)}">🎯 Duelo</button>
            <a class="btn btn-glass btn-xs" href="/api/singstar/custom-songs/download?id=${encodeURIComponent(s.id)}" download title="Descargar archivo .txt">💾 .txt</a>
            <button type="button" class="btn btn-glass btn-xs" data-custom-delete="${APP.esc(s.id)}" title="Borrar canción custom">🗑️</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function updateDirectSyncUi() {
    const syncBar = document.querySelector('.usdb-sync-bar');
    if (syncBar && serverAllKaraokeDirectSync) {
      syncBar.innerHTML = `
        <div style="flex:1; min-width:220px;">
          <strong style="font-size:0.86rem; color:#6ee7b7;">⚡ Sincronización Directa Activa con tu SingStar Privado</strong>
          <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">
            Cualquier canción que importes de <b>USDB</b>, subas en <b>.txt</b> o generes con <b>IA UltraSinger</b> se guarda directamente en tu servidor SingStar y aparece lista para cantar al instante (sin favoritos ni pasos extra).
          </div>
        </div>
        <a class="btn btn-magenta btn-sm" href="${APP.esc(getActiveSingStarBaseUrl())}/game" target="_blank" rel="noopener">🎤 Abrir mi SingStar</a>
      `;
    }

    const aiBadge = document.getElementById('ai-singstar-status-badge');
    if (aiBadge) {
      if (aiUltraSingerReady) {
        aiBadge.className = 'badge badge-emerald';
        aiBadge.textContent = '🟢 IA UltraSinger Lista';
      } else {
        aiBadge.className = 'badge badge-muted';
        aiBadge.textContent = '⚙️ IA en instalación / solo servidor GCP';
      }
    }
  }

  function formatElapsedMmSs(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function renderAiSingStarJobs(jobs = []) {
    const listEl = document.getElementById('ai-singstar-jobs-list');
    if (!listEl) return;
    if (!jobs.length) {
      listEl.innerHTML = '';
      return;
    }

    listEl.innerHTML = jobs.slice(0, 6).map((j) => {
      const badgeCls = j.status === 'done' ? 'badge-emerald' : j.status === 'error' ? 'badge-magenta' : 'badge-gold';
      const badgeTxt = j.status === 'done' ? 'Lista' : j.status === 'error' ? 'Error' : j.status === 'running' ? 'Creando...' : 'En cola';
      const elapsedTxt = j.elapsedSec > 0 ? formatElapsedMmSs(j.elapsedSec) : (j.status === 'running' ? '00:00' : '');
      const alivePill = j.status === 'running'
        ? (j.alive
            ? `<span class="badge badge-emerald" style="font-size:0.64rem; padding:2px 7px;">● Proceso vivo • ${elapsedTxt}</span>`
            : `<span class="badge badge-magenta" style="font-size:0.64rem; padding:2px 7px;">○ Iniciando • ${elapsedTxt}</span>`)
        : (elapsedTxt ? `<span class="badge badge-muted" style="font-size:0.64rem; padding:2px 7px;">${elapsedTxt}</span>` : '');
      const modePill = `<span class="badge badge-muted" style="font-size:0.64rem; padding:2px 7px;">${j.mode === 'fast' ? 'Rápido' : 'Preciso'}</span>`;
      const actionBtn = j.status === 'done' && j.song
        ? `<a class="btn btn-magenta btn-xs" href="${APP.esc(buildSingStarSongUrl(j.song.id))}" target="_blank" rel="noopener">Cantar ahora</a>`
        : (j.status === 'running' || j.status === 'queued')
          ? `<button type="button" class="btn btn-glass btn-xs" data-ai-cancel-job="${APP.esc(j.id)}">Cancelar</button>`
          : '';
      return `
        <div class="singstar-song-row">
          <div style="min-width:180px; flex:1;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <strong style="font-size:0.88rem;">${APP.esc(j.title)}</strong>
              <span class="badge ${badgeCls}" style="font-size:0.64rem; padding:2px 7px;">${badgeTxt}</span>
              ${modePill}
              ${alivePill}
            </div>
            <div style="font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">
              ${APP.esc(j.artist)} • ${APP.esc(j.stage || '')}${j.youtubeTitle ? ` • Vídeo: ${APP.esc(j.youtubeTitle.slice(0, 48))}` : ''}
            </div>
          </div>
          <div style="display:flex; gap:6px;">${actionBtn}</div>
        </div>
      `;
    }).join('');
  }

  async function fetchAiSingStarJobs() {
    if (!IS_HTTP_SERVER) return;
    try {
      const resp = await fetch('/api/singstar/ai-jobs');
      if (!resp.ok) return;
      const data = await resp.json();
      aiUltraSingerReady = Boolean(data.aiUltraSingerReady);
      updateDirectSyncUi();
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];
      renderAiSingStarJobs(jobs);
      const hasActive = jobs.some((j) => j.status === 'queued' || j.status === 'running');
      if (hasActive && !aiSingStarPollTimer) {
        aiSingStarPollTimer = setInterval(async () => {
          await fetchAiSingStarJobs();
        }, 4000);
      } else if (!hasActive && aiSingStarPollTimer) {
        clearInterval(aiSingStarPollTimer);
        aiSingStarPollTimer = null;
        await fetchCustomUltraStarSongs();
        fetchSingStarSongs();
      }
    } catch (_) {}
  }

  async function fetchCustomUltraStarSongs() {
    if (!IS_HTTP_SERVER) return;
    try {
      const resp = await fetch('/api/singstar/custom-songs');
      if (!resp.ok) return;
      const data = await resp.json();
      usdbConfigured = Boolean(data.usdbConfigured);
      serverAllKaraokePublicUrl = String(data.allkaraokePublicUrl || '').trim();
      serverAllKaraokeDirectSync = Boolean(data.allkaraokeDirectSync);
      aiUltraSingerReady = Boolean(data.aiUltraSingerReady);
      customUltraStarSongs = Array.isArray(data.songs) ? data.songs : [];
      if (serverAllKaraokePublicUrl) {
        checkSingStarStatus(false);
      }
      renderCustomUltraStarList();
      updateBookmarkletButton();
      updateDirectSyncUi();
    } catch (_) {}
  }

  function renderUsdbResults(errorMsg = '') {
    const box = document.getElementById('usdb-results-box');
    if (!box) return;

    if (errorMsg) {
      box.innerHTML = `
        <div class="empty-state-box" style="padding:12px; font-size:0.8rem; text-align:left;">
          ⚠️ <strong>${APP.esc(errorMsg)}</strong>
          ${!usdbConfigured ? `<div style="margin-top:6px; color:var(--text-secondary);">Crea una cuenta gratis en <a href="https://usdb.animux.de/" target="_blank" rel="noopener" style="color:var(--cyan-400);">usdb.animux.de</a> y pon <code>USDB_USER</code> y <code>USDB_PASSWORD</code> en Render → Environment. Mientras tanto puedes subir cualquier <code>.txt</code> a la derecha.</div>` : ''}
        </div>
      `;
      return;
    }

    if (!usdbResults.length) {
      box.innerHTML = `<div class="empty-state-box" style="padding:12px; font-size:0.8rem;">🔎 Sin resultados en USDB. Prueba con otro artista/título o descarga el <code>.txt</code> en <a href="https://ultrastar-es.org/es/canciones" target="_blank" rel="noopener" style="color:var(--cyan-400);">ultrastar-es.org</a> y súbelo a la derecha.</div>`;
      return;
    }

    box.innerHTML = usdbResults.map((item) => {
      const alreadyImported = customUltraStarSongs.some((c) => c.usdbId === item.songId);
      return `
        <div class="singstar-song-row">
          <div style="min-width:160px; flex:1;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <strong style="font-size:0.86rem;">${APP.esc(item.title)}</strong>
              ${item.language ? `<span class="badge badge-muted" style="font-size:0.64rem; padding:1px 6px;">${APP.esc(item.language)}</span>` : ''}
              ${item.goldenNotes ? `<span class="badge badge-gold" style="font-size:0.64rem; padding:1px 6px;">⭐ Golden</span>` : ''}
            </div>
            <div style="font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">
              ${APP.esc(item.artist)}${item.year ? ` • ${APP.esc(item.year)}` : ''}${item.views ? ` • ${item.views} vistas` : ''}
            </div>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <button type="button" class="btn ${alreadyImported ? 'btn-glass' : 'btn-gold'} btn-xs" data-usdb-import-id="${APP.esc(item.songId)}">
              ${alreadyImported ? '✅ Re-importar' : '➕ Importar'}
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  async function searchUsdbCatalog(rawQuery) {
    const q = String(rawQuery || '').trim();
    const box = document.getElementById('usdb-results-box');
    if (q.length < 2) {
      APP.showToast('🔎', 'Escribe al menos 2 letras (ej. Extremoduro, La Raíz, Desakato...)');
      return;
    }
    if (!IS_HTTP_SERVER) {
      APP.showToast('⚠️', 'Abre la web desde el servidor para buscar en USDB.');
      return;
    }
    if (box) {
      box.innerHTML = `<div class="empty-state-box" style="padding:12px; font-size:0.8rem; color:var(--cyan-400);">⏳ Buscando "${APP.esc(q)}" en USDB (usdb.animux.de)...</div>`;
    }
    try {
      const params = new URLSearchParams({ q, lang: usdbLangFilter, limit: '25' });
      const resp = await fetch(`/api/singstar/usdb/search?${params.toString()}`);
      const data = await resp.json();
      usdbConfigured = Boolean(data.usdbConfigured);
      renderCustomUltraStarList();
      if (!resp.ok || !data.ok) {
        usdbResults = [];
        renderUsdbResults(data.error || 'No se pudo buscar en USDB');
        return;
      }
      usdbResults = Array.isArray(data.results) ? data.results : [];
      renderUsdbResults();
    } catch (_) {
      usdbResults = [];
      renderUsdbResults('Error de conexión con el servidor al buscar en USDB.');
    }
  }

  async function importSongFromUsdb(songId, btnEl) {
    const user = APP.getActiveUser();
    const addedBy = user ? user.name : 'Bisent';
    const prevLabel = btnEl ? btnEl.textContent : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '⏳ Importando...';
    }
    try {
      const resp = await fetch('/api/singstar/usdb/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ songId, fixSpanish: true, addedBy })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        APP.showToast('⚠️', data.error || 'Error importando desde USDB');
        return;
      }
      await fetchCustomUltraStarSongs();
      fetchSingStarSongs();
      renderUsdbResults();
      if (window.NYE_FX) window.NYE_FX.confettiPop();
      APP.showToast('🎤', `¡"${data.song.artist} - ${data.song.title}" importada a tu biblioteca SingStar!`);
    } catch (_) {
      APP.showToast('⚠️', 'Error de red importando la canción desde USDB.');
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = prevLabel || '✅ Re-importar';
      }
    }
  }

  async function saveCustomUltraStarTxt(txt, youtubeUrl, fixSpanish, source = 'txt') {
    const user = APP.getActiveUser();
    const addedBy = user ? user.name : 'Bisent';
    const resp = await fetch('/api/singstar/custom-songs/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ txt, youtubeUrl, fixSpanish, source, addedBy })
    });
    const data = await resp.json();
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'Archivo .txt no válido');
    }
    return data.song;
  }

  /* =========================================================
     PART 2: SHARED REAL-TIME MUSIC PARTY HUB & SPOTIFY SYNC
     ========================================================= */
  let musicPartyState = {
    queue: [],
    currentIndex: 0,
    isPlaying: false,
    spotifyPlaylistUrl: '',
    lastActionBy: null,
    lastActionText: '',
    connectedClients: 0
  };
  let isHostSpeakerMode = false;
  let lanShareUrl = '';
  let musicSearchQuery = '';
  let musicSearchSource = 'auto';
  let musicSearchUsedEngine = '';
  let musicSearchResults = [];
  let musicSearchLoading = false;
  let musicSearchTimer = null;
  let musicSearchSeq = 0;

  // YouTube IFrame Player API for Main PC full-song playback
  let ytApiLoaded = false;
  let ytPlayer = null;
  let ytPlayerReady = false;
  let loadedYtVideoId = null;

  function loadYouTubeIframeAPI() {
    if (ytApiLoaded) return;
    ytApiLoaded = true;
    window.onYouTubeIframeAPIReady = function () {
      const slot = document.getElementById('music-yt-player-slot');
      if (!slot) return;
      slot.innerHTML = '<div id="music-yt-iframe-target"></div>';
      ytPlayer = new window.YT.Player('music-yt-iframe-target', {
        height: '220',
        width: '100%',
        playerVars: {
          autoplay: 1,
          rel: 0,
          modestbranding: 1
        },
        events: {
          onReady: () => {
            ytPlayerReady = true;
            syncHostSpeakerPlayback();
          },
          onStateChange: (ev) => {
            // 0 === ENDED -> auto-skip to next song for everyone (guarded by expectedTrackId)!
            if (ev.data === 0 && isHostSpeakerMode && APP.isAdminBisent() && musicPartyState.queue.length > 1) {
              const cur = musicPartyState.queue[musicPartyState.currentIndex];
              sendMusicControl('next', 'Auto-DJ', { expectedTrackId: cur ? cur.id : '' });
            }
          }
        }
      });
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  }

  function applyMusicAdminPermissions() {
    const isAdmin = Boolean(APP.isAdminBisent && APP.isAdminBisent());
    const controlsWrap = document.getElementById('music-speaker-controls');
    const clearBtn = document.getElementById('btn-music-clear-queue');
    if (controlsWrap) controlsWrap.style.display = isAdmin ? 'flex' : 'none';
    if (clearBtn) clearBtn.style.display = isAdmin ? 'inline-flex' : 'none';
    if (!isAdmin && isHostSpeakerMode) {
      setDeviceSpeakerMode(false, true);
    }
  }

  function setDeviceSpeakerMode(hostMode, silent = false) {
    if (hostMode && (!APP.isAdminBisent || !APP.isAdminBisent())) {
      if (!silent) APP.showToast('🔒', 'Solo Bisent puede activar el Altavoz Principal.');
      return;
    }
    isHostSpeakerMode = Boolean(hostMode);
    const badge = document.getElementById('music-mode-badge');
    const hostBtn = document.getElementById('btn-music-mode-host');
    const remBtn = document.getElementById('btn-music-mode-remote');
    const wrap = document.getElementById('music-host-player-wrap');

    if (badge) {
      badge.className = isHostSpeakerMode ? 'badge badge-gold' : 'badge badge-cyan';
      badge.textContent = isHostSpeakerMode ? '🔊 Altavoz Principal (PC)' : '📱 Mando Remoto';
    }
    if (hostBtn) hostBtn.className = isHostSpeakerMode ? 'btn btn-gold btn-xs' : 'btn btn-glass btn-xs';
    if (remBtn) remBtn.className = !isHostSpeakerMode ? 'btn btn-cyan btn-xs' : 'btn btn-glass btn-xs';
    if (wrap) wrap.style.display = isHostSpeakerMode ? 'block' : 'none';

    if (isHostSpeakerMode) {
      loadYouTubeIframeAPI();
      syncHostSpeakerPlayback();
      if (!silent) APP.showToast('🔊', 'Modo Altavoz Principal activado: este PC reproducirá y obedecerá los mandos de todos los móviles.');
    } else {
      if (ytPlayer && ytPlayerReady) {
        try { ytPlayer.pauseVideo(); } catch (_) {}
      }
      if (!silent) APP.showToast('📱', 'Modo Mando Remoto activado: añade y pasa canciones desde aquí sin sonar en tu dispositivo.');
    }
  }

  function syncHostSpeakerPlayback() {
    if (!isHostSpeakerMode) return;
    const statusLabel = document.getElementById('music-host-track-status');
    const current = musicPartyState.queue[musicPartyState.currentIndex];

    if (!current) {
      if (statusLabel) statusLabel.textContent = 'Esperando canciones en la cola...';
      if (ytPlayer && ytPlayerReady) {
        try { ytPlayer.stopVideo(); } catch (_) {}
      }
      loadedYtVideoId = null;
      return;
    }

    if (!current.youtubeId) {
      if (statusLabel) statusLabel.textContent = '⏳ Resolviendo audio completo...';
      return;
    }

    if (!ytPlayerReady || !ytPlayer) {
      if (statusLabel) statusLabel.textContent = '⏳ Cargando reproductor...';
      return;
    }

    if (loadedYtVideoId !== current.youtubeId) {
      loadedYtVideoId = current.youtubeId;
      if (musicPartyState.isPlaying) {
        ytPlayer.loadVideoById(current.youtubeId);
      } else {
        ytPlayer.cueVideoById(current.youtubeId);
      }
    } else {
      try {
        if (musicPartyState.isPlaying) ytPlayer.playVideo();
        else ytPlayer.pauseVideo();
      } catch (_) {}
    }

    if (statusLabel) {
      statusLabel.textContent = musicPartyState.isPlaying ? '▶️ Sonando en directo' : '⏸️ En pausa';
    }
  }

  function renderMusicParty() {
    const nowBox = document.getElementById('music-now-playing');
    const queueBox = document.getElementById('music-party-queue');
    const countBadge = document.getElementById('music-queue-count');
    const toggleBtn = document.getElementById('btn-music-toggle-play');
    const activityEl = document.getElementById('music-party-activity');
    const statusBadge = document.getElementById('music-party-status');

    const q = musicPartyState.queue || [];
    const current = q[musicPartyState.currentIndex] || null;

    if (countBadge) countBadge.textContent = `${q.length} tema${q.length === 1 ? '' : 's'}`;
    const homeMusicBadge = document.getElementById('home-badge-music');
    if (homeMusicBadge) {
      homeMusicBadge.textContent = q.length > 0 ? `${q.length} en cola` : 'Party DJ';
    }
    if (toggleBtn) toggleBtn.textContent = musicPartyState.isPlaying ? '⏸️ Pausar' : '▶️ Play';

    if (IS_HTTP_SERVER && statusBadge) {
      statusBadge.className = 'badge badge-emerald';
      statusBadge.textContent = `🟢 Party en Vivo • ${musicPartyState.connectedClients || 1} conectado${musicPartyState.connectedClients === 1 ? '' : 's'}`;
    }

    if (activityEl && musicPartyState.lastActionBy && musicPartyState.lastActionText) {
      activityEl.innerHTML = `⚡ Última acción: <strong>${APP.esc(musicPartyState.lastActionBy)}</strong> ${APP.esc(musicPartyState.lastActionText)}`;
    }

    if (nowBox) {
      if (!current) {
        nowBox.innerHTML = `
          <div class="empty-state-box" style="margin:0;">
            🎵 La cola musical compartida está vacía. Busca cualquier canción abajo y añádela para empezar la fiesta.
          </div>
        `;
      } else {
        const spUrl = current.spotifyUrl || APP.buildSpotifySearchUrl(current.title, current.artist);
        nowBox.innerHTML = `
          <div class="music-now-playing-inner">
            ${current.artwork
              ? `<img class="music-now-art" src="${APP.esc(current.artwork)}" alt="${APP.esc(current.title)}" />`
              : `<div class="api-track-art-placeholder" style="width:68px; height:68px; font-size:1.8rem;">🎵</div>`}
            <div style="flex:1; min-width:180px;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span class="badge ${musicPartyState.isPlaying ? 'badge-emerald' : 'badge-gold'}">
                  ${musicPartyState.isPlaying ? '🎶 SONANDO AHORA' : '⏸️ EN PAUSA'}
                </span>
                <span style="font-size:0.74rem; color:var(--text-muted);">
                  Pista ${musicPartyState.currentIndex + 1} de ${q.length}
                </span>
              </div>
              <div style="font-family:var(--font-display); font-size:1.22rem; font-weight:800; margin-top:4px;">
                ${APP.esc(current.title)}
              </div>
              <div style="font-size:0.86rem; color:var(--gold-300);">
                ${APP.esc(current.artist)} • <span style="color:var(--text-secondary);">Añadida por ${APP.esc(current.addedBy)}</span>
              </div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <a class="btn btn-spotify btn-xs" href="${APP.esc(spUrl)}" target="_blank" rel="noopener">💚 Escuchar en Spotify</a>
            </div>
          </div>
        `;
      }
    }

    if (queueBox) {
      if (!q.length) {
        queueBox.innerHTML = '';
      } else {
        queueBox.innerHTML = q.map((t, idx) => {
          const isCur = idx === musicPartyState.currentIndex;
          const spUrl = t.spotifyUrl || APP.buildSpotifySearchUrl(t.title, t.artist);
          return `
            <div class="music-queue-item ${isCur ? 'is-current' : ''}">
              <div style="display:flex; align-items:center; gap:10px; flex:1; min-width:180px;">
                <span class="badge ${isCur ? 'badge-gold' : 'badge-muted'}">${isCur ? '▶️' : `#${idx + 1}`}</span>
                ${t.artwork ? `<img class="karaoke-item-art" src="${APP.esc(t.artwork)}" alt="${APP.esc(t.title)}" loading="lazy" />` : ''}
                <div style="min-width:0;">
                  <div style="font-weight:800; font-size:0.9rem;">${APP.esc(t.title)}</div>
                  <div style="font-size:0.76rem; color:var(--text-secondary);">
                    ${APP.esc(t.artist)} • por <strong>${APP.esc(t.addedBy)}</strong>
                    ${t.youtubeId ? ' • <span style="color:#6ee7b7;">Audio listo</span>' : ' • <span style="color:var(--gold-300);">⏳ preparando...</span>'}
                  </div>
                </div>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                ${!isCur ? `<button type="button" class="btn btn-gold btn-xs" data-music-jump="${idx}">▶️ Poner</button>` : ''}
                <a class="btn btn-spotify btn-xs" href="${APP.esc(spUrl)}" target="_blank" rel="noopener" title="Abrir en Spotify">💚</a>
                <button type="button" class="btn btn-glass btn-xs" data-music-remove="${APP.esc(t.id)}" title="Quitar de la cola">🗑️</button>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    // Sync shared Spotify playlist URL locally ONLY (never push stale full appState back to server!)
    const st = APP.getState();
    if (typeof musicPartyState.spotifyPlaylistUrl === 'string' && musicPartyState.spotifyPlaylistUrl !== st.spotifyUrl) {
      if (musicPartyState.spotifyPlaylistUrl) {
        st.spotifyUrl = musicPartyState.spotifyPlaylistUrl;
        APP.saveState(true);
        APP.renderSpotifyPanel();
      }
    }

    applyMusicAdminPermissions();
    syncHostSpeakerPlayback();
  }

  async function sendMusicControl(action, actorOverride, extra = {}) {
    const user = APP.getActiveUser();
    const actor = actorOverride || (user ? user.name : 'Invitado');

    if (!IS_HTTP_SERVER) {
      // Local fallback when opened from file://
      const len = musicPartyState.queue.length;
      if (action === 'next' && len) { musicPartyState.currentIndex = (musicPartyState.currentIndex + 1) % len; musicPartyState.isPlaying = true; }
      else if (action === 'prev' && len) { musicPartyState.currentIndex = (musicPartyState.currentIndex - 1 + len) % len; musicPartyState.isPlaying = true; }
      else if (action === 'play' && len) musicPartyState.isPlaying = true;
      else if (action === 'pause') musicPartyState.isPlaying = false;
      else if (action === 'jump') { musicPartyState.currentIndex = Number(extra.index || 0); musicPartyState.isPlaying = true; }
      else if (action === 'remove') musicPartyState.queue = musicPartyState.queue.filter((t) => t.id !== extra.id);
      else if (action === 'clear') { musicPartyState.queue = []; musicPartyState.currentIndex = 0; musicPartyState.isPlaying = false; }
      renderMusicParty();
      return;
    }

    try {
      await fetch('/api/music/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, actor, ...extra })
      });
    } catch (_) {
      APP.showToast('⚠️', 'No se pudo sincronizar con el servidor Party.');
    }
  }

  async function addSongToMusicParty(track) {
    const user = APP.getActiveUser();
    const addedBy = user ? user.name : 'Invitado';

    if (!IS_HTTP_SERVER) {
      musicPartyState.queue.push({ ...track, id: 'm-' + Date.now(), addedBy });
      if (musicPartyState.queue.length === 1) {
        musicPartyState.currentIndex = 0;
        musicPartyState.isPlaying = true;
      }
      renderMusicParty();
      APP.showToast('🎵', `"${track.title}" añadida a la cola`);
      return;
    }

    try {
      const resp = await fetch('/api/music/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...track, addedBy })
      });
      if (resp.ok) {
        if (window.NYE_FX) window.NYE_FX.confettiPop();
        APP.showToast('🎵', `"${track.title}" añadida a la cola Party para todos`);
      }
    } catch (_) {
      APP.showToast('⚠️', 'Error al añadir canción a la cola Party.');
    }
  }

  async function searchMusicTracksAPI(rawQuery) {
    const q = (rawQuery || '').trim();
    const seq = ++musicSearchSeq;
    const box = document.getElementById('music-search-results');
    if (!box) return;

    if (q.length < 2) {
      musicSearchResults = [];
      musicSearchLoading = false;
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }

    musicSearchLoading = true;
    box.style.display = 'flex';
    const modeLabel = musicSearchSource === 'youtube' ? 'YouTube' : 'catálogo musical';
    box.innerHTML = `<div style="font-size:0.84rem; color:var(--cyan-400); padding:6px;">⏳ Buscando "${APP.esc(q)}" en ${modeLabel}...</div>`;

    try {
      if (IS_HTTP_SERVER) {
        const params = new URLSearchParams({
          q,
          source: musicSearchSource,
          limit: '10'
        });
        const resp = await fetch(`/api/music/search?${params.toString()}`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (seq !== musicSearchSeq) return;
        musicSearchUsedEngine = data.source || musicSearchSource;
        musicSearchResults = Array.isArray(data.results) ? data.results : [];
      } else {
        const resp = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=8&country=ES`);
        const data = await resp.json();
        if (seq !== musicSearchSeq) return;
        musicSearchUsedEngine = 'itunes';
        musicSearchResults = (data.results || []).map((item) => ({
          title: item.trackName || q,
          artist: item.artistName || 'Artista',
          artwork: item.artworkUrl100 || '',
          previewUrl: item.previewUrl || '',
          duration: APP.formatDurationMs(item.trackTimeMillis)
        }));
      }
      musicSearchLoading = false;
      renderMusicSearchResults();
    } catch (_) {
      if (seq !== musicSearchSeq) return;
      musicSearchResults = [];
      musicSearchLoading = false;
      renderMusicSearchResults();
    }
  }

  function renderMusicSearchResults() {
    const box = document.getElementById('music-search-results');
    if (!box) return;
    if (!musicSearchQuery.trim() || musicSearchQuery.trim().length < 2) {
      box.style.display = 'none';
      return;
    }

    box.style.display = 'flex';
    const engineLabel = musicSearchUsedEngine === 'spotify'
      ? '💚 Resultados de Spotify Oficial'
      : musicSearchUsedEngine === 'youtube'
        ? '▶️ Resultados de YouTube Directo • Audio instantáneo'
        : '⚡ Resultados Top Hits (Catálogo Rápido)';

    let html = `<div style="font-size:0.74rem; font-weight:800; color:var(--gold-300); text-transform:uppercase; letter-spacing:0.06em;">
      ${engineLabel} (${musicSearchResults.length})
    </div>`;

    if (musicSearchResults.length) {
      html += musicSearchResults.map((m, idx) => {
        const spUrl = m.spotifyUrl || APP.buildSpotifySearchUrl(m.title, m.artist);
        const instantTag = m.youtubeId ? ' • <span style="color:#6ee7b7; font-weight:700;">⚡ Instantáneo</span>' : '';
        return `
          <div class="api-track-row">
            <div class="api-track-main">
              ${m.artwork ? `<img class="api-track-art" src="${APP.esc(m.artwork)}" alt="${APP.esc(m.title)}" loading="lazy" />` : `<div class="api-track-art-placeholder">🎵</div>`}
              <div style="min-width:0; flex:1;">
                <a class="api-track-title" href="${APP.esc(spUrl)}" target="_blank" rel="noopener" title="Abrir en Spotify">${APP.esc(m.title)}</a>
                <div class="api-track-sub">${APP.esc(m.artist)}${m.duration ? ` • ${APP.esc(m.duration)}` : ''}${instantTag}</div>
              </div>
            </div>
            <div class="api-track-actions">
              <button type="button" class="btn btn-gold btn-xs" data-music-add-idx="${idx}">+ A la Cola</button>
              <a class="btn btn-spotify btn-xs" href="${APP.esc(spUrl)}" target="_blank" rel="noopener">💚 Spotify</a>
            </div>
          </div>
        `;
      }).join('');
    } else {
      const spUrl = APP.buildSpotifySearchUrl(musicSearchQuery.trim(), '');
      const switchHint = musicSearchSource !== 'youtube'
        ? `<button type="button" class="btn btn-youtube btn-xs" data-music-try-youtube="1">▶️ Probar en YouTube</button>`
        : '';
      html += `
        <div class="api-track-row">
          <span style="font-size:0.84rem; color:var(--text-secondary);">Sin resultados exactos para "${APP.esc(musicSearchQuery.trim())}":</span>
          <div class="api-track-actions">
            ${switchHint}
            <button type="button" class="btn btn-gold btn-xs" data-music-add-manual="${APP.esc(musicSearchQuery.trim())}">+ Añadir manual</button>
            <a class="btn btn-spotify btn-xs" href="${APP.esc(spUrl)}" target="_blank" rel="noopener">💚 Spotify</a>
          </div>
        </div>
      `;
    }

    box.innerHTML = html;
  }

  function connectMusicPartyStream() {
    const statusBadge = document.getElementById('music-party-status');
    const copyBtn = document.getElementById('btn-copy-lan-url');

    if (!IS_HTTP_SERVER) {
      if (statusBadge) {
        statusBadge.className = 'badge badge-muted';
        statusBadge.textContent = '💻 Modo Offline (abre via servidor para sync móvil)';
      }
      renderMusicParty();
      return;
    }

    const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!isLocalHost) {
      lanShareUrl = window.location.origin;
      if (copyBtn) {
        copyBtn.style.display = 'inline-flex';
        copyBtn.textContent = '📋 Copiar enlace de la fiesta';
      }
    } else {
      fetch('/api/server-info')
        .then((r) => r.json())
        .then((info) => {
          if (info && info.webUrl) {
            lanShareUrl = info.webUrl;
            if (copyBtn) {
              copyBtn.style.display = 'inline-flex';
              copyBtn.textContent = `📋 Móviles: ${info.webUrl.replace(/^https?:\/\//, '')}`;
            }
          }
        })
        .catch(() => {});
    }

    let lastSeenMusicActionId = null;

    try {
      const es = new EventSource('/api/music/events');

      // Full music state (initial load + real user actions)
      es.addEventListener('state', (ev) => {
        try {
          const nextState = JSON.parse(ev.data);
          const incomingActionId = Number(nextState.actionId || 0);
          const isInitial = lastSeenMusicActionId === null;
          const isNewRealAction = !isInitial && incomingActionId > lastSeenMusicActionId;
          lastSeenMusicActionId = incomingActionId;

          musicPartyState = { ...musicPartyState, ...nextState };
          renderMusicParty();

          if (isNewRealAction && nextState.lastActionBy && nextState.lastActionText) {
            APP.showToast('🎵', `${nextState.lastActionBy} ${nextState.lastActionText}`);
          }
        } catch (_) {}
      });

      // Background metadata updates (e.g. YouTube videoId resolved) -> silent UI refresh, NO duplicate toast!
      es.addEventListener('meta', (ev) => {
        try {
          const nextState = JSON.parse(ev.data);
          musicPartyState = { ...musicPartyState, ...nextState };
          renderMusicParty();
        } catch (_) {}
      });

      // Client connect/disconnect count updates -> update badge ONLY, ZERO toasts & ZERO playback touch!
      es.addEventListener('clients', (ev) => {
        try {
          const info = JSON.parse(ev.data);
          if (typeof info.connectedClients === 'number') {
            musicPartyState.connectedClients = info.connectedClients;
            if (statusBadge) {
              statusBadge.className = 'badge badge-emerald';
              statusBadge.textContent = `🟢 Party en Vivo • ${info.connectedClients || 1} conectado${info.connectedClients === 1 ? '' : 's'}`;
            }
          }
        } catch (_) {}
      });

      es.onerror = () => {
        if (statusBadge) {
          statusBadge.className = 'badge badge-magenta';
          statusBadge.textContent = '🔴 Reconectando Party...';
        }
      };
    } catch (_) {}
  }

  /* =========================================================
     BIND ALL EVENTS
     ========================================================= */
  function bindEvents() {
    // SingStar language & duet filters
    document.querySelectorAll('[data-singstar-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-singstar-lang]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        singstarLangFilter = btn.dataset.singstarLang;
        fetchSingStarSongs();
      });
    });

    const duetToggle = document.getElementById('btn-singstar-duet-filter');
    if (duetToggle) {
      duetToggle.addEventListener('click', () => {
        singstarDuetOnly = !singstarDuetOnly;
        duetToggle.classList.toggle('active', singstarDuetOnly);
        fetchSingStarSongs();
      });
    }

    const ssInput = document.getElementById('singstar-search-input');
    if (ssInput) {
      ssInput.addEventListener('input', () => {
        singstarQuery = ssInput.value;
        clearTimeout(singstarSearchTimer);
        singstarSearchTimer = setTimeout(fetchSingStarSongs, 180);
      });
    }

    const ssList = document.getElementById('singstar-songs-list');
    if (ssList) {
      ssList.addEventListener('click', (e) => {
        const pickBtn = e.target.closest('[data-pick-duel-song]');
        if (!pickBtn) return;
        selectedDuelSong = {
          id: pickBtn.dataset.pickDuelSong,
          title: pickBtn.dataset.pickDuelTitle,
          artist: pickBtn.dataset.pickDuelArtist
        };
        updateDuelArenaDisplay();
        renderSingStarSongs();
        APP.showToast('🎯', `"${selectedDuelSong.title}" cargada en la Arena de Duelo`);
      });
    }

    const duelP1 = document.getElementById('duel-p1');
    const duelP2 = document.getElementById('duel-p2');
    if (duelP1) duelP1.addEventListener('change', updateDuelArenaDisplay);
    if (duelP2) duelP2.addEventListener('change', updateDuelArenaDisplay);

    const randDuelBtn = document.getElementById('btn-random-duel');
    if (randDuelBtn) randDuelBtn.addEventListener('click', rollRandomDuel);

    const winP1Btn = document.getElementById('btn-duel-win-p1');
    const winP2Btn = document.getElementById('btn-duel-win-p2');
    if (winP1Btn) winP1Btn.addEventListener('click', () => recordDuelWinner(1));
    if (winP2Btn) winP2Btn.addEventListener('click', () => recordDuelWinner(2));

    const pingSsBtn = document.getElementById('btn-ping-singstar');
    if (pingSsBtn) pingSsBtn.addEventListener('click', () => checkSingStarStatus(true));

    // Live Music-Catalog Search for AI UltraSinger (same multi-engine search as Music Party!)
    let aiSsSearchSource = 'auto';
    let aiSsSearchResults = [];
    let aiSsSearchTimer = null;
    let aiSsSearchSeq = 0;

    const aiSsInput = document.getElementById('ai-singstar-search-input');
    const aiSsResultsBox = document.getElementById('ai-singstar-search-results');

    async function launchAiSingStarJob({ youtubeUrl, query, title, artist }, triggerBtn = null) {
      const langEl = document.getElementById('ai-singstar-lang');
      const modeEl = document.getElementById('ai-singstar-mode');
      const user = APP.getActiveUser();
      const origText = triggerBtn ? triggerBtn.textContent : '';
      if (triggerBtn) {
        triggerBtn.disabled = true;
        triggerBtn.textContent = '⏳ Enviando...';
      }
      try {
        const resp = await fetch('/api/singstar/ai-generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            youtubeUrl: youtubeUrl || '',
            query: query || `${artist || ''} ${title || ''}`.trim(),
            title: (title || '').trim(),
            artist: (artist || '').trim(),
            mode: modeEl ? modeEl.value : 'fast',
            language: langEl ? langEl.value : 'Spanish',
            addedBy: user ? user.name : 'Bisent'
          })
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) throw new Error(data.error || 'No se pudo iniciar la IA');
        if (triggerBtn) {
          triggerBtn.textContent = '✅ En cola IA';
        }
        APP.showToast('🤖', `IA UltraSinger procesando "${data.job.title}" (~2–4 min)...`);
        await fetchAiSingStarJobs();
        return true;
      } catch (err) {
        if (triggerBtn) {
          triggerBtn.disabled = false;
          triggerBtn.textContent = origText;
        }
        APP.showToast('⚠️', err.message || 'Error iniciando IA UltraSinger');
        return false;
      }
    }

    function renderAiSingStarSearchResults(queryText, engine = '') {
      if (!aiSsResultsBox) return;
      const q = (queryText || '').trim();
      if (q.length < 2) {
        aiSsResultsBox.style.display = 'none';
        aiSsResultsBox.innerHTML = '';
        return;
      }
      aiSsResultsBox.style.display = 'flex';
      aiSsResultsBox.style.flexDirection = 'column';
      aiSsResultsBox.style.gap = '6px';

      if (!aiSsSearchResults.length) {
        aiSsResultsBox.innerHTML = `
          <div class="empty-state-box" style="padding:12px; font-size:0.8rem;">
            🔎 Sin coincidencias para "${APP.esc(q)}". Prueba cambiar a <b>▶️ YouTube Directo</b> o pega el enlace abajo.
          </div>
        `;
        return;
      }

      const engineTag = engine === 'spotify' ? '💚 Spotify' : engine === 'youtube' ? '▶️ YouTube' : '🎵 Catálogo Rápido';
      aiSsResultsBox.innerHTML =
        `<div style="font-size:0.72rem; font-weight:800; color:var(--gold-300); text-transform:uppercase; letter-spacing:0.05em;">${engineTag} • Pulsa "🤖 Crear SingStar" en cualquier tema (${aiSsSearchResults.length})</div>` +
        aiSsSearchResults.map((m, idx) => {
          const ytLink = m.youtubeId
            ? `https://www.youtube.com/watch?v=${encodeURIComponent(m.youtubeId)}`
            : `https://www.youtube.com/results?search_query=${encodeURIComponent(`${m.artist} ${m.title}`)}`;
          return `
            <div class="api-track-row">
              <div class="api-track-main">
                ${m.artwork ? `<img class="api-track-art" src="${APP.esc(m.artwork)}" alt="${APP.esc(m.title)}" loading="lazy" />` : `<div class="api-track-art-placeholder">🎤</div>`}
                <div style="min-width:0; flex:1;">
                  <div class="api-track-title" style="cursor:default;">${APP.esc(m.title)}</div>
                  <div class="api-track-sub">${APP.esc(m.artist)}${m.duration ? ` • ${APP.esc(m.duration)}` : ''}${m.youtubeId ? ' • <span style="color:#6ee7b7;">YT directo</span>' : ''}</div>
                </div>
              </div>
              <div class="api-track-actions">
                <a class="btn btn-glass btn-xs" href="${APP.esc(ytLink)}" target="_blank" rel="noopener" title="Comprobar vídeo en YouTube">▶️</a>
                <button type="button" class="btn btn-magenta btn-xs" data-ai-ss-pick-idx="${idx}">🤖 Crear SingStar</button>
              </div>
            </div>
          `;
        }).join('');
    }

    async function searchAiSingStarCatalog(rawQuery) {
      const q = (rawQuery || '').trim();
      const seq = ++aiSsSearchSeq;
      if (!aiSsResultsBox) return;
      if (q.length < 2) {
        aiSsSearchResults = [];
        aiSsResultsBox.style.display = 'none';
        aiSsResultsBox.innerHTML = '';
        return;
      }

      aiSsResultsBox.style.display = 'flex';
      aiSsResultsBox.innerHTML = `<div style="font-size:0.82rem; color:var(--cyan-400); padding:6px;">⏳ Buscando "${APP.esc(q)}"...</div>`;

      try {
        const params = new URLSearchParams({ q, source: aiSsSearchSource, limit: '8' });
        const resp = await fetch(`/api/music/search?${params.toString()}`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (seq !== aiSsSearchSeq) return;
        aiSsSearchResults = Array.isArray(data.results) ? data.results : [];
        renderAiSingStarSearchResults(q, data.source || aiSsSearchSource);
      } catch (_) {
        if (seq !== aiSsSearchSeq) return;
        aiSsSearchResults = [];
        renderAiSingStarSearchResults(q, '');
      }
    }

    document.querySelectorAll('[data-ai-ss-source]').forEach((btn) => {
      btn.addEventListener('click', () => {
        aiSsSearchSource = btn.dataset.aiSsSource === 'youtube' ? 'youtube' : 'auto';
        document.querySelectorAll('[data-ai-ss-source]').forEach((b) => {
          const on = b.dataset.aiSsSource === aiSsSearchSource;
          b.className = on
            ? (aiSsSearchSource === 'youtube' ? 'btn btn-youtube btn-xs' : 'btn btn-gold btn-xs')
            : 'btn btn-glass btn-xs';
        });
        if (aiSsInput && aiSsInput.value.trim().length >= 2) {
          searchAiSingStarCatalog(aiSsInput.value);
        }
      });
    });

    if (aiSsInput) {
      aiSsInput.addEventListener('input', () => {
        clearTimeout(aiSsSearchTimer);
        const val = aiSsInput.value.trim();
        if (val.length < 2) {
          searchAiSingStarCatalog('');
          return;
        }
        aiSsSearchTimer = setTimeout(() => searchAiSingStarCatalog(val), 240);
      });
    }

    const aiSsSearchForm = document.getElementById('form-ai-singstar-search');
    if (aiSsSearchForm) {
      aiSsSearchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        clearTimeout(aiSsSearchTimer);
        searchAiSingStarCatalog(aiSsInput ? aiSsInput.value : '');
      });
    }

    document.querySelectorAll('[data-ai-ss-quick]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const q = chip.dataset.aiSsQuick || '';
        if (aiSsInput) aiSsInput.value = q;
        searchAiSingStarCatalog(q);
      });
    });

    if (aiSsResultsBox) {
      aiSsResultsBox.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-ai-ss-pick-idx]');
        if (!btn) return;
        const item = aiSsSearchResults[Number(btn.dataset.aiSsPickIdx)];
        if (!item) return;
        const ytUrl = item.youtubeId ? `https://www.youtube.com/watch?v=${item.youtubeId}` : '';
        launchAiSingStarJob({
          youtubeUrl: ytUrl,
          query: `${item.artist} ${item.title}`,
          title: item.title,
          artist: item.artist
        }, btn);
      });
    }

    const aiJobsListEl = document.getElementById('ai-singstar-jobs-list');
    if (aiJobsListEl) {
      aiJobsListEl.addEventListener('click', async (e) => {
        const cancelBtn = e.target.closest('[data-ai-cancel-job]');
        if (!cancelBtn) return;
        cancelBtn.disabled = true;
        cancelBtn.textContent = 'Cancelando...';
        try {
          await fetch('/api/singstar/ai-jobs/cancel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: cancelBtn.dataset.aiCancelJob })
          });
          await fetchAiSingStarJobs();
        } catch (_) {}
      });
    }

    const aiSingStarForm = document.getElementById('form-ai-singstar');
    if (aiSingStarForm) {
      aiSingStarForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const inputEl = document.getElementById('ai-singstar-input');
        const titleEl = document.getElementById('ai-singstar-title');
        const artistEl = document.getElementById('ai-singstar-artist');
        const submitBtn = document.getElementById('btn-ai-singstar-submit');
        const val = (inputEl?.value || '').trim();
        if (val.length < 3) return;
        const ok = await launchAiSingStarJob({
          youtubeUrl: val,
          query: val,
          title: titleEl?.value || '',
          artist: artistEl?.value || ''
        }, submitBtn);
        if (ok) {
          if (inputEl) inputEl.value = '';
          if (titleEl) titleEl.value = '';
          if (artistEl) artistEl.value = '';
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = '🤖 Generar SingStar';
          }
        }
      });
    }

    // USDB Search & Custom UltraStar .txt Importer events
    document.querySelectorAll('[data-usdb-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        usdbLangFilter = btn.dataset.usdbLang || 'all';
        document.querySelectorAll('[data-usdb-lang]').forEach((b) => {
          b.classList.toggle('active', b.dataset.usdbLang === usdbLangFilter);
        });
        const q = (document.getElementById('usdb-search-input')?.value || '').trim();
        if (q.length >= 2) searchUsdbCatalog(q);
      });
    });

    const usdbForm = document.getElementById('form-usdb-search');
    if (usdbForm) {
      usdbForm.addEventListener('submit', (e) => {
        e.preventDefault();
        searchUsdbCatalog(document.getElementById('usdb-search-input')?.value || '');
      });
    }

    document.querySelectorAll('[data-usdb-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.usdbQuick || '';
        const input = document.getElementById('usdb-search-input');
        if (input) input.value = q;
        searchUsdbCatalog(q);
      });
    });

    const usdbResultsBox = document.getElementById('usdb-results-box');
    if (usdbResultsBox) {
      usdbResultsBox.addEventListener('click', (e) => {
        const impBtn = e.target.closest('[data-usdb-import-id]');
        if (impBtn) {
          importSongFromUsdb(impBtn.dataset.usdbImportId, impBtn);
        }
      });
    }

    const ultraFilesInput = document.getElementById('input-ultrastar-files');
    if (ultraFilesInput) {
      ultraFilesInput.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        const statusEl = document.getElementById('ultrastar-upload-status');
        const fixSpanish = document.getElementById('custom-ultrastar-fix-es')?.checked !== false;
        let okCount = 0;
        let failCount = 0;
        if (statusEl) statusEl.textContent = `⏳ Importando ${files.length} archivo(s)...`;

        for (const f of files) {
          try {
            const buf = await f.arrayBuffer();
            let text = new TextDecoder('utf-8').decode(buf);
            if (text.includes('\uFFFD')) {
              text = new TextDecoder('windows-1252').decode(buf);
            }
            await saveCustomUltraStarTxt(text, '', fixSpanish, 'txt');
            okCount++;
          } catch (_) {
            failCount++;
          }
        }
        e.target.value = '';
        await fetchCustomUltraStarSongs();
        fetchSingStarSongs();
        if (statusEl) {
          statusEl.textContent = `✅ ${okCount} importada(s)${failCount ? ` • ⚠️ ${failCount} con error` : ''}`;
        }
        if (okCount > 0) {
          if (window.NYE_FX) window.NYE_FX.confettiPop();
          APP.showToast('🎤', `¡${okCount} canción(es) UltraStar guardada(s) en la biblioteca!`);
        } else {
          APP.showToast('⚠️', 'Ningún archivo tenía formato UltraStar .txt válido.');
        }
      });
    }

    const customUltraForm = document.getElementById('form-custom-ultrastar');
    if (customUltraForm) {
      customUltraForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const txtEl = document.getElementById('custom-ultrastar-txt');
        const ytEl = document.getElementById('custom-ultrastar-yt');
        const fixEl = document.getElementById('custom-ultrastar-fix-es');
        const saveBtn = document.getElementById('btn-save-custom-ultrastar');
        const rawTxt = (txtEl?.value || '').trim();
        if (!rawTxt) {
          APP.showToast('⚠️', 'Pega el contenido de un archivo .txt UltraStar o súbelo con el botón.');
          return;
        }
        if (saveBtn) {
          saveBtn.disabled = true;
          saveBtn.textContent = '⏳ Guardando...';
        }
        try {
          const saved = await saveCustomUltraStarTxt(rawTxt, ytEl?.value || '', fixEl?.checked !== false, 'txt');
          if (txtEl) txtEl.value = '';
          if (ytEl) ytEl.value = '';
          await fetchCustomUltraStarSongs();
          fetchSingStarSongs();
          if (window.NYE_FX) window.NYE_FX.confettiPop();
          APP.showToast('🎤', `¡"${saved.artist} - ${saved.title}" guardada y lista para AllKaraoke!`);
        } catch (err) {
          APP.showToast('⚠️', err.message || 'No se pudo guardar el archivo .txt');
        } finally {
          if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = '💾 Guardar .txt';
          }
        }
      });
    }

    const customListEl = document.getElementById('custom-ultrastar-list');
    if (customListEl) {
      customListEl.addEventListener('click', async (e) => {
        const pickBtn = e.target.closest('[data-pick-duel-song]');
        if (pickBtn) {
          selectedDuelSong = {
            id: pickBtn.dataset.pickDuelSong,
            title: pickBtn.dataset.pickDuelTitle,
            artist: pickBtn.dataset.pickDuelArtist
          };
          updateDuelArenaDisplay();
          renderSingStarSongs();
          APP.showToast('🎯', `Canción cargada para el duelo: ${selectedDuelSong.title}`);
          return;
        }

        const copyBtn = e.target.closest('[data-custom-copy-convert]');
        if (copyBtn) {
          const song = customUltraStarSongs.find((s) => s.id === copyBtn.dataset.customCopyConvert);
          if (!song) return;
          try {
            await navigator.clipboard.writeText(song.txt);
            APP.showToast('📋', `.txt de "${song.title}" copiado. Pégalo en allkaraoke.party/convert (ya lleva tildes y vídeo YT).`);
          } catch (_) {
            APP.showToast('ℹ️', 'Abriendo AllKaraoke Convert (usa 💾 .txt si tu navegador bloquea el portapapeles).');
          }
          window.open(`${getActiveSingStarBaseUrl()}/convert`, '_blank', 'noopener');
          return;
        }

        const delBtn = e.target.closest('[data-custom-delete]');
        if (delBtn) {
          const id = delBtn.dataset.customDelete;
          try {
            const resp = await fetch('/api/singstar/custom-songs/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id })
            });
            if (resp.ok) {
              await fetchCustomUltraStarSongs();
              fetchSingStarSongs();
              APP.showToast('🗑️', 'Canción custom eliminada de la biblioteca.');
            }
          } catch (_) {}
        }
      });
    }

    const bookmarkletLink = document.getElementById('btn-allkaraoke-bookmarklet');
    if (bookmarkletLink) {
      bookmarkletLink.addEventListener('click', (e) => {
        e.preventDefault();
        APP.showToast('⭐', 'Arrastra este botón a tu barra de favoritos y púlsalo cuando estés dentro de allkaraoke.party');
      });
    }

    const copyBookmarkletBtn = document.getElementById('btn-copy-bookmarklet');
    if (copyBookmarkletBtn) {
      copyBookmarkletBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(buildAllKaraokeSyncBookmarklet());
          APP.showToast('📋', 'Código del favorito copiado: crea un marcador en Chrome/Edge y pégalo como URL.');
        } catch (_) {
          APP.showToast('⚠️', 'No se pudo copiar al portapapeles.');
        }
      });
    }

    const saveSsBtn = document.getElementById('btn-save-singstar-url');
    if (saveSsBtn) {
      saveSsBtn.addEventListener('click', () => {
        const input = document.getElementById('settings-singstar-url');
        const val = (input.value || '').trim().replace(/\/+$/, '');
        if (!val || !/^https?:\/\//i.test(val)) {
          APP.showToast('⚠️', 'Introduce una URL válida (ej. http://localhost:3000)');
          return;
        }
        const st = APP.getState();
        st.singstarServerUrl = val;
        APP.saveState();
        checkSingStarStatus(true);
      });
    }

    // Music Party controls
    const hostBtn = document.getElementById('btn-music-mode-host');
    const remoteBtn = document.getElementById('btn-music-mode-remote');
    if (hostBtn) hostBtn.addEventListener('click', () => setDeviceSpeakerMode(true));
    if (remoteBtn) remoteBtn.addEventListener('click', () => setDeviceSpeakerMode(false));

    const prevBtn = document.getElementById('btn-music-prev');
    const nextBtn = document.getElementById('btn-music-next');
    const toggleBtn = document.getElementById('btn-music-toggle-play');
    const clearBtn = document.getElementById('btn-music-clear-queue');

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        const cur = musicPartyState.queue[musicPartyState.currentIndex];
        sendMusicControl('prev', null, { expectedTrackId: cur ? cur.id : '' });
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const cur = musicPartyState.queue[musicPartyState.currentIndex];
        sendMusicControl('next', null, { expectedTrackId: cur ? cur.id : '' });
      });
    }
    if (toggleBtn) toggleBtn.addEventListener('click', () => sendMusicControl(musicPartyState.isPlaying ? 'pause' : 'play'));
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (!APP.isAdminBisent || !APP.isAdminBisent()) return;
        if (!window.confirm('¿Seguro que quieres vaciar toda la cola musical compartida?')) return;
        sendMusicControl('clear');
      });
    }

    const copyLanBtn = document.getElementById('btn-copy-lan-url');
    if (copyLanBtn) {
      copyLanBtn.addEventListener('click', () => {
        if (!lanShareUrl) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(lanShareUrl).then(() => {
            APP.showToast('📋', `Enlace copiado (${lanShareUrl}) — pásalo por WhatsApp para que entren desde el móvil`);
          }).catch(() => APP.showToast('ℹ️', `Abre en los móviles: ${lanShareUrl}`));
        } else {
          APP.showToast('ℹ️', `Abre en los móviles: ${lanShareUrl}`);
        }
      });
    }

    // Music DJ Mode Switcher (Manual Search vs AI Mega Playlist)
    let selectedAiCount = 10;
    const aiGenBtn = document.getElementById('btn-ai-generate');
    const aiPromptInput = document.getElementById('ai-playlist-prompt');
    const aiShuffleCheck = document.getElementById('ai-playlist-shuffle');
    const aiResultBox = document.getElementById('ai-dj-result-box');

    document.querySelectorAll('[data-music-dj-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const target = tabBtn.dataset.musicDjTab;
        document.querySelectorAll('[data-music-dj-tab]').forEach((b) => {
          const on = b.dataset.musicDjTab === target;
          b.className = on
            ? (target === 'ai' ? 'btn btn-magenta btn-xs active' : 'btn btn-gold btn-xs active')
            : 'btn btn-glass btn-xs';
        });
        const searchTab = document.getElementById('music-tab-search');
        const aiTab = document.getElementById('music-tab-ai');
        if (searchTab) searchTab.style.display = target === 'search' ? 'block' : 'none';
        if (aiTab) aiTab.style.display = target === 'ai' ? 'block' : 'none';
      });
    });

    document.querySelectorAll('[data-ai-count]').forEach((cntBtn) => {
      cntBtn.addEventListener('click', () => {
        selectedAiCount = Number(cntBtn.dataset.aiCount) || 10;
        document.querySelectorAll('[data-ai-count]').forEach((b) => {
          b.className = Number(b.dataset.aiCount) === selectedAiCount ? 'btn btn-gold btn-xs' : 'btn btn-glass btn-xs';
        });
        if (aiGenBtn && !aiGenBtn.disabled) {
          aiGenBtn.textContent = `✨ Generar ${selectedAiCount} temazos y añadir a la cola`;
        }
      });
    });

    document.querySelectorAll('[data-ai-preset]').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (aiPromptInput) {
          aiPromptInput.value = chip.dataset.aiPreset || '';
          aiPromptInput.focus();
        }
      });
    });

    const aiForm = document.getElementById('form-ai-playlist');
    if (aiForm) {
      aiForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const prompt = aiPromptInput ? aiPromptInput.value.trim() : '';
        if (prompt.length < 3) {
          APP.showToast('⚠️', 'Escribe qué tipo de música o artistas quieres.');
          return;
        }
        if (!IS_HTTP_SERVER) {
          APP.showToast('⚠️', 'La IA DJ necesita el servidor activo (Render o INICIAR_NOCHEVIEJA.bat).');
          return;
        }

        const user = APP.getActiveUser();
        const actor = user ? user.name : 'Invitado';

        if (aiGenBtn) {
          aiGenBtn.disabled = true;
          aiGenBtn.textContent = `⏳ Generando ${selectedAiCount} temazos...`;
        }
        if (aiResultBox) {
          aiResultBox.style.display = 'block';
          aiResultBox.innerHTML = `<span>🤖 <strong>IA DJ pensando...</strong> seleccionando ${selectedAiCount} temazos a medida y añadiéndolos a la cola compartida...</span>`;
        }

        try {
          const resp = await fetch('/api/music/ai-playlist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt,
              count: selectedAiCount,
              shuffle: Boolean(aiShuffleCheck && aiShuffleCheck.checked),
              actor
            })
          });
          const data = await resp.json();
          if (!resp.ok || !data.ok) {
            throw new Error(data.error || 'No se pudo generar la playlist');
          }

          if (window.NYE_FX) window.NYE_FX.confettiPop();
          const summaryParts = Array.isArray(data.breakdown) && data.breakdown.length
            ? data.breakdown.join(' • ')
            : `${data.addedCount} canciones`;
          if (aiResultBox) {
            aiResultBox.style.display = 'block';
            aiResultBox.innerHTML = `
              <div style="font-weight:800; color:#6ee7b7; margin-bottom:4px;">
                ✅ ¡${data.addedCount} temazos añadidos a la cola compartida!
              </div>
              <div style="font-size:0.78rem; color:var(--text-secondary);">
                ${APP.esc(summaryParts)}
              </div>
            `;
          }
          APP.showToast('🤖', `¡IA DJ añadió ${data.addedCount} temazos a la cola Party!`);
        } catch (err) {
          if (aiResultBox) {
            aiResultBox.style.display = 'block';
            aiResultBox.innerHTML = `<span style="color:#ff8cbe;">⚠️ ${APP.esc(err.message || 'Error generando la playlist')}</span>`;
          }
          APP.showToast('⚠️', err.message || 'Error generando playlist');
        } finally {
          if (aiGenBtn) {
            aiGenBtn.disabled = false;
            aiGenBtn.textContent = `✨ Generar ${selectedAiCount} temazos y añadir a la cola`;
          }
        }
      });
    }

    // Music Party Search
    const mSearchInput = document.getElementById('music-search-input');
    const mSearchForm = document.getElementById('form-music-search');
    const setMusicSearchSource = (nextSource) => {
      musicSearchSource = nextSource === 'youtube' ? 'youtube' : 'auto';
      document.querySelectorAll('[data-music-search-source]').forEach((btn) => {
        const isActive = btn.dataset.musicSearchSource === musicSearchSource;
        btn.className = isActive
          ? (musicSearchSource === 'youtube' ? 'btn btn-youtube btn-xs' : 'btn btn-gold btn-xs')
          : 'btn btn-glass btn-xs';
      });
      if (mSearchInput && mSearchInput.value.trim().length >= 2) {
        musicSearchQuery = mSearchInput.value;
        searchMusicTracksAPI(musicSearchQuery);
      }
    };

    document.querySelectorAll('[data-music-search-source]').forEach((btn) => {
      btn.addEventListener('click', () => setMusicSearchSource(btn.dataset.musicSearchSource));
    });

    if (mSearchInput) {
      mSearchInput.addEventListener('input', () => {
        musicSearchQuery = mSearchInput.value;
        clearTimeout(musicSearchTimer);
        if (musicSearchQuery.trim().length < 2) {
          searchMusicTracksAPI('');
          return;
        }
        musicSearchTimer = setTimeout(() => searchMusicTracksAPI(musicSearchQuery), 220);
      });
    }
    if (mSearchForm) {
      mSearchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        musicSearchQuery = mSearchInput.value;
        searchMusicTracksAPI(musicSearchQuery);
      });
    }

    const mResultsBox = document.getElementById('music-search-results');
    if (mResultsBox) {
      mResultsBox.addEventListener('click', (e) => {
        const tryYtBtn = e.target.closest('[data-music-try-youtube]');
        if (tryYtBtn) {
          setMusicSearchSource('youtube');
          return;
        }
        const addIdxBtn = e.target.closest('[data-music-add-idx]');
        if (addIdxBtn) {
          const item = musicSearchResults[Number(addIdxBtn.dataset.musicAddIdx)];
          if (item) {
            addSongToMusicParty(item);
            musicSearchQuery = '';
            mSearchInput.value = '';
            mResultsBox.style.display = 'none';
          }
          return;
        }
        const manualBtn = e.target.closest('[data-music-add-manual]');
        if (manualBtn) {
          addSongToMusicParty({ title: manualBtn.dataset.musicAddManual, artist: 'Temazo Fiesta' });
          musicSearchQuery = '';
          mSearchInput.value = '';
          mResultsBox.style.display = 'none';
        }
      });
    }

    const mQueueBox = document.getElementById('music-party-queue');
    if (mQueueBox) {
      mQueueBox.addEventListener('click', (e) => {
        const jumpBtn = e.target.closest('[data-music-jump]');
        if (jumpBtn) {
          sendMusicControl('jump', null, { index: Number(jumpBtn.dataset.musicJump) });
          return;
        }
        const remBtn = e.target.closest('[data-music-remove]');
        if (remBtn) {
          sendMusicControl('remove', null, { id: remBtn.dataset.musicRemove });
        }
      });
    }

    // Also sync Spotify playlist saves to the Party server!
    const spotifyForm = document.getElementById('form-spotify-link');
    if (spotifyForm) {
      spotifyForm.addEventListener('submit', () => {
        setTimeout(() => {
          const st = APP.getState();
          sendMusicControl('set_spotify', null, { url: st.spotifyUrl || '' });
        }, 60);
      });
    }
    const spContainer = document.getElementById('spotify-embed-container');
    if (spContainer) {
      spContainer.addEventListener('click', (e) => {
        if (e.target.closest('#btn-clear-spotify')) {
          sendMusicControl('set_spotify', null, { url: '' });
        }
      });
    }
  }

  window.NYE_MUSIC_SINGSTAR = {
    onUserChanged: () => {
      applyMusicAdminPermissions();
    },
    onStateReset: () => {
      selectedDuelSong = null;
      updateDuelArenaDisplay();
      renderDuelHistory();
      if (IS_HTTP_SERVER) sendMusicControl('clear', 'Bisent', { silent: true });
    }
  };

  // Boot
  bindEvents();
  applyMusicAdminPermissions();
  updateDuelArenaDisplay();
  renderDuelHistory();
  checkSingStarStatus(false);
  fetchSingStarSongs();
  fetchCustomUltraStarSongs();
  fetchAiSingStarJobs();
  updateBookmarkletButton();
  connectMusicPartyStream();
})();
