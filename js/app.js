/* =========================================================
   NOCHEVIEJA 2026 → 2027 • MAIN APPLICATION LOGIC (v4.0)
   ========================================================= */

(function () {
  const STORAGE_KEY = 'nye_2026_operacion_paella_v4';
  const LEGACY_KEYS = ['nye_2026_operacion_paella_v3', 'nye_2026_operacion_paella_v2'];
  const USER_CACHE_KEY = 'nye_2026_current_user_v2';
  const REMOVED_GUEST_IDS = new Set(['keka', 'husband']);
  const IS_HTTP_SERVER = window.location.protocol === 'http:' || window.location.protocol === 'https:';
  const CLIENT_ID = 'cli-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);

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

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeState(parsed, isLegacy) {
    if (!parsed || !Array.isArray(parsed.guests) || !Array.isArray(parsed.schedule)) return null;
    const prevVersion = parsed.version || '2.0';
    parsed.version = '5.1';
    if (typeof parsed.spotifyUrl !== 'string') parsed.spotifyUrl = '';
    if (typeof parsed.karaokeServerUrl !== 'string' || !parsed.karaokeServerUrl.trim()) {
      parsed.karaokeServerUrl = 'http://localhost:5555';
    }
    if (typeof parsed.singstarServerUrl !== 'string' || !parsed.singstarServerUrl.trim()) {
      parsed.singstarServerUrl = 'http://localhost:3000';
    }
    if (!Array.isArray(parsed.duelHistory)) parsed.duelHistory = [];
    if (!Array.isArray(parsed.tapas)) parsed.tapas = [];
    parsed.tapas = parsed.tapas.filter((t) => t && t.guestId && !REMOVED_GUEST_IDS.has(t.guestId));
    if (typeof parsed.isBlankMode !== 'boolean') parsed.isBlankMode = false;

    // Remove Keka & Keka's Husband from any cached/imported state
    parsed.guests = parsed.guests.filter((g) => !REMOVED_GUEST_IDS.has(g && g.id));
    if (Array.isArray(parsed.cocktails)) {
      parsed.cocktails = parsed.cocktails.filter((c) => !REMOVED_GUEST_IDS.has(c && c.guestId));
    }
    if (Array.isArray(parsed.pendingDrinks)) {
      parsed.pendingDrinks = parsed.pendingDrinks.filter(
        (d) => !REMOVED_GUEST_IDS.has(d && d.toGuestId) && !REMOVED_GUEST_IDS.has(d && d.fromGuestId)
      );
    }
    if (Array.isArray(parsed.karaoke)) {
      parsed.karaoke.forEach((k) => {
        if (!k || typeof k.singer !== 'string') return;
        if (/keka|husband/i.test(k.singer)) {
          k.singer = k.singer
            .replace(/Lucía Fagoaga\s*&\s*La China Keka/i, 'Lucía Fagoaga & Esther')
            .replace(/Cristian\s*&\s*Keka's Husband/i, 'Cristian & Josito')
            .replace(/La China Keka|Keka's Husband/gi, 'Todos');
        }
        if (/Los 10 a coro/i.test(k.singer)) k.singer = 'Los 8 a coro';
      });
    }
    if (Array.isArray(parsed.karaokeTwists)) {
      parsed.karaokeTwists = parsed.karaokeTwists.map((t) =>
        typeof t === 'string' && /keka|husband/i.test(t)
          ? '🥚 Dedicándosela a la calva brillante de Marcos'
          : t
      );
    }
    if (Array.isArray(parsed.rouletteChallenges)) {
      parsed.rouletteChallenges = parsed.rouletteChallenges.map((t) =>
        typeof t === 'string' && /keka|husband/i.test(t)
          ? '🥘 Tributo a Koki: imita al chef removiendo la paella 10s o bebes tú'
          : t
      );
    }
    if (Array.isArray(parsed.schedule)) {
      parsed.schedule.forEach((p) => {
        if (p && p.host === 'Los 10 Bartenders') p.host = 'Los 8 Bartenders';
      });
    }
    delete parsed.husbandUnlocked;

    // Rename Vicen -> Bisent in cached profiles automatically
    parsed.guests.forEach((g) => {
      if (g.id === 'vicen' && g.name === 'Vicen Sargues') {
        g.name = 'Bisent Sargues';
      }
    });

    // Migrate old schedule hours/items to v5.1 (incl. Magic MTG & Momento Tapitas) while preserving completion status & custom plans
    const needsScheduleMigration =
      isLegacy ||
      prevVersion !== '5.1' ||
      !parsed.schedule.some((p) => p && p.id === 'plan-mtg') ||
      !parsed.schedule.some((p) => p && p.id === 'plan-tapas');

    if (needsScheduleMigration) {
      const statusMap = {};
      parsed.schedule.forEach((p) => { if (p && p.id) statusMap[p.id] = p; });
      const customPlans = parsed.schedule.filter((p) => p && p.custom);
      parsed.schedule = clone(window.NYE_DEFAULT_DATA.schedule).map((defPlan) => {
        const prev = statusMap[defPlan.id];
        if (!prev) return defPlan;
        return {
          ...defPlan,
          status: prev.status || 'pending',
          winnerId: prev.winnerId || null,
          runnerUpId: prev.runnerUpId || null,
          pointsAwarded: Boolean(prev.pointsAwarded)
        };
      }).concat(customPlans);
    }
    return parsed;
  }

  function loadState() {
    try {
      const currentRaw = localStorage.getItem(STORAGE_KEY);
      if (currentRaw) {
        const parsed = normalizeState(JSON.parse(currentRaw), false);
        if (parsed) return parsed;
      }
      for (const key of LEGACY_KEYS) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = normalizeState(JSON.parse(raw), true);
          if (parsed) return parsed;
        }
      }
    } catch (_) {}
    return clone(window.NYE_DEFAULT_DATA);
  }

  function loadCurrentUserId() {
    try {
      const saved = localStorage.getItem(USER_CACHE_KEY) || null;
      if (saved && REMOVED_GUEST_IDS.has(saved)) {
        localStorage.removeItem(USER_CACHE_KEY);
        return null;
      }
      return saved;
    } catch (_) {
      return null;
    }
  }

  let state = loadState();
  let currentUserId = loadCurrentUserId();
  let countdownTarget = 'paella';
  let timelineFilter = 'all';
  let karaokeVolFilter = 'all';
  let karaokeSearchQuery = '';
  let apiSearchResults = [];
  let apiSearchLoading = false;
  let apiSearchError = null;
  let apiSearchSource = 'api';
  let searchDebounceTimer = null;
  let searchRequestSeq = 0;
  let previewAudio = null;
  let currentPreviewUrl = null;
  let selectedDrinkId = state.drinkShop[0].id;
  let activeVipGuestId = currentUserId || 'vicen';
  let lastKaraokeSpin = null;
  let karaokeLocalOnline = false;

  function getKaraokeBaseUrl() {
    const raw = (state.karaokeServerUrl || 'http://localhost:5555').trim().replace(/\/+$/, '') || 'http://localhost:5555';
    // If opened from another phone on the same Wi-Fi (LAN IP), rewrite localhost -> LAN host
    if (IS_HTTP_SERVER && isLocalOrLanHost(window.location.hostname) && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1' && isLoopbackUrl(raw)) {
      return raw.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)/i, `$1${window.location.hostname}`);
    }
    return raw;
  }

  function buildLocalKaraokeUrl(song, artist) {
    const term = `${song || ''} ${artist && artist !== 'Temazo Libre' ? artist : ''}`.trim();
    return `${getKaraokeBaseUrl()}/search?search_string=${encodeURIComponent(term)}`;
  }

  function buildActiveKaraokeUrl(song, artist) {
    return karaokeLocalOnline ? buildLocalKaraokeUrl(song, artist) : buildYouTubeKaraokeUrl(song, artist);
  }

  function buildYouTubeKaraokeUrl(song, artist) {
    const term = `${song || ''} ${artist && artist !== 'Temazo Libre' ? artist : ''} karaoke`.trim();
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(term)}`;
  }

  function buildSpotifySearchUrl(song, artist) {
    const term = `${song || ''} ${artist && artist !== 'Temazo Libre' ? artist : ''}`.trim();
    return `https://open.spotify.com/search/${encodeURIComponent(term)}`;
  }

  function parseSpotifyEmbedUrl(rawUrl) {
    if (!rawUrl) return null;
    const match = String(rawUrl).trim().match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track|artist|episode|show)\/([a-zA-Z0-9]+)/i);
    if (!match) return null;
    return `https://open.spotify.com/embed/${match[1].toLowerCase()}/${match[2]}?utm_source=generator&theme=0`;
  }

  function formatDurationMs(ms) {
    if (!ms || Number.isNaN(Number(ms))) return '';
    const totalSec = Math.floor(Number(ms) / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min}:${String(sec).padStart(2, '0')}`;
  }

  function stopAudioPreview() {
    if (previewAudio) {
      try {
        previewAudio.pause();
        previewAudio.currentTime = 0;
      } catch (_) {}
    }
    currentPreviewUrl = null;
  }

  function toggleAudioPreview(url) {
    if (!url) return;
    if (currentPreviewUrl === url && previewAudio && !previewAudio.paused) {
      stopAudioPreview();
      renderKaraoke();
      return;
    }
    stopAudioPreview();
    previewAudio = new Audio(url);
    currentPreviewUrl = url;
    previewAudio.play().catch(() => {
      stopAudioPreview();
      showToast('🔇', 'No se pudo reproducir el preview de audio.');
      renderKaraoke();
    });
    previewAudio.addEventListener('ended', () => {
      currentPreviewUrl = null;
      renderKaraoke();
    });
    renderKaraoke();
  }

  let lastSyncedRevision = 0;
  let hasInitialServerSync = !IS_HTTP_SERVER;

  function saveState(skipServerPush = false, forceReset = false) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}

    if (!skipServerPush && IS_HTTP_SERVER && (hasInitialServerSync || forceReset)) {
      fetch('/api/app/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state,
          clientId: CLIENT_ID,
          baseRevision: lastSyncedRevision,
          forceReset: Boolean(forceReset)
        })
      })
        .then((r) => r.json())
        .then((d) => {
          if (d && d.revision) lastSyncedRevision = d.revision;
        })
        .catch(() => {});
    }
  }

  function applyRemoteState(remoteRaw, revision, originClientId) {
    if (!remoteRaw) return;
    if (originClientId && originClientId === CLIENT_ID) return;
    if (revision && revision <= lastSyncedRevision) return;
    lastSyncedRevision = revision || Date.now();
    hasInitialServerSync = true;

    const prevMyPendingIds = new Set(
      currentUserId ? getPendingDrinksFor(currentUserId).map((d) => d.id) : []
    );

    const normalized = normalizeState(clone(remoteRaw), false);
    if (!normalized) return;

    state = normalized;
    if (currentUserId && !state.guests.some((g) => g.id === currentUserId)) {
      currentUserId = null;
      try { localStorage.removeItem(USER_CACHE_KEY); } catch (_) {}
    }
    saveState(true);
    renderAll();

    // Check if current user just received a BRAND NEW drink from another phone!
    if (currentUserId && originClientId !== 'server-init') {
      const nowPending = getPendingDrinksFor(currentUserId);
      const brandNew = nowPending.find((d) => !prevMyPendingIds.has(d.id));
      if (brandNew) {
        const sender = getGuestById(brandNew.fromGuestId);
        if (window.NYE_FX) window.NYE_FX.confettiPop();
        showToast('🚨', `¡${sender.name} te acaba de mandar "${brandNew.drinkName}"!`);
        openPendingDrinksPopup(currentUserId, true);
      }
    }
  }

  function connectSharedAppSync() {
    if (!IS_HTTP_SERVER) return;
    try {
      const es = new EventSource('/api/app/events');
      es.addEventListener('app', (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload && payload.state) {
            applyRemoteState(payload.state, payload.revision, payload.originClientId);
          } else if (payload && payload.state === null) {
            // Server has no shared state yet -> seed server ONCE with current state
            hasInitialServerSync = true;
            saveState(false, false);
          }
        } catch (_) {}
      });
    } catch (_) {}
  }

  function saveCurrentUser(guestId) {
    currentUserId = guestId;
    activeVipGuestId = guestId;
    try {
      localStorage.setItem(USER_CACHE_KEY, guestId);
    } catch (_) {}
  }

  function showToast(icon, message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span style="font-size:1.15rem;">${icon}</span><span>${esc(message)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
    if (id === 'modal-campanadas') stopCampanadas();
  }

  function getGuestById(id) {
    return state.guests.find((g) => g.id === id) || state.guests[0];
  }

  function getActiveUser() {
    return currentUserId ? getGuestById(currentUserId) : null;
  }

  function getCocktailByGuest(guestId) {
    return state.cocktails.find((c) => c.guestId === guestId);
  }

  function getTapaByGuest(guestId) {
    if (!Array.isArray(state.tapas)) state.tapas = [];
    return state.tapas.find((t) => t && t.guestId === guestId) || null;
  }

  function compressTapaImage(file, maxDim = 1200, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
      reader.onload = () => {
        const rawDataUrl = reader.result;
        const img = new Image();
        img.onerror = () => resolve(rawDataUrl);
        img.onload = () => {
          try {
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (!w || !h) {
              resolve(rawDataUrl);
              return;
            }
            if (w > maxDim || h > maxDim) {
              const scale = Math.min(maxDim / w, maxDim / h);
              w = Math.round(w * scale);
              h = Math.round(h * scale);
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch (_) {
            resolve(rawDataUrl);
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function getPendingDrinksFor(guestId) {
    return state.pendingDrinks.filter((d) => d.toGuestId === guestId && d.status === 'pending');
  }

  function getShortName(fullName) {
    if (!fullName) return '';
    return fullName.split(' ')[0];
  }

  function getCocktailMetrics(c) {
    if (!c.votes || !c.votes.length) {
      return { avg: 0, sabor: 0, estetica: 0, originalidad: 0, peligro: 0, count: 0 };
    }
    const count = c.votes.length;
    let sabor = 0, estetica = 0, originalidad = 0, peligro = 0;
    for (const v of c.votes) {
      sabor += Number(v.sabor || 0);
      estetica += Number(v.estetica || 0);
      originalidad += Number(v.originalidad || 0);
      peligro += Number(v.peligro || 0);
    }
    sabor /= count;
    estetica /= count;
    originalidad /= count;
    peligro /= count;
    const avg = (sabor * 0.42 + estetica * 0.25 + originalidad * 0.23 + peligro * 0.10);
    return {
      avg: Number(avg.toFixed(2)),
      sabor: Number(sabor.toFixed(1)),
      estetica: Number(estetica.toFixed(1)),
      originalidad: Number(originalidad.toFixed(1)),
      peligro: Number(peligro.toFixed(1)),
      count
    };
  }

  function isAdminBisent() {
    return currentUserId === 'vicen';
  }

  /* =========================================================
     0. SPA VIEW ROUTING & ACTIVE USER SESSION
     ========================================================= */
  const VALID_VIEWS = ['inicio', 'cronograma', 'invitados', 'tragos', 'cocteles', 'actividades', 'musica', 'fotos'];
  let activeViewId = 'inicio';

  function navigateToView(viewId, updateHash = true) {
    const target = VALID_VIEWS.includes(viewId) ? viewId : 'inicio';
    activeViewId = target;

    document.querySelectorAll('.app-view').forEach((sec) => {
      sec.classList.toggle('active-view', sec.id === target);
    });

    document.querySelectorAll('[data-nav-view]').forEach((el) => {
      if (el.classList.contains('nav-link') || el.classList.contains('mobile-tab-btn')) {
        el.classList.toggle('active', el.dataset.navView === target);
      }
    });

    if (updateHash && window.location.hash !== '#' + target) {
      try {
        history.pushState(null, '', '#' + target);
      } catch (_) {
        window.location.hash = target;
      }
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderHomeBadges() {
    const totalPending = state.pendingDrinks.filter((d) => d.status === 'pending').length;
    const drinkB = document.getElementById('home-badge-drinks');
    if (drinkB) {
      drinkB.textContent = totalPending > 0 ? `🍻 ${totalPending} TRG` : '0 TRG';
      drinkB.className = totalPending > 0 ? 'badge badge-magenta' : 'badge badge-muted';
    }
  }

  function renderNavUser() {
    const user = getActiveUser();
    const emojiEl = document.getElementById('nav-user-emoji');
    const nameEl = document.getElementById('nav-user-name');
    const ptsEl = document.getElementById('nav-user-pts');
    const badgeEl = document.getElementById('nav-pending-badge');
    const mobileBadgeEl = document.getElementById('mobile-nav-pending-badge');
    const resetZeroBtn = document.getElementById('btn-quick-reset-blank');
    const settingsBtn = document.getElementById('btn-open-settings');

    // Admin-only controls: visible ONLY to Bisent (id === 'vicen')
    const showAdmin = isAdminBisent();
    if (resetZeroBtn) resetZeroBtn.style.display = showAdmin ? 'inline-flex' : 'none';
    if (settingsBtn) settingsBtn.style.display = showAdmin ? 'inline-flex' : 'none';
    if (window.NYE_MUSIC_SINGSTAR && window.NYE_MUSIC_SINGSTAR.onUserChanged) {
      window.NYE_MUSIC_SINGSTAR.onUserChanged();
    }

    if (!user) {
      emojiEl.textContent = '👤';
      nameEl.textContent = 'Elegir';
      ptsEl.textContent = 'Entrar';
      badgeEl.style.display = 'none';
      if (mobileBadgeEl) mobileBadgeEl.style.display = 'none';
      return;
    }

    const pending = getPendingDrinksFor(user.id);
    emojiEl.textContent = user.emoji;
    nameEl.textContent = getShortName(user.name);
    ptsEl.textContent = `${user.points || 0} pts`;

    badgeEl.style.display = 'inline-flex';
    badgeEl.textContent = `🍻 ${pending.length} TRG`;
    badgeEl.title = `${pending.length} trago${pending.length === 1 ? '' : 's'} pendiente${pending.length === 1 ? '' : 's'}`;
    badgeEl.classList.toggle('is-zero', pending.length === 0);

    if (pending.length > 0) {
      if (mobileBadgeEl) {
        mobileBadgeEl.style.display = 'grid';
        mobileBadgeEl.textContent = String(pending.length);
      }
    } else {
      if (mobileBadgeEl) mobileBadgeEl.style.display = 'none';
    }
  }

  function renderUserPicker() {
    const grid = document.getElementById('user-picker-grid');
    if (!grid) return;

    grid.innerHTML = state.guests.map((g) => {
      const pendingCount = getPendingDrinksFor(g.id).length;
      const isCurrent = g.id === currentUserId;
      return `
        <button type="button" class="user-picker-card ${isCurrent ? 'active-user' : ''}" data-select-user="${esc(g.id)}">
          <div class="user-picker-emoji" style="background:${g.color};">${esc(g.emoji)}</div>
          <div style="min-width:0; flex:1;">
            <div style="font-weight:800; font-size:0.94rem; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span>${esc(g.name)}</span>
              ${isCurrent ? '<span class="badge badge-emerald" style="font-size:0.65rem; padding:2px 6px;">Tú</span>' : ''}
            </div>
            <div style="font-size:0.74rem; color:var(--gold-300); margin-top:2px;">
              ⭐ ${g.points || 0} pts
              ${pendingCount > 0 ? ` • <span style="color:#ff8cbe; font-weight:800;">🍻 ${pendingCount} pendiente${pendingCount === 1 ? '' : 's'}</span>` : ''}
            </div>
          </div>
        </button>
      `;
    }).join('');
  }

  function openPendingDrinksPopup(guestId, forceOpen = false) {
    const g = getGuestById(guestId);
    const pending = getPendingDrinksFor(g.id);
    if (!pending.length && !forceOpen) return;

    const titleEl = document.getElementById('pending-drinks-modal-title');
    const subEl = document.getElementById('pending-drinks-modal-sub');
    const listEl = document.getElementById('my-pending-drinks-list');

    if (pending.length > 0) {
      titleEl.textContent = `🚨 ¡${g.name}, tienes ${pending.length} trago${pending.length === 1 ? '' : 's'} pendiente${pending.length === 1 ? '' : 's'}!`;
      subEl.textContent = 'Tus amigos se han gastado sus puntos ganados con sudor para que bebas ahora mismo. Pulsa "¡Bebido!" cuando cumplas cada uno.';
      listEl.innerHTML = pending.map((d) => {
        const sender = getGuestById(d.fromGuestId);
        return `
          <div class="pending-drink-card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong>${esc(d.drinkEmoji)} ${esc(d.drinkName)}</strong>
              <span class="badge badge-gold">De: ${esc(sender.emoji)} ${esc(sender.name)}</span>
            </div>
            ${d.message ? `<p style="font-size:0.86rem; color:var(--text-primary); font-style:italic;">"${esc(d.message)}"</p>` : ''}
            <button type="button" class="btn btn-cyan btn-xs" data-complete-drink="${esc(d.id)}" style="align-self:flex-start;">
              🍻 ¡Trago cumplido! (Marcar bebido)
            </button>
          </div>
        `;
      }).join('');
    } else {
      titleEl.textContent = `✅ ¡${g.name}, estás libre de tragos!`;
      subEl.textContent = 'De momento nadie ha gastado puntos en ti... ¡aprovecha para mandar tragos tú primero!';
      listEl.innerHTML = `<div style="text-align:center; padding:18px; color:var(--text-muted);">🥂 0 tragos pendientes ahora mismo.</div>`;
    }

    openModal('modal-pending-drinks');
  }

  function selectUser(guestId, showPopupIfPending = true) {
    saveCurrentUser(guestId);
    const g = getGuestById(guestId);
    closeModal('modal-user-picker');
    renderAll();
    showToast(g.emoji, `¡Hola, ${g.name}! Sesión guardada en caché.`);
    if (showPopupIfPending && getPendingDrinksFor(g.id).length > 0) {
      setTimeout(() => openPendingDrinksPopup(g.id, false), 260);
    }
  }

  /* =========================================================
     1. COUNTDOWN & HERO STATS
     ========================================================= */
  function updateCountdown() {
    const now = new Date();
    const targetDate = new Date('2027-01-01T00:00:00');

    const diff = targetDate.getTime() - now.getTime();
    const labelEl = document.getElementById('countdown-label');
    if (labelEl) {
      labelEl.textContent = '🍇 Cuenta atrás para las 12 Uvas • Año Nuevo 2027';
    }

    if (diff <= 0) {
      document.getElementById('cd-days').textContent = '00';
      document.getElementById('cd-hours').textContent = '00';
      document.getElementById('cd-mins').textContent = '00';
      document.getElementById('cd-secs').textContent = '00';
      if (labelEl) {
        labelEl.textContent = '🥂 ¡FELIZ AÑO NUEVO 2027!';
      }
      return;
    }

    const totalSec = Math.floor(diff / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;

    document.getElementById('cd-days').textContent = String(days).padStart(2, '0');
    document.getElementById('cd-hours').textContent = String(hours).padStart(2, '0');
    document.getElementById('cd-mins').textContent = String(mins).padStart(2, '0');
    document.getElementById('cd-secs').textContent = String(secs).padStart(2, '0');
  }

  function renderHeroStats() {
    const confirmed = state.guests.filter((g) => g.rsvp === 'confirmed').length;
    const donePlans = state.schedule.filter((p) => p.status === 'done').length;
    const totalPendingDrinks = state.pendingDrinks.filter((d) => d.status === 'pending').length;
    const el = document.getElementById('hero-stats-strip');
    if (!el) return;
    el.innerHTML = `
      <div class="hero-stat-pill">👑 <b>${confirmed}/${state.guests.length}</b> VIPs</div>
      <div class="hero-stat-pill">🗓️ <b>${donePlans}/${state.schedule.length}</b> planes</div>
      <div class="hero-stat-pill">🍻 <b>${totalPendingDrinks}</b> tragos pendientes</div>
      <div class="hero-stat-pill">🎤 <b>${state.karaoke.length}</b> temazos</div>
    `;
  }

  /* =========================================================
     2. CRONOGRAMA / TIMELINE + ACTIVITY WINNERS
     ========================================================= */
  const CATEGORY_BADGES = {
    comida: { label: '🥘 Comida & Picoteo', cls: 'badge-gold' },
    juegos: { label: '🎲 Juegos & Retos', cls: 'badge-cyan' },
    karaoke: { label: '🎤 Karaoke', cls: 'badge-magenta' },
    cocteles: { label: '🍸 Cócteles & Gala', cls: 'badge-violet' },
    climax: { label: '🥂 Campanadas', cls: 'badge-emerald' }
  };

  function renderTimeline() {
    const listEl = document.getElementById('timeline-list');
    if (!listEl) return;

    const doneCount = state.schedule.filter((p) => p.status === 'done').length;
    const livePlan = state.schedule.find((p) => p.status === 'live');
    const total = state.schedule.length;
    const pct = total ? Math.round((doneCount / total) * 100) : 0;

    document.getElementById('timeline-progress-text').textContent = `${doneCount} de ${total} fases completadas (${pct}%)`;
    document.getElementById('timeline-progress-fill').style.width = `${pct}%`;

    const curBadge = document.getElementById('timeline-current-badge');
    if (livePlan) {
      curBadge.innerHTML = `<span class="badge badge-magenta">🔥 Ahora: ${esc(livePlan.time)} ${esc(livePlan.title)}</span>`;
    } else if (doneCount === total && total > 0) {
      curBadge.innerHTML = `<span class="badge badge-emerald">🏆 ¡Nochevieja legendaria completada!</span>`;
    } else {
      curBadge.innerHTML = `<span class="badge badge-gold">⏳ Listos para arrancar a las 13:30</span>`;
    }

    const filtered = timelineFilter === 'all'
      ? state.schedule
      : state.schedule.filter((p) => p.category === timelineFilter);

    listEl.innerHTML = filtered.map((plan) => {
      const cat = CATEGORY_BADGES[plan.category] || CATEGORY_BADGES.juegos;
      const statusLabel = plan.status === 'live'
        ? '🔥 ¡En curso!'
        : plan.status === 'done'
          ? '✅ Completado'
          : '⏳ Pendiente';
      const statusBtnClass = plan.status === 'live' ? 'live' : plan.status === 'done' ? 'done' : '';
      const cardClass = plan.status === 'live' ? 'status-live' : plan.status === 'done' ? 'status-done' : '';

      let paellaWidget = '';
      if (plan.isPaella) {
        const stars = [1, 2, 3, 4, 5].map((n) => `
          <button type="button" class="paella-star-btn ${n <= state.paellaRating ? 'active' : ''}" data-paella-rate="${n}" title="Puntuar socarrat ${n}/5">🥘</button>
        `).join('');
        const verdicts = [
          'Sin puntuar todavía — ¡prueba la paella primero!',
          '¿Arroz con cosas? ¡Imposible!',
          'Aceptable pero falta leña',
          'Buena paella de domingo',
          '¡Nivel maestro arrocero!',
          '¡SOCARRAT ESTRELLA MICHELIN!'
        ];
        const ratingIdx = Math.max(0, Math.min(5, Number(state.paellaRating || 0)));
        paellaWidget = `
          <div class="paella-meter">
            <div>
              <div style="font-size:0.76rem; font-weight:800; color:var(--gold-300); text-transform:uppercase; letter-spacing:0.06em;">
                🔥 Socarrat-ómetro Oficial de Koki
              </div>
              <div style="font-size:0.82rem; color:var(--text-secondary);">
                Veredicto actual: <strong style="color:var(--gold-100);">${verdicts[ratingIdx]}</strong>
              </div>
            </div>
            <div class="paella-stars">${stars}</div>
          </div>
        `;
      }

      let tapasWidget = '';
      if (plan.isTapas || plan.id === 'plan-tapas') {
        const tapasList = Array.isArray(state.tapas) ? state.tapas : [];
        const myTapa = currentUserId ? getTapaByGuest(currentUserId) : null;
        const countText = tapasList.length === 0
          ? 'Aún no hay tapas registradas'
          : `${tapasList.length} ${tapasList.length === 1 ? 'tapa registrada' : 'tapas registradas'}`;
        tapasWidget = `
          <div class="tapas-timeline-bar">
            <div class="tapas-timeline-meta">
              <span class="tapas-timeline-count">${esc(countText)}</span>
              ${myTapa ? `<span class="tapas-timeline-mine">Tu tapa: <strong>${esc(myTapa.name)}</strong></span>` : ''}
            </div>
            <div class="tapas-timeline-btns">
              <button type="button" class="btn btn-gold btn-xs" data-open-register-tapa="true">
                ${myTapa ? 'Editar tu tapa' : 'Registrar tu tapa'}
              </button>
              <button type="button" class="btn btn-glass btn-xs" data-open-view-tapas="true">
                Ver tapas${tapasList.length > 0 ? ` (${tapasList.length})` : ''}
              </button>
            </div>
          </div>
        `;
      }

      let winnersHtml = '';
      if (plan.winnerId) {
        const w = getGuestById(plan.winnerId);
        const ru = plan.runnerUpId ? getGuestById(plan.runnerUpId) : null;
        winnersHtml = `
          <div class="timeline-winners-strip">
            <span>🥇 Ganador: <strong>${esc(w.emoji)} ${esc(w.name)}</strong> (+50 pts)</span>
            ${ru ? `<span>🥈 Subcampeón: <strong>${esc(ru.emoji)} ${esc(ru.name)}</strong> (+25 pts)</span>` : ''}
          </div>
        `;
      }

      return `
        <article class="timeline-card ${cardClass}">
          <div class="timeline-top">
            <div class="timeline-time-group">
              <span class="time-chip">${esc(plan.time)}</span>
              <span class="timeline-emoji">${esc(plan.emoji)}</span>
              <span class="badge ${cat.cls}">${cat.label}</span>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <button type="button" class="btn btn-gold btn-xs" data-open-complete="${esc(plan.id)}" title="Marcar completada y repartir puntos a ganador y subcampeón">
                ${plan.pointsAwarded ? '🏆 Puntos repartidos' : '🏆 Completar y dar puntos'}
              </button>
              <button type="button" class="status-btn ${statusBtnClass}" data-cycle-plan="${esc(plan.id)}" title="Cambiar estado rápido">
                ${statusLabel}
              </button>
            </div>
          </div>
          <h3 class="timeline-title">${esc(plan.title)}</h3>
          <p class="timeline-desc">${esc(plan.desc)}</p>
          ${paellaWidget}
          ${tapasWidget}
          ${winnersHtml}
          <div class="timeline-footer">
            <div class="timeline-host">Responsable: <strong>${esc(plan.host)}</strong></div>
            <div class="timeline-actions">
              ${plan.custom ? `<button type="button" class="btn btn-glass btn-xs" data-delete-plan="${esc(plan.id)}">🗑️ Borrar</button>` : ''}
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  /* =========================================================
     3. SQUAD / 10 VIP GUESTS
     ========================================================= */
  function renderSquad() {
    const grid = document.getElementById('squad-grid');
    if (!grid) return;

    const confirmedCount = state.guests.filter((g) => g.rsvp === 'confirmed').length;
    const summaryEl = document.getElementById('rsvp-summary-badge');
    if (summaryEl) {
      summaryEl.textContent = `✅ ${confirmedCount} / ${state.guests.length} Confirmados`;
    }

    grid.innerHTML = state.guests.map((g) => {
      const cocktail = getCocktailByGuest(g.id);
      const pendingCount = getPendingDrinksFor(g.id).length;

      const specialCls = g.special === 'vicen'
        ? 'special-vicen'
        : g.special === 'koki'
          ? 'special-koki'
          : g.special === 'josito'
            ? 'special-josito'
            : '';

      const rsvpCls = g.rsvp === 'confirmed' ? 'confirmed' : 'maybe';
      const rsvpText = g.rsvp === 'confirmed' ? '✅ Confirmado' : '🤔 En duda';

      let topRibbon = '';
      if (g.id === 'vicen') {
        topRibbon = `<div class="vicen-crown-ribbon">👑 CREADOR DE LA WEB • 100% IMPARCIAL</div>`;
      }

      let extraButton = '';
      if (g.id === 'vicen') {
        extraButton = `
          <button type="button" class="btn btn-gold btn-xs" data-applaud-vicen="true" style="width:100%;">
            👏 Aplaudir al Puto Amo (${state.vicenOvations} ovaciones)
          </button>
        `;
      } else if (g.id === 'josito') {
        extraButton = `
          <button type="button" class="btn btn-cyan btn-xs" data-treat-josito="true" style="width:100%;">
            🦴 Dar chuche a Josito (${state.jositoTreats} chuches)
          </button>
        `;
      } else if (g.id === 'cristian') {
        extraButton = `
          <button type="button" class="btn btn-glass btn-xs" data-chapa-cristian="true" style="width:100%;">
            🗣️ Contador de Chapas de Cristian (${state.cristianChapas} chapas)
          </button>
        `;
      }

      return `
        <article class="guest-card ${specialCls}">
          ${topRibbon}
          <div class="guest-top">
            <div class="guest-avatar" style="background:${g.color};">${esc(g.emoji)}</div>
            <div class="guest-info">
              <div class="guest-name">${esc(g.name)}</div>
              <div class="guest-alias">${esc(g.alias)}</div>
            </div>
          </div>

          <div class="guest-meta-row">
            <span class="badge badge-gold">⭐ ${g.points || 0} pts</span>
            ${pendingCount > 0
              ? `<span class="badge badge-magenta">🍻 ${pendingCount} trago${pendingCount === 1 ? '' : 's'} pendiente${pendingCount === 1 ? '' : 's'}</span>`
              : `<span class="badge badge-muted">🥂 0 pendientes</span>`}
          </div>

          <p class="guest-bio">${esc(g.bio)}</p>

          <div class="guest-stats">
            <div class="stat-row">
              <span class="stat-label">⚡ Aguante</span>
              <div class="stat-track"><div class="stat-fill" style="width:${g.stats.aguante}%"></div></div>
              <span class="stat-val">${g.stats.aguante}</span>
            </div>
            <div class="stat-row">
              <span class="stat-label">🎤 Karaoke</span>
              <div class="stat-track"><div class="stat-fill" style="width:${g.stats.karaoke}%"></div></div>
              <span class="stat-val">${g.stats.karaoke}</span>
            </div>
            <div class="stat-row">
              <span class="stat-label">🍸 Peligro</span>
              <div class="stat-track"><div class="stat-fill" style="width:${g.stats.peligro}%"></div></div>
              <span class="stat-val">${g.stats.peligro}</span>
            </div>
          </div>

          <div class="guest-cocktail-tag">
            <span>🍸 Cóctel:</span>
            ${cocktail && !cocktail.isPlaceholder
              ? `<strong>${esc(cocktail.name)}</strong>`
              : `<span style="color:var(--text-muted); font-style:italic;">Pendiente de rellenar</span>`}
          </div>

          ${extraButton}

          <div class="guest-actions">
            <button type="button" class="rsvp-pill ${rsvpCls}" data-toggle-rsvp="${esc(g.id)}">${rsvpText}</button>
            <button type="button" class="btn btn-magenta btn-xs" data-quick-drink-to="${esc(g.id)}" title="Mandarle un trago">🍻 Trago</button>
            <button type="button" class="btn btn-glass btn-xs" data-open-vip="${esc(g.id)}">🎫 VIP</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderVipPass(guestId) {
    activeVipGuestId = guestId;
    const g = getGuestById(guestId);
    const cocktail = getCocktailByGuest(g.id);
    const select = document.getElementById('vip-guest-select');
    if (select) {
      select.innerHTML = state.guests.map((item) =>
        `<option value="${esc(item.id)}" ${item.id === g.id ? 'selected' : ''}>${esc(item.emoji)} ${esc(item.name)}</option>`
      ).join('');
    }

    const container = document.getElementById('vip-ticket-container');
    if (!container) return;
    container.innerHTML = `
      <div class="vip-ticket">
        <div class="vip-ticket-top">
          <div>
            <span class="badge badge-gold">PASE VIP OFICIAL • NOCHEVIEJA 2026</span>
          </div>
          <span style="font-family:var(--font-mono); font-size:0.82rem; color:var(--gold-300);">#NYE27-${esc(g.id.toUpperCase())}</span>
        </div>

        <div style="display:flex; align-items:center; gap:16px;">
          <div class="guest-avatar" style="background:${g.color}; width:66px; height:66px; font-size:2rem;">${esc(g.emoji)}</div>
          <div>
            <div class="vip-ticket-name gold-text">${esc(g.name)}</div>
            <div style="font-size:0.88rem; color:var(--gold-300); margin-top:3px;">${esc(g.alias)}</div>
          </div>
        </div>

        <div class="vip-ticket-grid">
          <div>
            <span>Fecha &amp; Hora</span>
            <strong>31 Dic 2026 • 13:30h</strong>
          </div>
          <div>
            <span>Asiento Reservado</span>
            <strong>${esc(g.seat)}</strong>
          </div>
          <div>
            <span>Puntos Actuales</span>
            <strong>⭐ ${g.points || 0} pts</strong>
          </div>
          <div>
            <span>Cóctel en Concurso</span>
            <strong>🍸 ${cocktail ? esc(cocktail.name) : 'Sorpresa'}</strong>
          </div>
        </div>
      </div>
    `;
  }

  /* =========================================================
     3.5 DRINKS SHOP, PENDING BOARD & POINTS RANKING
     ========================================================= */
  function renderDrinksSection() {
    const user = getActiveUser();
    const balanceEl = document.getElementById('shop-balance-badge');
    const shopGrid = document.getElementById('drink-shop-grid');
    const targetSel = document.getElementById('drink-target-select');
    const globalList = document.getElementById('global-pending-drinks');
    const globalCount = document.getElementById('global-pending-count');
    const rankingEl = document.getElementById('points-ranking-list');

    if (balanceEl) {
      balanceEl.textContent = user ? `${user.emoji} ${getShortName(user.name)}: ${user.points || 0} pts` : 'Elige usuario arriba';
    }

    if (shopGrid) {
      shopGrid.innerHTML = state.drinkShop.map((item) => {
        const isSel = item.id === selectedDrinkId;
        const canAfford = user ? (user.points || 0) >= item.cost : false;
        return `
          <div class="shop-item-card ${isSel ? 'selected' : ''}" data-select-drink="${esc(item.id)}" role="button" tabindex="0">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <span style="font-size:1.45rem;">${esc(item.emoji)}</span>
              <span class="badge ${canAfford ? 'badge-gold' : 'badge-muted'}">⭐ ${item.cost} pts</span>
            </div>
            <div style="font-weight:800; font-size:0.95rem;">${esc(item.name)}</div>
            <div style="font-size:0.78rem; color:var(--text-secondary);">${esc(item.desc)}</div>
          </div>
        `;
      }).join('');
    }

    if (targetSel) {
      const prevVal = targetSel.value;
      const targets = state.guests.filter((g) => !user || g.id !== user.id);
      targetSel.innerHTML = targets.map((g) => {
        const pCount = getPendingDrinksFor(g.id).length;
        return `<option value="${esc(g.id)}">${esc(g.emoji)} ${esc(g.name)} (${pCount} pendientes)</option>`;
      }).join('');
      if (prevVal && targets.some((t) => t.id === prevVal)) {
        targetSel.value = prevVal;
      }
    }

    const pendingAll = state.pendingDrinks.filter((d) => d.status === 'pending');
    if (globalCount) {
      globalCount.textContent = `${pendingAll.length} pendiente${pendingAll.length === 1 ? '' : 's'}`;
    }

    if (globalList) {
      if (!state.pendingDrinks.length) {
        globalList.innerHTML = `<p style="color:var(--text-muted); font-size:0.88rem;">Todavía no se ha enviado ningún trago. ¡Sé el primero en usar tus puntos!</p>`;
      } else {
        const sortedDrinks = [...state.pendingDrinks].sort((a, b) => {
          if (a.status === b.status) return 0;
          return a.status === 'pending' ? -1 : 1;
        });
        globalList.innerHTML = sortedDrinks.map((d) => {
          const target = getGuestById(d.toGuestId);
          const sender = getGuestById(d.fromGuestId);
          const isDone = d.status === 'done';
          return `
            <div class="pending-drink-card ${isDone ? 'done' : ''}">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <span>
                  <strong style="color:var(--gold-100);">${esc(target.emoji)} ${esc(target.name)}</strong>
                  debe: <b>${esc(d.drinkEmoji)} ${esc(d.drinkName)}</b>
                </span>
                <span class="badge ${isDone ? 'badge-emerald' : 'badge-magenta'}">
                  ${isDone ? '✅ Bebido' : '⏳ Pendiente'}
                </span>
              </div>
              ${d.message ? `<div style="font-size:0.82rem; color:var(--text-secondary);">"${esc(d.message)}"</div>` : ''}
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:0.75rem; color:var(--text-muted);">
                <span>Enviado por ${esc(sender.emoji)} ${esc(sender.name)}</span>
                ${!isDone ? `<button type="button" class="btn btn-cyan btn-xs" data-complete-drink="${esc(d.id)}">🍻 Marcar bebido</button>` : ''}
              </div>
            </div>
          `;
        }).join('');
      }
    }

    if (rankingEl) {
      const ranked = [...state.guests].sort((a, b) => (b.points || 0) - (a.points || 0));
      rankingEl.innerHTML = ranked.map((g, idx) => {
        const pts = g.points || 0;
        const isLeader = idx === 0 && pts > 0;
        return `
          <div class="scoreboard-row">
            <span>${isLeader ? '👑 ' : `#${idx + 1} `}${esc(g.emoji)} <b>${esc(g.name)}</b></span>
            <span class="badge ${isLeader ? 'badge-gold' : 'badge-muted'}">⭐ ${pts} pts</span>
          </div>
        `;
      }).join('');
    }
  }

  /* =========================================================
     4. COCKTAILS & AWARDS GALA
     ========================================================= */
  function renderCocktails() {
    const grid = document.getElementById('cocktails-grid');
    if (!grid) return;

    const enriched = state.cocktails.map((c) => ({
      cocktail: c,
      guest: getGuestById(c.guestId),
      metrics: getCocktailMetrics(c)
    })).sort((a, b) => b.metrics.avg - a.metrics.avg);

    const hasAnyVotes = enriched.some((x) => x.metrics.count > 0);
    const editMyBtn = document.getElementById('btn-edit-my-cocktail');
    if (editMyBtn) {
      const myUser = getActiveUser();
      const myCocktail = myUser ? getCocktailByGuest(myUser.id) : null;
      editMyBtn.textContent = myUser
        ? (myCocktail && myCocktail.isPlaceholder ? `✏️ Rellenar mi Cóctel (${getShortName(myUser.name)})` : `✏️ Editar mi Cóctel (${getShortName(myUser.name)})`)
        : '✏️ Editar mi Cóctel';
    }

    grid.innerHTML = enriched.map(({ cocktail: c, guest: g, metrics: m }, idx) => {
      const isPlaceholder = Boolean(c.isPlaceholder);
      const isMine = Boolean(currentUserId && c.guestId === currentUserId);
      return `
      <article class="cocktail-card ${isPlaceholder ? 'is-placeholder' : ''} ${isMine ? 'is-mine' : ''}">
        <div class="cocktail-head">
          <div>
            <div style="display:flex; align-items:center; gap:6px; margin-bottom:4px; flex-wrap:wrap;">
              <span class="badge ${idx === 0 && hasAnyVotes && m.count > 0 ? 'badge-gold' : 'badge-muted'}">${hasAnyVotes && m.count > 0 ? `#${idx + 1}` : '🍸'}</span>
              ${isMine ? '<span class="badge badge-gold">✨ Tu cóctel</span>' : ''}
              <span class="badge ${isPlaceholder ? 'badge-gold' : 'badge-cyan'}">${esc(c.vibe)}</span>
            </div>
            <h3 class="cocktail-name">${esc(c.name)}</h3>
            <div class="cocktail-author">Por ${esc(g.emoji)} ${esc(g.name)}</div>
          </div>
          <div class="cocktail-score-badge">
            <span class="cocktail-score-num">${m.count > 0 ? m.avg.toFixed(1) : '—'}</span>
            <span class="cocktail-score-sub">${m.count} voto${m.count === 1 ? '' : 's'}</span>
          </div>
        </div>

        <p class="cocktail-ingredients">${esc(c.ingredients)}</p>

        <div class="cocktail-mini-bars">
          <span>😋 Sabor <b>${m.count > 0 ? m.sabor : '—'}</b></span>
          <span>📸 Estética <b>${m.count > 0 ? m.estetica : '—'}</b></span>
          <span>🤯 Original <b>${m.count > 0 ? m.originalidad : '—'}</b></span>
          <span>☢️ Peligro <b>${m.count > 0 ? m.peligro : '—'}</b></span>
        </div>

        <div style="display:flex; gap:8px; margin-top:auto;">
          <button type="button" class="btn btn-gold btn-xs" style="flex:1;" data-vote-cocktail="${esc(c.id)}">⭐ Puntuar Cóctel</button>
          ${isMine ? `<button type="button" class="btn ${isPlaceholder ? 'btn-cyan' : 'btn-glass'} btn-xs" data-edit-cocktail="${esc(c.id)}">${isPlaceholder ? '✏️ Rellenar' : '✏️ Editar'}</button>` : ''}
        </div>
      </article>
    `;
    }).join('');

    renderGalaStage(enriched);
  }

  function renderGalaStage(enriched) {
    const stage = document.getElementById('gala-stage');
    if (!stage || !enriched.length) return;

    const voted = enriched.filter((x) => x.metrics.count > 0);
    if (!voted.length) {
      stage.innerHTML = `
        <div style="text-align:center; padding:18px 10px;">
          <span class="badge badge-gold">🏆 GALA EN ESPERA • 0 VOTOS REGISTRADOS</span>
          <h3 style="font-family:var(--font-display); font-size:1.75rem; margin-top:12px;" class="gold-text">
            Los Óscar del Cóctel 2026
          </h3>
          <p style="color:var(--text-secondary); font-size:0.94rem; max-width:540px; margin:10px auto 0;">
            Todavía no hay puntuaciones ni ganadores. Cada invitado debe rellenar su cóctel en <strong>Carta &amp; Votaciones</strong> y, en cuanto empecéis a votar, aquí aparecerán el podio y los 4 premios especiales en directo.
          </p>
        </div>
      `;
      return;
    }

    const top3 = voted.slice(0, 3);
    const medals = ['🥇', '🥈', '🥉'];

    const bestEstetica = [...voted].sort((a, b) => b.metrics.estetica - a.metrics.estetica)[0];
    const mostDangerous = [...voted].sort((a, b) => b.metrics.peligro - a.metrics.peligro)[0];
    const mostOriginal = [...voted].sort((a, b) => b.metrics.originalidad - a.metrics.originalidad)[0];
    const worstFlavor = [...voted].sort((a, b) => a.metrics.sabor - b.metrics.sabor)[0];

    stage.innerHTML = `
      <div style="text-align:center;">
        <span class="badge badge-gold">🏆 CEREMONIA EN DIRECTO • RESULTADOS ACTUALES</span>
        <h3 style="font-family:var(--font-display); font-size:1.75rem; margin-top:10px;" class="gold-text">
          Los Óscar del Cóctel 2026
        </h3>
        <p style="color:var(--text-secondary); font-size:0.9rem; margin-top:4px;">
          El podio se actualiza al instante con cada voto de la barra libre.
        </p>
      </div>

      <div class="podium-grid">
        ${top3.map((item, idx) => `
          <div class="podium-col rank-${idx + 1}">
            <span class="podium-medal">${medals[idx]}</span>
            <div class="podium-cocktail">${esc(item.cocktail.name)}</div>
            <div class="podium-maker">${esc(item.guest.emoji)} ${esc(item.guest.name)}</div>
            <div class="podium-pts">${item.metrics.avg.toFixed(2)} <span style="font-size:0.72rem; color:var(--text-muted);">/ 10</span></div>
          </div>
        `).join('')}
      </div>

      <h4 style="font-family:var(--font-display); font-size:1.1rem; margin-bottom:14px; color:var(--gold-300);">
        🎖️ Categorías Especiales de la Noche
      </h4>

      <div class="special-awards-grid">
        <div class="award-tile">
          <span class="award-tile-icon">📸</span>
          <div class="award-tile-title">Premio "Foto para Instagram"</div>
          <div class="award-tile-winner">${esc(bestEstetica.cocktail.name)}</div>
          <div class="award-tile-detail">${esc(bestEstetica.guest.name)} • Estética ${bestEstetica.metrics.estetica}/10</div>
        </div>
        <div class="award-tile">
          <span class="award-tile-icon">☢️</span>
          <div class="award-tile-title">Premio "Brebaje Radiactivo"</div>
          <div class="award-tile-winner">${esc(mostDangerous.cocktail.name)}</div>
          <div class="award-tile-detail">${esc(mostDangerous.guest.name)} • Peligro ${mostDangerous.metrics.peligro}/10</div>
        </div>
        <div class="award-tile">
          <span class="award-tile-icon">🤯</span>
          <div class="award-tile-title">Premio "Científico Loco"</div>
          <div class="award-tile-winner">${esc(mostOriginal.cocktail.name)}</div>
          <div class="award-tile-detail">${esc(mostOriginal.guest.name)} • Originalidad ${mostOriginal.metrics.originalidad}/10</div>
        </div>
        <div class="award-tile">
          <span class="award-tile-icon">🚑</span>
          <div class="award-tile-title">Premio "Esto Sabe a Colonia"</div>
          <div class="award-tile-winner">${esc(worstFlavor.cocktail.name)}</div>
          <div class="award-tile-detail">${esc(worstFlavor.guest.name)} • Sabor ${worstFlavor.metrics.sabor}/10 (¡con cariño!)</div>
        </div>
      </div>
    `;
  }

  /* =========================================================
     5. KARAOKE (SEARCH + CATALOG + PRO SLOT ROULETTE) & GAMES
     ========================================================= */
  const KARAOKE_RATINGS = [
    null,
    '⭐ Nivel Operación Triunfo',
    '🔥 Lo dio absolutamente todo',
    '🚨 Llamaron los vecinos'
  ];

  function renderKaraokeServerBar() {
    const base = getKaraokeBaseUrl();
    const tvLink = document.getElementById('btn-open-karaoke-tv');
    const remoteLink = document.getElementById('btn-open-karaoke-remote');
    const ytWebLink = document.getElementById('btn-open-karaoke-yt-web');
    const settingsInput = document.getElementById('settings-karaoke-url');
    if (tvLink) {
      tvLink.href = karaokeLocalOnline ? `${base}/splash` : 'https://www.youtube.com/results?search_query=karaoke+espanol';
      tvLink.style.display = karaokeLocalOnline ? 'inline-flex' : 'none';
    }
    if (remoteLink) {
      remoteLink.href = karaokeLocalOnline ? base : 'https://www.youtube.com/results?search_query=karaoke+espanol';
      remoteLink.style.display = karaokeLocalOnline ? 'inline-flex' : 'none';
    }
    if (ytWebLink) {
      ytWebLink.style.display = karaokeLocalOnline ? 'none' : 'inline-flex';
    }
    if (settingsInput) settingsInput.value = (state.karaokeServerUrl || 'http://localhost:5555').trim();
  }

  function checkKaraokeServerStatus(showToastOnResult = false) {
    const statusEl = document.getElementById('karaoke-server-status');
    const hintEl = document.getElementById('karaoke-server-hint');
    renderKaraokeServerBar();
    if (!statusEl) return;

    const base = getKaraokeBaseUrl();
    const shortHost = base.replace(/^https?:\/\//, '');

    // On public cloud deployments (Render/HTTPS), localhost:5555 does not exist on guests' phones -> use YouTube Karaoke directly
    if (isRemotePublicDeployment() && isLoopbackUrl(base)) {
      karaokeLocalOnline = false;
      renderKaraokeServerBar();
      renderKaraoke();
      statusEl.className = 'badge badge-cyan';
      statusEl.textContent = '🌐 Modo Web (YouTube Karaoke)';
      if (hintEl) {
        hintEl.innerHTML = 'Estás en la web online (PiKaraoke solo corre en tu PC local). Al clicar cualquier canción o <strong>🎤 Cantar YT</strong> se abre directa en <strong>YouTube Karaoke</strong> desde cualquier móvil o TV.';
      }
      if (showToastOnResult) showToast('🌐', 'En la web online se usa YouTube Karaoke directamente (sin localhost).');
      return;
    }

    statusEl.className = 'badge badge-muted';
    statusEl.textContent = '⏳ Comprobando...';

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = setTimeout(() => {
      if (controller) controller.abort();
    }, 3500);

    fetch(`${base}/`, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    })
      .then(() => {
        clearTimeout(timeoutId);
        karaokeLocalOnline = true;
        renderKaraokeServerBar();
        renderKaraoke();
        statusEl.className = 'badge badge-emerald';
        statusEl.textContent = `🟢 PiKaraoke Activo (${shortHost})`;
        if (hintEl) {
          hintEl.innerHTML = 'Servidor PiKaraoke conectado. Al clicar <strong>🎤 Karaoke</strong> en cualquier canción se abrirá lista para cantar y proyectar en la TV.';
        }
        if (showToastOnResult) showToast('🟢', `¡PiKaraoke Local activo en ${shortHost}!`);
      })
      .catch(() => {
        clearTimeout(timeoutId);
        karaokeLocalOnline = false;
        renderKaraokeServerBar();
        renderKaraoke();
        statusEl.className = 'badge badge-cyan';
        statusEl.textContent = '🌐 Modo Web (YouTube Karaoke)';
        if (hintEl) {
          hintEl.innerHTML = 'PiKaraoke local apagado: los botones abren <strong>YouTube Karaoke</strong> automáticamente (o ejecuta <code>INICIAR_KARAOKE.bat</code> en el PC de la fiesta para usar PiKaraoke local).';
        }
        if (showToastOnResult) showToast('🌐', 'PiKaraoke local apagado; usando YouTube Karaoke automáticamente.');
      });
  }

  function renderSpotifyPanel() {
    const input = document.getElementById('spotify-url-input');
    const openBtn = document.getElementById('btn-open-my-spotify');
    const embedBox = document.getElementById('spotify-embed-container');
    if (!embedBox) return;

    const url = (state.spotifyUrl || '').trim();
    if (input && document.activeElement !== input) {
      input.value = url;
    }

    if (!url) {
      if (openBtn) openBtn.style.display = 'none';
      embedBox.innerHTML = `
        <div class="spotify-empty-hint">
          🎵 Pega arriba el enlace de tu <strong>playlist de Nochevieja</strong> o de tu <strong>perfil de Spotify</strong> para tenerlo siempre a mano y reproducirlo directamente aquí.
        </div>
      `;
      return;
    }

    if (openBtn) {
      openBtn.style.display = 'inline-flex';
      openBtn.href = url;
    }

    const embedSrc = parseSpotifyEmbedUrl(url);
    if (embedSrc) {
      embedBox.innerHTML = `
        <iframe
          class="spotify-embed-frame-tall"
          src="${esc(embedSrc)}"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
          title="Reproductor Spotify de la Fiesta">
        </iframe>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:10px; flex-wrap:wrap;">
          <a class="btn btn-spotify btn-xs" href="${esc(url)}" target="_blank" rel="noopener">💚 Abrir en la app de Spotify</a>
          <button type="button" class="btn btn-glass btn-xs" id="btn-clear-spotify">🗑️ Quitar enlace</button>
        </div>
      `;
    } else {
      embedBox.innerHTML = `
        <div class="spotify-empty-hint" style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <span>💚 Enlace de Spotify guardado correctamente.</span>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <a class="btn btn-spotify btn-xs" href="${esc(url)}" target="_blank" rel="noopener">💚 Abrir mi Spotify</a>
            <button type="button" class="btn btn-glass btn-xs" id="btn-clear-spotify">🗑️</button>
          </div>
        </div>
      `;
    }
  }

  async function searchSongsAPI(rawQuery) {
    const q = (rawQuery || '').trim();
    const reqId = ++searchRequestSeq;

    if (q.length < 2) {
      apiSearchLoading = false;
      apiSearchResults = [];
      apiSearchError = null;
      renderKaraokeCatalogMatches();
      return;
    }

    apiSearchLoading = true;
    apiSearchError = null;
    renderKaraokeCatalogMatches();

    try {
      const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
      if (isHttp) {
        const resp = await fetch(`/api/music/search?q=${encodeURIComponent(q)}&source=auto&limit=10`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (reqId !== searchRequestSeq) return;

        const results = Array.isArray(data.results) ? data.results : [];
        apiSearchResults = results.map((item) => ({
          song: item.title || q,
          artist: item.artist || 'Artista',
          album: item.album || '',
          genre: item.source === 'spotify' ? 'Spotify' : (item.source === 'youtube' ? 'YouTube' : 'Top Hits'),
          artwork: item.artwork || '',
          previewUrl: item.previewUrl || '',
          spotifyUrl: item.spotifyUrl || '',
          duration: item.duration || ''
        }));
      } else {
        const endpoint = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=10&country=ES`;
        const resp = await fetch(endpoint);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (reqId !== searchRequestSeq) return;

        const results = Array.isArray(data.results) ? data.results : [];
        apiSearchResults = results.map((item) => ({
          song: item.trackName || q,
          artist: item.artistName || 'Artista desconocido',
          album: item.collectionName || '',
          genre: item.primaryGenreName || 'Música',
          artwork: item.artworkUrl100 || item.artworkUrl60 || '',
          previewUrl: item.previewUrl || '',
          spotifyUrl: '',
          duration: formatDurationMs(item.trackTimeMillis)
        }));
      }
      apiSearchSource = 'api';
      apiSearchLoading = false;
      renderKaraokeCatalogMatches();
    } catch (_) {
      if (reqId !== searchRequestSeq) return;
      const lower = q.toLowerCase();
      apiSearchResults = state.karaokeCatalog
        .filter((item) =>
          item.song.toLowerCase().includes(lower) ||
          item.artist.toLowerCase().includes(lower) ||
          item.genre.toLowerCase().includes(lower)
        )
        .slice(0, 8)
        .map((m) => ({
          song: m.song,
          artist: m.artist,
          album: '',
          genre: m.genre,
          artwork: '',
          previewUrl: '',
          duration: ''
        }));
      apiSearchSource = 'offline';
      apiSearchError = 'Sin conexión a la API (mostrando catálogo local + enlaces directos)';
      apiSearchLoading = false;
      renderKaraokeCatalogMatches();
    }
  }

  function renderKaraokeCatalogMatches() {
    const box = document.getElementById('karaoke-catalog-results');
    if (!box) return;
    const q = karaokeSearchQuery.trim();
    if (!q) {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }

    box.style.display = 'flex';
    const user = getActiveUser();
    const defaultSinger = user ? user.name : 'Todos a coro';

    if (apiSearchLoading) {
      box.innerHTML = `
        <div style="font-size:0.84rem; color:var(--cyan-400); font-weight:700; padding:8px 4px;">
          ⏳ Buscando "${esc(q)}" en catálogo musical real...
        </div>
      `;
      return;
    }

    if (q.length < 2) {
      box.innerHTML = `
        <div style="font-size:0.82rem; color:var(--text-muted); padding:4px;">
          ✍️ Escribe al menos 2 letras para buscar canciones reales en vivo...
        </div>
      `;
      return;
    }

    const headerLabel = apiSearchSource === 'api'
      ? `🔎 Resultados reales en vivo (${apiSearchResults.length}) • Se añaden como ${esc(defaultSinger)}`
      : `🔎 ${esc(apiSearchError || 'Catálogo offline')} • Se añaden como ${esc(defaultSinger)}`;

    let html = `<div style="font-size:0.75rem; font-weight:800; color:var(--cyan-400); text-transform:uppercase; letter-spacing:0.06em;">
      ${headerLabel}
    </div>`;

    if (apiSearchResults.length) {
      html += apiSearchResults.map((m) => {
        const primaryUrl = buildActiveKaraokeUrl(m.song, m.artist);
        const ytUrl = buildYouTubeKaraokeUrl(m.song, m.artist);
        const spUrl = m.spotifyUrl || buildSpotifySearchUrl(m.song, m.artist);
        const isPlaying = Boolean(m.previewUrl && currentPreviewUrl === m.previewUrl);

        return `
          <div class="api-track-row">
            <div class="api-track-main">
              ${m.artwork
                ? `<img class="api-track-art" src="${esc(m.artwork)}" alt="${esc(m.song)}" loading="lazy" />`
                : `<div class="api-track-art-placeholder">🎵</div>`}
              <div style="min-width:0; flex:1;">
                <a class="api-track-title" href="${esc(primaryUrl)}" target="_blank" rel="noopener" title="${karaokeLocalOnline ? 'Abrir directamente en PiKaraoke Local' : 'Cantar versión Karaoke en YouTube'}">
                  ${esc(m.song)}
                </a>
                <div class="api-track-sub">
                  ${esc(m.artist)}${m.duration ? ` • ${esc(m.duration)}` : ''}${m.genre ? ` • ${esc(m.genre)}` : ''}
                </div>
              </div>
            </div>
            <div class="api-track-actions">
              ${m.previewUrl ? `<button type="button" class="btn btn-glass btn-xs ${isPlaying ? 'preview-playing' : ''}" data-preview-audio="${esc(m.previewUrl)}" title="Escuchar preview de 30s">${isPlaying ? '⏹️ Parar' : '🔊 30s'}</button>` : ''}
              ${karaokeLocalOnline ? `<a class="btn btn-gold btn-xs" href="${esc(primaryUrl)}" target="_blank" rel="noopener" title="Buscar y poner en tu Karaoke Local (PiKaraoke)">🎤 PiKaraoke</a>` : ''}
              <a class="btn btn-youtube btn-xs" href="${esc(ytUrl)}" target="_blank" rel="noopener" title="Abrir versión Karaoke en YouTube">${karaokeLocalOnline ? '▶️ YT' : '🎤 Cantar YT'}</a>
              <a class="btn btn-spotify btn-xs" href="${esc(spUrl)}" target="_blank" rel="noopener" title="Escuchar en Spotify">💚 Spotify</a>
              <button type="button" class="btn btn-magenta btn-xs" data-quick-add-song="${esc(m.song)}" data-quick-add-artist="${esc(m.artist)}" data-quick-add-artwork="${esc(m.artwork || '')}" data-quick-add-preview="${esc(m.previewUrl || '')}">+ A la Cola</button>
            </div>
          </div>
        `;
      }).join('');
    } else {
      const primaryUrl = buildActiveKaraokeUrl(q, '');
      const ytUrl = buildYouTubeKaraokeUrl(q, '');
      const spUrl = buildSpotifySearchUrl(q, '');
      html += `
        <div class="api-track-row">
          <span style="font-size:0.84rem; color:var(--text-secondary);">Sin coincidencias exactas para "${esc(q)}", pero puedes lanzarla o añadirla directamente:</span>
          <div class="api-track-actions">
            ${karaokeLocalOnline ? `<a class="btn btn-gold btn-xs" href="${esc(primaryUrl)}" target="_blank" rel="noopener">🎤 PiKaraoke</a>` : ''}
            <a class="btn btn-youtube btn-xs" href="${esc(ytUrl)}" target="_blank" rel="noopener">${karaokeLocalOnline ? '▶️ YT' : '🎤 Cantar YT'}</a>
            <a class="btn btn-spotify btn-xs" href="${esc(spUrl)}" target="_blank" rel="noopener">💚 Spotify</a>
            <button type="button" class="btn btn-magenta btn-xs" data-quick-add-song="${esc(q)}" data-quick-add-artist="Temazo Libre" data-quick-add-artwork="" data-quick-add-preview="">+ A la Cola</button>
          </div>
        </div>
      `;
    }

    box.innerHTML = html;
  }

  function renderKaraoke() {
    renderKaraokeServerBar();
    renderSpotifyPanel();
    renderKaraokeCatalogMatches();
    const listEl = document.getElementById('karaoke-list');
    const countEl = document.getElementById('karaoke-queue-count');
    if (countEl) {
      countEl.textContent = `${state.karaoke.length} canción${state.karaoke.length === 1 ? '' : 'es'}`;
    }
    if (!listEl) return;

    const q = karaokeSearchQuery.trim().toLowerCase();
    let items = [...state.karaoke];

    if (q) {
      items = items.filter((k) =>
        k.song.toLowerCase().includes(q) ||
        k.artist.toLowerCase().includes(q) ||
        k.singer.toLowerCase().includes(q)
      );
    }

    if (!items.length) {
      listEl.innerHTML = `
        <div class="empty-state-box">
          🎤 ${state.karaoke.length === 0
            ? 'La cola de karaoke está vacía. ¡Busca cualquier canción arriba para escucharla, lanzarla al Karaoke Local o añadirla a la cola!'
            : 'Ninguna canción de la cola coincide con tu búsqueda actual.'}
        </div>
      `;
      return;
    }

    listEl.innerHTML = items.map((k) => {
      const primaryUrl = buildActiveKaraokeUrl(k.song, k.artist);
      const ytUrl = buildYouTubeKaraokeUrl(k.song, k.artist);
      const spUrl = buildSpotifySearchUrl(k.song, k.artist);
      const isPlaying = Boolean(k.previewUrl && currentPreviewUrl === k.previewUrl);

      return `
        <div class="karaoke-item ${k.sung ? 'sung' : ''}">
          <div style="display:flex; align-items:center; gap:11px; flex:1; min-width:220px;">
            ${k.artwork ? `<img class="karaoke-item-art" src="${esc(k.artwork)}" alt="${esc(k.song)}" loading="lazy" />` : ''}
            <div style="min-width:0;">
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <a class="karaoke-song-link" href="${esc(primaryUrl)}" target="_blank" rel="noopener" title="${karaokeLocalOnline ? 'Cantar esta canción en PiKaraoke Local' : 'Cantar versión Karaoke en YouTube'}">${esc(k.song)}</a>
                <span style="color:var(--text-muted); font-size:0.84rem;">— ${esc(k.artist)}</span>
              </div>
              <div class="karaoke-meta" style="margin-top:4px;">
                🎤 Cantan: <strong style="color:var(--gold-300);">${esc(k.singer)}</strong>
                ${k.twist ? ` • <span style="color:#ff8cbe;">🔥 ${esc(k.twist)}</span>` : ''}
                ${k.rating ? ` • <span style="color:var(--emerald-400);">${esc(k.rating)}</span>` : ''}
              </div>
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            ${k.previewUrl ? `<button type="button" class="btn btn-glass btn-xs ${isPlaying ? 'preview-playing' : ''}" data-preview-audio="${esc(k.previewUrl)}" title="Preview 30s">${isPlaying ? '⏹️' : '🔊'}</button>` : ''}
            ${karaokeLocalOnline ? `<a class="btn btn-gold btn-xs" href="${esc(primaryUrl)}" target="_blank" rel="noopener" title="Abrir en Karaoke Local (PiKaraoke)">🎤 PiKaraoke</a>` : ''}
            <a class="btn btn-youtube btn-xs" href="${esc(ytUrl)}" target="_blank" rel="noopener" title="Ver Karaoke en YouTube">${karaokeLocalOnline ? '▶️ YT' : '🎤 Cantar YT'}</a>
            <a class="btn btn-spotify btn-xs" href="${esc(spUrl)}" target="_blank" rel="noopener" title="Abrir en Spotify">💚</a>
            <button type="button" class="btn btn-glass btn-xs" data-toggle-sung="${esc(k.id)}">
              ${k.sung ? '✅ Cantada' : '✔️ Cantada'}
            </button>
            <button type="button" class="btn btn-glass btn-xs" data-rate-karaoke="${esc(k.id)}" title="Valorar actuación">
              🏅
            </button>
            <button type="button" class="btn btn-glass btn-xs" data-del-karaoke="${esc(k.id)}" title="Quitar">🗑️</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function spinKaraokeSlotRoulette() {
    const mode = document.getElementById('kr-mode').value;
    const singerEl = document.getElementById('slot-singer');
    const songEl = document.getElementById('slot-song');
    const twistEl = document.getElementById('slot-twist');
    const acceptBtn = document.getElementById('btn-accept-karaoke-spin');
    const boxes = ['slot-singer-box', 'slot-song-box', 'slot-twist-box'].map((id) => document.getElementById(id));

    acceptBtn.disabled = true;
    boxes.forEach((b) => b.classList.add('spinning'));

    const pickSingerText = () => {
      const actualMode = mode === 'mix' ? (Math.random() > 0.45 ? 'duo' : 'solo') : mode;
      const g1 = state.guests[Math.floor(Math.random() * state.guests.length)];
      if (actualMode === 'solo') return `${g1.emoji} ${g1.name}`;
      const others = state.guests.filter((x) => x.id !== g1.id);
      const g2 = others[Math.floor(Math.random() * others.length)];
      return `${g1.emoji} ${g1.name} & ${g2.emoji} ${g2.name}`;
    };

    let ticks = 0;
    const maxTicks = 18;
    const interval = setInterval(() => {
      ticks++;
      const randTrack = state.karaokeCatalog[Math.floor(Math.random() * state.karaokeCatalog.length)];
      const randTwist = state.karaokeTwists[Math.floor(Math.random() * state.karaokeTwists.length)];
      const randSinger = pickSingerText();

      singerEl.textContent = randSinger;
      songEl.textContent = `${randTrack.song} — ${randTrack.artist}`;
      twistEl.textContent = randTwist;

      if (ticks >= maxTicks) {
        clearInterval(interval);
        boxes.forEach((b) => b.classList.remove('spinning'));
        lastKaraokeSpin = {
          singer: randSinger,
          song: randTrack.song,
          artist: randTrack.artist,
          twist: randTwist
        };
        acceptBtn.disabled = false;
        window.NYE_FX.confettiPop();
      }
    }, 75);
  }

  function renderBoardGames() {
    const grid = document.getElementById('games-grid');
    const scoreEl = document.getElementById('games-scoreboard');
    if (!grid || !scoreEl) return;

    const sortedGames = [...state.boardGames].sort((a, b) => b.votes - a.votes);
    grid.innerHTML = sortedGames.map((bg) => `
      <div class="game-card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
          <div class="game-title">${esc(bg.name)}</div>
          <span class="badge badge-gold">🔥 ${bg.votes}</span>
        </div>
        <div class="game-meta">${esc(bg.vibe)}</div>
        <button type="button" class="btn btn-glass btn-xs" data-upvote-game="${esc(bg.id)}" style="margin-top:auto;">
          👍 +1 Quiero jugar
        </button>
      </div>
    `).join('');

    const tally = {};
    state.guests.forEach((g) => { tally[g.id] = 0; });
    state.gameWins.forEach((w) => {
      tally[w.guestId] = (tally[w.guestId] || 0) + 1;
    });

    const ranked = state.guests
      .map((g) => ({ guest: g, wins: tally[g.id] || 0 }))
      .sort((a, b) => b.wins - a.wins);

    scoreEl.innerHTML = ranked.map((r, idx) => `
      <div class="scoreboard-row">
        <span>${idx === 0 && r.wins > 0 ? '👑 ' : ''}${esc(r.guest.emoji)} <b>${esc(r.guest.name)}</b></span>
        <span class="badge ${r.wins > 0 ? 'badge-gold' : 'badge-muted'}">${r.wins} victoria${r.wins === 1 ? '' : 's'}</span>
      </div>
    `).join('');

    const winGameSel = document.getElementById('win-game');
    if (winGameSel) {
      winGameSel.innerHTML = sortedGames.map((bg) => `<option value="${esc(bg.name)}">${esc(bg.name)}</option>`).join('');
    }
  }

  /* =========================================================
     6. TIME CAPSULE 2027 & SELECT POPULATORS
     ========================================================= */
  function renderTimeCapsule() {
    const list = document.getElementById('capsule-list');
    const badge = document.getElementById('capsule-count-badge');
    if (!list) return;
    if (badge) badge.textContent = `${state.timeCapsule.length} nota${state.timeCapsule.length === 1 ? '' : 's'}`;

    if (!state.timeCapsule.length) {
      list.innerHTML = `
        <div class="empty-state-box">
          🔮 Todavía no hay comentarios ni predicciones. ¡Sé el primero en escribir para 2027!
        </div>
      `;
      return;
    }

    list.innerHTML = state.timeCapsule.map((note) => `
      <div class="capsule-note">
        <p class="capsule-note-text">"${esc(note.text)}"</p>
        <div class="capsule-note-author">
          <span>— ${esc(note.author)}</span>
          <span style="color:var(--text-muted);">${esc(note.date)}</span>
        </div>
      </div>
    `).join('');
  }

  function populateGuestSelects() {
    const user = getActiveUser();
    const guestNameOptions = state.guests.map((g) =>
      `<option value="${esc(g.name)}" ${user && user.id === g.id ? 'selected' : ''}>${esc(g.emoji)} ${esc(g.name)}</option>`
    ).join('');
    const guestIdOptions = state.guests.map((g) =>
      `<option value="${esc(g.id)}">${esc(g.emoji)} ${esc(g.name)}</option>`
    ).join('');

    const kSinger = document.getElementById('k-singer');
    if (kSinger) kSinger.innerHTML = guestNameOptions + `<option value="Todos a coro">🔥 Los 8 a coro</option>`;

    const winPlayer = document.getElementById('win-player');
    if (winPlayer) winPlayer.innerHTML = guestIdOptions;

    const winRunner = document.getElementById('win-runnerup');
    if (winRunner) winRunner.innerHTML = `<option value="">— Sin subcampeón —</option>` + guestIdOptions;

    const caWinner = document.getElementById('ca-winner');
    if (caWinner) caWinner.innerHTML = guestIdOptions;

    const caRunner = document.getElementById('ca-runnerup');
    if (caRunner) caRunner.innerHTML = `<option value="">— Sin subcampeón —</option>` + guestIdOptions;

    const capAuthor = document.getElementById('cap-author');
    if (capAuthor) capAuthor.innerHTML = guestNameOptions;

    const voteVoter = document.getElementById('vote-voter');
    if (voteVoter) voteVoter.innerHTML = guestNameOptions;

    const duelP1 = document.getElementById('duel-p1');
    const duelP2 = document.getElementById('duel-p2');
    if (duelP1) {
      const prev1 = duelP1.value;
      duelP1.innerHTML = guestIdOptions;
      if (prev1) duelP1.value = prev1;
    }
    if (duelP2) {
      const prev2 = duelP2.value;
      duelP2.innerHTML = guestIdOptions;
      if (prev2) duelP2.value = prev2;
      else if (state.guests.length > 1) duelP2.value = state.guests[1].id;
    }

    const rCount = document.getElementById('roulette-count-badge');
    if (rCount) rCount.textContent = `${state.rouletteChallenges.length} retos`;
  }

  /* =========================================================
     7. CAMPANADAS SIMULATOR
     ========================================================= */
  let campanadasTimers = [];

  function renderGrapes(eatenCount = 0) {
    const grid = document.getElementById('grapes-grid');
    if (!grid) return;
    let html = '';
    for (let i = 1; i <= 12; i++) {
      html += `<div class="grape-orb ${i <= eatenCount ? 'eaten' : ''}">🍇 ${i}</div>`;
    }
    grid.innerHTML = html;
  }

  function stopCampanadas() {
    campanadasTimers.forEach((t) => clearTimeout(t));
    campanadasTimers = [];
    renderGrapes(0);
    const st = document.getElementById('campanadas-status');
    const sub = document.getElementById('campanadas-sub');
    if (st) st.textContent = 'Listos para los Cuartos...';
    if (sub) sub.textContent = 'Pulsa "Empezar" cuando todos tengan las 12 uvas en la mano.';
  }

  function startCampanadas() {
    stopCampanadas();
    const st = document.getElementById('campanadas-status');
    const sub = document.getElementById('campanadas-sub');

    st.textContent = '🔔 ¡ATENCIÓN! BAJA LA BOLA...';
    sub.textContent = '¡Que alguien calle a Cristian durante los cuartos!';

    for (let q = 1; q <= 4; q++) {
      campanadasTimers.push(setTimeout(() => {
        st.textContent = `⏳ CUARTO ${q} DE 4 (¡AGUANTA!)`;
        sub.textContent = 'Todavía NO se comen uvas...';
        window.NYE_FX.playBell('cuarto');
      }, q * 1000));
    }

    const startOffset = 5600;
    for (let c = 1; c <= 12; c++) {
      campanadasTimers.push(setTimeout(() => {
        renderGrapes(c);
        window.NYE_FX.playBell('campanada');
        if (c < 12) {
          st.textContent = `🍇 ¡CAMPANADA ${c}!`;
          sub.textContent = c === 6 ? '¡Mitad del camino, mastica rápido!' : `Uva ${c} de 12`;
        } else {
          st.textContent = '🥂 ¡¡¡FELIZ AÑO NUEVO 2027!!! 🎆';
          sub.textContent = '¡Besos, abrazos, cava y a darlo todo en el Karaoke Vol. 2!';
          window.NYE_FX.launchFireworksShow(8);
          showToast('🥂', '¡FELIZ 2027, EQUIPO!');
        }
      }, startOffset + (c - 1) * 1550));
    }
  }

  /* =========================================================
     8. RENDER ALL & EVENT BINDING
     ========================================================= */
  function renderAll() {
    renderNavUser();
    renderUserPicker();
    renderHeroStats();
    renderHomeBadges();
    renderTimeline();
    renderTapasModal();
    renderSquad();
    renderDrinksSection();
    renderCocktails();
    renderKaraoke();
    renderBoardGames();
    renderTimeCapsule();
    populateGuestSelects();
  }

  let pendingTapaPhotoFile = null;
  let pendingTapaPhotoPreviewUrl = '';
  let tapaPhotoRemoved = false;

  function setTapaPhotoPreview(src) {
    const wrap = document.getElementById('tapa-photo-preview-wrap');
    const img = document.getElementById('tapa-photo-preview');
    const pickText = document.getElementById('tapa-photo-pick-text');
    if (!wrap || !img) return;
    if (src) {
      img.src = src;
      wrap.style.display = 'flex';
      if (pickText) pickText.textContent = 'Cambiar foto';
    } else {
      img.src = '';
      wrap.style.display = 'none';
      if (pickText) pickText.textContent = 'Seleccionar o hacer foto';
    }
  }

  function openRegisterTapaModal() {
    const user = getActiveUser();
    if (!user) {
      showToast('i', 'Primero elige qué invitado eres para registrar tu tapa.');
      openModal('modal-user-picker');
      return;
    }
    const existing = getTapaByGuest(user.id);
    pendingTapaPhotoFile = null;
    pendingTapaPhotoPreviewUrl = existing && existing.photoUrl ? existing.photoUrl : '';
    tapaPhotoRemoved = false;

    const titleEl = document.getElementById('register-tapa-modal-title');
    const subEl = document.getElementById('register-tapa-modal-sub');
    const nameEl = document.getElementById('tapa-name');
    const descEl = document.getElementById('tapa-desc');
    const fileEl = document.getElementById('tapa-photo-input');
    const delBtn = document.getElementById('btn-delete-my-tapa');

    if (titleEl) titleEl.textContent = existing ? 'Editar tu tapa' : 'Registrar tu tapa';
    if (subEl) subEl.textContent = `Participante: ${user.name} · Opcional, puedes editarla o quitarla cuando quieras.`;
    if (nameEl) nameEl.value = existing ? existing.name : '';
    if (descEl) descEl.value = existing ? (existing.description || '') : '';
    if (fileEl) fileEl.value = '';
    if (delBtn) delBtn.style.display = existing ? 'inline-flex' : 'none';
    setTapaPhotoPreview(pendingTapaPhotoPreviewUrl);

    openModal('modal-register-tapa');
  }

  function renderTapasModal() {
    const grid = document.getElementById('tapas-cards-grid');
    if (!grid) return;
    const countEl = document.getElementById('tapas-modal-count');
    const hintEl = document.getElementById('tapas-modal-user-hint');
    const regBtn = document.getElementById('btn-tapas-modal-register');

    const tapas = Array.isArray(state.tapas) ? [...state.tapas] : [];
    tapas.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));

    const user = getActiveUser();
    const myTapa = user ? getTapaByGuest(user.id) : null;

    if (countEl) {
      countEl.textContent = tapas.length === 1
        ? `1 tapa registrada de ${state.guests.length} invitados`
        : `${tapas.length} tapas registradas de ${state.guests.length} invitados`;
    }
    if (hintEl) {
      hintEl.textContent = myTapa
        ? `Tu tapa registrada: ${myTapa.name}`
        : 'Cada invitado puede registrar una tapa opcional para compartir antes de la cena.';
    }
    if (regBtn) {
      regBtn.textContent = myTapa ? 'Editar tu tapa' : 'Registrar tu tapa';
    }

    if (!tapas.length) {
      grid.innerHTML = `
        <div class="tapas-empty-state">
          <div class="tapas-empty-title">Todavía no hay tapas registradas</div>
          <p class="tapas-empty-sub">Nadie ha apuntado aún su tapa para antes de la cena. Puedes ser el primero o esperar a decidirlo.</p>
          <button type="button" class="btn btn-gold btn-xs" data-open-register-tapa="true">Registrar tu tapa</button>
        </div>
      `;
      return;
    }

    grid.innerHTML = tapas.map((t) => {
      const guest = getGuestById(t.guestId);
      const isMine = Boolean(currentUserId && t.guestId === currentUserId);
      const initial = (t.name || 'T').trim().charAt(0).toUpperCase();
      return `
        <article class="tapa-card ${isMine ? 'is-mine' : ''}">
          ${t.photoUrl
            ? `<button type="button" class="tapa-card-media has-photo" data-zoom-tapa-photo="${esc(t.guestId)}" title="Ver foto en grande">
                <img src="${esc(t.photoUrl)}" alt="${esc(t.name)}" loading="lazy" />
              </button>`
            : `<div class="tapa-card-media no-photo">
                <span class="tapa-card-monogram">${esc(initial)}</span>
                <span class="tapa-card-nophoto-label">Sin foto</span>
              </div>`}
          <div class="tapa-card-body">
            <div class="tapa-card-author-row">
              <span class="tapa-card-author">${esc(guest ? guest.name : 'Invitado')}</span>
              ${isMine ? '<span class="tapa-mine-tag">Tu tapa</span>' : ''}
            </div>
            <h4 class="tapa-card-title">${esc(t.name)}</h4>
            ${t.description ? `<p class="tapa-card-desc">${esc(t.description)}</p>` : ''}
            ${isMine ? `
              <div class="tapa-card-footer">
                <button type="button" class="btn btn-glass btn-xs" data-open-register-tapa="true">Editar</button>
              </div>
            ` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  function openEditOwnCocktailModal(cocktail) {
    const user = getActiveUser();
    if (!user) {
      showToast('👋', 'Primero elige qué invitado eres para editar tu cóctel.');
      openModal('modal-user-picker');
      return;
    }
    const target = cocktail || getCocktailByGuest(user.id);
    if (!target) return;
    if (target.guestId !== user.id) {
      showToast('🔒', `Solo puedes editar tu propio cóctel (${user.name}).`);
      return;
    }
    document.getElementById('edit-cocktail-id').value = target.id;
    const titleEl = document.getElementById('edit-cocktail-modal-title');
    if (titleEl) titleEl.textContent = `🍹 Editar tu Cóctel (${user.emoji} ${user.name})`;
    const nameInput = document.getElementById('ec-name');
    const ingInput = document.getElementById('ec-ingredients');
    const vibeInput = document.getElementById('ec-vibe');
    if (target.isPlaceholder) {
      nameInput.value = '';
      nameInput.placeholder = 'Rellena aquí el nombre de tu cóctel...';
      ingInput.value = '';
      ingInput.placeholder = 'Rellena aquí los ingredientes y el toque secreto...';
      vibeInput.value = '';
    } else {
      nameInput.value = target.name;
      ingInput.value = target.ingredients;
      vibeInput.value = target.vibe;
    }
    openModal('modal-edit-cocktail');
  }

  function bindEvents() {
    // SPA View Navigation (all [data-nav-view] links, tiles, back buttons, bottom nav)
    document.addEventListener('click', (e) => {
      const navTrigger = e.target.closest('[data-nav-view]');
      if (!navTrigger) return;
      e.preventDefault();
      navigateToView(navTrigger.dataset.navView);
    });

    window.addEventListener('hashchange', () => {
      const hashView = (window.location.hash || '').replace(/^#/, '');
      if (VALID_VIEWS.includes(hashView) && hashView !== activeViewId) {
        navigateToView(hashView, false);
      }
    });
    // User Switcher in Navbar
    document.getElementById('btn-switch-user').addEventListener('click', () => {
      renderUserPicker();
      openModal('modal-user-picker');
    });

    document.getElementById('user-picker-grid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-select-user]');
      if (!card) return;
      selectUser(card.dataset.selectUser, true);
    });

    // Check my pending drinks button
    document.getElementById('btn-check-my-drinks').addEventListener('click', () => {
      const user = getActiveUser();
      if (!user) {
        openModal('modal-user-picker');
        return;
      }
      openPendingDrinksPopup(user.id, true);
    });

    // Complete a pending drink (works both inside popup and global board)
    function handleCompleteDrinkClick(e) {
      const btn = e.target.closest('[data-complete-drink]');
      if (!btn) return;
      const drink = state.pendingDrinks.find((d) => d.id === btn.dataset.completeDrink);
      if (!drink || drink.status === 'done') return;
      drink.status = 'done';
      saveState();
      renderAll();
      window.NYE_FX.confettiPop();
      const target = getGuestById(drink.toGuestId);
      showToast('🍻', `¡Trago cumplido por ${target.name}! ¡Ole!`);
      if (document.getElementById('modal-pending-drinks').classList.contains('open')) {
        openPendingDrinksPopup(drink.toGuestId, true);
      }
    }
    document.getElementById('my-pending-drinks-list').addEventListener('click', handleCompleteDrinkClick);
    document.getElementById('global-pending-drinks').addEventListener('click', handleCompleteDrinkClick);

    // Drink shop card selection
    document.getElementById('drink-shop-grid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-select-drink]');
      if (!card) return;
      selectedDrinkId = card.dataset.selectDrink;
      renderDrinksSection();
    });

    // Send drink submit
    document.getElementById('form-send-drink').addEventListener('submit', (e) => {
      e.preventDefault();
      const user = getActiveUser();
      if (!user) {
        showToast('👋', 'Primero elige qué invitado eres.');
        openModal('modal-user-picker');
        return;
      }
      const drinkItem = state.drinkShop.find((i) => i.id === selectedDrinkId) || state.drinkShop[0];
      if ((user.points || 0) < drinkItem.cost) {
        showToast('💸', `Necesitas ${drinkItem.cost} pts y tienes ${user.points || 0} pts. ¡Gana actividades!`);
        return;
      }
      const targetId = document.getElementById('drink-target-select').value;
      const target = getGuestById(targetId);
      const message = document.getElementById('drink-message-input').value.trim();

      user.points -= drinkItem.cost;
      state.pendingDrinks.unshift({
        id: 'pd-' + Date.now(),
        toGuestId: target.id,
        fromGuestId: user.id,
        drinkName: drinkItem.name,
        drinkEmoji: drinkItem.emoji,
        message,
        status: 'pending',
        createdAt: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
      });

      saveState();
      renderAll();
      document.getElementById('drink-message-input').value = '';
      window.NYE_FX.confettiPop();
      showToast('🍻', `¡Has enviado "${drinkItem.name}" a ${target.name}! Le saldrá aviso al entrar.`);
    });

    // Countdown target toggle
    document.querySelectorAll('.countdown-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.countdown-toggle-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        countdownTarget = btn.dataset.target;
        updateCountdown();
      });
    });

    // Global buttons
    const launchFireworksAction = () => {
      window.NYE_FX.launchFireworksShow(6);
      showToast('🎆', '¡Modo Fiesta activado! Feliz Nochevieja 2026→2027');
    };
    document.getElementById('btn-launch-fireworks')?.addEventListener('click', launchFireworksAction);
    document.getElementById('btn-home-fireworks')?.addEventListener('click', launchFireworksAction);

    document.getElementById('btn-quick-vip')?.addEventListener('click', () => {
      renderVipPass(currentUserId || activeVipGuestId);
      openModal('modal-vip');
    });

    const openCampanadasAction = () => {
      renderGrapes(0);
      openModal('modal-campanadas');
    };
    document.getElementById('btn-open-campanadas')?.addEventListener('click', openCampanadasAction);
    document.getElementById('btn-home-campanadas')?.addEventListener('click', openCampanadasAction);
    document.getElementById('btn-tile-campanadas')?.addEventListener('click', openCampanadasAction);

    document.getElementById('btn-start-campanadas').addEventListener('click', startCampanadas);
    document.getElementById('btn-stop-campanadas').addEventListener('click', stopCampanadas);

    document.getElementById('btn-open-settings')?.addEventListener('click', () => {
      if (!isAdminBisent()) return;
      openModal('modal-settings');
    });
    document.getElementById('btn-add-plan')?.addEventListener('click', () => openModal('modal-add-plan'));

    // Close modals
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });

    // Timeline filter pills
    document.querySelectorAll('#timeline-filters .filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#timeline-filters .filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        timelineFilter = btn.dataset.filter;
        renderTimeline();
      });
    });

    // Timeline delegated clicks
    document.getElementById('timeline-list').addEventListener('click', (e) => {
      const openRegTapaBtn = e.target.closest('[data-open-register-tapa]');
      if (openRegTapaBtn) {
        openRegisterTapaModal();
        return;
      }

      const openViewTapasBtn = e.target.closest('[data-open-view-tapas]');
      if (openViewTapasBtn) {
        renderTapasModal();
        openModal('modal-view-tapas');
        return;
      }

      const completeBtn = e.target.closest('[data-open-complete]');
      if (completeBtn) {
        const plan = state.schedule.find((p) => p.id === completeBtn.dataset.openComplete);
        if (!plan) return;
        document.getElementById('ca-plan-id').value = plan.id;
        document.getElementById('complete-activity-name').innerHTML = `Actividad: <strong style="color:var(--gold-300);">${esc(plan.emoji)} ${esc(plan.title)}</strong>`;
        populateGuestSelects();
        if (plan.winnerId) document.getElementById('ca-winner').value = plan.winnerId;
        if (plan.runnerUpId) document.getElementById('ca-runnerup').value = plan.runnerUpId;
        openModal('modal-complete-activity');
        return;
      }

      const cycleBtn = e.target.closest('[data-cycle-plan]');
      if (cycleBtn) {
        const plan = state.schedule.find((p) => p.id === cycleBtn.dataset.cyclePlan);
        if (plan) {
          const order = ['pending', 'live', 'done'];
          const next = order[(order.indexOf(plan.status) + 1) % order.length];
          if (next === 'live') {
            state.schedule.forEach((p) => { if (p.status === 'live') p.status = 'done'; });
          }
          plan.status = next;
          saveState();
          renderTimeline();
          renderHeroStats();
          if (next === 'done' && !plan.pointsAwarded) {
            document.getElementById('ca-plan-id').value = plan.id;
            document.getElementById('complete-activity-name').innerHTML = `Actividad completada: <strong style="color:var(--gold-300);">${esc(plan.emoji)} ${esc(plan.title)}</strong>`;
            populateGuestSelects();
            openModal('modal-complete-activity');
          } else if (next === 'live') {
            showToast('🔥', `¡En curso ahora: ${plan.title}!`);
          }
        }
        return;
      }

      const rateBtn = e.target.closest('[data-paella-rate]');
      if (rateBtn) {
        state.paellaRating = Number(rateBtn.dataset.paellaRate);
        saveState();
        renderTimeline();
        if (state.paellaRating === 5) {
          window.NYE_FX.confettiPop();
          showToast('🥘', '¡5/5! ¡Koki desatado y estrella Michelin!');
        } else {
          showToast('🥘', `Socarrat valorado con ${state.paellaRating}/5`);
        }
        return;
      }

      const delBtn = e.target.closest('[data-delete-plan]');
      if (delBtn) {
        state.schedule = state.schedule.filter((p) => p.id !== delBtn.dataset.deletePlan);
        saveState();
        renderTimeline();
        renderHeroStats();
        showToast('🗑️', 'Plan eliminado del cronograma');
      }
    });

    // Complete Activity & Award Points submit
    document.getElementById('form-complete-activity').addEventListener('submit', (e) => {
      e.preventDefault();
      const planId = document.getElementById('ca-plan-id').value;
      const plan = state.schedule.find((p) => p.id === planId);
      if (!plan) return;

      const winnerId = document.getElementById('ca-winner').value;
      const runnerUpId = document.getElementById('ca-runnerup').value;
      const everyoneBonus = document.getElementById('ca-everyone-bonus').checked;

      const winner = getGuestById(winnerId);
      const runnerUp = runnerUpId && runnerUpId !== winnerId ? getGuestById(runnerUpId) : null;

      if (!plan.pointsAwarded) {
        winner.points = (winner.points || 0) + 50;
        if (runnerUp) runnerUp.points = (runnerUp.points || 0) + 25;
        if (everyoneBonus) {
          state.guests.forEach((g) => {
            if (g.id !== winner.id && (!runnerUp || g.id !== runnerUp.id)) {
              g.points = (g.points || 0) + 10;
            }
          });
        }
        plan.pointsAwarded = true;
      }

      plan.status = 'done';
      plan.winnerId = winner.id;
      plan.runnerUpId = runnerUp ? runnerUp.id : null;

      saveState();
      renderAll();
      closeModal('modal-complete-activity');
      window.NYE_FX.launchFireworksShow(4);
      showToast('🏆', `¡${winner.name} gana +50 pts${runnerUp ? ` y ${runnerUp.name} +25 pts` : ''}!`);
    });

    // Tapas modal & form events
    document.getElementById('btn-tapas-modal-register')?.addEventListener('click', () => {
      closeModal('modal-view-tapas');
      openRegisterTapaModal();
    });

    document.getElementById('tapas-cards-grid')?.addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-open-register-tapa]');
      if (editBtn) {
        closeModal('modal-view-tapas');
        openRegisterTapaModal();
        return;
      }

      const zoomBtn = e.target.closest('[data-zoom-tapa-photo]');
      if (zoomBtn) {
        const tapa = getTapaByGuest(zoomBtn.dataset.zoomTapaPhoto);
        if (!tapa || !tapa.photoUrl) return;
        const guest = getGuestById(tapa.guestId);
        const imgEl = document.getElementById('tapa-zoom-img');
        const titleEl = document.getElementById('tapa-zoom-title');
        const authorEl = document.getElementById('tapa-zoom-author');
        if (imgEl) imgEl.src = tapa.photoUrl;
        if (titleEl) titleEl.textContent = tapa.name;
        if (authorEl) authorEl.textContent = guest ? `Por ${guest.name}` : '';
        openModal('modal-tapa-photo-zoom');
      }
    });

    document.getElementById('tapa-photo-input')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (!/^image\//i.test(file.type || '')) {
        showToast('!', 'Selecciona un archivo de imagen válido.');
        e.target.value = '';
        return;
      }
      pendingTapaPhotoFile = file;
      tapaPhotoRemoved = false;
      try {
        const preview = await compressTapaImage(file, 900, 0.8);
        pendingTapaPhotoPreviewUrl = preview;
        setTapaPhotoPreview(preview);
      } catch (_) {
        showToast('!', 'No se pudo cargar la vista previa de la foto.');
      }
    });

    document.getElementById('btn-remove-tapa-photo')?.addEventListener('click', () => {
      pendingTapaPhotoFile = null;
      pendingTapaPhotoPreviewUrl = '';
      tapaPhotoRemoved = true;
      const fileEl = document.getElementById('tapa-photo-input');
      if (fileEl) fileEl.value = '';
      setTapaPhotoPreview('');
    });

    document.getElementById('btn-delete-my-tapa')?.addEventListener('click', () => {
      const user = getActiveUser();
      if (!user) return;
      if (!Array.isArray(state.tapas)) state.tapas = [];
      state.tapas = state.tapas.filter((t) => t.guestId !== user.id);
      saveState();
      renderTimeline();
      renderTapasModal();
      closeModal('modal-register-tapa');
      showToast('✓', 'Tu tapa se ha quitado de la carta.');
    });

    document.getElementById('form-register-tapa')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = getActiveUser();
      if (!user) {
        showToast('i', 'Primero elige qué invitado eres.');
        openModal('modal-user-picker');
        return;
      }
      const name = (document.getElementById('tapa-name')?.value || '').trim();
      const description = (document.getElementById('tapa-desc')?.value || '').trim();
      if (!name) return;

      const submitBtn = document.getElementById('btn-submit-tapa');
      const prevBtnText = submitBtn ? submitBtn.textContent : 'Guardar tapa';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = pendingTapaPhotoFile ? 'Subiendo foto...' : 'Guardando...';
      }

      try {
        const existing = getTapaByGuest(user.id);
        let photoUrl = tapaPhotoRemoved ? '' : (existing && existing.photoUrl ? existing.photoUrl : '');

        if (pendingTapaPhotoFile) {
          const compressed = await compressTapaImage(pendingTapaPhotoFile, 1200, 0.82);
          if (IS_HTTP_SERVER) {
            const resp = await fetch('/api/tapas/photo', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ dataUrl: compressed, guestId: user.id })
            });
            const data = await resp.json();
            if (!resp.ok || !data.ok || !data.url) {
              throw new Error(data.error || 'No se pudo subir la foto');
            }
            photoUrl = data.url;
          } else {
            photoUrl = await compressTapaImage(pendingTapaPhotoFile, 640, 0.72);
          }
        }

        if (!Array.isArray(state.tapas)) state.tapas = [];
        const record = {
          id: 'tapa-' + user.id,
          guestId: user.id,
          name,
          description,
          photoUrl,
          updatedAt: Date.now()
        };
        const idx = state.tapas.findIndex((t) => t.guestId === user.id);
        if (idx >= 0) state.tapas[idx] = record;
        else state.tapas.push(record);

        saveState();
        renderTimeline();
        renderTapasModal();
        closeModal('modal-register-tapa');
        showToast('✓', `Tapa "${name}" guardada en la carta.`);
      } catch (err) {
        showToast('!', err && err.message ? err.message : 'Error al guardar la tapa.');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = prevBtnText;
        }
      }
    });

    // Add plan form
    document.getElementById('form-add-plan').addEventListener('submit', (e) => {
      e.preventDefault();
      const newPlan = {
        id: 'plan-' + Date.now(),
        time: document.getElementById('p-time').value.trim(),
        emoji: document.getElementById('p-emoji').value.trim() || '🎉',
        title: document.getElementById('p-title').value.trim(),
        desc: document.getElementById('p-desc').value.trim(),
        category: document.getElementById('p-cat').value,
        host: document.getElementById('p-host').value.trim() || 'Todos',
        status: 'pending',
        isPaella: false,
        winnerId: null,
        runnerUpId: null,
        pointsAwarded: false,
        custom: true
      };
      state.schedule.push(newPlan);
      saveState();
      renderTimeline();
      renderHeroStats();
      e.target.reset();
      closeModal('modal-add-plan');
      window.NYE_FX.confettiPop();
      showToast('🗓️', `¡"${newPlan.title}" añadido al planning!`);
    });

    // Squad delegated clicks
    document.getElementById('squad-grid').addEventListener('click', (e) => {
      const rsvpBtn = e.target.closest('[data-toggle-rsvp]');
      if (rsvpBtn) {
        const g = getGuestById(rsvpBtn.dataset.toggleRsvp);
        g.rsvp = g.rsvp === 'confirmed' ? 'maybe' : 'confirmed';
        saveState();
        renderSquad();
        renderHeroStats();
        showToast(g.rsvp === 'confirmed' ? '✅' : '🤔', `${g.name}: ${g.rsvp === 'confirmed' ? '¡Confirmadísimo!' : 'En duda (¡convencedle!)'}`);
        return;
      }

      const vipBtn = e.target.closest('[data-open-vip]');
      if (vipBtn) {
        renderVipPass(vipBtn.dataset.openVip);
        openModal('modal-vip');
        return;
      }

      const quickDrinkBtn = e.target.closest('[data-quick-drink-to]');
      if (quickDrinkBtn) {
        const targetId = quickDrinkBtn.dataset.quickDrinkTo;
        const targetSel = document.getElementById('drink-target-select');
        if (targetSel) targetSel.value = targetId;
        navigateToView('tragos');
        showToast('🍻', `Objetivo fijado: ${getGuestById(targetId).name}. ¡Elige el trago!`);
        return;
      }

      const applaudBtn = e.target.closest('[data-applaud-vicen]');
      if (applaudBtn) {
        state.vicenOvations = (state.vicenOvations || 0) + 1;
        saveState();
        renderSquad();
        const praises = [
          '¡HISTÓRICO! Bisent lo ha vuelto a clavar 🏆',
          'Qué web más increíble ha hecho este señor 👏',
          '100% objetivo: Bisent es el puto amo absoluto',
          'Ovación en pie de todo el salón para Bisent Sargues 🔥'
        ];
        showToast('🏆', praises[state.vicenOvations % praises.length]);
        window.NYE_FX.confettiPop(e.clientX, e.clientY);
        return;
      }

      const chapaBtn = e.target.closest('[data-chapa-cristian]');
      if (chapaBtn) {
        state.cristianChapas = (state.cristianChapas || 0) + 1;
        saveState();
        renderSquad();
        const lines = [
          'Cristian lleva 22 minutos sin respirar hablando 🗣️',
          '¡Alarma de chapa! Se recomienda rellenar la copa',
          'Cristian acaba de empezar otra historia con "A ver, es que..."',
          'Récord mundial de palabras por minuto superado 🎙️'
        ];
        showToast('🗣️', lines[state.cristianChapas % lines.length]);
        return;
      }

      const treatBtn = e.target.closest('[data-treat-josito]');
      if (treatBtn) {
        state.jositoTreats += 1;
        saveState();
        renderSquad();
        const barks = ['¡GUAU! 🐶✨', '¡Woof! Buen chico certificado', '¡Josito mueve la cola felizmente!', 'Esther aprueba esta chuche 👑'];
        showToast('🦴', barks[state.jositoTreats % barks.length]);
        window.NYE_FX.confettiPop(e.clientX, e.clientY);
        return;
      }
    });

    // VIP Pass modal actions
    document.getElementById('vip-guest-select').addEventListener('change', (e) => {
      renderVipPass(e.target.value);
    });

    document.getElementById('btn-celebrate-vip').addEventListener('click', () => {
      window.NYE_FX.launchFireworksShow(4);
    });

    document.getElementById('btn-copy-invite').addEventListener('click', () => {
      const g = getGuestById(activeVipGuestId);
      const cocktail = getCocktailByGuest(g.id);
      const text = `🥂 INVITACIÓN VIP NOCHEVIEJA 2026 → 2027 🥂\n` +
        `Invitado/a: ${g.emoji} ${g.name} (${g.alias})\n` +
        `📅 31 de diciembre • Desde las 13:30h\n` +
        `🥘 Paella Legendaria de Koki (en modo desatado)\n` +
        `🎲 Juegos de mesa + ⭐ Puntos para mandar tragos\n` +
        `🍸 Tu cóctel en concurso: ${cocktail ? cocktail.name : 'Sorpresa'}\n` +
        `🍇 ¡12 Campanadas y a por 2027!`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          showToast('📋', '¡Invitación copiada! Lista para pegar en WhatsApp');
        }).catch(() => showToast('ℹ️', 'No se pudo acceder al portapapeles automático.'));
      } else {
        showToast('ℹ️', 'Haz captura de tu Pase VIP para enviarlo por WhatsApp.');
      }
    });

    // Cocktail tabs
    document.querySelectorAll('[data-cocktail-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-cocktail-tab]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.cocktailTab;
        document.getElementById('cocktail-tab-carta').style.display = tab === 'carta' ? 'block' : 'none';
        document.getElementById('cocktail-tab-gala').style.display = tab === 'gala' ? 'block' : 'none';
      });
    });

    document.getElementById('btn-reveal-gala').addEventListener('click', () => {
      document.querySelectorAll('[data-cocktail-tab]').forEach((b) => {
        b.classList.toggle('active', b.dataset.cocktailTab === 'gala');
      });
      document.getElementById('cocktail-tab-carta').style.display = 'none';
      document.getElementById('cocktail-tab-gala').style.display = 'block';
      document.getElementById('gala-stage').scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.NYE_FX.launchFireworksShow(6);
      showToast('🏆', '¡Bienvenidos a Los Óscar del Cóctel 2026!');
    });

    document.getElementById('btn-edit-my-cocktail')?.addEventListener('click', () => {
      openEditOwnCocktailModal(null);
    });

    // Cocktail card actions
    document.getElementById('cocktails-grid').addEventListener('click', (e) => {
      const voteBtn = e.target.closest('[data-vote-cocktail]');
      if (voteBtn) {
        const c = state.cocktails.find((x) => x.id === voteBtn.dataset.voteCocktail);
        if (!c) return;
        const g = getGuestById(c.guestId);
        document.getElementById('vote-cocktail-id').value = c.id;
        document.getElementById('vote-modal-title').textContent = `🍸 Puntuar "${c.name}" (${g.name})`;
        populateGuestSelects();
        openModal('modal-vote-cocktail');
        return;
      }

      const editBtn = e.target.closest('[data-edit-cocktail]');
      if (editBtn) {
        const c = state.cocktails.find((x) => x.id === editBtn.dataset.editCocktail);
        if (!c) return;
        openEditOwnCocktailModal(c);
      }
    });

    ['sabor', 'estetica', 'originalidad', 'peligro'].forEach((key) => {
      const range = document.getElementById(`range-${key}`);
      const val = document.getElementById(`val-${key}`);
      if (range && val) {
        range.addEventListener('input', () => { val.textContent = range.value; });
      }
    });

    document.getElementById('form-vote-cocktail').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('vote-cocktail-id').value;
      const c = state.cocktails.find((x) => x.id === id);
      if (!c) return;
      const voter = document.getElementById('vote-voter').value;
      const newVote = {
        voter,
        sabor: Number(document.getElementById('range-sabor').value),
        estetica: Number(document.getElementById('range-estetica').value),
        originalidad: Number(document.getElementById('range-originalidad').value),
        peligro: Number(document.getElementById('range-peligro').value)
      };
      if (c.votes.length === 1 && c.votes[0].voter === 'Demo Inicial') {
        c.votes = [newVote];
      } else {
        const existingIdx = c.votes.findIndex((v) => v.voter === voter);
        if (existingIdx >= 0) c.votes[existingIdx] = newVote;
        else c.votes.push(newVote);
      }
      saveState();
      renderCocktails();
      closeModal('modal-vote-cocktail');
      window.NYE_FX.confettiPop();
      showToast('🍸', `¡Voto de ${voter} registrado para "${c.name}"!`);
    });

    document.getElementById('form-edit-cocktail').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('edit-cocktail-id').value;
      const c = state.cocktails.find((x) => x.id === id);
      if (!c) return;
      if (!currentUserId || c.guestId !== currentUserId) {
        showToast('🔒', 'Solo puedes editar tu propio cóctel.');
        closeModal('modal-edit-cocktail');
        return;
      }
      c.name = document.getElementById('ec-name').value.trim();
      c.ingredients = document.getElementById('ec-ingredients').value.trim();
      c.vibe = document.getElementById('ec-vibe').value.trim() || 'De Autor 🍸';
      c.isPlaceholder = false;
      saveState();
      renderCocktails();
      renderSquad();
      closeModal('modal-edit-cocktail');
      showToast('💾', `Tu cóctel "${c.name}" ha quedado guardado`);
    });

    // Activity tabs (Duelo SingStar vs Karaoke Libre vs Board Games)
    document.querySelectorAll('[data-activity-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-activity-tab]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.activityTab;
        const dueloEl = document.getElementById('activity-tab-duelo');
        const karaokeEl = document.getElementById('activity-tab-karaoke');
        const juegosEl = document.getElementById('activity-tab-juegos');
        if (dueloEl) dueloEl.style.display = tab === 'duelo' ? 'flex' : 'none';
        if (karaokeEl) karaokeEl.style.display = tab === 'karaoke' ? 'flex' : 'none';
        if (juegosEl) juegosEl.style.display = tab === 'juegos' ? 'grid' : 'none';
      });
    });

    const karaokeSearchInput = document.getElementById('karaoke-search-input');
    const triggerKaraokeSearch = (immediate) => {
      karaokeSearchQuery = karaokeSearchInput.value;
      clearTimeout(searchDebounceTimer);
      renderKaraoke();
      const q = karaokeSearchQuery.trim();
      if (q.length < 2) {
        apiSearchResults = [];
        apiSearchLoading = false;
        renderKaraokeCatalogMatches();
        return;
      }
      if (immediate) {
        searchSongsAPI(q);
      } else {
        apiSearchLoading = true;
        renderKaraokeCatalogMatches();
        searchDebounceTimer = setTimeout(() => searchSongsAPI(q), 220);
      }
    };

    karaokeSearchInput.addEventListener('input', () => triggerKaraokeSearch(false));

    document.getElementById('form-karaoke-search').addEventListener('submit', (e) => {
      e.preventDefault();
      triggerKaraokeSearch(true);
    });

    // Local Karaoke Server ping & URL config
    document.getElementById('btn-ping-karaoke').addEventListener('click', () => {
      checkKaraokeServerStatus(true);
    });

    document.getElementById('btn-save-karaoke-url').addEventListener('click', () => {
      const input = document.getElementById('settings-karaoke-url');
      const val = (input.value || '').trim().replace(/\/+$/, '');
      if (!val || !/^https?:\/\//i.test(val)) {
        showToast('⚠️', 'Introduce una URL válida (ej. http://localhost:5555)');
        return;
      }
      state.karaokeServerUrl = val;
      saveState();
      renderKaraoke();
      checkKaraokeServerStatus(true);
      showToast('🎤', `URL de Karaoke Local guardada: ${val}`);
    });

    // Spotify Playlist / Profile link form & clear
    document.getElementById('form-spotify-link').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('spotify-url-input');
      const url = (input.value || '').trim();
      if (!url) {
        state.spotifyUrl = '';
        saveState();
        renderSpotifyPanel();
        showToast('🗑️', 'Enlace de Spotify eliminado');
        return;
      }
      if (!/^https?:\/\/.*spotify\.com/i.test(url)) {
        showToast('⚠️', 'Pega un enlace válido de Spotify (https://open.spotify.com/...)');
        return;
      }
      state.spotifyUrl = url;
      saveState();
      renderSpotifyPanel();
      window.NYE_FX.confettiPop();
      showToast('💚', '¡Enlace de Spotify guardado y listo para la fiesta!');
    });

    document.getElementById('spotify-embed-container').addEventListener('click', (e) => {
      if (e.target.closest('#btn-clear-spotify')) {
        state.spotifyUrl = '';
        saveState();
        renderSpotifyPanel();
        showToast('🗑️', 'Enlace de Spotify quitado');
      }
    });

    // Quick add & preview audio from API search results
    document.getElementById('karaoke-catalog-results').addEventListener('click', (e) => {
      const previewBtn = e.target.closest('[data-preview-audio]');
      if (previewBtn) {
        toggleAudioPreview(previewBtn.dataset.previewAudio);
        return;
      }

      const btn = e.target.closest('[data-quick-add-song]');
      if (!btn) return;
      const song = btn.dataset.quickAddSong;
      const artist = btn.dataset.quickAddArtist;
      const artwork = btn.dataset.quickAddArtwork || '';
      const previewUrl = btn.dataset.quickAddPreview || '';
      const user = getActiveUser();
      const singer = user ? user.name : 'Todos a coro';

      state.karaoke.push({
        id: 'k-' + Date.now(),
        song,
        artist,
        artwork,
        previewUrl,
        singer,
        sung: false,
        rating: null,
        twist: null
      });
      karaokeSearchQuery = '';
      apiSearchResults = [];
      karaokeSearchInput.value = '';
      saveState();
      renderKaraoke();
      renderHeroStats();
      window.NYE_FX.confettiPop();
      showToast('🎤', `"${song}" añadida a la cola del Karaoke (${singer})`);
    });

    // Karaoke Pro Roulette modal openers & spinner
    const openKaraokeRoulette = () => {
      lastKaraokeSpin = null;
      document.getElementById('btn-accept-karaoke-spin').disabled = true;
      openModal('modal-karaoke-roulette');
    };
    document.getElementById('btn-open-karaoke-roulette').addEventListener('click', openKaraokeRoulette);
    document.getElementById('btn-karaoke-roulette-inline').addEventListener('click', openKaraokeRoulette);
    document.getElementById('btn-spin-karaoke-slots').addEventListener('click', spinKaraokeSlotRoulette);

    document.getElementById('btn-accept-karaoke-spin').addEventListener('click', () => {
      if (!lastKaraokeSpin) return;
      state.karaoke.push({
        id: 'k-' + Date.now(),
        song: lastKaraokeSpin.song,
        artist: lastKaraokeSpin.artist,
        singer: lastKaraokeSpin.singer,
        sung: false,
        rating: null,
        twist: lastKaraokeSpin.twist
      });
      saveState();
      renderKaraoke();
      renderHeroStats();
      closeModal('modal-karaoke-roulette');
      window.NYE_FX.confettiPop();
      showToast('🎰', `¡Temazo de ruleta metido en la cola del Karaoke!`);
    });

    // Karaoke manual add song
    document.getElementById('form-add-karaoke').addEventListener('submit', (e) => {
      e.preventDefault();
      const song = document.getElementById('k-song').value.trim();
      const artist = document.getElementById('k-artist').value.trim();
      const singer = document.getElementById('k-singer').value;
      state.karaoke.push({
        id: 'k-' + Date.now(),
        song,
        artist,
        singer,
        sung: false,
        rating: null,
        twist: null
      });
      saveState();
      renderKaraoke();
      renderHeroStats();
      e.target.reset();
      populateGuestSelects();
      showToast('🎤', `"${song}" añadida a la cola del Karaoke`);
    });

    // Karaoke item actions
    document.getElementById('karaoke-list').addEventListener('click', (e) => {
      const previewBtn = e.target.closest('[data-preview-audio]');
      if (previewBtn) {
        toggleAudioPreview(previewBtn.dataset.previewAudio);
        return;
      }

      const sungBtn = e.target.closest('[data-toggle-sung]');
      if (sungBtn) {
        const item = state.karaoke.find((k) => k.id === sungBtn.dataset.toggleSung);
        if (item) {
          item.sung = !item.sung;
          saveState();
          renderKaraoke();
          if (item.sung) window.NYE_FX.confettiPop();
        }
        return;
      }

      const rateBtn = e.target.closest('[data-rate-karaoke]');
      if (rateBtn) {
        const item = state.karaoke.find((k) => k.id === rateBtn.dataset.rateKaraoke);
        if (item) {
          const curIdx = KARAOKE_RATINGS.indexOf(item.rating);
          item.rating = KARAOKE_RATINGS[(curIdx + 1) % KARAOKE_RATINGS.length];
          saveState();
          renderKaraoke();
          if (item.rating) showToast('🏅', `${item.song}: ${item.rating}`);
        }
        return;
      }

      const delBtn = e.target.closest('[data-del-karaoke]');
      if (delBtn) {
        state.karaoke = state.karaoke.filter((k) => k.id !== delBtn.dataset.delKaraoke);
        saveState();
        renderKaraoke();
        renderHeroStats();
      }
    });

    // Board games upvote (optional if section is commented out)
    const gamesGridEl = document.getElementById('games-grid');
    if (gamesGridEl) {
      gamesGridEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-upvote-game]');
        if (!btn) return;
        const bg = state.boardGames.find((g) => g.id === btn.dataset.upvoteGame);
        if (bg) {
          bg.votes += 1;
          saveState();
          renderBoardGames();
          showToast('🎲', `+1 voto para ${bg.name}`);
        }
      });
    }

    // Add board game
    const formAddGameEl = document.getElementById('form-add-game');
    if (formAddGameEl) {
      formAddGameEl.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = document.getElementById('g-name').value.trim();
        const vibe = document.getElementById('g-vibe').value.trim() || 'Risas aseguradas';
        state.boardGames.push({ id: 'bg-' + Date.now(), name, vibe, votes: 1 });
        saveState();
        renderBoardGames();
        e.target.reset();
        showToast('🎲', `¡"${name}" añadido a la lista de juegos!`);
      });
    }

    // Log game win + award points to winner & runner-up
    const formLogWinEl = document.getElementById('form-log-win');
    if (formLogWinEl) {
      formLogWinEl.addEventListener('submit', (e) => {
        e.preventDefault();
        const guestId = document.getElementById('win-player').value;
        const runnerUpId = document.getElementById('win-runnerup').value;
        const game = document.getElementById('win-game').value;
        const winner = getGuestById(guestId);
        const runnerUp = runnerUpId && runnerUpId !== guestId ? getGuestById(runnerUpId) : null;

        winner.points = (winner.points || 0) + 30;
        if (runnerUp) runnerUp.points = (runnerUp.points || 0) + 15;

        state.gameWins.push({
          id: 'w-' + Date.now(),
          guestId: winner.id,
          runnerUpId: runnerUp ? runnerUp.id : null,
          game
        });

        saveState();
        renderAll();
        window.NYE_FX.confettiPop();
        showToast('🏆', `¡${winner.name} gana en ${game} (+30 pts)${runnerUp ? ` y ${runnerUp.name} subcampeón (+15 pts)` : ''}!`);
      });
    }

    // Chaos Roulette spin + custom challenge add (optional if section is commented out)
    const btnSpinWheelEl = document.getElementById('btn-spin-wheel');
    if (btnSpinWheelEl) {
      btnSpinWheelEl.addEventListener('click', () => {
        const resEl = document.getElementById('roulette-result');
        resEl.innerHTML = `<span style="color:var(--gold-300); font-weight:700;">🌀 Girando la Ruleta del Caos...</span>`;
        window.NYE_ROULETTE.spin((winnerText) => {
          resEl.innerHTML = `
            <span style="font-size:0.72rem; text-transform:uppercase; letter-spacing:0.1em; color:var(--magenta-400); font-weight:800;">⚡ RETO SELECCIONADO</span>
            <strong style="font-size:1.02rem; color:var(--text-primary);">${esc(winnerText)}</strong>
          `;
          window.NYE_FX.confettiPop();
          showToast('🎡', '¡Reto de la Ruleta del Caos listo!');
        });
      });
    }

    const formAddRouletteEl = document.getElementById('form-add-roulette');
    if (formAddRouletteEl) {
      formAddRouletteEl.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('input-new-challenge');
        const txt = input.value.trim();
        if (!txt) return;
        state.rouletteChallenges.push(txt);
        saveState();
        if (document.getElementById('roulette-canvas')) window.NYE_ROULETTE.setItems(state.rouletteChallenges);
        populateGuestSelects();
        input.value = '';
        showToast('🎡', '¡Nuevo reto añadido a la Ruleta del Caos!');
      });
    }

    // Time Capsule submit
    const formAddCapsuleEl = document.getElementById('form-add-capsule');
    if (formAddCapsuleEl) {
      formAddCapsuleEl.addEventListener('submit', (e) => {
        e.preventDefault();
        const author = document.getElementById('cap-author').value;
        const text = document.getElementById('cap-text').value.trim();
        if (!text) return;
        state.timeCapsule.unshift({
          id: 'cap-' + Date.now(),
          author,
          text,
          date: '31 Dic 2026'
        });
        saveState();
        renderTimeCapsule();
        document.getElementById('cap-text').value = '';
        window.NYE_FX.confettiPop();
        showToast('🔮', `Predicción de ${author} sellada para 2027`);
      });
    }

    // Export / Import / Reset to Zero / Restore Demo
    document.getElementById('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nochevieja-2026-backup-v3.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('💾', 'Archivo nochevieja-2026-backup-v3.json descargado');
    });

    document.getElementById('input-import-json').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = normalizeState(JSON.parse(reader.result));
          if (parsed) {
            state = parsed;
            saveState(false, true);
            if (document.getElementById('roulette-canvas')) window.NYE_ROULETTE.setItems(state.rouletteChallenges);
            renderAll();
            checkKaraokeServerStatus(false);
            closeModal('modal-settings');
            showToast('📂', '¡Datos importados correctamente!');
          } else {
            showToast('⚠️', 'El archivo JSON no tiene el formato válido.');
          }
        } catch (_) {
          showToast('⚠️', 'Error al leer el archivo JSON.');
        }
      };
      reader.readAsText(file);
    });

    const openBlankConfirm = () => {
      if (!isAdminBisent()) return;
      closeModal('modal-settings');
      openModal('modal-confirm-blank');
    };
    document.getElementById('btn-quick-reset-blank')?.addEventListener('click', openBlankConfirm);
    document.getElementById('btn-reset-blank')?.addEventListener('click', openBlankConfirm);

    document.getElementById('btn-confirm-blank-execute').addEventListener('click', () => {
      if (!isAdminBisent()) return;
      stopAudioPreview();
      state = window.NYE_BUILD_BLANK_DATA({
        karaokeServerUrl: state.karaokeServerUrl,
        singstarServerUrl: state.singstarServerUrl
      });
      karaokeSearchQuery = '';
      apiSearchResults = [];
      const searchEl = document.getElementById('karaoke-search-input');
      if (searchEl) searchEl.value = '';
      saveState(false, true);
      if (document.getElementById('roulette-canvas')) window.NYE_ROULETTE.setItems(state.rouletteChallenges);
      renderAll();
      checkKaraokeServerStatus(false);
      if (window.NYE_MUSIC_SINGSTAR) window.NYE_MUSIC_SINGSTAR.onStateReset();
      closeModal('modal-confirm-blank');
      showToast('🧹', '¡Todo reiniciado a cero! La web está limpia y lista para rellenar.');
    });

    document.getElementById('btn-reset-data').addEventListener('click', () => {
      if (!isAdminBisent()) return;
      stopAudioPreview();
      const prevServer = state.karaokeServerUrl;
      const prevSingstar = state.singstarServerUrl;
      state = clone(window.NYE_DEFAULT_DATA);
      state.karaokeServerUrl = prevServer || 'http://localhost:5555';
      state.singstarServerUrl = prevSingstar || 'http://localhost:3000';
      saveState(false, true);
      try { localStorage.removeItem(USER_CACHE_KEY); } catch (_) {}
      currentUserId = null;
      if (document.getElementById('roulette-canvas')) window.NYE_ROULETTE.setItems(state.rouletteChallenges);
      renderAll();
      checkKaraokeServerStatus(false);
      if (window.NYE_MUSIC_SINGSTAR) window.NYE_MUSIC_SINGSTAR.onStateReset();
      closeModal('modal-settings');
      openModal('modal-user-picker');
      showToast('🎭', 'Datos de ejemplo / demo cargados');
    });
  }

  // Expose safe bridge for js/music-singstar.js
  window.NYE_APP = {
    getState: () => state,
    saveState,
    renderAll,
    renderSpotifyPanel,
    getActiveUser,
    getGuestById,
    isAdminBisent,
    showToast,
    esc,
    buildSpotifySearchUrl,
    parseSpotifyEmbedUrl,
    formatDurationMs,
    toggleAudioPreview,
    stopAudioPreview
  };

  // Boot
  const initialHash = (window.location.hash || '').replace(/^#/, '');
  navigateToView(VALID_VIEWS.includes(initialHash) ? initialHash : 'inicio', false);
  renderAll();
  bindEvents();
  updateCountdown();
  setInterval(updateCountdown, 1000);
  checkKaraokeServerStatus(false);
  connectSharedAppSync();
  const rouletteCanvasEl = document.getElementById('roulette-canvas');
  if (rouletteCanvasEl && window.NYE_ROULETTE) {
    window.NYE_ROULETTE.init(rouletteCanvasEl, state.rouletteChallenges);
  }

  // Entry flow: ask who you are if not cached, OR greet cached user & show pending drinks alert!
  if (!currentUserId || !state.guests.some((g) => g.id === currentUserId)) {
    setTimeout(() => openModal('modal-user-picker'), 220);
  } else {
    const active = getActiveUser();
    if (active && getPendingDrinksFor(active.id).length > 0) {
      setTimeout(() => openPendingDrinksPopup(active.id, false), 450);
    }
  }
})();
