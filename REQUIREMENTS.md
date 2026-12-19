# Oomfy — Memoria Técnica y Especificación de Arquitectura

> **Versión:** 4.1.0 | **Estado:** Producción (`oomfy.online` / `api.oomfy.online`)  
> **Última actualización:** Diciembre 2026 | **Último hito:** 95  
> **Propósito:** Memoria técnica autocontenida y fuente de verdad para agentes de Antigravity. Mantenida bajo **750 líneas / 44 KB** para leerse completa en una sola llamada de `read_file`.

---

## 1. Resumen y Stack Actual

**Oomfy** es una red social y plataforma de microblogging en tiempo real (estilo Twitter/X) con hilos, multimedia procesada (WebP + GIF→MP4), encuestas, guardados por carpetas, emotes personales, timeline "Para ti", presencia de seguidos, mensajería directa en tiempo real (estilo Discord), salas de radio sincronizadas (**Radio Oomfy**), notificaciones Web Push, moderación/administración y PWA.

- **Monorepo:** PNPM Workspaces (`pnpm@11.11.0`, Node >= 20), 3 paquetes: `@oomfy/shared`, `@oomfy/api`, `@oomfy/web`.
- **Lenguaje:** TypeScript `^5.7.2` (`strict: true`).
- **Backend (`apps/api`):** Express `^4.21.2`, Socket.IO `^4.8.1`, Zod `^4.6.7`, Helmet `^8.3.0`, bcrypt `^6.0.0`, jsonwebtoken, multer, sharp `^0.35.6`, ffmpeg-static, file-type, resend `^6.38.0`, web-push.
- **Frontend (`apps/web`):** React `^18.3.1`, Vite `^6.0.7`, React Router `^7.18.5`, Tailwind CSS `^3.4.17`, TanStack Query `^5.64.1`, Zustand `^5.0.3`, socket.io-client, lucide-react.
- **Persistencia políglota:**
  - **PostgreSQL (`pg`):** Identidad ACID crítica, credenciales, invitaciones, sesiones y tokens.
  - **MongoDB (`mongodb`):** Perfiles decorativos/medios, publicaciones, grafo social, notificaciones, afinidades, legales, reportes, cola de medios e idempotencia.
  - **Apache Cassandra / DataStax Astra DB (`@datastax/astra-db-ts ^2.3.0`):** Chats y mensajería directa.
  - **Upstash Redis (`@upstash/redis ^1.41.1`):** Caché "Para ti" (`NoopForYouCacheAdapter` fallback) y estado efímero de Radio Oomfy (`InMemoryRadioStateAdapter` fallback).
- **Testing:** Vitest `^4.1.12`, Supertest `^7.0.0`, React Testing Library `^16.1.0` (`212` archivos de test).

> `legacy/` y `tasks/` existen en raíz como archivo histórico/planificación inactiva; **no son parte del runtime**.

---

## 2. Reglas Operativas e Invariantes Críticas para Agentes

1. **RNF-01 — Modularidad (SRP):** Mantener archivos nuevos y editados en `<= ~100 LOC`. Descomponer lógica compleja en helpers/servicios/hooks de responsabilidad única.
2. **RNF-02 — Tipado estricto:** TypeScript sin `any` innecesarios. DTOs, tipos, constantes y esquemas Zod viven en `@oomfy/shared`.
3. **RNF-06 — Migraciones seguras:** Todo cambio en PostgreSQL, MongoDB o Cassandra debe tener migración idempotente (`up` y, cuando aplique en PG, `down/`).
4. **RNF-08 — Limpieza total de pruebas:** Cualquier test que inserte registros en MongoDB, PostgreSQL o Cassandra DEBE eliminar todos los rastros en `afterAll`/`afterEach`.
5. **BSON UUID canónico en MongoDB:**
   - `_id` y toda referencia UUID (`user_id`, `publication_id`, `follower_id`, `followed_id`, `parent_publication_id`, `root_publication_id`, `target_publication_id`, `thread_ids`, `pinned_publication_id`, `creator_id`, `topic_id`, `author_id`, `blocker_id`, `blocked_id`, `reply_mentions[].id`, etc.) se guardan como **BSON `UUID` (subtipo 4)**.
   - Toda clave llamada literalmente `id` (`id`, `author.id`, `sender.id`, `target_publication.id`) se conserva como **`string`**.
   - Usar siempre `MongoIdHelper` / `UuidFieldConverter`.
6. **Secretos y campos internos prohibidos en salidas públicas/exports:**
   - Jamás exponer `password`, `email` (en MongoDB/Cassandra ni en `GET /admin/users`), `cloudinary_public_id`, `cloudinary_public_ids`, `delete_url`, `delete_urls`, `imgbb_id`, `media_meta_json` ni tokens en crudo.
   - `ProfileMediaService` y `PublicationMediaSanitizer` gestionan estas referencias internamente.
7. **Vistas persistentes en frontend (`PersistentViewHost`):**
   - Las vistas fijadas y cacheadas **no se desmontan** al cambiar de ruta; se ocultan con `inert` + `aria-hidden` + clase `spa-view-inactive`.
   - Usar `useViewActive()`, `useRevalidateOnViewResume()` y `useViewSearchParams()` en lugar de depender solo de efectos de montaje/desmontaje.
8. **Montaje de API y CORS:**
   - `Server.ts` monta `apiRouter` tanto en `/` (canónico para `https://api.oomfy.online`) como en `/api` (alias secundario).
   - `trust proxy = 1`, límite JSON/urlencoded `1mb`, rate limit global `180/min`.
9. **Orden de compilación:** Compilar `@oomfy/shared` antes de `@oomfy/api` o `@oomfy/web` (los scripts `build:api` y `build:web` ya lo hacen).
10. **Caché de seguridad única:** La CSP y cabeceras HTTP canónicas viven en `packages/shared/src/constants/security.ts` (`SecurityHeaders.ts`, `SocketGateway.ts` y `vite.config.ts`). Ver drifts conocidos en §11.
11. **Contadores no negativos y sincronización cross-collection:** Al mutar `name`, `username`, `role`, `badges`, `icon_url` o `banner_url`, usar `UserSyncService` (ejecutado en segundo plano vía `BackgroundTaskDispatcher`).

### Decisiones Superadas (NO reintroducir)

| Antes | Ahora (vigente) |
|---|---|
| Frontend Vanilla JS en `/public` + `window.app` | SPA React + Vite + TS en `apps/web` |
| `oomfy` view, `icon`/`banner`/`chat`/`participant`/`message` en PG | Eliminados en `010_drop_non_critical_member_data.sql` |
| Chats y mensajes en PostgreSQL o MongoDB | Apache Cassandra / DataStax Astra DB (Hito 80) |
| Tenor API | Eliminado; GIFs vía **Klipy API** |
| Prefijo `/api` obligatorio | Rutas montadas en `/` (con alias `/api`) (Hito 36) |
| "Miembros en línea" global / `show_online_status` | Eliminado (Hito 77); reemplazado por presencia de **seguidos** + `notify_followers_on_connect` (Hito 82) |
| Refresh token rotativo destructivo con expiración 30d | Refresh token estable no destructivo sin expiración fija (Hito 87) |
| Badge por defecto `member` ("Miembro") | Eliminado (Hito 88); solo `admin`, `mod`, `beta_tester`, `early_adopter` |
| 12 emotes globales (`name_lower` único global) | 6 emotes por colección personal (`{ creator_id, name_lower }`) (Hito 58) |
| `MediaWarning` `'nsfw'` | Valores válidos: `'spoiler' \| 'sensitive'` |
| `EMOTE_MAX_DIMENSION = 256` | `LIMITS.EMOTE_MAX_DIMENSION = 128` (256 KB máx.) |
| `seen:{userId}` como Redis `SET` | Redis **`ZSET`** (max 2000, TTL 7d) |

---

## 3. Requerimientos Funcionales Vigentes (RF)

- **Identidad y Autenticación (`auth`):**
  - Registro con `email`, `username` (`USERNAME_REGEX = /^[a-zA-Z0-9_]+$/`, 3–20), `name` (1–32), `password` (8–128, bcrypt coste 12), `accepted_terms: true` e `invite_code` si `invite_only_signups` está activo.
  - Verificación por correo vía **Resend** (`POST /auth/verify`, token opaco CSPRNG 256-bit guardado como hash SHA-256). Recuperación de contraseña (`/forgot-password`, `/reset-password`) y recordatorio de usuario (`/forgot-username`).
  - Access Token JWT (15m) solo en memoria (`sessionTokenMemory.ts`). Refresh Token JWT persistente sin expiración fija, refresco **no destructivo** (`POST /auth/refresh`, alias `/refresh-token`) que actualiza `last_active_at` sin rotar destructivamente ni sobrescribir `created_at`.
  - Cookie `__Secure-refresh_token`: same-site `SameSite=Lax; HttpOnly; Secure; Domain=.oomfy.online; Max-Age=400d`; cross-site (`*.onrender.com`) `SameSite=None; Secure; Partitioned` (CHIPS). Respaldo aislado en IndexedDB `oomfy_auth_meta` (`sessionStorageBackup.ts`).
  - Logout revoca la sesión en PG, limpia `oomfy_auth_meta`, emite `SIGNED_OUT` por `BroadcastChannel('oomfy_auth_sync')` y devuelve `Clear-Site-Data: "cookies"`.
  - Solo códigos explícitos en `AUTH_ERROR_CODES` (`SESSION_REVOKED`, `ACCOUNT_SUSPENDED`) fuerzan cierre de sesión; errores `5xx`/`429`/`408`/red/HTML reintentan con backoff.
- **Sesiones (`sessions`):** Auditoría por UUID, IP real (`trust proxy`), plataforma/SO/navegador (detección Brave vía `Sec-CH-UA` y `(PWA)` vía `X-Oomfy-Client-Mode`), `created_at` y `last_active_at`. Revocación individual (incluyendo sesión actual) o `DELETE /sessions/others`.
- **Perfiles, Badges e Invitaciones (`members`, `invites`):**
  - Lectura por `username` desde MongoDB (`name`, `bio` <=500, `pronouns` <=32, `location` <=16, `link` <=100, `badges`, `pinned_publication_id`, contadores). `icon`/`banner` con redirección 302 cacheable (`GET /members/:username/icon|banner`, `max-age=86400, stale-while-revalidate=604800`).
  - Cambio de `@username` bajo transacción `SERIALIZABLE` en PG + propagación `UserSyncService`; cambio de email verificado (`/settings/email/request` + `/settings/email/confirm`); cambio de contraseña revoca sesiones y desconecta sockets.
  - Exportación JSON (`GET /members/me/export`) y eliminación irreversible en cascada (`DELETE /members/me`).
  - **Badges estilo Discord (`packages/shared/src/types/badge.ts`):** `admin` ("Administrador"), `mod` ("Moderador"), `beta_tester` ("BETA TESTER", auto para rol `tester`), `early_adopter` ("DE LOS PRIMEROS"). Iconos SVG simétricos `viewBox="0 0 24 24"`, tooltips `popover="hint"` + `interestfor` + CSS Anchor Positioning.
  - **Invitaciones (`/invites`):** Configurables en `system_settings` (`invite_only_signups`, `allow_member_invites`, `member_invite_cooldown_hours` default `168h`). Reclamo atómico en PG (`invite_codes` con `FOR UPDATE`) dentro de la transacción `SERIALIZABLE` de `SignupService`.
- **Publicaciones, Hilos y Menciones Acumuladas (`publications`):**
  - Tipos: `default`, `reply`, `quote`, `shared`. Texto hasta `1024` caracteres (sin límite para `admin` autenticado y validado en PG). Markdown seguro en `markdownParser.ts`, `:emotes:` por autor (`FormattedText`), `@menciones` (máx. 10/post), `#hashtags`, enlaces seguros con `ExternalWarningView` (`/external`) para dominios externos.
  - Creación individual (`POST /publications`) o hilos en lote de 2–25 posts (`POST /publications/threads`, máx. 40 imágenes, soporte `Idempotency-Key` TTL 24h en `idempotency_keys`).
  - Previsualización dinámica de hilos del autor (`author_thread_preview`, `author_thread_remaining_count`) y subhilos (`subthread_preview`, `subthread_remaining_count`, `has_author_reply`), paginados vía `GET /publications/:id/subthread?mode=author|subthread&offset&limit` y ancestros vía `GET /publications/:id/ancestors`. Ocultados en pestaña `Me gusta`.
  - **Menciones acumuladas en hilos (Hito 86):** `reply_mentions` (máx. `50`), exclusión selectiva mediante `excluded_reply_mentions` (`ReplyMentionsSelector`, autor padre directo siempre fijo), notificaciones deduplicadas (`comment` al padre directo, `mention` al resto), popover `"y X más"` (`ReplyMentionsOverflowPopover`) y **"Dejar de mencionarme"** (`POST /publications/:id/unmention`, colección `thread_unmentions`, `$pull` retroactivo y `@handle` plano no enlazado).
  - Publicaciones fijadas (`POST/DELETE /publications/:id/pin` y `/members/me/pin`), encuestas (`POST /publications/:id/poll/vote`, 2–6 opciones, 10–1440 min, default 60), embeds automáticos (Spotify, YouTube, TikTok, Twitter/X, Wikipedia, AniList/MAL, video directo, Open Graph).
  - Vista de interacciones (`/publication/:id/interactions`): pestañas `quotes` / `shares` / `likes` con `useTabSwipe`.
- **Pipeline Multimedia e Híbrido Cloudinary → ImgBB (Hitos 78 y 84):**
  - Validación por **magic bytes** con `file-type` (`jpg/jpeg`, `png`, `webp`, `heic/heif`, `gif`). Límites: `10 MB` imágenes, `15 MB` GIFs.
  - Imágenes (`ImageProcessorService`): `sharp` `.rotate()` (elimina EXIF/GPS) → WebP `quality: 81`, variantes responsivas deduplicadas sin upscaling (`thumb: 320`, `feed: 1080`, `large: 2048`).
  - GIFs (`GifVideoProcessorService`): `ffmpeg-static` → MP4 H.264 (`yuv420p`, `+faststart`, `-an`) dimensiones pares + `poster.webp` (`type: 'gif_video'`, `variants.mp4`, `variants.poster`).
  - Advertencias visuales `MediaWarning`: `'spoiler' | 'sensitive'`.
  - Ingesta primaria en **Cloudinary** (API REST firmada SHA-1) con fallback automático a **ImgBB**. Jobs en `media_migration_jobs` para imágenes (omite `gif_video`): `MediaMigrationWorker` corre cada `30s`, antigüedad mínima `5m`, lease `120s`, circuit breaker `5m`, hasta `8` intentos, reescribe referencias activas/denormalizadas (incluyendo Cassandra y MongoDB) y espera `24h` de gracia antes de `CloudinaryStorageAdapter.destroy`. Borrado manual destruye activos de inmediato y cancela jobs.
- **Grafo Social, Bloqueos y Recomendaciones (`follows`, `aux`):**
  - Seguir/dejar de seguir (`POST/DELETE /follows/:username`), **eliminar seguidor** (`DELETE /follows/followers/:username`), listas paginadas por `offset` (`/followers`, `/following`, `/followed`).
  - Bloqueo bidireccional (`POST/DELETE /members/:username/block` y `/follows/:username/block`): rompe follows y prohíbe seguir, dar like, compartir, responder, citar o chatear.
  - **"A quién seguir" (Hito 92):** Top `2` en escritorio (`LIMITS.SUGGESTED_MEMBERS_ASIDE_LIMIT = 2`, `GET /aux/suggested-members?limit=2`). Motor `SuggestedMembersService` + `SuggestedMemberScorer` (grafo 2do grado + `follows_you`, afinidades/notificaciones 30d, actividad/engagement 14d, temas compartidos, completitud de perfil). Muestra `"Te sigue"` y `"N en común"`.
  - **"Publicación semanal" (Hito 91):** `GET /publications/highlights/weekly` (`default`/`quote` últimos 7 días, excluye bloqueos, caché 45s). Fórmula canónica en `packages/shared/src/constants/engagement.ts`: `LIKE: 1`, `COMMENT: 3`, `SHARE: 4`, `QUOTE: 4` (reutilizada por `ForYouScorer` y `ForYouTrendingService`). Banner `WeeklyTopPublicationBanner` solo en escritorio sin mostrar puntaje numérico.
- **Timeline "Para ti" y Temas (`timeline`, `topics`):**
  - Pestañas en `HomeView`: `Para ti | Global | Siguiendo` (`Para ti` por defecto). Patrón `TimelineStrategy`: recall en 4 pools, filtrado duro, scoring con decaimiento y diversidad, reciclaje continuo `ForYouBackfillHelper` (`unseen -> recycled`).
  - Tracking en lotes (`POST /timeline/views`, máx 50), onboarding de 3–5 temas (`/topics/me/interests`), clasificación automática (`PublicationTopicClassifier`), afinidades en `user_topic_affinity` y `user_author_affinity`.
- **Guardados, Emotes y Temas Visuales (`bookmarks`, `settings`):**
  - Guardados privados en carpetas (máx. `50` carpetas, nombre <= `48`), mover y reordenar (`PUT /bookmarks/reorder`).
  - Emotes personales: máx. `6` por usuario (`EMOTE_MAX_FILE_BYTES = 256 KB`, `EMOTE_MAX_DIMENSION = 128`), nombre `^[a-zA-Z0-9_]{2,32}$`, renderizados según `authorId`, autocompletado propio `:emote:` y `@usuario`, importación de emotes ajenos (`POST /settings/emotes/:id/import`).
  - Editor de tema visual y color de acento (`themeStore`, `themeEngine`).
- **Notificaciones en Tiempo Real y Web Push (`notifications`):**
  - Eventos: `upvote`, `share`, `comment`, `quote`, `mention`, `follow` (agrupación en `upvote`/`share`). Despacho unificado por `NotificationDispatcher` (Mongo + Socket.IO + Web Push).
  - Frontend MVC endurecido (Hito 94): `NotificationIdentityMap` es única fuente de verdad (orden `created_at DESC`, desempate monotónico `receivedSeqById`, preservación de `target_publication`, `pendingCount: number | null`, reconciliación autoritativa sin borrar llegadas en tiempo real); `NotificationController` maneja deduplicación en vuelo, `unreadEpoch`, `reconcileClientSync` y `syncOnViewEnter`; `NotificationsView` usa `useNotificationsList`; `useNavBadges` usa `authoritativePending ?? notifData?.count ?? 0`.
  - Web Push VAPID con cabeceras APNs (`apns-push-type: 'alert'`, `apns-priority: '10'`, `TTL: 86400`), preferencias por categoría (`messages`, `replies`, `quotes`, `upvotes`, `shares`, `follows`, `mentions`), persistencia de suscripción entre sesiones con transferencia de titularidad, marcado `expired` en 400/403/404/410, renovación en `pushsubscriptionchange` (`sw.js`) y `PushReconnectBanner` para iOS Safari. Iconos resueltos por `NotificationIconHelper` con fallback a `/assets/oomfy-logo-black-bg.png`.
- **Mensajería Directa en Cassandra, Privacidad, Sonidos y Dual UI (Hitos 80–83, 89–90):**
  - Chats 1-a-1 (`POST /chats/start`), envío multipart o JSON (`POST /chats/messages`, 1024 chars / sin límite admin), compartir publicación (`POST /chats/share-publication`), respuestas `reply_to`, borrado propio/staff (`DELETE /chats/messages/:id`), marcado leído (`POST /chats/:id/read`), pre-sync no destructivo (`GET /chats/:id/messages?mark_read=false`), `unread_count` por chat en `GET /chats`, envío optimista con reintento/descarte, `user-typing`/`user-stop-typing` también en tarjetas de la barra lateral.
  - **Privacidad de chats (Hito 81):** `chat_privacy` (`everyone` | `following` | `none`) vía `PUT /settings/chat-privacy`, aplicada por igual a todos los roles en creación y envío (HTTP/Socket/compartir).
  - **Sonidos Beta y Zumbidos (Hitos 81–82):** `SoundEngine` (`soundStore`, Web Audio API, **`enabled: true` por defecto**), sonidos sutiles de chat/zumbido/conexión/interacción; zumbido `POST /chats/:id/nudge` con cooldown 15s y vibración respetando `prefers-reduced-motion`.
  - **Arquitectura dual y teclado móvil (Hito 83):** `ChatsView` despacha `DesktopChatsView` o `MobileChatsView` (`MobileChatInbox`/`MobileChatRoom`) sobre el mismo `useChatsController` + `ChatController` + `ChatIdentityMap`. En móvil, `isMobileChatRoomOpen` desmonta `MobileBottomNav`; `useMobileChatViewport` y `iosStandaloneViewport` gestionan `visualViewport` (`interactive-widget=resizes-content`) y recuperación de barra en iOS Standalone PWA.
  - **Swipe-to-reply seguro (Hito 89):** `useSwipeReply` + `swipeReplyHelpers`: exclusión bilateral de `44px` contra gesto atrás de Android, confirmación estricta en `onTouchEnd` (sin long-press), umbral `56px`, cancelación ante `onTouchCancel`/multi-toque/`popstate`/`blur`/`visibilitychange`/salto `visualViewport > 40px`, `overscroll-behavior-x: none`.
- **Presencia de Seguidos en Vivo (Hitos 82 y 93):**
  - `PresenceService` + `GET /follows/online` + `PUT /settings/presence` (`notify_followers_on_connect`). Avisa a seguidores conectados al ingresar o volver tras ausencia `>= 10 min` (`user:connected_alert`).
  - Escritorio: `OnlineFollowingBanner` muestra hasta 6 seguidos conectados del pool completo en memoria con rotación.
  - Móvil (`< 1024px`): toasts superiores (`PresenceToastStack` + `useToastSwipeDismiss`, `dy <= -24px` / `|dx| >= 56px` / tap / botón `44×44px`) respetando `env(safe-area-inset-top)`; botón `"Conectados"` en `Header` de `HomeView`/`ExploreView` (`hideRefreshOnMobile`) abre `<dialog closedby="any">` (`OnlineFollowingModal`) con la lista completa.
- **Radio Oomfy (Hito 85):**
  - Exclusiva para **usuarios autenticados** (`/radio`, `/radios/*`, eventos `radio:*`).
  - Salas sincronizadas con host (controles `play`/`pause`/`skip`/`previous`/`seek`/`toggle_loop`/`end`, gracia de 4 min si cae el host), cola hasta `200` tracks, importación automática de playlists públicas/no listadas de YouTube (hasta `100` tracks por importación via `ytInitialData` + fallback Atom XML, omite `RD`/`WL`/`LL`), chat efímero con rate limit y reacciones flotantes.
  - `RadioRuntimeHost` mantiene un único `<YouTubeRadioPlayer headless />` persistente en `AppLayout` + `MediaSession`. `RadioMiniBar` arrastrable libremente (`useDraggableFloatingPosition`, persistida en `localStorage`, ocultada en `/radio`, con `RadioAsideBanner` visible o en `isMobileChatRoomOpen`). Sincronización `clockOffset` (reajuste si deriva `> 2000ms`), barra `<progress>`.
- **Reportes, Moderación (`/moderation`) y Administración (`/admin`):**
  - Reportes de publicaciones, usuarios y mensajes (`POST /reports`, `GET /reports`, `PUT /reports/:id`, roles `admin`/`mod`).
  - Panel `/admin` con **8 pestañas**: `stats` (Métricas), `settings` (Ajustes / `SystemSettings`), `users` (Filtros, edición completa incl. reemplazo ciego de email, rol, estado, badges, revocar sesiones), `invites` (Crear/revocar códigos y resetear cooldowns), `media` (Observabilidad Cloudinary→ImgBB, reintentos y `run-now`), `legal` (Editor de `terms`/`privacy` con `require_reacceptance`), `moderation` (Reportes), `push` (Broadcast masivo o por `@username`).
  - Flags de `SystemSettings`: `disable_post_creation`, `disable_profile_editing`, `disable_signups`, `disable_signins`, `invite_only_signups`, `allow_member_invites`, `member_invite_cooldown_hours`, `invite_cooldown_global_reset_at`.
- **Documentos Legales Editables (`legal`):** `GET /legal/:key` (`terms` | `privacy`) público con caché 60s y respaldo local (`termsContent.ts`/`privacyContent.ts`). `PUT /admin/legal/:key` puede disparar `require_reacceptance` poniendo `terms_accepted = false` en PG y MongoDB para usuarios no-admin y reactivando `TermsAcceptanceModal`.
- **SEO Técnico (`seo`):** `/robots.txt`, `/sitemap_index.xml` (alias `/sitemap.xml`), `/sitemap-{static,topics,users-1,posts-1}.xml`, tarjetas OG `1200×630` en `/og/user/:username` (alias `/api/og/user/:username`), `/seo/render` para bots, componente `SeoHead` con canonical, `og:*`, `twitter:card`, `noindex` en thin content y JSON-LD (`WebSite`, `ProfilePage`, `SocialMediaPosting`).
- **Control de Acceso para Invitados:**
  - `GET /publications` sin auth solo permite `author_username` posts (máx. `5`, rechaza `older_id`, `liked_by`, `query`, `feed`, `has_media`, `type=reply`).
  - `GET /publications/:id` sin auth devuelve `guest_limited: true` sin ancestros ni respuestas.
  - `GET /members/:username` sin auth omite `pinned_publication`.
  - Exigen `AuthGuard.requireAuth`: `/timeline/*`, `/interactions/*`, `/bookmarks/*`, `/chats/*`, `/invites/*`, `/sessions/*`, `/radios/*`, `/publications/highlights/weekly`, `/publications/:id/interactions/*`, `/publications/:id/ancestors`, `/publications/:id/subthread`, `/aux/gifs`, `/aux/suggested-members`, `/follows/online`.

---

## 4. Arquitectura de Datos Políglota

### 4.1. PostgreSQL (Núcleo ACID — Migraciones `001`–`010` + `down/009`, `down/010`)
- **`members`:** `id (UUID PK)`, `username (uq_members_username_lower)`, `email (uq_members_email_lower, jamás replicado)`, `password`, `role`, `status`, `terms_accepted`, `terms_accepted_at`, `invited_by_id`, `invite_code_used`, `created_at`, `updated_at`.
- **`session`:** `id (UUID PK)`, `user_id (FK members)`, `created_at`, `last_active_at`, `ip`, `platform`, `token`, `previous_token_hash`.
- **`verification_token`:** `id`, `user_id`, `token_hash (UNIQUE)`, `expires_at`, `used_at`, `created_at`.
- **`password_reset`:** Tokens SHA-256 de recuperación de contraseña.
- **`email_change_token`:** `id`, `user_id`, `new_email`, `token_hash (UNIQUE)`, `expires_at`, `used_at`, `created_at`.
- **`invite_codes`:** `id`, `code (UNIQUE)`, `created_by_id (FK)`, `created_by_role`, `is_admin_created`, `used_by_id (FK)`, `used_at`, `revoked_at`, `created_at`.
- **`migrations`:** Control de versiones SQL.
- *Transacciones `SERIALIZABLE`:* `SignupService` (miembro + invite + verification_token), `SettingsService.updateUsername`, `EmailChangeService.confirmEmailChange`, `AdminUserUpdateService`.

### 4.2. MongoDB (22 colecciones activas + 3 legadas)
- **Activas:** `members`, `publications`, `follows`, `upvotes`, `notifications`, `blocks`, `emotes`, `push_subscriptions`, `bookmark_folders`, `bookmarks`, `poll_votes`, `topics`, `user_topic_affinity`, `user_author_affinity`, `reports`, `system_settings`, `legal_documents`, `media_migration_jobs`, `idempotency_keys` (TTL `expires_at` 24h), `radio_summaries`, `thread_unmentions`, `mongo_migrations`.
- **Legadas (solo rollback/migración):** `chats`, `messages`, `invite_codes`.
- **Índices clave:** `follows: {follower_id, followed_id}` unique + `{followed_id}`; `emotes: {creator_id, name_lower}` unique; `thread_unmentions: {root_publication_id, user_id}` unique; `upvotes: {user_id, publication_id}` unique; `blocks: {blocker_id, blocked_id}` unique; `bookmarks: {user_id, publication_id}` unique; `poll_votes: {publication_id, user_id}` unique; `idempotency_keys: {key, user_id}` unique + TTL.

### 4.3. Apache Cassandra / DataStax Astra DB (8 tablas, `@datastax/astra-db-ts`)
- `chats` (PK `chat_id`)
- `private_chat_pairs` (PK `pair_key`, UUID v5 determinista anti-carreras)
- `user_chats` (PK `user_id`, CLUSTERING `chat_id ASC`)
- `messages_by_chat` (PK `chat_id`, CLUSTERING `sort_key DESC` = `epochMs#messageId`)
- `message_lookup` (PK `message_id`)
- `unread_messages_by_user` (PK `user_id`, CLUSTERING `chat_id ASC, message_id ASC`)
- `messages_by_sender` (PK `sender_id`, CLUSTERING `sort_key DESC`)
- `messages_by_quoted_publication` (PK `quoted_publication_id`, CLUSTERING `message_id ASC`)

### 4.4. Upstash Redis (Claves efímeras)
- **Timeline "Para ti" (`UpstashForYouCacheAdapter`, timeout `1500ms`):**
  - `fy_feed:{userId}` (`ZSET`, max `200`, TTL `720s`)
  - `seen:{userId}` (`ZSET`, max `2000`, TTL `604800s` / 7d)
  - `trending:global` (`ZSET`, max `200`, TTL `300s`)
  - `trending:topic:{slug}` (`ZSET`, max `100`, TTL `300s`)
- **Radio Oomfy (`UpstashRadioStateAdapter`):**
  - `radio:room:{roomId}` (`HASH`, TTL `7200s` / 2h renovable por heartbeat)
  - `radio:queue:{roomId}` (`LIST`, max `200`)
  - `radio:history:{roomId}` (`LIST`)
  - `radio:listeners:{roomId}` (`SET`)
  - `radio:active_rooms` (`ZSET`, score = oyentes)
  - `radio:ratelimit:chat:{roomId}:{userId}` (contador con TTL)

---

## 5. Mapa de Backend (`apps/api`)

### 5.1. Routers REST (`apps/api/src/routes/index.ts`, montados en `/` y `/api`)

| Prefijo | Auth | Endpoints clave |
|---|---|---|
| `/health` | Pública | `GET /health` |
| `/` (`seo.routes`) | Pública | `/robots.txt`, `/sitemap_index.xml`, `/sitemap.xml`, `/sitemap-{static,topics,users-1,posts-1}.xml`, `/og/user/:username`, `/api/og/user/:username`, `/seo/render` |
| `/auth` | Pública | `GET /signup-config`, `POST /signup`, `/verify`, `/signin`, `/refresh`, `/refresh-token`, `/forgot-password`, `/reset-password`, `/forgot-username`, `/logout` |
| `/members` | Mixta | Auth: `GET/PUT /me`, `GET /me/export`, `DELETE /me`, `POST /me/accept-terms`, `POST/DELETE /me/pin`, `POST/DELETE /:username/block`. Pública/Opt: `GET /:username/icon`, `GET /:username/banner`, `GET /:username` |
| `/publications` | Mixta | Opt: `GET /`, `GET /:id`. Auth: `GET /highlights/weekly`, `POST /threads`, `GET /:id/interactions/{quotes,shares,likes,upvotes}`, `GET /:id/ancestors`, `GET /:id/subthread`, `POST/DELETE /:id/pin`, `POST /:id/unmention`, `POST /:id/poll/vote`, `POST /`, `DELETE /:id` |
| `/timeline` | Auth | `GET /for-you`, `GET /global`, `GET /following`, `POST /views` |
| `/topics` | Mixta | Opt: `GET /`. Auth: `GET /me`, `PUT /me/interests` |
| `/invites` | Auth | `GET /me`, `POST /me` |
| `/legal` | Pública | `GET /:key` |
| `/interactions` | Auth | `POST/DELETE /:publicationId/upvote`, `POST/DELETE /:publicationId/share` |
| `/bookmarks` | Auth | `GET/POST /folders`, `PATCH/DELETE /folders/:id`, `PUT /reorder`, `GET/POST /`, `PATCH /:id/folder`, `DELETE /:id` |
| `/follows` | Mixta | Auth: `GET /online`, `POST/DELETE /:username/block`, `DELETE /followers/:username`, `POST/DELETE /:username`. Opt: `GET /:username/{followers,followed,following}` |
| `/notifications` | Mixta | Pública: `GET /vapid-public-key`. Opt: `POST /unsubscribe`. Auth: `GET /`, `GET /unread-count`, `POST /read`, `GET/PATCH /preferences`, `POST /subscribe` |
| `/chats` | Auth | `GET /`, `GET /unread-count`, `GET /:id/messages` (`?mark_read=false`), `POST /start`, `POST /share-publication`, `POST /messages`, `POST /:id/read`, `POST /:id/nudge`, `DELETE /messages/:id` |
| `/sessions` | Auth | `GET /`, `DELETE /others`, `DELETE /:id` |
| `/aux` | Mixta | Auth: `GET /gifs`, `GET /suggested-members`. Opt: `GET /emotes`, `GET /preview-url`, `GET /search-users` |
| `/settings` | Mixta | Pública: `POST /email/confirm`. Auth: `GET /emotes`, `PUT /username`, `PUT /password`, `PUT /chat-privacy`, `PUT /presence`, `POST /email/request`, `POST /emotes`, `POST /emotes/import`, `POST /emotes/:id/import`, `DELETE /emotes/:id` |
| `/reports`, `/staff/reports` | Auth/Staff | `POST /` (Auth), `GET /` & `PUT /:id` (`admin`/`mod`) |
| `/admin` | `admin` | `GET/PUT /settings`, `GET /users`, `PUT /users/:id`, `PUT /users/:id/{status,role,badges}`, `POST /users/:id/revoke-sessions`, `GET/POST /invites`, `DELETE /invites/:id`, `POST /invites/cooldown/reset`, `DELETE /publications/:id`, `GET /stats`, `POST /sessions/revoke-all`, `GET /media-migration/{stats,jobs}`, `POST /media-migration/{retry-failed,run-now}`, `POST /media-migration/jobs/:id/retry`, `PUT /legal/:key`, `POST /notifications/push/broadcast` |
| `/radios` | Auth | `GET /`, `GET /:roomId`, `POST /`, `DELETE /:roomId`, `POST /:roomId/queue`, `DELETE /:roomId/queue/:itemId`, `POST /:roomId/control` |

### 5.2. Eventos Socket.IO (`apps/api/src/socket/`)
- **Cliente → Servidor:**
  - `SocketHandlers`: `join-chat`, `typing-start`, `typing-stop`, `send-message`, `disconnect`.
  - `SocketInteractionHandlers`: `publication:upvote`, `publication:share`.
  - `SocketLifecycleHandlers`: `client:presence`, `client:leave`, `client:return` (devuelve `client:sync`).
  - `SocketRadioHandlers`: `radio:{create,join,leave,heartbeat,queue_add,queue_remove,play,pause,skip,previous,toggle_loop,seek,track_ended,report_duration,end,chat_message,reaction}`.
- **Servidor → Cliente (`SocketGateway`):**
  - `notification`, `new-message`, `new_chat_message`, `delete-message`, `user-typing`, `user-stop-typing`, `publication-interaction-updated`, `publication-poll-updated`, `client:sync`, `chat:nudge`, `user:connected_alert`, `following:online_update`, eventos `radio:*`.

### 5.3. Adaptadores Externos (`apps/api/src/infrastructure/adapters/`)
`ResendMailerAdapter`, `CloudinaryStorageAdapter`, `ImgBBStorageAdapter`, `KlipyAdapter`, `SpotifyEmbedAdapter`, `TikTokEmbedAdapter`, `SocialOEmbedAdapter` (YouTube, Twitter/X), `WikipediaEmbedAdapter`, `AnimeEmbedAdapter` (AniList, MyAnimeList), `DirectVideoEmbedAdapter`, `OpenGraphParser`, `WebPushClient`, `PasswordHasher`, `TokenService`, `ClientInfoParser`, `UrlExtractor`, `UrlPreviewAdapter`.

---

## 6. Arquitectura de Frontend (`apps/web`)

### 6.0. Separación Desktop vs. Mobile (Hito 95 — `ADR-001`)
- **Breakpoint (`768px`):** `max-width: 767px` → `mobile` (`320–767px`); `min-width: 768px` → `desktop` (`768–1023px` sin `Aside` + botón `Conectados`; `>= 1024px` 3 columnas). Sin `matchMedia`, fallback `'desktop'`.
- **Estado persistente:** `QueryClientProvider`, `RealtimeBridge`, `BrowserRouter`, `InterfaceModeProvider`, `RadioRuntimeHost` y `SharedGlobalOverlays` viven sobre `InterfaceRouter` (preserva sesión, sockets, `IdentityMap` y Radio al redimensionar).
- **Estructura `apps/web/src/interfaces/`:** `core/` (`interfaceMode`, `InterfaceModeContext` con `data-interface` y limpieza móvil, `InterfaceRouter` lazy, `InterfaceRoutes` contrato único `<ProtectedRoute>`, `SharedGlobalOverlays`); `shared/` + `hooks/use*ViewModel.ts` (bloques/ViewModels comunes); `desktop/` (`DesktopApp`, `DesktopLayout`, `DesktopHeader`, `DesktopGuestBanner`, 9 `Desktop*View`); `mobile/` (`MobileApp`, `MobileLayout`, `MobileHeader` `>= 44×44px`, `MobileGuestBanner`, 9 `Mobile*View`).
- **Compatibilidad:** `AppLayout.tsx`, `Header.tsx` (fallback standalone fuera del provider) y las 9 vistas en `src/views/` despachan vía `useInterfaceMode()`.

### 6.1. Rutas (`apps/web/src/interfaces/core/InterfaceRoutes.tsx`)
- **Dentro de `AppLayout` (`PersistentViewHost`):**
  - Públicas/mixtas: `/` (`HomeView` — muestra `GuestHomeAuthView` a invitados), `/publication/:id`, `/publication/:id/interactions` *(ver drift §11)*, `/external`, `/privacy`, `/terms`, `/:username`.
  - `<ProtectedRoute>`: `/explore`, `/t/:tag`, `/notifications`, `/chats`, `/radio`, `/bookmarks`, `/invites`, `/settings`, `/:username/followers`, `/:username/following`.
  - `<ProtectedRoute requiredRole="admin">`: `/admin`.
  - `<ProtectedRoute requiredRole={['admin', 'mod']}>`: `/moderation`.
- **Fuera de `AppLayout`:** `/signin`, `/signup`, `/verify`, `/reset-password`, `*` → `/`.

### 6.2. Navegación y Panel Derecho
- **`Navbar` (escritorio):** Inicio, Explorar, Notificaciones, Chats, Guardados, Invitaciones, Perfil, Configuración, Administración (admin), Moderación (mod).
- **`MobileBottomNav` (4 tabs):** Inicio, Explorar, Notificaciones, Chats (se desmonta con `isMobileChatRoomOpen`).
- **`MobileSideDrawer`:** Perfil, Radio, Guardados, Invitaciones, Configuración, Administración (admin), Moderación (mod/admin).
- **`Aside` (escritorio `>= 1024px`, usuarios autenticados):** Buscador → `OnlineFollowingBanner` → `RadioAsideBanner` (oculto en `/radio`) → `WeeklyTopPublicationBanner` → `AsideUsersCard` (Top 2).
- **`SettingsView` (vertical, 7 secciones en `settingsSections.tsx`):** `account`, `chats`, `sounds` (BETA), `customization`, `security`, `sessions`, `app`.

### 6.3. Patrón MVC, Stores y Persistencia Local
- **Models (`src/models/`):** `PublicationIdentityMap`, `UserIdentityMap`, `ChatIdentityMap`, `NotificationIdentityMap`, `ObservableSubject` (`notifyMany` en lotes), `PublicationInteractionCache`, `PollDomainHelper`.
- **Controllers (`src/controllers/`):** `PublicationController`, `ChatController`, `NotificationController`, `ProfileController`, `PollController` + helpers (`chatSyncHelpers`, `chatRealtimeHelpers`, `notificationSyncHelpers`, `optimisticThreadHelpers`, `optimisticPublicationFactory`).
- **Zustand Stores (`src/stores/`):** `authStore`, `uiStore`, `dialogStore`, `toastStore`, `emoteStore`, `presenceStore`, `pwaStore`, `radioStore`, `routeScrollStore`, `soundStore`, `themeStore`, `entityRegistryStore`.
- **Caché persistente y Service Worker:**
  - `LocalCacheDb` (`oomfy_local_db`, SWR 24h) vía `QueryPersistenceService` (`oomfy_cached_user`, snapshots de QueryClient e Identity Maps).
  - `sessionStorageBackup` (`oomfy_auth_meta` aislado) + `navigator.locks` (`oomfy_auth_refresh`) + `BroadcastChannel('oomfy_auth_sync')` + `useProactiveSessionRefresh` (cada 60s / `visibilitychange` / `pageshow` / `online`).
  - `ImageMemoryCache` (500 LRU, `eager`/`sync` para evitar frames en blanco) + `CachedTabPanel` (`content-visibility: hidden` + `inert`).
  - `apps/web/public/sw.js`: `oomfy-static-v2` (rechaza `text/html`), `oomfy-images-v1` (max 160, admite `opaque`), handlers `push` (blindaje anti-3-strikes de Apple), `pushsubscriptionchange` (lee `oomfy_auth_meta`) y `notificationclick`.
- **Vistas persistentes (`viewCachePolicy.ts`):**
  - Fijadas: `/`, `/explore`, `/notifications`, `/chats`. Dinámicas LRU: hasta `6`. No cacheada: `/external`.

---

## 7. Estructura del Monorepo

```text
oomfy/
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── config/          # Environment.ts, CorsPolicy.ts
│   │   │   ├── controllers/     # 30 controladores HTTP
│   │   │   ├── db/              # migrate.ts, migrate-chats-to-cassandra.ts
│   │   │   ├── domain/          # ThreadPublicationBuilder.ts
│   │   │   ├── errors/          # AppError.ts
│   │   │   ├── infrastructure/  # adapters, async, cache, database/{cassandra,mongo,postgres}, radio, repositories/{cassandra,chat,mongo,postgres}
│   │   │   ├── middlewares/     # AuthGuard, ErrorHandler, FileUploadGuard, RateLimiter, SecurityHeaders, ValidateRequest
│   │   │   ├── routes/          # 19 routers + index.ts
│   │   │   ├── services/        # 21 dominios (admin, auth, blocks, bookmarks, chat, emotes, follows, interactions, invites, legal, media, notifications, presence, publications, radio, reports, seo, sessions, timeline, topics, users)
│   │   │   ├── socket/          # SocketGateway, SocketHandlers, SocketInteractionHandlers, SocketLifecycleHandlers, SocketRadioHandlers
│   │   │   ├── Server.ts
│   │   │   └── index.ts
│   │   └── tests/               # 83 archivos *.test.ts (+ 1 en src/ = 84 total)
│   └── web/
│       ├── public/              # _headers, _redirects, manifest.webmanifest, robots.txt, sw.js, assets/, fonts/
│       ├── src/                 # components/ (15 dominios + chat/{desktop,mobile}), config/, contexts/, controllers/, data/, hooks/ (incl. use*ViewModel), interfaces/{core,desktop,mobile,shared}, models/, services/, stores/, types/, utils/, views/ (22 vistas/dispatchers), App.tsx, main.tsx
│       ├── tests/               # 73 archivos (+ tests co-ubicados en src/ = 119 total)
│       └── vite.config.ts
├── docs/decisions/              # ADRs (ADR-001-dual-desktop-mobile-interfaces.md)
├── packages/
│   └── shared/
│       ├── src/                 # constants/ (engagement, limits, security, site), schemas/ (17), types/ (18), index.ts
│       └── tests/               # 9 archivos *.test.ts
├── scripts/dev-mobile.mjs       # Dev LAN móvil (shared build + API:4000 + Vite 0.0.0.0:5173)
├── render.yaml                  # Blueprint Static Site oomfy-web
├── .env.example                 # Plantilla de variables de entorno
├── pnpm-workspace.yaml
├── package.json
├── tsconfig.base.json
├── REQUIREMENTS.md              # Este documento (memoria técnica)
└── README.md
```

---

## 8. Límites Clave (`packages/shared/src/constants/limits.ts`)

| Constante | Valor | Constante | Valor |
|---|---|---|---|
| `USERNAME_MIN / MAX` | `3 / 20` | `MEDIA_IMAGE_MAX_BYTES` | `10 MB` |
| `NAME_MIN / MAX` | `1 / 32` | `MEDIA_GIF_MAX_BYTES` | `15 MB` |
| `PASSWORD_MIN / MAX` | `8 / 128` | `MEDIA_THUMB / FEED / LARGE` | `320 / 1080 / 2048 px` |
| `BIO_MAX / PRONOUNS / LOC / LINK` | `500 / 32 / 16 / 100` | `MEDIA_WEBP_QUALITY` | `81` |
| `POST_CONTENT_MAX` | `1024` (∞ admin) | `THREAD_POSTS_MIN / MAX` | `2 / 25` |
| `MESSAGE_CONTENT_MAX` | `1024` (∞ admin) | `THREAD_MAX_TOTAL_IMAGES` | `40` |
| `MENTIONS_PER_POST_MAX` | `10` | `EMOTE_MAX_PER_USER` | `6` |
| `REPLY_MENTIONS_MAX` | `50` | `EMOTE_MAX_FILE_BYTES / DIM` | `256 KB / 128 px` |
| `POST_IMAGES_MAX` | `4` | `BOOKMARK_FOLDERS_MAX` | `50` |
| `POLL_OPTIONS_MIN / MAX` | `2 / 6` | `POLL_DURATION_MIN/MAX/DEF` | `10 / 1440 / 60 min` |
| `GUEST_PROFILE_POSTS_LIMIT` | `5` | `SUGGESTED_MEMBERS_ASIDE_LIMIT` | `2` |
| `INVITE_COOLDOWN_HOURS_DEFAULT` | `168` (7 días) | `TIMELINE_VIEWS_BATCH_MAX` | `50` |

---

## 9. Scripts, Variables de Entorno y Despliegue

- **Scripts raíz (`package.json`):**
  - `pnpm dev` (API + Web paralelo), `pnpm dev:mobile` (API + Web LAN con `scripts/dev-mobile.mjs`), `pnpm dev:api`, `pnpm dev:web`.
  - `pnpm build`, `pnpm build:api`, `pnpm start:api`, `pnpm build:web`, `pnpm start:web`, `pnpm preview:web`.
  - `pnpm test`, `pnpm test:coverage`, `pnpm lint`.
  - `pnpm db:migrate` (ejecuta PG `001–009` → índices Mongo → `DataSplitMigrationService` → PG `010` → `MongoMigrationRunner.run` → Cassandra si está configurada).
  - `pnpm db:migrate:chats` (migración manual idempotente MongoDB → Cassandra).
- **Variables de entorno (`.env.example` / `Environment.ts`):**
  - Entorno: `NODE_ENV`, `PORT`, `FRONTEND_URL`, `ALLOWED_ORIGINS`.
  - Seguridad (obligatorias y distintas >= 32 chars en producción): `JWT_SECRET`, `JWT_REFRESH_SECRET`.
  - PostgreSQL: `PG_DATABASE_URI` (o `POSTGRES_URL`/`PORT`/`DB_NAME`/`USERNAME`/`PASSWORD`), `PG_DATABASE_CA`.
  - MongoDB: `MONGODB_DATABASE_KEY`, `MONGODB_DATABASE_NAME`.
  - Externos: `RESEND_KEY`, `KLIPY_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
  - Medios híbridos: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `IMGBB_KEY`, `MEDIA_MIGRATION_ENABLED`, `MEDIA_MIGRATION_INTERVAL_MS`, `MEDIA_MIGRATION_MIN_AGE_MINUTES`, `MEDIA_MIGRATION_GRACE_HOURS`, `MEDIA_MIGRATION_MAX_ATTEMPTS`, `MEDIA_MIGRATION_CIRCUIT_BREAKER_MS`.
  - Upstash Redis: `REDIS_ENDPOINT`, `REDIS_PORT`, `REDIS_TOKEN`, `REDIS_READONLY_TOKEN`.
  - Cassandra / Astra DB: `CASSANDRA_CLIENT_ID`, `CASSANDRA_SECRET`, `CASSANDRA_TOKEN`, `CASSANDRA_ENDPOINT`, `CASSANDRA_KEYSPACE` (`default_keyspace`).
- **Despliegue (Render):**
  - Frontend: Static Site (`render.yaml`, `staticPublishPath: ./apps/web/dist`, rewrite `/* -> /index.html`, `no-cache` en `/index.html` y `/sw.js` para habilitar bfcache, `immutable` en `/assets/*`).
  - Backend: Web Service (`pnpm run build:api` / `pnpm run start:api`) en `https://api.oomfy.online`.

---

## 10. Testing y Estado de Verificación

- **Conteo actual de archivos de test:** `@oomfy/shared` (`9`), `@oomfy/api` (`84`), `@oomfy/web` (`119`) — total **`212`** archivos.
- **Último estado registrado (Hito 95):**
  - `pnpm build` limpio (`0` errores). Chunk inicial `index-*.js` reducido de `664.48 kB` (`192.50 kB` gzip) a `295.98 kB` (`95.08 kB` gzip), con chunks lazy separados `DesktopApp-*.js` (`43.05 kB`) y `MobileApp-*.js` (`37.77 kB`).
  - `@oomfy/shared`: `9/9` archivos (`33/33` tests) en verde.
  - `@oomfy/web`: `118/119` archivos (`420/422` tests) en verde (1 fallo preexistente listado en §11).
  - `@oomfy/api`: `82/83` archivos en última corrida global (Hito 87, 1 fallo preexistente listado en §11); suites focalizadas posteriores en verde.

---

## 11. Drifts y Deudas Menores Conocidas (Referencia sin Modificar Código)

1. **`render.yaml` CSP desincronizado:** Al encabezado estático `Content-Security-Policy` de `render.yaml` le falta `https://www.youtube.com` en `script-src` respecto a la fuente única `packages/shared/src/constants/security.ts`.
2. **Proxy local en `apps/web/vite.config.ts`:** El regex de proxy cubre `auth|members|publications|interactions|bookmarks|follows|notifications|chats|sessions|aux|settings|reports|staff|admin|health|api`, omitiendo los prefijos directos `timeline|topics|invites|legal|radios` en dev cuando no se define `VITE_API_URL`.
3. **Ruta `/publication/:id/interactions` en `App.tsx`:** No está envuelta en `<ProtectedRoute>` aunque sus endpoints API exigen `AuthGuard.requireAuth`.
4. **Tests con fallo preexistente conocidos (Hito 93–94):**
   - `apps/api/tests/timeline-for-you.test.ts` (fallo preexistente no relacionado en corrida global).
   - `apps/web/tests/mobile-drawer-and-nav.test.tsx` (esperaba encabezado `"Mensajes"` en lugar de `"Chats"` e iconos previos en `MobileBottomNav`).

---

## 12. Resumen Histórico Condensado (Hitos 1–95)

- **Hitos 1–20:** Monorepo PNPM + `@oomfy/shared`, migraciones PG/Mongo, backend SRP modular, SPA React + Vite + Tailwind + Socket.IO, paginación por cursor, GIFs Klipy, citas/respuestas, hilos multinivel, embeds sociales, `ExternalWarningView`, diálogos retro (`useDialogStore`), ajustes y auditoría de seguridad.
- **Hitos 21–40:** Render separado, PWA (`manifest.webmanifest`/`sw.js`), panel `/admin`, identidad visual oficial, URLs dinámicas `/members/:username/icon|banner`, `UserSyncService`, unificación de tabla `members`, `ImageCropperModal` (selección libre + preservación GIF), `BackgroundTaskDispatcher`, `PublicationCacheService`, pull-to-refresh, Web Push VAPID, reportes/moderación, UUID BSON universal, rutas base en `/`, blindaje iOS anti-3-strikes, eliminación de mensajes propios, selector de emojis y SEO técnico (`/robots.txt`, sitemaps, OG cards).
- **Hitos 41–60:** Helmet + CSP activa en `@oomfy/shared`, tiempo relativo/exacto, `useCardClickGuard`, pinch-to-zoom móvil, vistas legales y `TermsAcceptanceModal`, Identity Maps y `useNavBadges`, `EmojiPickerMenu` con portal + pegado desde portapapeles, hardening SSRF/EXIF/CORS, portabilidad/borrado GDPR, swipe entre pestañas, `USERNAME_REGEX`, vista `/interactions`, publicaciones fijadas, cambio de correo verificado, bloqueo bidireccional, emotes personales (6 por usuario + importación), límite 1024 chars (∞ admin), modo invisible (luego retirado en Hito 77), HTTPS sin mixed content, `safeStorage`, caché IndexedDB SWR (`LocalCacheDb`) y `CachedTabPanel`.
- **Hitos 61–75:** Previsualización dinámica de hilos/subhilos, emotes en selector de emojis, Blueprint `render.yaml`, alineación geométrica de líneas de hilo, `ImageMemoryCache`, typing en tarjetas y sync multidispositivo, persistencia VAPID + `NotificationIconHelper`, encuestas, guardados por carpetas, temas, advertencias multimedia (`spoiler`/`sensitive`), `MobileSideDrawer`, `PersistentViewHost`, embeds Wikipedia/AniList/MAL, Timeline "Para ti" con Upstash Redis + `ForYouBackfillHelper`, restricciones para invitados, `/invites` con cooldown, badges estilo Discord e idempotencia UUID BSON.
- **Hitos 76–85:** Separación estricta PG ACID (`009`/`010`, `invite_codes` en PG) vs. MongoDB canónico de perfiles/medios; eliminación de `show_online_status` (Hito 77); almacenamiento híbrido Cloudinary → ImgBB con worker y panel `Medios` (Hito 78); compositor y `POST /publications/threads` con idempotencia (Hito 79); migración integral de chats a Cassandra Astra DB (Hito 80); configuración vertical, `chat_privacy`, sonidos beta y zumbidos (Hito 81); sonidos por defecto + presencia de seguidos (Hito 82); dual UI chats escritorio/móvil + teclado iOS/Android + `dev:mobile` (Hito 83); pipeline `file-type` + `sharp` WebP + `ffmpeg-static` GIF→MP4 (Hito 84); **Radio Oomfy** sincronizada con Redis, playlists YouTube, `RadioRuntimeHost` y `RadioMiniBar` arrastrable (Hito 85).
- **Hitos 86–95:** Menciones acumuladas en hilos + `"Dejar de mencionarme"` (Hito 86); sesiones persistentes resilientes multi-OS/PWA sin rotación destructiva ni expiración fija (Hito 87); eliminación del badge `"Miembro"` y rediseño SVG simétrico (Hito 88); blindaje de swipe-to-reply en Android (Hito 89); MVC de chats endurecido con `ChatController`, sync al entrar y `unread_count` por chat (Hito 90); banner `"Publicación semanal"` con ponderación canónica (Hito 91); recomendaciones `"A quién seguir"` Top 2 multi-señal (Hito 92); presencia móvil con toasts superiores y modal `<dialog>` en header (Hito 93); auditoría y endurecimiento MVC de notificaciones (`NotificationIdentityMap` + `NotificationController`, Hito 94); separación de raíz de interfaces Desktop (`>= 768px`) y Mobile (`< 768px`) en `interfaces/{core,shared,desktop,mobile}` con code-splitting `React.lazy`, ViewModels compartidos sobre MVC y `ADR-001` (Hito 95).
