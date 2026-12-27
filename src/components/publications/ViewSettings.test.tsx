import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { COLUMN_WIDTHS_STORAGE_KEY } from '@/hooks/useColumnWidths';
import { DEFAULT_VISIBLE_COLUMNS, ViewSettings } from './ViewSettings';

const open = async (mode: 'cards' | 'table') => {
  const user = userEvent.setup();
  render(<ViewSettings viewMode={mode} visibleColumns={DEFAULT_VISIBLE_COLUMNS} />);
  await user.click(screen.getByRole('button', { name: /properties/ }));
  return user;
};

describe('ViewSettings column widths', () => {
  beforeEach(() => localStorage.clear());

  it('puts every column back to its default width in table view', async () => {
    localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify({ tags: 300 }));
    const user = await open('table');
    await user.click(screen.getByRole('button', { name: 'reset_widths' }));
    expect(localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: 'reset_widths' })).toBeDisabled();
  });

  it('has nothing to reset while every column has its default width', async () => {
    await open('table');
    expect(screen.getByRole('button', { name: 'reset_widths' })).toBeDisabled();
  });

  it('offers no width reset in card view', async () => {
    localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify({ tags: 300 }));
    await open('cards');
    expect(screen.queryByRole('button', { name: 'reset_widths' })).toBeNull();
  });
});
