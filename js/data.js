/* =========================================================
   NOCHEVIEJA 2026 → 2027 • DEFAULT PARTY DATA (v4.0)
   ========================================================= */

window.NYE_DEFAULT_DATA = {
  version: '5.0',
  isBlankMode: false,
  spotifyUrl: '',
  karaokeServerUrl: 'http://localhost:5555',
  singstarServerUrl: 'http://localhost:3000',
  paellaRating: 5,
  jositoTreats: 3,
  vicenOvations: 47,
  cristianChapas: 12,
  husbandUnlocked: false,

  guests: [
    {
      id: 'vicen',
      name: 'Bisent Sargues',
      alias: 'EL PUTO AMO • Leyenda Histórica & Creador de esta Web 🏆👑',
      emoji: '🏆',
      color: 'linear-gradient(135deg, #fff4d6, #f6c453, #ff4d94)',
      special: 'vicen',
      rsvp: 'confirmed',
      seat: 'VIP-00 (Trono Imperial de Oro Macizo)',
      points: 50,
      bio: 'El puto amo absoluto. Todo lo hace de puta madre y absolutamente todo lo que ha tocado en su vida es histórico. Valoración 100% objetiva, imparcial y para nada escrita por la persona que ha programado esta web.',
      stats: { aguante: 100, karaoke: 100, peligro: 100 }
    },
    {
      id: 'koki',
      name: 'Coquicer',
      alias: 'Koki • Chef de la Paella & MODO DESATADO 🔥🥘',
      emoji: '👨‍🍳',
      color: 'linear-gradient(135deg, #f6c453, #d97706)',
      special: 'koki',
      rsvp: 'confirmed',
      seat: 'VIP-01 (Trono de la Paellera)',
      points: 25,
      bio: 'Maestro oficial del socarrat y hoy PELIGRO PÚBLICO NÚMERO 1: su novia, la bollera, le ha dado la noche libre y viene COMPLETAMENTE DESATADO. Si sobrevive a las 23:00 será un milagro.',
      stats: { aguante: 96, karaoke: 86, peligro: 99 }
    },
    {
      id: 'lucia',
      name: 'Lucía Fagoaga',
      alias: 'Jefa Suprema • Aquí Se Hace Lo Que Ella Diga 👑📋',
      emoji: '👩‍⚖️',
      color: 'linear-gradient(135deg, #f472b6, #f6c453)',
      special: 'lucia',
      rsvp: 'confirmed',
      seat: 'VIP-02 (Presidencia Ejecutiva)',
      points: 25,
      bio: 'Puedes votar en la web, proponer planes y opinar todo lo que quieras, pero al final siempre manda Lucía y se hace exactamente lo que ella diga. Democracia tutelada por Lucía Fagoaga.',
      stats: { aguante: 92, karaoke: 91, peligro: 88 }
    },
    {
      id: 'keka',
      name: 'La China Keka',
      alias: 'Reina del Brillo & Guardiana del Secreto ✨',
      emoji: '👑',
      color: 'linear-gradient(135deg, #ff4d94, #9b7bff)',
      special: null,
      rsvp: 'confirmed',
      seat: 'VIP-03',
      points: 25,
      bio: 'Trae el glamour, el salseo y a un novio cuyo nombre real sigue siendo secreto de Estado clasificado por la CIA.',
      stats: { aguante: 95, karaoke: 94, peligro: 90 }
    },
    {
      id: 'husband',
      name: "Keka's Husband",
      alias: 'Personaje Bloqueado 🔒 (Nombre TBD)',
      emoji: '🕵️',
      color: 'linear-gradient(135deg, #6366f1, #3b0764)',
      special: 'mystery',
      rsvp: 'confirmed',
      seat: 'VIP-04 (Asiento Incógnito)',
      points: 25,
      bio: 'El invitado más misterioso de la Gala 2026. ¿Cómo se llama realmente? Haz clic en desbloquear en cuanto alguien tenga valor de preguntárselo.',
      stats: { aguante: 85, karaoke: 75, peligro: 95 }
    },
    {
      id: 'rodrigo',
      name: 'Rodrigo',
      alias: 'Arruinado en Cartitas & Mierdas Varias 🃏💸',
      emoji: '🃏',
      color: 'linear-gradient(135deg, #34d399, #059669)',
      special: 'rodrigo',
      rsvp: 'confirmed',
      seat: 'VIP-05 (Pagado a plazos)',
      points: 25,
      bio: 'Tal y como le entra el dinero en la cuenta se lo funde al segundo en sobrecitos de cartitas y mierdas coleccionables. Su cuenta bancaria tiembla cada vez que pisa una tienda friki.',
      stats: { aguante: 89, karaoke: 80, peligro: 87 }
    },
    {
      id: 'cristian',
      name: 'Cristian',
      alias: 'Chapa Infinita • Podcast Humano 24/7 🗣️🎙️',
      emoji: '🗣️',
      color: 'linear-gradient(135deg, #38bdf8, #818cf8)',
      special: 'cristian',
      rsvp: 'confirmed',
      seat: 'VIP-06 (Con micrófono silenciado)',
      points: 25,
      bio: 'Más pesado que una vaca en brazos y habla hasta debajo del agua. Le preguntas la hora y te suelta un monólogo de 45 minutos sin respirar. Eso sí, nunca hay silencios incómodos.',
      stats: { aguante: 95, karaoke: 86, peligro: 91 }
    },
    {
      id: 'esther',
      name: 'Esther',
      alias: 'Domadora Oficial & Reina de la Pista 💃',
      emoji: '💃',
      color: 'linear-gradient(135deg, #fb7185, #e11d48)',
      special: null,
      rsvp: 'confirmed',
      seat: 'VIP-07',
      points: 25,
      bio: 'Mantiene la correa corta de Josito y controla el ritmo de la fiesta. Siempre lista para un brindis, un pique sano y un temazo a pleno pulmón.',
      stats: { aguante: 93, karaoke: 94, peligro: 85 }
    },
    {
      id: 'josito',
      name: 'Josito',
      alias: 'El Perro de Esther 🐶 • Mascota VIP',
      emoji: '🐶',
      color: 'linear-gradient(135deg, #2ee6d6, #f6c453)',
      special: 'josito',
      rsvp: 'confirmed',
      seat: 'VIP-08 (A los pies de Esther)',
      points: 25,
      bio: 'Buen chico certificado 10/10. Si le das una chuche o le acercas un cóctel, mueve la cola y se apunta a cualquier karaoke sin protestar.',
      stats: { aguante: 90, karaoke: 87, peligro: 83 }
    },
    {
      id: 'marcos',
      name: 'Marcos',
      alias: 'Calvo Sin Coche del Fin del Mundo 🥚🚌',
      emoji: '🥚',
      color: 'linear-gradient(135deg, #a855f7, #ec4899)',
      special: 'marcos',
      rsvp: 'confirmed',
      seat: 'VIP-09 (Llegó tras 3 transbordos)',
      points: 25,
      bio: 'Su calva deslumbra más que los fuegos artificiales de las 00:00. No tiene coche y vive tan absurdamente lejos que necesita pasaporte y 3 buses para llegar, pero luego es el último en irse.',
      stats: { aguante: 98, karaoke: 88, peligro: 94 }
    }
  ],

  drinkShop: [
    {
      id: 'drink-sorbo',
      name: 'Trago Clásico',
      emoji: '🍺',
      cost: 15,
      desc: 'Un buen trago de su copa actual sin protestar ni negociar.'
    },
    {
      id: 'drink-chupito',
      name: 'Chupito Traicionero',
      emoji: '🥃',
      cost: 30,
      desc: 'Chupito del tirón delante del público y con contacto visual.'
    },
    {
      id: 'drink-doble',
      name: 'Doble Trago + Discurso',
      emoji: '🥂',
      cost: 45,
      desc: 'Dos tragos seguidos y un brindis dramático alabando al que se lo envió.'
    },
    {
      id: 'drink-bomba',
      name: 'Bomba Coctelera Ajena',
      emoji: '☢️',
      cost: 60,
      desc: 'Un trago obligatorio del cóctel más peligroso de toda la mesa.'
    }
  ],

  pendingDrinks: [
    {
      id: 'pd-1',
      toGuestId: 'rodrigo',
      fromGuestId: 'vicen',
      drinkName: 'Trago Clásico',
      drinkEmoji: '🍺',
      message: 'Un traguito por cada sobre de cartitas que te has comprado este mes 🃏💸',
      status: 'pending',
      createdAt: 'Inicio v2.0'
    },
    {
      id: 'pd-2',
      toGuestId: 'marcos',
      fromGuestId: 'vicen',
      drinkName: 'Trago Clásico',
      drinkEmoji: '🍺',
      message: 'Para hidratar el viaje en bus desde Narnia sin coche 🥚🚌',
      status: 'pending',
      createdAt: 'Inicio v2.0'
    }
  ],

  schedule: [
    {
      id: 'plan-1',
      time: '13:30',
      emoji: '🥂',
      title: 'Llegada & Copa de Bienvenida',
      desc: 'Recepción en la alfombra roja (mientras esperamos a que Marcos consiga llegar desde el fin del mundo sin coche) y copita de bienvenida obligatoria para todos nada más cruzar la puerta.',
      category: 'comida',
      host: 'Todos & Bisent (el puto amo)',
      status: 'pending',
      isPaella: false,
      winnerId: null,
      runnerUpId: null,
      pointsAwarded: false
    },
    {
      id: 'plan-2',
      time: '14:00',
      emoji: '🥘',
      title: 'La Paella Legendaria de Koki (Modo Desatado)',
      desc: 'Koki llega con noche libre concedida por la bollera, absolutamente desatado, pero antes demuestra por qué es el dios del socarrat. Aplauso obligatorio al chef.',
      category: 'comida',
      host: 'Coquicer (Koki)',
      status: 'pending',
      isPaella: true,
      winnerId: null,
      runnerUpId: null,
      pointsAwarded: false
    },
    {
      id: 'plan-3',
      time: '15:45',
      emoji: '🎲',
      title: 'Maratón de Juegos de Mesa (Sobremesa & Puntos)',
      desc: 'Sobremesa competitiva para bajar la paella con los juegos de mesa que elijamos ese día. ¡Ojo! El ganador (+50 pts) y el subcampeón (+25 pts) ganan puntos para mandar tragos.',
      category: 'juegos',
      host: 'Rodrigo (sin apostar cartitas) & Bisent',
      status: 'pending',
      isPaella: false,
      winnerId: null,
      runnerUpId: null,
      pointsAwarded: false
    },
    {
      id: 'plan-4',
      time: '17:00',
      emoji: '🍸',
      title: 'MasterChef Cócteles: Barra Libre de Autor & Cata',
      desc: '¡Arranca la barra a las 17:00! Cada uno prepara su cóctel estrella y nos pasamos toda la tarde probando cóctelcillos y puntuándolos en la app. Lucía supervisa que se haga exactamente como ella mande.',
      category: 'cocteles',
      host: 'Los 10 Bartenders',
      status: 'pending',
      isPaella: false,
      winnerId: null,
      runnerUpId: null,
      pointsAwarded: false
    },
    {
      id: 'plan-6',
      time: '19:45',
      emoji: '⚔️',
      title: 'Karaoke & Duelo Musical (Estilo SingStar)',
      desc: '¡Saca el micrófono o conecta el móvil! Duelos 1 vs 1 al estilo SingStar con puntuación de afinación en directo y karaoke libre de YouTube para dejarse la garganta y sumar puntos.',
      category: 'karaoke',
      host: 'Esther & Josito',
      status: 'pending',
      isPaella: false,
      winnerId: null,
      runnerUpId: null,
      pointsAwarded: false
    },
    {
      id: 'plan-7',
      time: '22:15',
      emoji: '🏆',
      title: 'Gala de Premios "Los Óscar del Cóctel 2026"',
      desc: 'Tras toda la tarde catando y votando, entrega oficial con podio en directo: Cóctel de Oro, Premio "Foto para Instagram", Premio "Brebaje Radiactivo" y Premio "Esto Sabe a Colonia". ¡Lluvia de puntos!',
      category: 'cocteles',
      host: 'Bisent (Histórico) & Lucía',
      status: 'pending',
      isPaella: false,
      winnerId: null,
      runnerUpId: null,
      pointsAwarded: false
    },
    {
      id: 'plan-8',
      time: '22:45',
      emoji: '🥩',
      title: 'Cena de Chuletón & Fotos del Grupo',
      desc: '¡Chuletón legendario para reponer fuerzas tras los cócteles y los tragos comprados con puntos, brindis y foto grupal épica antes de las campanadas!',
      category: 'comida',
      host: 'Todos (bajo órdenes de Lucía)',
      status: 'pending',
      isPaella: false,
      winnerId: null,
      runnerUpId: null,
      pointsAwarded: false
    },
    {
      id: 'plan-9',
      time: '23:55',
      emoji: '🍇',
      title: 'LAS 12 CAMPANADAS & BRINDIS 2027',
      desc: 'Reparto de uvas, silencio dramático en los cuartos (¡callad a Cristian 60 segundos!), 12 campanadas sin atragantarse, cava y bienvenida épica al 2027.',
      category: 'climax',
      host: 'El Escuadrón Completo',
      status: 'pending',
      isPaella: false,
      winnerId: null,
      runnerUpId: null,
      pointsAwarded: false
    },
    {
      id: 'plan-10',
      time: '00:30',
      emoji: '🔥',
      title: 'Fiesta Post-Uvas: Duelos SingStar & Ruleta del Caos',
      desc: 'La revancha musical sin filtros con Koki ya al 200% desatado, duelos SingStar a muerte, música party compartida y gasto masivo de puntos en tragos traicioneros.',
      category: 'karaoke',
      host: 'Los Supervivientes',
      status: 'pending',
      isPaella: false,
      winnerId: null,
      runnerUpId: null,
      pointsAwarded: false
    }
  ],

  cocktails: [
    {
      id: 'c-vicen',
      guestId: 'vicen',
      name: 'El Histórico Sargues Gold',
      ingredients: 'Ron reserva legendario, piña asada, toque cítrico perfecto y polvo de oro (10/10 objetivo).',
      vibe: 'Obra Maestra 🏆',
      votes: [{ voter: 'Demo Inicial', sabor: 10, estetica: 10, originalidad: 9, peligro: 8 }]
    },
    {
      id: 'c-koki',
      guestId: 'koki',
      name: 'Noche Libre Desatada Spritz',
      ingredients: 'Prosecco, licor de naranja valenciana, romero ahumado y un chorro extra sin mirar.',
      vibe: 'Chef Sin Frenos 🔥',
      votes: [{ voter: 'Demo Inicial', sabor: 9, estetica: 9, originalidad: 8, peligro: 9 }]
    },
    {
      id: 'c-keka',
      guestId: 'keka',
      name: 'Dragón de Medianoche',
      ingredients: 'Ginebra rosa, puré de lichi, lima fresca, tónica premium y purpurina comestible.',
      vibe: 'Glamour Letal ✨',
      votes: [{ voter: 'Demo Inicial', sabor: 9, estetica: 10, originalidad: 9, peligro: 7 }]
    },
    {
      id: 'c-husband',
      guestId: 'husband',
      name: 'El Incógnito Sour',
      ingredients: 'Receta secreta de identidad clasificada (cítrico, misterioso y sorprendentemente bueno).',
      vibe: 'Top Secret 🕵️',
      votes: [{ voter: 'Demo Inicial', sabor: 8, estetica: 8, originalidad: 9, peligro: 8 }]
    },
    {
      id: 'c-lucia',
      guestId: 'lucia',
      name: 'Por Mis Ovarios 2027',
      ingredients: 'Vodka, maracuyá, vainilla, zumo de lima y se bebe exactamente cuando Lucía diga.',
      vibe: 'Orden Ejecutiva 👑',
      votes: [{ voter: 'Demo Inicial', sabor: 9, estetica: 9, originalidad: 8, peligro: 7 }]
    },
    {
      id: 'c-rodrigo',
      guestId: 'rodrigo',
      name: 'Nómina Evaporada Negroni',
      ingredients: 'Ginebra seca, vermut artesano, Campari y lo que le sobró tras comprar 4 sobres holográficos.',
      vibe: 'Edición Limitada 🃏',
      votes: [{ voter: 'Demo Inicial', sabor: 7, estetica: 9, originalidad: 8, peligro: 9 }]
    },
    {
      id: 'c-cristian',
      guestId: 'cristian',
      name: 'La Chapa Mule (Explicado en 40 min)',
      ingredients: 'Vodka frío, ginger beer, lima, menta y un tutorial interminable sobre cómo lo ha hecho.',
      vibe: 'Monólogo Infinito 🗣️',
      votes: [{ voter: 'Demo Inicial', sabor: 8, estetica: 8, originalidad: 7, peligro: 6 }]
    },
    {
      id: 'c-esther',
      guestId: 'esther',
      name: 'Reina de la Nocheberry',
      ingredients: 'Tequila reposado, frutos rojos machacados, sirope de agave y borde de sal rosa.',
      vibe: 'Dulce pero Engaña 🍓',
      votes: [{ voter: 'Demo Inicial', sabor: 9, estetica: 9, originalidad: 8, peligro: 8 }]
    },
    {
      id: 'c-josito',
      guestId: 'josito',
      name: 'Guau-jito de Esther',
      ingredients: 'Ron blanco, hierbabuena en abundancia, lima, azúcar moreno y galletita decorativa.',
      vibe: 'Buen Chico 10/10 🐶',
      votes: [{ voter: 'Demo Inicial', sabor: 8, estetica: 8, originalidad: 9, peligro: 7 }]
    },
    {
      id: 'c-marcos',
      guestId: 'marcos',
      name: 'Calvo Express (3 Transbordos)',
      ingredients: 'Mezcla radiactiva de 3 destilados para olvidar que vive en Mordor y no tiene coche.',
      vibe: 'Peligro Público 🥚☢️',
      votes: [{ voter: 'Demo Inicial', sabor: 7, estetica: 7, originalidad: 9, peligro: 10 }]
    }
  ],

  karaoke: [
    { id: 'k-1', song: 'La Raja de tu Falda', artist: 'Estopa', singer: 'Coquicer (Koki) & Bisent Sargues', sung: false, rating: null, twist: null },
    { id: 'k-2', song: 'Nochentera', artist: 'Vicco', singer: 'Lucía Fagoaga & La China Keka', sung: false, rating: null, twist: null },
    { id: 'k-3', song: 'A Quién Le Importa', artist: 'Fangoria', singer: 'Esther & Josito', sung: false, rating: null, twist: null },
    { id: 'k-4', song: 'Bohemian Rhapsody', artist: 'Queen', singer: 'Los 10 a coro', sung: false, rating: null, twist: null },
    { id: 'k-5', song: 'Mi Gran Noche', artist: 'Raphael', singer: 'Marcos & Rodrigo', sung: false, rating: null, twist: null },
    { id: 'k-6', song: 'Dime', artist: 'Beth', singer: "Cristian & Keka's Husband", sung: false, rating: null, twist: null },
    { id: 'k-7', song: 'Cuando Zarpa el Amor', artist: 'Camela', singer: 'Todos sin vergüenza', sung: false, rating: null, twist: 'De rodillas en el estribillo' }
  ],

  duelHistory: [],

  karaokeCatalog: [
    { song: 'La Raja de tu Falda', artist: 'Estopa', genre: 'Clásico Español' },
    { song: 'Como Camarón', artist: 'Estopa', genre: 'Clásico Español' },
    { song: 'Por la Raja de tu Falda / Tu Calorro', artist: 'Estopa', genre: 'Clásico Español' },
    { song: 'Cuando Zarpa el Amor', artist: 'Camela', genre: 'Leyenda Karaoke' },
    { song: 'Lágrimas de Amor', artist: 'Camela', genre: 'Leyenda Karaoke' },
    { song: 'Nochentera', artist: 'Vicco', genre: 'Fiesta Pop' },
    { song: 'Mi Gran Noche', artist: 'Raphael', genre: 'Nochevieja Obligatoria' },
    { song: 'Escándalo', artist: 'Raphael', genre: 'Drama Máximo' },
    { song: 'A Quién Le Importa', artist: 'Fangoria', genre: 'Himno' },
    { song: 'Dramas y Comedias', artist: 'Fangoria', genre: 'Fiesta Pop' },
    { song: 'Zapatillas', artist: 'El Canto del Loco', genre: 'Dosmilero' },
    { song: 'Besos', artist: 'El Canto del Loco', genre: 'Dosmilero' },
    { song: 'La Madre de José', artist: 'El Canto del Loco', genre: 'Dosmilero' },
    { song: 'Caminando por la Vida', artist: 'Melendi', genre: 'Dosmilero' },
    { song: 'Lágrimas Desordenadas', artist: 'Melendi', genre: 'Dosmilero' },
    { song: 'Princesas', artist: 'Pereza', genre: 'Rock Español' },
    { song: 'Rosas', artist: 'La Oreja de Van Gogh', genre: 'Grito Colectivo' },
    { song: 'La Playa', artist: 'La Oreja de Van Gogh', genre: 'Dosmilero' },
    { song: 'Marta, Sebas, Guille y los Demás', artist: 'Amaral', genre: 'Himno Amigos' },
    { song: 'Sin Ti No Soy Nada', artist: 'Amaral', genre: 'Drama Máximo' },
    { song: 'Sufre Mamón (Devuélveme a mi Chica)', artist: 'Hombres G', genre: 'Clásico Español' },
    { song: 'Venezia', artist: 'Hombres G', genre: 'Clásico Español' },
    { song: 'Me Colé en una Fiesta', artist: 'Mecano', genre: 'Clásico Español' },
    { song: 'Hoy No Me Puedo Levantar', artist: 'Mecano', genre: 'Clásico Español' },
    { song: 'Despechá', artist: 'Rosalía', genre: 'Perreo Pop' },
    { song: 'Malamente', artist: 'Rosalía', genre: 'Pop Urbano' },
    { song: 'Quédate (BZRP #52)', artist: 'Quevedo & Bizarrap', genre: 'Fiesta Total' },
    { song: 'Ay Mamá', artist: 'Rigoberta Bandini', genre: 'Himno' },
    { song: 'Dime', artist: 'Beth', genre: 'Eurovisión' },
    { song: 'Europe\'s Living a Celebration', artist: 'Rosa López', genre: 'Eurovisión' },
    { song: 'Ave María', artist: 'David Bisbal', genre: 'Fiesta Pop' },
    { song: 'Bulería', artist: 'David Bisbal', genre: 'Fiesta Pop' },
    { song: 'Torero', artist: 'Chayanne', genre: 'Leyenda Karaoke' },
    { song: 'Aserejé', artist: 'Las Ketchup', genre: 'Coreografía' },
    { song: 'Tusa', artist: 'Karol G & Nicki Minaj', genre: 'Perreo Pop' },
    { song: 'Gasolina', artist: 'Daddy Yankee', genre: 'Reggaetón Clásico' },
    { song: 'Danza Kuduro', artist: 'Don Omar', genre: 'Fiesta Total' },
    { song: 'Tití Me Preguntó', artist: 'Bad Bunny', genre: 'Urbano' },
    { song: 'Bohemian Rhapsody', artist: 'Queen', genre: 'Rock Épico' },
    { song: 'Don\'t Stop Me Now', artist: 'Queen', genre: 'Rock Épico' },
    { song: 'Gimme! Gimme! Gimme!', artist: 'ABBA', genre: 'Disco' },
    { song: 'Dancing Queen', artist: 'ABBA', genre: 'Disco' },
    { song: 'Wannabe', artist: 'Spice Girls', genre: 'Pop 90s' },
    { song: 'I Want It That Way', artist: 'Backstreet Boys', genre: 'Pop 90s' },
    { song: 'Livin\' on a Prayer', artist: 'Bon Jovi', genre: 'Rock Épico' },
    { song: 'Sarà perché ti amo', artist: 'Ricchi e Poveri', genre: 'Nochevieja Obligatoria' },
    { song: 'Vivir Así Es Morir de Amor', artist: 'Camilo Sesto', genre: 'Drama Máximo' },
    { song: 'Livin\' la Vida Loca', artist: 'Ricky Martin', genre: 'Fiesta Total' }
  ],

  karaokeTwists: [
    '🎭 Modo Drama Máximo (de rodillas en el estribillo)',
    '🥂 Cantando con la copa en la mano sin derramar ni una gota',
    '💃 Con coreografía improvisada obligatoria',
    '🕵️ Dedicándosela mirando fijamente a Keka\'s Husband',
    '🗣️ Con acento argentino o mexicano todo el tema',
    '👑 Aprobación obligatoria de Lucía (si no le gusta, trago)',
    '🔥 Modo Koki Desatado: gritando el estribillo al 200%',
    '🐶 Josito hace los coros ladrando en el puente',
    '🎤 Sin mirar la pantalla durante el estribillo',
    '🏆 Homenaje a Bisent: hay que señalar a Bisent en el clímax'
  ],

  boardGames: [
    { id: 'bg-1', name: 'Código Secreto (Codenames)', vibe: 'Equipos • Risas y telepatía • 25 min', votes: 6 },
    { id: 'bg-2', name: "Time's Up! Party", vibe: 'Mímica y caos absoluto • 35 min', votes: 5 },
    { id: 'bg-3', name: 'Virus! (con expansiones)', vibe: 'Traición rápida • 15 min', votes: 5 },
    { id: 'bg-4', name: 'Exploding Kittens', vibe: 'Tensión gatuna • 20 min', votes: 4 },
    { id: 'bg-5', name: 'Dixit', vibe: 'Creatividad post-paella • 30 min', votes: 4 },
    { id: 'bg-6', name: 'Catán / Monopoly Deal', vibe: 'Rodrigo intenta pagar con cartitas • 40 min', votes: 3 }
  ],

  gameWins: [
    { id: 'w-1', guestId: 'vicen', runnerUpId: 'rodrigo', game: 'Código Secreto' }
  ],

  rouletteChallenges: [
    '🃏 Impuesto Rodrigo: bebe si este mes gastaste dinero en cartitas o mierdas',
    '🥚 Viaje de Marcos: quien viva más lejos reparte 2 tragos (y acaricia la calva)',
    '👑 Decreto de Lucía: Lucía manda ahora mismo quién bebe y quién canta',
    '🗣️ Modo Cristian: 20s dando una chapa sin parar o bebes doble',
    '🔥 Koki Desatado: tiene noche libre, elige víctima para chupito inmediato',
    '🏆 Tributo a Bisent: todos aplauden al puto amo de la web y brindan',
    '🐶 Modo Josito: suelta un "Guau" mirando a Esther o doble trago',
    "🕵️ Interroga a Keka's Husband: hazle 1 pregunta incómoda o bebes tú",
    '🎤 Estribillo exprés: canta 10s de Camela ahora mismo o pierdes 15 pts',
    '🍸 Ruleta Coctelera: trago obligatorio del cóctel de tu vecino izquierdo',
    '📱 Última Foto: enseña la última foto de tu galería o bebe doble',
    '🥂 ¡CAOS TOTAL! Todos beben y ganan +10 puntos gratis'
  ],

  timeCapsule: [
    {
      id: 'cap-1',
      author: 'Bisent Sargues',
      text: 'Dejo constancia histórica de que hice esta pedazo de web en 2026 y me quedó de puta madre. De nada, equipo.',
      date: '31 Dic 2026'
    },
    {
      id: 'cap-2',
      author: 'Lucía Fagoaga',
      text: 'En 2027 seguiremos haciendo exactamente lo que yo diga, y Rodrigo seguirá sin un duro por culpa de las cartitas.',
      date: '31 Dic 2026'
    },
    {
      id: 'cap-3',
      author: 'Coquicer',
      text: 'Noche libre histórica concedida por la bollera. Si me acuerdo de cómo acabé la noche el 1 de enero, es que no lo di todo.',
      date: '31 Dic 2026'
    },
    {
      id: 'cap-4',
      author: 'Marcos',
      text: 'Propósito 2027: sacarme el coche, mudarme a menos de 2 horas de vosotros... y asumir con orgullo el brillo de mi calva.',
      date: '31 Dic 2026'
    }
  ]
};

/**
 * Construye el estado completamente en blanco ("todo a cero"):
 * - Mantiene a los 10 invitados, sus fichas/chistes y la estructura del planning, tienda y ruleta.
 * - Pone TODOS los puntos y contadores a 0.
 * - Deja todos los cócteles vacíos ("Rellena aquí tu cóctel") y sin votos ni ganadores.
 * - Vacía canciones del karaoke, comentarios de la cápsula, tragos pendientes y victorias de juegos.
 */
window.NYE_BUILD_BLANK_DATA = function (preserveSettings) {
  const base = JSON.parse(JSON.stringify(window.NYE_DEFAULT_DATA));
  const prev = preserveSettings || {};

  base.version = '5.0';
  base.isBlankMode = true;
  base.spotifyUrl = typeof prev.spotifyUrl === 'string' ? prev.spotifyUrl : '';
  base.karaokeServerUrl = typeof prev.karaokeServerUrl === 'string' && prev.karaokeServerUrl.trim()
    ? prev.karaokeServerUrl.trim()
    : 'http://localhost:5555';
  base.singstarServerUrl = typeof prev.singstarServerUrl === 'string' && prev.singstarServerUrl.trim()
    ? prev.singstarServerUrl.trim()
    : 'http://localhost:3000';

  base.paellaRating = 0;
  base.jositoTreats = 0;
  base.vicenOvations = 0;
  base.cristianChapas = 0;
  base.husbandUnlocked = false;
  base.duelHistory = [];

  base.guests = base.guests.map((g) => ({
    ...g,
    points: 0,
    rsvp: 'confirmed'
  }));

  base.pendingDrinks = [];

  base.schedule = base.schedule.map((p) => ({
    ...p,
    status: 'pending',
    winnerId: null,
    runnerUpId: null,
    pointsAwarded: false
  }));

  base.cocktails = base.guests.map((g) => ({
    id: 'c-' + g.id,
    guestId: g.id,
    name: 'Rellena aquí tu cóctel',
    ingredients: 'Rellena aquí los ingredientes y la información de tu cóctel...',
    vibe: 'Pendiente de rellenar 🍸',
    votes: [],
    isPlaceholder: true
  }));

  base.karaoke = [];
  base.boardGames = base.boardGames.map((bg) => ({ ...bg, votes: 0 }));
  base.gameWins = [];
  base.timeCapsule = [];

  return base;
};
