/* =========================================================================
   NOCHEVIEJA 2026 -> 2027 • LIVE PHOTO WALL & GOOGLE DRIVE SYNC (v4.2)
   ========================================================================= */

(function () {
  if (!window.NYE_APP) return;

  const APP = window.NYE_APP;
  const IS_HTTP_SERVER = window.location.protocol === 'http:' || window.location.protocol === 'https:';
  const INITIAL_VISIBLE_COUNT = 12;

  const APPS_SCRIPT_TEMPLATE = `const FOLDER_ID = 'PEGA_AQUI_EL_ID_DE_TU_CARPETA_DE_DRIVE';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const folder = DriveApp.getFolderById(FOLDER_ID);
    const bytes = Utilities.base64Decode(data.base64);
    const blob = Utilities.newBlob(bytes, data.mimeType || 'image/jpeg', data.filename || ('nochevieja_' + new Date().getTime() + '.jpg'));
    const file = folder.createFile(blob);
    const desc = [];
    if (data.author) desc.push('Subida por: ' + data.author);
    if (data.caption) desc.push('Comentario: ' + data.caption);
    if (desc.length) file.setDescription(desc.join('\\n'));
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, fileId: file.getId(), driveUrl: file.getUrl() }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

  let photoState = {
    photos: [],
    driveFolderUrl: '',
    driveWebhookConfigured: false,
    driveWebhookUrl: '',
    driveLocalSyncDir: ''
  };
  let showAllPhotos = false;
  let activeLightboxIndex = -1;

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
      reader.readAsDataURL(file);
    });
  }

  function renderDriveBar() {
    const statusEl = document.getElementById('drive-sync-status');
    const hintEl = document.getElementById('drive-sync-hint');
    const openAlbumBtn = document.getElementById('btn-open-drive-album');
    const syncPendingBtn = document.getElementById('btn-sync-drive-pending');
    const totalBadge = document.getElementById('photos-total-badge');

    const total = photoState.photos.length;
    const syncedCount = photoState.photos.filter((p) => p.driveStatus === 'synced').length;
    const pendingCount = total - syncedCount;
    const hasAutoSync = Boolean(photoState.driveWebhookConfigured || (photoState.driveLocalSyncDir && photoState.driveLocalSyncDir.trim()));

    if (totalBadge) {
      totalBadge.textContent = `📸 ${total} foto${total === 1 ? '' : 's'}${syncedCount > 0 ? ` • ☁️ ${syncedCount} en Drive` : ''}`;
    }
    const homePhotosBadge = document.getElementById('home-badge-photos');
    if (homePhotosBadge) {
      homePhotosBadge.textContent = total > 0 ? `${total} foto${total === 1 ? '' : 's'}` : 'Drive';
    }

    if (openAlbumBtn) {
      if (photoState.driveFolderUrl) {
        openAlbumBtn.style.display = 'inline-flex';
        openAlbumBtn.href = photoState.driveFolderUrl;
      } else {
        openAlbumBtn.style.display = 'none';
      }
    }

    if (syncPendingBtn) {
      if (hasAutoSync && pendingCount > 0) {
        syncPendingBtn.style.display = 'inline-flex';
        syncPendingBtn.textContent = `☁️ Subir ${pendingCount} pendiente${pendingCount === 1 ? '' : 's'}`;
      } else {
        syncPendingBtn.style.display = 'none';
      }
    }

    if (statusEl) {
      if (!IS_HTTP_SERVER) {
        statusEl.className = 'badge badge-muted';
        statusEl.textContent = '💻 Abre via servidor (localhost:8080) para subir fotos';
      } else if (hasAutoSync) {
        statusEl.className = 'badge badge-emerald';
        statusEl.textContent = '🟢 Subida automática a Google Drive activa';
      } else if (photoState.driveFolderUrl) {
        statusEl.className = 'badge badge-cyan';
        statusEl.textContent = '📁 Álbum enlazado • Falta webhook para subida auto';
      } else {
        statusEl.className = 'badge badge-gold';
        statusEl.textContent = '💾 Guardado local (conecta Drive en 1 min)';
      }
    }

    if (hintEl) {
      if (hasAutoSync) {
        hintEl.innerHTML = 'Cada foto que suba cualquier amigo desde su móvil aparece aquí al instante y se envía <strong>automáticamente a la carpeta de Google Drive</strong>.';
      } else {
        hintEl.innerHTML = 'Las fotos ya se guardan a máxima calidad en <code>fotos-nochevieja/</code> y se ven en vivo aquí. Pulsa <strong>⚙️ Conectar Drive</strong> para enviarlas automáticamente a vuestro Google Drive compartido.';
      }
    }
  }

  function getDrivePillInfo(photo) {
    if (photo.driveStatus === 'synced') return { cls: 'synced', label: '☁️ En Drive' };
    if (photo.driveStatus === 'uploading') return { cls: 'uploading', label: '⏳ Subiendo...' };
    if (photo.driveStatus === 'error') return { cls: 'error', label: '⚠️ Error Drive' };
    return { cls: 'local', label: '💾 Local' };
  }

  function renderPhotosWall() {
    renderDriveBar();
    const grid = document.getElementById('photos-wall-grid');
    const showMoreWrap = document.getElementById('photos-show-more-wrap');
    const showMoreBtn = document.getElementById('btn-photos-show-more');
    if (!grid) return;

    const all = photoState.photos || [];
    if (!all.length) {
      grid.innerHTML = `
        <div class="empty-state-box" style="grid-column: 1 / -1;">
          📸 Todavía no hay fotos subidas. ¡Inaugura el álbum con la primera foto de la Nochevieja!
        </div>
      `;
      if (showMoreWrap) showMoreWrap.style.display = 'none';
      return;
    }

    const visible = showAllPhotos ? all : all.slice(0, INITIAL_VISIBLE_COUNT);
    grid.innerHTML = visible.map((p, idx) => {
      const pill = getDrivePillInfo(p);
      return `
        <article class="photo-card">
          <div class="photo-thumb-wrap" data-open-lightbox="${idx}">
            <img src="${APP.esc(p.url)}" alt="${APP.esc(p.caption || 'Foto Nochevieja')}" loading="lazy" />
            <span class="photo-drive-pill ${pill.cls}" title="${APP.esc(p.driveError || pill.label)}">${pill.label}</span>
          </div>
          <div class="photo-card-body">
            ${p.caption ? `<div class="photo-card-caption">${APP.esc(p.caption)}</div>` : ''}
            <div class="photo-card-footer">
              <span><strong>${APP.esc(p.author || 'Invitado')}</strong> • ${APP.esc(p.createdAt || '')}</span>
              <button type="button" class="btn btn-glass btn-xs" data-like-photo="${APP.esc(p.id)}" title="Me gusta">
                ❤️ ${p.likes || 0}
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    if (showMoreWrap && showMoreBtn) {
      if (all.length > INITIAL_VISIBLE_COUNT) {
        showMoreWrap.style.display = 'block';
        showMoreBtn.textContent = showAllPhotos
          ? '🔼 Mostrar solo las 12 más recientes'
          : `🖼️ Ver todas las ${all.length} fotos`;
      } else {
        showMoreWrap.style.display = 'none';
      }
    }

    // Keep lightbox updated if open
    if (document.getElementById('modal-photo-lightbox')?.classList.contains('open')) {
      if (activeLightboxIndex >= 0 && activeLightboxIndex < all.length) {
        renderLightbox(activeLightboxIndex);
      } else {
        closeModal('modal-photo-lightbox');
      }
    }
  }

  function renderLightbox(index) {
    const all = photoState.photos || [];
    if (!all.length) return;
    activeLightboxIndex = (index + all.length) % all.length;
    const p = all[activeLightboxIndex];

    const imgEl = document.getElementById('lightbox-img');
    const authorEl = document.getElementById('lightbox-author');
    const metaEl = document.getElementById('lightbox-meta');
    const capEl = document.getElementById('lightbox-caption');
    const likeBtn = document.getElementById('btn-lightbox-like');
    const dlBtn = document.getElementById('btn-lightbox-download');
    const driveBtn = document.getElementById('btn-lightbox-drive');

    const pill = getDrivePillInfo(p);
    if (imgEl) imgEl.src = p.url;
    if (authorEl) authorEl.textContent = `📸 Foto de ${p.author || 'Invitado'}`;
    if (metaEl) metaEl.textContent = `${p.createdAt || ''} • ${pill.label}${p.sizeKb ? ` • ${p.sizeKb} KB` : ''}`;
    if (capEl) capEl.textContent = p.caption || '';
    if (likeBtn) likeBtn.textContent = `❤️ Me gusta (${p.likes || 0})`;
    if (dlBtn) {
      dlBtn.href = p.url;
      dlBtn.download = p.filename || 'foto_nochevieja.jpg';
    }
    if (driveBtn) {
      if (p.driveUrl) {
        driveBtn.style.display = 'inline-flex';
        driveBtn.href = p.driveUrl;
      } else if (photoState.driveFolderUrl && p.driveStatus === 'synced') {
        driveBtn.style.display = 'inline-flex';
        driveBtn.href = photoState.driveFolderUrl;
      } else {
        driveBtn.style.display = 'none';
      }
    }
  }

  async function uploadSelectedFiles(files) {
    if (!files || !files.length) {
      APP.showToast('📸', 'Primero selecciona o haz al menos una foto.');
      return;
    }
    if (!IS_HTTP_SERVER) {
      APP.showToast('⚠️', 'Abre la web mediante el servidor local (http://localhost:8080) para subir fotos.');
      return;
    }

    const user = APP.getActiveUser();
    const author = user ? `${user.emoji} ${user.name}` : 'Invitado';
    const captionInput = document.getElementById('input-photo-caption');
    const caption = captionInput ? captionInput.value.trim() : '';
    const progressEl = document.getElementById('photo-upload-progress');
    const submitBtn = document.getElementById('btn-submit-photos');
    const fileInput = document.getElementById('input-photo-files');
    const selectedInfo = document.getElementById('photo-selected-info');

    if (submitBtn) submitBtn.disabled = true;
    if (progressEl) progressEl.style.display = 'block';

    let uploaded = 0;
    const total = files.length;

    for (let i = 0; i < total; i++) {
      const f = files[i];
      if (!f.type.startsWith('image/')) continue;
      if (progressEl) progressEl.textContent = `⏳ Subiendo foto ${i + 1} de ${total} (${f.name})...`;

      try {
        const dataUrl = await readFileAsDataUrl(f);
        const resp = await fetch('/api/photos/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dataUrl,
            filename: f.name,
            mimeType: f.type,
            author,
            caption
          })
        });
        if (resp.ok) uploaded++;
      } catch (_) {}
    }

    if (submitBtn) submitBtn.disabled = false;
    if (progressEl) progressEl.style.display = 'none';
    if (fileInput) fileInput.value = '';
    if (captionInput) captionInput.value = '';
    if (selectedInfo) selectedInfo.textContent = 'Puedes seleccionar varias fotos a la vez • Se etiquetan con tu usuario automáticamente';

    if (uploaded > 0) {
      if (window.NYE_FX) window.NYE_FX.confettiPop();
      APP.showToast('📸', `¡${uploaded} foto${uploaded === 1 ? '' : 's'} subida${uploaded === 1 ? '' : 's'} al muro!`);
    } else {
      APP.showToast('⚠️', 'No se pudo subir ninguna foto. Comprueba que sean imágenes válidas.');
    }
  }

  function connectPhotosStream() {
    if (!IS_HTTP_SERVER) {
      renderPhotosWall();
      return;
    }

    try {
      const es = new EventSource('/api/photos/events');
      es.addEventListener('photos', (ev) => {
        try {
          photoState = JSON.parse(ev.data);
          renderPhotosWall();
        } catch (_) {}
      });
    } catch (_) {
      fetch('/api/photos/state')
        .then((r) => r.json())
        .then((d) => { photoState = d; renderPhotosWall(); })
        .catch(() => {});
    }
  }

  function openDriveSetupModal() {
    const folderInput = document.getElementById('drive-folder-url-input');
    const webhookInput = document.getElementById('drive-webhook-url-input');
    const localDirInput = document.getElementById('drive-local-dir-input');
    if (folderInput) folderInput.value = photoState.driveFolderUrl || '';
    if (webhookInput) webhookInput.value = photoState.driveWebhookUrl || '';
    if (localDirInput) localDirInput.value = photoState.driveLocalSyncDir || '';
    openModal('modal-drive-setup');
  }

  function bindEvents() {
    const fileInput = document.getElementById('input-photo-files');
    const selectedInfo = document.getElementById('photo-selected-info');
    const dropzone = document.getElementById('photo-dropzone');

    if (fileInput) {
      fileInput.addEventListener('change', () => {
        const count = fileInput.files ? fileInput.files.length : 0;
        if (selectedInfo) {
          selectedInfo.textContent = count > 0
            ? `✅ ${count} foto${count === 1 ? '' : 's'} lista${count === 1 ? '' : 's'} para subir — pulsa "🚀 Subir Foto(s)"`
            : 'Puedes seleccionar varias fotos a la vez • Se etiquetan con tu usuario automáticamente';
        }
      });
    }

    if (dropzone) {
      ['dragenter', 'dragover'].forEach((evName) => {
        dropzone.addEventListener(evName, (e) => {
          e.preventDefault();
          dropzone.classList.add('dragover');
        });
      });
      ['dragleave', 'drop'].forEach((evName) => {
        dropzone.addEventListener(evName, (e) => {
          e.preventDefault();
          dropzone.classList.remove('dragover');
        });
      });
      dropzone.addEventListener('drop', (e) => {
        const dropped = e.dataTransfer && e.dataTransfer.files;
        if (dropped && dropped.length) {
          uploadSelectedFiles(dropped);
        }
      });
    }

    const uploadForm = document.getElementById('form-upload-photo');
    if (uploadForm) {
      uploadForm.addEventListener('submit', (e) => {
        e.preventDefault();
        uploadSelectedFiles(fileInput ? fileInput.files : null);
      });
    }

    const wallGrid = document.getElementById('photos-wall-grid');
    if (wallGrid) {
      wallGrid.addEventListener('click', (e) => {
        const likeBtn = e.target.closest('[data-like-photo]');
        if (likeBtn) {
          fetch('/api/photos/like', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: likeBtn.dataset.likePhoto })
          }).catch(() => {});
          return;
        }

        const thumb = e.target.closest('[data-open-lightbox]');
        if (thumb) {
          renderLightbox(Number(thumb.dataset.openLightbox));
          openModal('modal-photo-lightbox');
        }
      });
    }

    const showMoreBtn = document.getElementById('btn-photos-show-more');
    if (showMoreBtn) {
      showMoreBtn.addEventListener('click', () => {
        showAllPhotos = !showAllPhotos;
        renderPhotosWall();
      });
    }

    // Lightbox controls
    document.getElementById('btn-lightbox-prev')?.addEventListener('click', () => renderLightbox(activeLightboxIndex - 1));
    document.getElementById('btn-lightbox-next')?.addEventListener('click', () => renderLightbox(activeLightboxIndex + 1));
    document.getElementById('btn-lightbox-like')?.addEventListener('click', () => {
      const p = photoState.photos[activeLightboxIndex];
      if (!p) return;
      fetch('/api/photos/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id })
      }).catch(() => {});
    });
    document.getElementById('btn-lightbox-delete')?.addEventListener('click', () => {
      const p = photoState.photos[activeLightboxIndex];
      if (!p) return;
      if (!window.confirm('¿Seguro que quieres borrar esta foto del muro?')) return;
      fetch('/api/photos/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id })
      }).then(() => {
        closeModal('modal-photo-lightbox');
        APP.showToast('🗑️', 'Foto eliminada del muro');
      }).catch(() => {});
    });

    document.addEventListener('keydown', (e) => {
      if (!document.getElementById('modal-photo-lightbox')?.classList.contains('open')) return;
      if (e.key === 'ArrowLeft') renderLightbox(activeLightboxIndex - 1);
      if (e.key === 'ArrowRight') renderLightbox(activeLightboxIndex + 1);
      if (e.key === 'Escape') closeModal('modal-photo-lightbox');
    });

    // Google Drive setup modal & sync buttons
    document.getElementById('btn-open-drive-setup')?.addEventListener('click', openDriveSetupModal);
    document.getElementById('btn-open-drive-setup-2')?.addEventListener('click', openDriveSetupModal);

    document.getElementById('btn-copy-apps-script')?.addEventListener('click', () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE).then(() => {
          APP.showToast('📋', '¡Código Apps Script copiado! Pégalo en script.google.com');
        }).catch(() => APP.showToast('ℹ️', 'Tienes el código listo en el archivo DRIVE_APPS_SCRIPT.gs'));
      } else {
        APP.showToast('ℹ️', 'Tienes el código listo en el archivo DRIVE_APPS_SCRIPT.gs');
      }
    });

    document.getElementById('form-drive-config')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const driveFolderUrl = document.getElementById('drive-folder-url-input').value.trim();
      const driveWebhookUrl = document.getElementById('drive-webhook-url-input').value.trim();
      const driveLocalSyncDir = document.getElementById('drive-local-dir-input').value.trim();

      try {
        const resp = await fetch('/api/photos/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ driveFolderUrl, driveWebhookUrl, driveLocalSyncDir })
        });
        if (resp.ok) {
          closeModal('modal-drive-setup');
          APP.showToast('☁️', '¡Configuración de Google Drive guardada para los 10!');
        }
      } catch (_) {
        APP.showToast('⚠️', 'No se pudo guardar la configuración en el servidor.');
      }
    });

    document.getElementById('btn-sync-drive-pending')?.addEventListener('click', async () => {
      try {
        const resp = await fetch('/api/photos/sync-all', { method: 'POST' });
        const data = await resp.json();
        if (resp.ok) {
          APP.showToast('☁️', `Subiendo ${data.count} foto${data.count === 1 ? '' : 's'} pendiente${data.count === 1 ? '' : 's'} a Google Drive...`);
        } else {
          APP.showToast('⚠️', data.error || 'Configura primero Google Drive.');
        }
      } catch (_) {
        APP.showToast('⚠️', 'Error al sincronizar con Google Drive.');
      }
    });
  }

  bindEvents();
  connectPhotosStream();
})();
