# 🥂 NOCHEVIEJA 2026 → 2027 • Operación Paella, Cócteles & Caos (v4.0)

Aplicación web interactiva pensada como **invitación VIP**, **centro de operaciones en directo**, **Duelo SingStar**, **Karaoke Libre YouTube** y **Centro de Música Party compartido** para celebrar la Nochevieja del **31 de diciembre de 2026 al 1 de enero de 2027** entre los 10 amigos.

---

## 🚀 Cómo abrir y usar la aplicación

### Opción A — Arrancar TODO (Web Party + SingStar Local + PiKaraoke)
1. Haz doble clic en **`INICIAR_NOCHEVIEJA.bat`**.
2. Se arrancarán los 3 servidores locales:
   - **Web Party & Música Compartida**: `http://localhost:8080` *(móviles en el mismo Wi-Fi usando tu IP local)*
   - **SingStar Local (AllKaraoke, 8.374 temas)**: `http://localhost:3000`
   - **PiKaraoke Local (YouTube Karaoke)**: `http://localhost:5555`
3. Los amigos solo tienen que abrir la URL de tu Wi-Fi (aparece arriba en **🎵 Música**) desde el navegador de su móvil: sin login ni instalaciones, pueden añadir y pasar canciones de la fiesta en directo.

---

## ✨ Novedades destacadas (v4.0)

- **⚔️ Duelo Musical estilo SingStar (AllKaraoke Comunidad)**: Clonado de [`Asvarox/allkaraoke`](https://github.com/Asvarox/allkaraoke) en `singstar-local/` con **8.374 canciones con barras de afinación** (622 en español), detección de voz en el navegador, **móviles como micrófonos inalámbricos**, **Arena de Duelo 1 vs 1** con sorteo automático y reparto de puntos (`+30 pts` ganador / `+15 pts` rival). Si el servidor local no está arrancado, enlaza automáticamente a `allkaraoke.party`.
- **🎤 Karaoke Libre sin Vol. 1 / Vol. 2**: Cola única unificada con búsqueda real (iTunes API), preview de 30s, **PiKaraoke Local** (`karaoke-local/`), YouTube Karaoke y Spotify.
- **🎵 Centro de Música Party Compartido & 💚 Spotify**: Sección propia con cola sincronizada en tiempo real (Server-Sent Events en `server.js`) entre el ordenador principal (`🔊 Altavoz Principal`, que reproduce canciones completas vía YouTube) y todos los móviles (`📱 Mando Remoto`, para añadir temas, pausar o pasar canción para todos), junto al panel sincronizado de **💚 Mi Spotify de la Fiesta** con reproductor oficial embebido.
- **🗓️ Nuevos horarios**: **MasterChef Cócteles** arranca a las **17:00** para catar y puntuar durante toda la tarde hasta la Gala de los Óscar a las **22:15**.
- **🧹 Botón "Reiniciar a cero" (Modo en blanco)**: Botón **`🧹 A cero`** en la barra superior (y en ⚙️ Ajustes) para dejar puntos, cócteles, votos, ganadores, canciones y comentarios vacíos manteniendo a los 10 amigos.

- **👋 Selector "¿Quién eres?" en caché (`localStorage`)**: Al entrar te pregunta cuál de los 10 invitados eres, recuerda tu perfil automáticamente y permite cambiar de usuario desde la barra superior.
- **🎉 Portada VIP + Cuenta Atrás Doble**: Cuenta atrás en tiempo real alternable entre **🥘 La Paella de Koki (14:00)** y **🍇 Las 12 Campanadas (00:00)**, botón de fuegos artificiales en `<canvas>` y **Normas Sagradas de la Gala**.
- **🔔 Simulador Oficial de las 12 Campanadas**: Incluye los 4 cuartos, las 12 campanadas con sonido de campana sintetizada (Web Audio API), contador visual de 12 uvas y explosión de fuegos artificiales.
- **🗓️ Cronograma Interactivo + Reparto de Puntos**: 10 fases desde las 13:30 hasta la madrugada, barra de progreso en vivo, filtros por categoría, **Socarrat-ómetro** para la Paella de Koki, creación de planes extra y botón **🏆 Completar y dar puntos** (Ganador `+50 pts`, Subcampeón `+25 pts`, participación `+10 pts`).
- **👑 El Escuadrón VIP (Los 10 Invitados)**: Fichas coleccionables con estadísticas, chistes internos del grupo, botón de confirmación, **🎫 Pase VIP Dorado** con texto copiable para WhatsApp y guiños interactivos (aplausos a Vicen, desbloquear el nombre real de *Keka's Husband*, chuches para Josito y contador de chapas de Cristian).
- **🍻 Barra de Tragos & Tienda de Puntos**: Gasta los puntos ganados en enviar tragos obligatorios a otros amigos (`15 / 30 / 45 / 60 pts`) con dedicatoria. Cuando la víctima entra o cambia a su usuario le salta un **pop-up de tragos pendientes**, además de mostrarse en la pizarra global.
- **🍸 Concurso de Cócteles & Gala "Los Óscar del Cóctel 2026"**: Carta editable de los 10 cócteles de autor, votaciones por Sabor, Estética, Originalidad y Peligro, podio en directo y 4 premios especiales automáticos.
- **🎤 Karaoke Casero + Buscador + 🎰 Ruleta del Karaoke Pro**: Cola dividida en Vol. 1 y Vol. 2, buscador con catálogo integrado de 48 temazos y adición en 1 clic, más tragaperras animada que sortea **Cantante(s) + Canción + Reto Vocal**.
- **🎲 Juegos de Mesa & Ranking**: Lista votable de juegos, propuestas nuevas y registro de victorias (Ganador `+30 pts`, Subcampeón `+15 pts`).
- **🎡 Ruleta del Caos & 🔮 Cápsula del Tiempo 2027**: Ruleta giratoria en `<canvas>` con 12 retos personalizados del grupo (y campo para añadir más) + muro de predicciones para 2027.
- **⚙️ Guardado y Copias de Seguridad**: Persistencia automática en `localStorage` + exportación e importación de datos en `.json`.

---

## 📂 Estructura del proyecto

```text
nochevieja-2026/
├── index.html          # Estructura semántica, secciones y modales
├── README.md           # Esta guía rápida
├── CONTEXTO_AGENTE.md  # Documentación técnica y de contexto para continuar con otro agente IA
├── css/
│   ├── tokens.css      # Paleta festiva, tipografías, sombras y animaciones
│   └── styles.css      # Estilos responsive, tarjetas, timeline, pase VIP, tienda y modales
└── js/
    ├── data.js         # Datos iniciales v2.0 (10 amigos, chistes, catálogo karaoke, retos, etc.)
    ├── effects.js      # Canvas de burbujas doradas, fuegos artificiales, confeti y campanas Web Audio
    ├── roulette.js     # Motor de la Ruleta del Caos en HTML5 Canvas
    └── app.js          # Estado, persistencia en localStorage, sesiones, puntos, tragos y eventos
```
