const DISPOSABLE_EMAIL_DOMAINS = new Set<string>([
  '10minutemail.com', '10minutemail.net', 'burnermail.io', 'dispostable.com',
  'dropmail.me', 'emailondeck.com', 'fakeinbox.com', 'getairmail.com',
  'getnada.com', 'grr.la', 'guerrillamail.com', 'guerrillamail.net',
  'guerrillamail.org', 'guerrillamailblock.com', 'harakirimail.com', 'inboxkitten.com',
  'jetable.org', 'mail-temporaire.fr', 'mailcatch.com', 'maildrop.cc',
  'mailinator.com', 'mailinator.net', 'mailnesia.com', 'mintemail.com',
  'mohmal.com', 'mytemp.email', 'sharklasers.com', 'spam4.me',
  'spamgourmet.com', 'temp-mail.io', 'temp-mail.org', 'tempail.com',
  'tempinbox.com', 'tempmail.com', 'tempmail.net', 'tempmailo.com',
  'tempr.email', 'throwawaymail.com', 'trashmail.com', 'trashmail.net',
  'yopmail.com', 'yopmail.fr', 'yopmail.net',
]);

export class DisposableEmailGuard {
  public static isDisposableEmail(email: string): boolean {
    if (typeof email !== 'string') return false;
    const atIndex = email.lastIndexOf('@');
    if (atIndex === -1 || atIndex === email.length - 1) return false;
    const domain = email.slice(atIndex + 1).trim().toLowerCase();
    if (!domain) return false;

    const parts = domain.split('.');
    for (let i = 0; i < parts.length - 1; i++) {
      const candidate = parts.slice(i).join('.');
      if (DISPOSABLE_EMAIL_DOMAINS.has(candidate)) return true;
    }
    return false;
  }
}
