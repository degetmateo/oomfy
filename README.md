# Oomfy 🚀

> **Oomfy** es una red social y plataforma de microblogging en tiempo real inspirada en Twitter / X, diseñada para conectar personas mediante publicaciones dinámicas ("oomfs"), hilos de conversación, contenido multimedia enriquecido, interacciones sociales y mensajería directa instantánea.

---

## 📑 Tabla de Contenidos

1. [Visión General del Proyecto](#-visión-general-del-proyecto)
2. [Cómo Funciona la Plataforma](#-cómo-funciona-la-plataforma)
3. [Arquitectura del Sistema](#-arquitectura-del-sistema)
4. [Diagnóstico y Deuda Técnica Detectada](#-diagnóstico-y-deuda-técnica-detectada)
5. [Estrategia de Refactorización y Tecnologías](#-estrategia-de-refactorización-y-tecnologías)
6. [Patrones de Diseño y Principios de Ingeniería](#-patrones-de-diseño-y-principios-de-ingeniería)
7. [Estructura del Proyecto (Monorepo PNPM)](#-estructura-del-proyecto-monorepo-pnpm)
8. [Variables de Entorno y Configuración](#-variables-de-entorno-y-configuración)
9. [Bases de Datos y Migraciones](#-bases-de-datos-y-migraciones)
10. [Instalación y Puesta en Marcha](#-instalación-y-puesta-en-marcha)
11. [Estrategia de Testing](#-estrategia-de-testing)
12. [Hoja de Ruta (Roadmap)](#-hoja-de-ruta-roadmap)

---

## 🌟 Visión General del Proyecto

Oomfy permite a los usuarios compartir pensamientos, participar en debates mediante hilos anidados, reaccionar a publicaciones, subir medios visuales y chatear privadamente de forma instantánea.

### Características Principales
- ✨ **Timeline "Para ti", Global y Siguiendo:** Feed personalizado **"Para ti"** activado por defecto (orden `Para ti | Global | Siguiendo` con persistencia de pestaña), pipeline de recomendación de 4 etapas (recall, filtrado duro, scoring y re-ranking), caché efímera en **Upstash Redis** (`fy_feed`, `seen`, `trending:*`), tracking de lecturas y scroll infinito continuo con reciclaje inteligente.
- 💬 **Microblogging, Encuestas y Contenido Enriquecido:** Publicaciones de hasta **1.024 caracteres** (sin límite para administradores autenticados), respuestas anidadas, citas, compartidos, encuestas interactivas (`poll_votes`), hasta 4 imágenes con advertencias visuales opcionales (`spoiler`/`nsfw`), eliminación automática de metadatos EXIF, GIFs vía **Klipy API**, Markdown en línea y previsualizaciones automáticas de **Spotify, YouTube, TikTok, Twitter/X, Wikipedia y AniList/MyAnimeList**.
- 🔖 **Guardados, Carpetas, Emotes y Temas:** Carpetas privadas de marcadores con reordenamiento drag & drop, colección personal de hasta 6 emotes personalizados con autocompletado `:emote:` e importación desde otros perfiles, y personalización de tema visual de la app.
- 🪪 **Badges Estilo Discord y Perfiles:** Insignias visuales con tooltips accesibles junto a nombres y en perfiles (`Administrador`, `Moderador`, `Miembro` y asignables `BETA TESTER` y `DE LOS PRIMEROS`), pronombres, publicación fijada, "Modo invisible" (`show_online_status`) y bloqueo bidireccional entre usuarios.
- 🎟️ **Registro por Invitación y Acceso para Invitados:** Modo opcional solo por invitación (`invite_only_signups`), vista dedicada `/invites` accesible desde barra lateral y menú móvil con generación por cooldown configurable, panel admin de gestión y reseteo de cooldown; visitantes sin sesión solo acceden al formulario de acceso en `/` y vistas limitadas en perfiles (datos básicos + últimas 5 publicaciones) y detalle básico de post sin respuestas.
- 🔔 **Notificaciones en Vivo & Web Push Móvil:** Notificaciones agrupadas en tiempo real vía Socket.IO y Web Push (VAPID) con categorías configurables (incluyendo menciones y alertas silenciosas).
- ✉️ **Mensajería Directa Privada (DM Estilo Discord):** Chats 1 a 1 persistidos en MongoDB con respuestas citadas, multimedia, embeds, estado de escritura y sincronización multidispositivo.
- 🔐 **Seguridad, Portabilidad y Moderación:** Tokens JWT (Access Token en memoria y Refresh Token rotativo en cookie `HttpOnly; Secure; SameSite=None`), verificación y cambio de correo con **Resend**, exportación portátil en JSON, borrado irreversible de cuenta, y paneles dedicados de Moderación (`/moderation`) y Administración (`/admin`).

---

## ⚙️ Cómo Funciona la Plataforma

```mermaid
flowchart TD
    subgraph Cliente ["Frontend (SPA React + Vite + TS)"]
        UI["Interfaz Retro Pixel + PWA + IndexedDB SWR"]
        StateStore["Estado Global & React Query"]
        WSClient["Cliente Socket.IO"]
    end

    subgraph API ["Backend (Express + TypeScript)"]
        GW["API Gateway / Routers"]
        AuthMid["Middlewares (Auth, Zod, RateLimit)"]
        Services["Capa de Servicios & TimelineStrategy"]
        WSServer["Servidor WebSocket (Socket.IO)"]
    end

    subgraph Persistencia ["Almacenamiento Híbrido"]
        PG[("PostgreSQL: Usuarios, Roles/Badges, Sesiones, ACID")]
        Mongo[("MongoDB: Posts, Chats, Afinidades, Invitaciones, Notificaciones")]
        Redis[("Upstash Redis: fy_feed, seen, trending:*")]
    end

    subgraph Terceros ["Servicios Externos"]
        Resend["Resend: Correos Transaccionales"]
        ImgBB["ImgBB: Hosting de Imágenes y Emotes"]
        Klipy["Klipy API: GIFs Animados"]
        Embeds["Embeds: Spotify, YouTube, TikTok, X, Wikipedia, AniList/MAL"]
    end

    UI --> StateStore
    UI --> WSClient
    StateStore -->|Peticiones HTTP REST| GW
    WSClient <-->|WebSockets Bidireccionales| WSServer

    GW --> AuthMid --> Services
    WSServer <--> Services

    Services -->|Consultas Transaccionales| PG
    Services -->|Lecturas y Escrituras NoSQL| Mongo
    Services -->|Caché Efímera Para ti| Redis

    Services -->|Emails| Resend
    Services -->|Subida de Medios| ImgBB
    Services -->|GIFs| Klipy
    Services -->|oEmbed / Metadata| Embeds
```

1. **Carga y Autenticación:** Los visitantes no autenticados ven el acceso de inicio/registro en `/` y solo previsualizaciones limitadas en perfiles o posts directos. Tras iniciar sesión, el cliente valida tokens (Access Token de 15 min en memoria y Refresh Token rotativo de 30 días en cookie segura) y rehidrata snapshots locales desde IndexedDB (SWR).
2. **Navegación, Recomendaciones e Interacción:** En Inicio, la estrategia **"Para ti"** consulta **Upstash Redis** (`fy_feed`, `seen`, `trending:*`) con respaldo paginado e infinito en MongoDB (`ForYouBackfillHelper`), actualizando afinidades de temas y autores de forma asíncrona ante lecturas e interacciones.
3. **Tiempo Real:** Socket.IO entrega notificaciones agrupadas, indicadores de escritura y mensajes directos en MongoDB entre sesiones y dispositivos conectados.

---

## 🏗️ Arquitectura del Sistema

El sistema adopta una **Arquitectura en Capas (Layers Pattern de POSA)** combinada con patrones empresariales de **PEAA (Martin Fowler)** y patrones de diseño de **GoF**:

```mermaid
graph TD
    subgraph Presentation ["Capa de Presentación"]
        Controllers["Controllers (Manejo HTTP / DTOs)"]
        Gateways["Socket Gateways (Eventos WS)"]
        Middlewares["Middlewares (Auth, Validation, Errors)"]
    end

    subgraph Application ["Capa de Aplicación (Servicios)"]
        AuthService["AuthenticationService"]
        PublicationService["PublicationService"]
        ChatService["ChatService"]
        MemberService["MemberService"]
    end

    subgraph Domain ["Capa de Dominio"]
        Entities["Entidades de Dominio (User, Post, Chat)"]
        ValueObjects["Value Objects (Email, Username, Token)"]
        DomainEvents["Eventos de Dominio"]
    end

    subgraph Infrastructure ["Capa de Infraestructura"]
        PGRepo["PostgreSQL Repositories (ACID)"]
        MongoRepo["MongoDB Repositories (Feeds/Posts)"]
        Adapters["Adaptadores Externos (Resend, ImgBB, Spotify)"]
    end

    Presentation --> Application
    Application --> Domain
    Application --> Infrastructure
    Infrastructure -.-> Domain
```

---

## 🔍 Diagnóstico y Deuda Técnica Detectada

Una revisión exhaustiva del código existente reveló los siguientes puntos críticos que fundamentan la necesidad de rehacer el proyecto:

| Categoría | Problema Detectado | Impacto en el Sistema | Solución en la Refactorización |
|---|---|---|---|
| **Base de Datos** | Migración incompleta entre Postgres y Mongo (IDs enteros vs. UUIDs v7). | Errores 500 al dar upvote, borrar publicaciones o compartir posts de Mongo. | Unificar esquema con UUID v7; delimitar Postgres para usuarios/sesiones y Mongo para publicaciones/grafo social. |
| **Integridad de Datos** | El registro (`Signup`/`Verify`) no inserta el usuario en Mongo `members`. | Fallo inmediato en `Signin` (`Cannot read properties of null`). | Creación transaccional u orquestada de perfiles en ambas bases de datos con rollback. |
| **Conexiones DB** | Uso simultáneo y duplicado de `postgres` y `pg.Pool`. | Fugas de conexiones y falta de transacciones unificadas. | Unificar bajo una única capa de acceso con pool tipado y transacciones seguras. |
| **Migraciones** | Scripts manuales en `scripts/*.ts` sin control de versiones. | Imposibilidad de reproducir el estado de la base de datos de manera determinista. | Sistema de migraciones formales versionadas y reversibles (`up` y `down`). |
| **Frontend** | Monolito de JavaScript Vanilla con DOM manual y `window.app` global. | Código frágil, difícil de escalar, sin tipado y propenso a memory leaks. | Migración a React + Vite + TypeScript con componentes modulares y React Query. |
| **Acoplamiento** | Express sirve estáticos en `/public` y captura rutas con `sendFile`. | Imposibilidad de desplegar frontend y backend por separado. | Separar en Monorepo (`apps/api` y `apps/web`) con despliegue independiente. |
| **Código y SOLID** | Clases y archivos de 200 a 600 líneas (ej. `memberRepository.ts` con 621 líneas). | Violación de SRP, alta complejidad ciclomática y baja legibilidad. | Modularizar estrictamente en clases de **aproximadamente 100 líneas máximo**. |
| **Seguridad** | `Authorization.Everyone` exige JWT válido (no permite invitados). | Endpoints de consulta pública bloqueados para usuarios sin autenticar. | Separar guards: `Public`, `OptionalAuth`, `RequireAuth`, `RequireRoles`. |
| **Testing** | 0 pruebas unitarias, de integración o end-to-end. | Cero fiabilidad ante refactorizaciones y cambios de lógica. | Implementar suite completa con Vitest, React Testing Library y Supertest (>80% cobertura). |

---

## 🚀 Estrategia de Refactorización y Tecnologías

### Stack Tecnológico Objetivo
- **Gestor de Paquetes:** **PNPM** (Monorepo Workspaces).
- **Lenguaje:** **TypeScript** estricto en front, back y paquetes compartidos.
- **Frontend (`apps/web`):**
  - **Vite** + **React** (Componentes funcionales, Hooks tipados).
  - **Tailwind CSS** para estilizado moderno y modular.
  - **TanStack Query (React Query)** para caché del servidor y gestión de datos asíncronos.
  - **Zustand** para estado global liviano de autenticación y UI.
  - **Socket.IO Client** para tiempo real.
- **Backend (`apps/api`):**
  - **Node.js** + **Express** modularizado en clases controladoras.
  - **Socket.IO** para orquestación de WebSockets bidireccionales.
  - **PostgreSQL** para identidad transaccional, credenciales, tokens de verificación/reseteo, badges y sesiones activas.
  - **MongoDB** para publicaciones, hilos, encuestas, guardados, emotes, códigos de invitación, afinidades, chats, notificaciones y grafo social.
  - **Upstash Redis** (`@upstash/redis`) para caché de feeds rankeados, posts vistos y tendencias de la timeline **"Para ti"**.
  - **Resend** para envío confiable de correos transaccionales.
  - **Zod** para validación de esquemas en tiempo de compilación y ejecución.
- **Paquete Compartido (`packages/shared`):**
  - Contratos DTO, tipos de dominio y esquemas Zod reutilizados en web y api.
- **Testing:**
  - **Vitest** (Unitario e Integración en front y back).
  - **Supertest** (Integración de endpoints HTTP).
  - **React Testing Library** (Componentes de interfaz).

---

## 📐 Patrones de Diseño y Principios de Ingeniería

1. **PEAA (Patterns of Enterprise Application Architecture):**
   - **Repository:** Aislamiento total de las operaciones de base de datos.
   - **Service Layer:** Centralización de la lógica del negocio sin dependencias de Express (`req`, `res`).
   - **Data Mapper / DTOs:** Mapeo de registros de base de datos a modelos y respuestas públicas limpias.
   - **Unit of Work:** Manejo consistente de transacciones atómicas en PostgreSQL.
2. **GoF (Gang of Four):**
   - **Factory Method:** Creación estructurada de respuestas estandarizadas y adaptadores.
   - **Observer:** Manejo de eventos del sistema y emisión hacia clientes Socket.IO.
   - **Strategy:** Variantes para procesamiento de archivos multimedia y validaciones.
   - **Adapter:** Envolturas desacopladas para Resend, ImgBB, Klipy, Upstash Redis y adaptadores oEmbed (Spotify, YouTube, TikTok, Twitter/X, Wikipedia, AniList/MyAnimeList).
3. **POSAD / POSA (Pattern-Oriented Software Architecture):**
   - **Layers:** Separación estricta entre Presentación, Aplicación, Dominio e Infraestructura.
   - **Broker:** Intermediario de mensajes para sincronizar eventos en tiempo real entre sesiones.
4. **Principios SOLID:**
   - **SRP (Single Responsibility):** Cada clase tiene un único motivo de cambio.
   - **Límite de 100 Líneas:** Ningún archivo debe exceder ~100 líneas de código para garantizar máxima legibilidad, facilidad de testing y alta cohesión.

---

## 📁 Estructura del Proyecto (Monorepo PNPM)

```
oomfy/
├── apps/
│   ├── api/                      # Backend Express + Socket.IO + TS
│   │   ├── src/
│   │   │   ├── config/           # Configuraciones y variables de entorno
│   │   │   ├── controllers/      # Clases controladoras (HTTP / Express)
│   │   │   ├── domain/           # Entidades, Value Objects y tipos de negocio
│   │   │   ├── infrastructure/   # Repositorios, clientes DB y adaptadores externos
│   │   │   ├── middlewares/      # Guards de auth, validación y errores
│   │   │   ├── routes/           # Rutas organizadas por módulo
│   │   │   ├── services/         # Servicios de casos de uso (Application layer)
│   │   │   ├── socket/           # Controladores de eventos Socket.IO
│   │   │   ├── Server.ts         # Servidor encapsulado en clase
│   │   │   └── index.ts          # Punto de entrada
│   │   ├── tests/                # Tests unitarios e integración
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── web/                      # Frontend React + Vite + TS
│       ├── src/
│       │   ├── components/       # Componentes visuales organizados por dominio
│       │   ├── hooks/            # Custom hooks para lógica y consumo de APIs
│       │   ├── layouts/          # Layouts principales
│       │   ├── services/         # Clientes de API y WebSockets
│       │   ├── views/            # Páginas/vistas de la aplicación
│       │   ├── App.tsx
│       │   └── main.tsx
│       ├── tests/                # Tests de componentes y hooks
│       ├── package.json
│       └── vite.config.ts
│
├── packages/
│   └── shared/                   # DTOs, interfaces y esquemas Zod compartidos
│       ├── src/
│       ├── package.json
│       └── tsconfig.json
│
├── pnpm-workspace.yaml           # Configuración de workspaces
├── package.json                  # Scripts globales de desarrollo y test
├── AGENTS.md                     # Memoria técnica y directrices para agentes
└── README.md                     # Este archivo
```

---

## 🔐 Variables de Entorno y Configuración

Copia el archivo `.env.example` en la raíz (y en `apps/api`) y completa los siguientes parámetros:

```env
# Entorno y Red
NODE_ENV=development
PORT=4000
FRONTEND_URL=http://localhost:5173
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

# Seguridad y Criptografía (obligatorias y distintas en producción)
JWT_SECRET=tu_clave_secreta_jwt_muy_segura_min_32
JWT_REFRESH_SECRET=tu_clave_secreta_refresh_token_min_32

# Base de Datos PostgreSQL
POSTGRES_URL=localhost
POSTGRES_PORT=5432
POSTGRES_DB_NAME=oomfy
POSTGRES_USERNAME=postgres
POSTGRES_PASSWORD=tu_contraseña
PG_DATABASE_URI=postgresql://postgres:postgres@localhost:5432/oomfy
PG_DATABASE_CA=

# Base de Datos MongoDB
MONGODB_DATABASE_KEY=mongodb://localhost:27017
MONGODB_DATABASE_NAME=oomfy

# Servicios Externos y Web Push
RESEND_KEY=re_123456789
IMGBB_KEY=tu_api_key_imgbb
KLIPY_KEY=tu_api_key_klipy
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:soporte@oomfy.online

# Caché Redis (Upstash REST)
REDIS_ENDPOINT=
REDIS_PORT=6379
REDIS_TOKEN=
REDIS_READONLY_TOKEN=
```

---

## 🗄️ Bases de Datos y Migraciones

El proyecto cuenta con un sistema de migraciones automatizadas e idempotentes para garantizar que los cambios de esquema en PostgreSQL (`001`–`008_member_badges_and_invites.sql`) y colecciones/índices en MongoDB (`ForYouMigrationService`, `PlatformMigrationService` y `UuidMigrationService`) se ejecuten en orden y de forma reproducible:

```bash
# Ejecutar migraciones completas (PostgreSQL + MongoDB)
pnpm db:migrate
```

### Estandarización Canónica e Idempotente de UUIDs en MongoDB
Todas las colecciones UUID de MongoDB (`upvotes`, `chats`, `messages`, `push_subscriptions`, `notifications`, `follows`, `reports`, `publications`, `members`, `blocks`, `emotes`, `bookmark_folders`, `bookmarks`, `poll_votes`, `topics`, `user_topic_affinity`, `user_author_affinity`, `invite_codes`) siguen una invariante estricta validada de raíz en los mappers y por `UuidMigrationService`:
- `_id` (raíz y embebidos `._id`) y toda referencia UUID (`user_id`, `publication_id`, `follower_id`, `followed_id`, `chat_id`, `sender_id`, `recipient_id`, `parent_publication_id`, `root_publication_id`, `target_publication_id`, `thread_ids`, `participant_ids`, `pinned_publication_id`, `topic_id`, `creator_id`, `created_by_id`, `used_by_id`, etc.) se persisten nativamente como **BSON `UUID` (Subtipo 4)**.
- Toda clave llamada literalmente `id` (`id`, `author.id`, `sender.id`, `reply_to.id`, `last_message.id`, `target_publication.id`) se conserva en **cadena de texto UUID**, permitiendo que re-ejecutar `pnpm db:migrate` sea estrictamente idempotente sin reescrituras innecesarias.

---

## 💻 Instalación y Puesta en Marcha

### Prerrequisitos
- **Node.js** v20 LTS o superior
- **PNPM** v9 o superior (`npm install -g pnpm`)
- Instancias accesibles de **PostgreSQL** y **MongoDB**

### Pasos de Instalación

```bash
# 1. Clonar el repositorio
git clone <url-del-repositorio>
cd oomfy

# 2. Instalar dependencias con PNPM en todo el monorepo
pnpm install

# 3. Configurar variables de entorno
cp .env.example .env

# 4. Ejecutar migraciones de bases de datos
pnpm db:migrate

# 5. Iniciar tanto frontend como backend en modo desarrollo concurrente
pnpm dev
```

El servidor API estará disponible en `http://localhost:4000` y la aplicación Web en `http://localhost:5173`.

---

## 🚀 Despliegue en Render (Servidor y Vista por Separado)

Para desplegar el backend y el frontend en proyectos independientes dentro de Render, se crearon scripts específicos que aseguran que las dependencias compartidas (`packages/shared`) se compilen antes que cada aplicación:

### 1. Proyecto Backend en Render (`apps/api` - Web Service)
* **Tipo de Servicio:** Web Service (Node)
* **Root Directory:** *(Dejar vacío o raíz del repositorio)*
* **Build Command:**
  ```bash
  pnpm run build:api
  ```
* **Start Command:**
  ```bash
  pnpm run start:api
  ```
* **Variables de Entorno Clave:**
  * `NODE_ENV`: `production`
  * `PORT`: `10000` *(o asignado automáticamente por Render)*
  * `FRONTEND_URL`: URL del frontend desplegado (ej. `https://oomfy.onrender.com`)
  * `MONGODB_DATABASE_KEY`: Cadena de conexión de MongoDB
  * `PG_DATABASE_URI`: Cadena de conexión de PostgreSQL
  * `JWT_SECRET`, `RESEND_API_KEY`, etc.

### 2. Proyecto Frontend en Render (`apps/web`)

#### Opción A: Static Site (Recomendada para SPAs)
* **Tipo de Servicio:** Static Site
* **Root Directory:** *(Dejar vacío o raíz del repositorio)*
* **Build Command:**
  ```bash
  pnpm run build:web
  ```
* **Publish Directory:**
  ```text
  apps/web/dist
  ```
* **Variables de Entorno:**
  * `VITE_API_URL`: URL del backend en Render (ej. `https://api.oomfy.online`)
* **Regla de Redirección (SPA Rewrites):**
  * En la pestaña **Redirects/Rewrites** de Render, agregar:
    * **Source:** `/*`
    * **Destination:** `/index.html`
    * **Action:** `Rewrite` (200)

#### Opción B: Web Service (Node + Vite Preview)
* **Tipo de Servicio:** Web Service (Node)
* **Build Command:** `pnpm run build:web`
* **Start Command:** `pnpm run start:web`
* **Variables de Entorno:** `VITE_API_URL` apuntando a la URL del backend.

---

## 🧪 Estrategia de Testing

Para ejecutar la batería completa de pruebas automáticas:

```bash
# Ejecutar todas las pruebas del monorepo
pnpm test

# Ejecutar pruebas en modo observador (watch mode)
pnpm test:watch

# Generar reporte de cobertura de código
pnpm test:coverage
```

---

## 🗺️ Hoja de Ruta (Roadmap)

- [x] **Fase 0: Auditoría y Documentación:** Diagnóstico de deuda técnica, redacción de `REQUERIMIENTOS.md` (posteriormente consolidado y reemplazado por `AGENTS.md`) y `README.md`.
- [x] **Fase 1: Configuración del Monorepo:** Creación de workspaces PNPM (`apps/api`, `apps/web`, `packages/shared`).
- [x] **Fase 2: Migraciones y Esquemas DB:** Saneamiento de esquemas PostgreSQL y MongoDB con migraciones controladas, soporte para UUID v7/BSON/ObjectId y vinculación de 6.257 respuestas heredadas.
- [x] **Fase 3: Backend Modular (Express + Socket.IO + TS):** Reescritura a clases (< 100 LOC) con patrones PEAA/GoF/POSA, corrección de endpoints de upvotes/favs, retweets/shares y threads de publicaciones.
- [x] **Fase 4: Suite de Pruebas Backend:** Tests unitarios e integración para autenticación, publicaciones, chat, interacciones y seguridad con Vitest.
- [x] **Fase 5: Frontend Moderno (React + Vite + TS):** Construcción de la SPA con diseño retro/pixelado, paleta `#141414` / `#00dc65`, fuentes JetBrains Mono, iconos SVG pixelados e interfaz mobile-first completamente responsive.
- [x] **Fase 6: Modal de Edición de Perfil y Detalle de Publicaciones:** Ventana emergente "Editar perfil" fiel al diseño retro e hilo completo de publicaciones con respuestas.
- [x] **Fase 7: Verificación Integral:** Tests de frontend con React Testing Library y compilación limpia en todo el monorepo.
- [x] **Fase 8: Mensajería Directa y Notificaciones en Vivo:** Pantalla de mensajes responsiva, buscador de chats, contador numérico de mensajes no leídos y notificaciones en tiempo real estilo Twitter (likes, retweets, comentarios, citas, seguidores).
- [x] **Fase 9: Paginación Infinita & Klipy GIFs:** Scroll infinito por cursor temporal (`older_id` e IntersectionObserver) en timeline, perfiles, notificaciones y explorar, integración de Klipy API y menú desplegable de acciones en publicaciones (eliminar, copiar enlace).
- [x] **Fase 10: Pulido de Marca & Roles:** Estandarización de marca `oomfy` en minúsculas, mayúsculas normativas en la interfaz, detección fidedigna de miembros en línea vía Socket.IO y badges de rol normalizados (`[ADMIN]`, `[MOD]`, `[MEMBER]`).
- [x] **Fase 11: Seguridad Robusta, Diálogos Retro Pixel, Citas y Ajustes de Cuenta:**
  - Resolución de crash en Notificaciones con control de errores resiliente ante fallos de conexión.
  - Blindaje con `<ProtectedRoute>` para accesos no autenticados en `/chats`, `/notifications`, `/settings` y respuestas.
  - Corrección de consultas polimórficas (BSON Binary UUID / String) en el grafo de seguidores `MongoFollowRepository`.
  - Botón de citas estilo Twitter con icono retro pixel (`PixelQuote`), previsualización de publicaciones citadas e incremento de métricas.
  - Sistema integral de modales retro pixel (`useDialogStore` / `PixelDialogModal`) sustituyendo todos los `window.confirm` y `alert` del navegador.
  - Auditoría de seguridad: exclusión de `refreshToken` en cuerpos JSON y enmascaramiento de correos en registros de auditoría.
  - Nueva pantalla de Configuración (`/settings`): actualización de nombre de usuario `@`, cambio de contraseña y revocación remota de sesiones activas.
- [x] **Fase 12: Multimedia Enriquecida, Pulido UX/UI, Saneamiento DB y Visor Interactivo:**
  - Resolución de colisión de claves de caché TanStack Query (`['notifications-summary']` vs `['notifications-feed']`).
  - Saneamiento de tipos UUID en PostgreSQL al revocar sesiones remotas (`deleteAllExceptCurrent`).
  - Despliegue completo de publicaciones citadas sin truncamiento y con galería de imágenes `MediaGrid`.
  - Respuestas enriquecidas a publicaciones: soporte para hasta 4 imágenes, GIFs de Klipy, previsualizaciones interactivas y envío multipart.
  - Componente resiliente `PixelAvatar` con fallback de iniciales ante caídas o URLs faltantes de ImgBB, sincronizando 80 iconos y 43 banners de MongoDB a PostgreSQL.
  - Decoración de estado `is_following` en miembros sugeridos y búsqueda en Explorar con alternancia reactiva.
  - Visor de imágenes (`ImageViewerModal`) con zoom de rueda del ratón (50%-600%), paneo fluido mediante arrastre de mouse y soporte táctil móvil.
  - Scroll infinito continuo con soporte polimórfico BSON `Date` y cadenas ISO en consultas `$lt` de MongoDB.
  - Modal de zoom para avatar y banner de cabecera en perfiles de usuario.
  - Desplazamiento suave hacia arriba al hacer clic en el encabezado de cualquier vista (`Header`).
- [x] **Fase 13: Publicaciones, Hilos Multinivel de Conversación y Enriquecimiento de Enlaces:**
  - Migración y normalización de fechas `created_at` a tipo nativo BSON `Date` en MongoDB, posicionando inmediatamente los nuevos posts cronológicamente en la cima del feed (`{ created_at: -1 }`).
  - Separación conceptual y estructural de citas (`type: 'quote'`) y respuestas (`type: 'reply'`):
    - Citas: posts independientes con tarjeta de previsualización embebida e incremento de `quotes_count`.
    - Respuestas: vinculadas al árbol de conversación (`root_publication_id`, `thread_ids`), cabecera "En respuesta a @usuario" e incremento de `comments_count`.
  - Visualización integral de hilos conversacionales: recuperación de la cadena de ancestros (`findAncestors`) con línea de conexión vertical retro (`ThreadAncestorCard`) y lista cronológica de respuestas directas.
  - Detección y formato de texto enriquecido (`FormattedText`): enlaces, menciones `@usuario` y hashtags `#tag` destacados en color de marca y clickeables.
  - Previsualizaciones enriquecidas para Twitter/X (vía FxTwitter oEmbed), TikTok, YouTube, Spotify y sitios web con Open Graph.
  - Pantalla retro de advertencia contra phishing (`/external` / `ExternalWarningView`) previa a la redirección a enlaces externos.
- [x] **Fase 14: Enrutamiento SPA en Render, Publicaciones Compartidas, Caché Global, Sub-pestañas de Perfil y Botón Atrás:**
  - Archivo `apps/web/public/_redirects` con regla `/* /index.html 200` y `base: '/'` en `vite.config.ts` para despliegues estáticos en Render sin caídas 404 al recargar subrutas.
  - Rediseño de publicaciones compartidas (`type: 'shared'`): encabezado con icono retro pixel `<PixelShare />` ("Compartido por @username", sin emojis), remoción de avatar y acciones del repostero, despliegue del contenido original y navegación directa hacia el post compartido.
  - Población de publicación destino (`populateTargetPublications`) en respuestas, corrigiendo el fallback a `@usuario`.
  - Filtrado del timeline principal de inicio (`/publications`): despliegue exclusivo de publicaciones directas y citas (`['default', 'quote']`), excluyendo respuestas y compartidos.
  - Botones de interacción en publicaciones de mayor tamaño y accesibilidad táctil (`size={20}`, tipografía más legible y padding adecuado).
  - Estrategia de caché en frontend con React Query (`staleTime: 5 min`, `gcTime: 30 min`) para navegación instantánea entre vistas.
  - Exclusión estricta de usuarios seguidos y del propio usuario en el widget "A quién seguir".
  - 3 sub-pestañas en la vista de perfil (`ProfileView`): "Publicaciones" (posts, citas y compartidos), "Respuestas" (respuestas de conversación) y "Me gusta" (publicaciones a las que el usuario dio upvote con filtrado `liked_by`).
  - Botón de retroceso `<ArrowLeft />` unificado en `Header.tsx` e integración limpia de la cabecera móvil.




- [x] **Fase 15: Ergonomía de Acciones, Identidad de Seguimiento, PWA, Visor Resiliente y Recuperación de Cuenta:**
  - Botones de interacción distribuidos equitativamente a lo largo de toda la fila (`w-full`) en `PublicationActions`, erradicando espacios residuales.
  - Avatares ampliados en timeline (`w-12 h-12`), ancestros (`w-11 h-11`), detalle (`w-14 h-14`) y aside (`w-10 h-10`).
  - Estados iluminados en verde (`#00dc65`) para me gusta, compartir y citar con soporte de alternancia reversible (toggle para desmarcar like o repost al segundo clic).
  - Insignia retro "Te sigue" en perfiles de usuario cuando el perfil visitado sigue a la cuenta activa.
  - Ajuste responsivo ergonómico en la cabecera de perfil en dispositivos móviles.
  - Menú contextual de publicación (copiar enlace, eliminar post) en la vista de detalle `PublicationDetailView`.
  - Redirección preventiva con aviso contra phishing (`ExternalWarningView`) para enlaces en biografía y sitio web de perfiles.
  - Soporte completo de Progressive Web App (PWA): `manifest.webmanifest`, `sw.js` y pestaña "App (PWA)" en Configuración con instalación guiada por sistema operativo y permisos para notificaciones push.
  - Vistas dedicadas de lista de usuarios con scroll infinito para Seguidores (`/:username/followers`) y Siguiendo (`/:username/following`).
  - Persistencia de sesión con refresco transparente mediante JWT Refresh Token (`POST /api/auth/refresh`) ante expiraciones 401.
  - Botones conmutadores de visibilidad (`Eye` / `EyeOff`) en todos los campos de contraseña.
  - Recuperación de cuenta: restablecimiento seguro de contraseña por correo con token temporal (`/reset-password`) y recordatorio de nombre de usuario por correo.
  - Saneamiento multimedia: cuota máxima de 4 adjuntos / 1 GIF por publicación, fallback silencioso de imágenes fallidas en `MediaGrid` y clave aislada `['notifications-infinite-list']` en TanStack Query.
- [x] **Fase 16: Moderación y Panel Admin, PWA Onboarding, Pulido de Chat & Paginación Social:**
  - Diálogo retro modal de onboarding a PWA tras iniciar sesión con redirección directa a la guía de instalación en `/settings?tab=app`, omitido automáticamente si la web ya corre en modo standalone.
  - Resolución del bug de paginación infinita en Seguidores y Siguiendo (`MongoFollowRepository`), consultando la relación temporal exacta por cursor `created_at` del usuario paginado y deduplicación reactiva en el cliente.
  - Tipografía estándar `Inter` (`font-sans`) aplicada uniformemente en el campo de redacción de mensajes directos y en las burbujas de texto del chat.
  - Encabezado unificado de chat con el usuario destinatario y botón de retroceso (`<ArrowLeft />`), erradicando duplicidad de barras de navegación.
  - Contenedor de chat optimizado a la altura del viewport (`overflow-hidden`) con desplazamiento vertical confinado estrictamente al historial de mensajes.
  - Disposición de mensajes anclados al fondo (`mt-auto`) con crecimiento ascendente progresivo y paginación bidireccional de historial con cursor temporal en PostgreSQL (`SELECT ... ORDER BY created_at DESC LIMIT $2`).
  - Ocultamiento de la zona de redacción en timeline en dispositivos móviles (`hidden md:block`), canalizando la creación de posts exclusivamente mediante el botón flotante móvil.
  - Supresión preventiva del botón flotante en vistas de Configuración, Mensajes y Panel de Administración (`/settings`, `/chats`, `/admin`).
  - Pantalla exclusiva de Administración (`/admin` / `AdminView`) con pestañas retro pixel de Métricas, Ajustes Globales, Gestión de Usuarios y Moderación de Publicaciones, respaldada por `AdminGuard` y suite de pruebas en Vitest.
  - Kill-switches globales: desactivación temporal de creación de publicaciones, bloqueo de edición de perfiles y suspensión de nuevos registros.
  - Acciones de moderación: suspensión y reactivación de cuentas de usuario, y eliminación forzada de publicaciones por administradores.
  - Ajuste ergonómico para publicaciones con imagen única en `MediaGrid`: ancho acoplado naturalmente con `object-contain` y altura máxima para evitar recortes forzados por aspect-ratio.
- [x] **Fase 17: Identidad Visual Oficial, Control de Sesiones de Administración, Rendimiento NoSQL Batch y URLs Dinámicas de Medios:**
  - Integración del isotipo oficial de Oomfy con fondos transparente y negro en `apps/web/public/assets/`, favicon en `index.html`, icono de inicio para PWA en `manifest.webmanifest` y componente retro `<PixelLogo />`.
  - Corrección de escalado y anti-aliasing en `<PixelLogo />`: eliminación de interpolación nearest-neighbor forzada (`image-rendering: pixelated`) y clases intrusivas, desplegando los bordes y curvas vectoriales del isotipo de forma nítida, suave y completa sin recortes visuales.
  - Nueva directiva de control global en Administración: desactivación temporal del inicio de sesión (`disable_signins`) en `SystemSettings` y bloqueo con `ForbiddenError` para usuarios no administradores.
  - Desconexión masiva de sesiones (`POST /api/admin/sessions/revoke-all` y `AdminSessionService`) para expulsar a todos los usuarios de la plataforma en situaciones de emergencia o mantenimiento crítico.
  - Revocación de sesiones por usuario (`POST /api/admin/users/:id/revoke-sessions`) con botón ergonómico de confirmación modal en la pestaña de usuarios de administración (`AdminUserRow`).
  - Erradicación total del cuello de botella N+1 en las listas sociales de seguidores y seguidos (`FollowService`), sustituyendo 40 consultas secuenciales por 2 consultas agrupadas por lotes (`findManyByIds` y `filterFollowing`).
  - Saneamiento del indicador `is_following` en listas sociales: normalización estricta de identificadores BSON UUID a strings y consulta bidireccional (campos raíz y embebidos `'follower.id'` / `'followed.id'`), asegurando que los usuarios ya seguidos muestren fehacientemente "Siguiendo" en lugar de "Seguir".
  - Paginación secuencial por `offset` en seguidores y seguidos (`FollowListView`, `FollowController`, `MongoFollowRepository` y `FollowService`), resolviendo el bloqueo de paginación que ocurría cuando decenas de registros compartían la misma marca de tiempo idéntica en MongoDB.
  - Creación de índices compuestos en MongoDB (`MongoMigrationRunner`) sobre `publications` (`{ type: 1, created_at: -1 }`, `{ 'author.username': 1, created_at: -1 }`, `{ 'author.id': 1, type: 1 }`) y `upvotes` (`{ user_id: 1, publication_id: 1 }`).
  - Redirección dinámica de fotos de perfil y portadas (`/api/members/:username/icon` y `/api/members/:username/banner` con HTTP 302 y `Cache-Control: public, max-age=300`) con caché en memoria e invalidación reactiva en `ProfileService`, desacoplando las publicaciones históricas de mutaciones en los avatares.
  - Utilidad cliente `resolveMediaUrl` con reglas de reescritura en `_redirects` para consumo homogéneo tanto en desarrollo como en despliegues sobre Render.
- [x] **Fase 18: Sincronización Cross-Collection de Datos de Usuario, Aislamiento del Modal de Edición y Avatar en Citas:**
  - Servicio desacoplado `UserSyncService`, aislamiento de `EditProfileModal`, invalidación reactiva tras editar y `<PixelAvatar />` en citas.
- [x] **Fase 19: Unificación de Esquema 'members', Preservación de Medios, Recortador Universal, Cierre de Sesión Móvil y Gestión de Roles:**
  - **Sincronización de esquema PostgreSQL & MongoDB a `members`:** Migración formal `003_rename_oomfy_to_members.sql` para renombrar la tabla `oomfy` e índices a `members`, con vista de compatibilidad retro `CREATE OR REPLACE VIEW oomfy AS SELECT * FROM members;` y actualización de todas las consultas SQL en repositorios y servicios.
  - **Corrección de preservación de medios y conflicto de rutas en perfil:** Solución del borrado involuntario de avatar y banner al guardar datos no relacionados, y erradicación del error `Updating the path 'name' would create a conflict at 'name'` en MongoDB asegurando exclusión mutua estricta entre `$set` y `$setOnInsert` en `MongoMemberRepository.createOrUpdate`. Construcción dinámica y parametrizada en SQL en `ProfileService`.
  - **Sincronización exhaustiva de redundancias NoSQL (PEAA / POSAD):** Desacoplamiento de `UserSyncService` y creación de `CrossCollectionSyncRepository` para propagar nombre, avatar, portada, username y rol en `publications.author`, `publications.target_publication.author`, `follows` y `notifications.sender`.
  - **Recortador de imágenes universal (Image Cropper Retro Pixel):** Creación de `ImageCropService`, modal interactivo `<ImageCropperModal />`, `<ImageCropperControls />` y hook de cola `useImageCropQueue` con soporte para arrastre/pan, zoom dinámico y ratios (1:1, 3:1, 16:9, libre), integrado en edición de perfil (avatar y banner), creador de publicaciones y respuestas.
  - **Cierre de sesión en Configuración:** Incorporación de `<LogoutSection />` en `/settings` con confirmación modal para smartphones y refactorización modular de `SettingsView.tsx` (de 479 líneas a 73 líneas).
  - **Panel de usuarios de administración avanzado:** Selector de roles interactivo (`AdminUserRow`) para promover a administradores, mods, testers o members con sincronización inmediata, y barra de filtros multicriterio (`<AdminUserFiltersBar />`) por texto, rol, estado y fechas de creación respaldada por `AdminUserQueryBuilder`.
- [x] **Fase 20: Recortador de Selección Libre, Sincronización Asíncrona en Servidor, Caché Instantánea de Publicaciones y Refresco Gestual:**
  - **Recortador de selección libre y manipulable:** Hook `useCropBox` y componente `CropBoxView` con 8 tiradores de redimensionamiento (`nw`, `n`, `ne`, `e`, `se`, `s`, `sw`, `w`), arrastre interior, rejilla de composición de tercios y botón "Toda la imagen" (`selectAll()`) para encuadrar la imagen completa sin recortes forzados, procesado a resolución nativa por `ImageCropService.cropFromRect`.
  - **Sincronización desacoplada en segundo plano (POSAD Task Dispatcher):** Infraestructura `BackgroundTaskDispatcher` con ejecución microtask no bloqueante. Los controladores de perfil (`ProfileService`), configuración (`SettingsService`) y administración (`AdminUserService`) responden inmediatamente al cliente con estado 200 OK tan pronto se actualiza la entidad principal en `members`, ejecutando la sincronización cross-collection en segundo plano (`UserSyncService`) para una experiencia de usuario instantánea.
  - **Caché y navegación instantánea a detalle de publicación (PEAA Identity Map):** Servicio `PublicationCacheService` con mapa de previsualización desacoplado y datos provisionales (`placeholderData`) en `PublicationDetailView`. Al hacer clic en un post del feed, la publicación y su ancestro directo se muestran inmediatamente con 0 ms de retraso, disparando automáticamente la carga de respuestas e hilos en segundo plano sin requerir ninguna acción ni clic adicional del usuario.
  - **Carga de hilo y paginación ascendente (Scroll Up Thread Pagination):** Integración del componente modular `<ThreadAncestorsList />` y endpoints en backend (`GET /publications/:id` con `ancestors_limit` y `GET /publications/:id/ancestors?before_id=...`). Al ingresar a una publicación de un hilo se cargan los ancestros inmediatos superiores; si el hilo es largo, se muestra el indicador y botón retro pixel *"Mostrar publicaciones anteriores del hilo (quedan X)"*, con soporte de auto-carga mediante `IntersectionObserver` al hacer scroll hacia arriba y preservación precisa de la posición de scroll (`scrollBy`).
  - **Pull-to-Refresh móvil y botón de refresco en PC:** Hook gestual con física elástica `usePullToRefresh`, indicador visual retro pixel `<PullToRefresh />` y botón de actualización en cabecera `<Header />` con icono giratorio animado integrado en `HomeView`, `ProfileView`, `NotificationsView` y `PublicationDetailView`.
- [x] **Fase 21: Encuestas, Guardados con Carpetas, Emotes Personales, Temas, Multimedia, Notificaciones Agrupadas y Portabilidad:**
  - Límite de 1.024 caracteres (sin límite para admins autenticados), encuestas (`poll_votes`), guardados privados con carpetas (`BookmarksView`), colección personal de hasta 6 emotes + importación (`EmoteService`), temas personalizados (`ThemeSettingsSection`), advertencias multimedia + pestaña `Multimedia`, pronombres, modo invisible, bloqueo bidireccional, portabilidad/borrado de cuenta y embeds de Wikipedia y AniList/MyAnimeList.
- [x] **Fase 22: Timeline "Para ti" (Fase 1 + Fase 2 con Upstash Redis) y Scroll Infinito:**
  - Patrón `TimelineStrategy` con orden `Para ti | Global | Siguiendo` por defecto, onboarding de 3–5 temas, clasificación automática, `UpstashForYouCacheAdapter`, tracking de vistos en lotes (`POST /timeline/views`) y paginación infinita continua (`ForYouBackfillHelper`).
- [x] **Fase 23: Restricciones para Invitados, Registro por Invitación (`/invites`), Badges Estilo Discord e Idempotencia UUID:**
  - Bloqueo de timelines e interacciones para invitados, formulario de acceso en `/` y vistas acotadas en perfiles (5 posts) y publicaciones sin respuestas.
  - Registro por invitación (`invite_only_signups`), vista dedicada `/invites` en `Navbar` y `MobileSideDrawer`, cooldown configurable y trazabilidad invitador/invitado.
  - Badges estilo Discord (`Administrador`, `Moderador`, `Miembro`, `BETA TESTER`, `DE LOS PRIMEROS`) con tooltips accesibles (`popover="hint"`, `interestfor`, CSS Anchor Positioning).
  - Persistencia canónica BSON UUID en las 18 colecciones MongoDB y sincronización completa de cambios de username (`mongo-uuid-persistence-idempotency.test.ts`).
