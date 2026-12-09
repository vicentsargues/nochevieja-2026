/**
 * =====================================================================
 *  NOCHEVIEJA 2026 -> 2027 • GOOGLE DRIVE: FOTOS + MINI BASE DE DATOS JSON
 * =====================================================================
 *  Permite que tu carpeta de Google Drive guarde:
 *   1. Todas las fotos subidas por los 10 amigos.
 *   2. Un archivo "nochevieja-db.json" con todos los puntos, tragos,
 *      cócteles, votos, duelos, música y lista de fotos para que NADA
 *      se borre aunque Render Free se duerma o se redespliegue.
 *
 *  Si ya tenías el script anterior:
 *   1. Pega este código actualizado en script.google.com (poniendo tu FOLDER_ID).
 *   2. Pulsa "Implementar" -> "Gestionar implementaciones" -> icono del lápiz ✏️
 *      -> Versión: "Nueva versión" -> "Implementar" (así mantiene la MISMA URL /exec).
 */

const FOLDER_ID = '1Ai3rBVMgl2M7oKG50gfbzPRKqSjr9RIb';
const DB_FILENAME = 'nochevieja-db.json';

function getOrCreateDbFile(folder) {
  const files = folder.getFilesByName(DB_FILENAME);
  if (files.hasNext()) return files.next();
  return folder.createFile(DB_FILENAME, '{}', MimeType.PLAIN_TEXT);
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || '';
    if (action === 'load_db') {
      const folder = DriveApp.getFolderById(FOLDER_ID);
      const files = folder.getFilesByName(DB_FILENAME);
      if (!files.hasNext()) {
        return ContentService
          .createTextOutput(JSON.stringify({ ok: true, db: null }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      const raw = files.next().getBlob().getDataAsString('UTF-8');
      const db = raw && raw.trim() ? JSON.parse(raw) : null;
      return ContentService
        .createTextOutput(JSON.stringify({ ok: true, db }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, service: 'nochevieja-2026-drive-db' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const folder = DriveApp.getFolderById(FOLDER_ID);

    // Modo 1: Guardar mini base de datos JSON (puntos, tragos, cócteles, fotos...)
    if (data.action === 'save_db') {
      const dbFile = getOrCreateDbFile(folder);
      dbFile.setContent(JSON.stringify(data.db || {}));
      return ContentService
        .createTextOutput(JSON.stringify({ ok: true, savedAt: new Date().toISOString() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // Modo 2: Subir foto a la carpeta compartida de Google Drive
    const bytes = Utilities.base64Decode(data.base64);
    const mimeType = data.mimeType || 'image/jpeg';
    const filename = data.filename || ('nochevieja_' + new Date().getTime() + '.jpg');
    const blob = Utilities.newBlob(bytes, mimeType, filename);
    const file = folder.createFile(blob);

    // Permite mostrar la miniatura en la web aunque el servidor Render se reinicie
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (_) {}

    const descParts = [];
    if (data.author) descParts.push('Subida por: ' + data.author);
    if (data.caption) descParts.push('Comentario: ' + data.caption);
    if (descParts.length) file.setDescription(descParts.join('\n'));

    return ContentService
      .createTextOutput(JSON.stringify({
        ok: true,
        fileId: file.getId(),
        driveUrl: file.getUrl()
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({
        ok: false,
        error: String(err)
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
