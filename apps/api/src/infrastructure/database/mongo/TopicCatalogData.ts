export interface SeedTopicDefinition {
  slug: string;
  name: string;
  keywords: string[];
}

export const DEFAULT_TOPIC_CATALOG: readonly SeedTopicDefinition[] = [
  { slug: 'gaming', name: 'Gaming', keywords: ['juego', 'juegos', 'videojuego', 'steam', 'nintendo', 'playstation', 'xbox', 'pc gaming', 'minecraft', 'valorant', 'rpg'] },
  { slug: 'arte-digital', name: 'Arte Digital', keywords: ['ilustracion', 'dibujo', 'boceto', 'fanart', 'arte', 'clip studio', 'procreate', 'blender', '3d', 'oc'] },
  { slug: 'desarrollo-web', name: 'Desarrollo Web', keywords: ['react', 'typescript', 'javascript', 'css', 'html', 'frontend', 'backend', 'api', 'nodejs', 'programacion', 'codigo'] },
  { slug: 'musica', name: 'Música', keywords: ['cancion', 'album', 'disco', 'spotify', 'banda', 'concierto', 'temazo', 'playlist', 'vinilo', 'musica'] },
  { slug: 'pixel-art', name: 'Pixel Art', keywords: ['pixelart', 'pixel', 'aseprite', 'sprite', 'tileset', 'isometrico', '8bit', '16bit'] },
  { slug: 'anime', name: 'Anime & Manga', keywords: ['anime', 'manga', 'episodio', 'capitulo', 'temporada', 'opening', 'seiyuu', 'shonen', 'anilist'] },
  { slug: 'tecnologia', name: 'Tecnología', keywords: ['hardware', 'software', 'linux', 'ia', 'inteligencia artificial', 'gpu', 'cpu', 'movil', 'app', 'gadget'] },
  { slug: 'retro', name: 'Retro', keywords: ['retro', 'nostalgia', 'clasico', 'arcade', 'crt', 'snes', 'ps1', 'gameboy', 'vintage'] },
  { slug: 'cine-series', name: 'Cine y Series', keywords: ['pelicula', 'serie', 'cine', 'estreno', 'trailer', 'temporada', 'director', 'netflix', 'documental'] },
  { slug: 'humor', name: 'Humor y Memes', keywords: ['meme', 'memes', 'jaja', 'chiste', 'shitpost', 'risa', 'gracioso', 'comedia'] },
  { slug: 'fotografia', name: 'Fotografía', keywords: ['foto', 'fotografia', 'camara', 'lente', 'retrato', 'paisaje', 'analogica'] },
  { slug: 'ciencia', name: 'Ciencia', keywords: ['ciencia', 'espacio', 'astronomia', 'fisica', 'biologia', 'nasa', 'universo', 'investigacion'] },
  { slug: 'comunidad', name: 'Comunidad', keywords: ['oomfy', 'oomfies', 'comunidad', 'debate', 'hilo', 'pregunta', 'opinion', 'buenos dias'] },
];
