export interface DemoPostSeed {
  key: string;
  author: string;
  content: string;
  hoursAgo: number;
}

export interface DemoPollSeed {
  key: string;
  author: string;
  content: string;
  options: string[];
  hoursAgo: number;
}

export interface DemoThreadSeed {
  key: string;
  author: string;
  posts: string[];
  hoursAgo: number;
}

export interface DemoReplySeed {
  parentKey: string;
  author: string;
  content: string;
  hoursAgo: number;
  key?: string;
}

export interface DemoQuoteSeed {
  targetKey: string;
  author: string;
  content: string;
  hoursAgo: number;
}

export const DEMO_POSTS: readonly DemoPostSeed[] = [
  { key: 'admin_welcome', author: 'oomfy_admin', content: 'Bienvenidos a oomfy local. Esta comunidad de prueba está lista para testear timelines, hilos, encuestas, notificaciones y DMs #oomfy #comunidad', hoursAgo: 64 },
  { key: 'admin_docker', author: 'oomfy_admin', content: 'Probando el entorno completo dockerizado: PostgreSQL, MongoDB, Redis y Cassandra corriendo en local para iterar sin miedo #tecnologia #desarrollo', hoursAgo: 28 },
  { key: 'admin_feedback', author: 'oomfy_admin', content: '¿Qué detalle retro o de usabilidad cambiarían primero en la app? Dejen sus ideas en respuestas #oomfy #comunidad #retro', hoursAgo: 6 },
  { key: 'luna_ts', author: 'luna_dev', content: 'Un tip de TypeScript: usar tipos discriminados en las respuestas de tu API te ahorra decenas de condicionales frágiles en React #typescript #frontend', hoursAgo: 60 },
  { key: 'luna_css', author: 'luna_dev', content: 'CSS Grid + container queries hacen que el diseño responsive vuelva a sentirse divertido @juli_code #css #html #desarrollo', hoursAgo: 44 },
  { key: 'luna_mod', author: 'luna_dev', content: 'Buenos días oomfies, recuerden que pueden reportar contenido si ven algo raro en la comunidad. Gracias por cuidar el espacio #comunidad', hoursAgo: 10 },
  { key: 'kuro_sprite', author: 'pixel_kuro', content: 'Terminé un tileset isométrico de ciudad cyberpunk en Aseprite usando solo 12 colores #pixelart #aseprite #sprite', hoursAgo: 56 },
  { key: 'kuro_8bit', author: 'pixel_kuro', content: 'Nada le gana al encanto de un buen sprite 8bit animado con 4 frames bien pensados @sofia_art #pixel #8bit #retro', hoursAgo: 18 },
  { key: 'mateo_vinyl', author: 'mateo_beats', content: 'Hoy cayó un disco de synthwave en vinilo que suena increíble para programar de noche #vinilo #album #musica', hoursAgo: 52 },
  { key: 'mateo_playlist', author: 'mateo_beats', content: 'Armando una playlist en spotify con temazos retro de los 80 y bandas sonoras de arcade #playlist #spotify #retro', hoursAgo: 22 },
  { key: 'sofia_fanart', author: 'sofia_art', content: 'Nuevo boceto y fanart en Clip Studio, practicando luces de neón verde sobre fondos oscuros #ilustracion #fanart #arte', hoursAgo: 49 },
  { key: 'sofia_blender', author: 'sofia_art', content: 'Probando renders en Blender 3D con estética low-poly para combinar con pixel art #blender #3d #arte', hoursAgo: 14 },
  { key: 'nico_rpg', author: 'nico_gamer', content: 'Empecé otro RPG de 90 horas en Steam sabiendo perfectamente que tengo 15 juegos sin terminar #rpg #steam #gaming', hoursAgo: 46 },
  { key: 'nico_valorant', author: 'nico_gamer', content: 'Ganamos 13-11 en Valorant remontando un 4-10. Mi CPU y mis nervios piden descanso @fede_memes #valorant #pc #gaming', hoursAgo: 8 },
  { key: 'valen_cine', author: 'valen_cine', content: 'Anoche vi una película clásica en el cine y salí queriendo estudiar dirección y fotografía #pelicula #cine #director', hoursAgo: 41 },
  { key: 'valen_serie', author: 'valen_cine', content: 'El último estreno de temporada dejó un final de episodio digno de debate largo #serie #temporada #netflix', hoursAgo: 16 },
  { key: 'tomas_nasa', author: 'tomas_astro', content: 'Las últimas imágenes de la NASA del espacio profundo son pura ciencia y vértigo #nasa #espacio #astronomia', hoursAgo: 38 },
  { key: 'tomas_phys', author: 'tomas_astro', content: 'Dato rápido: la luz de las estrellas que ves hoy puede ser más vieja que tu ciudad entera #fisica #universo #ciencia', hoursAgo: 12 },
  { key: 'camila_cam', author: 'camila_photo', content: 'Salí con mi cámara analógica y un lente 50mm a sacar fotos de sombras en el centro #fotografia #camara #analogica', hoursAgo: 35 },
  { key: 'camila_paisaje', author: 'camila_photo', content: 'Atardecer increíble para probar retrato y paisaje sin filtros digitales #foto #paisaje #retrato', hoursAgo: 9 },
  { key: 'diego_snes', author: 'diego_retro', content: 'Conecté la SNES a un monitor CRT viejo y se ve cien veces más nítido que cualquier emulador #snes #crt #retro', hoursAgo: 32 },
  { key: 'diego_gb', author: 'diego_retro', content: 'Restaurando una GameBoy clásica con carcasa translúcida verde estilo oomfy #gameboy #vintage #arcade', hoursAgo: 11 },
  { key: 'renata_anime', author: 'renata_anime', content: 'El opening de este anime de temporada ya no se me sale de la cabeza @sofia_art #anime #opening #temporada', hoursAgo: 29 },
  { key: 'renata_manga', author: 'renata_anime', content: 'Acabo de leer el último capítulo de mi manga shonen favorito y necesito hablar de ese giro #manga #shonen #capitulo', hoursAgo: 7 },
  { key: 'fede_meme', author: 'fede_memes', content: 'Cuando dices "solo arreglo un bug chiquito" y terminas refactorizando 14 archivos jaja #meme #jaja #codigo', hoursAgo: 26 },
  { key: 'fede_shitpost', author: 'fede_memes', content: 'Mi productividad depende en un 80% de qué tan linda se ve la fuente monospace #shitpost #humor #risa', hoursAgo: 5 },
  { key: 'juli_node', author: 'juli_code', content: 'Probando una API en Node.js con PostgreSQL y MongoDB trabajando juntos para identidad y feeds #nodejs #backend #api', hoursAgo: 24 },
  { key: 'juli_ia', author: 'juli_code', content: 'Corriendo modelos de inteligencia artificial locales en Linux con buena GPU para tareas repetitivas #linux #gpu #ia', hoursAgo: 4 },
  { key: 'bruno_indie', author: 'bruno_indie', content: 'Hoy implementé el inventario y el sonido retro para mi videojuego indie. Se siente real #videojuego #pixelart #juego', hoursAgo: 20 },
  { key: 'mora_photo', author: 'mora_quiet', content: 'Noche despejada en la montaña, foto de larga exposición al universo y silencio absoluto #fotografia #espacio #paisaje', hoursAgo: 15 },
  { key: 'leo_hi', author: 'leo_newbie', content: 'Hola @oomfy_admin y comunidad! Recién llego a oomfy, recomienden hilos de gaming y humor #comunidad #oomfy #gaming', hoursAgo: 3 },
  { key: 'luna_shout', author: 'luna_dev', content: 'Gran laburo @oomfy_admin con el nuevo stack local, la app vuela en escritorio y móvil #oomfy #frontend #tecnologia', hoursAgo: 2 },
];

export const DEMO_POLLS: readonly DemoPollSeed[] = [
  { key: 'poll_stack', author: 'luna_dev', content: '¿Qué prefieren para el frontend de un proyecto personal nuevo? #desarrollo #react #typescript', options: ['React + Vite', 'Next.js', 'SvelteKit', 'Astro'], hoursAgo: 30 },
  { key: 'poll_game', author: 'nico_gamer', content: '¿Qué consola retro les trae más nostalgia? #retro #gaming #nintendo', options: ['SNES', 'PlayStation 1', 'GameBoy Color', 'Nintendo 64'], hoursAgo: 21 },
  { key: 'poll_music', author: 'mateo_beats', content: '¿Mejor música para concentrarse frente al código? #musica #playlist', options: ['Synthwave', 'Lo-fi', 'OST videojuegos', 'Silencio total'], hoursAgo: 13 },
  { key: 'poll_theme', author: 'pixel_kuro', content: '¿Qué paleta les gustaría para editar sprites esta semana? #pixelart #aseprite', options: ['GameBoy 4 colores', 'Cyberpunk neón', 'Cálida de otoño'], hoursAgo: 6 },
];

export const DEMO_THREADS: readonly DemoThreadSeed[] = [
  { key: 'thread_dev', author: 'luna_dev', hoursAgo: 40, posts: [
    'Hilo rápido de arquitectura en Node.js y TypeScript para no sufrir en proyectos medianos (1/3) #desarrollo #typescript #api',
    'Separá tus controladores HTTP de tus servicios de negocio. El servicio no debería saber si lo llama Express, Socket.IO o un script (2/3) #backend #codigo',
    'Centralizá tus contratos con Zod en un paquete compartido y validá siempre en el borde. Ahorra horas de depuración (3/3) #javascript #software',
  ] },
  { key: 'thread_pixel', author: 'pixel_kuro', hoursAgo: 27, posts: [
    'Cómo elijo paletas de color para pixel art cuando no quiero usar más de 8 tonos (1/3) #pixelart #aseprite',
    'Primero defino la silueta en dos grises: si se entiende en blanco y negro, va a funcionar con cualquier paleta (2/3) #sprite #dibujo',
    'Después muevo el hue en sombras hacia azul o violeta y en luces hacia amarillo suave. Cambia todo (3/3) #arte #16bit',
  ] },
  { key: 'thread_astro', author: 'tomas_astro', hoursAgo: 19, posts: [
    'Tres curiosidades del espacio que siempre sorprenden en astronomía (1/3) #ciencia #espacio #astronomia',
    'Un día en Venus dura más que un año en Venus porque gira muy despacio sobre su propio eje (2/3) #universo #fisica',
    'En Saturno y Júpiter podría llover diamantes por las presiones extremas de su atmósfera (3/3) #nasa #investigacion',
  ] },
];

export const DEMO_REPLIES: readonly DemoReplySeed[] = [
  { key: 'rep_admin_1', parentKey: 'admin_welcome', author: 'luna_dev', content: 'Excelente iniciativa, listo para probar las timelines y la moderación #comunidad', hoursAgo: 62 },
  { parentKey: 'rep_admin_1', author: 'pixel_kuro', content: 'Coincido, el tema verde retro en oscuro quedó brutal #retro', hoursAgo: 61 },
  { parentKey: 'admin_welcome', author: 'sofia_art', content: 'Ya guardé un par de hilos para testear las carpetas de marcadores', hoursAgo: 60 },
  { parentKey: 'admin_docker', author: 'juli_code', content: 'Correr DSE y Redis en local cambia totalmente el ritmo de desarrollo #tecnologia', hoursAgo: 25 },
  { parentKey: 'admin_feedback', author: 'diego_retro', content: 'Un modo CRT opcional sería un sueño jaja #retro #humor', hoursAgo: 5 },
  { parentKey: 'admin_feedback', author: 'valen_cine', content: 'Poder filtrar rápido por temas desde explorar viene genial', hoursAgo: 4 },
  { parentKey: 'luna_ts', author: 'juli_code', content: 'Literalmente la mejor feature de TypeScript para APIs grandes #typescript', hoursAgo: 58 },
  { parentKey: 'kuro_sprite', author: 'sofia_art', content: 'Esa paleta se ve increíble, me encanta el contraste #pixelart', hoursAgo: 54 },
  { parentKey: 'mateo_vinyl', author: 'diego_retro', content: 'El synthwave de madrugada con auriculares es invencible #musica', hoursAgo: 50 },
  { parentKey: 'nico_rpg', author: 'fede_memes', content: 'Clásico, el backlog de Steam no se termina nunca jaja #steam #meme', hoursAgo: 44 },
  { parentKey: 'renata_anime', author: 'sofia_art', content: 'El opening tiene una animación de primer nivel #anime', hoursAgo: 27 },
  { parentKey: 'leo_hi', author: 'oomfy_admin', content: '¡Bienvenido @leo_newbie! Date una vuelta por Para ti y Explorar #oomfy', hoursAgo: 2 },
];

export const DEMO_QUOTES: readonly DemoQuoteSeed[] = [
  { targetKey: 'admin_welcome', author: 'mateo_beats', content: 'Arrancando en oomfy local, vengan por recomendaciones de música retro #musica #oomfy', hoursAgo: 55 },
  { targetKey: 'kuro_sprite', author: 'bruno_indie', content: 'Necesito este nivel de detalle para el mapa de mi juego indie #pixelart #gaming', hoursAgo: 48 },
  { targetKey: 'tomas_nasa', author: 'mora_quiet', content: 'Motivo número 100 por el que amo la fotografía nocturna #fotografia #ciencia', hoursAgo: 31 },
  { targetKey: 'luna_ts', author: 'oomfy_admin', content: 'Regla de oro del proyecto: contratos compartidos y cero any #typescript #desarrollo', hoursAgo: 20 },
];
