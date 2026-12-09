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
  let singstarLangFilter = 'Spanish';
  let singstarDuetOnly = false;
  let singstarQuery = '';
  let singstarSearchTimer = null;
  let singstarSongs = [];
  let selectedDuelSong = null;

  function getConfiguredSingStarUrl() {
    const st = APP.getState();
    return (st.singstarServerUrl || 'http://localhost:3000').trim().replace(/\/+$/, '') || 'http://localhost:3000';
  }

  function getActiveSingStarBaseUrl() {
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
    const setupBtn = document.getElementById('btn-open-singstar-setup');
    const settingsInput = document.getElementById('settings-singstar-url');
    const launchDuelBtn = document.getElementById('btn-launch-duel-singstar');

    if (gameBtn) gameBtn.href = `${base}/game`;
    if (micBtn) micBtn.href = `${base}/remote-mic`;
    if (setupBtn) setupBtn.href = `${base}/quick-setup`;
    if (settingsInput) settingsInput.value = getConfiguredSingStarUrl();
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
          statusEl.textContent = `🟢 Local Activo (${shortHost})`;
        }
        if (hintEl) {
          hintEl.innerHTML = 'Servidor <strong>AllKaraoke SingStar Local</strong> conectado. Barras de afinación en tiempo real, modo duelo 1v1 y <strong>móviles como micrófonos inalámbricos</strong>.';
        }
        if (showToastMsg) APP.showToast('🟢', `SingStar Local activo en ${shortHost}`);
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
          hintEl.innerHTML = 'Usando <strong>allkaraoke.party</strong> online (o arranca <code>INICIAR_SINGSTAR.bat</code> para correrlo 100 % en tu servidor local). ¡Las 8.374 canciones y móviles-micro funcionan igual!';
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
  connectMusicPartyStream();
})();
