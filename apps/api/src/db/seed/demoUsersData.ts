import type { ChatPrivacy, GrantableBadgeId, Role } from '@oomfy/shared';

export const DEMO_EMAIL_DOMAIN = 'demo.oomfy.local';
export const DEMO_PASSWORD = 'Demo1234!';

export interface DemoUserSeed {
  username: string;
  name: string;
  role: Role;
  bio: string;
  pronouns: string;
  location: string;
  badges?: GrantableBadgeId[];
  chat_privacy?: ChatPrivacy;
  topics: string[];
  ageDays: number;
}

export interface SeededUser {
  id: string;
  username: string;
  name: string;
  email: string;
  role: Role;
  topics: string[];
}

export const DEMO_USERS: readonly DemoUserSeed[] = [
  { username: 'luna_dev', name: 'Luna Dev', role: 'mod', bio: 'TypeScript, React y cafés fríos. Moderando este rincón retro.', pronouns: 'ella', location: 'Buenos Aires', badges: ['early_adopter'], topics: ['desarrollo-web', 'tecnologia', 'comunidad'], ageDays: 58 },
  { username: 'pixel_kuro', name: 'Kuro', role: 'member', bio: 'Sprites 16x16, paletas de 8 colores y tilesets en Aseprite.', pronouns: 'él', location: 'Montevideo', badges: ['beta_tester'], topics: ['pixel-art', 'retro', 'gaming'], ageDays: 54 },
  { username: 'mateo_beats', name: 'Mateo Beats', role: 'member', bio: 'Vinilos, synthwave y playlists de madrugada.', pronouns: 'él', location: 'Córdoba', badges: ['early_adopter'], topics: ['musica', 'retro', 'cine-series'], ageDays: 50 },
  { username: 'sofia_art', name: 'Sofía Art', role: 'member', bio: 'Ilustración digital, fanarts de anime y bocetos diarios.', pronouns: 'ella', location: 'Madrid', badges: ['beta_tester'], topics: ['arte-digital', 'anime', 'pixel-art'], ageDays: 47 },
  { username: 'nico_gamer', name: 'Nico', role: 'member', bio: 'RPGs infinitos, speedruns y perder en ranked con estilo.', pronouns: 'él', location: 'Santiago', topics: ['gaming', 'humor', 'tecnologia'], ageDays: 42 },
  { username: 'valen_cine', name: 'Valen', role: 'member', bio: 'Cine indie, fotografía 35mm y soundtracks que dan escalofríos.', pronouns: 'elle', location: 'CDMX', topics: ['cine-series', 'fotografia', 'musica'], ageDays: 39 },
  { username: 'tomas_astro', name: 'Tomás Astro', role: 'member', bio: 'Curiosidades de astronomía, física y telescopios caseros.', pronouns: 'él', location: 'Rosario', badges: ['early_adopter'], topics: ['ciencia', 'tecnologia', 'comunidad'], ageDays: 36 },
  { username: 'camila_photo', name: 'Camila', role: 'member', bio: 'Luz natural, retratos urbanos y cámaras analógicas.', pronouns: 'ella', location: 'Bogotá', topics: ['fotografia', 'arte-digital', 'cine-series'], ageDays: 33 },
  { username: 'diego_retro', name: 'Diego CRT', role: 'member', bio: 'SNES, PS1, GameBoy y tardes de arcade.', pronouns: 'él', location: 'Lima', topics: ['retro', 'gaming', 'musica'], ageDays: 30 },
  { username: 'renata_anime', name: 'Renata', role: 'member', bio: 'Anime de temporada, manga shonen y memes dudosos.', pronouns: 'ella', location: 'Barcelona', badges: ['beta_tester'], topics: ['anime', 'arte-digital', 'humor'], ageDays: 27 },
  { username: 'fede_memes', name: 'Fede', role: 'member', bio: 'Shitpost artesanal, humor absurdo y café instantáneo.', pronouns: 'él', location: 'La Plata', topics: ['humor', 'gaming', 'comunidad'], ageDays: 24 },
  { username: 'juli_code', name: 'Julián Code', role: 'member', bio: 'Backend Node.js, bases políglotas y experimentos de IA.', pronouns: 'él', location: 'Medellín', topics: ['desarrollo-web', 'ciencia', 'tecnologia'], ageDays: 21 },
  { username: 'bruno_indie', name: 'Bruno Indie', role: 'member', bio: 'Haciendo un juego indie en mis ratos libres.', pronouns: 'él', location: 'Valencia', topics: ['gaming', 'pixel-art', 'musica'], ageDays: 18 },
  { username: 'mora_quiet', name: 'Mora', role: 'member', bio: 'Astrofotografía y lecturas tranquilas. DMs solo a seguidos.', pronouns: 'ella', location: 'Bariloche', chat_privacy: 'following', topics: ['fotografia', 'ciencia', 'cine-series'], ageDays: 15 },
  { username: 'leo_newbie', name: 'Leo', role: 'member', bio: 'Recién llegado a oomfy. Explorando hilos y recomendaciones.', pronouns: 'él', location: 'Sevilla', topics: ['comunidad', 'humor', 'gaming'], ageDays: 5 },
];
