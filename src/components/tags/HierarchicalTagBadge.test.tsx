import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Tag } from '@/types/database';
import { HierarchicalTagBadge } from './HierarchicalTagBadge';

const tag = { id: 'one', name: 'survey', color: '#ffffff', parent_id: null } as Tag;

it('makes a selectable tag keyboard operable and announces its state', async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  render(<HierarchicalTagBadge tag={tag} allTags={[tag]} isSelected onClick={onClick} />);
  await user.tab();
  expect(screen.getByRole('button', { name: '#survey', pressed: true })).toHaveFocus();
  await user.keyboard(' ');
  expect(onClick).toHaveBeenCalledOnce();
});

it('keeps informational tags out of the tab order', () => {
  render(<HierarchicalTagBadge tag={tag} allTags={[tag]} />);
  expect(screen.getByText('#survey')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
});
