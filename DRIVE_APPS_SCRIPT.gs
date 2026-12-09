/**
 * =====================================================================
 *  NOCHEVIEJA 2026 -> 2027 • SUBIDA AUTOMÁTICA DE FOTOS A GOOGLE DRIVE
 * =====================================================================
 *  Instrucciones (tarda 1 minuto, 100% gratis, sin tarjetas ni API keys):
 *
 *  1. Crea una carpeta en tu Google Drive (ej. "Nochevieja 2026 Fotos")
 *     y compártela con tus 10 amigos ("Cualquier persona con el enlace").
 *  2. Copia el ID de la carpeta de la URL de Drive:
 *     https://drive.google.com/drive/folders/ESTA_PARTE_ES_EL_ID
 *  3. Entra en https://script.google.com -> "Nuevo proyecto".
 *  4. Borra el código de ejemplo, pega TODO este archivo y sustituye
 *     PEGA_AQUI_EL_ID_DE_TU_CARPETA_DE_DRIVE por tu ID real.
 *  5. Pulsa "Implementar" -> "Nueva implementación" -> Tipo: "Aplicación web":
 *       - Ejecutar como: "Yo"
 *       - Quién tiene acceso: "Cualquier usuario"
 *  6. Acepta permisos, copia la URL que acaba en /exec y pégala en la web
 *     dentro de "📸 Fotos -> ☁️ Configurar Google Drive".
 */

const FOLDER_ID = 'PEGA_AQUI_EL_ID_DE_TU_CARPETA_DE_DRIVE';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const folder = DriveApp.getFolderById(FOLDER_ID);
    const bytes = Utilities.base64Decode(data.base64);
    const mimeType = data.mimeType || 'image/jpeg';
    const filename = data.filename || ('nochevieja_' + new Date().getTime() + '.jpg');
    const blob = Utilities.newBlob(bytes, mimeType, filename);
    const file = folder.createFile(blob);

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
