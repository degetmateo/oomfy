# Oomfy — Memoria Técnica y Directrices (`AGENTS.md`)

> `oomfy.online` / `api.oomfy.online` — Ver `README.md`, `.env.example` y `docs/decisions/ADR-*.md`.

## 0. Mantenimiento
- Mantener este archivo como memoria técnica **concisa y de alta señal**: sin límite fijo de líneas, evitando relleno, micro-detalles de UI o historial de hitos (los detalles históricos van en `docs/decisions/ADR-*.md` y git).
- Actualizarlo solo cuando cambien la arquitectura, los RNFs/invariantes, la propiedad de datos/migraciones, flujos de build/test, variables de entorno o drifts conocidos.

## 1. Stack y Estructura del Monorepo
Red social/microblogging en tiempo real (estética retro/pixelada, marca `oomfy` en minúsculas, `#141414` / `#00dc65` editable por temas, `JetBrains Mono` en UI e `Inter` en contenido/chat).

- **Monorepo:** PNPM `11.11.0`, Node >=20, TypeScript `^5.7.2` (`strict: true`), ESM (imports relativos con `.js`).
- **Paquetes:** `@oomfy/shared`, `@oomfy/api`, `@oomfy/web` (`legacy/` y `tasks/` inactivos).
- **Backend (`apps/api`):** Express 4, Socket.IO, Zod 4, Helmet, bcrypt, jsonwebtoken, multer, sharp, ffmpeg-static, file-type, `@simplewebauthn/server`, resend, web-push.
- **Frontend (`apps/web`):** React 18, Vite 6, React Router 7, Tailwind 3, TanStack Query 5, Zustand 5, socket.io-client, lucide-react, `@simplewebauthn/browser`.
- **Tests:** Vitest, Supertest, React Testing Library.

```text
packages/shared/src/{constants,schemas,types}
apps/api/src/{config,controllers,db,domain,errors,infrastructure,middlewares,routes,services,socket,Server.ts,index.ts}
apps/web/src/{components,config,contexts,controllers,data,hooks,interfaces/{core,desktop,mobile,shared},models,services,stores,types,utils,views}
docs/decisions/  docker/  docker-compose.yml  render.yaml  .env.example  .env.docker.example  scripts/dev-mobile.mjs
```

## 2. Reglas e Invariantes Obligatorios (RNF)
- **RNF-01 SRP y arquitectura:** POSA/PEAA (Repository, Service Layer sin `req`/`res`, Mapper/DTO, Unit of Work `SERIALIZABLE`, `BackgroundTaskDispatcher`). Archivos nuevos/editados `<= ~100 LOC`.
- **RNF-02 Tipado y contratos:** TypeScript estricto sin `any`; DTOs, tipos, constantes y esquemas Zod en `@oomfy/shared`. Compilar `@oomfy/shared` antes de `api`/`web`.
- **RNF-03 Seguridad y privacidad:** Nunca exponer `password`, `email` (Mongo/Cassandra/`GET /admin/users`), IDs internos de almacenamiento (`cloudinary_public_id*`, `delete_url*`, `imgbb_id`, `media_meta_json`) ni tokens. `Server.ts` usa `trust proxy=1`, body `1mb` y CSP en `packages/shared/src/constants/security.ts`. Enlaces externos vía `/external`. Anti-bot: IP real con `CF-Connecting-IP`, rate limit Redis sliding-window fail-open (`RateLimitConfig`/`RedisRateLimitStore`/`RateLimitService`), Turnstile + honeypot + emails desechables, `TrustScoreService` (step-up `403 REQUIRE_TURNSTILE` `<35`, shadowban `<15`).
- **RNF-04 BSON UUID (MongoDB — crítico):** `_id` (raíz/embebidos) y referencias UUID (`user_id`, `publication_id`, `follower_id`, `followed_id`, `parent_publication_id`, `root_publication_id`, `target_publication_id`, `thread_ids`, `pinned_publication_id`, `creator_id`, `topic_id`, `author_id`, `blocker_id`, `blocked_id`, `reply_mentions[].id`) = **BSON `UUID` subtipo 4**. Claves literalmente `id` = **`string`**. Usar siempre `MongoIdHelper`/`UuidFieldConverter`.
- **RNF-05 Sincronización:** Contadores `>= 0`; cambios en `name`, `username`, `role`, `badges`, `icon_url` o `banner_url` se propagan vía `UserSyncService` en `BackgroundTaskDispatcher`.
- **RNF-06 Migraciones:** Todo cambio en PG/Mongo/Cassandra requiere migración idempotente (`up`, y `down/` en PG si aplica).
- **RNF-07 Frontend dual y vistas persistentes (`ADR-001`):** Split `768px` (`mobile` vs `desktop`) en `apps/web/src/interfaces/{core,shared,desktop,mobile}`. `PersistentViewHost` mantiene vistas montadas (`inert`, `aria-hidden`, `spa-view-inactive`): usar `useViewActive()`, `useRevalidateOnViewResume()` y `useViewSearchParams()`.
- **RNF-08 Tests:** Limpiar todo dato insertado en PG/Mongo/Cassandra en `afterEach`/`afterAll`.
- **RNF-09 API:** `apiRouter` se monta en `/` (canónico) y `/api` (alias).
- **RNF-10 UX y accesibilidad:** Nunca usar `alert`/`confirm` nativos (usar `useDialogStore`/`PixelDialogModal` o `<dialog>` nativo); touch targets `>= 44×44px`, safe-area insets y `prefers-reduced-motion`.

## 3. Decisiones Superadas (NO reintroducir)
- Vista `oomfy` en PostgreSQL eliminada (`010`); la tabla de identidades es **`members`**, no `users`.
- Chats persistidos en **Cassandra/Astra**, no en PG ni MongoDB.
- GIFs vía **Klipy**, no Tenor.
- Prefijo `/api` ya no es obligatorio; `/` es canónico (`/api` es alias).
- Refresh tokens **persistentes no destructivos** (sin rotación destructiva de 30d).
- `members.password` se mantiene **`NOT NULL`** incluso con Passkeys activadas (opt-in en paralelo).
- Emotes personales (`6/usuario`, `{creator_id, name_lower}`), no 12 globales.
- `MediaWarning` usa `'spoiler' | 'sensitive'`, no `'nsfw'`.
- Badge `member` eliminado (`admin`, `mod`, `beta_tester`, `early_adopter`).

## 4. Datos Políglotas (Fuente de Verdad)
- **PostgreSQL (`001–012`, `down/009–012`):** Identidad y auth — `members` (`email` único no replicado, `password NOT NULL`), `session` (`+auth_time`), `user_passkeys` (`BYTEA` apto para `ML-DSA`, FK a `members` `ON DELETE CASCADE`), `verification_token`, `password_reset`, `email_change_token`, `invite_codes`, `user_trust_profiles`, `trust_events`, `migrations`. Usar `SERIALIZABLE` en Signup, cambio de username/email, invitaciones y edición admin.
- **MongoDB:** Grafo social y contenido — `members` (perfil público), `publications`, `follows`, `upvotes`, `notifications`, `blocks`, `emotes`, `push_subscriptions`, `bookmark_folders`, `bookmarks`, `poll_votes`, `topics`, `user_topic_affinity`, `user_author_affinity`, `reports`, `system_settings`, `legal_documents`, `media_migration_jobs`, `idempotency_keys` (TTL 24h), `radio_summaries`, `thread_unmentions`, `mongo_migrations`. Legadas inactivas: `chats`, `messages`, `invite_codes`.
- **Cassandra / Astra DB:** Mensajería directa 1-a-1 — `chats`, `private_chat_pairs`, `user_chats`, `messages_by_chat`, `message_lookup`, `unread_messages_by_user`, `messages_by_sender`, `messages_by_quoted_publication`. *(Local Docker: DSE 6.9 vía `docker/cassandra/Dockerfile` + Stargate Data API v1 con `CASSANDRA_ENVIRONMENT=dse`.)*
- **Upstash Redis (con fallbacks en memoria/noop):** Caché timeline "Para ti" (`fy_feed:*`, `seen:*` ZSET, `trending:*`), estado de salas Radio (`radio:*`), rate limiting (`RedisRateLimitStore`) y challenges WebAuthn de un solo uso (`ChallengeStore`, `webauthn:challenge:*`, TTL 300s). *(Local Docker: `redis:7-alpine` + `serverless-redis-http`.)*

## 5. Arquitectura de Subsistemas Clave
- **Auth, sesiones y Passkeys:** Login tradicional + Passkeys opt-in en paralelo (`WebAuthnConfig`, `AuthSessionIssuer`, `AuthReauthService` con `authTime < 10m` / `403 REQUIRE_REAUTH`). Access JWT 15m en memoria + refresh persistente en cookie `__Secure-refresh_token` (`Lax` same-site / `CHIPS` cross-site) + respaldo IndexedDB `oomfy_auth_meta` + `BroadcastChannel`. Solo `AUTH_ERROR_CODES` cierran sesión; errores transitorios reintentan. `ApiClient` refresca `401` en rutas autenticadas (incluyendo `/auth/passkeys*` protegidas y `/auth/reauth`).
- **API y tiempo real:** Prefijos en `routes/index.ts`: `/health`, SEO `/`, `/auth`, `/members`, `/publications`, `/timeline`, `/topics`, `/invites`, `/legal`, `/interactions`, `/bookmarks`, `/follows`, `/notifications`, `/chats`, `/sessions`, `/aux`, `/settings`, `/reports`, `/staff/reports`, `/admin`, `/radios`. Socket.IO gestiona chat, presencia de seguidos, notificaciones, interacciones/encuestas en vivo y Radio.
- **Idempotencia HTTP:** `IdempotencyGuard` (`Idempotency-Key` / `Idempotency-Replayed`, hash SHA-256 canónico por `scope`+params+body+files sin tokens anti-bot volátiles) protege las 19 rutas de mutación no idempotentes, persistiendo en MongoDB `idempotency_keys` (TTL 24h, `user_id` BSON `UUID`). En frontend, `ApiClient` (`fetchWithIdempotentRetry`) reintenta una vez errores de red/`502-504` solo cuando hay `Idempotency-Key`, y los callers envían claves ligadas a la intención (`useIdempotencyKey` / `withIdempotencyKey`).
- **Multimedia:** Validación `file-type` + `sharp` WebP + `ffmpeg` GIF→MP4; Cloudinary primario con migración diferida a ImgBB (`MediaMigrationWorker`). En frontend, los composers (posts, hilos, respuestas y chat desktop/móvil) unifican pegado/drag-drop/subida con normalización MIME, detección por magic bytes y fallback Async Clipboard para Android (`clipboardMediaHelper`/`composerMediaHelper`), además de recorte por clic en cualquier vista previa no-GIF vía `ImageCropperModal`.
- **Estado y caché frontend:** MVC (`IdentityMap` + Controller) para `Publication`, `User`, `Chat` y `Notification`; stores Zustand; `LocalCacheDb` (SWR 24h), `ImageMemoryCache` y `sw.js` (`oomfy-static-v2`, `oomfy-images-v2`).
- **Límites globales:** Centralizados en `packages/shared/src/constants/limits.ts` (ej. posts/DMs 1024 chars salvo `admin`, hilos 2–25, 4 imgs/post, 6 emotes/usuario).

## 6. Comandos, Variables de Entorno y Drifts Conocidos
- **Desarrollo local (Docker — flujo estándar):** El entorno principal es Docker Compose (`docker-compose.yml` + `docker/`, ~6 GB RAM recomendados en Docker Desktop/WSL2 para DSE 6.9 + Stargate Data API). Nunca se monta el `.env` del host (usar `.env.docker` opcional copiado desde `.env.docker.example` para keys de terceros); solo se montan carpetas de código/config para evitar conflictos de `node_modules` nativos Windows/Linux (`bcrypt`, `sharp`, `ffmpeg-static`, `esbuild`). Reconstruir imágenes (`pnpm docker:up` incluye `--build`) al cambiar dependencias o `package.json`. Sin `Dockerfile` en raíz y con `render.yaml` intacto para mantener el auto-deploy nativo en Render.
- **Scripts:** `pnpm dev`, `dev:mobile`, `dev:api`, `dev:web`, `build`, `build:api`, `start:api`, `build:web`, `start:web`, `preview:web`, `test`, `test:coverage`, `lint`, `db:migrate`, `db:migrate:chats`, `db:seed:admin` (`apps/api/src/db/seed-admin.ts`), `db:seed:demo` (`apps/api/src/db/seed-demo.ts`), `docker:{up,up:d,down,dbs,logs,migrate,seed:admin,seed:demo,reset}`.
- **Variables de entorno** *(ver `.env.example` y `.env.docker.example`)*: App/CORS (`NODE_ENV`, `PORT`, `FRONTEND_URL`, `ALLOWED_ORIGINS`, `VITE_PROXY_TARGET`); JWT (`JWT_SECRET`, `JWT_REFRESH_SECRET`); DBs (`PG_DATABASE_*`/`POSTGRES_*`/`PG_SSL`, `MONGODB_DATABASE_*`, `CASSANDRA_*`/`CASSANDRA_ENVIRONMENT`, `REDIS_*`); Seed local (`SEED_ADMIN_*`); Servicios (`RESEND_KEY`, `KLIPY_KEY`, `VAPID_*`, `CLOUDINARY_*`, `IMGBB_KEY`, `MEDIA_MIGRATION_*`); Seguridad (`TURNSTILE_*`, `VITE_TURNSTILE_SITE_KEY`, `TRUST_CLOUDFLARE_IP`, `RL_*`, `WEBAUTHN_{RP_NAME,RP_ID,ORIGIN}`).
- **Despliegue:** Render (`render.yaml`) — Static Site para `@oomfy/web` (`apps/web/dist`, rewrite `/* -> /index.html`, `no-cache` en `/index.html` y `/sw.js`, `immutable` en `/assets/*`) y Web Service para `@oomfy/api`.
- **Drifts conocidos:**
  1. `/publication/:id/interactions` carece de `<ProtectedRoute>` en `InterfaceRoutes.tsx`.
  2. Tests con fallos preexistentes ajenos a Passkeys: `apps/api/tests/timeline-for-you.test.ts`, `apps/web/tests/mobile-drawer-and-nav.test.tsx` y `apps/web/tests/invites-and-badges-ui.test.tsx` (`SignupFormCard` envía 3er arg `undefined` por Turnstile).
