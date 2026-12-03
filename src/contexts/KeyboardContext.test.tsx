import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { KeyboardProvider, useKeyboardContext } from './KeyboardContext';

describe('KeyboardContext help overlay tabs', () => {
  it('opens directly to the resources and ai-workflows tabs', () => {
    const { result } = renderHook(() => useKeyboardContext(), {
      wrapper: KeyboardProvider,
    });

    act(() => {
      result.current.openHelpOverlay('resources');
    });
    expect(result.current.helpOverlayTab).toBe('resources');
    expect(result.current.helpOverlayOpen).toBe(true);

    act(() => {
      result.current.openHelpOverlay('ai-workflows');
    });
    expect(result.current.helpOverlayTab).toBe('ai-workflows');
  });
});

describe('KeyboardContext key observers', () => {
  const press = (key: string, target: EventTarget = window, init: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    act(() => { target.dispatchEvent(e); });
    return e;
  };

  it('runs capture observers after shortcut dispatch, even when a shortcut handled the key', () => {
    const { result } = renderHook(() => useKeyboardContext(), { wrapper: KeyboardProvider });
    const order: string[] = [];
    act(() => {
      result.current.registerShortcuts([
        { combo: 'j', description: 'test', context: 'global', handler: () => { order.push('shortcut'); return true; } },
      ]);
      result.current.registerKeyObserver(() => order.push('capture'), 'capture');
    });

    const e = press('j', document.body);

    expect(order).toEqual(['shortcut', 'capture']);
    expect(e.defaultPrevented).toBe(true);
  });

  it('keeps bubble observers away from keys a component stopped', () => {
    const { result } = renderHook(() => useKeyboardContext(), { wrapper: KeyboardProvider });
    const seen: string[] = [];
    act(() => { result.current.registerKeyObserver((e) => seen.push(e.key)); });
    const stopper = document.createElement('div');
    document.body.appendChild(stopper);
    stopper.addEventListener('keydown', (e) => e.stopPropagation());

    press('a', document.body);
    press('b', stopper);
    stopper.remove();

    expect(seen).toEqual(['a']);
  });

  it('stops calling an observer once it is unregistered', () => {
    const { result } = renderHook(() => useKeyboardContext(), { wrapper: KeyboardProvider });
    const seen: string[] = [];
    let unregister = () => {};
    act(() => { unregister = result.current.registerKeyObserver((e) => seen.push(e.key), 'capture'); });

    press('x', document.body);
    act(() => unregister());
    press('y', document.body);

    expect(seen).toEqual(['x']);
  });
});
