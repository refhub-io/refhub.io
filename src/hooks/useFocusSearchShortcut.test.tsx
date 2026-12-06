import { describe, expect, it } from 'vitest';
import { useRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { KeyboardProvider } from '@/contexts/KeyboardContext';
import { KbdHint, SearchKbdHint } from '@/components/ui/KbdHint';
import { useFocusSearchShortcut } from './useFocusSearchShortcut';

function SearchBox() {
  const ref = useRef<HTMLInputElement>(null);
  useFocusSearchShortcut(ref);
  return (
    <div className="relative">
      <input ref={ref} aria-label="search" />
      <SearchKbdHint />
    </div>
  );
}

describe('the search shortcut', () => {
  it('focuses the search box on Ctrl+K', () => {
    render(<KeyboardProvider><button>elsewhere</button><SearchBox /></KeyboardProvider>);
    screen.getByRole('button', { name: 'elsewhere' }).focus();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(screen.getByRole('textbox', { name: 'search' })).toHaveFocus();
  });

  it('is hinted in the platform form, not as Meta (this test runs as Linux/Windows)', () => {
    render(<KeyboardProvider><SearchBox /></KeyboardProvider>);
    const hint = document.querySelector('kbd')!;
    expect(hint.textContent).toBe('Ctrl+K');
    expect(hint.getAttribute('title')).toBe('Ctrl+K');
  });
});

describe('KbdHint', () => {
  it('shows the formatted combo in its tooltip, not the raw one', () => {
    render(<KbdHint shortcut="Meta+K" />);
    expect(document.querySelector('kbd')!.getAttribute('title')).toBe('Ctrl+K');
  });
});
