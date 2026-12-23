import { ResendMailerAdapter } from '../../infrastructure/adapters/ResendMailerAdapter.js';
import { escapeHtml } from '../../utils/HtmlEscapeHelper.js';

export interface PasskeyAlertRecipient {
  email?: string;
  username: string;
  name?: string;
}

export class PasskeySecurityAlertHelper {
  public static async notifyPasskeyChange(
    user: PasskeyAlertRecipient,
    action: 'added' | 'removed',
    passkeyName?: string | null
  ): Promise<void> {
    if (!user.email) return;

    const safeName = escapeHtml(user.name || user.username);
    const safeLabel = escapeHtml(passkeyName || 'Passkey sin nombre');
    const isAdded = action === 'added';
    const subject = isAdded
      ? 'Se añadió una nueva Passkey a tu cuenta de Oomfy'
      : 'Se eliminó una Passkey de tu cuenta de Oomfy';
    const bodyText = isAdded
      ? `Se registró una nueva Passkey (<strong>${safeLabel}</strong>) en tu cuenta.`
      : `Se eliminó una Passkey (<strong>${safeLabel}</strong>) de tu cuenta.`;

    try {
      await ResendMailerAdapter.send({
        to: user.email,
        subject,
        html:
          `<div style="font-family:monospace;background:#141414;color:#fff;padding:20px;border:2px solid #00dc65;">` +
          `<h2 style="color:#00dc65;">Aviso de seguridad</h2>` +
          `<p>Hola ${safeName},</p>` +
          `<p>${bodyText}</p>` +
          `<p style="font-size:12px;color:#ccc;">Si no fuiste tú, cambia tu contraseña inmediatamente y revisa tus sesiones activas en Configuración → Seguridad.</p>` +
          `</div>`,
      });
    } catch {
      console.warn(JSON.stringify({ level: 'warn', event: 'passkey_security_alert_failed', action }));
    }
  }
}
