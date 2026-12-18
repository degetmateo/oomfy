# Oomfy - Especificación de Requerimientos, Arquitectura y Análisis de Deuda Técnica

> **Versión del Documento:** 3.8.0  
> **Estado:** Plataforma Moderna en Producción (Monorepo TypeScript + PostgreSQL + MongoDB + Apache Cassandra / DataStax Astra DB + Upstash Redis)  
> **Última Actualización:** Diciembre 2026  

---

## 1. Visión y Resumen del Proyecto

**Oomfy** es una plataforma de red social y microblogging en tiempo real (similar a Twitter / X), orientada a la interacción fluida entre usuarios ("oomfies"). Provee funcionalidades de timeline dinámico, publicaciones multimedia con soporte para GIFs y enlaces enriquecidos (Spotify), interacciones sociales (upvotes, citas, respuestas e hilos jerárquicos, republicaciones), perfiles de usuario personalizables, grafo social (seguidores y seguidos), sistema de notificaciones instantáneas y mensajería directa privada en tiempo real mediante WebSockets.

El proyecto experimentó una evolución orgánica que resultó en una arquitectura híbrida parcialmente migrada y en un frontend monolítico en JavaScript Vanilla. El objetivo actual es **rehacer, reorganizar y modernizar la plataforma en su totalidad**, transformándola en una solución desacoplada, fuertemente tipada con **TypeScript**, estructurada como un **Monorepo gestionado por PNPM**, con un frontend en **React + Vite**, un backend modular en **Express + WebSockets (Socket.IO)**, un esquema híbrido robusto con **PostgreSQL + MongoDB** acompañado de migraciones formales, y una cobertura de pruebas exhaustiva.

---

## 2. Diagnóstico del Estado Actual y Deuda Técnica Detectada

Tras una auditoría minuciosa del repositorio existente, se han identificado las siguientes fallas críticas, inconsistencias y fuentes de deuda técnica:

### 2.1. Inconsistencias Críticas en el Modelo de Datos y Bases de Datos
1. **Migración Parcial Incompleta (Postgres vs. MongoDB):**
   - El sistema original operaba 100% sobre PostgreSQL con identificadores autoincrementales enteros (`id_member`, `id_post`, etc.).
   - Se inició una migración a MongoDB para `publications`, `members` y `follows`, introduciendo `UUID v7`.
   - **Estado Roto Resultante:** Existen tablas y endpoints que esperan enteros y otros que usan UUIDs. Por ejemplo:
     - `publications.controller.remove.ts` llama a `postService.remove({ id_post: Number(req.params.id_post) })`, la cual intenta borrar en la tabla `post` de Postgres, mientras que las publicaciones nuevas se crean exclusivamente en la colección `publications` de MongoDB.
     - `upvoteService.ts` y `shareService.ts` validan `isNaN(data.id_post)` y operan contra PostgreSQL, imposibilitando dar upvote o compartir publicaciones creadas en MongoDB.
     - El endpoint `/api/member/update-profile` y los métodos en `memberService.ts` tipifican `id_member: number`, pero en la autenticación se emiten tokens con el UUID de la tabla `oomfy`.
2. **Desincronización de Colecciones en Creación de Usuarios:**
   - En `Signup.ts` y `Verify.ts`, el usuario se registra y activa en la tabla `oomfy` de PostgreSQL, pero **nunca se inserta el documento correspondiente en la colección `members` de MongoDB**.
   - En consecuencia, cuando un usuario nuevo intenta iniciar sesión (`Signin.ts`), el sistema ejecuta `membersCollection.findOne({ _id: new UUID(member.id) })`, el cual retorna `null`, provocando una excepción no controlada (`TypeError: Cannot read properties of null`) al intentar leer `publicMember.icon.delete_url`.
3. **Duplicidad de Clientes PostgreSQL:**
   - Existen dos configuraciones concurrentes para PostgreSQL: `src/database/Postgres.ts` (usando la librería `postgres` de Peter Porsager) y `src/database/postgres/pool.ts` (usando `pg.Pool`). No hay una capa unificada de acceso a datos ni transacciones homogéneas.
4. **Falta de un Sistema de Migraciones Automatizado:**
   - Los cambios de esquema previos se gestionaban mediante scripts manuales sueltos en `scripts/*.ts` (`members_to_oomfies.ts`, `migrate_follows.ts`, `publications_to_mongo.ts`). No hay versionado de base de datos, ni capacidad de rollback, ni ejecución determinista en entornos de CI/CD.

### 2.2. Problemas de Arquitectura y Principios de Diseño
1. **Violación Severa del Principio de Responsabilidad Única (SRP) y Límite de Líneas:**
   - Múltiples módulos superan ampliamente el límite de ~100 líneas por archivo/clase:
     - `src/database/repository/memberRepository.ts`: **621 líneas**.
     - `src/services/memberService.ts`: **246 líneas**.
     - `src/database/repository/chat/Post.ts`: **204 líneas**.
     - `src/database/repository/post/Get.ts`: **197 líneas**.
     - `src/services/authenticationService.ts`: **184 líneas**.
     - `src/Server.ts`: **163 líneas**.
   - Se mezclan lógica de transporte HTTP, validaciones manuales de parámetros, llamadas a APIs externas (ImgBB, Spotify), consultas SQL en crudo y mutaciones de MongoDB dentro de las mismas funciones.
2. **Encapsulamiento Débil:**
   - La mayoría de los servicios y repositorios exportan objetos con funciones flecha o funciones sueltas en lugar de clases bien encapsuladas que permitan inyección de dependencias y pruebas unitarias con mocks.
3. **Nomenclatura Engañosa en Seguridad:**
   - `Authorization.Everyone` en `src/middlewares/Authorization.ts` en realidad requiere un JWT de autenticación válido (`Authorization: Bearer <token>`). No permite acceso a usuarios invitados ("Everyone"), bloqueando endpoints que deberían ser públicos para lectura (como ver un perfil o una publicación).

### 2.3. Frontend Monolítico y Obsoleto
1. **Ausencia de Framework Moderno:**
   - El frontend reside en `/public` y está escrito en JavaScript Vanilla con manipulación directa del DOM, concatenación de cadenas HTML y enrutamiento manual con `Navigo`.
2. **Estado Global Mutable en `window`:**
   - La aplicación depende de variables globales como `window.app.logged`, `window.app.member`, `window.app.socket`, lo que dificulta el rastreo de estados reactivos y causa fugas de memoria.
3. **Acoplamiento Directo al Backend:**
   - El servidor Express sirve los archivos estáticos de `/public` y captura `*` mediante `res.sendFile('public/app.html')`. Esto impide el despliegue independiente del frontend en CDNs (Vercel, Cloudflare Pages, Netlify) y del backend en contenedores o PaaS (Railway, Fly.io, Render).
4. **Dependencias Externas Inyectadas vía CDN sin Control de Versiones:**
   - Se cargan scripts de FontAwesome, Google reCAPTCHA, Socket.IO y librerías de recorte de GIF/imágenes directamente en el HTML.

### 2.4. Ausencia Total de Pruebas Automatizadas
- No existe **ni un solo test unitario, de integración o end-to-end** en el repositorio.
- No hay librerías de testing instaladas (Vitest, Jest, Supertest, etc.).
- Las validaciones manuales y las aserciones se hacen de forma ad-hoc dentro de cada función, generando fragilidad ante cualquier refactorización.

---

## 3. Requerimientos Funcionales (RF)

### RF-01: Gestión de Identidad y Autenticación
- **RF-01.1 (Registro de Usuario):** Registro con `email`, `username`, `name` y `password` (además de `invite_code` cuando `invite_only_signups` está activo y aceptación obligatoria de términos y privacidad). Validación estricta mediante Zod (`USERNAME_REGEX = /^[a-zA-Z0-9_]+$/`), unicidad en PostgreSQL y contraseña hasheada con `bcrypt` (coste 12).
- **RF-01.2 (Verificación de Correo):** Envío automático de correo con enlace de activación firmado criptográficamente (JWT) usando el servicio **Resend**. La cuenta permanece en estado `pending` hasta que se valide el token.
- **RF-01.3 (Inicio de Sesión y Persistencia):** Autenticación mediante credenciales (`username`/`password`). Generación de un par de tokens:
  - *Access Token:* JWT de corta duración (15 minutos) mantenido exclusivamente en memoria en el cliente para acceso a recursos.
  - *Refresh Token:* JWT persistente sin expiración temporal fija (válido indefinidamente hasta revocación explícita en PostgreSQL), almacenado en cookie `__Secure-refresh_token` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Domain=.oomfy.online`, `Max-Age=400d` en orígenes same-site de `oomfy.online`; `SameSite=None; Secure; Partitioned` CHIPS en orígenes cross-site como `*.onrender.com`), con respaldo resiliente en `localStorage` e IndexedDB aislado (`oomfy_auth_meta`) para entornos móviles/WebView/PWA.
- **RF-01.4 (Refresco No Destructivo y Resiliencia Multi-Dispositivo):** Endpoint `POST /auth/refresh` para emitir nuevos Access Tokens conservando estable el Refresh Token activo (sin rotación destructiva que cierre sesiones ante caídas de red, suspensión en segundo plano o concurrencia multi-pestaña/Service Worker), actualizando `last_active_at` sin sobrescribir `created_at`. En el cliente se coordina mediante `navigator.locks`, `BroadcastChannel` (`oomfy_auth_sync`), `navigator.storage.persist()`, reintentos con backoff ante fallos transitorios (`5xx`/`429`/`408`/red/HTML) y renovación proactiva antes del vencimiento del Access Token; únicamente códigos explícitos de revocación (`SESSION_REVOKED`, `ACCOUNT_SUSPENDED`) cierran la sesión.
- **RF-01.5 (Cierre de Sesión):** Invalidación explícita del Refresh Token, eliminación de la sesión activa en base de datos, limpieza de almacenamiento local e IndexedDB (`oomfy_auth_meta`), sincronización de cierre entre pestañas (`SIGNED_OUT`) y cabecera `Clear-Site-Data: "cookies"`.
- **RF-01.6 (Recuperación de Credenciales):**
  - Solicitud de restablecimiento de contraseña mediante correo con token de expiración corta (10-15 minutos).
  - Recuperación de nombre de usuario mediante envío al correo registrado.

### RF-02: Gestión de Sesiones y Seguridad
- **RF-02.1 (Auditoría de Sesiones):** Registro en base de datos de cada sesión activa indicando identificador UUID, usuario, IP del cliente, plataforma/navegador/modo PWA (`(PWA)` en `display-mode: standalone`, detección de Brave vía `Sec-CH-UA`), fecha de creación (`created_at`) y última actividad (`last_active_at`).
- **RF-02.2 (Revocación Remota):** Visualización de todas las sesiones activas destacando la `Sesión actual` junto a su inicio y última actividad, y capacidad para cerrar sesiones individuales (incluyendo la actual con cierre limpio en el cliente) o todas las demás simultáneamente sin expiración automática involuntaria.

### RF-03: Perfiles de Usuario y Configuración
- **RF-03.1 (Datos de Perfil):** Lectura rápida de perfiles por `username` directamente desde MongoDB (`members`) incluyendo: nombre, nombre de usuario, biografía (máx. 500 caracteres), pronombres, ubicación, enlace web, publicación fijada, badges, rol y contadores de seguidores, seguidos y publicaciones.
- **RF-03.2 (Personalización Visual):** Actualización de avatar (icono) y portada (banner) con soporte para recorte y carga en almacenamiento híbrido (**Cloudinary** primario con migración diferida automática hacia **ImgBB** tras 5 minutos y borrado en Cloudinary tras 24 horas de gracia), persistiendo URLs y metadatos internos exclusivamente en MongoDB (`members`).
- **RF-03.3 (Actualización de Credenciales):** Modificación de nombre de usuario (`@`) en PostgreSQL bajo transacción `SERIALIZABLE` (con unicidad estricta case-insensitive) y propagación hacia MongoDB, y actualización de contraseña/correo electrónico en PostgreSQL.

### RF-04: Publicaciones (Timeline y Microblogging)
- **RF-04.1 (Creación de Publicaciones e Hilos en Lote):** Creación de posts individuales o hilos planificados de hasta 25 publicaciones en una única petición (`POST /publications/threads` con `Idempotency-Key` opcional), con contenido de texto (hasta 1024 caracteres para usuarios estándar y sin límite para administradores autenticados), hasta 4 imágenes adjuntas por publicación (con limpieza binaria EXIF y advertencias visuales opcionales), encuestas interactivas en la publicación inicial, GIFs animados (vía API de Klipy) y previsualización automática de medios/enlaces (Spotify, YouTube, TikTok, Twitter/X, Wikipedia, AniList/MyAnimeList y Open Graph).
- **RF-04.2 (Tipos de Publicación):**
  - *Default:* Publicación estándar en el timeline.
  - *Reply:* Respuesta a una publicación existente, manteniendo trazabilidad del `parent_publication_id`, `root_publication_id`, array de `thread_ids` y lista ordenada de menciones acumuladas del hilo `reply_mentions` (heredando al autor de la publicación padre, las menciones acumuladas previas y los `@usuarios` mencionados en el contenido de publicaciones ancestrales y padre, hasta un tope de `50` participantes por respuesta, excluyendo al propio autor de la respuesta, relaciones con bloqueo bidireccional y usuarios que hayan elegido *"Dejar de mencionarme"* en el hilo).
  - *Quote:* Cita de otra publicación con comentario adicional.
  - *Shared (Repost/Retweet):** Republicación directa sin comentario.
- **RF-04.3 (Eliminación de Publicaciones):** Eliminación por el autor legítimo de la publicación, actualizando contadores de respuestas/citas asociados.
- **RF-04.4 (Eliminación por Moderación):** Capacidad para que usuarios con roles `admin` o `mod` eliminen publicaciones que violen términos.
- **RF-04.5 (Feed y Paginación):** Consulta cronológica inversa basada en cursores (utilizando el orden natural temporal de UUID v7) para garantizar paginación infinita eficiente.

### RF-05: Interacciones Sociales
- **RF-05.1 (Upvotes / Likes):** Capacidad de dar upvote y downvote (quitar upvote) a una publicación de manera idempotente, actualizando el contador global atómicamente.
- **RF-05.2 (Grafo de Seguimiento):** Funcionalidad de seguir (`follow`) y dejar de seguir (`unfollow`) a otros usuarios. Prevención de auto-seguimiento.
- **RF-05.3 (Listas de Seguidores y Seguidos):** Listado paginado de usuarios seguidos y seguidores con estado de seguimiento bidireccional respecto al usuario autenticado.

### RF-06: Notificaciones en Tiempo Real
- **RF-06.1 (Generación de Eventos):** Generación automática de notificaciones ante: nuevo upvote en publicación, nueva respuesta/hilo (notificando `comment` al autor padre directo y `mention` a todos los participantes acumulados en `reply_mentions` además de las menciones explícitas `@usuario` del cuerpo, de forma deduplicada por destinatario y omitiendo a quienes hayan optado por *"Dejar de mencionarme"* en el hilo), nueva mención o nuevo seguidor.
- **RF-06.2 (Entrega Instantánea y Reconciliación MVC):** Emisión a través de WebSocket (Socket.IO) al socket conectado del destinatario y recuperación de eventos perdidos vía `client:sync` (`missed_notifications`). En el cliente, `NotificationIdentityMap` actúa como única fuente de verdad (orden cronológico descendente con desempate monotónico, deduplicación por `id` y clave de agrupación `upvote`/`share`, preservación de `target_publication` y fusión segura frente a hidrataciones antiguas de IndexedDB) orquestado por `NotificationController` con deduplicación en vuelo, guardas `unreadEpoch` y reconciliación segura de eliminaciones.
- **RF-06.3 (Historial y Lectura):** Listado paginado de notificaciones (`useNotificationsList` + `NotificationsView`), actualización rápida de la primera página al re-entrar a la vista persistente, conteo de no leídas autoritativo en `useNavBadges` (respetando `0` sin caer en valores cacheados obsoletos) y marcado masivo como "leídas" (`seen`) idempotente y protegido ante respuestas tardías.

### RF-07: Mensajería Directa Privada (Chat)
- **RF-07.1 (Salas de Chat 1 a 1):** Creación o recuperación idempotente de salas de chat privadas entre dos usuarios.
- **RF-07.2 (Intercambio en Tiempo Real y Sincronización al Ingresar):** Envío y recepción de mensajes a través de WebSockets con acuse de recibo y persistencia en base de datos. Al ingresar a la vista `/chats` (tanto en carga inicial como al re-entrar bajo vistas persistentes), el controlador MVC (`ChatController`) refresca las conversaciones con su conteo de no leídos (`unread_count`) y sincroniza en segundo plano los mensajes de los hilos desactualizados mediante `?mark_read=false` sin marcar como leídos chats no abiertos por el usuario.
- **RF-07.3 (Rate Limiting en Chat):** Protección contra spam y flooding de mensajes tanto a nivel de socket como a nivel de capa de aplicación.

### RF-08: Búsqueda y Exploración
- **RF-08.1 (Búsqueda de Usuarios):** Búsqueda por coincidencia en nombre, nombre de usuario y biografía con ponderación y paginación.
- **RF-08.2 (Búsqueda de Publicaciones):** Búsqueda de contenido textual en publicaciones activas.

### RF-09: Notificaciones Web Push y Auto-lectura
- **RF-09.1 (Web Push VAPID en Segundo Plano):** Suscripción segura mediante `pushManager`, almacenamiento en colección `push_subscriptions` (`_id: uuidv7()`), y despacho de notificaciones push para upvotes, citas, respuestas y mensajes directos.
- **RF-09.2 (Auto-marcado de Lectura):** Marcado automático de notificaciones como leídas al ingresar a la vista de notificaciones y de mensajes al abrir una conversación.
- **RF-09.3 (Navegación e Identidad Visual):** Notificaciones con nombre completo, `@username` y avatar dinámico (`/api/members/:username/icon`) con navegación diferenciada al contenido generado o al perfil del emisor.

### RF-10: Sistema de Reportes y Moderación de Staff
- **RF-10.1 (Reporte de Contenido y Usuarios):** Modal interactivo para reportar publicaciones y perfiles con motivos estructurados y detalles opcionales, almacenado en colección `reports` (`_id: uuidv7()`).
- **RF-10.2 (Panel Exclusivo de Moderación):** Vista `/moderation` protegida para roles `admin` y `mod`, además de pestaña integrada en el panel de Administración.
- **RF-10.3 (Acciones de Moderación):** Flujos para resolver o descartar reportes, eliminación directa de publicaciones reportadas y suspensión de cuentas de usuario reportadas.

### RF-11: Arquitectura de Chat Escalable en Apache Cassandra (Astra DB) y UI Discord
- **RF-11.1 (Persistencia Orientada a Consultas en Cassandra):** Chats y mensajes migrados íntegramente a **Apache Cassandra (DataStax Astra DB via `@datastax/astra-db-ts` Data API Tables)** mediante 8 tablas dedicadas (`chats`, `private_chat_pairs`, `user_chats`, `messages_by_chat`, `message_lookup`, `unread_messages_by_user`, `messages_by_sender`, `messages_by_quoted_publication`), eliminando escaneos de tabla, índices secundarios lentos y contención de bloqueos.
- **RF-11.2 (Ordenamiento Reciente y Paginación por Clave de Clustering):** Conversaciones ordenadas por `updated_at` descendente al registrar o eliminar mensajes con conteo por conversación (`unread_count`) desde `unread_messages_by_user`; historial de mensajes ordenado por `sort_key DESC` (`epochMs#messageId`) con paginación por cursor (`olderId`), opción no destructiva `mark_read=false` para pre-sincronización segura en segundo plano, y sincronización incremental (`listChatMessagesSince`) sin desempates ambiguos en el mismo milisegundo.
- **RF-11.3 (Diseño de Bloques Discord y Modelo MVC Unificado en Frontend):** Agrupación temporal de mensajes consecutivos del mismo emisor con cabecera y avatar común, tipografía Inter, scroll fluido y arquitectura MVC estricta en cliente (`ChatIdentityMap` + `ChatController` + hooks reactivos `useChatModel`/`useChatsList`/`useChatMessages`) con hidratación resistente a condiciones de carrera e idempotencia ante eventos WebSocket concurrentes.

### RF-12: Experiencia de Hilos y Navegación de Publicaciones
- **RF-12.1 (Enfoque Automático de Hilos):** Scroll automático suave sobre la publicación seleccionada cuando existen publicaciones ancestro.
- **RF-12.2 (Zonas de Clic Precisas):** Avatar y nombres conducen al perfil del autor; imágenes abren exclusivamente el visor de medios; el resto de la tarjeta navega a los detalles del post.
- **RF-12.3 (Auditoría de Sesiones):** Detección de IP real cliente (`trust proxy`), desglose de Sistema Operativo, Navegador (incluyendo Brave vía `Sec-CH-UA`) y contexto PWA (`standalone` vía `X-Oomfy-Client-Mode`), junto al seguimiento de última actividad (`last_active_at`).

### RF-13: Timeline "Para ti" (Pipeline de Recomendación, Upstash Redis y Scroll Infinito)
- **RF-13.1 (Orden y Selección por Defecto):** Pestañas de inicio ordenadas `Para ti | Global | Siguiendo` con selección inicial en **"Para ti"** (`oomfy_home_timeline_tab_v2`), conservando la preferencia del usuario entre sesiones.
- **RF-13.2 (Patrón Strategy y Pipeline 4 Etapas):** Interfaz común `TimelineStrategy` con paginación basada en cursor (`getPosts`). `ForYouTimelineStrategy` ejecuta recall en 4 pools (temas afines, red cercana/2do grado, tendencias globales y exploración), filtrado duro (propios, vistos, cuentas bloqueadas), scoring con decaimiento temporal y diversidad por autor/tema.
- **RF-13.3 (Caché Upstash Redis y Feedback Asíncrono):** Almacenamiento efímero en `fy_feed:{userId}`, `seen:{userId}`, `trending:global` y `trending:topic:{slug}`, tracking en lotes de publicaciones vistas (`POST /timeline/views`), actualización asíncrona de `user_topic_affinity` / `user_author_affinity` e onboarding inicial de 3–5 temas (`/topics`).
- **RF-13.4 (Scroll Infinito Continuo):** Soporte `backfill` (`ForYouBackfillHelper`) en fases `unseen -> recycled` para que la timeline **"Para ti"** continúe paginando indefinidamente bajo demanda sin agotar el scroll.

### RF-14: Control Estricto de Acceso para Usuarios Invitados
- **RF-14.1 (Bloqueo de Timelines y Vistas Privadas):** Visitantes sin sesión reciben `401 Unauthorized` en timelines (`/timeline/*`, feeds globales/seguidos/búsqueda/likes), ancestros, subhilos e interacciones (`/interactions/*`). Al ingresar a `/` en web (`HomeView`), se presenta el acceso de inicio de sesión y registro (`GuestHomeAuthView`).
- **RF-14.2 (Perfiles y Detalle Limitados para Invitados):** En `/:username`, los invitados solo acceden a datos básicos del perfil (sin publicación fijada ni pestañas) y un máximo de `LIMITS.GUEST_PROFILE_POSTS_LIMIT` (`5`) publicaciones recientes junto al aviso `"¿Querés ver el perfil completo de @usuario? Registrate"`. En `/publication/:id`, solo se entrega el contenido básico de esa publicación (`guest_limited: true`) sin ancestros ni respuestas.

### RF-15: Registro por Invitación, Cooldowns y Vista Dedicada `/invites`
- **RF-15.1 (Activación Admin y Códigos):** Parámetros en `system_settings` (`invite_only_signups`, `allow_member_invites`, `member_invite_cooldown_hours` con default `168h` / 1 por semana) administrados desde `/admin` (`Ajustes` e `Invitaciones`).
- **RF-15.2 (Reclamo Atómico y Trazabilidad):** Validación y consumo atómico de `invite_codes` en PostgreSQL dentro de la misma transacción `SERIALIZABLE` que crea el usuario en `members` e inserta `verification_token` en `SignupService` (eliminando condiciones de carrera), registrando `invited_by_id` / `used_by_id` para auditoría administrativa y consulta personal.
- **RF-15.3 (Vista `/invites` y Cooldowns):** Vista dedicada `/invites` accesible desde navegación de escritorio (`Navbar`) y menú lateral móvil (`MobileSideDrawer`) para generar códigos respetando el cooldown configurado y consultar el historial/conteo de invitados, con soporte de reseteo de cooldown global o individual por administración.

### RF-16: Sistema de Badges (Insignias) Estilo Discord
- **RF-16.1 (Catálogo y Badges de Rol y Especiales):** Catálogo centralizado en `@oomfy/shared` con insignias de rol exclusivas para staff (`Administrador`, `Moderador`, omitiendo cualquier insignia por defecto para cuentas estándar `member`) e insignias especiales otorgables por administración (`BETA TESTER`, `DE LOS PRIMEROS`, además de la asignación automática de `BETA TESTER` para el rol `tester`).
- **RF-16.2 (Despliegue, Simetría SVG, Tooltips Accesibles y Sincronización):** Visualización junto al nombre del autor y en perfiles (`UserBadges` con iconos SVG simétricos sobre `viewBox="0 0 24 24"`, botones uniformes `w-5 h-5`/`h-6`, alineación vertical precisa con `text-box: trim-both cap alphabetic`, `popover="hint"`, `interestfor`, `popovertargetaction="show"`, CSS Anchor Positioning con fallback y contraste WCAG AA en tema claro y oscuro), edición desde `AdminEditUserModal` con persistencia en MongoDB (`members`) y propagación cross-collection hacia publicaciones y notificaciones.

### RF-17: Encuestas, Guardados, Emotes Personales, Temas, Advertencias y Portabilidad
- **RF-17.1 (Interacciones y Contenido Avanzado):** Encuestas integradas con conteo único por usuario (`poll_votes`), carpetas privadas de guardados con reordenamiento (`bookmark_folders` / `bookmarks`), hasta 6 emotes personales con autocompletado `:emote:` e importación, advertencias visuales de medios (`spoiler`/`nsfw`) con pestaña `Multimedia` y personalización de tema visual.
- **RF-17.2 (Bloqueos y Portabilidad):** Bloqueo bidireccional (`blocks`), cambio de correo verificado y descarga JSON (`GET /members/me/export`) + eliminación irreversible en cascada (`DELETE /members/me`).

### RF-18: Menciones Acumuladas en Hilos y Opción "Dejar de mencionarme" (Estilo Twitter/X)
- **RF-18.1 (Acumulación Progresiva y Exclusión Selectiva en Hilos de Respuestas):** Al responder a una publicación (`POST /publications` con `type: 'reply'` o hilos en lote `POST /publications/threads`), el sistema acumula en `reply_mentions` (límite `LIMITS.REPLY_MENTIONS_MAX = 50`) al autor de la publicación padre, las menciones acumuladas previamente en dicho nodo (con respaldo de reconstrucción sobre ancestros para respuestas heredadas) y los usuarios activos `@mencionados` en el contenido de la publicación padre y del propio hilo, excluyendo auto-menciones, bloqueos bidireccionales y usuarios desvinculados del hilo. Adicionalmente, el autor de la respuesta puede enviar `excluded_reply_mentions` para quitar selectivamente menciones acumuladas heredadas (manteniendo al autor padre directo como destinatario base); las menciones quitadas no se incluyen en `reply_mentions`, no reciben notificación ni reaparecen en respuestas posteriores de esa rama.
- **RF-18.2 (Notificaciones Deduplicadas y Visibilidad en Hilo):** Cada respuesta notifica con prioridad `'comment'` al autor inmediato del nodo respondido y `'mention'` a los demás participantes acumulados y mencionados explícitos en el texto (in-app y Web Push, una sola notificación por usuario y publicación/lote). La interfaz muestra los participantes acumulados bajo `"En respuesta a ..."` (con popover accesible `"y X más"` cuando hay 4 o más) y previsualiza `"Respondiendo a ..."` en `ReplyComposer` mediante un botón desplegable interactivo (`ReplyMentionsSelector`) que abre un menú popup con casillas de verificación para deseleccionar menciones acumuladas (manteniendo fija y deshabilitada la casilla del autor al que se responde).
- **RF-18.3 (Opción "Dejar de mencionarme" / Unmention en Hilo):** Desde el menú de opciones (`PublicationMenu`) de cualquier publicación o respuesta dentro de un hilo (tarjeta principal, detalle, ancestros o subhilos), todo participante involucrado puede ejecutar `POST /publications/:id/unmention` previa confirmación modal. La acción registra la desvinculación permanente en `thread_unmentions` asociada al `root_publication_id`, remueve retroactivamente al usuario de `reply_mentions` en todas las respuestas existentes del hilo (`updateMany` + `$pull`), muestra su `@usuario` en texto plano atenuado no enlazado dentro de los cuerpos del hilo (estilo Twitter/X) y bloquea toda acumulación o notificación futura para ese usuario en ese hilo (incluso si otro participante vuelve a escribir `@usuario`).

### RF-19: Banner Destacado Semanal en Escritorio ("Publicación semanal")
- **RF-19.1 (Criterio de Selección y Ponderación Canónica):** El banner destaca la única publicación (`type: 'default' | 'quote'`) con mayor puntuación ponderada de interacciones dentro de la ventana móvil de los últimos `7` días (`WEEKLY_TOP_PUBLICATION_WINDOW_DAYS = 7`) de **cualquier usuario** (incluyendo cuentas no seguidas y al propio lector), excluyendo únicamente autores con bloqueo bidireccional respecto al usuario autenticado y publicaciones sin interacciones (`score <= 0`). La puntuación canónica centralizada en `@oomfy/shared` (`INTERACTION_SCORE_WEIGHTS`) pondera: Me gusta (`1`), Comentario (`3`), Compartido (`4`) y Citado (`4`), con desempate determinista por total de interacciones y fecha de creación descendente.
- **RF-19.2 (Contrato API y Caché):** El endpoint protegido `GET /publications/highlights/weekly` devuelve `{ success: true, data: WeeklyTopPublicationResult | null }` (incluyendo la publicación hidratada con flags del lector, `interaction_score`, `breakdown` y rango temporal de 7 días). El servicio combina caché corta en memoria (`45s`) de candidatos globales con hidratación fresca en `MongoPublicationRepository.findById` y respaldo filtrado cuando existen bloqueos.
- **RF-19.3 (Ubicación Exclusiva en Escritorio y Sincronización Reactiva):** En el panel lateral derecho (`Aside`) visible solo en escritorio (`>= 1024px`) para usuarios autenticados, el banner `"Publicación semanal"` (`WeeklyTopPublicationBanner`) se ubica entre `RadioAsideBanner` ("Radio Oomfy") y `AsideUsersCard` ("A quién seguir"). Utiliza el patrón accesible de tarjeta con enlace estirado (`.oomfy-aside-card` + `.oomfy-card-link`), preserva controles de perfil e insignias sin anidamiento interactivo, omite la exposición visual del puntaje numérico (usado internamente para ranking) y refleja en tiempo real las actualizaciones de `publicationIdentityMap`.

### RF-20: Recomendaciones Inteligentes "A quién seguir" (Top 2 en Escritorio)
- **RF-20.1 (Límite Estricto en Escritorio):** El banner `"A quién seguir"` (`AsideUsersCard` dentro de `Aside`) muestra un máximo de `LIMITS.SUGGESTED_MEMBERS_ASIDE_LIMIT` (`2`) usuarios recomendados mediante `GET /aux/suggested-members?limit=2` (con esquema `SuggestedMembersQuerySchema` que fija el límite por defecto en `2`, manteniendo compatibilidad con límites explícitos mayores en otros flujos como `StartChatModal`).
- **RF-20.2 (Motor de Puntaje Multi-Señal):** `SuggestedMembersService` y `SuggestedMemberScorer` rankean a los candidatos activos (excluyendo al propio usuario, cuentas ya seguidas, cuentas bloqueadas bidireccionalmente y cuentas `suspended`/`pending`) combinando: (a) conexiones mutuas en el grafo social (`followed_id` indexado: seguidores de mis seguidos, seguidos por mis seguidores, seguidos en común y `follows_you`), (b) interacciones recientes con decaimiento temporal de 30 días (`user_author_affinity` y `notifications`), y (c) relevancia general y actividad reciente (`follower_count`, `publication_count`, publicaciones y engagement de últimos 14 días, temas compartidos en `user_topic_affinity`, avatar y biografía).
- **RF-20.3 (Contexto Social en UI):** Cada fila recomendada en `AsideUsersCard` expone opcionalmente en `PublicUser` si el usuario te sigue (`follows_you` -> `"Te sigue"`) y cuántas conexiones mutuas comparten (`mutual_connections_count` -> `"N en común"`), junto a un estado vacío limpio cuando no hay nuevas recomendaciones.

### RF-21: Presencia Móvil (Avisos Superiores con Descarte Rápido e Indicador/Popup en Header)
- **RF-21.1 (Aviso de Conexión en la Parte Superior en Móvil):** En pantallas móviles (`< 768px`), los avisos de conexión de usuarios seguidos (`PresenceToastStack` / `PresenceToastCard`) se muestran en la parte superior respetando `env(safe-area-inset-top)` en lugar de la esquina inferior derecha, conservando la ubicación inferior derecha estilo MSN en escritorio (`>= 768px`).
- **RF-21.2 (Descarte Rápido y Accesible):** Cada aviso (`popover="manual"` con `popovertarget` y `popovertargetaction="hide"`) permite descarte inmediato tocando el cuerpo de la tarjeta (sin interferir con el enlace `"Ver perfil"`), deslizando hacia arriba (`dy <= -24px`) o lateralmente (`|dx| >= 56px`), o mediante un botón de cierre táctil ampliado (`>= 44×44px` en móvil).
- **RF-21.3 (Indicador y Modal de Seguidos Conectados en Header Móvil):** En las vistas principales de timelines (`HomeView`) y exploración (`ExploreView`), el botón manual `Actualizar` se oculta en móvil (`< 768px`, donde aplica *pull-to-refresh*). En su lugar (`< 1024px`, usuarios autenticados), el header muestra el indicador `"Conectados"` con la cantidad en vivo de usuarios seguidos conectados (`useOnlineFollowing` compartido con `OnlineFollowingBanner` e invalidación en `useRealtimeSync`). Al pulsarlo, abre un `<dialog closedby="any">` nativo modal (`OnlineFollowingModal`, con fallback de light-dismiss por coordenadas para Safari) que lista la totalidad de usuarios seguidos conectados con enlaces a sus perfiles y estados de carga, error con reintento y vacío.

---

## 4. Requerimientos No Funcionales (RNF)

- **RNF-01 (Modularidad y Límite de Tamaño):** Cada clase y archivo no deberá exceder aproximadamente las **100 líneas de código**. Los módulos con lógica compleja deben descomponerse en clases especializadas con una única responsabilidad (SRP).
- **RNF-02 (Tipado Estricto de Extremo a Extremo):** Código 100% en TypeScript (`strict: true`), sin uso indiscriminado de `any`. Definición de tipos y esquemas de validación compartidos entre frontend y backend mediante un paquete común.
- **RNF-03 (Arquitectura Monorepo con PNPM Workspaces):** Separación física y de empaquetado entre `apps/api` (backend), `apps/web` (frontend) y `packages/shared` (contratos y DTOs).
- **RNF-04 (Cobertura de Pruebas):** Toda la lógica de negocio (servicios), validaciones (esquemas Zod), adaptadores de infraestructura y componentes reactivos deben contar con pruebas unitarias e integrales (mínimo 80% de cobertura en lógica crítica).
- **RNF-05 (Seguridad en Comunicaciones y Datos):**
  - Hashing robusto con bcrypt (salteo dinámico).
  - Tokens JWT firmados con clave secreta segura, con claims mínimos y expiración forzada.
  - Cabeceras de seguridad estrictas (Helmet, CSP refinado, mitigación CORS con origen verificado).
  - Rate limiting en endpoints públicos críticos (registro, login, envío de correos).
- **RNF-06 (Integridad y Migraciones de Bases de Datos):** Cualquier cambio estructural en PostgreSQL, colecciones en MongoDB o tablas en Apache Cassandra debe contar con scripts de migración idempotentes y/o reversibles (`up` y `down`).
- **RNF-07 (Rendimiento y Paginación Eficiente):** Uso de claves temporales UUID v7 que permiten ordenación por índice B-Tree sin colisiones y sin degradación de rendimiento por escaneo de tablas (`OFFSET` elevado).
- **RNF-08 (Limpieza Integral de Rastros de Pruebas):** Toda prueba automatizada o manual (unitaria, de integración o exploratoria) que inserte registros en MongoDB, PostgreSQL o Apache Cassandra / Astra DB (usuarios de prueba, publicaciones, interacciones, seguimientos, bloqueos, chats, mensajes, entradas de no leídos, notificaciones o tokens) DEBE eliminar completamente todos los rastros generados al finalizar su ejecución (`afterAll`/`afterEach`), manteniendo todas las bases de datos libres de datos residuales.

---

## 5. Decisiones de Diseño y Arquitectura de Datos

### 5.1. Estrategia de Base de Datos Políglota: PostgreSQL + MongoDB + Apache Cassandra + Upstash Redis

Para aprovechar las fortalezas óptimas de cada motor de almacenamiento, se delimitan formalmente las responsabilidades:

```
+-------------------------------------------------------------------------------------------------------------------------------------------+
|                                                               SISTEMA OOMFY                                                               |
+---------------------------------+-----------------------------------+-----------------------------------+---------------------------------+
|   POSTGRESQL (Motor ACID)       |    MONGODB (Motor Documental)     |  CASSANDRA / ASTRA DB (Chats)     |   UPSTASH REDIS (Caché Efímera) |
+---------------------------------+-----------------------------------+-----------------------------------+---------------------------------+
| - Identidad Crítica (members):  | - Perfiles Públicos y Decorativos | - chats & user_chats              | - fy_feed:{userId} (ZSET)       |
|   id, username (@ único),       |   (members: name, bio, pronouns,  | - private_chat_pairs (O(1) 1-a-1) | - seen:{userId} (SET, 7d)       |
|   email, password, role, status,|   location, link, badges, icon,   | - messages_by_chat (sort_key DESC)| - trending:global / topic       |
|   terms_accepted, invited_by_id |   banner, pinned_publication_id)| - message_lookup (PK message_id)  |                                 |
| - Códigos de Invitación         | - Publicaciones, Hilos y Encuestas| - unread_messages_by_user         | - Almacenamiento Híbrido:       |
|   (invite_codes con FOR UPDATE) | - Guardados, Emotes, Afinidades   | - messages_by_sender (GDPR/Sync)  |   Cloudinary -> ImgBB           |
| - Sesiones Activas (session)    | - Bloqueos, Reportes y Temas      | - messages_by_quoted_publication  |   (cola media_migration_jobs)   |
| - Tokens Verificación/Reseteo/  | - Notificaciones, Config. Global, |   (reescritura de citas)          |                                 |
|   Cambio de Email               |   Docs Legales, jobs de medios y  |                                   |                                 |
|                                 |   desvinculaciones (`thread_unmentions`) |                            |                                 |
+---------------------------------+-----------------------------------+-----------------------------------+---------------------------------+
```

1. **PostgreSQL (Núcleo ACID y Seguridad):**
   - Garantiza consistencia transaccional estricta (`SERIALIZABLE` y restricciones `UNIQUE` case-insensitive) exclusivamente para la identidad principal (`id`, `username` `@`), credenciales sensibles (`email`, `password` — jamás replicados en MongoDB ni Cassandra), control de acceso (`role`, `status`), consentimiento legal (`terms_accepted`), sesiones (`session`), tokens de un solo uso (`verification_token`, `password_reset`, `email_change_token`) y reclamo atómico de códigos de invitación (`invite_codes`).
   - Migraciones controladas por código SQL/TypeScript con versionado secuencial y scripts reversibles (`up` y `down`).
2. **MongoDB (Perfiles No Críticos, Contenido Social y Alta Lectura):**
   - Fuente canónica de todos los datos no críticos, decorativos y de alta frecuencia de lectura/edición: `name`, `bio`, `pronouns`, `location`, `link`, `badges`, `icon`/`banner` (URLs y metadatos internos ocultos en proyecciones públicas), `pinned_publication_id`, contadores sociales, publicaciones, hilos, guardados y notificaciones.
   - Mantiene espejos de lectura rápida (`username`, `role`, `status`, `terms_accepted`, `invited_by_username`) sincronizados desde los eventos ACID de PostgreSQL para evitar consultas relacionales en feeds y perfiles.
3. **Apache Cassandra / DataStax Astra DB (Mensajería Directa y Chats en Tiempo Real):**
   - Fuente canónica de alta disponibilidad y escalado por partición para salas de chat, parejas 1-a-1 (`private_chat_pairs`), mensajes (`messages_by_chat` con clave de clustering compuesta `epochMs#messageId DESC`), índice de búsqueda O(1) (`message_lookup`), conteo atómico de no leídos (`unread_messages_by_user`), historial por emisor (`messages_by_sender`) e índice de publicaciones citadas (`messages_by_quoted_publication`) via `@datastax/astra-db-ts`.

### 5.2. Arquitectura de Software: Aplicación de PEAA, GoF y POSA

#### Patrones de PEAA (Martin Fowler - Enterprise Application Architecture):
- **Repository Pattern:** Abstracción limpia entre la lógica de negocio y las operaciones de persistencia en PostgreSQL o MongoDB.
- **Service Layer:** Clases orquestadoras de casos de uso (ej. `AuthenticationService`, `PublicationPostService`, `FollowService`) con lógica de negocio pura, independientes del framework Express.
- **Data Mapper / DTOs:** Separación explícita entre los modelos de base de datos y los objetos de transferencia expuestos a través de la API.
- **Unit of Work:** Manejo transaccional explícito para operaciones críticas en PostgreSQL (ej. creación de usuario + generación de sesión + auditoría).

#### Patrones GoF (Gang of Four):
- **Factory Method:** Instanciación controlada de respuestas HTTP estandarizadas, adaptadores y entidades de dominio.
- **Observer Pattern:** Desacoplamiento entre eventos de dominio (ej. "nueva publicación creada") y consumidores en tiempo real (WebSockets, notificaciones push).
- **Strategy Pattern:** Variantes de carga y procesamiento de imágenes (ImgBB, almacenamiento local o Cloud Storage) y validaciones dinámicas.
- **Adapter Pattern:** Encapsulación de proveedores de terceros tras interfaces uniformes:
  - `EmailService` adaptando la API de **Resend**.
  - `ImageStorageService` adaptando **ImgBB**.
  - `EmbedService` adaptando **Spotify oEmbed** y **Tenor API**.

#### Patrones POSA (Pattern-Oriented Software Architecture):
- **Layers Pattern (Arquitectura en Capas):**
  1. *Presentation Layer:* Controladores Express y Gateways de Socket.IO (responsabilidad exclusiva de transporte HTTP/WS, validación de schemas con Zod y serialización de respuestas).
  2. *Application / Service Layer:* Casos de uso y reglas de negocio.
  3. *Domain Layer:* Entidades y Value Objects con invariantes de dominio.
  4. *Infrastructure Layer:* Repositorios de datos, clientes de Postgres/Mongo y adaptadores de servicios externos.
- **Broker / Event Gateway:** Gestión de eventos bidireccionales en tiempo real a través de Socket.IO con salas de usuario aisladas.

---

## 6. Estructura y Organización del Proyecto (Monorepo PNPM)

El proyecto se reorganiza bajo la siguiente estructura modular:

```
oomfy/
├── .github/                      # Workflows de CI/CD (Tests, Linter, Build)
├── apps/
│   ├── api/                      # Backend (Node.js, Express, Socket.IO, TS)
│   │   ├── src/
│   │   │   ├── config/           # Configuración de entorno y constantes
│   │   │   ├── controllers/      # Clases controladoras (< 100 LOC por archivo)
│   │   │   ├── domain/           # Entidades y reglas de negocio puras
│   │   │   ├── errors/           # Jerarquía de excepciones de dominio y HTTP
│   │   │   ├── infrastructure/   # Bases de datos, Repositorios, Adaptadores
│   │   │   │   ├── postgres/     # Pool, esquemas y migraciones de Postgres
│   │   │   │   ├── mongo/        # Conexión, colecciones y migraciones de Mongo
│   │   │   │   └── external/     # ResendMailer, ImgBBStorage, SpotifyClient
│   │   │   ├── middlewares/      # Autenticación, validación Zod, rate limit
│   │   │   ├── routes/           # Enrutadores modulares de Express
│   │   │   ├── services/         # Servicios de aplicación y orquestación
│   │   │   ├── socket/           # Handlers y controladores de WebSockets
│   │   │   ├── Server.ts         # Clase de inicialización del servidor
│   │   │   └── index.ts          # Punto de entrada de la aplicación API
│   │   ├── tests/                # Pruebas unitarias e integrales del backend
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── web/                      # Frontend SPA (React, Vite, TypeScript, Tailwind)
│       ├── src/
│       │   ├── assets/           # Iconos, fuentes e imágenes estáticas
│       │   ├── components/       # Componentes atómicos y reutilizables (< 100 LOC)
│       │   ├── context/          # Contextos y stores reactivos (Zustand/Context)
│       │   ├── hooks/            # Custom hooks para lógica y consumo de APIs
│       │   ├── layouts/          # Layouts estructurales (MainLayout, AuthLayout)
│       │   ├── routes/           # Configuración de React Router
│       │   ├── services/         # Clientes HTTP y conexión a Socket.IO
│       │   ├── views/            # Vistas principales de la aplicación
│       │   ├── App.tsx
│       │   └── main.tsx
│       ├── tests/                # Pruebas de componentes y hooks (Vitest)
│       ├── package.json
│       ├── vite.config.ts
│       └── tsconfig.json
│
├── packages/
│   └── shared/                   # Código y tipos compartidos entre API y Web
│       ├── src/
│       │   ├── contracts/        # DTOs de petición y respuesta
│       │   ├── models/           # Definiciones de tipos (User, Post, Chat, etc.)
│       │   └── schemas/          # Esquemas de validación Zod compartidos
│       ├── package.json
│       └── tsconfig.json
│
├── pnpm-workspace.yaml           # Definición de workspaces de PNPM
├── package.json                  # Scripts globales de orquestación
├── tsconfig.base.json            # Configuración base estricta de TypeScript
├── REQUERIMIENTOS.md             # Este documento
└── README.md                     # Guía de introducción, ejecución y arquitectura
```

---

## 7. Plan de Pruebas y Aseguramiento de Calidad

Para asegurar la robustez de la aplicación y evitar regresiones:
1. **Tests Unitarios (Vitest):**
   - Validación de cada servicio de negocio con repositorios simulados (mocks).
   - Validación exhaustiva de las reglas de hashing, generación y expiración de tokens JWT.
   - Validación de los esquemas de entrada Zod con casos borde (strings vacíos, SQL injection, XSS).
2. **Tests de Integración (Supertest + Vitest):**
   - Ejecución de suites completas de autenticación: Signup -> Envío de Correo -> Verify -> Signin -> Refresh Token -> Logout.
   - Creación y recuperación de publicaciones, hilos y citas.
   - Flujos de interacción: Upvote/Downvote idempotente y Follow/Unfollow.
3. **Tests de WebSockets:**
   - Conexión autenticada de sockets, emisión y recepción de eventos de chat y notificaciones.
4. **Tests de Frontend (Vitest + React Testing Library):**
   - Pruebas de renderizado y eventos de formularios (Signup, Signin, PostCreator).
   - Renderizado condicional de vistas según autenticación y roles de usuario.

---

## 8. Hoja de Ruta de Implementación (Roadmap)

- **Hito 1:** Estructuración del Monorepo con PNPM Workspaces y paquete `@oomfy/shared` (Completado).
- **Hito 2:** Unificación y saneamiento del esquema de PostgreSQL y MongoDB con migraciones formales y vinculación de 6.257 publicaciones heredadas (Completado).
- **Hito 3:** Refactorización del Backend a clases modulares con estricto apego a SRP (< 100 LOC por archivo) y patrones PEAA/GoF (Completado).
- **Hito 4:** Suite de pruebas del backend (Vitest) y verificación de cobertura de endpoints de publicaciones e interacciones (Completado).
- **Hito 5:** Construcción del Frontend moderno en React + Vite + TypeScript con estética retro/pixelada y diseño mobile-first completamente responsive (Completado).
- **Hito 6:** Integración completa de tiempo real (Socket.IO) entre Web y API (Completado).
- **Hito 7:** Sistema modal de edición de perfil retro pixel y suite de pruebas frontend con Vitest (Completado).
- **Hito 8:** Mensajería Directa privada en tiempo real con indicador numérico de no leídos, búsqueda instantánea de usuarios y diseño responsivo móvil/escritorio (Completado).
- **Hito 9:** Paginación infinita basada en cursor temporal (`older_id` e IntersectionObserver) en Inicio, Perfiles, Explorar y Notificaciones (Completado).
- **Hito 10:** Sistema completo de notificaciones al estilo Twitter para likes, retweets, comentarios, citas y seguidores, con alertas instantáneas vía WebSocket y contadores en tiempo real (Completado).
- **Hito 11:** Integración de Klipy como proveedor de GIFs animados, detección automática de enlaces y citas estilo Twitter, y menú desplegable de opciones en publicaciones (Completado).
- **Hito 12:** Normalización de mayúsculas en la interfaz en español, preservando estrictamente la marca en minúsculas `oomfy` (Completado).
- **Hito 13:** Visualización fidedigna de miembros en línea exclusivamente conectados mediante sockets e insignias de rol normalizadas `[ADMIN]`, `[MOD]` y `[MEMBER]` (Completado).
- **Hito 14:** Blindaje de rutas privadas (`/chats`, `/notifications`, `/settings`) mediante `<ProtectedRoute>`, formularios protegidos para no autenticados y robustez ante fallos de conexión (Completado).
- **Hito 15:** Saneamiento de compatibilidad BSON Binary UUID v7 / String en el repositorio de seguimiento `MongoFollowRepository`, resolviendo la detección de relaciones de seguimiento para cuentas migradas (Completado).
- **Hito 16:** Población automática y renderizado de publicaciones citadas (`populateTargetPublications`), botón de citar con icono retro pixel (`PixelQuote`), previsualización de citas en el creador y flujo completo de microblogging (Completado).
- **Hito 17:** Sistema integral de diálogos y confirmaciones retro pixel (`useDialogStore` y `PixelDialogModal`), erradicando las ventanas nativas emergentes del navegador para una experiencia estética unificada (Completado).
- **Hito 18:** Auditoría exhaustiva de seguridad y privacidad (tokens de actualización estrictamente en cookies `httpOnly`, enmascaramiento de correos en registros de auditoría) y nueva vista de Configuración (`/settings`) con actualización de nombre de usuario `@`, cambio de contraseña y revocación remota de sesiones activas (Completado).
- **Hito 19:** Pulido integral de experiencia de usuario, multimedia enriquecida y saneamiento de datos (Completado):
  - *Aislamiento de caché en TanStack Query:* Claves disjuntas `['notifications-summary']` y `['notifications-feed']` erradicando colisiones de estructura en React Query.
  - *Saneamiento estricto de tipos UUID en PostgreSQL:* Validación de cadenas UUID y soporte para cookies `refresh_token` en `PostgresSessionRepository.deleteAllExceptCurrent`, evitando el error `invalid input syntax for type uuid: ""`.
  - *Publicaciones citadas con contenido completo:* Despliegue íntegro de texto sin truncamiento y galería multimedia (`MediaGrid`) en previsualización y renderizado de citas.
  - *Respuestas enriquecidas (Rich Replies):* Compositor de respuestas completo con soporte para hasta 4 imágenes, selector de GIFs animados Klipy, miniaturas interactivas y envío multipart.
  - *Componente `PixelAvatar` resiliente:* Fallback automático a iniciales retro en caso de URL nula o error 503/404 de ImgBB, integrado en navegación, hilos de chat y tarjetas de miembros. Sincronización de 80 iconos y 43 banners entre MongoDB y PostgreSQL.
  - *Estado reactivo de seguimiento (`is_following`):* Decoración de relaciones de seguimiento en miembros sugeridos y búsqueda de usuarios, con alternancia visual "Seguir" / "Siguiendo".
  - *Visor de imágenes interactivo (`ImageViewerModal`):* Soporte para zoom con rueda del ratón (50% a 600%), arrastre panorámico libre deshabilitando el arrastre nativo del navegador (`draggable={false}`) y soporte táctil móvil.
  - *Scroll infinito polimórfico en MongoDB:* Filtro `$or` para compatibilidad de tipos BSON `Date` y cadenas ISO `String` en consultas temporales `$lt`, con pre-carga anticipada (`rootMargin: '300px'`).
  - *Inspección a pantalla completa de perfil y banner:* Zoom interactivo mediante modal para fotos de avatar y portadas en perfiles de usuario.
  - *Navegación ergonómica al tope de vista:* Clic en cualquier encabezado (`Header`) para desplazamiento suave automático (`scrollTo({ top: 0, behavior: 'smooth' })`).
- **Hito 20:** Arquitectura integral de publicaciones, hilos multinivel y enriquecimiento de enlaces (Completado):
  - *Consistencia BSON Date en MongoDB:* Normalización de fechas `created_at` a tipo nativo BSON `Date` (`MongoMigrationRunner`), garantizando ordenación cronológica descendente fidedigna en la Timeline (`{ created_at: -1 }`).
  - *Separación estricta de Citas y Respuestas:*
    - Citas (`type: 'quote'`): Publicaciones independientes que incrementan `quotes_count`, sin `root_publication_id` ni inserción en hilos de comentarios, desplegando la tarjeta de cita embebida.
    - Respuestas (`type: 'reply'`): Vinculadas al árbol de conversación mediante `parent_publication_id`, `root_publication_id` y `thread_ids`, incrementando `comments_count`, con cabecera "En respuesta a @usuario" y excluidas del feed general para evitar saturación.
  - *Visualización completa de hilos multinivel (Ancestros y Descendientes):*
    - Recuperación jerárquica de ancestros (`findAncestors`) recorriendo la cadena de respuestas hasta la raíz, conectados visualmente en el frontend mediante línea de hilo vertical retro (`ThreadAncestorCard`).
    - Despliegue de respuestas directas bajo el compositor de respuestas (`ReplyComposer`).
  - *Detección y formateo interactivo de texto (`FormattedText`):* Enlaces, menciones `@usuario` y hashtags `#tag` resaltados en verde (`#00dc65`) y clickeables.
  - *Previsualización enriquecida de enlaces:* Detección e integración automática de metadatos Open Graph, Twitter/X (FxTwitter), TikTok, YouTube y Spotify.
  - *Aviso de seguridad para enlaces externos (`ExternalWarningView`):* Redirección preventiva ante clics en enlaces externos con interfaz retro de advertencia contra phishing, mostrando URL destino y opciones de retorno seguro o continuación.
- **Hito 21:** Desacoplamiento de Despliegue en Render (Servidor y Vista Independientes) (Completado):
  - *Scripts de compilación y ejecución aislados:*
    - Servidor Backend: `pnpm run build:api` y `pnpm run start:api`, asegurando la previa compilación de `@oomfy/shared`.
    - Vista Frontend: `pnpm run build:web`, `pnpm run start:web` (vía `vite preview` con enlace dinámico al puerto `$PORT` de Render y host `0.0.0.0`) y `pnpm run preview:web`.
  - *Compatibilidad con Render Static Sites:* Generación autónoma del artefacto estático en `apps/web/dist` con soporte de rewrites para Single Page Applications (`/* -> /index.html`).





- **Hito 22:** Optimización de Interacción, Enrutamiento SPA en Render, Caché React Query y Vistas de Perfil (Completado):
  - *Enrutamiento SPA en Render:* Inclusión de regla `/* /index.html 200` en `apps/web/public/_redirects` y `base: '/'` en `vite.config.ts`.
  - *Filtrado de Timeline y Botones Ergonómicos:* Muro principal limpio con publicaciones directas y citas; botones de interacción de 20px.
  - *Caché Global:* `staleTime: 5 min` y `gcTime: 30 min` en React Query.
  - *Sugerencias y Pestañas de Perfil:* Exclusión de seguidos y sub-pestañas Publicaciones, Respuestas y Me gusta.
- **Hito 23:** Ergonomía de Interacciones, Identidad de Seguimiento, PWA, Visor Resiliente y Seguridad de Credenciales (Completado):
  - *Distribución Horizontal de Acciones:* Botones de interacción expandidos a lo largo (`w-full`) en `PublicationActions`.
  - *Avatares Ampliados:* Mayor tamaño visual en publicaciones (`w-12 h-12`), hilos (`w-11 h-11`), vista de detalle (`w-14 h-14`) y sugerencias (`w-10 h-10`).
  - *Estados Iluminados y Toggle:* Iconos activos en verde (`#00dc65`) al dar me gusta, compartir o citar; toggle al volver a presionar.
  - *Insignia "Te sigue":* Indicador informativo junto al nombre de usuario en perfiles cuando el usuario visitado sigue al usuario activo.
  - *Ajuste Ergonómico Móvil:* Posicionamiento y márgenes adaptativos para botones de cabecera de perfil en móviles.
  - *Menú de Opciones en Detalle:* Menú desplegable restaurado en `PublicationDetailView` para copiar enlace o eliminar publicación.
  - *Enlaces de Perfil Seguros:* Biografía y sitio web enrutados preventivamente a través de `ExternalWarningView`.
  - *Soporte PWA Completo:* Configuración de `manifest.webmanifest`, `sw.js`, metadatos móviles y sección en Ajustes con botón de instalación e instrucciones por navegador.
  - *Vistas de Seguidores y Siguiendo:* Rutas dedicadas `/:username/followers` y `/:username/following` con paginación infinita y tarjetas de usuario interactivas.
  - *Sesiones Persistentes y Refresco Silencioso:* Recuperación de sesión persistente con reintentos automáticos vía `POST /api/auth/refresh` ante códigos 401.
  - *Visibilidad de Contraseñas:* Botón de visualización con iconos `Eye` / `EyeOff` en todos los formularios de autenticación y ajustes.
  - *Recuperación de Cuenta:* Flujos completos para olvido de contraseña (correo con token hacia `/reset-password`) y recordatorio de usuario por correo.
  - *Resiliencia Multimedia y Paginación:* Límite estricto de hasta 4 elementos multimedia por publicación (1 GIF o 4 imágenes), supresión de placeholders rotos en `MediaGrid` mediante fallback reactivo y aislamiento de clave en `useInfiniteQuery` (`notifications-infinite-list`).
- **Hito 24:** Panel de Administración, Moderación, Onboarding PWA, Paginación de Mensajes y Optimización de TL Móvil (Completado):
  - *Popup y Guía PWA:* Onboarding al iniciar sesión invitando a instalar la PWA si la página no se ejecuta en standalone, vinculada a `/settings?tab=app`.
  - *Saneamiento de Paginación en Seguidores/Siguiendo:* Búsqueda fidedigna de cursor temporal en `MongoFollowRepository` por la relación de seguimiento del usuario precedente en lugar de su `_id` de miembro.
  - *Tipografía Inter en Mensajes:* Aplicación de `font-sans` en el input de redacción y en los cuerpos de mensaje.
  - *Ergonomía de Vista Chat:* Encabezado único con interlocutor y botón de retorno; vista sin scroll de página y contenedor de mensajes con anclaje inferior (`mt-auto`) y paginación por lotes de 30 mensajes.
  - *Creador de Publicaciones en TL Móvil:* Oculto en pantallas pequeñas (`hidden md:block`), preservando el botón flotante como canal principal.
  - *Visibilidad Condicional del Botón Flotante:* Excluido de `/settings`, `/chats` y `/admin`.
  - *Panel de Administración Exclusivo (`/admin`):* Módulo protegido para rol `admin` con métricas, kill-switches (creación de posts, edición de perfiles, registro de usuarios), suspensión/reactivación de miembros y eliminación de posts por moderación.
  - *Ajuste de Imagen Única:* Visualización no recortada con ancho natural adaptable y `object-contain` en `MediaGrid`.
- **Hito 25:** Identidad Visual Oficial, Control de Sesiones en Administración, Optimización Batch de Rendimiento y URLs Dinámicas de Medios (Completado):
  - *Identidad de Marca y PWA:* Incorporación de los logotipos oficiales en `apps/web/public/assets/`, favicon en `index.html`, icono de acceso directo para la PWA instalada en `manifest.webmanifest` y soporte gráfico en `<PixelLogo />`.
  - *Saneamiento de Renderizado de Logo:* Eliminación de `image-rendering: pixelated` y estilos de botón en `<PixelLogo />`, habilitando renderizado anti-aliasing de alta resolución para que el isotipo mantenga sus bordes y curvas íntegros sin recortes.
  - *Ajustes Globales y Revocación de Sesiones:*
    - Inclusión de la configuración `disable_signins` en `SystemSettings` y validación en `SigninService` para bloquear logins de usuarios regulares durante mantenimientos.
    - Revocación global de sesiones (`POST /api/admin/sessions/revoke-all` y `AdminSessionService`) para invalidar simultáneamente todas las sesiones activas en PostgreSQL.
    - Revocación puntual de sesiones por usuario (`POST /api/admin/users/:id/revoke-sessions`) con confirmación modal e integración en `AdminUsersTab` y `AdminUserRow`.
  - *Optimización de Consultas y Erradicación del Problema N+1:*
    - Reemplazo de los bucles secuenciales de búsqueda en `FollowService` por consultas batch en MongoDB (`findManyByIds` y `filterFollowing`), reduciendo el número de round-trips de red de 40 a solo 2.
    - Creación de índices compuestos en MongoDB mediante `MongoMigrationRunner` para consultas frecuentes sobre `publications` y `upvotes`.
  - *Saneamiento de Estado `is_following` y Paginación por Offset:*
    - Normalización de identificadores BSON UUID a cadenas de texto (`String(id)`) en `FollowService` y `MongoFollowRepository`, asegurando el emparejamiento exacto en el conjunto `followingSet` y resolviendo la visualización errónea de "Seguir" en usuarios que ya son seguidos.
    - Sincronización reactiva del botón de seguimiento en `UserSearchCard` ante cambios de propiedades.
    - Paginación secuencial por `offset` en `FollowListView`, `FollowController` y `MongoFollowRepository`, erradicando el bloqueo de carga de páginas sucesivas causado por registros con marcas de tiempo idénticas heredadas de migraciones batch.
  - *URLs Dinámicas para Fotos de Perfil y Banners:*
    - Rutas en backend `/api/members/:username/icon` y `/api/members/:username/banner` que redirigen con código 302 y cabecera `Cache-Control: public, max-age=300`.
    - Caché en memoria en `ProfileService` para minimizar llamadas a la base de datos e invalidación inmediata al editar perfil.
    - Mapeo dinámico en `PublicationMapper`, garantizando que las publicaciones no queden desactualizadas ni requieran migraciones masivas en base de datos cuando un autor modifique su foto o portada.
    - Utilidad cliente `resolveMediaUrl` con reglas de redirección en `apps/web/public/_redirects`.
- **Hito 26:** Sincronización Cross-Collection de Datos de Usuario, Aislamiento del Modal de Edición y Avatar en Citas (Completado):
  - *Sincronización Cross-Collection (`UserSyncService`):* Propagación atómica de cambios en nombre, avatar y portada a través de todas las colecciones NoSQL dependientes (`publications`, `follows`, `notifications`), garantizando que al cambiar de nombre u otros datos se actualicen retrospectivamente todas las publicaciones e interacciones históricas.
  - *Aislamiento del Modal de Edición (`EditProfileModal`):* Renderizado restringido al perfil propio (`isOwnProfile && isEditOpen`), clave única por ID de usuario (`key={user.id}`) y sincronización en `useEffect` al abrir el modal, erradicando la persistencia de datos del perfil visitado previamente.
  - *Refresco Reactivo en Perfil:* Invalidación simultánea en React Query (`profile`, `user-posts`, `publications`) para visualización instantánea del nuevo nombre en el timeline.
  - *Avatar en Publicaciones Citadas (`LinkPreviewCard`):* Incorporación de `<PixelAvatar />` en la tarjeta de previsualización de publicaciones citadas, resolviendo correctamente las URLs dinámicas con soporte de iniciales en caso de fallo.
- **Hito 27:** Unificación de Esquema a 'members', Preservación de Medios, Recortador Universal, Cierre de Sesión Móvil y Gestión de Roles (Completado):
  - *Unificación de Esquema PostgreSQL y MongoDB a `members`:*
    - Migración formal `003_rename_oomfy_to_members.sql` para renombrar la tabla `oomfy` y sus índices a `members` de forma idempotente y segura.
    - Creación de vista de compatibilidad `CREATE OR REPLACE VIEW oomfy AS SELECT * FROM members;` garantizando cero rupturas en consultas o dependencias externas.
    - Actualización exhaustiva de consultas en repositorios y servicios SQL (`PostgresUserRepository`, `PostgresChatRepository`, `ResetPasswordService`, `ForgotUsernameService`, `SettingsService`, `ProfileService`, `AdminUserService`, `AdminStatsService`).
  - *Preservación Precisa de Medios y Erradicación de Conflictos NoSQL al Editar Perfil:*
    - Corrección de la mutación involuntaria en `MongoMemberRepository.createOrUpdate` donde valores `undefined` en `$set` causaban la eliminación de `icon_url` y `banner_url`.
    - Eliminación del conflicto de operadores MongoDB (`Updating the path 'name' would create a conflict at 'name'`), garantizando exclusión mutua de campos entre `$set` y `$setOnInsert`.
    - Generación dinámica del objeto de actualización NoSQL y sentencias SQL parametrizadas parciales en `ProfileService`, asegurando que solo los campos explícitamente modificados sean alterados.
  - *Sincronización de Redundancias Cross-Collection en NoSQL (PEAA/POSAD):*
    - Implementación de `CrossCollectionSyncRepository` y actualización de `UserSyncService` para sincronizar atómicamente autores de publicaciones directas y publicaciones citadas/republicadas (`target_publication.author`), así como el rol administrativo (`syncRole`).
  - *Recortador de Imágenes Universal (Image Cropper):*
    - Servicio encapsulado `ImageCropService` para recorte canvas 2D de alta calidad con preservación de formato y nombre original.
    - Modal retro pixel interactivo `<ImageCropperModal />` con soporte de arrastre, zoom táctil/slider y selección de proporciones (1:1, 3:1, 16:9, libre).
    - Hook de cola `useImageCropQueue` e integración en edición de avatar y banner (`EditProfileMedia`), publicaciones (`PublicationCreator`) y respuestas (`ReplyComposer`).
  - *Sección de Cierre de Sesión en Configuración:*
    - Componente `<LogoutSection />` en `/settings` con confirmación modal para usuarios móviles y refactorización de `SettingsView.tsx` dividida en pestañas modulares (`AccountSettingsTab`, `SecuritySettingsTab`, `SessionsSettingsTab`, `AppPwaSettingsTab`) respetando el límite de ~100 líneas por archivo.
  - *Gestión de Roles y Filtros Multicriterio en Panel de Administración:*
    - Selector interactivo de rol en `AdminUserRow` para promover usuarios a administrador o asignar roles con confirmación modal y sincronización reactiva en MongoDB y PostgreSQL.
    - Barra de filtros `<AdminUserFiltersBar />` con búsqueda textual, selección de rol, estado y rango de fechas de creación, respaldada por el patrón `AdminUserQueryBuilder` en backend.
- **Hito 28:** Recortador de Selección Libre, Sincronización Asíncrona en Servidor, Caché Instantánea de Publicaciones y Refresco Gestual (Completado):
  - *Recortador de Selección Libre y Manipulable:*
    - Creación de `useCropBox.ts` y `CropBoxView.tsx` para manipular libremente el recuadro de selección mediante 8 tiradores interactivos (`nw`, `n`, `ne`, `e`, `se`, `s`, `sw`, `w`) y desplazamiento interior (`inside`).
    - Acción "Toda la imagen" (`selectAll()`) en `ImageCropperControls.tsx` para expandir el recuadro al 100% de las dimensiones de la imagen sin distorsión, procesando el corte en coordenadas nativas de alta resolución mediante `ImageCropService.cropFromRect`.
    - Guías de composición visual por tercios (`rule-of-thirds`) y preservación de aspect ratios fijos o libres.
  - *Sincronización Desacoplada en Segundo Plano (POSAD Task Dispatcher):*
    - Módulo `BackgroundTaskDispatcher.ts` para ejecutar tareas asíncronas no bloqueantes vía `queueMicrotask` con control resiliente de excepciones.
    - Desacoplamiento de la respuesta HTTP en `ProfileService.ts`, `SettingsService.ts` y `AdminUserService.ts`: el servidor responde inmediatamente con estado 200 OK una vez completadas las escrituras en la entidad primaria `members`, delegando la propagación cross-collection (`UserSyncService`) a segundo plano para erradicar cualquier latencia en la UI del usuario.
  - *Caché Inteligente y Navegación Instantánea a Publicaciones (PEAA Identity Map):*
    - Servicio `PublicationCacheService.ts` para recuperar de forma síncrona publicaciones existentes en las colecciones en memoria de `feed` o `user-posts`.
    - Inyección de datos provisionales (`placeholderData`) en `PublicationDetailView.tsx`: la publicación y su ancestro directo se muestran inmediatamente (0 ms de espera), disparando automáticamente la carga de respuestas e hilos en segundo plano sin requerir ninguna acción ni clic adicional del usuario.
  - *Carga de Hilos y Paginación Ascendente de Ancestros (Scroll Up Thread Pagination):*
    - Implementación de `QueryPublicationService.getAncestors` y ruta `GET /api/publications/:id/ancestors?before_id=...&limit=4`.
    - Al ingresar a una publicación de un hilo se cargan los ancestros inmediatos superiores; si el hilo es largo, se muestra el indicador y botón retro pixel *"Mostrar publicaciones anteriores del hilo (quedan X)"*, con soporte de auto-carga mediante `IntersectionObserver` al hacer scroll hacia arriba y preservación precisa de la posición de scroll (`scrollBy`).
    - Componente modular encapsulado `<ThreadAncestorsList />` para desacoplar la renderización del hilo.
  - *Pull-to-Refresh Gestual y Botón de Refresco en PC:*
    - Hook táctil `usePullToRefresh.ts` con cálculo elástico de resistencia táctil e indicador animado retro pixel `<PullToRefresh />`.
    - Botón de actualización en cabecera `<Header />` para usuarios de escritorio con retroalimentación visual de giro (`RefreshCw`).
    - Implementación transversal en `HomeView`, `ProfileView`, `NotificationsView` y `PublicationDetailView`.
- **Hito 29:** Notificaciones WebPush, Migración de Chats a MongoDB, Reportes de Contenido y Detección de Dispositivos (Completado):
  - *Notificaciones Push en Navegador y Móvil (`WebPushService`):*
    - Servicio push con clave VAPID, endpoints `/api/notifications/push/subscribe` y `/push/vapid-public-key`.
    - Envío automático de notificaciones web push ante nuevos mensajes directos, menciones y respuestas en segundo plano.
  - *Migración de Chats y Mensajes a NoSQL:*
    - Repositorios `MongoChatRepository` y `MongoMessageRepository` con identificación homogénea en `UUIDv7`.
    - Marcado automático de mensajes leídos al entrar a la vista `/chats` y cálculo en tiempo real de no leídos.
  - *Sistema Integral de Reportes de Contenido (`ReportService`, `ReportModal`, `AdminReportsList`):*
    - Endpoints y repositorio para reportar publicaciones y perfiles de usuarios infractores con detalles y motivos estructurados.
    - Pestaña de moderación en panel de administración y vista de Staff (`/moderation`) con acciones resolutivas (eliminar post, suspender usuario, descartar reporte).
  - *Detección de Dispositivo e IP en Sesiones (`ClientInfoParser`):*
    - Parser de cabeceras (`x-forwarded-for`, `user-agent`) para registrar con precisión el dispositivo, navegador e IP de cada sesión activa en PostgreSQL.
- **Hito 30:** Experiencia de Mensajería Directa Avanzada (Estilo Discord, Respuestas, Multimedia y Fijación de Layout) (Completado):
  - *Indicador de Escritura en Tiempo Real Continuo ("Usuario está escribiendo..."):*
    - Emisión periódica de latido de tipeo (`typing-start` cada 1.8s) y cancelación por inactividad (`typing-stop` tras 2.5s o al enviar) en `ChatThread.tsx` y `SocketGateway.ts`.
    - Temporizador dinámico en el receptor que renueva la visibilidad del aviso mientras el remitente continúe digitando sin cortes prematuros.
  - *Atajos de Teclado Diferenciados (PC vs Móvil) y Entrada Expandible:*
    - Reemplazo de input estándar por `<textarea>` autorregulable (`ChatInputBar.tsx`) de altura dinámica.
    - En PC: <kbd>Enter</kbd> envía el mensaje directamente y <kbd>Shift</kbd> + <kbd>Enter</kbd> inserta un salto de línea.
    - En dispositivos táctiles/móviles: la tecla <kbd>Enter</kbd> inserta salto de línea y el envío se ejecuta exclusivamente mediante el botón táctil de envío.
  - *Prevención de Zoom Automático en Dispositivos Móviles:*
    - Dimensionamiento tipográfico base de al menos 16px (`text-base md:text-sm`) en áreas de texto e inputs, erradicando el auto-zoom forzado por navegadores WebKit/Blink en iOS y Android.
    - Configuración en viewport meta `maximum-scale=1.0, user-scalable=no, interactive-widget=resizes-content`.
  - *Fijación Inamovible de Cabecera y Controles en Pantallas de Chat:*
    - Estructura `h-[100dvh] overflow-hidden` en `AppLayout.tsx` sobre rutas `/chats` y cabecera `sticky top-0 z-20 flex-shrink-0` con botón de retroceso (`ArrowLeft`).
    - Desplazamiento confinado estrictamente al contenedor interno de mensajes (`overflow-y-auto`), evitando que el scroll desplace el layout global o esconda al usuario con el que se chatea.
  - *Aumento de Escala Visual en Escritorio:*
    - Avatares ampliados (`w-8 h-8 md:w-10 md:h-10`) y tipografía más legible (`text-xs md:text-sm`) con interlineado holgado (`leading-snug md:leading-relaxed`) en `ChatMessageItem.tsx`.
  - *Sistema de Respuestas a Mensajes:*
    - Soporte en modelo y base de datos de referencias `reply_to` anidadas.
    - En PC: botón flotante de respuesta (`<Reply />`) al posar el cursor sobre cualquier mensaje.
    - En móvil: gesto táctil deslizable hacia la izquierda (> 50px) y pulsación prolongada (500ms) para responder rápidamente.
    - Previsualización visual de cita previa en barra de entrada y banner estilo Discord en el mensaje publicado.
  - *Adjuntos Multimedia (Imágenes y GIFs):*
    - Selección de hasta 4 imágenes con previsualización miniatura y botón de descarte.
    - Integración de buscador modal de GIFs (`KlipyGifModal`) para adjuntar animaciones en el chat.
    - Previsualizador ampliable interactivo (`ImageViewerModal`) al hacer clic en cualquier medio adjunto del chat.
  - *Reporte de Mensajes Directos:*
    - Extensión de `ReportTargetType` a `'message'` con acción de reporte en menú de mensaje (`<Flag />`), apertura de `ReportModal` y gestión en `AdminReportsList` con opción de eliminación de mensaje para staff.
- **Hito 31:** Estandarización Universal de Identificadores y Relaciones BSON `UUID` en MongoDB (Completado):
  - *Identificadores y Claves Foráneas Nativas Binarias BSON `UUID` en MongoDB:*
    - Conversión sistemática no solo del campo `_id` sino de **todos los campos de relación y claves UUID** (`publication_id`, `user_id`, `follower_id`, `followed_id`, `chat_id`, `sender_id`, `recipient_id`, `target_publication_id`, `parent_publication_id`, `participant_ids`, etc.) a instancias BSON `UUID("...")` (Subtipo 4) en todas las colecciones (`upvotes`, `chats`, `messages`, `push_subscriptions`, `notifications`, `follows`, `reports`, `publications`, `members`).
    - Verificación exhaustiva de 0 campos UUID residuales en formato string crudo en la base de datos de MongoDB.
    - Preservación transparente del campo `id: string` para garantizar interoperabilidad síncrona con el cliente frontend y contratos de API REST.
  - *Servicio Automatizado de Migración Recursiva (`UuidMigrationService` y `UuidFieldConverter`):*
    - Clases modulares `UuidFieldConverter` (detección y conversión profunda recursiva de UUIDs preservando tipos no UUID) y `UuidMigrationService` (orquestación y sincronización atómica) integradas en `MongoMigrationRunner`.
    - Actualización integral de repositorios (`MongoChatRepository`, `MongoMessageRepository`, `MongoNotificationRepository`, `MongoReportRepository`, `MongoFollowRepository`, `MongoPublicationRepository`, `PublicationInteractionDecorator`) y servicios (`UpvoteService`, `WebPushService`) con `MongoIdHelper.idVariants()`, `MongoIdHelper.toMongoId()` y queries polimórficas seguras.
- **Hito 32:** Gestión de Sesiones Push, Avisos PWA, Formato Semántico y Broadcast Administrativo (Completado):
  - *Desactivación de Notificaciones al Cerrar Sesión y Aislamiento Multicuenta:*
    - Al invocar `logout()`, `PushNotificationService.unsubscribe()` elimina la suscripción local del navegador mediante `pushManager` y despacha `POST /api/notifications/unsubscribe` para erradicar el endpoint de `push_subscriptions`.
    - Al iniciar sesión en otra cuenta en el mismo dispositivo, si existen suscripciones previas, `PushNotificationService.syncSubscription()` reasocia atómicamente el endpoint de la máquina al nuevo usuario autenticado, impidiendo recepción cruzada de notificaciones.
  - *Aviso Automático de Activación Push en PWA Instalada:*
    - Al autenticarse en `SigninView`, si la aplicación está instalada como PWA (`isStandalone`) pero carece de suscripción push activa (`isSubscribed() === false`), se despliega un diálogo emergente modal invitando al usuario a activarlas y redirigiéndolo a `/settings?tab=app`.
  - *Estandarización Semántica de Títulos y Cuerpos de Notificaciones:*
    - Título estandarizado en formato `"@usuario hizo tal cosa"`:
      - Respuestas: `@usuario respondió a tu publicación` y cuerpo con el texto de la respuesta o indicador de imagen.
      - Citas: `@usuario citó tu publicación` y cuerpo con el texto de la cita o indicador de imagen.
      - Mensajes directos: `@usuario te envió un mensaje` y cuerpo con el fragmento del mensaje.
      - Me gusta: `@usuario le dio me gusta a tu publicación` con cuerpo vacío.
      - Seguimientos: `@usuario comenzó a seguirte` con cuerpo vacío.
      - Compartidos: `@usuario compartió tu publicación` con cuerpo vacío.
  - *Herramienta de Envío Manual de Notificaciones en Panel de Administrador:*
    - Pestaña *Notificaciones* en `AdminView` con `<AdminPushTab />` y `<AdminPushForm />`.
    - Endpoint seguro `POST /api/admin/notifications/push/broadcast` gestionado por `AdminPushController` y `WebPushService.broadcastPush` con soporte de difusión masiva o envío selectivo por `@usuario`.
- **Hito 33:** Resolución Determinista de Citas y Publicaciones Compartidas con IDs BSON UUID (Completado):
  - *Desacoplamiento Estricto entre Citas (Quotes) e Hilos de Respuestas (Replies):*
    - En `PublicationThreadResolver`, la búsqueda de ancestros jerárquicos se restringe estrictamente a publicaciones de tipo `reply` (`publication.type === 'reply'`). Las citas (`quote`) son publicaciones de primer nivel independientes con tarjeta embebida que no deben encadenarse como si fueran respuestas de hilo ni arrastrar el árbol de ancestros de la publicación citada en `PublicationDetailView`.
    - La recursión de ancestros para respuestas se detiene de forma determinista al alcanzar una publicación que no sea `reply` (el origen del hilo o cita inicial).
  - *Población y Mapeo Seguro de Publicación Destino (`PublicationTargetPopulator` y `PublicationMapper`):*
    - En `PublicationMapper`, se garantiza que `parent_publication_id` y `root_publication_id` se conviertan de manera uniforme a cadenas al pasar al dominio, impidiendo que referencias de objetos BSON `UUID` rompan las comparaciones en estructuras `Map` de JavaScript.
    - `PublicationTargetPopulator` aísla bajo SRP la resolución de publicaciones referenciadas para tipos `shared` y `quote`, indexando tanto en minúsculas como con variantes BSON `UUID` y resolviendo de forma secundaria citas anidadas dentro de compartidos, erradicando el aviso erróneo de "Publicación original no disponible o eliminada".
- **Hito 34:** Ciclo de Vida Persistente de Suscripciones Push, Transferencia de Dispositivo y Preferencias por Categoría (Completado):
  - *Ciclo de Vida Persistente y Transferencia de Sesión en Dispositivos PWA:*
    - Al cerrar sesión (`logout`), la suscripción en el navegador se mantiene intacta en el Service Worker (`pushManager`) y el cliente notifica al servidor (`POST /api/notifications/unsubscribe`), marcando `is_active: false` y `status: 'inactive'` en la colección `push_subscriptions` sin eliminar nunca el documento, evitando tener que volver a solicitar permisos al usuario.
    - Al iniciar sesión en la PWA, si el dispositivo ya tiene permisos concedidos (`Notification.permission === 'granted'`), la suscripción push se sincroniza y reactiva automáticamente (`PushNotificationService.syncSubscription()` -> `POST /api/notifications/subscribe`), actualizando el `user_id` del documento de la suscripción al nuevo usuario autenticado y marcándolo `is_active: true`.
    - Si el usuario inicia sesión en una cuenta diferente en el mismo dispositivo, la suscripción transfiere de forma transparente su titularidad al nuevo usuario, asegurando que las notificaciones despachadas correspondan únicamente al usuario con sesión activa en ese dispositivo.
    - Si las notificaciones no están concedidas en la PWA, se presenta el diálogo emergente de confirmación para guiar al usuario a la vista de configuración (`/settings?tab=app`).
  - *Control Granular de Preferencias de Notificación Push:*
    - Se introduce el modelo `PushPreferences` (`messages`, `replies`, `quotes`, `upvotes`, `shares`, `follows`), persistido dentro del documento de suscripción en MongoDB con valores por defecto en `true`.
    - Endpoints `GET /api/notifications/preferences` y `PATCH /api/notifications/preferences` implementados en `NotificationController` y expuestos a través de `WebPushService` y `PushSubscriptionRepository`.
    - `WebPushService.sendPushToUser` evalúa la categoría de la notificación (mensajes en chats, respuestas, citas, likes, reposts, follows) filtrando dinámicamente (`preferences.<category>: { $ne: false }`), silenciando las categorías deshabilitadas por el usuario.
    - Componente `<PushPreferencesList />` integrado en `<AppPwaSettingsTab />` para alternar opciones de notificaciones con actualización optimista y diseño pixel-art responsivo.
    - Se extrae `<PwaInstallGuide />` y la arquitectura backend se estructura en `PushSubscriptionRepository` y `WebPushClient` bajo GoF Adapter, Facade y SRP, respetando el límite de 100 líneas por archivo.
- **Hito 35:** Snippets de Contenido en Notificaciones de Likes/Compartidos y Renovación Automática de Suscripciones Caducadas (Completado):
  - *Extracción y Despacho de Snippets de Publicaciones:*
    - Se introduce `PublicationSnippetHelper` bajo SRP para extraer de forma determinista la primera oración o línea de la publicación objetivo (hasta puntuación terminal o salto de línea, truncando a un máximo de 100 caracteres con puntos suspensivos), o en su defecto el indicador `"📷 Imagen adjunta"` cuando la publicación no tiene texto pero contiene imágenes.
    - Se integran los snippets en el cuerpo (`body`) de las notificaciones push para upvotes (`UpvoteService`) y publicaciones compartidas (`ShareService`), permitiendo al usuario previsualizar el contenido interactuado directamente desde la tarjeta de notificación del sistema operativo.
  - *Detección y Renovación Proactiva de Suscripciones Caducadas:*
    - En el backend, las suscripciones invalidadas por servidores push externos (código HTTP 410 Gone o 404 Not Found) son marcadas como `status: 'expired'`, `is_active: false` en `push_subscriptions`.
    - Al consultar el estado del dispositivo (`getPreferences`), se expone el campo `status`. En `PushNotificationService.syncSubscription()`, si el endpoint local fue marcado como caducado o está desactualizado, se invoca automáticamente `renewSubscription()`, la cual desuscribe la clave obsoleta del `pushManager`, genera una nueva suscripción VAPID y la asocia en MongoDB mediante `previous_endpoint` conservando las preferencias del usuario.
    - Se implementa el evento estándar `pushsubscriptionchange` en `sw.js` para renovación desatendida en segundo plano por el Service Worker.
    - En `<AppPwaSettingsTab />`, si una suscripción caduca y no puede autorenovarse (por ejemplo, permisos modificados), se presenta un aviso visual contextual con botón de acción para renovarla manualmente. Se extrae `<PwaInstallCard />` manteniendo el cumplimiento estricto del límite de 100 líneas por archivo.
- **Hito 36:** Protección Universal de Rutas contra Accesos No Autenticados y Migración de URL Base de API a `/` (Completado):
  - *Bloqueo Total de Acceso y Redirección Obligatoria a `/signin`:*
    - En el frontend (`App.tsx`), toda la jerarquía de rutas principales contenida en `<AppLayout />` (`/`, `/explore`, `/notifications`, `/chats`, `/settings`, `/admin`, `/moderation`, `/publication/:id`, `/external`, `/:username/followers`, `/:username/following`, `/:username`) se encapsula dentro del guardián `<ProtectedRoute>`.
    - Cualquier intento de acceder o navegar a cualquier vista de la plataforma sin una sesión activa redirige de forma inmediata y determinista a `/signin`.
    - En `SigninView` y `SignupView`, los usuarios que ya cuentan con sesión activa son redirigidos automáticamente a `/`.
  - *Protección Estricta de Endpoints de Datos en el Backend:*
    - En la capa de transporte HTTP (`apps/api/src/routes/`), todos los endpoints de contenido y lectura que anteriormente permitían acceso opcional o anónimo fueron elevados a `AuthGuard.requireAuth`:
      - `publication.routes.ts`: `GET /`, `GET /:id/ancestors`, `GET /:id`.
      - `profile.routes.ts`: `GET /:username` (manteniendo exclusivamente públicos los redirects dinámicos de imágenes estáticas `/:username/icon` y `/:username/banner` para renderizado de tags HTML `<img>`).
      - `follow.routes.ts`: `GET /:username/followers`, `GET /:username/followed`, `GET /:username/following`.
      - `auxiliary.routes.ts`: `GET /gifs`, `GET /preview-url`, `GET /online-members`, `GET /suggested-members`, `GET /search-users`.
  - *Migración de la URL Base de la API del Servidor de `/api` a `/`:*
    - Dado que el subdominio de producción ya incluye la palabra `api` (`https://api.oomfy.online`), se eliminó el prefijo redundante `/api`.
    - En `Server.ts`, las rutas de la API se montan directamente en la raíz `/` (manteniendo `/api` como alias secundario seguro).
    - En el cliente web (`api.ts`), la URL base en desarrollo es `''` y en producción `https://api.oomfy.online`.
    - En `vite.config.ts`, la regla de proxying local redirige todas las rutas API (`auth`, `members`, `publications`, `interactions`, `follows`, `notifications`, `chats`, `sessions`, `aux`, `settings`, `reports`, `staff`, `admin`, `health`) al puerto 4000 sin prefijo `/api`.
    - En `sw.js`, las llamadas de suscripción push y clave pública VAPID apuntan a `/notifications/vapid-public-key` y `/notifications/subscribe`.
    - En `mediaUrl.ts`, se soportan rutas `/members/${username}/icon` y `/members/${username}/banner`.
    - Se actualizaron todos los archivos de prueba en `apps/api/tests/` para verificar el enrutamiento directo sobre `/`.
- **Hito 37:** Blindaje Anti-Caducidad y Recuperación Pasiva de Notificaciones Push en iOS / Safari PWA (Completado):
  - *Blindaje contra la Regla de los '3 Strikes' de Apple:*
    - En `sw.js`, el listener del evento `push` se encapsula de inmediato dentro de `event.waitUntil()`. Se asegura de forma infalible que cada push recibido termine en la invocación de `self.registration.showNotification(title, options)`.
    - En caso de payloads vacíos, fallos en parsing JSON o errores en red, se utiliza un mecanismo de recuperación inmediata que despacha una notificación visible predeterminada (`title: "oomfy"`, `body: "Tienes una nueva notificación en oomfy."`), evitando que iOS Safari penalice a la aplicación con silent pushes no visibles y revoque la suscripción del dispositivo al tercer intento.
  - *Renovación Automática en Background (`pushsubscriptionchange`):*
    - En `sw.js`, se implementa el soporte completo para rotación de claves e invalidación por parte del navegador (Safari iOS 16.4+).
    - Se detecta si el navegador ya provee `event.newSubscription` o, en su defecto, se solicita la clave pública VAPID mediante `getApiBase()` y se genera la nueva suscripción con `pushManager.subscribe()`.
    - La nueva suscripción se persiste automáticamente en el backend vía `POST /notifications/subscribe` asociando `previous_endpoint`.
  - *Recuperación Pasiva con Gesto de Usuario para iOS:*
    - Debido a que iOS Safari restringe y bloquea `pushManager.subscribe()` si se invoca pasivamente en segundo plano sin interacción explícita del usuario, se implementa `checkSubscriptionHealth()` en `PushNotificationService`.
    - Si el permiso de notificaciones sigue concedido (`Notification.permission === 'granted'`) pero la suscripción local fue purgada o caducó en el backend, se despliega el componente `<PushReconnectBanner />` en la interfaz.
    - El banner alerta al usuario y provee un botón de acción `"Reconectar"` que, al ser accionado mediante clic directo (user gesture legítimo), reestablece la suscripción push sin necesidad de reinstalar la PWA.
    - Se extraen `VapidKeyHelper` y `PushPreferencesApi` bajo SRP manteniendo todos los módulos bajo el límite estricto de 100 líneas por archivo.
- **Hito 38:** Eliminación de Mensajes Propios en Chats, Detección de Enlaces con Enrutamiento Interno, Gestión Completa de Cuentas en Admin y Creación Directa de Chats con Feedback Visual (Completado):
  - *Eliminación de Mensajes Propios en Chats:*
    - En `MessageService.deleteMessage` y `ChatController.deleteMessage`, se verifica autorización estricta (`msg.sender_id === requesterId || requesterRole === 'admin' || requesterRole === 'mod'`).
    - Al eliminarse un mensaje en el backend, `SocketGateway.broadcastDeleteMessage(chatId, messageId)` emite el evento `delete-message` a la sala del chat.
    - En el frontend (`ChatMessageActions` y `ChatMessageItem`), se expone el botón de papelera exclusivamente para mensajes propios (`isMe`). Al pulsarlo, `ChatThread` solicita confirmación mediante `useDialogStore().confirm` y despacha `DELETE /chats/messages/:id`, actualizando el hilo en tiempo real tanto localmente como para el destinatario mediante el listener de WebSockets.
  - *Detección y Clickabilidad de Enlaces en Mensajes:*
    - En `ChatMessageItem`, se reemplazó el texto plano por `<FormattedText />`, permitiendo reconocer automáticamente URLs, menciones (`@usuario`) y hashtags (`#etiqueta`) dentro de los mensajes de chat.
  - *Discriminación Determinista entre Enlaces Internos y Externos (`UrlHelper`):*
    - Se introduce `UrlHelper` bajo SRP para clasificar enlaces según su dominio: rutas relativas, `window.location.hostname`, `oomfy.online`, subdominios `*.oomfy.online`, `localhost` y `*.onrender.com` se identifican como internos.
    - Los enlaces internos navegan de inmediato mediante el enrutador de React (`navigate`), erradicando la pantalla intermedia de advertencia ("Vas a salir de oomfy") para contenido de la propia plataforma.
    - Únicamente enlaces de terceros son dirigidos a `ExternalWarningView`. Además, dicha vista implementa una redirección automática de fallback en caso de recibir por error una URL interna.
  - *Gestión y Activación Completa de Cuentas en el Panel de Administrador:*
    - En el backend, se implementa `AdminUserUpdateService` (`PUT /admin/users/:id`), permitiendo a los administradores modificar manualmente nombre, nombre de usuario, correo electrónico, rol, estado (`active`, `pending`, `suspended`) y contraseña (hasheada de forma segura con `PasswordHasher.hash`).
    - El servicio valida unicidad en PostgreSQL, replica los cambios en MongoDB y despacha sincronizaciones en segundo plano (`UserSyncService.syncUsername`, `syncRole`, `syncProfile`).
    - En el controlador, se segrega `AdminUserController` de `AdminController` para mantener estricto SRP y cumplimiento de líneas.
    - En el frontend, se crea el modal pixel-art `AdminEditUserModal` y en `AdminUserRow` se agregan el badge `PENDIENTE`, botón de activación rápida ("Activar") y botón "Editar".
  - *Botón Directo para Iniciar Chat en Perfiles de Usuario:*
    - En la vista de perfil de otros usuarios (`ProfileInfo`, `ProfileHeaderActions`, `useProfileActions`), se añade el botón "Mensaje" con icono `<MessageSquare />`.
    - Al hacer clic, se inicia automáticamente la conversación con dicho usuario vía `POST /chats/start` y se redirige a `/chats?id=<chatId>`, seleccionando de inmediato el hilo correspondiente mediante el soporte de query params en `ChatsView`.
  - *Feedback Visual Inmediato al Crear Chats (`ChatStartingOverlay`):*
    - Se introduce el componente `ChatStartingOverlay` que despliega un modal centrado con animación spinner pixel-art ("Iniciando conversación...", "Creando bandeja de chat, por favor espera..."), activo durante la creación de un nuevo chat tanto desde `StartChatModal` como desde el perfil de usuario, erradicando la incertidumbre del usuario durante la latencia de red.
  - *Arquitectura y Cumplimiento de Restricciones:*
    - Todas las clases y componentes nuevos y modificados se mantuvieron rigurosamente en `<= 100 líneas por archivo`, encapsulados bajo patrones GoF (Facade, Adapter, Template/Strategy) y PEAA, superando el 100% de la suite de pruebas unitarias e integración en todos los paquetes.
- **Hito 39:** Visualización Completa de Imágenes/GIFs en Chat, Navegación a Perfiles desde Mensajes, Selector de Emojis en Formularios y Preservación de GIFs Animados en Subidas (Completado):
  - *Visualización Completa de Imágenes y GIFs en Mensajes de Chat:*
    - En `ChatMessageMedia`, se reemplazó el recorte forzado `object-cover` por `object-contain`, contenedores adaptativos con fondo semi-transparente `bg-black/30` y dimensiones máximas elásticas (`max-h-80 sm:max-h-96 max-w-full w-auto h-auto`). Todas las imágenes y GIFs se muestran en su totalidad respetando su relación de aspecto nativa.
  - *Navegación al Perfil desde Avatar y Nombre en Mensajes de Chat:*
    - En `ChatMessageItem`, el avatar (`PixelAvatar`) y la cabecera de autor (nombre en negrita y `@username`) se encapsulan con enlaces `<Link to={'/' + senderUsername}>`. Asimismo, en las referencias de mensajes respondidos (`reply_to`), el autor citado redirige a su perfil.
    - Se extrajo el hook `useSwipeReply` para la gestión táctil manteniendo `ChatMessageItem` en estricto cumplimiento `<= 100 líneas`.
  - *Menú Selector de Emojis en Publicaciones y Mensajes:*
    - Se introdujeron `emojiData.ts` (con categorías estructuradas: Caras, Gestos, Corazones y Varios) y el componente popover `EmojiPickerMenu` con estética pixel-art, navegación por pestañas y cierre por clic externo o Escape.
    - Se integró el botón `<Smile />` con inserción fluida de emojis en:
      - `ChatInputBar`: inserta el emoji en la posición del cursor del área de texto; se extrajeron `ChatReplyBanner` y `ChatAttachmentPreviews`.
      - `PublicationCreator`: inserta el emoji en el cuerpo del post; se extrajeron `PublicationQuotedPreview` y `PublicationAttachmentPreviews`.
      - `ReplyComposer`: inserta el emoji en la respuesta a publicaciones.
  - *Preservación de GIFs Animados en Subidas:*
    - Se erradicó la pérdida de frames de animación causada por el recorte en canvas HTML5 (`drawImage` / `canvas.toBlob`), detectando archivos `image/gif`:
      - En `EditProfileMedia`, los archivos GIF para banner y avatar saltan el recorte en canvas y se conservan como GIFs animados.
      - En `PublicationCreator` y `ReplyComposer`, los archivos seleccionados se particionan de forma transparente: los GIFs se incorporan directamente al formulario sin transcodificación y las imágenes estáticas pasan por `ImageCropperModal`.
      - En `ChatInputBar`, los archivos se transmiten directamente preservando animaciones.
  - *Cumplimiento de Arquitectura y Reglas Estrictas:*
    - Cada archivo modificado o creado cumple estrictamente con el límite de `<= 100 líneas por archivo`, sin comandos git ejecutados (`git add`/`commit` prohibidos), superando el 100% de la suite de pruebas unitarias e integración (45 archivos de prueba, 137 tests pasando) y compilación limpia (`pnpm build`).
- **Hito 40: Untangle Codebase, Sesiones Persistentes con Refresh Token Rotativo, Cola de Sincronización Transversal, UI Optimista en Chat, Remarcado de Notificaciones y Estrategia Integral de SEO (`oomfy.online`):**
  - *Ejecución de `/untangle-codebase` (Desenredo de Código, Comentarios y Tests):*
    - Se eliminó código muerto (`PostgresChatRepository.ts`), se desacoplaron repositorios y vistas monolíticas en módulos de responsabilidad única (`<= 100 líneas`), se limpiaron comentarios redundantes y se reforzaron las suites de pruebas para capturar fallos reales.
  - *Persistencia de Sesión con Access Token (15m) y Refresh Token Rotativo en Base de Datos (30d):*
    - `TokenService`, `SigninService`, `VerifyService` y `TokenRefreshService` vinculan cada sesión a la tabla `session` en PostgreSQL (`PostgresSessionRepository.findByToken`, `updateToken`, `deleteByToken`).
    - Al expirar el access token (`15m`), `ApiClient` deduce llamadas concurrentes mediante una única promesa compartida (`refreshPromise`) contra `POST /auth/refresh`, rotando el refresh token tanto en la DB (`created_at = NOW()`, extendiendo la ventana de inactividad de 30 días) como en cookie `HttpOnly` y almacenamiento seguro del cliente. Si el registro de sesión se elimina de la DB, la sesión queda revocada inmediatamente.
  - *Sincronización Transversal de Datos de Usuario y Cola Secuencial (`BackgroundTaskDispatcher`):*
    - `UserSyncService`, `CrossCollectionSyncRepository` y `ChatAndAuxSyncRepository` sincronizan `name`, `username`, `icon_url`, `banner_url` y `role` en todas las colecciones (`publications`, `chats`, `messages`, `follows`, `notifications`, `reports`, `push_subscriptions`) paso a paso mediante `BackgroundTaskDispatcher.enqueueSteps`.
    - Además, `MongoMessageRepository.listChatMessages` hidrata en vivo los datos del remitente desde `members` y `PixelAvatar` restablece su estado de error cuando cambia `src`, garantizando que los mensajes antiguos reflejen el nuevo avatar al instante.
  - *Envío Optimista de Mensajes y Estado de Error / Reintento Estilo Discord:*
    - `ChatInputBar` limpia instantáneamente el campo de texto al enviar y `useChatMessages` agrega el mensaje optimista de inmediato a la conversación. Si la petición falla, `ChatMessageItem` muestra el mensaje en rojo con botones de **Reintentar** y **Eliminar**.
  - *Layout Móvil en Dos Filas para Botones del Chat y Imágenes Alineadas a la Izquierda sin Contenedor:*
    - En móvil (`ChatInputBar`), los botones de Imagen y GIF se agrupan en una fila superior y el selector de Emojis en una fila inferior para maximizar el ancho del área de escritura.
    - En `ChatMessageMedia`, se eliminó el fondo `bg-black/30` del contenedor y las imágenes/GIFs se muestran completas alineadas a la izquierda (`self-start object-left`) con límite de altura vertical (`max-h-80 sm:max-h-96`).
  - *Notificaciones No Leídas Remarcadas y Marcado Automático:*
    - `NotificationsView` y `NotificationItem` remarcan visualmente las notificaciones pendientes (`bg-brand-500/15 border-l-4 border-l-brand-400` + insignia `NUEVO`) durante la visita actual mientras las marcan automáticamente como leídas en segundo plano (`POST /notifications/read`) para futuras visitas.
  - *Estrategia Integral de SEO Técnico, On-Page, Semántico y Programático (`oomfy.online`):*
    - Rutas de lectura públicas (`optionalAuth` en `GET /publications`, `/members/:username`, `/follows/:username/*`, `/aux/*`) sin muro de login duro, acompañadas de `GuestBottomBanner` no intrusivo para visitantes y cabecera semántica de marca (`<h1>`, `<h2>`, enlaces a temas) en `HomeView`.
    - Generación dinámica de `/robots.txt`, `/sitemap_index.xml`, `/sitemap-static.xml`, `/sitemap-topics.xml`, `/sitemap-users-1.xml` y `/sitemap-posts-1.xml` (`SitemapService`), excluyendo contenido *thin* (`< 15` caracteres sin multimedia o perfiles sin actividad).
    - Tarjetas Open Graph dinámicas `1200x630` en `/og/user/:username` (`OgCardService`), pre-renderizado HTML para bots en `/seo/render`, componente `SeoHead` con etiquetas `canonical`, `og:*`, `twitter:card`, control `noindex, follow` en contenido *thin*, y datos estructurados `JSON-LD` (`WebSite`, `ProfilePage`, `SocialMediaPosting`).
    - Hubs temáticos en `/t/:tag` (`TopicHubView`), enlaces externos con `rel="ugc nofollow noopener noreferrer"` (`FormattedText`, `ProfileMeta`), optimización LCP/CLS (`fetchPriority="high"` y `aspect-ratio` en `MediaGrid`) y enlaces de paginación rastreables (`?page=2`).
- **Hito 41: Implementación de Cabeceras de Seguridad HTTP y Protección Web:**
  - *Strict-Transport-Security (HSTS):* Configurada con `max-age=31536000; includeSubDomains` para forzar HTTPS continuo.
  - *Content-Security-Policy-Report-Only (CSP):* Implementada en modo reporte para auditar directivas de orígenes de scripts, estilos, fuentes, imágenes, multimedia y sockets sin romper funcionalidades existentes ni bloquear recursos de terceros (`ImgBB`, `Klipy`, etc.).
  - *X-Frame-Options:* Configurada en `DENY` para mitigar ataques de clickjacking.
  - *X-Content-Type-Options:* Establecida en `nosniff` para evitar la interpretación MIME errónea de archivos.
  - *Referrer-Policy:* Establecida en `strict-origin-when-cross-origin` tanto en las cabeceras HTTP como en la etiqueta `<meta name="referrer">` de `index.html`.
  - *Permissions-Policy:* Configurada como `camera=(), microphone=(), geolocation=()` para restringir el acceso a APIs sensibles del dispositivo.
  - *Set-Cookie Seguro:* Cookies de sesión (`refresh_token`) configuradas estrictamente con `Secure`, `HttpOnly` y `SameSite=Lax`.
  - *Eliminación de Huellas del Servidor:* Se deshabilitó `X-Powered-By` mediante `app.disable('x-powered-by')` y se eliminan activamente los encabezados `Server` y `X-Powered-By` en cada respuesta.
  - *Omisión de Cabeceras Obsoletas:* Se evitó y eliminó `X-XSS-Protection` conforme a los estándares actuales.
  - *Verificación:* Pruebas unitarias en `apps/api/tests/security-headers.test.ts`, 100% de la suite de pruebas pasando (155 tests) y build limpio en todo el monorepo sin git commits automáticos.
- **Hito 42: Tiempo Relativo en Previews, Selección de Texto/Zoom Sin Navegación Accidental y Cabeceras de Seguridad Activas en Toda la App:**
  - *Tiempo Relativo en Previews y Fecha Exacta con Zona Horaria en Detalles:*
    - Utilidades `formatRelativeTime` y `formatExactDateTime` en `apps/web/src/utils/formatTime.ts` usando unidades completas transcurridas (`1s`, `4m`, `1h`, `1d`, `2d`, `2mes`, `1a`) en `PublicationHeader`, `SharedPublicationCard`, `ThreadAncestorCard`, `PublicationQuotedPreview` y `LinkPreviewCard` (con tooltip exacto al pasar el cursor), y fecha + hora local exacta con zona horaria en `PublicationDetailArticle`.
  - *Selección de Texto y Zoom en Imágenes/GIFs Sin Abrir el Detalle Accidentalmente:*
    - Hook `useCardClickGuard` aplicado en `PublicationCard`, `SharedPublicationCard`, `ThreadAncestorCard` y `LinkPreviewCard`: solo navega ante un clic seco sin movimiento (`<= 4px`), sin texto seleccionado ni interacción con enlaces/botones/multimedia.
    - Eliminación de `select-none` en `ThreadAncestorsList` y protección contra arrastre en `FormattedText`.
    - Refactorización de `ImageViewerModal` usando `useImageViewerZoom` y `createPortal(..., document.body)` junto con `stopPropagation` y `data-no-card-nav="true"` en `MediaGrid` e `ImageViewerModal`, garantizando que abrir o cerrar el zoom en imágenes/GIFs jamás dispare la navegación a la publicación.
  - *Cabeceras de Seguridad Activas en Backend, WebSockets y Frontend:*
    - Paso de `Content-Security-Policy-Report-Only` a **`Content-Security-Policy` activa** (con permisos completos para embeds de Spotify/YouTube/TikTok, Worker PWA `sw.js`, fuentes, ImgBB, Klipy y WebSockets) junto con `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` y `Permissions-Policy`.
    - Aplicadas uniformemente en `SecurityHeaders.ts` (API Express), `SocketGateway.ts` (handshake HTTP de Socket.IO), `apps/web/vite.config.ts` (plugin en dev y `vite preview`) y `apps/web/public/_headers` (despliegues estáticos).
- **Hito 43: Formato 24h / Fecha+Hora (> 1 día) en Mensajes y Resaltado Verde Consistente en Chats:**
  - *Marcas de Tiempo en Mensajes (`formatMessageTimestamp`):*
    - Formato de 24 horas (`hourCycle: 'h23'`) en la zona horaria del navegador para `ChatMessageItem` y la vista de conversaciones (`ChatListSidebar`). Si ha pasado más de un día desde el envío, muestra fecha + hora de 24h únicamente en el primer mensaje del bloque (`isFirstInGroup`) y en la barra lateral de chats, manteniendo solo la hora compacta en el margen izquierdo de los mensajes agrupados consecutivos.
  - *Resaltado Verde de Conversación Activa:*
    - Se eliminó `divide-y divide-dark-border` en la lista de chats (cuya regla de especificidad `> * + *` sobrescribía en gris el color del borde verde de cualquier chat que no fuera el primero) sustituyéndola por `border-b border-b-dark-border`, y aplicando `bg-brand-500/15 border-l-4 border-l-brand-500` de forma uniforme en cualquier tarjeta seleccionada.
    - Se modularizó `ChatsView` en `useChatsList`, `ChatListSidebar` y `ChatsView` cumpliendo `<= 100 líneas`.
- **Hito 44: Vistas Legales (Política de Privacidad y Términos y Condiciones), Validación en Registro y Popup para Usuarios Existentes:**
  - *Vistas Legales con Contenido Adaptado al Proyecto:*
    - Nuevas rutas públicas `/privacy` (`PrivacyPolicyView`) y `/terms` (`TermsAndConditionsView`) basadas en `LegalDocumentLayout`, `privacyContent.ts` y `termsContent.ts`, detallando fielmente el almacenamiento en PostgreSQL/MongoDB, `bcrypt`, sesiones JWT de 15m / refresh tokens rotativos de 30d, notificaciones push VAPID, permisos del dispositivo (`Permissions-Policy`), integraciones de terceros (`ImgBB`, `Klipy`, `Resend`, `Spotify`/`YouTube`/`TikTok`), moderación, reportes y reglas de uso.
    - Integración de ambas rutas en el sitemap estático (`SitemapService`) y metadatos (`SeoHead` / `OgCardService`), además de enlaces en `SignupView`, `SigninView` y `SettingsView`.
  - *Obligatoriedad en el Registro (`SignupSchema` y `SignupView`):*
    - `SignupSchema` en `@oomfy/shared` exige `accepted_terms: true`; `SignupView` incluye casilla de verificación obligatoria con enlaces directos a `/terms` y `/privacy` antes de permitir el envío.
    - `SignupService` persiste `terms_accepted: true` y `terms_accepted_at` al crear el registro en MongoDB (`members`).
  - *Campo de Aceptación y Popup para Usuarios Existentes:*
    - Se añadieron `terms_accepted` y `terms_accepted_at` en los tipos compartidos, migración PostgreSQL (`004_terms_acceptance.sql`), `MongoMigrationRunner` (relleno automático `terms_accepted: false` en documentos previos de `members`) y `MongoMemberMapper`/`MongoMemberRepository`.
    - Nuevo endpoint `POST /members/me/accept-terms` (`ProfileController.acceptTerms` / `ProfileService.acceptTerms`).
    - Componente global `TermsAcceptanceModal` montado en `AppLayout`: al iniciar sesión o retomar sesión activa con `terms_accepted === false`, advierte que continuar usando Oomfy implica aceptar todos los términos y políticas (permitiendo leer `/terms` o `/privacy`, aceptar y continuar, o cerrar sesión).
- **Hito 45: Cabeceras de Seguridad con Helmet, Fuente Única Compartida y Saneamiento `/untangle-codebase`:**
  - *Middleware `helmet` en API Backend (`SecurityHeaders.ts`):*
    - Se instala `helmet` en `@oomfy/api` y se configura explícitamente con `hsts` (`maxAge: 31536000`, `includeSubDomains: true`), `frameguard` (`SAMEORIGIN`), `contentSecurityPolicy` activo (`useDefaults: false`, directivas para self, estilos/fuentes Google, imágenes/ImgBB/Klipy, WebSockets y embeds Spotify/YouTube/TikTok con `frame-ancestors 'self'`), `referrerPolicy` (`strict-origin-when-cross-origin`), `crossOriginResourcePolicy` (`cross-origin` para assets consumidos desde `oomfy.online`), `xXssProtection: false` y ocultamiento de `X-Powered-By` / `Server`, más `Permissions-Policy: geolocation=(), microphone=(), camera=()`.
  - *Fuente Única en `@oomfy/shared` (`constants/security.ts`, `constants/site.ts`):*
    - `SecurityHeaders.ts`, `SocketGateway.ts`, `apps/web/vite.config.ts` (dev/preview + emisión de `dist/_headers`) y `apps/web/public/_headers` comparten la misma política de seguridad (`SECURITY_HEADER_VALUES` / `buildCspHeader()`).
    - Se unifican constantes globales (`SITE_URL`, `API_PROD_URL`, `DEFAULT_TOPICS`) y el helper `apps/web/src/utils/apiBase.ts` (`resolveApiBaseUrl`, `getSocketBaseUrl`), eliminando duplicados entre vistas, SEO y servicios.
  - *Saneamiento de Alias y Comentarios Redundantes:*
    - Se elimina el alias redundante `PublicationCacheService.getInitialDetailData` (actualizando sus tests a `getPlaceholderDetailData`) y comentarios redundantes que solo repetían el código.
- **Hito 46: Scroll Independiente y Restaurado por Vista, Identity Maps de Publicaciones/Usuarios, Reducción de Peticiones y Navegación Restringida para Invitados:**
  - *Aislamiento y Restauración de Scroll + Paginación (`routeScrollStore`, `useRouteScroll`, `useCursorFeed`, `NotificationsView`, `ProfileView`, `PublicationDetailView`):*
    - Cada vista (`pathname + search`) mantiene su propia posición de scroll independiente (iniciar sesión en nueva vista arranca en `0` y volver atrás con `POP` o entre pestañas como Home/Notificaciones/Perfil conserva tanto el scroll como todas las páginas ya cargadas sin re-fetching).
    - `ProfileView` sincroniza su pestaña activa (`posts` / `replies` / `likes`) con `?tab=...`, `NotificationsView` conserva las páginas acumuladas al desmontarse (eliminando `invalidateQueries` al salir), y `PublicationDetailView` respeta el scroll restaurado al volver atrás.
  - *Identity Maps y Sincronización Global (`entityRegistryStore`, `usePublicationEntity`, `usePublicationSnapshot`, `useFollowMutation`, `PublicationCacheService`):*
    - Normalización en cliente de publicaciones (`publications`, `inFlightPubs`, `mutatedAt`) y usuarios (`usersByUsername`), sincronizados bidireccionalmente con todos los caches de React Query (`['feed']`, `['user-posts']`, `['explore-posts']`, `['topic-hub']`, `['publication']`, incluyendo `target_publication`, citas, respuestas y compartidos).
    - Dar o quitar *Me gusta* o *Compartir* (así como citar o seguir) actualiza al instante todos los iconos y contadores en TL, detalles de publicación y perfiles sin peticiones adicionales; ante fallos de red realiza rollback automático, y los invitados redirigen directo a `/signin`.
  - *Optimización de Carga al Servidor y DB (`NotificationDispatcher`, `/notifications/unread-count`, `useNavBadges`, `useRealtimeSync`):*
    - Nuevo endpoint ligero `GET /notifications/unread-count` (`countPending` directo sin consultar 20 documentos) compartido vía `navConfig` + `useNavBadges` por `Navbar` y `MobileBottomNav`, alimentado en tiempo real por Socket.IO (`useRealtimeSync`) y polling de respaldo pausado en segundo plano (`60s`).
    - Extracción de `NotificationDispatcher` unificando creación de notificaciones, Socket.IO y WebPush entre `UpvoteService`, `ShareService`, `CreatePublicationService` y `FollowService`.
  - *Restricciones para Usuarios No Logeados (`Navbar`, `MobileBottomNav`, `GuestBottomBanner`, `App`, `Aside`, `HomeView`, `ProfileMeta`):*
    - Se ocultan todos los botones de navegación en desktop (`Navbar`) y móvil (`MobileBottomNav` retorna `null`, desplazando `GuestBottomBanner` a `bottom-0`), y se protegen rutas fuera de TL (`/`), detalle (`/publication/:id`), perfiles (`/:username`), auth y legales.
  - *Limpieza `/untangle-codebase` (Comentarios + Tests + Código muerto):*
    - Eliminado código muerto (`MobileHeader.tsx`), comentarios que solo repetían el código, y corregidos tests débiles/acoplados (`LogoutSection.test.tsx`, `EditProfileModal.test.tsx`, `ThreadAncestorsList.test.tsx`, `ChatMessageItem.test.tsx`, `publications.test.ts`, división de `web-push.test.ts`).
- **Hito 47: Popups de Emotes con Portal, Pegado/GIFs desde Portapapeles y Teclado Móvil, Scroll Inferior Cómodo, Sincronización en Tiempo Real al Volver, Refetch Admin/Moderación y Auditoría Integral de Seguridad (`/untangle-codebase`):**
  - *Panel de Emotes Sin Recortes (`EmojiPickerMenu`, `CreatePostModal`):*
    - Refactorización de `EmojiPickerMenu` con `createPortal(..., document.body)` y posicionamiento `fixed` limitado al viewport (`anchorRef`), eliminando `overflow-hidden` en `CreatePostModal` para que el selector sea accesible en escritorio y móvil.
  - *Pegado de Imágenes/GIFs y Teclado Móvil + Consolidación (`composerMediaHelper`, `useComposerMedia`, `ComposerAttachmentPreviews`, `PublicationCreator`, `ReplyComposer`, `ChatInputBar`):*
    - Soporte unificado de pegado desde portapapeles (`onPaste` de capturas, archivos GIF, HTML `<img>` y URLs directas) e inserción desde selectores de GIF de teclados móviles (`onBeforeInput` `dataTransfer`) en publicaciones, citas, respuestas y mensajes de chat, sustituyendo los componentes duplicados por `ComposerAttachmentPreviews` (con revocación limpia de `URL.createObjectURL`).
  - *Scroll Extra Inferior y Sincronización al Reanudar (`AppLayout`, `PublicationDetailView`, `ChatThread`, `ChatListSidebar`, `useRealtimeSync`, `useChatMessages`, `useChatsList`, `Header`):*
    - Espaciado inferior ampliado para evitar solapamientos con navegación y botón flotante móvil; actualización automática al recibir mensajes/notificaciones o al regresar a la pestaña/reconectar el socket (`visibilitychange`, `focus`, `connect`), marcado como leído en chats abiertos y protección ante bucles de re-fetching por IDs faltantes.
  - *Refetch en Paneles de Administración/Moderación (`AdminView`, `ModerationView`, `AdminReportsList`, `AdminReportCard`, `useAdminReports`, `AdminModerationTab`):*
    - Adición de `Header` con botón de actualización visible en todas las resoluciones, `PullToRefresh`, refetch por visibilidad, invalidación cruzada de métricas/reportes/usuarios y uso de `DELETE /publications/:id` para moderadores al eliminar publicaciones reportadas.
  - *Hardening Integral de Seguridad (`TokenService`, `AuthSessionValidator`, `AuthGuard`, `CorsPolicy`, `RateLimiter`, `FileUploadGuard`, `UrlSecurityHelper`, `HtmlEscapeHelper`, `UrlHelper`, rutas y repositorios):*
    - Separación estricta de tokens `access`/`verification`, revocación activa de sesiones en Postgres + registro en memoria y desconexión WebSocket en suspensión/cambio o restablecimiento de contraseña, validación CORS estricta y rate limiting por IP fiable (`trust proxy: 1`), verificación participante HTTP+Socket y pertenencia de `reply_to_id` al chat, defensa SSRF DNS/IP/redirecciones, firma mágica de imágenes subidas, escape HTML/JSON-LD (`</script>`), bloqueo de redirecciones abiertas (`//`, `.onrender.com` spoofing, `javascript:`), escape RegExp contra ReDoS, aislamiento `user_id` + rechazo NoSQLi en Push y omisión de hashes/tokens secretos (`password`, ImgBB `delete_url`) en respuestas y consultas administrativas.
- **Hito 48: Gestos Pinch-to-Zoom Móvil y Liberación Fiable de Arrastre en Vista Ampliada (`ImageViewerModal`, `useImageViewerZoom`, `touchPinchMath`):**
  - *Zoom con Dos Dedos en Móvil:*
    - Soporte multi-táctil (`touches.length === 2`) con cálculo proporcional de escala y centrado en el punto medio (`computePinchPosition`), transición continua a paneo de 1 dedo al levantar uno de los dedos, bloqueo de zoom nativo del navegador (`touch-action: none` y `{ passive: false }` en `touchmove`/`gesturestart`) en `ImageViewerModal` y `useImageViewerZoom`.
  - *Arrastre PC Sin Quedarse Pegado:*
    - Registro inmediato en fase de captura (`mouseup`, `pointerup`, `blur`, `contextmenu`) y en JSX (`onMouseUp`, `onPointerUp`) mediante `stopDragging` sincronizado con refs (sin esperar al `useEffect` post-render tras clics rápidos), filtro estricto de botón principal (`e.button === 0`) y validación de botón activo `(e.buttons & 1) === 0` en `mousemove`.

- **Hito 49: Auditoría Profunda de Seguridad, Migración a Dominio API Propio (`api.oomfy.online`), Actualización de Dependencias, Ciclo de Vida y Portabilidad de Cuenta, y Desenredo `/untangle-codebase` (Completado):**
  - *Alineación de Dominios y CSP Estricto (`site.ts`, `security.ts`, `CorsPolicy.ts`, `UrlHelper.ts`, `vite.config.ts`, `_headers`, `_redirects`, `sw.js`):*
    - Se actualizó `API_PROD_URL` a `https://api.oomfy.online`, eliminando comodines y rutas heredadas de `.onrender.com` en CORS (`CorsPolicy`), cliente (`UrlHelper`), redirecciones y Service Worker (`sw.js`).
    - Se endureció la CSP de producción eliminando `'unsafe-inline'` de `scriptSrc`, `'http:'` de `imgSrc` y comodines genéricos `'https:'`/`'ws:'` de `connectSrc` (acotando a `'self'` y `*.oomfy.online`), manteniendo las relajaciones de desarrollo exclusivamente en `vite serve` (`buildDevCspHeader`).
  - *Configuración Fail-Closed y Base de Datos (`Environment.ts`, `PostgresPool.ts`, `005_security_token_hashes.sql`):*
    - Fallo temprano en producción (`Environment.assertProductionSecrets`) si faltan `JWT_SECRET` o `JWT_REFRESH_SECRET`, usan valores por defecto, tienen `< 32` caracteres o coinciden entre sí.
    - Habilitación por defecto de validación de certificados TLS en PostgreSQL (`PG_SSL_REJECT_UNAUTHORIZED !== 'false'`).
    - Nueva migración PostgreSQL `005_security_token_hashes.sql` para tabla `verification_token`, hashes de un solo uso, `previous_token_hash`, índices en minúsculas y purga de registros caducos.
  - *Autenticación, Criptografía y Cookies de Primera Parte (`PasswordHasher`, `TokenService`, `PostgresSessionRepository`, `AuthSessionValidator`, `AuthController`, `authStore`, `ApiClient`, `useSessionInitializer`):*
    - Aumento de coste `bcrypt` a `SALT_ROUNDS = 12`; comparación en tiempo constante ante usuario inexistente (`SigninService`); tokens opacos CSPRNG de 256 bits almacenados como hash `SHA-256` en verificación (`SignupService`/`VerifyService`) y recuperación (`ForgotPasswordService`/`ResetPasswordService` en transacción PG), con correos escapados y despachados de forma asíncrona.
    - Exclusividad de verificación vía `POST /auth/verify`, separación estricta `tokenType: 'access'` vs `'refresh'`, rotación de refresh token con detección de reutilización y revocación inmediata de sesión, validación obligatoria de `sessionId` y sesión activa en PostgreSQL (`AuthSessionValidator`), y revocación/desconexión de WebSockets en cambios de rol, contraseña o estado (`UserStatusEnforcementHelper`).
    - Emisión de cookie `refresh_token` host-only (`HttpOnly; Secure; SameSite=None` + purga automática de cookies heredadas `Domain=.oomfy.online` para evitar shadowing de cookies duplicadas, validación `Origin`/`Referer` CSRF en `/auth/refresh` y `/auth/logout`, y evaluación secuencial de candidatos cookie + `bodyToken` en `TokenRefreshService.executeAny`) con respaldo resiliente de rotación en `oomfy_refresh_token` para orígenes cruzados donde el navegador bloquee cookies entre `oomfy.online` y `api.oomfy.online`, manteniendo `accessToken` exclusivamente en memoria (`sessionTokenMemory.ts`), tolerancia de concurrencia de 15s en rotación de refresh token para recargas rápidas/multi-pestaña, restauración única al arranque en `useSessionInitializer` con estado inicial `isLoading: true` en `authStore`/`ProtectedRoute` y guarda de autenticación en `PushReconnectBanner`.
  - *Validación Zod, Rate Limiting, Anti-SSRF, Limpieza EXIF y Portabilidad/Borrado de Cuenta (`ImageMetadataStripper`, `UrlSecurityHelper`, `AccountLifecycleService`, `AccountLifecycleSection`):*
    - Validación integral Zod v4 en rutas administrativas, reportes, seguimiento, sesiones, notificaciones, chats, auxiliares y perfil (`ValidateRequest.body/query/params`), cobertura del limitador global sobre `/` y `/api`, límite JSON reducido a `1mb`, manejo seguro de errores `MulterError` / PostgreSQL (`22P02`, `22007`, `23505`), validación estricta de host en `UrlPreviewAdapter` (preservando `iframe_url` de Spotify) y bloqueo ampliado CIDR/IPv6 en `UrlSecurityHelper`.
    - Limpieza binaria automática de metadatos EXIF/IPTC/tEXt/XMP en imágenes JPEG/PNG/WebP subidas (`ImageMetadataStripper`), eliminación remota segura de activos ImgBB (`UPSERT` PG en `ProfileMediaService` y limpieza al eliminar publicaciones/cuenta), exclusión de usuarios suspendidos/pendientes en búsquedas, sugerencias, sitemaps y chat, y eliminación de sincronización de `email` hacia Mongo `members`.
    - Nuevos endpoints `GET /members/me/export` (descarga JSON de datos personales) y `DELETE /members/me` (borrado irreversible verificado por contraseña con limpieza en PostgreSQL, MongoDB, ImgBB y sesiones activas), integrados en `<AccountLifecycleSection />` dentro de Ajustes.
  - *Dependencias y `/untangle-codebase` (Código Muerto, Comentarios y Tests):*
    - Eliminado `package-lock.json` duplicado, activos duplicados en `public/assets/assets` y `public/fonts/fonts`, y código muerto (`TenorAdapter.ts`, `findThread`, `removeSubscription`). Actualizadas dependencias (`zod@4.6.7`, `bcrypt@6.0.0`, `resend@6.38.0`, `react-router-dom@7.18.5`, `vitest@4.1.12`) reduciendo las vulnerabilidades de `pnpm audit` de 21 (3 críticas, 9 altas, 8 moderadas, 1 baja) a 0 críticas/altas/moderadas.
    - Consolidada la barra de herramientas de compositores (`PublicationComposerToolbar`), corregido estado obsoleto en `AdminEditUserModal`, alineados los límites con `@oomfy/shared` en `EditProfileModal`, saneados comentarios redundantes y fortalecida la suite de pruebas verificando invariantes reales de seguridad y ciclo de vida.

- **Hito 50: Notificaciones con Fecha/Hora/Tiempo Relativo, Teclado Virtual Móvil Pinned en Chats y Navegación Swipe por Pestañas (`formatNotificationTime`, `NotificationItem`, `useVirtualKeyboard`, `mobile-chat-container`, `useTabSwipe`, `ProfileTabs`):**
  - *Vista de Notificaciones Enriquecida con Fecha, Hora y Tiempo Relativo (`NotificationItem`, `formatTime`):*
    - Se introduce `formatNotificationTime` bajo SRP en `apps/web/src/utils/formatTime.ts`, combinando fecha localizada (`toLocaleDateString`), hora en formato 24h (`HH:MM`) y tiempo relativo compacto (`hace 1min`, `hace 2s`, `hace 1h`, `hace 1d`), enriqueciendo la presentación de cada `<NotificationItem />` con atributo `title` accesible (`formatExactDateTime`).
  - *Teclado Virtual Móvil Pinned en Chats (`useVirtualKeyboard`, `ChatsView`, `ChatThread`, `ChatInputBar`, `index.css`):*
    - En pantallas móviles (`max-width: 768px`), al recibir foco en el campo de texto de chat, `useVirtualKeyboard` computa en tiempo real la altura del teclado mediante el API `visualViewport` y expone `--keyboard-inset-bottom` en el elemento raíz.
    - La vista de conversación activa (`.mobile-chat-container`) ajusta su límite inferior dinámicamente (`bottom: var(--keyboard-inset-bottom, 0px) !important; height: auto !important;`) y el compositor elimina el padding residual del safe-area, anclando el input (`ChatInputBar`) exactamente al borde superior del teclado móvil para que el usuario nunca pierda la visibilidad mientras escribe. Al ganar foco, se desplazan automáticamente los mensajes hacia el final con animación suave.
  - *Navegación Táctil Swipe entre Pestañas (`useTabSwipe`, `ProfileTabs`, `ExploreView`, `ProfileView`, `FollowListView`, `SettingsView`, `AdminView`):*
    - Se introduce el hook genérico desacoplado `useTabSwipe` bajo MVC/SRP, detectando deslizamientos horizontales de dedo (`deltaX < -threshold` hacia la izquierda avanza a la pestaña de la derecha; `deltaX > threshold` hacia la derecha retrocede a la pestaña de la izquierda) con filtros de inmunidad frente a scroll vertical, toques prolongados, inputs editables y gestos de borde del navegador.
    - Se extrae `<ProfileTabs />` para mantener `ProfileView` por debajo de 100 líneas (RNF-01) y se habilita la navegación por gestos en Explorar (`posts` / `users`), Perfil de usuario (`posts` / `replies` / `likes`), Seguidores (`followers` / `following`), Ajustes (`account` / `security` / `sessions` / `app`) y Panel de Administración (`stats` / `settings` / `users` / `moderation` / `push`).

- **Hito 51: Restricción Estricta de Caracteres en Nombres de Usuario (`UsernameSchema`, `USERNAME_REGEX`, `SignupView`, `AccountSettingsTab`, `AdminEditUserModal`, `SettingsService`, `AdminUserUpdateService`):**
  - *Validación Centralizada de Nombres de Usuario (`packages/shared`):*
    - Se introduce `USERNAME_REGEX = /^[a-zA-Z0-9_]+$/` y se actualiza `UsernameSchema` bajo SRP y tipado estricto (RNF-02), restringiendo los nombres de usuario exclusivamente a letras del alfabeto inglés (`a-z`, `A-Z`), números (`0-9`) y guiones bajos (`_`), rechazando explícitamente caracteres acentuados, eñes (`ñ`), guiones medios, espacios, puntos, símbolos y emojis con el mensaje formal: `"Solo se permiten letras del alfabeto inglés, números y guiones bajos."`.
    - Se aplica la regla y regex en `UsernameParamSchema`, `CreateChatSchema` (`target_username`), `CreateReportSchema` (`target_username`) y `AdminPushBroadcastSchema` (`target_username`).
  - *Validación Defensiva en Backend (`apps/api`):*
    - `SettingsService.updateUsername` y `AdminUserUpdateService.updateUser` verifican la expresión regular y devuelven `400 Bad Request` con el mensaje informativo unificado ante cualquier carácter fuera del conjunto permitido.
  - *Validación Inmediata y UX en Frontend (`apps/web`):*
    - En `SignupView`, el formulario de registro valida `UsernameSchema` de forma síncrona en cliente antes del envío y añade restricción declarativa HTML5 `pattern="^[a-zA-Z0-9_]+$"`.
    - En `AccountSettingsTab` (Ajustes de cuenta) y `AdminEditUserModal` (Panel de Administración), se valida `UsernameSchema` impidiendo llamadas innecesarias al servidor ante nombres inválidos y se documenta la restricción en la descripción de campo accesible.

- **Hito 52: Vista de Interacciones de Publicación (Citados, Compartidos, Me gusta), Menú de Publicación, Paginación y Gestos Táctiles Swipe (`PublicationMenu`, `PublicationInteractionsView`, `PublicationInteractionsTabs`, `PublicationInteractionsQuotesTab`, `PublicationInteractionsUsersTab`, `InteractionQueryService`, `PublicationInteractionsController`, `publication.routes`):**
  - *Nueva Opción "Interacciones" en Menú de Publicación (`PublicationMenu`):*
    - Se añade la opción "Interacciones" accesible para todos los usuarios (autores, no autores, autenticados e invitados) en el menú contextual de cada publicación (`PublicationMenu`), navegando a `/publication/:id/interactions`.
    - Se refactoriza `PublicationMenu` para mantenerse estrictamente bajo 100 LOC (RNF-01).
  - *Nueva Vista de Interacciones con 3 Pestañas (`PublicationInteractionsView`, `PublicationInteractionsTabs`):*
    - Ruta pública `/publication/:id/interactions` con cabecera retro accesible (`Header`), subtítulo dinámico con el autor original y botón de retroceso.
    - Barra de navegación con tres pestañas: "Citados", "Compartidos", "Me gusta", sincronizadas con el parámetro de búsqueda `?tab=quotes|shares|likes`.
  - *Gestos Táctiles Swipe Móvil (`useTabSwipe`):*
    - Integración de `useTabSwipe` en el contenedor principal de la vista de interacciones, permitiendo desplazarse entre las pestañas "Citados" <-> "Compartidos" <-> "Me gusta" mediante gestos táctiles horizontales en dispositivos móviles.
  - *Listas con Paginación Eficiente y Carga Incremental (`PublicationInteractionsQuotesTab`, `PublicationInteractionsUsersTab`, `useCursorFeed`, `useInfiniteQuery`, `useInfiniteScroll`):*
    - "Citados": Lista paginada por cursor (`older_id`, `limit=20`) de publicaciones que citan a la publicación de destino (`type === 'quote'`), renderizando `<PublicationCard />` y estado vacío "No hay citas todavía.".
    - "Compartidos": Lista paginada por offset/límite (`offset`, `limit=20`) de usuarios que compartieron la publicación (`type === 'shared'`), renderizando `<UserSearchCard />` con acciones de seguimiento y estado vacío "Nadie compartió esta publicación todavía.".
    - "Me gusta": Lista paginada por offset/límite (`offset`, `limit=20`) de usuarios que dieron upvote/me gusta a la publicación (`upvotes`), renderizando `<UserSearchCard />` con estado vacío "No hay me gusta todavía.".
  - *Capa de Servicios y Rutas en Backend (`InteractionQueryService`, `PublicationInteractionsController`, `publication.routes.ts`):*
    - Endpoints públicos con autenticación opcional (`AuthGuard.optionalAuth`):
      - `GET /publications/:id/interactions/quotes` (`limit`, `offset`, `older_id`)
      - `GET /publications/:id/interactions/shares` (`limit`, `offset`)
      - `GET /publications/:id/interactions/likes` (y alias `/upvotes`) (`limit`, `offset`)
    - Decoración de grafos (`is_following`, `is_upvoted`, `is_shared`) para el espectador y verificación de existencia de la publicación (retorna `404 Not Found` ante identificadores inexistentes).
  - *Cumplimiento de Arquitectura y Lineamientos:*
    - Todos los archivos nuevos y modificados se mantienen estrictamente bajo 100 líneas de código (RNF-01).
    - Tipado TypeScript estricto sin `any` (RNF-02).
    - Cobertura completa de pruebas unitarias e integración en backend (`apps/api/tests/publication-interactions.test.ts`) y frontend (`apps/web/tests/publication-interactions.test.tsx`).

- **Hito 53: Publicaciones Fijadas en Perfil de Usuario (`pinned_publication`, `usePinPublication`, `PinnedPublicationItem`, `ProfileFeed`, `PublicationPinService`, `PublicationPinController`):**
  - *Opción "Fijar en tu perfil" / "Desfijar de tu perfil" con Modal de Confirmación (`PublicationMenu`, `usePinPublication`, `useDialogStore`):*
    - Se añade la opción dinámica en el menú contextual de cada publicación (`PublicationMenu`), permitiendo al usuario autenticado fijar cualquier publicación (propia o ajena) en su perfil. Si ya está fijada por ese usuario, la opción conmuta a "Desfijar de tu perfil".
    - Al seleccionarla, se despliega un modal retro interactivo mediante `useDialogStore.getState().confirm` preguntando: *"¿Estás seguro de que deseas fijar esta publicación en tu perfil?"*. Si confirma, se ejecuta la petición al servidor y se actualiza reactivamente el estado en `useAuthStore` e invalidación en React Query.
  - *Visualización Destacada en la Pestaña por Defecto del Perfil (`ProfileFeed`, `PinnedPublicationItem`, `ProfileView`):*
    - En el perfil del usuario, exclusivamente en su pestaña de publicaciones por defecto (`activeTab === 'posts'`), la publicación fijada se posiciona en primer lugar con el distintivo superior retro: `"fijado por [nombre]"` acompañado del icono `Pin` en color de marca.
    - Debajo de la publicación fijada continúa apareciendo el timeline habitual (publicaciones y compartidos), deduplicando de forma limpia la publicación fijada para evitar duplicidad visual si pertenecía originalmente a su feed.
    - Al fijar una nueva publicación, reemplaza automáticamente a la publicación fijada previamente.
  - *Modelo de Datos y Endpoints en Backend (`PublicationPinService`, `PublicationPinController`, `MongoMemberRepository`, `ProfileService`, `publication.routes`, `profile.routes`):*
    - Se añade `pinned_publication_id` en el modelo `PublicUser` y esquema de persistencia MongoDB `members`.
    - `ProfileService.getProfile` resuelve y puebla defensivamente `profile.pinned_publication` mediante `MongoPublicationRepository.findById` (gestionando publicaciones eliminadas sin romper la vista).
    - Endpoints protegidos con autenticación y rate limiter:
      - `POST /publications/:id/pin` (y `POST /members/me/pin`): fija la publicación para el usuario autenticado.
      - `DELETE /publications/:id/pin` (y `DELETE /members/me/pin`): desfija la publicación.
  - *Cumplimiento de Estándares:*
    - Todos los archivos modificados o creados respetan RNF-01 (`< 100 LOC`) y RNF-02 (TypeScript estricto sin `any`).
    - Cobertura completa de pruebas en backend (`apps/api/tests/publication-pin.test.ts`) y frontend (`apps/web/tests/publication-pin.test.tsx`).

- **Hito 54: Limpieza de Pruebas (RNF-08), Corrección del Compositor Multimedia, Cambio de Correo Verificado, Bloqueo de Usuarios y Reemplazo de Correo por Admin:**
  - *Regla de Limpieza de Rastros de Pruebas (`RNF-08`):*
    - Se formaliza **RNF-08** en `REQUIREMENTS.md`, se purgan de MongoDB los registros residuales previos de pruebas (`interaction_tester`, `pin_tester`, `test_media_user` y sus publicaciones/upvotes/notificaciones) y se añaden bloques `afterAll` de limpieza integral en `publication-interactions.test.ts`, `publication-pin.test.ts`, `profile.test.ts` y `user-blocking.test.ts`.
  - *Corrección de Doble Envío y Borrado de Texto en Compositor (`PublicationCreator`, `ReplyComposer`, `PublicationComposerToolbar`, `KlipyGifModal`, `ImageCropperModal`, `useImageCropQueue`, `canvasCropHelper`):*
    - Se aíslan `KlipyGifModal` e `ImageCropperModal` fuera del árbol DOM del `<form>` padre mediante `createPortal(..., document.body)` y bloqueo de propagación de eventos `onSubmit`, `onClick` y tecla `Enter` en `#klipy-gif-search`.
    - Se añade desenfoque automático del `<input type="file">`, reseteo completo de `useImageCropQueue` (eliminando el doble cierre tras `onCrop`) y guardia síncrona `submittingRef` junto a `showGifModal` / `media.cropQueue.isCropping`, impidiendo que el contenido escrito se pierda o se envíen dos publicaciones.
    - Se refactoriza `ImageCropperModal` extrayendo `canvasCropHelper.ts` para cumplir RNF-01 (`< 100 LOC`).
  - *Actualización de Correo Electrónico en Configuración de Cuenta (`006_email_change_tokens.sql`, `EmailChangeService`, `SettingsController`, `settings.routes`, `EmailSettingsSection`, `AccountSettingsTab`, `VerifyView`):*
    - Nuevo formulario en la pestaña de Cuenta solicitando `new_email` y `current_password` validados con `RequestEmailChangeSchema` (`packages/shared`).
    - Pre-comprobaciones en `EmailChangeService`: verificación de contraseña actual, formato válido de correo, diferencia respecto al correo actual, disponibilidad única en PostgreSQL y envío de token criptográfico hasheado de un solo uso (expiración 1 hora) vía `ResendMailerAdapter`.
    - Post-comprobaciones en `/settings/email/confirm` (`ConfirmEmailChangeSchema` + `VerifyView` con `?email_token=`): consumo atómico de token no expirado, nueva verificación de unicidad en PostgreSQL y actualización de `members.email`.
  - *Bloqueo de Usuarios (`MongoBlockRepository`, `BlockService`, `BlockController`, `FollowService`, `UpvoteService`, `ShareService`, `CreatePublicationService`, `ChatService`, `MessageService`, `ProfileService`, `useProfileActions`, `ProfileHeaderActions`, `ProfileInfo`):*
    - Nueva colección `blocks` en MongoDB con índice único `{ blocker_id: 1, blocked_id: 1 }`.
    - Endpoints `POST/DELETE /members/:username/block` (y `/follows/:username/block`): al bloquear, rompe automáticamente cualquier relación de seguimiento mutua y actualiza contadores.
    - Bloqueo estricto bidireccional en todas las interacciones: prohíbe seguir (`FollowService`), dar me gusta (`UpvoteService`), compartir (`ShareService`), responder o citar publicaciones (`CreatePublicationService`), e iniciar chats o enviar mensajes directos (`ChatService`, `MessageService`).
    - Exposición de `is_blocked` y `has_blocked_viewer` en `PublicUser` / `ProfileService`, con botón de bloqueo/desbloqueo, confirmación y ocultamiento de acciones de seguimiento/chat en `ProfileHeaderActions`.
  - *Reemplazo de Correo Electrónico en Panel de Administradores (`AdminUserUpdateSchema`, `AdminUserUpdateService`, `AdminEditUserModal`):*
    - Los administradores siguen sin poder consultar ni buscar correos en `GET /admin/users`, pero `AdminEditUserModal` añade el campo opcional para reemplazar el correo del usuario en `PUT /admin/users/:id`.
    - `AdminUserUpdateService` valida formato, unicidad en PostgreSQL, actualiza `members.email` sin exponerlo en la respuesta y revoca las sesiones activas por seguridad.

- **Hito 55: Subvista "Personalización" con Emotes Personalizados, Rework Markdown + `:emotes:` en Publicaciones y Mensajes, Autocompletado de `:emotes:` y `@menciones`, y Notificaciones de Mención:**
  - *Subvista "Personalización" y Gestión de Emotes Personalizados (`SettingsView`, `CustomizationSettingsTab`, `EmoteListSection`, `useEmoteStore`, `EmoteService`, `EmoteController`, `MongoEmoteRepository`, `EmoteImageValidator`):*
    - Nueva pestaña "Personalización" en la vista de Configuración (`?tab=customization`), integrada también con navegación swipe móvil (`useTabSwipe`).
    - Permite subir emotes personalizados pequeños (máx. 256 KB, dimensiones ligeras estilo Discord hasta 256x256 px, validados por firma mágica binaria e integridad EXIF) con nombre único `:nombre_del_emote:` (`^[a-zA-Z0-9_]{2,32}$`) y eliminar emotes propios (o de usuarios para staff).
    - Colección `emotes` en MongoDB con índice único case-insensitive (`name_lower`), endpoints `GET /aux/emotes`, `POST /settings/emotes` y `DELETE /settings/emotes/:id`, y registro cacheado en cliente (`useEmoteStore`).
  - *Rework de Contenido Markdown + `:emotes:` en Publicaciones y Mensajes (`markdownParser`, `FormattedText`, `ChatMessageItem`, `PublicationQuotedPreview`, `LinkPreviewCard`):*
    - Parser seguro sin HTML crudo que soporta en publicaciones y chats: títulos y subtítulos (`# `, `## `, `### `), citas (`> `), énfasis negrita/cursiva (`**texto**`, `*texto*`, `_texto_`, `***texto***`), subrayado (`__texto__`, `++texto++`), tachado (`~~texto~~`), código inline (`` `código` ``), enlaces seguros, menciones `@usuario`, hashtags `#tema` y emotes `:nombre_del_emote:` renderizados en línea como imágenes pequeñas (`w-5 h-5`).
  - *Menú Desplegable de Autocompletado para `:emotes:` y `@usuarios` (`useComposerAutocomplete`, `ComposerAutocompleteMenu`, `PublicationComposerToolbar`, `ChatInputBar`):*
    - En compositores de publicaciones, respuestas/citas y chats, escribir `:` o `@` seguido de al menos una letra despliega un menú portal flotante (`ArrowUp`/`ArrowDown`/`Enter`/`Tab`/`Escape` o clic/toque) para autocompletar emotes personalizados o usuarios sugeridos (`/aux/search-users`).
  - *Notificaciones de Mención In-App y Push (`MentionNotificationHelper`, `NotificationDispatcher`, `CreatePublicationService`, `MessageService`, `NotificationItem`, `PushPreferencesList`):*
    - Al mencionar `@usuario` en una publicación o mensaje de chat, se despachan notificaciones de tipo `'mention'` en MongoDB/Socket.IO y Web Push bajo la nueva categoría configurable `'mentions'` (respetando bloqueos bidireccionales y omitiendo auto-menciones).
    - Cobertura de pruebas en backend (`apps/api/tests/emotes-and-mentions.test.ts`) y frontend (`FormattedText.test.tsx`, `customization-and-autocomplete.test.tsx`) con limpieza integral de rastros bajo **RNF-08**.

- **Hito 56: Límite de 12 Emotes por Usuario y Límite de 1024 Caracteres en Publicaciones y Mensajes (Sin Límite para Administradores Autenticados):**
  - *Cupo de 12 Emotes Personalizados por Usuario (`LIMITS.EMOTE_MAX_PER_USER`, `MongoMigrationRunner`, `MongoEmoteRepository`, `EmoteService`, `CustomizationSettingsTab`):*
    - Se agrega el índice `{ creator_id: 1 }` en la colección `emotes` y el método `MongoEmoteRepository.countByCreatorId`.
    - `EmoteService.createEmote` rechaza con `400 Bad Request` cualquier intento de superar los `12` emotes personalizados por usuario.
    - La subvista "Personalización" muestra el contador dinámico `Mis emotes: X/12` y deshabilita el formulario cuando el usuario alcanza el cupo.
  - *Límite de 1024 Caracteres en Publicaciones y Mensajes / Sin Límite para Administradores (`LIMITS`, `CreatePublicationAdminFormSchema`, `SendMessageAdminSchema`, `ValidateRequest.bodyForUserOrAdmin`, `CreatePublicationService`, `MessageService`, `SocketHandlers`, `PublicationCreator`, `ReplyComposer`, `PublicationComposerToolbar`, `ChatInputBar`):*
    - Se amplían `POST_CONTENT_MAX` y `MESSAGE_CONTENT_MAX` de `500`/`512` a `1024` caracteres en `@oomfy/shared`.
    - Los esquemas HTTP y los servicios (`CreatePublicationService`, `MessageService`, `SocketHandlers`) aplican el máximo de `1024` caracteres para usuarios estándar (`member`/`mod`), pero omiten el límite de longitud únicamente cuando `req.user.role` / `socket.user.role` corresponde a un administrador autenticado y validado contra su sesión y rol en PostgreSQL (`AuthGuard.requireAuth` -> `AuthSessionValidator.validate`).
    - Los compositores web adaptan dinámicamente `maxLength` y el contador (`X/1024` vs `X/∞`) según el rol del usuario autenticado.
    - Cobertura de pruebas en `packages/shared/tests/schemas.test.ts`, `apps/api/tests/limits-and-admin-content.test.ts` y `apps/web/tests/customization-and-autocomplete.test.tsx` con limpieza total bajo **RNF-08**.

- **Hito 57: Compositores Auto-Expandibles y Visibilidad de Estado en Línea ("Modo Invisible"):**
  - *Crecimiento Vertical Automático en Compositores de Publicaciones (`PublicationCreator`, `ReplyComposer`, `PublicationComposerToolbar`, `useComposerMedia`, `composerMediaHelper`):*
    - Los `<textarea>` para crear publicaciones, citas y respuestas incorporan `field-sizing: content` junto a sincronización progresiva por `scrollHeight` (`syncTextareaHeight`) con altura mínima de inicio y tope vertical de `320px` (`max-h-80`) antes de habilitar desplazamiento interno, restableciéndose automáticamente al vaciar o enviar el contenido.
  - *Configuración de Estado en Línea / Modo Invisible (`UpdateOnlineStatusSchema`, `MongoMemberMapper`, `MongoMemberRepository`, `SocketGateway`, `SocketHandlers`, `AuxController`, `SettingsService`, `SettingsController`, `settings.routes`, `OnlineStatusSettingsSection`, `AccountSettingsTab`, `Aside`):*
    - Se agrega la preferencia `show_online_status` en `User`/`PublicUser` (por defecto `true`) persistida en MongoDB (`members`) y expuesta mediante `PUT/PATCH /settings/online-status`.
    - `SocketGateway` mantiene las conexiones y salas activas (`user:${userId}`) pero excluye a los usuarios con modo invisible de `getOnlineUserIds()`, `isUserOnline()` y `/aux/online-members`.
    - La pestaña Cuenta incorpora `OnlineStatusSettingsSection` para alternar entre estado `En línea` e `Invisible`, reflejando el ocultamiento inmediato en `Aside` y actualizando la sesión activa.
    - Cobertura de pruebas en `packages/shared/tests/schemas.test.ts`, `apps/api/tests/online-status-visibility.test.ts`, `apps/web/src/components/publication/PublicationCreator.test.tsx`, `apps/web/src/components/publication/ReplyComposer.test.tsx` y `apps/web/tests/online-status-settings.test.tsx` con limpieza total bajo **RNF-08**.

- **Hito 58: Colecciones Personales de 6 Emotes, Renderizado por Autor e Importación de Emotes:**
  - *Límite por Usuario e Índice Compuesto (`LIMITS`, `MongoMigrationRunner`, `MongoEmoteRepository`, `EmoteService`, `EmoteController`, `settings.routes`):*
    - Se reduce `LIMITS.EMOTE_MAX_PER_USER` de `12` a `6` para colecciones personales individuales.
    - Se reemplaza el índice único global `name_lower_1` en `emotes` por el índice único compuesto `{ creator_id: 1, name_lower: 1 }`, permitiendo que distintos usuarios posean o importen emotes con el mismo nombre dentro de sus colecciones personales.
    - Se incorpora `POST /settings/emotes/:id/import` (`POST /settings/emotes/import`) para copiar un emote de otro usuario a la colección propia respetando el tope de 6 y evitando duplicados propios o autoimportación.
  - *Renderizado por Autor, Autocompletado Propio e Importación en UI (`emoteStore`, `useComposerAutocomplete`, `FormattedText`, `EmoteListSection`, `CustomizationSettingsTab` y consumidores de `FormattedText`):*
    - `emoteStore` indexa `userEmoteMap[creator_id][name_lower]` y expone `importEmote(emoteId)`.
    - `useComposerAutocomplete` filtra las sugerencias `:emote` exclusivamente a los emotes donde `creator_id === user.id`.
    - `FormattedText` acepta `authorId` (propagado desde publicaciones, citas, vistas previas de enlaces, compartidos, hilos, mensajes y biografía) para resolver los emotes según el autor y permitir al lector autenticado importar un emote ajeno mediante diálogo de confirmación.
    - `EmoteListSection` muestra `Tu colección (X/6)` separada de `Emotes de otros usuarios` con botón `Importar`.
    - Cobertura de pruebas actualizada en `packages/shared/tests/schemas.test.ts`, `apps/api/tests/limits-and-admin-content.test.ts`, `apps/api/tests/emotes-and-mentions.test.ts`, `apps/web/src/components/common/FormattedText.test.tsx` y `apps/web/tests/customization-and-autocomplete.test.tsx` con limpieza total bajo **RNF-08**.

- **Hito 59: Corrección de Cabeceras de Seguridad, Contenido Mixto HTTPS y Compatibilidad en Navegadores Android:**
  - *Cabeceras de Seguridad, CSP `upgrade-insecure-requests`, HSTS Preload y COOP (`security.ts`, `Server.ts`, `SecurityHeaders.ts`, `_headers`, `vite.config.ts`):*
    - Se agrega `upgrade-insecure-requests` en `CSP_DIRECTIVES` (excluyéndolo únicamente en `buildDevCspHeader()` para desarrollo HTTP local), además de `'wasm-unsafe-eval'`, `https://static.cloudflareinsights.com`, `blob:`/`data:` y `cloudflareinsights.com` en `connect-src`.
    - Se actualiza `Strict-Transport-Security` a `max-age=31536000; includeSubDomains; preload` y se agrega `Cross-Origin-Opener-Policy: same-origin-allow-popups`, eliminando el registro duplicado de `helmet()` en `Server.ts` para mantener `SecurityHeaders.apply` como única fuente de verdad.
    - Se sincronizan las reglas de `Cache-Control` en `_headers` y `vite.config.ts` (`no-cache, no-store, must-revalidate` para `/index.html` y `/sw.js`, e `immutable` para `/assets/*`).
  - *Erradicación de Contenido Mixto HTTP (`UrlSecurityHelper`, `UrlPreviewAdapter`, `SocialOEmbedAdapter`, `PublicationMapper`, `ProfileController`, `mediaUrl.ts`, `SeoHead.tsx` y componentes multimedia):*
    - Se implementa `toSafeHttpsAssetUrl` en backend y `resolveMediaUrl` en frontend para actualizar URLs externas `http://` a `https://`, bloquear esquemas inseguros/locales (`localhost`/`127.0.0.1`/IPs privadas) en previsualizaciones, normalizar imágenes y avatares en `MediaGrid`, `LinkPreviewCard`, `ImageViewerModal`, `ChatMessageMedia`, `PublicationQuotedPreview` y corregir el `ogImage` por defecto en `SeoHead`.
  - *Resiliencia de Arranque en Navegadores Android y Service Worker (`safeStorage.ts`, `authStore.ts`, `api.ts`, `useSessionInitializer.ts`, `pwaStore.ts`, `SigninView.tsx`, `sw.js`, `main.tsx`, `index.html`, `index.css`):*
    - Se introduce `safeStorage.ts` para encapsular `localStorage` y `sessionStorage` ante excepciones `SecurityError` en WebViews restringidos de Android (`Instagram`, `Telegram`, `Brave`, modos privados), evitando bloqueos antes del montaje de React.
    - Se añaden timeouts con `Promise.race` en `ApiClient.refreshAccessToken` y `useSessionInitializer`, guardas seguras para `window.matchMedia` y `navigator.serviceWorker`, separación de reglas `:has(...)` y `.keyboard-open` en `index.css`, recuperación automática ante `vite:preloadError` y migración del caché del Service Worker a `oomfy-static-v2` rechazando respuestas `text/html` en `/assets/`.
    - Cobertura de pruebas en `apps/api/tests/security-headers.test.ts` y `apps/web/tests/boot-loading-gate.test.tsx` verificando las cabeceras, normalización HTTPS y arranque sin errores bajo almacenamiento/APIs bloqueadas.

- **Hito 60: Caché Local en IndexedDB (SWR), Caché de Imágenes en Service Worker, bfcache y Cambio Instantáneo de Vistas y Subpestañas:**
  - *Persistencia Local en IndexedDB + Revalidación en Segundo Plano (`LocalCacheDb`, `QueryPersistenceService`, `authStore`, `useSessionInitializer`, `App`):*
    - Base de datos local IndexedDB (`oomfy_local_db` / almacén `cache_entries`, con respaldo en memoria ante WebViews restringidos) que persiste snapshots por usuario de `QueryClient` (feeds, perfiles, explorar, comunidades, chats, notificaciones), `publicationIdentityMap` y `userIdentityMap` con ventana de vigencia de 24h y rehidratación marcada como *stale* (Stale-While-Revalidate) para pintar la UI al instante al reabrir la app mientras se revalidan los datos actuales en segundo plano.
    - Caché de `PublicUser` en `oomfy_cached_user` para desbloquear el arranque sin bloquearse esperando `/members/me`, manteniendo su actualización en segundo plano y limpieza completa del almacén local en `logout`.
  - *Caché de Imágenes en Service Worker y Habilitación de bfcache (`sw.js`, `_headers`, `vite.config.ts`):*
    - Almacén `oomfy-images-v1` (máximo 160 entradas LRU/FIFO) con estrategia *Stale-While-Revalidate* para imágenes (`basic`/`cors` con MIME `image/*`) y endpoints `/members/:username/(icon|banner)`.
    - Sustitución de `no-store` por `no-cache, max-age=0, must-revalidate` en `/index.html` y `/sw.js` para habilitar el Back-Forward Cache (*bfcache*) del navegador sin servir HTML obsoleto.
  - *Cambio Instantáneo de Vistas, Subpestañas y Renderizado de Feed (`CachedTabPanel`, `RoutePrefetchService`, `ObservableSubject`, `PublicationIdentityMap`, `UserIdentityMap`, `useCursorFeed`, `Navbar`, `MobileBottomNav`, `ProfileView`, `ProfileTabs`, `ExploreView`, `PublicationInteractionsView`, `SettingsView`, `PublicationCard`, `HomeView`, `ProfileFeed`, `MediaGrid`, `PixelAvatar`, `index.css`):*
    - Implementación de `<CachedTabPanel />` con montaje diferido y conservación de DOM mediante `content-visibility: hidden` + `inert` (respaldo `@supports not` con `display: none`) en `ExploreView`, `PublicationInteractionsView` y `SettingsView`.
    - Prefetching en `hover`/`touchStart` desde `Navbar`, `MobileBottomNav` y `ProfileTabs` (`RoutePrefetchService`), `placeholderData` inmediato para perfiles desde `userIdentityMap` y poblamiento automático de autores al ingerir feeds (`useCursorFeed`).
    - Agrupación por lotes `notifyMany` en `ObservableSubject` para evitar $O(N^2)$ clonaciones en suscripciones globales, memoización `React.memo(PublicationCard)`, `content-visibility: auto` con `contain-intrinsic-size` en tarjetas bajo el pliegue (`index >= 4`), `fetchpriority="high"` exclusivo para el primer adjunto del feed (`index === 0`) y `loading="lazy"` + `decoding="async"` + dimensiones explícitas en avatares/medios restantes.
    - Cobertura de pruebas en `apps/web/tests/local-cache-and-prefetch.test.tsx` verificando persistencia IndexedDB + SWR, `<CachedTabPanel>`, `notifyMany`, `feed-card-deferred` y `fetchpriority="high"`.

- **Hito 61: Previsualización Dinámica de Hilos del Autor e Hilos Anidados en Respuestas (Estilo Twitter/X):**
  - *Contrato de Datos y Validación (`publication.ts`, `publication.schemas.ts`):*
    - Extensión aditiva del modelo `Publication` con `author_thread_preview`, `author_thread_remaining_count`, `subthread_preview`, `subthread_remaining_count` y `has_author_reply`, junto al esquema Zod `SubthreadQuerySchema` (`mode`: `'author' | 'subthread'`, `offset`, `limit`).
  - *Resolución en Lote y Paginación de Subhilos (`SubthreadGraphHelper`, `PublicationSubthreadResolver`, `MongoPublicationFeedHelper`, `MongoPublicationRepository`, `QueryPublicationService`, `PublicationController`, `publication.routes`):*
    - En feeds (`GET /publications`), si el autor responde secuencialmente a su propia publicación ($P_0 \to P_1 \to P_2 \dots$), se adjuntan en lote hasta 2 respuestas continuadas en `author_thread_preview` y el conteo restante en `author_thread_remaining_count`.
    - En detalle de publicación (`GET /publications/:id`), cada respuesta directa incluye un subhilo ordenado de hasta 2 niveles/elementos priorizando las respuestas del autor original (`has_author_reply: true` y badge `Autor`) junto al conteo pendiente `subthread_remaining_count`.
    - Se expone el endpoint paginado `GET /publications/:id/subthread?mode=author|subthread&offset=...&limit=...` para cargar el resto de respuestas del hilo o subhilo en línea sin navegar hoja por hoja.
  - *Interfaz Conectada y Expansión Progresiva (`PublicationCard`, `AuthorThreadPreview`, `ReplyThreadGroup`, `SubthreadPreviewItem`, `PublicationDetailView`, `entityMergeHelpers`):*
    - Conector vertical en hilo desde el avatar original hasta las continuaciones del autor en el feed con el botón de expansión `Y X respuesta(s) más...` sobre trazo discontinuo.
    - En `PublicationDetailView`, las respuestas con subhilos muestran indicador `Respondido por @autor en este hilo`, etiqueta `Autor` en respuestas del creador original y botón `Mostrar más respuestas` sincronizando las entidades en `publicationIdentityMap`.
    - Cobertura de pruebas en `apps/api/tests/thread-preview.test.ts` y `apps/web/tests/dynamic-thread-preview.test.tsx` con limpieza verificada en BD (**RNF-08**).

- **Hito 62: Tipografía de Subhilos en Mobile, Supresión de Hilos en Pestaña "Me gusta" y Emotes Propios en el Selector de Emojis:**
  - *Legibilidad y Tipografía Móvil en Subhilos (`SubthreadPreviewItem.tsx`):*
    - Se ajusta el tamaño tipográfico del contenido en vistas de subhilo de `text-xs sm:text-sm` a `text-sm` consistente y legible en pantallas móviles, optimizando además el espaciado de la columna de avatar a `w-10 sm:w-12` y `gap-2.5 sm:gap-3` para evitar reducción excesiva de texto en viewport estrecho.
  - *Supresión de Subhilos y Continuaciones en Pestaña "Me gusta" (`MongoPublicationLikedHelper.ts`, `ProfileFeed.tsx`, `PublicationCard.tsx`, `ProfileFeed.test.tsx`, `thread-preview.test.ts`):*
    - En el backend (`MongoPublicationLikedHelper`), se eliminan explícitamente los campos de continuación de hilo (`author_thread_preview`, `author_thread_remaining_count`, `subthread_preview`, `subthread_remaining_count`) en respuestas de publicaciones gustadas (`liked_by`).
    - En el frontend (`ProfileFeed`), se pasa la propiedad `hideThreadPreview={activeTab === 'likes'}` a `PublicationCard`. Cuando `hideThreadPreview` está activa, `PublicationCard` ignora cualquier hilo en caché o precargado, mostrando estrictamente la publicación individual a la que el usuario dio me gusta sin ramificaciones secundarias.
  - *Emotes Personales Primero en el Selector de Emojis (`EmojiPickerEmotesSection.tsx`, `EmojiPickerMenu.tsx`, `EmojiPickerMenu.test.tsx`):*
    - En la primera pestaña del selector de emojis ("Caras" / `smileys`), se introduce la sección `Tus Emotes` en la parte superior del listado si el usuario autenticado posee emotes en su colección personal (`creator_id === user.id`).
    - Cada emote se renderiza con su imagen `object-contain`, tooltip descriptivo y `aria-label` en formato `:${emote.name}:`. Al hacer clic, inserta directamente el token `:${emote.name}: ` en el cursor del compositor o chat.
    - Componentes desacoplados en `< 100` LOC con cobertura total de pruebas unitarias y de integración.

- **Hito 63: Diagnóstico de Accesibilidad de Red (ERR_CONNECTION_TIMED_OUT), Optimización de Dominio Apex vs CDN Anycast y Blueprint de Render (`render.yaml`):**
  - *Diagnóstico y Causa Raíz de `ERR_CONNECTION_TIMED_OUT`:*
    - Se aisló la causa raíz del timeout intermitente en `oomfy.online`: el dominio en Namecheap BasicDNS (`dns1.registrar-servers.com`, `dns2.registrar-servers.com`) apuntaba la raíz `@` mediante un registro estático `A` a la IP `216.24.57.1` (balanceador estático legado de Render en EE.UU.), provocando cuelgues de handshake TCP SYN en múltiples ISPs y operadores móviles que sufren de cuellos de botella de enrutamiento o IPv6/CGNAT hacia esa IP única, mientras que `www.oomfy.online` (`oomfy.onrender.com`) resuelve por Anycast de Cloudflare (`216.24.57.16` / `216.24.57.18`).
  - *Resolución de Dominio en DNS (Namecheap ALIAS o Cloudflare CNAME Flattening):*
    - Se establece la configuración recomendada por la documentación oficial de Render y Namecheap: reemplazar el `A Record` hacia `216.24.57.1` por un `ALIAS Record` en el host `@` apuntando a `oomfy.onrender.com` (o migrar a Cloudflare con CNAME flattening), permitiendo que la raíz resuelva dinámicamente a la red de borde global Anycast de Cloudflare en cientos de PoPs con baja latencia y sin timeout.
  - *Infraestructura como Código y Cabeceras en Render (`render.yaml`, `security.ts`, `_headers`, `Environment.ts`, `apiBase.ts`):*
    - Dado que Render Static Site no interpreta archivos `_headers` ni `_redirects` en repositorios, se introduce `render.yaml` declarando el servicio estático `oomfy-web` con su `staticPublishPath: ./apps/web/dist`, cabeceras de seguridad estrictas (`Strict-Transport-Security` con preload, `Content-Security-Policy`, etc.), directivas de caché para `index.html` / `sw.js` (`no-cache`) y `/assets/*` (`immutable`), así como la regla de rewrite `/*` -> `/index.html`.
    - Se amplía `connectSrc` en `CSP_DIRECTIVES` y `_headers`, y `ALLOWED_ORIGINS` en `Environment.ts` y `resolveApiBaseUrl` en `apiBase.ts` para autorizar orígenes `*.onrender.com`.

- **Hito 64: Corrección de Alineación Geométrica y Continuidad de Líneas Conectoras en Hilos y Respuestas:**
  - *Diagnóstico y Causa Raíz de Líneas Desfasadas / Torcidas en Mobile (`SubthreadPreviewItem.tsx`):*
    - En pantallas pequeñas (`< sm`), `SubthreadPreviewItem` definía la columna de avatar como `w-10 sm:w-12` (40px) y el contenedor con `gap-2.5 sm:gap-3`, mientras que `PublicationCard` y los bloques de expansión (`AuthorThreadPreview`, `ReplyThreadGroup`) empleaban un ancho fijo de 48px (`w-12`) con avatar centrado.
    - Esta discrepancia provocaba que en mobile la línea conectora estuviese centrada a $x = 31\text{px}$ en los subhilos en lugar de $x = 35\text{px}$ en la publicación padre y en el bloque inferior, produciendo un quiebre/desvío visible de 4px hacia la izquierda ("se tuercen").
    - Se estandarizó la columna de avatar en `SubthreadPreviewItem` a `w-12` fijo y el espaciado horizontal a `gap-3` en todos los breakpoints, garantizando una alineación matemática perfecta y vertical sin desviación alguna.
  - *Diagnóstico y Causa Raíz de Líneas Cortadas / Interrumpidas (`PublicationCard.tsx`, `AuthorThreadPreview.tsx`, `ReplyThreadGroup.tsx`, `ThreadAncestorCard.tsx`, `ThreadAncestorsList.tsx`):*
    - *Desfase Desktop en Publicación Padre (`PublicationCard.tsx`):* La clase responsive `sm:p-4` anulaba la reducción de padding inferior `pb-2`, dejando un padding de 16px en desktop frente al margen negativo `-mb-2` (8px), lo que causaba un hueco vacío de 8px en la parte inferior de la tarjeta antes del siguiente elemento. Se aplicó `pb-2 sm:pb-2` al mostrar hilo (`showLine`), asegurando que la línea llegue exactamente a ras del límite inferior tanto en mobile como en desktop.
    - *Hueco en Bloques de Carga Discontinua (`AuthorThreadPreview.tsx`, `ReplyThreadGroup.tsx`):* El contenedor de "Y X respuestas más..." / "Mostrar más respuestas" añadía `pt-1` (4px de padding superior) sin margen negativo en la línea discontinua, generando un corte visual de 4px con el extremo inferior del último subhilo. Se incorporó `-mt-1` (y altura proporcional `h-7`) en la línea discontinua `border-brand-500/60`, conectando de forma continua e ininterrumpida.
    - *Conectividad Continua en Ancestros (`ThreadAncestorCard.tsx`, `ThreadAncestorsList.tsx`):* Se dotó a `ThreadAncestorCard` de columna uniforme `w-12`, conector superior continuo `{showTopLine && <div ... className="... -mt-3 sm:-mt-4 mb-1" />}` para el segundo y subsiguientes ancestros, y márgenes negativos responsivos `-mb-3 sm:-mb-4` que eliminan los cortes entre publicaciones anteriores.
  - *Verificación y Calidad de Código (`thread-line-continuity.test.tsx`):*
    - Se creó la suite de pruebas unitarias y de integración `apps/web/tests/thread-line-continuity.test.tsx` validando la columna `w-12`, el espaciado `gap-3`, la continuidad responsive y los márgenes negativos de las líneas conectoras.
    - 56 suites de prueba de `@oomfy/web` (152 tests) y 42 suites de `@oomfy/api` (142 tests) pasando al 100%, con 0 errores de compilación (`pnpm build`), estricto cumplimiento de **RNF-01** (< 100 LOC) y 0 trazas de pruebas en base de datos (**RNF-08**).

- **Hito 66: Optimización de Rendimiento en Mobile y Navegación entre Vistas (Caché en Memoria de Imágenes, Eliminación de Frame Blanco y Transición Instantánea) (Completado):**
  - *Diagnóstico y Causa Raíz de Parpadeo / Desaparición de Imágenes al Cambiar de Vista:*
    - *Descodificación Asíncrona y Carga Diferida Inadecuada (`PixelAvatar.tsx`, `MediaGrid.tsx`):* `PixelAvatar` utilizaba incondicionalmente `loading="lazy"` y `decoding="async"`. Al cambiar de vista en una SPA, los componentes se desmontaban y volvían a montar. Con `loading="lazy"` el motor de renderizado retrasa la inicialización del recurso hasta calcular la intersección con el viewport, y con `decoding="async"` el navegador pinta deliberadamente un frame transparente / en blanco mientras decodifica los píxeles en un hilo secundario, provocando que los avatares e imágenes ya descargados desaparezcan por un instante y vuelvan a mostrarse como si se recargaran.
    - *Rechazo de Imágenes Opacas en Service Worker (`sw.js`):* El filtro `isCacheableImage` exigía `res.ok && (res.type === 'basic' || res.type === 'cors')`. En producción, avatares y multimedia alojados en CDNs o servidores externos (e.g. imgbb) y respuestas tras redirección 302 sin cabeceras CORS generan respuestas de tipo `opaque` (`status: 0`, `ok: false`). Por ello, el Service Worker rechazaba almacenar las imágenes externas en `IMAGE_CACHE`, forzando al navegador a renegociar las peticiones en la red cada vez que se abría una vista.
    - *Expiración Breve de Redirecciones de Avatar (`ProfileController.ts`):* Las rutas `/members/:username/icon` y `/members/:username/banner` enviaban `Cache-Control: public, max-age=300`. Se elevó a `public, max-age=86400, stale-while-revalidate=604800` (24 horas en caché y 7 días de revalidación en segundo plano).
  - *Implementación de Memoria Caché de Imágenes y Renderizado Síncrono (`ImageMemoryCache.ts`, `PixelAvatar.tsx`, `MediaGrid.tsx`, `ProfileInfo.tsx`):*
    - Se creó el singleton `ImageMemoryCache` en `apps/web/src/utils/imageCache.ts` con control de URLs ya visualizadas en la sesión (`loadedUrls`), precarga asíncrona (`preload`) y desalojo automático LRU de hasta 500 entradas.
    - Si una imagen ya existe en `ImageMemoryCache`, `PixelAvatar` y `MediaGrid` aplican automáticamente `loading="eager"` y `decoding="sync"`, logrando que el navegador pinte el bitmap en memoria de forma instantánea en el primer cuadro de pintado sin ningún parpadeo ni frame blanco.
    - En `sw.js` se admiten explícitamente respuestas de tipo `opaque` para peticiones con destino de imagen, garantizando que el Service Worker almacene y sirva las imágenes de terceros inmediatamente desde el caché local offline/online.
    - En `RoutePrefetchService.ts`, al precargar publicaciones o perfiles, se calientan automáticamente los avatares en la memoria del navegador mediante `ImageMemoryCache.preload()`.
  - *Optimización de Velocidad y Supresión de Retrasos en Mobile (`MobileBottomNav.tsx`, `useRouteScroll.ts`):*
    - *Eliminación del Delay de 300ms y Feedback Háptico:* Se aplicó `touch-manipulation` a la barra de navegación móvil (`MobileBottomNav.tsx`), suprimiendo el retraso de 300ms impuesto por los navegadores móviles para detección de doble toque. Se añadieron estilos activos táctiles (`active:scale-90 active:opacity-75 transition-all duration-75`) para respuesta inmediata al toque.
    - *Disparo de Precarga en `pointerdown`:* Se añadió el manejador unificado `onPointerDown` para comenzar la precarga de datos y medios en el microsegundo en que el usuario posa el dedo sobre el botón.
    - *Soporte de View Transitions:* Se incorporó `viewTransition` en los enlaces `<NavLink>` para transiciones fluidas nativas entre pantallas.
    - *Erradicación del Layout Thrashing en Scroll:* En `useRouteScroll.ts`, las mediciones y llamadas a `safeScrollTo` dentro del `ResizeObserver` se envolvieron en `requestAnimationFrame` coalescente (`scheduleRestore`), impidiendo que los cálculos síncronos de layout bloqueen el hilo de renderizado móvil durante el montaje de vistas.
  - *Verificación y Calidad de Código (`image-cache-and-mobile-perf.test.tsx`):*
    - Nueva suite de pruebas unitarias verificando el funcionamiento de `ImageMemoryCache`, renderizado eager/sync de avatares en caché, disparo de `onLoad`, soporte en `MediaGrid` y atributos `touch-manipulation` y `onPointerDown` en `MobileBottomNav`.
    - 58 suites de prueba de `@oomfy/web` (162 tests) y 42 suites de `@oomfy/api` (142 tests) en verde al 100%, 0 errores en `pnpm build`, estricto cumplimiento de **RNF-01** (< 100 LOC) y 0 trazas de pruebas en base de datos (**RNF-08**).

- **Hito 67: Enfoque Continuo en Entrada de Chat y Sincronización Multidispositivo de Mensajes e Indicador de Escritura en Tarjetas (Completado):**
  - *Autofoco y Prevención de Desenfoque en Entrada de Chat (`ChatInputBar.tsx`, `ChatInputBar.test.tsx`):*
    - Al enviar un mensaje, se previene la pérdida de foco del textarea en dispositivos móviles y de escritorio mediante `e.preventDefault()` en el evento `onPointerDown` del botón de envío, impidiendo que el navegador cierre o parpadee el teclado virtual táctil entre envíos consecutivos.
    - Se garantiza el re-enfoque síncrono y en `requestAnimationFrame` (`focus({ preventScroll: true })`) tras el despacho de `handleSubmit`, permitiendo escribir ráfagas de mensajes fluidamente sin necesidad de pulsar nuevamente el campo de texto.
  - *Indicador de "Usuario está escribiendo" en Tarjetas de Chat (`ChatListSidebar.tsx`, `useChatsList.ts`, `ChatsView.tsx`, `SocketHandlers.ts`):*
    - Se extendió la propagación de eventos socket `user-typing` y `user-stop-typing` en el backend para emitir a las salas `user:${p}` de los participantes además de la sala específica del chat.
    - En `useChatsList.ts`, se gestiona el estado dinámico `typingChats` por ID de conversación, activando un temporizador de auto-limpieza de 4 segundos que se renueva mientras el remitente continúe digitando y se desactiva de inmediato ante `user-stop-typing` o recepción de un nuevo mensaje.
    - En `ChatListSidebar.tsx`, si el interlocutor de una conversación está escribiendo, la tarjeta del chat sustituye temporalmente el extracto del último mensaje por un aviso pulsante `"{username} está escribiendo..."` con viñeta verde esmeralda y tipografía de marca.
  - *Sincronización Multidispositivo y Ordenamiento Cronológico Concurrente (`useChatMessages.ts`, `MessageService.ts`, `SocketGateway.ts`, `socket-chat-typing-sync.test.ts`):*
    - Cobertura de recepción simultánea: `useChatMessages.ts` escucha concurrentemente tanto `new-message` (sala del chat) como `new_chat_message` (sala del usuario). Si un usuario tiene abierta la misma conversación en dos dispositivos distintos (o dos chats distintos en paralelo), los mensajes entrantes y enviados se replican instantáneamente en todos los clientes conectados.
    - Ordenamiento temporal estricto: Todo mensaje entrante por socket se inserta y ordena determinísticamente por marca de tiempo (`created_at`) tras deduplicación de IDs, garantizando que el historial de mensajes mantenga un orden cronológico idéntico en todos los dispositivos independientemente de la latencia de red.
    - Eliminación de mensajes multidispositivo: `SocketGateway.broadcastDeleteMessage` propaga el evento `delete-message` tanto a la sala de chat como a las salas de usuario de los participantes, erradicando el mensaje en tiempo real de todos los dispositivos abiertos.
  - *Verificación y Calidad de Código (`chat-typing-and-multidevice-sync.test.tsx`, `socket-chat-typing-sync.test.ts`):*
    - Nuevas suites de pruebas verificando el indicador de escritura en tarjetas de chat, ciclo de eventos socket, ordenamiento cronológico concurrente multidispositivo y persistencia del foco en el input al enviar.
    - 59 suites de prueba de `@oomfy/web` (166 tests) y 43 suites de `@oomfy/api` (145 tests) en verde al 100%, 0 errores en `pnpm build`, estricto cumplimiento de **RNF-01** (< 100 LOC) y 0 trazas de pruebas en base de datos (**RNF-08**).

- **Hito 68: Robustecimiento Integral de Web Push, Persistencia VAPID, Recuperación Automática de Expiración en iOS/Android y Avatares Dinámicos en Notificaciones (Completado):**
  - *Persistencia Determinista de Claves VAPID (`Environment.ts`, `WebPushClient.ts`, `.env`):*
    - Erradicación de la rotación volátil de claves VAPID en reinicios del servidor. Se definieron claves estáticas y permanentes en `.env` y en `Environment.ts`, asegurando que `WebPushClient` firme siempre con el mismo par criptográfico y nunca descalifique suscripciones activas ante redeploys o reinicios de contenedores.
  - *Compatibilidad y Encabezados APNs para iOS Safari (`WebPushClient.ts`, `WebPushService.ts`):*
    - Se incorporaron cabeceras obligatorias de Apple Push Notification service (`apns-push-type: 'alert'`, `apns-priority: '10'`) junto con un `TTL: 86400` y `urgency: 'high'` en `webpush.sendNotification`, garantizando que iOS Safari (PWA / Home Screen) y Android procesen la entrega como notificación de alerta inmediata.
    - Se amplió la detección de suscripciones caducadas: códigos HTTP 400 (ExpiredProviderToken), 403 (InvalidSubscription/BadDeviceToken), 404 y 410 (Gone) marcan de inmediato la suscripción como `expired` en la base de datos para habilitar la renovación automática limpia.
  - *Auto-Renovación Transparente y Diagnóstico en Cliente (`PushNotificationService.ts`, `PushReconnectBanner.tsx`, `sw.js`):*
    - En `PushNotificationService`, `syncSubscription()` y `checkSubscriptionHealth()` verifican si el token de APNs/FCM expiró o fue marcado `expired` en el backend; de ser así, ejecutan automáticamente `renewSubscription()` en segundo plano sin molestar al usuario con banners innecesarios si los permisos siguen concedidos (`permission === 'granted'`).
    - En caso de intentar suscribirse en iOS desde el navegador sin PWA instalada, se informa claramente al usuario cómo agregar la aplicación a la pantalla de inicio desde el menú Compartir.
  - *Resolución Dinámica de Avatares e Iconos por Notificación (`NotificationDispatcher.ts`, `MessageService.ts`, `AdminPushController.ts`, `sw.js`):*
    - Cada tipo de notificación (me gusta, respuesta, cita, follow, mención, mensaje de chat o broadcast) resuelve dinámicamente el avatar del usuario causante (`ProfileMediaService.getUserIcon`), pasando la URL completa como `icon` y agrupando con `tag`. Si el usuario no tiene avatar personalizado o la solicitud es del sistema, se utiliza de forma segura el logo oficial de la app (`/assets/oomfy-logo-black-bg.png`).
    - En `sw.js`, la función `resolveNotificationIcon` normaliza URLs relativas `/members/.../icon` prefijando la URL base de la API, y en `notificationclick` se enfoca y navega la ventana existente si ya está abierta.
  - *Verificación y Calidad de Código (`web-push-ios-and-icons.test.ts`, `push-service-ios-renewal.test.ts`):*
    - Nuevas suites de pruebas unitarias y de integración que verifican la inclusión de cabeceras APNs, el marcado de expiración en 400/403/404/410, la auto-renovación silenciosa en cliente y el ruteo de iconos dinámicos.
    - 60 suites de prueba en `@oomfy/web` (170 tests) y 44 suites en `@oomfy/api` (149 tests) pasando al 100%, con estricto cumplimiento de **RNF-01** (< 100 LOC) y 0 trazas de prueba en base de datos (**RNF-08**).

- **Hito 71: Resolución Robusta de Foto de Perfil en Push Notifications y Fallback Determinista a Logo de la App (Completado):**
  - *Extracción de `NotificationIconHelper` y Resolución Directa de Avatar (`NotificationIconHelper.ts`, `NotificationDispatcher.ts`, `MessageService.ts`):*
    - Se creó `NotificationIconHelper` con responsabilidad única (SRP) para resolver de forma segura la URL directa de imagen del usuario que provocó la notificación (`resolveSenderIcon`).
    - Si el usuario cuenta con foto de perfil (`https://...` o `data:`), se utiliza de forma directa evitando redirecciones virtuales intermedias (`/members/.../icon`) que provocaban fallos de carga o caídas al logo por defecto en clientes móviles y navegadores.
    - Si el usuario no tiene avatar personalizado o la foto no está disponible por cualquier motivo, se utiliza de manera determinista el logo oficial de la app (`/assets/oomfy-logo-black-bg.png`).
    - Para notificaciones del sistema o que no involucran usuarios (como emisiones globales de administración), se utiliza el logo oficial de la app.
  - *Fallback Híbrido PostgreSQL/MongoDB en Media de Perfil (`ProfileMediaService.ts`, `MongoMemberRepository.ts`):*
    - `ProfileMediaService.getUserIcon` y `getUserBanner` ahora admiten búsqueda polimórfica por nombre de usuario o ID y cuentan con consulta secundaria en PostgreSQL (`icon` / `banner`), sincronizando automáticamente con MongoDB si la colección no tenía la URL persistida o si contenía rutas relativas virtuales.
  - *Sanitización en Borde en WebPush y Service Worker (`WebPushClient.ts`, `sw.js`):*
    - En `WebPushClient.formatPayload`, se valida en el límite que el icono sea una URL externa válida o un asset estático seguro (`/assets/...`), degradando a `/assets/oomfy-logo-black-bg.png` ante rutas virtuales o valores nulos.
    - En `sw.js`, `resolveNotificationIcon` normaliza los iconos preservando la URL directa de la foto de perfil del usuario causante y asegurando fallback robusto.
  - *Verificación y Calidad de Código (`notification-icon-helper.test.ts`, `web-push-ios-and-icons.test.ts`, `service-worker-push-icons.test.ts`):*
    - Nuevas pruebas unitarias en backend y frontend verificando la resolución de avatar, fallback al logo de la app ante ausencia de avatar y notificaciones sin usuario.
    - 61 suites en `@oomfy/web` (176 tests) y 47 suites en `@oomfy/api` (158 tests) en verde al 100%, con estricto cumplimiento de **RNF-01** (< 100 LOC) y **RNF-08**.

- **Hito 72: Encuestas, Guardados con Carpetas, Temas Personalizados, Pestaña Multimedia, Embeds Ampliados y Menú Móvil Unificado (Completado):**
  - Encuestas integradas (`poll_votes`, resultados tras voto/expiración), carpetas privadas de guardados con drag & drop (`BookmarksView`), editor de temas personalizados (`ThemeSettingsSection`), advertencias multimedia (`spoiler`/`nsfw`) y pestaña `Multimedia` en perfiles, pronombres, notificaciones agrupadas, menú lateral móvil unificado (`MobileSideDrawer`) con navegación persistente (`PersistentViewHost`), embeds de Wikipedia, AniList/MyAnimeList y embeds en chats.
- **Hito 73: Timeline "Para ti" (Fase 1 + Fase 2 con Upstash Redis) y Scroll Infinito Continuo (Completado):**
  - Patrón `TimelineStrategy` con orden `Para ti | Global | Siguiendo` por defecto, catálogo e onboarding de temas (`/topics`), clasificación automática (`PublicationTopicClassifier`), afinidades dinámicas en MongoDB (`user_topic_affinity`, `user_author_affinity`), caché REST Upstash Redis (`UpstashForYouCacheAdapter`), tracking en lotes de lecturas (`POST /timeline/views`) y paginación infinita continua con reciclaje elegante (`ForYouBackfillHelper`).
- **Hito 74: Restricciones Estrictas para Invitados, Registro por Invitación (`/invites`), y Badges Estilo Discord (Completado):**
  - Bloqueo en API y web para invitados en feeds globales/personales, búsqueda, hilos e interacciones; acceso de login/registro directo en `/` (`GuestHomeAuthView`) y previsualización acotada en perfiles (máx. 5 posts básicos) y detalle de publicación sin respuestas (`GuestSignupPromptCard`).
  - Sistema de códigos de invitación configurable (`invite_only_signups`, `allow_member_invites`, `member_invite_cooldown_hours`), reclamo atómico en registro, gestión en `/admin` y vista dedicada `/invites` (`InvitesView`) en `Navbar` y `MobileSideDrawer`.
  - Badges estilo Discord (`Administrador`, `Moderador`, `Miembro`, `BETA TESTER`, `DE LOS PRIMEROS`) con tooltips accesibles (`popover="hint"`, `interestfor`, CSS Anchor Positioning), asignación administrativa y sincronización cross-collection.
- **Hito 75: Persistencia Canónica BSON UUID, Idempotencia de Migraciones MongoDB y Consistencia de Sincronización (Completado):**
  - Alineación estricta de todos los mappers y repositorios de MongoDB (`PublicationMapper` con recursión en `target_publication` y `Date`, `MongoMemberMapper`, `MongoMemberRepository`, `MongoFollowRepository`, `MongoChatRepository`, `MongoMessageRepository`, `MongoNotificationRepository`, `MongoBookmarkRepository`, `MongoEmoteRepository`, `MongoPollVoteRepository` y `ForYouMigrationService`) con `UuidFieldConverter`: `_id` y toda referencia UUID como BSON `UUID`, claves literales `id` como `string`.
  - Expansión de `UuidMigrationService` a las 18 colecciones con protección ante colisión de `_id`, corrección de sincronización de `username` sobre `reports`/`emotes`/`invite_codes` en `ChatAndAuxSyncRepository` y cobertura de regresión en `apps/api/tests/mongo-uuid-persistence-idempotency.test.ts`.
  - Verificación integral: `pnpm build` en verde, `4/4` archivos (`19/19` tests) en `@oomfy/shared` y `70/70` archivos (`239/239` tests) en `@oomfy/api` pasando al 100%.
- **Hito 76: Separación Estricta PostgreSQL (ACID Crítico) vs. MongoDB (Perfiles No Críticos y Alta Lectura) (Completado):**
  - *Adelgazamiento de PostgreSQL y Blindaje `SERIALIZABLE`:* `members` conserva únicamente `id`, `username` (`@` con índice único case-insensitive `uq_members_username_lower`), `email` (`uq_members_email_lower`, jamás replicado en MongoDB), `password`, `role`, `status`, `terms_accepted`, `terms_accepted_at`, `invited_by_id`, `invite_code_used`, `created_at` y `updated_at`. Se incorpora `PostgresPool.withTransaction(..., 'SERIALIZABLE')` para `SettingsService.updateUsername`, `EmailChangeService.confirmEmailChange`, `SignupService` y `AdminUserUpdateService`.
  - *Migración de `invite_codes` a PostgreSQL (`PostgresInviteCodeRepository`):* Tabla ACID con `FOR UPDATE` y FK a `members`, unificando reclamo de código, creación de usuario y token de verificación en una única transacción `SERIALIZABLE`.
  - *MongoDB como Fuente Canónica de Perfiles Decorativos y Medios (`MongoMemberRepository`, `MongoMemberMediaRepository`, `ProfileService`, `ProfileMediaService`, `AdminUserService`):* `name`, `bio`, `pronouns`, `location`, `link`, `badges`, `icon`/`banner` (incluyendo `delete_url`/`imgbb_id` ocultos en salidas públicas), `pinned_publication_id` y `show_online_status` pasan a residir exclusivamente en MongoDB (`0` consultas a PostgreSQL al editar o leer perfiles/medios/badges o al abrir chats y resolver autores).
  - *Migración Segura Expand → Backfill → Contract (`009`, `010`, `down/`, `DataSplitMigrationService`, `PgToMongoMemberMigrator`, `PgToMongoChatMigrator`, `MongoToPgInviteMigrator`):* Backfill cross-database idempotente de perfiles, medios y chats/mensajes heredados antes de eliminar columnas decorativas (`name`, `bio`, `pronouns`, `location`, `link`, `badges`), tablas `icon`/`banner`, tablas legadas (`chat`, `participant`, `message`) y vista `oomfy`, con scripts reversibles en `migrations/down/`.
- **Hito 77: Eliminación Completa de "Miembros en línea" y Visibilidad de Estado (Completado):**
  - *Contratos y Backend (`@oomfy/shared`, `@oomfy/api`):* Se eliminan `show_online_status` de `User`/`PublicUser` y `UpdateOnlineStatusSchema`; se retiran los endpoints `GET /aux/online-members`, `PUT/PATCH /settings/online-status`, los métodos asociados en `AuxController`, `SettingsController`, `SettingsService`, `MongoMemberRepository`, `MongoMemberMapper`, `AccountLifecycleService`, y el tracking/broadcast de `userSockets`, `invisibleUsers` y `online-members-updated` en `SocketGateway` y `SocketHandlers` (conservando intactos chats, notificaciones y supresión de push vía `socketPresence`).
  - *Frontend (`@oomfy/web`):* Se elimina `OnlineStatusSettingsSection.tsx`, su inclusión en `AccountSettingsTab`, el banner "Miembros en línea" en `AsideUsersCard`, la consulta/suscripción en `Aside` y las referencias en `privacyContent.ts`.
  - *Migración y Limpieza (`PlatformMigrationService`):* Migración versionada `006_unset_member_show_online_status` en MongoDB para remover `show_online_status` de los documentos existentes.
- **Hito 78: Almacenamiento Híbrido de Imágenes (Cloudinary → ImgBB) y Panel Admin `Medios` (Completado):**
  - *Ingesta Primaria en Cloudinary con Fallback Automático (`CloudinaryStorageAdapter`, `ImgBBStorageAdapter`, `MediaStorageService`):* Todas las subidas nuevas en las 4 superficies (`publication_image`, `member_icon`, `member_banner`, `chat_media`, `emote`) se dirigen primero a Cloudinary mediante API REST firmada con SHA-1 (`crypto` + `fetch`, sin SDK externo y sin transformaciones on-the-fly) en paralelo (`Promise.all`), con fallback transparente a ImgBB ante fallos o ausencia de credenciales. Los secretos e IDs internos (`cloudinary_public_id`, `delete_url`, `imgbb_id`, `media_meta`) jamás se exponen en APIs públicas o exports.
  - *Cola Persistente y Worker Diferido en 2 Fases (`MongoMediaMigrationRepository`, `MediaReferenceRewriter`, `MediaMigrationWorker`):* Cada imagen subida a Cloudinary se encola en MongoDB (`media_migration_jobs`) tras persistir su entidad. Un worker de baja cadencia (`1` imagen cada `30s`, antigüedad mínima `5m`, lease lock atómico de `120s`, circuit breaker de `5m` ante timeouts/429/5xx y backoff exponencial de hasta `8` intentos) transfiere vía `ImgBBStorageAdapter.uploadFromUrl` (con fallback a descarga segura desde `res.cloudinary.com`), reescribe atómicamente todas las copias activas/denormalizadas en MongoDB (incluyendo `target_publication`, `quoted_publication`, `notifications`, `ProfileMediaService`/`UserSyncService`, `messages` y `emotes` importados, sin sobrescribir avatares/banners ya reemplazados) y aplica un periodo de gracia de `24h` antes de ejecutar `CloudinaryStorageAdapter.destroy`. La eliminación manual de publicaciones, mensajes, emotes o cuentas destruye de inmediato los recursos asociados y cancela jobs pendientes.
  - *Observabilidad y Control Administrativo (`AdminMediaMigrationService`, `AdminMediaController`, `AdminMediaTab`):* Endpoints protegidos bajo `/admin/media-migration/*` (`GET /stats`, `GET /jobs`, `POST /retry-failed`, `POST /jobs/:id/retry`, `POST /run-now`) y pestaña `Medios` en `/admin` para monitorear proveedores, worker/circuit breaker, megabytes activos/liberados en Cloudinary, desglose por superficie, errores de cola, reintentos y ejecución manual.
- **Hito 79: Creación de Hilos de Publicaciones en un Solo Paso (Compositor de Hilos + `POST /publications/threads`) (Completado):**
  - *Contratos Compartidos y Validación (`@oomfy/shared`):* Límites `THREAD_POSTS_MIN` (2), `THREAD_POSTS_MAX` (25) y `THREAD_MAX_TOTAL_IMAGES` (40); tipo `CreateThreadResponse`; y esquemas Zod `ThreadPostItemSchema`, `CreateThreadSchema`, `CreateThreadFormSchema` y `CreateThreadAdminFormSchema`.
  - *Endpoint Dedicado e Idempotencia (`PublicationThreadController`, `CreateThreadService`, `ThreadPublicationBuilder`, `ThreadMediaEmbedBatcher`, `ThreadNotificationHelper`, `MongoPublicationRepository.createMany`, `MongoIdempotencyRepository`):* Endpoint `POST /publications/threads` (JSON y multipart `images_0..images_24`) con validación fail-fast previa a subidas, resolución en lote con concurrencia acotada, inserción atómica única (`insertMany`), conteo único en `publication_count`, prevención de duplicados mediante `Idempotency-Key` (índice único + TTL 24h en `idempotency_keys`), limpieza compensatoria ante fallos y notificaciones deduplicadas.
  - *Compositor de Hilos en Frontend (`PublicationCreator`, `ThreadDraftItemRow`, `ThreadComposerFooter`, `CreatePostModal`, `useThreadDrafts`, `useActiveDraftMedia`, `optimisticThreadHelpers`):* Botón `+` (`Añadir al hilo`) estilo Twitter/X para encadenar borradores con conector vertical continuo `w-12`, foco automático, pasos `1/N`, eliminación individual, pie sticky `Hilo · N/25`, envío único con `Idempotency-Key` y preservación del borrador ante errores de red.
- **Hito 80: Migración Integral del Sistema de Chats y Mensajes a Apache Cassandra (DataStax Astra DB via `@datastax/astra-db-ts`) (Completado):**
  - *Conexión y Modelado Orientado a Consultas (`Environment`, `CassandraDatabase`, `CassandraSchemas`, `CassandraMigrationRunner`):* Integración de `@datastax/astra-db-ts` (`^2.3.0`) contra DataStax Astra DB (`CASSANDRA_ENDPOINT`, `CASSANDRA_TOKEN`, `CASSANDRA_CLIENT_ID`, `CASSANDRA_SECRET`, `CASSANDRA_KEYSPACE=default_keyspace`) con timeouts acotados y 8 tablas CQL nativas sin índices secundarios globales ni escaneos completos (`chats`, `private_chat_pairs`, `user_chats`, `messages_by_chat`, `message_lookup`, `unread_messages_by_user`, `messages_by_sender`, `messages_by_quoted_publication`).
  - *Repositorios Especializados (`ChatRepositoryTypes`, `CassandraChatHelper`, `CassandraChatMapper`, `CassandraChatRepository`, `CassandraChatMaintenanceRepository`, `CassandraUnreadRepository`, `CassandraMessageRepository`, `CassandraMessageMaintenanceRepository`, `CassandraMessageMediaRewriter`):* Lookup O(1) de chats 1-a-1 con UUID v5 determinista anti-carreras (`private_chat_pairs`), clave de clustering compuesta `epochMs#messageId DESC` para paginación `olderId` y sincronización `listChatMessagesSince` sin colisiones en el mismo milisegundo, tracking atómico de no leídos en `unread_messages_by_user`, redacción estricta de `media_meta_json` en todas las proyecciones públicas y de exportación, y eliminación de `MongoChatRepository` / `MongoMessageRepository`.
  - *Corte Completo y Migración Idempotente (`MongoToCassandraChatMigrator`, `migrate-chats-to-cassandra.ts`, `ChatService`, `MessageService`, `SocketHandlers`, `SocketLifecycleHandlers`, `ReportService`, `AccountLifecycleService`, `MediaReferenceRewriter`, `UserSyncService`, `ChatAndAuxSyncRepository`):* Backfill idempotente de los chats (`5/5`) y mensajes (`7/7`) existentes desde MongoDB con verificación de paridad `matched: true` (conservando colecciones heredadas en MongoDB para rollback seguro), y actualización de todos los consumidores en tiempo real, reportes, reescritura Cloudinary→ImgBB, sincronización de perfil y portabilidad/eliminación GDPR.
  - *Calidad y Pruebas (`cassandra-chat-system.test.ts` + 12 suites actualizadas):* Limpieza verificada bajo **RNF-08** en las 8 tablas Cassandra, cumplimiento de modularidad **RNF-01** (`<= ~100 LOC`), `pnpm build`, `pnpm test` y `pnpm audit --prod` verificados sin regresiones.
- **Hito 81: Navegación Vertical en Configuración, Privacidad de Chats Privados y Sistema Beta de Sonidos/Zumbidos (Completado):**
  - *Navegación Vertical en Configuración (`SettingsView`, `SettingsMenuList`, `settingsSections`, `Header`):* Sustitución de la barra horizontal de tabs por una lista vertical a pantalla completa en escritorio y móvil que navega hacia subvistas dedicadas con enlaces `<Link>` reales, manejo de foco con `preventScroll: true`, título dinámico y botón **Volver** seguro para deep-links.
  - *Privacidad de Mensajería Directa (`ChatPrivacyService`, `PUT /settings/chat-privacy`, `ChatsPrivacySettingsTab`, `ChatService`, `MessageService`, `ProfileService`):* Configuración por usuario (`everyone` / `following` / `none`) aplicada por igual a todos los roles en creación de chats nuevos y envío de mensajes en conversaciones nuevas o existentes (HTTP, Socket y compartir publicación), manteniendo legible el historial previo.
  - *Sonidos Beta y Zumbidos (`SoundEngine`, `soundStore`, `SoundsSettingsTab`, `ChatNudgeService`, `POST /chats/:id/nudge`, `useRealtimeSync`, `ChatThreadPane`):* Función 100% opcional desactivada por defecto (`enabled: false`, persistida por dispositivo) con síntesis retro vía Web Audio API, alerta al recibir mensajes cuando el usuario no está viendo esa bandeja, y envío/recepción de zumbidos con cooldown de 15s y vibración visual respetando `prefers-reduced-motion`.
- **Hito 82: Sonidos Activados por Defecto en Segundo Plano y Presencia/Avisos de Conexión de Seguidos (Completado):**
  - *Sonidos por Defecto e Interacción Sutil (`SoundEngine`, `soundStore`, `uiSoundFeedback`, `SettingsSwitchRow`, `SoundsSettingsTab`):* Activación por defecto (`enabled: true`) junto con síntesis discreta para selección de opciones, hover con mouse, tipeo en campos de texto y alertas de conexión; delegación pasiva sin re-renders y control individual + interruptor global.
  - *Presencia en Tiempo Real y Alertas a Seguidores (`PresenceService`, `GET /follows/online`, `PUT /settings/presence`, `SocketHandlers`, `SocketLifecycleHandlers`, `OnlineFollowingBanner`, `PresenceToastStack`, `PresenceSettingsSection`):* Notificación automática a seguidores conectados al ingresar o regresar tras ausencia prolongada (`>= 10 min`) con timbre configurable y toast accesible (`popover="manual"` + región viva), banner en la barra lateral derecha (`Aside`) de escritorio que almacena el pool completo en memoria y muestra hasta 6 usuarios seguidos priorizados por orden de conexión con reemplazo automático al desconectarse y rotación periódica, y opción en `Chats y privacidad` para desactivar el aviso propio (`notify_followers_on_connect`).
- **Hito 83: Arquitectura Dual de Chats (Escritorio / Mobile) en MVC y Corrección Integral de Teclado Virtual y Barra Inferior (Completado):**
  - *Separación de Interfaces MVC por Dispositivo (`ChatsView`, `useChatsController`, `useChatThreadPool`, `DesktopChatsView`, `MobileChatsView`, `MobileChatInbox`, `MobileChatRoom`, `MobileChatHeader`, `MobileChatMessages`, `MobileChatComposer`):* `ChatsView` actúa como despachador responsivo (`useMediaQuery('(max-width: 767px)', false)`) entre la interfaz dividida de escritorio (`DesktopChatsView`) y la interfaz reconstruida para móviles (`MobileChatsView`), consumiendo ambas el controlador común `useChatsController` y los modelos reactivos compartidos (`chatIdentityMap`, `userIdentityMap`, `useChatsList`, `useChatMessages`, `useChatScroll`) con eventos Socket.IO idénticos.
  - *Adaptación Dinámica al Teclado Virtual en iOS y Android (`index.html`, `useMobileChatViewport`, `useVirtualKeyboard`, `virtualKeyboardHelpers`, `useChatScroll`, `ComposerAutocompleteMenu`):* Cambio de `interactive-widget=overlays-content` a `interactive-widget=resizes-content` en `index.html`; nuevo hook `useMobileChatViewport` que ajusta `top`/`height` de `MobileChatRoom` según `window.visualViewport` (`resizes-visual` en iOS y `resizes-content` en Android), cierra automáticamente el menú de adjuntos al enfocar el textarea, restablece el viewport y `window.scrollY` al perder el foco o descartar el teclado con el botón atrás, y añade `ResizeObserver` en `useChatScroll` (`syncViewportResize`) para mantener los mensajes visibles sobre el compositor cuando cambia la altura del contenedor.
  - *Erradicación del Estiramiento de `MobileBottomNav` (`uiStore`, `MobileBottomNav`, `index.css`, `mobileViewportReset`, `useChatsController`, `useMobileChatViewport`):* Se incorpora `isMobileChatRoomOpen` en `uiStore` para desmontar `MobileBottomNav` mientras el usuario permanece dentro de una sala de chat móvil y remontarla limpiamente al regresar a la bandeja de entrada o navegar directo a otra vista; se retira `transform: translate3d(0, 0, 0)` de `.mobile-bottom-nav` y se añade `mobileViewportReset` (`blurActiveEditable`, `snapMobileBottomNav`, `scheduleMobileBottomNavRecovery`) con reflow dirigido al salir de la bandeja o cerrar el teclado virtual (`120ms`/`300ms`/`550ms` + eventos `visualViewport`).
  - *Recuperación Específica para iOS Standalone PWA (`iosStandaloneViewport`, `AppLayout`, `index.css`, `MobileChatRoom`, `MobileChatHeader`, `MobileBottomNav`, `useVirtualKeyboard`):* Reemplazo de `100dvh` por `100vh` en `@media (display-mode: standalone), (display-mode: fullscreen)` para `.app-chats-shell` y `.mobile-chat-room`, dimensionamiento continuo con `visualViewport` en modo standalone incluso sin foco activo, bloqueo selectivo de `touchmove` fuera de contenedores desplazables en `MobileChatRoom`, desenfoque inmediato al navegar desde el avatar en `MobileChatHeader`, scroll-nudge real (`forceScrollNudge`) + reflow síncrono seguro sobre `#root` preservando `.chat-scroll-container` (`forceStandaloneWebKitReflow`) y auto-curación de `MobileBottomNav` ante barras levantadas detectadas por `isMobileNavVisuallyLifted` en eventos `resize`/`scroll`/`pageshow`.
  - *Script de Desarrollo Local y LAN Móvil (`scripts/dev-mobile.mjs`, `package.json`, `CorsPolicy`):* Nuevo comando `pnpm dev:mobile` que compila `@oomfy/shared`, levanta `@oomfy/api` (`4000`) y Vite (`--host 0.0.0.0 --port 5173`), imprime las URLs IPv4 de la red local para probar desde el celular y autoriza orígenes LAN privados en `CorsPolicy` exclusivamente fuera de producción.
  - *Verificación (`mobile-chats-interface.test.tsx`, `mobile-viewport-and-keyboard.test.tsx`, `security-exif-and-lifecycle.test.ts`):* Suites de chat/teclado móvil (`3/3` archivos, `19/19` tests), seguridad CORS (`4/4` tests) y compilación `pnpm build` en verde sin errores.
- **Hito 84: Pipeline de Validación Estricta, Imágenes WebP Responsivas, Limpieza EXIF y Conversión de GIFs a MP4 (Completado):**
  - *Contratos y Límites Compartidos (`@oomfy/shared`):* Extensión aditiva de `MediaItem` (`type: 'image' | 'gif_video'`, `variants: { thumb, feed, large, mp4, webm, poster }`, `width`, `height`, `aspectRatio`, `cloudinary_public_ids`, `delete_urls`) y constantes `MEDIA_IMAGE_MAX_BYTES` (`10 MB`), `MEDIA_GIF_MAX_BYTES` (`15 MB`), `MEDIA_THUMB_WIDTH` (`320`), `MEDIA_FEED_WIDTH` (`1080`), `MEDIA_LARGE_WIDTH` (`2048`) y `MEDIA_WEBP_QUALITY` (`81`).
  - *Validación por Magic Bytes (`MediaFileValidator`, `FileUploadGuard`, `publication.routes`):* Verificación binaria real mediante `file-type` (`jpg`/`jpeg`, `png`, `webp`, `heic`/`heif`, `gif`) ignorando extensión y `Content-Type`, con soporte HEIC/ISO-BMFF en `hasValidImageSignature` y límites diferenciados (`10 MB` imágenes / `15 MB` GIFs).
  - *Procesamiento de Imágenes y GIFs (`ImageProcessorService`, `GifVideoProcessorService`, `MediaPipelineService`):* Conversión con `sharp` a WebP (`quality: 81`), auto-rotación `.rotate()` con eliminación completa de metadatos EXIF/GPS y variantes responsivas deduplicadas sin upscaling (`withoutEnlargement: true`); conversión de GIFs animados mediante `ffmpeg-static` a MP4 H.264 (`yuv420p`, `+faststart`, `-an`) con dimensiones pares garantizadas y portada `poster.webp` en paralelo con limpieza garantizada de archivos temporales.
  - *Almacenamiento, Sanitización y Frontend (`CloudinaryStorageAdapter`, `MediaStorageService`, `PublicationMediaHelper`, `PublicationMediaSanitizer`, `DeletePublicationService`, `MediaReferenceRewriter`, `MediaGrid`, `MediaTileContent`, `mediaVariantHelpers`):* Subida de video e imagen en Cloudinary con rollback ante fallos parciales, omisión de migración ImgBB para `gif_video`, destrucción completa de variantes al eliminar publicaciones, preservación segura en `PublicationMediaSanitizer` y renderizado en `MediaGrid` con `srcSet`/`sizes`, `aspectRatio` anti-CLS y `<video autoPlay loop muted playsInline poster>` con control de pausa/reproducción.
  - *Verificación (`media-processing-pipeline.test.ts`, `PublicationMediaHelper.test.ts`, `MediaGrid.test.tsx`):* Compilación `pnpm build` en verde, `6/6` suites API (`26/26` tests) y `3/3` suites Web (`13/13` tests) pasando al 100%.
- **Hito 85: Radio Oomfy MVP (Salas de Radio Sincronizadas en Escritorio con Redis, WebSockets y YouTube IFrame API):**
  - *Contratos Compartidos y CSP (`@oomfy/shared`):* Nuevos tipos (`RadioRoomRecord`, `RadioRoomState`, `RadioRoomSummary`, `RadioTrack`, `RadioSessionSummary`, payloads Socket.IO) y esquemas Zod v4 (`CreateRadioSchema`, `AddRadioTrackSchema`, `RadioControlSchema`, `RadioSeekSchema`, `RadioChatMessageSchema`, `RadioReactionSchema`) junto con habilitación de `https://www.youtube.com` en `scriptSrc` (`CSP_DIRECTIVES` y `apps/web/public/_headers`).
  - *Estado Efímero en Redis y Persistencia Opcional (`RadioStatePort`, `UpstashRadioStateAdapter`, `InMemoryRadioStateAdapter`, `RadioStateRegistry`, `MongoRadioSummaryRepository`):* Almacenamiento en `HASH` (`radio:room:{roomId}`, TTL 2h renovable vía heartbeat), `LIST` (`radio:queue:{roomId}`), `SET` (`radio:listeners:{roomId}` con `SCARD`), `ZSET` global (`radio:active_rooms` ordenado por oyentes) y rate limiting de chat por usuario/sala (`radio:ratelimit:chat:{roomId}:{userId}`), con limpieza integral al finalizar la sala y resumen liviano opcional en MongoDB (`radio_summaries`).
  - *Servicios, Endpoints REST y WebSockets (`RadioService`, `RadioLifecycleHelper`, `RadioTrackResolver`, `YouTubePlaylistResolver`, `RadioBroadcastBus`, `RadioController`, `radio.routes`, `SocketRadioHandlers`, `SocketGateway`):* Endpoints `/api/radios` (`GET /`, `GET /:roomId`, `POST /`, `DELETE /:roomId`, `POST /:roomId/queue`, `DELETE /:roomId/queue/:itemId`, `POST /:roomId/control`) y eventos Socket.IO (`radio:create`, `radio:join`, `radio:leave`, `radio:heartbeat`, `radio:queue_add`, `radio:queue_remove`, `radio:play`, `radio:pause`, `radio:skip`, `radio:seek`, `radio:track_ended`, `radio:report_duration`, `radio:end`, `radio:chat_message`, `radio:reaction`) con validación estricta de anfitrión (`403`), importación automática de playlists públicas/no listadas de YouTube (`/playlist?list=...` y `/watch?v=...&list=PL...` vía `ytInitialData` `lockupViewModel` + `playlistVideoRenderer` y respaldo Atom XML, omitiendo videos privados/eliminados y mixes `RD`/`WL`/`LL`, con tope de 100 tracks por importación y 200 en cola), avance automático de cola, período de gracia de 4 minutos ante desconexión del host y canal `RadioBroadcastBus` preparado para Redis Pub/Sub.
  - *Reproducción en Segundo Plano, Vista Móvil y Sincronización (`RadioRuntimeHost`, `RadioRuntimeContext`, `RadioMiniBar`, `useDraggableFloatingPosition`, `RadioTrackStage`, `RadioWorkspace`, `RadioView`, `MobileSideDrawer`, `Aside`, `RadioAsideBanner`, `RadioHostControls`, `YouTubeRadioPlayer`, `RadioCreateModal`, `RadioLivePanel`, `useRadioController`, `radioStore`, `radioSyncMath`, `youtubeIframeLoader`):* Acceso **exclusivo para usuarios autenticados** (al igual que `A quién seguir` / `/aux/suggested-members` y todos los endpoints `/api/radios/*`, ocultando UI y evitando cargas para invitados) en escritorio (banner derecho en `Aside` y ruta `/radio`) y móvil (nueva opción **Radio** en `MobileSideDrawer` apuntando a `/radio` con directorio en vivo, creación, controles de anfitrión, cola y chat). `RadioRuntimeHost` monta un único motor `<YouTubeRadioPlayer headless />` persistente en `AppLayout` sin desmontar ni mover el `<iframe>` al navegar (incluyendo `/chats` en escritorio y cualquier ruta en móvil) junto con integración `MediaSession` y barra compacta flotante `<RadioMiniBar>` **arrastrable libremente por todo el viewport** mediante puntero/táctil (`touch-action: none`) o flechas de teclado en el grip (`useDraggableFloatingPosition`, con posición inicial no intrusiva arriba-derecha, reajuste automático ante redimensionado y persistencia en `localStorage`; ocultada en `/radio`, cuando `RadioAsideBanner` está visible o dentro de salas activas de chat móvil `isMobileChatRoomOpen`), botón explícito **"Sintonizar"** para cumplir autoplay, cálculo de `clockOffset = serverTime - clientTime` y corrección suave de deriva (`|actual - expected| > 2000ms`), guarda anti-bucle en los últimos `1.5s` / estado `ENDED`, barra nativa `<progress class="oomfy-radio-progress">`, modal `<dialog closedby="any">`, canción anterior (`radio:previous` + historial `radio:history:{roomId}`), bucle continuo (`radio:toggle_loop` / `isLoopEnabled`), chat efímero y reacciones flotantes.
  - *Verificación (`radio-playlist-engine.test.ts`, `youtube-playlist-resolver.test.ts`, `radio.test.ts`, `security-headers.test.ts`, `radio-sync-and-banner.test.tsx`, `MobileSideDrawer.test.tsx`):* Compilación limpia (`pnpm build`) y 100% de pruebas unitarias e integración pasando.
- **Hito 86: Menciones Acumuladas en Hilos de Respuestas y Opción "Dejar de mencionarme" (Estilo Twitter/X) (Completado):**
  - *Contratos Compartidos y Límites (`@oomfy/shared`):* Se incorporan `LIMITS.MENTIONS_PER_POST_MAX` (`10`), `LIMITS.REPLY_MENTIONS_MAX` (`50`), los tipos `ReplyMention` y `UnmentionThreadResponse`, y los campos aditivos `reply_mentions`, `unmentioned_usernames` e `is_unmentioned_in_thread` en `Publication`.
  - *Persistencia MongoDB, Índices, Decoración Batch y Ciclo de Vida (`MongoThreadUnmentionRepository`, `ThreadUnmentionDecorator`, `MongoMemberRepository.findManyByUsernames`, `PublicationMapper`, `PublicationInteractionDecorator`, `MongoMigrationRunner`, `UuidMigrationService`, `CrossCollectionSyncRepository`, `UserSyncService`, `AccountLifecycleService`):* Nueva colección `thread_unmentions` con índice único `{ root_publication_id: 1, user_id: 1 }`, mapeo BSON `UUID` canónico en `reply_mentions` y `thread_unmentions`, decoración en lote sin consultas N+1 (y con guarda `MongoDatabase.isConnected()` para pruebas unitarias aisladas), propagación en cambios de `@username`, exportación GDPR y limpieza en eliminación de cuenta.
  - *Motor de Acumulación, Exclusión Selectiva, Notificaciones Multi-Destinatario y Endpoint Unmention (`ThreadMentionAccumulatorService`, `ThreadUnmentionService`, `CreatePublicationService`, `CreateThreadService`, `MentionNotificationHelper`, `ThreadNotificationHelper`, `PublicationController`, `publication.routes`):* Acumulación progresiva en `POST /publications` y `POST /publications/threads` (autor padre + `reply_mentions` previos + `@menciones` del cuerpo padre/ancestros, excluyendo auto-menciones, bloqueos bidireccionales, usuarios desvinculados y menciones omitidas voluntariamente mediante `excluded_reply_mentions` manteniendo bloqueado al autor padre directo para que no se propaguen en la rama), notificaciones deduplicadas `'comment'`/`'mention'` in-app y Web Push, y nuevo endpoint idempotente `POST /publications/:id/unmention` que registra la desvinculación sobre `root_publication_id` y purga retroactivamente al usuario de `reply_mentions` en todas las respuestas del hilo mediante `updateMany` + `$pull`.
  - *Experiencia UI, Caché Optimista y Popover Accesible (`replyMentionHelpers`, `useUnmentionThread`, `optimisticPublicationFactory`, `PublicationIdentityMap.patchWhere`, `PublicationCacheService.applyThreadUnmention`, `PublicationController.unmentionThread`, `ReplyMentionsOverflowPopover`, `ReplyMentionsSelector`, `PublicationReplyBanner`, `PublicationMenu`, `PublicationCard`, `PublicationDetailArticle`, `SubthreadPreviewItem`, `ThreadAncestorCard`, `ReplyComposer`, `PublicationDetailView`, `FormattedText`, `PublicationContentBlocks`, `NotificationPublicationCard`, `index.css`):* Renderizado acumulativo `"En respuesta a ..."`, popover nativo `popover="auto"` con CSS Anchor Positioning (`@supports (position-area: block-end)`) para `"y X más"`, botón interactivo `"Respondiendo a @usuario, @usuario2 y X más"` (`ReplyMentionsSelector`) en `ReplyComposer` que abre un menú popup con checkboxes para deseleccionar o restaurar menciones acumuladas (dejando bloqueado al autor padre directo), desvinculación visual (`<span>` atenuado no enlazado para `@handles` en `FormattedText`) y opción `"Dejar de mencionarme"` disponible en cualquier nodo del hilo con actualización optimista inmediata en caché.
  - *Verificación (`thread-reply-mentions.test.ts`, `thread-reply-mentions.test.tsx`):* Compilación `pnpm build` sin errores, `@oomfy/shared` (`8/8` archivos, `30/30` tests) y `@oomfy/web` (`109/109` archivos, `374/374` tests) al 100%, pruebas focalizadas de API (`3/3` archivos, `5/5` tests; más `3/3` archivos, `6/6` tests junto a `chat-privacy` y `user-blocking`) y limpieza verificada bajo **RNF-08**; en la corrida global de `@oomfy/api` (`--maxWorkers=2`), `82/83` archivos (`291/292` tests) pasaron con 1 fallo preexistente no relacionado en `tests/timeline-for-you.test.ts`.
- **Hito 87: Sistema de Sesiones Persistentes Resilientes Multi-OS / Multi-Navegador / PWA (Completado):**
  - *Diagnóstico de Causas Raíz por Plataforma/Navegador/PWA:* Se aislaron y corrigieron cinco fallos estructurales responsables de cierres inesperados reportados en `(Brave, Windows 11)`, `(Brave, Android 17)`, `(Chrome, Android 17)`, `(iPhone 14 Safari/PWA)` y `(Redmi Note 11S MIUI/Android/PWA)`: (1) rotación destructiva de refresh token con ventana de 15s que destruía la sesión ante respuestas perdidas en red móvil, suspensión en segundo plano, concurrencia multi-pestaña o refresco del Service Worker (`pushsubscriptionchange` en `sw.js`); (2) cookies emitidas con `SameSite=None` sin particionar y doble `Set-Cookie`/`clearCookie` del mismo nombre en `oomfy.online`→`api.oomfy.online`, bloqueadas por Brave Shields e ITP de Safari; (3) expiración forzada de 30 días en JWT, cookies y consultas SQL; (4) expulsión al login ante errores transitorios (`5xx`, `408`, `429` en CGNAT, `403` `ORIGIN_FORBIDDEN`, o fallos en usuarios solo-cookie); y (5) ausencia de coordinación multi-pestaña, persistencia de almacenamiento y renovación proactiva al volver del segundo plano.
  - *Contratos y Errores Estructurados (`@oomfy/shared`, `AppError`, `ErrorHandler`):* Se incorpora `last_active_at` en `Session`, la constante `AUTH_ERROR_CODES` (`SESSION_REVOKED`, `REFRESH_TOKEN_MISSING`, `ACCOUNT_SUSPENDED`, `ORIGIN_FORBIDDEN`) y el campo `code` en respuestas de error HTTP para distinguir inequívocamente revocaciones reales de fallos transitorios.
  - *Persistencia, Refresco No Destructivo y Cookies First-Party (`TokenService`, `PostgresSessionRepository`, `AuthSessionValidator`, `TokenRefreshService`, `AuthCookieHelper`, `AuthController`, `ClientInfoParser`, `auth.routes`):* Eliminación completa de la expiración fija de 30 días (sesiones activas indefinidamente hasta cierre explícito en el panel, cambio/reseteo de contraseña o suspensión); refresco idempotente sin rotación destructiva manteniendo estable el token de sesión, promoviendo limpiamente `previous_token_hash` legado (`promoteToken`) y actualizando `last_active_at` e IP/plataforma (`touchActivity`) sin sobrescribir `created_at`; cookies `__Secure-refresh_token` first-party (`SameSite=Lax; HttpOnly; Secure; Domain=.oomfy.online; Max-Age=400d`) en `oomfy.online` y `SameSite=None; Secure; Partitioned` (CHIPS) para orígenes cross-site (`*.onrender.com`), prioridad de cookies sobre `body.refreshToken`, `Clear-Site-Data: "cookies"` en `/auth/logout`, detección de Brave vía `Sec-CH-UA` y `(PWA)` vía `X-Oomfy-Client-Mode`, y `refreshLimiter` ampliado a `300/15m`.
  - *Resiliencia Cliente, Multi-Pestaña, PWA y Service Worker (`sessionStorageBackup`, `sessionSync`, `refreshFetchHelper`, `api`, `authStore`, `useProactiveSessionRefresh`, `useSessionInitializer`, `socket`, `useRealtimeSync`, `sw.js`, `SessionsSettingsTab`, `SessionListItem`):* Base IndexedDB dedicada `oomfy_auth_meta` aislada de `oomfy_local_db` + `navigator.storage.persist()` contra purgas de almacenamiento móvil/Safari; mutex `navigator.locks` (`oomfy_auth_refresh`) + sincronización `BroadcastChannel('oomfy_auth_sync')` (con respaldo `storage`); reintentos con backoff ante fallos transitorios (`5xx`/`408`/`429`/red/`text/html`) sin borrar `oomfy_refresh_token` ni expulsar usuarios solo-cookie; preservación optimista con `oomfy_cached_user` en arranque offline; renovación proactiva cada 60s y en `visibilitychange`/`pageshow`/`online` + reconexión automática de Socket.IO ante `connect_error` por token expirado; lectura de `oomfy_auth_meta` en `sw.js` durante `pushsubscriptionchange`; e insignia `Sesión actual` + `last_active_at` + cierre limpio de la sesión actual en `SessionsSettingsTab`.
  - *Verificación (`auth-refresh.test.ts`, `security-exif-and-lifecycle.test.ts`, `client-info-parser.test.ts`, `session-resilience.test.tsx`, `useSessionInitializer.test.tsx`, `boot-loading-gate.test.tsx`):* `pnpm build` en verde (`0` errores), `@oomfy/shared` (`8/8` archivos, `30/30` tests) y `@oomfy/web` (`110/110` archivos, `381/381` tests) al 100%, pruebas focalizadas de seguridad/sesiones en `@oomfy/api` (`6/6` archivos, `33/33` tests) al 100%, y en la corrida global de `@oomfy/api` (`--maxWorkers=2`), `82/83` archivos (`295/296` tests) pasaron con el mismo 1 fallo preexistente no relacionado en `tests/timeline-for-you.test.ts`.
- **Hito 88: Eliminación del Badge por Defecto "Miembro" y Rediseño Simétrico de Badges (Completado):**
  - *Catálogo y Resolución (`@oomfy/shared`, `termsContent.ts`):* Se retira el badge `member` ("Miembro") de `RoleBadgeId`, `BADGE_CATALOG` y `resolveUserBadges`, manteniendo únicamente insignias de rol para `admin` y `mod` junto con `beta_tester` (también resuelta para el rol `tester`) y `early_adopter`, y se actualiza la cláusula legal en `termsContent.ts`.
  - *Geometría SVG, Alineación, Tooltips y Contraste (`BadgeSvgIcons`, `UserBadges`, `AdminUserBadgesPicker`, `index.css`):* Reconstrucción de los cuatro iconos (`admin`, `mod`, `beta_tester`, `early_adopter`) sobre un `viewBox="0 0 24 24"` unificado con simetría bilateral estricta y `block shrink-0`; botones cuadrados `w-5 h-5` en vista inline y píldoras `h-6` en perfil con `text-box: trim-both cap alphabetic` en `.oomfy-badge-label`; `popovertargetaction="show"` con transición instantánea `--interest-delay-start: 0s` entre insignias hermanas, corrección de `--oomfy-ink`, sombra adaptable por tema y contraste WCAG AA para `.text-emerald-400` y `.text-sky-400` en modo claro.
- **Hito 89: Blindaje de Deslizar para Responder en Chat frente a Gestos del Sistema Android y Confirmación al Soltar (Completado):**
  - *Diagnóstico y Causas Raíz (`useSwipeReply.ts`):* (1) Ausencia de zona de exclusión lateral para los gestos de retroceso del sistema en Android (borde izquierdo y borde derecho, cuyo deslizamiento hacia adentro coincide con `dx > 0`, provocando respuestas accidentales al ocultar el teclado o navegar hacia atrás); (2) temporizador heredado `longPressTimerRef` de 500ms que disparaba `onReply()` mientras el dedo seguía presionado y sobrevivía a `reset()` / `onTouchCancel` cuando el SO cancelaba el gesto; (3) falta de reinicio al devolver el dedo hacia el origen (`dx <= 0`), lectura de estado asíncrono en `onTouchEnd` y ausencia de cancelación ante interrupciones del sistema (`popstate`, `blur`, `visibilitychange`, `visualViewport` resize) o multi-toque; (4) `setIsDragging(true)` en cada `touchstart` generando re-renders innecesarios durante scroll vertical/taps y falta de `overscroll-behavior-x: none` en `.chat-scroll-container`.
  - *Arquitectura Segura y Confirmación Estricta al Soltar (`swipeReplyHelpers.ts`, `useSwipeReply.ts`):* Extracción de utilidades puras en `swipeReplyHelpers.ts` (zona de exclusión bilateral de `44px`, tolerancia direccional `10px` con relación horizontal `1.25x`, umbral de disparo `56px`, amortiguamiento máximo `72px` y rastreo por `Touch.identifier`); eliminación completa del disparo por pulsación prolongada para confirmar exclusivamente al soltar (`onTouchEnd`) si el umbral sigue superado; anulación automática ante `onTouchCancel`, multi-toque, `popstate`, `blur`, `visibilitychange` (oculto) o salto de `visualViewport` (`> 40px` al cerrar el teclado virtual en Android); y cero actualizaciones de estado React en `onTouchStart`.
  - *Integración UI, Accesibilidad y Contención CSS (`ChatMessageItem.tsx`, `ChatMessageActions.tsx`, `MobileChatMessages.tsx`, `ChatThread.tsx`, `index.css`):* Desactivación explícita del gesto en mensajes `sending`/`error` o sin `onReply`, transición suave de retorno (`transition-[background-color,transform]`) con soporte `motion-reduce:transition-none`, `overscroll-behavior-x: none` en `.chat-scroll-container`, `overflow-x-clip` en la lista de mensajes para evitar desbordamientos al arrastrar, y `data-no-swipe="true"` + `group-focus-within:flex` en `ChatMessageActions` para accesibilidad por teclado.
  - *Verificación (`useSwipeReply.test.tsx`, `ChatMessageItem.test.tsx`, `notifications-excerpts-chat-embeds-emotes.test.tsx`, `mobile-chats-interface.test.tsx`):* Nuevas pruebas unitarias e integrales validando exclusión en ambos bordes, confirmación estricta en `onTouchEnd`, reversión al regresar el dedo, cancelación por `onTouchCancel` e interrupciones del sistema/teclado y cumplimiento de **RNF-01** (`<= 100` LOC por archivo).
- **Hito 90: Revisión Integral del Sistema de Chats y Mensajes en Frontend (MVC), Sincronización Automática al Entrar a `/chats` y Conteo de No Leídos por Chat (Completado):**
  - *Diagnóstico de Causas Raíz:* (1) `RoutePrefetchService` ejecutaba `ApiClient.get('/chats')` con `staleTime: 120_000` sin ingestar en `chatIdentityMap`, causando que `useChatsList` sirviera datos viejos hidratados de IndexedDB al entrar a `/chats`; (2) `useChatsList` inicializaba `wasViewActiveRef` en `isViewActive` (`true`), impidiendo la sincronización en el primer montaje, y nunca re-sincronizaba mensajes de conversaciones con preview nuevo; (3) `hydrateChatMap` y `applyLastMessageToChat` podían sobrescribir chats/previews más nuevos con snapshots antiguos y marcaban los mensajes cacheados sin invalidación al llegar un `last_message.id` distinto; (4) `useChatMessages` no reaccionaba al cambio de `isViewActive` en `PersistentViewHost` ni de `chat.last_message.id`, y los hilos pre-montados inactivos en escritorio disparaban `GET /chats/:id/messages` sin `mark_read=false`, marcando conversaciones como leídas en segundo plano; (5) `GET /chats` no incluía `unread_count` por conversación tras la migración a Cassandra; y (6) la lógica de chats estaba dispersa sin un `ChatController` unificado ni idempotencia frente a eventos `new_chat_message`/`new-message` duplicados.
  - *Contratos y Backend Aditivo (`@oomfy/shared`, `ChatRepositoryTypes`, `CassandraUnreadRepository`, `CassandraMessageRepository`, `ChatService`, `MessageService`, `ChatController`):* Extensión aditiva de `Chat`/`ChatRecord` con `updated_at` y `unread_count`; nuevo método `countUnreadByChat` sobre la partición `user_id` de `unread_messages_by_user` integrado en `ChatService.listUserChats`; y soporte opcional `?mark_read=false` en `GET /chats/:id/messages` (`MessageService.getChatMessages` con `markRead = false`) que valida pertenencia al chat (`requireParticipant`) sin marcar mensajes como leídos durante pre-sincronizaciones.
  - *Fortalecimiento del Modelo MVC y Controlador Unificado (`chatModelHelpers`, `ChatIdentityMap`, `useChatModel`, `chatSyncHelpers`, `chatRealtimeHelpers`, `ChatController`):* Protección contra sobrescritura por snapshots antiguos en `mergeChatEntity` / `applyLastMessageToChat` / `hydrateChatMap`; detección `isCachedMessagesOutOfSync` y `needsMessagesSync`; seguimiento reactivo de `unreadCount` (`useChatUnreadCountModel`), `recentlyReadAt` y `markChatRead`; y creación de `ChatController` con deduplicación en vuelo (`inFlightChats`, `inFlightMessages`), sincronización acotada al entrar a la vista (`syncChatsOnViewEnter` con concurrencia `3` y `mark_read=false` para hilos en bandeja), protección contra carreras en contadores (`unreadEpoch`) e idempotencia estricta en eventos Socket.IO (`applyRealtimeMessage`, `applyClientSyncPayload`).
  - *Migración Completa de Consumidores Frontend:* Integración de `ChatController` en `RoutePrefetchService` (`staleTime: 10_000`), `useChatsList`, `useChatMessages`, `useRealtimeSync`, `useNavBadges`, `chatHookHelpers`, `ChatThread`, `MobileChatRoom`, `ChatThreadPane`, `MobileChatHeader`, `StartChatModal`, `useProfileActions` y `SendPublicationModal`.
  - *Verificación (`chat-sync-and-unread.test.ts`, `chat-mvc-sync-on-enter.test.tsx`):* Compilación completa `pnpm build` sin errores (`0` errores), `@oomfy/shared` (`8/8` archivos, `30/30` tests), pruebas focalizadas de `@oomfy/api` (`5/5` archivos, `21/21` tests) y `@oomfy/web` (`112/112` archivos, `393/393` tests) pasando al 100%.
- **Hito 91: Banner Destacado Semanal en Escritorio ("Publicación semanal") entre Radio Oomfy y A quién seguir (Completado):**
  - *Contratos Compartidos y Fórmula Canónica (`@oomfy/shared`):* Creación de `packages/shared/src/constants/engagement.ts` con `INTERACTION_SCORE_WEIGHTS` (`LIKE: 1`, `COMMENT: 3`, `SHARE: 4`, `QUOTE: 4`), `WEEKLY_TOP_PUBLICATION_WINDOW_DAYS` (`7`), `computeInteractionScoreBreakdown` y `computeInteractionScore`, junto al tipo aditivo `WeeklyTopPublicationResult` en `packages/shared/src/types/publication.ts`.
  - *Backend y Unificación de Ponderación (`MongoWeeklyHighlightRepository`, `WeeklyTopPublicationService`, `PublicationController`, `publication.routes`, `ForYouScorer`, `ForYouTrendingService`):* Refactorización de `ForYouScorer` y `ForYouTrendingService` para reutilizar `computeInteractionScore`; nueva agregación en MongoDB sobre los últimos 7 días (`default` y `quote`, `$max` entre campos plurales y singulares heredados, exclusión de bloqueos bidireccionales, desempate determinista y caché corta de `45s` con coalescencia e hidratación fresca); y registro de `GET /publications/highlights/weekly` protegido con `AuthGuard.requireAuth` y rate limiter previo a `GET /:id`.
  - *Interfaz Accesible de Escritorio y Caché (`WeeklyTopPublicationBanner`, `WeeklyTopPublicationCard`, `WeeklyTopMediaPreview`, `Aside`, `index.css`, `PublicationCacheService`, `QueryPersistenceService`):* Ubicación estricta entre `RadioAsideBanner` y `AsideUsersCard` exclusivamente en escritorio autenticado con encabezado `"Publicación semanal"` sin mostrar puntaje numérico en UI; tarjeta `<article>` con patrón `.oomfy-aside-card` + enlace estirado único `.oomfy-card-link` (sin anidar botones de `UserBadges` dentro de `<Link>`), previsualización segura de imágenes/GIFs/advertencias/citas/encuestas, estados de carga/vacío/error con reintento, persistencia local SWR y sincronización reactiva con `publicationIdentityMap`.
  - *Verificación (`engagement.test.ts`, `weekly-top-publication.test.ts`, `WeeklyTopPublicationBanner.test.tsx`):* Cumplimiento estricto de **RNF-01** (`<= 99` LOC por archivo nuevo/editado) y **RNF-08** (limpieza integral en MongoDB); `pnpm build` sin errores, `@oomfy/shared` (`9/9` archivos, `33/33` tests), pruebas focalizadas de `@oomfy/api` (`2/2` archivos, `7/7` tests) y `@oomfy/web` (`4/4` archivos, `17/17` tests) pasando al 100%.
- **Hito 92: Recomendaciones Inteligentes "A quién seguir" (Top 2 en Escritorio + Motor de Puntaje Social) (Completado):**
  - *Contratos y Validación (`@oomfy/shared`):* Incorporación de `LIMITS.SUGGESTED_MEMBERS_ASIDE_LIMIT = 2`, `PublicUser.mutual_connections_count` y `SuggestedMembersQuerySchema` (default `2`, máx `30`) manteniendo retrocompatibilidad con peticiones explícitas (`limit=3`, `limit=10`).
  - *Índice, Repositorio de Señales y Motor de Ranking (`MongoMigrationRunner`, `MongoMemberRepository.findActiveByIds`, `MongoSuggestionGraphHelper`, `MongoSuggestionSignalsRepository`, `SuggestedMemberScorer`, `SuggestedMembersService`, `AuxController`, `auxiliary.routes`):* Nuevo índice `{ followed_id: 1 }` en `follows`; extracción paralela y acotada de señales de grafo social (2do grado + `follows_you`), afinidades/notificaciones recientes con decaimiento temporal de 30 días, actividad/engagement de 14 días, intereses compartidos y completitud de perfil; exclusión estricta de bloqueos bidireccionales y cuentas inactivas; y ordenamiento determinista en `SuggestedMemberScorer`.
  - *Interfaz Top 2 en Escritorio (`Aside`, `AsideUsersCard`):* Límite de `2` recomendaciones visibles, petición `/aux/suggested-members?limit=2`, pistas contextuales compactas (`Te sigue`, `N en común`) y estado vacío limpio.
  - *Verificación (`suggested-members.test.ts`, `auxiliary.test.ts`, `AsideUsersCard.test.tsx`, `online-status-settings.test.tsx`):* Cumplimiento estricto de **RNF-01** (`<= 99` LOC en todos los archivos nuevos) y **RNF-08** (limpieza integral en MongoDB); `pnpm build` sin errores, `@oomfy/shared` (`9/9` archivos, `33/33` tests), pruebas focalizadas de `@oomfy/api` (`2/2` archivos, `5/5` tests) y `@oomfy/web` (`5/5` archivos, `20/20` tests) pasando al 100%.
- **Hito 93: Presencia Móvil (Avisos Superiores con Descarte Rápido e Indicador/Popup de Seguidos Conectados en Header) (Completado):**
  - *Hook Compartido y Sincronización (`useOnlineFollowing`, `OnlineFollowingBanner`, `useRealtimeSync`):* Extracción de `useOnlineFollowing(enabled)` reutilizando la query `['online-following']` y `usePresenceStore` tanto en escritorio (`OnlineFollowingBanner`) como en móvil (`MobileOnlineFollowingButton`), añadiendo invalidación de `['online-following']` en `syncBadgesAndLists()` al volver de segundo plano.
  - *Avisos de Conexión Superiores y Descarte Rápido (`useToastSwipeDismiss`, `PresenceToastCard`, `PresenceToastStack`, `index.css`):* Reubicación de toasts de presencia en móvil (`< 768px`) a la parte superior respetando `env(safe-area-inset-top)`, manteniendo el posicionamiento inferior derecho en escritorio (`>= 768px`). Se incorpora descarte por gesto táctil/puntero hacia arriba (`dy <= -24px`) o lateral (`|dx| >= 56px`), toque sobre el cuerpo (preservando enlaces/botones), botón de cierre táctil de `44×44px` en móvil, `popovertarget`/`popovertargetaction="hide"`, región viva con contexto (`ariaNotify()` + fallback), y transiciones `allow-discrete`/`overlay`/`@starting-style` con soporte `prefers-reduced-motion`.
  - *Indicador y Modal Nativo en Header Móvil (`Header`, `MobileOnlineFollowingButton`, `OnlineFollowingModal`, `HomeView`, `ExploreView`, `index.css`):* Nuevo prop `hideRefreshOnMobile` en `Header` activado en `HomeView` y `ExploreView`; botón `"Conectados"` con conteo en vivo (`< 1024px`, usuarios autenticados) que abre un `<dialog closedby="any">` nativo modal (con fallback de light-dismiss por coordenadas para Safari) mostrando la lista completa de usuarios seguidos conectados y estados de carga, vacío y error con reintento.
  - *Verificación (`PresenceToastStack.test.tsx`, `MobileOnlineFollowingButton.test.tsx`, `Header.test.tsx`, `mobile-presence-header-and-toast.test.tsx`):* Pruebas focalizadas de `@oomfy/web` (`9/9` archivos, `30/30` tests) al 100%, `pnpm build` limpio (`0` errores), y suite global de `@oomfy/web` (`116/117` archivos, `408/410` tests; único fallo preexistente no relacionado en `tests/mobile-drawer-and-nav.test.tsx` que esperaba el encabezado `"Mensajes"` en lugar de `"Chats"` e iconos previos en `MobileBottomNav`). Cumplimiento de **RNF-01** (`30`–`102` LOC en los archivos nuevos).
- **Hito 94: Auditoría y Endurecimiento Integral del Sistema MVC de Notificaciones en Frontend (Completado):**
  - *Diagnóstico de Causas Raíz:* Se identificaron y corrigieron 6 fallos estructurales que hacían desaparecer notificaciones al navegar o refrescar: (1) doble fuente de verdad en `NotificationsView` (`data.pages` ignoraba notificaciones en `notificationIdentityMap` recibidas por socket antes de la primera carga, durante una petición en vuelo o vía `client:sync`); (2) `NotificationIdentityMap.ingestPage` no ordenaba por `created_at DESC`, sobrescribía entidades más recientes, no deduplicaba interacciones agrupadas (`upvote`/`share`) al ingerir páginas y permitía que la hidratación obsoleta de IndexedDB pisara el estado en tiempo real; (3) `NotificationController` carecía de `unreadEpoch`, deduplicación de peticiones en vuelo y `reconcileClientSync`; (4) bug falsy-`0` en `useNavBadges` (`pendingCount || notifData?.count || 0`); (5) `RoutePrefetchService` cacheaba `/notifications` por `120s` y `localPersistenceHelpers` pisaba page 0 con snapshots viejos; y (6) `NotificationsView` (194 LOC) mezclaba lógica de fetch, auto-lectura y merge en la vista.
  - *Modelo y Controlador Endurecidos (`notificationModelHelpers`, `NotificationIdentityMap`, `notificationSyncHelpers`, `NotificationController`):* Fusión monotónica segura, deduplicación por `id` y clave agrupada `type:target_publication_id`, preservación de `target_publication`, desempate por secuencia de recepción (`receivedSeqById`), rastreo `realtimeAtById` para reconciliación autoritativa de eliminaciones (unlike/unshare) sin borrar llegadas en tiempo real, `pendingCount: number | null` con `getAuthoritativePendingCount()`, guardas `unreadEpoch` / `lastMarkedReadAt`, deduplicación en vuelo (`inFlightFirstPage`, `inFlightNextPage`, `inFlightMarkRead`), `refreshFirstPage`, `reconcileClientSync` y `syncOnViewEnter`.
  - *Vista Delgada, Hooks y Persistencia (`useNotificationModel`, `useNotificationsList`, `NotificationsView`, `useNavBadges`, `useRealtimeSync`, `RoutePrefetchService`, `localPersistenceHelpers`):* `NotificationsView` reducida de `194` a `92` LOC consumiendo `useNotificationsList` con `notificationIdentityMap` como única fuente de verdad (sin trampa de `placeholderData`); `useNavBadges` corregido con `authoritativePending ?? notifData?.count ?? 0`; `useRealtimeSync` delegando `client:sync` en `NotificationController.reconcileClientSync`; `RoutePrefetchService` con `staleTime: 10_000`; y `localPersistenceHelpers` hidratando con `isAuthoritative: false` y fusionando con el modelo en vivo.
  - *Verificación TDD (`notifications-mvc-sync-and-persistence.test.tsx`):* Ciclo estricto RED (`6/6` fallos reproduciendo cada causa raíz) → GREEN (`9/9` archivos focalizados, `36/36` tests en verde). `pnpm build` limpio (`0` errores) y suite global `@oomfy/web` (`117/118` archivos, `414/416` tests; único archivo fallido preexistente `tests/mobile-drawer-and-nav.test.tsx`).










