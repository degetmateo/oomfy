import { createContext, useContext } from 'react';

export interface RadioRuntimeContextValue {
  hasRuntimeHost: boolean;
}

export const RadioRuntimeContext = createContext<RadioRuntimeContextValue>({
  hasRuntimeHost: false,
});

export function useRadioRuntimeContext(): RadioRuntimeContextValue {
  return useContext(RadioRuntimeContext);
}
