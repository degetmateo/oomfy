import type { LegalSection } from './privacyContent.js';

export const TERMS_CONTENT: { title: string; updatedAt: string; description: string; sections: LegalSection[] } = {
  title: 'Términos y Condiciones',
  updatedAt: 'Última actualización: diciembre de 2026',
  description: 'Términos y Condiciones de uso de la red social Oomfy: acceso, registro por invitación, contenido generado por usuarios, insignias (badges), recomendaciones y moderación.',
  sections: [
    {
      heading: '1. Aceptación de los términos y acceso a la plataforma',
      paragraphs: [
        'Al registrarte, iniciar sesión o continuar utilizando Oomfy (https://oomfy.online), aceptas estos Términos y Condiciones y nuestra Política de Privacidad. Si no estás de acuerdo con cualquiera de sus disposiciones, debes dejar de utilizar la plataforma y cerrar tu sesión.',
        'El acceso completo a las timelines ("Para ti", "Global" y "Siguiendo"), búsqueda, hilos completos y respuestas, listas de interacciones, guardados, chats e invitaciones requiere una cuenta verificada con sesión iniciada. Los visitantes sin sesión iniciada tienen acceso limitado únicamente a los datos básicos de un perfil junto con sus últimas 5 publicaciones o a la vista básica de una publicación individual sin respuestas.',
      ],
    },
    {
      heading: '2. Registro, invitaciones, cuenta y seguridad',
      paragraphs: [
        'Para abrir una cuenta debes proporcionar un correo electrónico válido que deberá ser verificado, elegir un nombre de usuario (@username) único compuesto exclusivamente por letras del alfabeto inglés, números y guiones bajos, y establecer una contraseña de al menos 8 caracteres.',
        'Cuando la plataforma opere en modo de registro por invitación, será obligatorio ingresar un código de invitación válido emitido por un administrador o por un miembro autorizado desde la sección /invites. La generación de códigos por miembros está sujeta a los límites y tiempos de enfriamiento (cooldown) configurados por administración. Queda prohibida la venta, automatización o abuso de códigos de invitación; Oomfy puede revocar códigos no utilizados o desactivar esta función en cualquier momento.',
        'Eres responsable de la actividad realizada desde tu cuenta y de custodiar tus dispositivos. Te recomendamos revisar periódicamente tus sesiones abiertas en Configuración > Sesiones y cerrar aquellas que no reconozcas.',
      ],
    },
    {
      heading: '3. Contenido generado por el usuario (UGC), encuestas y emotes',
      paragraphs: [
        'Conservas todos los derechos sobre los textos, imágenes, GIFs, encuestas, emotes personalizados y enlaces que publiques en Oomfy. Garantizas que cuentas con los derechos o permisos necesarios sobre dicho material y debes etiquetar con advertencia visual todo contenido sensible o spoiler cuando corresponda.',
        'Los emotes personalizados (hasta 6 por usuario en tu colección personal) están sujetos a las normas de propiedad intelectual y convivencia. Al publicar contenido en espacios públicos de Oomfy, nos otorgas una licencia mundial, no exclusiva y gratuita para alojarlo, procesarlo, clasificarlo temáticamente para recomendaciones y mostrarlo en timelines, perfiles, citas, vistas previas Open Graph y sitemaps públicos mientras permanezca activo.',
      ],
    },
    {
      heading: '4. Insignias (badges), roles y normas de conducta',
      paragraphs: [
        'Las cuentas con roles especiales o distinciones muestran insignias visuales junto al nombre de usuario y en su perfil, incluyendo insignias de rol (Administrador, Moderador) e insignias especiales otorgadas discrecionalmente por administración (como "BETA TESTER" o "DE LOS PRIMEROS"). Estas insignias pueden cumplir fines identificativos o habilitar funciones específicas y pueden ser concedidas o retiradas por el equipo administrativo.',
        'Queda estrictamente prohibido utilizar publicaciones, perfiles, encuestas, emotes o chats privados para difundir material ilegal, acoso, amenazas, discurso de odio, suplantación de identidad o roles, spam automatizado, doxxing, phishing o enlaces maliciosos, así como intentar eludir controles de acceso, cooldowns, bloqueos entre usuarios o suplantar tokens de sesión.',
      ],
    },
    {
      heading: '5. Bloqueos, reportes, moderación y eliminación de cuenta',
      paragraphs: [
        'Los usuarios pueden bloquear a otras cuentas (impidiendo de forma bidireccional seguirse, interactuar, citar o enviarse mensajes) y reportar publicaciones, perfiles o mensajes de chat que incumplan estas normas. El equipo de moderación y administración podrá eliminar contenido infractor o suspender cuentas de forma temporal o definitiva.',
        'Oomfy podrá habilitar medidas técnicas temporales que limiten registros, exijan código de invitación, deshabiliten ediciones de perfil o pausen nuevas publicaciones para proteger la estabilidad del servicio. Asimismo, puedes exportar tus datos o eliminar tu cuenta de forma permanente e irreversible desde Configuración > Cuenta.',
      ],
    },
    {
      heading: '6. Disponibilidad y modificaciones',
      paragraphs: [
        'Oomfy se ofrece "tal cual" y "según disponibilidad", sin garantía de funcionamiento ininterrumpido sobre servicios de terceros (alojamiento multimedia externo, caché efímera en Redis, envío de correos, notificaciones push o embeds externos).',
        'Podemos actualizar estos términos o la Política de Privacidad para reflejar mejoras técnicas o requisitos legales. Cuando se realicen cambios relevantes, notificaremos a los usuarios registrados para recabar su aceptación al continuar usando la aplicación.',
      ],
    },
  ],
};
