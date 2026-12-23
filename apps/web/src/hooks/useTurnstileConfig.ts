import { useEffect, useState } from 'react';
import { PublicSignupConfig } from '@oomfy/shared';
import { getTurnstileSiteKey, setRuntimeTurnstileSiteKey } from '../config/turnstile.js';
import { resolveApiBaseUrl } from '../utils/apiBase.js';

export function useTurnstileConfig() {
  const [siteKey, setSiteKey] = useState<string>(() => getTurnstileSiteKey());
  const [config, setConfig] = useState<PublicSignupConfig | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`${resolveApiBaseUrl(false)}/auth/signup-config`, { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { data?: PublicSignupConfig } | null) => {
        if (!active || !json?.data) return;
        setConfig(json.data);
        const key = json.data.turnstile_site_key?.trim();
        if (key) {
          setRuntimeTurnstileSiteKey(key);
          setSiteKey(key);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return { siteKey, config, isEnabled: Boolean(siteKey && config?.turnstile_enabled !== false) };
}
