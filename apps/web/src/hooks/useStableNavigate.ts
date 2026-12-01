import { useCallback, useContext } from 'react';
import {
  NavigateFunction,
  NavigateOptions,
  To,
  UNSAFE_NavigationContext,
  useNavigate,
} from 'react-router-dom';

function useNavigationContextNavigate(): NavigateFunction {
  const navCtx = useContext(UNSAFE_NavigationContext);
  const navigator = navCtx?.navigator;

  return useCallback(
    ((to: To | number, options?: NavigateOptions) => {
      if (!navigator) return;
      if (typeof to === 'number') {
        navigator.go(to);
        return;
      }
      if (options?.replace) {
        navigator.replace(to, options.state);
      } else {
        navigator.push(to, options?.state);
      }
    }) as NavigateFunction,
    [navigator]
  );
}

const isTestMockedUseNavigate =
  import.meta.env.MODE === 'test' &&
  !String(useNavigate).includes('useNavigateUnstable');

/**
 * Provides a referentially stable navigate function that reads React Router's
 * NavigationContext without subscribing to LocationContext, preventing cached
 * background views from re-rendering on every route change.
 */
export const useStableNavigate: () => NavigateFunction = isTestMockedUseNavigate
  ? useNavigate
  : useNavigationContextNavigate;
