import { useCallback, useMemo, useState } from 'react';
import { CreatePollInput, LIMITS } from '@oomfy/shared';

function parseBoundedInt(raw: string, max: number): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  return Math.min(max, Math.max(0, Number.parseInt(digits, 10)));
}

export function usePollComposer() {
  const [isEnabled, setIsEnabled] = useState(false);
  const [options, setOptions] = useState<string[]>(['', '']);
  const [durationMinutes, setDurationMinutes] = useState<number>(LIMITS.POLL_DURATION_DEFAULT_MINUTES);
  const [touched, setTouched] = useState(false);

  const hours = Math.floor(durationMinutes / 60);
  const minutes = durationMinutes % 60;

  const setHours = useCallback((raw: string) => {
    const h = parseBoundedInt(raw, 24);
    setDurationMinutes((prev) => {
      const rem = h === 24 ? 0 : prev % 60;
      return h * 60 + rem;
    });
  }, []);

  const setMinutes = useCallback((raw: string) => {
    const m = parseBoundedInt(raw, 59);
    setDurationMinutes((prev) => {
      const h = Math.floor(prev / 60);
      return h === 24 ? 1440 : h * 60 + m;
    });
  }, []);

  const applyPreset = useCallback((totalMinutes: number) => {
    setDurationMinutes(
      Math.min(LIMITS.POLL_DURATION_MAX_MINUTES, Math.max(LIMITS.POLL_DURATION_MIN_MINUTES, totalMinutes))
    );
  }, []);

  const addOption = useCallback(() => {
    setOptions((prev) => (prev.length >= LIMITS.POLL_OPTIONS_MAX ? prev : [...prev, '']));
  }, []);

  const removeOption = useCallback((index: number) => {
    setOptions((prev) => (prev.length <= LIMITS.POLL_OPTIONS_MIN ? prev : prev.filter((_, i) => i !== index)));
  }, []);

  const updateOption = useCallback((index: number, value: string) => {
    setOptions((prev) =>
      prev.map((opt, i) => (i === index ? value.slice(0, LIMITS.POLL_OPTION_TEXT_MAX) : opt))
    );
  }, []);

  const validationError = useMemo(() => {
    if (!isEnabled) return null;
    if (options.length < LIMITS.POLL_OPTIONS_MIN || options.length > LIMITS.POLL_OPTIONS_MAX) {
      return `Agrega entre ${LIMITS.POLL_OPTIONS_MIN} y ${LIMITS.POLL_OPTIONS_MAX} opciones.`;
    }
    if (options.some((opt) => !opt.trim())) {
      return 'Completa todas las opciones de la encuesta.';
    }
    if (durationMinutes < LIMITS.POLL_DURATION_MIN_MINUTES) {
      return `La duración mínima es de ${LIMITS.POLL_DURATION_MIN_MINUTES} minutos.`;
    }
    if (durationMinutes > LIMITS.POLL_DURATION_MAX_MINUTES) {
      return 'La duración máxima es de 1 día (24 horas).';
    }
    return null;
  }, [isEnabled, options, durationMinutes]);

  const toPayload = useCallback((): CreatePollInput | null => {
    if (!isEnabled || validationError) return null;
    return { options: options.map((o) => o.trim()), duration_minutes: durationMinutes };
  }, [isEnabled, validationError, options, durationMinutes]);

  const reset = useCallback(() => {
    setIsEnabled(false);
    setOptions(['', '']);
    setDurationMinutes(LIMITS.POLL_DURATION_DEFAULT_MINUTES);
    setTouched(false);
  }, []);

  const toggle = useCallback(() => {
    setIsEnabled((prev) => {
      if (prev) {
        setOptions(['', '']);
        setDurationMinutes(LIMITS.POLL_DURATION_DEFAULT_MINUTES);
        setTouched(false);
      }
      return !prev;
    });
  }, []);

  return {
    isEnabled, options, durationMinutes, hours, minutes, touched,
    isValid: !isEnabled || validationError === null,
    validationError, setHours, setMinutes, applyPreset,
    addOption, removeOption, updateOption,
    markTouched: () => setTouched(true),
    toPayload, toggle, reset,
  };
}
