import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { GuidesTab } from './GuidesTab';
import { GUIDE_CATEGORIES, guides } from '@/lib/guides';

describe('GuidesTab', () => {
  it('lists every step-by-step guide once, under its category, in the categories file order', () => {
    render(<GuidesTab onNavigate={vi.fn()} />);
    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(headings).toEqual(GUIDE_CATEGORIES.filter((c) => guides.some((g) => g.category === c.id)).map((c) => c.title));
    for (const guide of guides) {
      const section = screen.getByRole('region', { name: GUIDE_CATEGORIES.find((c) => c.id === guide.category)!.title });
      expect(within(section).getAllByRole('link', { name: new RegExp(guide.title) })).toHaveLength(1);
    }
  });

  it('opens a guide inside the app', () => {
    const onNavigate = vi.fn();
    render(<GuidesTab onNavigate={onNavigate} />);
    const link = screen.getAllByRole('link')[0];
    expect(link.getAttribute('href')).toMatch(/^\/guides\//);
    fireEvent.click(link);
    expect(onNavigate).toHaveBeenCalledWith(link.getAttribute('href'));
  });
});
