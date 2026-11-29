import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { PullToRefresh } from './PullToRefresh.js';
import { ViewActivityProvider } from '../../contexts/ViewActivityContext.js';

function dispatchTouch(
  target: EventTarget,
  type: 'touchstart' | 'touchmove' | 'touchend',
  clientX: number,
  clientY: number
) {
  const evt = new Event(type, { cancelable: true, bubbles: true }) as unknown as TouchEvent;
  const points = type === 'touchend' ? [] : [{ identifier: 1, clientX, clientY }];
  Object.defineProperty(evt, 'touches', { value: points });
  Object.defineProperty(evt, 'changedTouches', {
    value: [{ identifier: 1, clientX, clientY }],
  });
  target.dispatchEvent(evt);
  return evt;
}

describe('PullToRefresh Component', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    Object.defineProperty(document.documentElement, 'scrollTop', { configurable: true, value: 0 });
    Object.defineProperty(document.body, 'scrollTop', { configurable: true, value: 0 });
    (window as any).visualViewport = { scale: 1 };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('transitions through pulling -> ready -> refreshing -> settling -> unmounted without altering flow layout', async () => {
    vi.useFakeTimers();
    let resolveRefresh!: () => void;
    const onRefresh = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveRefresh = res;
        })
    );

    const { container } = render(
      <PullToRefresh onRefresh={onRefresh}>
        <main data-testid="feed-content">Feed content</main>
      </PullToRefresh>
    );

    const rootEl = container.firstElementChild as HTMLElement;
    const childEl = screen.getByTestId('feed-content');

    // Idle: no indicator overlay, child has no transform wrapper
    expect(container.querySelector('[data-ptr-status]')).toBeNull();
    expect(childEl.parentElement).toBe(rootEl);

    // Pull below threshold -> "Desliza para actualizar"
    act(() => {
      dispatchTouch(rootEl, 'touchstart', 50, 10);
      dispatchTouch(rootEl, 'touchmove', 50, 50);
    });
    expect(container.querySelector('[data-ptr-status="pulling"]')).toBeInTheDocument();
    expect(screen.getByText('Desliza para actualizar')).toBeInTheDocument();
    const overlay = container.querySelector('[data-ptr-status]') as HTMLElement;
    expect(overlay.className).toContain('absolute');
    expect(overlay.className).toContain('pointer-events-none');

    // Pull past threshold -> "Suelta para actualizar"
    act(() => {
      dispatchTouch(rootEl, 'touchmove', 50, 200);
    });
    expect(container.querySelector('[data-ptr-status="ready"]')).toBeInTheDocument();
    expect(screen.getByText('Suelta para actualizar')).toBeInTheDocument();

    // Release -> "Actualizando..." + aria-live status announcement
    act(() => {
      dispatchTouch(rootEl, 'touchend', 50, 200);
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-ptr-status="refreshing"]')).toBeInTheDocument();
    expect(screen.getByText('Actualizando...')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Actualizando contenido...');

    // Finish refresh + minRefreshDurationMs (300ms) -> settling
    await act(async () => {
      vi.advanceTimersByTime(300);
      resolveRefresh();
      await Promise.resolve();
    });
    expect(container.querySelector('[data-ptr-status="settling"]')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('');

    // Settle duration (220ms) -> unmounted (idle)
    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(container.querySelector('[data-ptr-status]')).toBeNull();
  });

  it('disables pull-to-refresh when ViewActivityProvider marks the view inactive', () => {
    const onRefresh = vi.fn();

    const { container } = render(
      <ViewActivityProvider isActive={false} viewKey="/">
        <PullToRefresh onRefresh={onRefresh}>
          <div>Inactive cached view</div>
        </PullToRefresh>
      </ViewActivityProvider>
    );

    const rootEl = container.firstElementChild as HTMLElement;
    act(() => {
      dispatchTouch(rootEl, 'touchstart', 50, 10);
      dispatchTouch(rootEl, 'touchmove', 50, 200);
      dispatchTouch(rootEl, 'touchend', 50, 200);
    });

    expect(container.querySelector('[data-ptr-status]')).toBeNull();
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
