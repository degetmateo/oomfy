import { useCallback, useRef } from 'react';
import { generateIdempotencyKey } from '../utils/idempotencyKey.js';

interface IdempotencyKeyState {
  signature: string | undefined;
  key: string;
}

export function useIdempotencyKey(prefix: string, signature?: string) {
  const stateRef = useRef<IdempotencyKeyState>({
    signature,
    key: generateIdempotencyKey(prefix),
  });

  if (signature !== undefined && stateRef.current.signature !== signature) {
    stateRef.current = {
      signature,
      key: generateIdempotencyKey(prefix),
    };
  }

  const getKey = useCallback((): string => stateRef.current.key, []);

  const rotate = useCallback((): string => {
    const next = generateIdempotencyKey(prefix);
    stateRef.current = { signature: stateRef.current.signature, key: next };
    return next;
  }, [prefix]);

  return { getKey, rotate };
}
