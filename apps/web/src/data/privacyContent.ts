export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export const PRIVACY_CONTENT: { title: string; updatedAt: string; description: string; sections: LegalSection[] } = {
  title: 'Política de Privacidad',
  updatedAt: 'Última actualización: diciembre de 2026',
  description: 'Conoce cómo Oomfy recopila, utiliza, recomienda y protege tus datos de cuenta, invitaciones, publicaciones, chats, sesiones y notificaciones push.',
  sections: [
    {
      heading: '1. Información que recopilamos y trazabilidad de invitaciones',
      paragraphs: [
        'Al crear una cuenta en Oomfy (https://oomfy.online) almacenamos tu identificador único (UUID), nombre para mostrar, nombre de usuario (@username), correo electrónico, estado de cuenta, rol, insignias (badges) asignadas, aceptación de términos y tu contraseña cifrada de forma irreversible mediante hashing (bcrypt).',
        'También guardamos la información pública de tu perfil (biografía, pronombres, ubicación, enlace, avatar, portada, publicación fijada y preferencia de visibilidad en línea), tus publicaciones, citas, compartidos, respuestas, encuestas y votos, "Me gusta", guardados privados con carpetas, emotes personalizados, relaciones de seguimiento, bloqueos, notificaciones, reportes y mensajes directos en chats.',
        'Cuando se utiliza o genera un código de invitación, registramos qué usuario creó el código, la fecha de creación/revocación y qué cuenta se registró con él, permitiendo mostrar el conteo y el listado de usuarios invitados tanto al creador como a administración.',
      ],
    },
    {
      heading: '2. Timeline "Para ti", intereses y caché temporal (Upstash Redis)',
      paragraphs: [
        'Para construir la timeline personalizada "Para ti", Oomfy almacena los temas de interés seleccionados en el onboarding y calcula puntajes internos de afinidad por tema y autor a partir de tus interacciones (me gusta, respuestas, compartidos, citas y tiempo de lectura/visualización reportado en lotes desde la interfaz cuando superan los 3 segundos).',
        'Utilizamos clasificación automática básica sobre el texto y enlaces de publicaciones públicas para asociarles temas y ordenamos los feeds mediante caché efímera de corta duración en Upstash Redis (feed pre-rankeado con expiración de 10-15 minutos, tendencias recientes con expiración de 5 minutos y registro de publicaciones ya vistas con expiración de 7 días para evitar duplicados mientras haya contenido nuevo).',
      ],
    },
    {
      heading: '3. Sesiones, cookies y almacenamiento local (PWA e IndexedDB)',
      paragraphs: [
        'Para mantener tu sesión iniciada utilizamos un access token de corta duración (15 minutos) mantenido en memoria y un refresh token rotativo (hasta 30 días) emitido mediante cookie HttpOnly, Secure y SameSite=None (con respaldo local seguro para entornos de navegador que restrinjan cookies entre dominios), junto con tu dirección IP y agente de usuario (dispositivo/navegador) en la auditoría de sesiones. Puedes consultar o revocar cualquier sesión desde Configuración > Sesiones.',
        'También empleamos almacenamiento local del navegador (localStorage, IndexedDB con caché local SWR de 24 horas e historial en caché del Service Worker para imágenes) para recordar tu tema visual, pestaña de timeline preferida y acelerar la carga de la PWA. Toda la caché local del usuario se limpia al cerrar sesión.',
      ],
    },
    {
      heading: '4. Notificaciones Push, privacidad en línea y metadatos de imágenes',
      paragraphs: [
        'Si autorizas las notificaciones push, almacenamos el endpoint y las claves criptográficas de suscripción de tu navegador junto con tus preferencias por categoría (mensajes, respuestas, citas, menciones, me gusta, compartidos, seguidores y opciones silenciosas). Al cerrar sesión, la suscripción queda desactivada.',
        'Puedes ocultar tu presencia activa mediante la opción "Modo invisible" en Configuración > Cuenta y bloquear usuarios para impedir cualquier interacción. Toda imagen subida por usuarios se procesa en servidor para eliminar automáticamente metadatos EXIF/IPTC/tEXt/XMP (como ubicación GPS o modelo de cámara). Oomfy bloquea explícitamente el acceso a cámara, micrófono y geolocalización mediante Permissions-Policy.',
      ],
    },
    {
      heading: '5. Servicios de terceros y enlaces externos',
      paragraphs: [
        'Nos integramos con proveedores técnicos específicos: ImgBB para alojar imágenes y emotes previamente sanitizados; Klipy para búsqueda de GIFs; Resend para correos transaccionales de verificación, cambio de correo y recuperación (enmascarando direcciones en logs); Upstash Redis para caché temporal del feed; y vistas previas/embeds de medios (como Spotify, YouTube, TikTok, Twitter/X, Wikipedia o AniList/MyAnimeList).',
        'No vendemos ni alquilamos tus datos personales. Todos los enlaces externos publicados por usuarios pasan por una pantalla preventiva de salida (/external) con atributos rel="ugc nofollow noopener noreferrer".',
      ],
    },
    {
      heading: '6. Visibilidad pública y derechos del usuario (Exportación y Borrado)',
      paragraphs: [
        'El contenido completo de las timelines, búsqueda, respuestas a publicaciones, listas de interacciones, chats privados, guardados, notificaciones, invitaciones y reportes está restringido exclusivamente a usuarios autenticados. Los visitantes sin sesión únicamente pueden ver la cabecera básica de un perfil público junto con sus últimas 5 publicaciones o el contenido básico de una publicación individual sin respuestas (además de tarjetas Open Graph y sitemaps públicos básicos).',
        'Desde la aplicación puedes editar tu perfil, cambiar tu correo electrónico (previa verificación), revocar sesiones, descargar una copia portátil en formato JSON con todos tus datos personales ("Exportar datos") y eliminar permanentemente tu cuenta ("Eliminar cuenta") en Configuración > Cuenta, lo que borra en cascada tus credenciales, sesiones, afinidades, publicaciones, relaciones y medios asociados.',
      ],
    },
  ],
};
