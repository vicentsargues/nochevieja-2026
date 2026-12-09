# 🤖 CONTEXTO PARA AGENTES IA — Nochevieja 2026 → 2027 (v2.0)

Este documento resume todo el contexto funcional, técnico, creativo y de humor del proyecto para que cualquier otro agente pueda continuar iterando sin perder el hilo ni romper decisiones previas.

---

## 1. Propósito del proyecto y quién es el creador

- **Objetivo**: Aplicación web interactiva que sirve a la vez como **invitación visual/graciosa** y como **centro de seguimiento en vivo** para una fiesta de Nochevieja de 10 amigos el **31 de diciembre de 2026 → 1 de enero de 2027** (desde la hora de comer hasta la madrugada).
- **Usuario creador**: **Vicen Sargues**.
  - **Broma meta MUY IMPORTANTE**: Como Vicen es quien está haciendo/dirigiendo la web, el tono debe hacer súper evidente (en plan coña cómplice) que la web le hace la pelota a Vicen: que es *"el puto amo"*, que *"todo lo hace de puta madre"*, que *"todo lo que hace es histórico"*, sus stats están a `100/100/100`, su tarjeta brilla en dorado con la cinta `👑 CREADOR DE LA WEB • 100% IMPARCIAL`, empieza con más puntos (`50 pts` frente a `25 pts`) y tiene un botón para ovacionarle. **Mantener siempre este guiño.**

---

## 2. Los 10 invitados y sus chistes internos (NO perder ninguno)

Todos los datos iniciales viven en `js/data.js` (`window.NYE_DEFAULT_DATA.guests`):

1. **Vicen Sargues (`vicen`)** — *El puto amo, leyenda histórica y creador 100% imparcial de la web*. Botón interactivo: `👏 Aplaudir al Puto Amo` (`state.vicenOvations`).
2. **Coquicer (`koki`)** — Alias **Koki**. Es el **Chef Supremo de la Paella** (plato principal a las 14:00) y esta noche viene **COMPLETAMENTE DESATADO** porque su novia, *"la bollera"*, le ha dado la noche libre.
3. **Lucía Fagoaga (`lucia`)** — *Jefa Suprema*: la broma es que aquí se puede votar y opinar lo que se quiera, pero **siempre manda Lucía y se hace exactamente lo que ella diga**.
4. **La China Keka (`keka`)** — Glamour, salseo y guardiana del secreto del nombre de su novio.
5. **Keka's Husband (`husband`)** — El novio de Keka cuyo nombre real el grupo todavía no sabe. Tiene una mecánica especial (`state.husbandUnlocked`): tarjeta con borde discontinuo bloqueado y modal **🔓 ¡Desbloquear Nombre Real!** que permite revelar su nombre en toda la app (o volver a ocultarlo).
6. **Rodrigo (`rodrigo`)** — La broma es que **tal y como le entra el dinero en la cuenta se lo gasta en sobrecitos de cartitas y mierdas varias**.
7. **Cristian (`cristian`)** — Es **muy pesado y habla muchísimo** (podcast humano 24/7). Tiene botón interactivo `🗣️ Contador de Chapas` (`state.cristianChapas`).
8. **Esther (`esther`)** — Domadora oficial y dueña simbólica de Josito.
9. **Josito (`josito`)** — Apodado **El Perro de Esther 🐶**. Tiene botón interactivo `🦴 Dar chuche a Josito` (`state.jositoTreats`).
10. **Marcos (`marcos`)** — Las bromas son que **es calvo**, **no tiene coche** y **vive lejísimos** (3 transbordos para llegar).

---

## 3. Cronograma de la Nochevieja (Planning)

Definido en `window.NYE_DEFAULT_DATA.schedule`:
1. `13:30` Llegada, cañas y unboxing de Keka's Husband.
2. `14:00` **La Paella Legendaria de Koki (Modo Desatado)** — incluye widget interactivo **Socarrat-ómetro (1–5)**.
3. `16:15` **Maratón de Juegos de Mesa** (bajar la paella + reparto de puntos).
4. `18:00` **Olimpiadas de Salón & Trivial del Grupo** (torneo relámpago por parejas).
5. `19:30` **Karaoke Casero Vol. 1: Calentando Gargantas**.
6. `21:00` **MasterChef Cócteles: Barra Libre de Autor & Cata** (cada uno prepara y todos prueban/puntúan).
7. `22:15` **Gala de Premios "Los Óscar del Cóctel 2026"** (podio en vivo + 4 premios absurdos).
8. `22:45` **Cena de Picoteo, Fotos & Cápsula del Tiempo 2027**.
9. `23:55` **LAS 12 CAMPANADAS & BRINDIS 2027**.
10. `00:30` **Karaoke Vol. 2: Modo Sin Vergüenza + Ruleta del Caos**.

---

## 4. Arquitectura y decisiones técnicas críticas

### Por qué es HTML/CSS/JS vanilla sin bundler ni `type="module"`
- El entorno Windows del usuario original **no tiene Node.js ni Python instalados**.
- Se usan `<script src="js/...">` clásicos en orden (`data.js` → `effects.js` → `roulette.js` → `app.js`) y **NO** `type="module"` para que abrir `index.html` directamente por protocolo `file://` funcione al 100 % sin errores de CORS, y a la vez sea desplegable directamente en cualquier hosting estático (Vercel, Netlify, Cloudflare Pages, GitHub Pages).
- Si un futuro agente introduce un framework (React/Vite) o backend, debe confirmar antes que el usuario/amigo dispone del entorno o que se desplegará en la nube.

### Sistema de diseño
- Tema oscuro de gala nocturna: `--bg-deep: #07060e`, `--bg-base: #0d0b1a`, oro champán `--gold-400: #f6c453`, magenta disco `--magenta-400: #ff4d94`, cian eléctrico `--cyan-400: #2ee6d6`.
- Fuentes de Google Fonts (`Syne`, `Playfair Display`, `Plus Jakarta Sans`, `JetBrains Mono`) con fallbacks limpios.
- Dos `<canvas>` fijos a pantalla completa (`#ambient-canvas` detrás para burbujas doradas y `#fx-canvas` delante con `pointer-events: none` para fuegos artificiales y confeti).

### Persistencia y claves de `localStorage`
- **`nye_2026_operacion_paella_v4`** (migra automáticamente desde `v3` y `v2`, actualizando horarios a Cócteles 17:00 y eliminando Vol. 1/2): Objeto completo `state` (versión `'4.0'`).
  - Incluye: `isBlankMode`, `spotifyUrl`, `karaokeServerUrl` (`http://localhost:5555`), `singstarServerUrl` (`http://localhost:3000`), `duelHistory`, `guests`, `drinkShop`, `pendingDrinks`, `schedule` (Cócteles a las `17:00`, Duelo SingStar & Karaoke a las `19:45`, Gala Óscar a las `22:15`), `cocktails` (`votes`, `isPlaceholder`), `karaoke` (cola unificada sin Vol. 1/2), `karaokeCatalog`, `karaokeTwists`, `boardGames`, `gameWins`, `rouletteChallenges`, `timeCapsule`, y contadores.
  - `window.NYE_BUILD_BLANK_DATA()` genera el estado "todo a cero".
- **`nye_2026_current_user_v2`**: ID del usuario actualmente seleccionado (`vicen`, `lucia`, `koki`, etc.).
- **Servidor Party Node (`server.js`, puerto `8080`)**:
  - Sirve la web en `http://localhost:8080` y LAN Wi-Fi (`http://<IP>:8080`).
  - Expone `/api/singstar/search` y `/api/singstar/random` leyendo `singstar-local/public/songs/index.json` (**8.374 canciones SingStar**, **622 en español**).
  - Expone `/api/music/state`, `/api/music/events` (SSE en tiempo real), `/api/music/add` (resuelve YouTube ID vía `yt-dlp` para reproducir temas completos en el PC Altavoz Principal) y `/api/music/control` (`play`, `pause`, `next`, `prev`, `jump`, `remove`, `clear`, `set_spotify`), persistido en `party-music-state.json`.
- **SingStar Local (`singstar-local/`, puerto `3000`)**: Clonado de `Asvarox/allkaraoke` con `INICIAR_SINGSTAR.bat` (con fallback automático a `https://allkaraoke.party` si no está arrancado).
- **Karaoke Libre YouTube (`karaoke-local/`, puerto `5555`)**: Clonado de `vicwomg/pikaraoke` con `INICIAR_KARAOKE.bat` y `karaoke-songs/`.
- **Lanzador completo**: `INICIAR_NOCHEVIEJA.bat` arranca los 3 servidores (`8080`, `5555`, `3000`) y abre la web.

### Flujo de usuario, puntos y tragos pendientes
1. Al cargar `index.html`:
   - Si no hay usuario guardado en `nye_2026_current_user_v2`, se abre automáticamente `#modal-user-picker` ("¿Quién eres de los 10?").
   - Si ya existe usuario en caché, se mantiene logueado y, si tiene `pendingDrinks` con `status === 'pending'`, salta automáticamente `#modal-pending-drinks`.
   - Al cambiar de usuario desde la pastilla superior (`#btn-switch-user`), también se comprueba si el nuevo usuario tiene tragos pendientes y se muestra el pop-up.
2. **Ganar puntos**:
   - Completar actividad en `#cronograma` (`#modal-complete-activity`): Ganador `+50 pts`, Subcampeón `+25 pts`, resto `+10 pts` opcional.
   - Registrar partida en Juegos de Mesa (`#form-log-win`): Ganador `+30 pts`, Subcampeón `+15 pts`.
3. **Gastar puntos**:
   - En `#tragos`, el usuario activo selecciona uno de los 4 tragos (`15 / 30 / 45 / 60 pts`), elige víctima y escribe dedicatoria. Se descuentan los puntos y se crea un registro en `state.pendingDrinks`.
   - Nota: Actualmente todo es local por dispositivo (`localStorage`). Si quieren usarla **simultáneamente desde 10 móviles distintos en tiempo real**, el siguiente salto natural es conectar `state` a un backend ligero (ej. **Supabase Realtime** o **Firebase Realtime Database** / **Cloudflare KV/Durable Objects**).

### Seguridad / Escape
- Toda entrada dinámica de usuario que se inyecta con `innerHTML` pasa por la función `esc(...)` en `js/app.js`. Mantener siempre este patrón.

---

## 5. Ideas sugeridas para próximas iteraciones (v2.1 / v3.0)

- **Sincronización multiusuario real (Supabase / Firebase)**: para que si Vicen le manda un trago a Rodrigo desde su móvil, a Rodrigo le salte el pop-up al instante en su propio teléfono.
- **Fotos / Avatares reales** de los 10 amigos en las tarjetas VIP y en el Pase VIP (e incluso descarga de la tarjeta VIP como imagen `.png`).
- **Despliegue público** en Vercel / Netlify / Cloudflare Pages para compartir el enlace por WhatsApp.
- **Sección de logística / gastos compartidos** (quién trae hielo, uvas, cava, ingredientes de la paella, dirección de la casa y dress code).
- **Integración con YouTube / Spotify** desde la cola del Karaoke (botón "▶ Abrir Karaoke en YouTube" que busca automáticamente `<canción> <artista> karaoke`).
- **Modo TV / Pantalla Grande** para proyectar el Cronograma, la Gala de Cócteles, la Ruleta o las Campanadas en la tele del salón durante la noche.
