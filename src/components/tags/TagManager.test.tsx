import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Tag } from '@/types/database';
import { TagManager } from './TagManager';

const tag = (id: string, parent_id: string | null = null) => ({ id, name: id, parent_id, color: '#888888', depth: parent_id ? 1 : 0, vault_id: 'v1' }) as Tag;
const tags = [tag('topics'), tag('attention', 'topics'), tag('sparse', 'attention'), tag('must-read')];

function setup(canEdit = true) {
  const handlers = { onUpdateTag: vi.fn(async () => tags[1]), onDeleteTag: vi.fn(async () => ({ success: true })), onCreateTag: vi.fn(async () => tag('new', 'topics')) };
  render(<TagManager tags={tags} canEdit={canEdit} tagUsageCounts={new Map([['attention', 7]])} {...handlers} />);
  return { user: userEvent.setup(), ...handlers };
}

describe('TagManager', () => {
  it('renames a tag found by searching', async () => {
    const { user, onUpdateTag } = setup();
    expect(screen.getByText('7')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'search tags' }), 'atten');
    expect(screen.queryByText('must-read')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'edit attention' }));
    await user.clear(screen.getByDisplayValue('attention'));
    await user.keyboard('focus{Enter}');
    expect(onUpdateTag).toHaveBeenCalledWith('attention', { name: 'focus' });
  });

  it('says how many tags go with a deleted one, at every level', async () => {
    const { user, onDeleteTag } = setup();
    await user.click(screen.getByRole('button', { name: 'delete topics' }));
    expect(screen.getByText(/also delete 2 child tags/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'delete()' }));
    expect(onDeleteTag).toHaveBeenCalledWith('topics');
  });

  it('adds a tag under a parent', async () => {
    const { user, onCreateTag } = setup();
    await user.click(screen.getByRole('button', { name: 'add' }));
    await user.click(screen.getByRole('button', { name: 'parent tag' }));
    await user.click(await screen.findByRole('button', { name: '#topics' }));
    await user.type(screen.getByPlaceholderText('tag_name'), 'new{Enter}');
    expect(onCreateTag).toHaveBeenCalledWith('new', 'topics');
  });

  it('does not create a tag whose name exists already, in any case, and says so', async () => {
    const { user, onCreateTag } = setup();
    await user.click(screen.getByRole('button', { name: 'add' }));
    await user.type(screen.getByPlaceholderText('tag_name'), 'Must-Read');
    expect(screen.getByText('// #must-read already exists')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'create tag' })).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(onCreateTag).not.toHaveBeenCalled();
  });

  it('does not rename a tag to the name of another one, in any case, and says so', async () => {
    const { user, onUpdateTag } = setup();
    await user.click(screen.getByRole('button', { name: 'edit attention' }));
    await user.clear(screen.getByDisplayValue('attention'));
    await user.type(screen.getByRole('textbox', { name: 'tag name' }), 'Must-Read');
    expect(screen.getByText('// #must-read already exists')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'save tag' })).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(onUpdateTag).not.toHaveBeenCalled();
  });

  it('still renames a tag to its own name in another case', async () => {
    const { user, onUpdateTag } = setup();
    await user.click(screen.getByRole('button', { name: 'edit attention' }));
    await user.clear(screen.getByDisplayValue('attention'));
    await user.keyboard('Attention{Enter}');
    expect(onUpdateTag).toHaveBeenCalledWith('attention', { name: 'Attention' });
  });

  it('offers no changes to someone who can only look', () => {
    setup(false);
    expect(screen.getByText('topics')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(edit|delete|add)/ })).not.toBeInTheDocument();
  });
});
