import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { DEFAULT_DOCUMENT_TITLE, useDocumentTitle } from './useDocumentTitle';

describe('useDocumentTitle', () => {
  beforeEach(() => { document.title = 'graph drawing | refhub.io'; }); // e.g. a prerendered page's own

  it('sets the page title, and puts back the default on leaving', () => {
    const { unmount, rerender } = renderHook(({ title }) => useDocumentTitle(title), { initialProps: { title: 'the codex' as string | null } });
    expect(document.title).toBe('the codex | refhub.io');
    rerender({ title: 'stable layouts' });
    expect(document.title).toBe('stable layouts | refhub.io');
    unmount();
    expect(document.title).toBe(DEFAULT_DOCUMENT_TITLE);
  });

  it('leaves the title alone until there is one (a page still loading)', () => {
    renderHook(() => useDocumentTitle(null));
    expect(document.title).toBe('graph drawing | refhub.io');
  });
});
