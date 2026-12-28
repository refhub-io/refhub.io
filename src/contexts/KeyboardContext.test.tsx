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

describe('KeyboardContext help center: home, sections', () => {
  it('opens on home unless a tab is named, and passes a section along', () => {
    const { result } = renderHook(() => useKeyboardContext(), { wrapper: KeyboardProvider });
    act(() => { result.current.openHelpOverlay(); });
    expect(result.current.helpOverlayTab).toBe('home');
    expect(result.current.helpOverlaySection).toBeUndefined();
    act(() => { result.current.openHelpOverlay('faq', 'how-do-i-share-a-vault'); });
    expect(result.current.helpOverlayTab).toBe('faq');
    expect(result.current.helpOverlaySection).toBe('how-do-i-share-a-vault');
  });

  it('the ? toggle opens on home', () => {
    const { result } = renderHook(() => useKeyboardContext(), { wrapper: KeyboardProvider });
    act(() => { result.current.openHelpOverlay('faq'); });
    act(() => { result.current.setHelpOverlayOpen(false); });
    act(() => { result.current.toggleHelpOverlay(); });
    expect(result.current.helpOverlayOpen).toBe(true);
    expect(result.current.helpOverlayTab).toBe('home');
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
