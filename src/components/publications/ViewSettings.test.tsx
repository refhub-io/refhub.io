import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { COLUMN_WIDTHS_STORAGE_KEY } from '@/hooks/useColumnWidths';
import { DEFAULT_VISIBLE_COLUMNS, ViewSettings } from './ViewSettings';

const open = async (mode: 'cards' | 'table') => {
  const user = userEvent.setup();
  render(<ViewSettings viewMode={mode} visibleColumns={DEFAULT_VISIBLE_COLUMNS} />);
  await user.click(screen.getByRole('button', { name: /fields/ }));
  return user;
};

describe('ViewSettings column widths', () => {
  beforeEach(() => localStorage.clear());

  it('the fields menu stays on screen: kept inside the viewport, as tall as the room it has, and scrolls', async () => {
    await open('cards');
    const heading = screen.getByRole('heading', { name: 'visible fields' });
    const menu = heading.closest('[data-radix-popper-content-wrapper] > *') as HTMLElement;
    expect(menu.className).toContain('max-h-[var(--radix-popover-content-available-height)]');
    expect(menu.className).toContain('overflow-y-auto');
  });

  it('puts every column back to its default width in table view', async () => {
    localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify({ tags: 300 }));
    const user = await open('table');
    await user.click(screen.getByRole('button', { name: 'reset' }));
    expect(localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: 'reset' })).toBeDisabled();
  });

  it('has nothing to reset while every column has its default width', async () => {
    await open('table');
    expect(screen.getByRole('button', { name: 'reset' })).toBeDisabled();
  });

  it('offers no width reset in card view', async () => {
    localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify({ tags: 300 }));
    await open('cards');
    expect(screen.queryByRole('button', { name: 'reset' })).toBeNull();
  });
});
