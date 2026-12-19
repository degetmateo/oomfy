# ADR-001: Separación de Raíz de Interfaces Desktop y Mobile sobre MVC Compartido

## Status
Accepted

## Date
2026-12-19

## Context
El frontend de Oomfy (`apps/web`) concentraba la experiencia de escritorio y la móvil dentro de un único árbol de layout y vistas (`AppLayout`, `Header`, `HomeView`, `ExploreView`, etc.), diferenciando comportamientos mediante clases responsivas (`hidden md:flex`, `md:hidden`), condicionales por `useMediaQuery` y props híbridas. A medida que ambas superficies divergieron (barra inferior + drawer + FAB + `PullToRefresh` + `useTabSwipe` + `useVirtualKeyboard` en móvil; barra lateral `Navbar` + `Aside` + compositor inline + chat dividido redimensionable en escritorio), mantener todas las variantes en los mismos componentes aumentaba la complejidad, el riesgo de regresiones cruzadas y el tamaño del chunk inicial.

En paralelo, `apps/web` ya mantenía desacoplados los modelos (`src/models/`), controladores (`src/controllers/`), servicios (`src/services/`), stores (`src/stores/`) y hooks de dominio (`src/hooks/`), además de haber validado un split dual exitoso en `/chats` (Hito 83).

## Decision
Separar de raíz las interfaces **Desktop (`>= 768px`)** y **Mobile (`< 768px`)** dentro de la misma SPA en `apps/web/src/interfaces/`:

- **`interfaces/core/`:** `interfaceMode.ts` (breakpoints `768px` / `1024px`, `resolveInterfaceMode()` con fallback seguro a `'desktop'` cuando `window.matchMedia` no existe o falla, y precarga de bundle), `InterfaceModeContext.tsx` (sincronización de `document.documentElement.dataset.interface`, limpieza de estado transitorio móvil al pasar a desktop), `InterfaceRouter.tsx` (code-splitting `React.lazy` de `DesktopApp` y `MobileApp`), `InterfaceRoutes.tsx` (contrato único tipado `InterfaceViewRegistry` y `<ProtectedRoute>` idéntico en ambas superficies) y `SharedGlobalOverlays.tsx`.
- **`interfaces/shared/` + `hooks/use*ViewModel.ts`:** lógica MVC y bloques presentacionales factorizados para Inicio, Explorar, Notificaciones, Perfil, Guardados, Detalle de Publicación y Configuración.
- **`interfaces/desktop/`:** `DesktopApp`, `DesktopLayout`, `DesktopHeader`, `DesktopGuestBanner` y 9 vistas `Desktop*View` (sin importar `MobileBottomNav`, `MobileSideDrawer`, `MobileFloatingButton`, `PullToRefresh` ni `useVirtualKeyboard`). Desktop compacto (`768px–1023px`) se mantiene en 2 columnas sin `Aside` y conserva el botón `Conectados` en header.
- **`interfaces/mobile/`:** `MobileApp`, `MobileLayout`, `MobileHeader`, `MobileGuestBanner` y 9 vistas `Mobile*View` (sin importar `Navbar`, `Aside` ni `DesktopChatsView`). Controles de cabecera con área táctil mínima `44×44px` (`min-w-[44px] min-h-[44px]`) y safe-area insets.
- **Estado persistente por encima del split:** `QueryClientProvider`, `RealtimeBridge`, `BrowserRouter`, `InterfaceModeProvider`, `RadioRuntimeHost` y `SharedGlobalOverlays` viven sobre `InterfaceRouter`, preservando sesión, Socket.IO, `IdentityMap` MVC y reproducción de Radio Oomfy al redimensionar.
- **Compatibilidad incremental:** `components/layout/AppLayout.tsx`, `components/layout/Header.tsx` y las vistas en `src/views/` actúan como dispatchers livianos sobre `useInterfaceMode()`; `Header.tsx` conserva su render standalone cuando se monta fuera de `InterfaceModeProvider`.

## Alternatives Considered

### Mantener una sola interfaz 100% responsive en CSS/Tailwind
- **Pros:** Menor reorganización de carpetas inicial.
- **Cons:** Mezcla lógica y DOM incompatibles (teclado virtual móvil, gestos swipe, drawer, compositor inline vs FAB, paneles fijos), obliga a descargar ambas experiencias en el chunk principal y multiplica condicionales en cada vista.
- **Rejected:** Contradice la necesidad de evolucionar Desktop y Mobile con ergonomía independiente.

### Dos aplicaciones Vite / despliegues separados (`m.oomfy.online` vs `oomfy.online`)
- **Pros:** Aislamiento total de build y despliegue.
- **Cons:** Duplicación de CORS, cookies `__Secure-refresh_token`, Service Worker/VAPID, SEO canonical, configuración de Render y pérdida de transición fluida al redimensionar la ventana o usar pantallas plegables/tablets.
- **Rejected:** Añade costo operativo y de seguridad sin beneficios reales frente a code-splitting en una misma SPA.

## Consequences

### Positivas
- Desktop y Mobile pueden evolucionar de forma aislada con `<= ~100 LOC` por archivo y reutilización explícita en `interfaces/shared/` + ViewModels MVC.
- Un único `InterfaceRoutes` evita deriva de permisos (`<ProtectedRoute>`) entre superficies.
- El bundle de entrada se redujo en más de la mitad y desapareció la advertencia de Rollup por chunks `> 500 kB`.

### Trade-offs / Límites
- Las vistas secundarias (`TopicHubView`, `InvitesView`, `AdminView`, `ModerationView`, `FollowListView`, `PublicationInteractionsView`) siguen compartiendo implementación por defecto en `InterfaceRoutes`, listas para especializarse vía `InterfaceViewRegistry` cuando requieran divergencia visual.
- `PublicationDetailBody` queda como chunk compartido perezoso (`360.25 kB`) consumido por ambas superficies.

### Medición de Bundle (`pnpm build:web`, Vite 6.4.5)

| Asset | Baseline (antes) | Hito 95 (después) | Cambio |
|---|---:|---:|---:|
| `dist/assets/index-*.js` | 664.48 kB (192.50 kB gzip) | 295.98 kB (95.08 kB gzip) | -55.5% (-50.6% gzip) |
| `dist/assets/index-*.css` | 78.11 kB (14.85 kB gzip) | 78.10 kB (14.85 kB gzip) | -0.01 kB (0% gzip) |
| `dist/assets/DesktopApp-*.js` | — | 43.05 kB (12.95 kB gzip) | Nuevo chunk lazy |
| `dist/assets/MobileApp-*.js` | — | 37.77 kB (11.67 kB gzip) | Nuevo chunk lazy |
| `dist/assets/DesktopHeader-*.js` | — | 2.34 kB (1.12 kB gzip) | Nuevo chunk lazy |
| `dist/assets/MobileHeader-*.js` | — | 2.26 kB (1.10 kB gzip) | Nuevo chunk lazy |
| `dist/assets/PublicationDetailBody-*.js` | — | 360.25 kB (97.10 kB gzip) | Nuevo chunk compartido |
| `dist/assets/PullToRefresh-*.js` | — | 8.23 kB (3.03 kB gzip) | Nuevo chunk lazy móvil |
