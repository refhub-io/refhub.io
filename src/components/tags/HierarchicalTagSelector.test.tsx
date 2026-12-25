import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Tag } from '@/types/database';
import { HierarchicalTagSelector } from './HierarchicalTagSelector';

const tag = (id: string, parent_id: string | null = null) => ({ id, name: id, parent_id, color: '#888888', depth: parent_id ? 1 : 0, vault_id: 'v1' }) as Tag;
const few = [tag('topics'), tag('attention', 'topics'), tag('must-read')];
// Past the point where the whole tree starts open.
const many = [...few, tag('methods'), ...Array.from({ length: 25 }, (_, i) => tag(`method-${i}`, 'methods'))];

const onCreateTag = vi.fn(async (name: string, parentId?: string) => tag(name, parentId ?? null));
const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());

function Harness({ tags, initial = [] }: { tags: Tag[]; initial?: string[] }) {
  const [selected, setSelected] = useState(initial);
  return (
    <form onSubmit={onSubmit}>
      <HierarchicalTagSelector
        tags={tags}
        selectedTagIds={selected}
        onToggleTag={(id) => setSelected((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))}
        onCreateTag={onCreateTag}
      />
    </form>
  );
}
const list = () => within(screen.getByRole('list'));
const search = () => screen.getByRole('textbox', { name: 'search tags' });

describe('HierarchicalTagSelector', () => {
  it('shows a short tree in full, and collapses a parent', async () => {
    const user = userEvent.setup();
    render(<Harness tags={few} />);
    expect(list().getByText('#attention')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'collapse topics' }));
    expect(list().queryByText('#attention')).not.toBeInTheDocument();
    expect(list().getByText('+1')).toBeInTheDocument();
  });

  it('starts a long tree closed, except above a selected tag', () => {
    render(<Harness tags={many} initial={['attention']} />);
    expect(list().getByText('#attention')).toBeInTheDocument();
    expect(list().queryByText('#method-3')).not.toBeInTheDocument();
  });

  it('keeps a tag in view when it is picked off again', async () => {
    const user = userEvent.setup();
    render(<Harness tags={many} initial={['attention']} />);
    await user.click(list().getByRole('button', { name: '#attention' }));
    expect(list().getByRole('button', { name: '#attention', pressed: false })).toBeInTheDocument();
  });

  it('finds a tag under a closed parent, and picks a single match with enter', async () => {
    const user = userEvent.setup();
    render(<Harness tags={many} />);
    await user.type(search(), 'method-13{Enter}');
    expect(list().getByRole('button', { name: '#method-13', pressed: true })).toBeInTheDocument();
    expect(onCreateTag).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('does nothing on enter while several tags match', async () => {
    const user = userEvent.setup();
    render(<Harness tags={many} />);
    await user.type(search(), 'method-1{Enter}');
    expect(screen.queryByRole('button', { pressed: true })).not.toBeInTheDocument();
    expect(onCreateTag).not.toHaveBeenCalled();
  });

  it('creates and selects the tag searched for when there is none, on enter', async () => {
    const user = userEvent.setup();
    render(<Harness tags={few} />);
    await user.type(search(), '#brand new{Enter}');
    expect(onCreateTag).toHaveBeenLastCalledWith('brand new', undefined);
    expect(search()).toHaveValue('');
  });

  it('does not offer to create a tag that already exists, in any case or with a #', async () => {
    const user = userEvent.setup();
    render(<Harness tags={few} />);
    for (const typed of ['must-read', 'Must-Read', '#must-read', '  must-read ']) {
      await user.clear(search());
      await user.type(search(), typed);
      expect(screen.queryByRole('button', { name: /^create #/ })).not.toBeInTheDocument();
      expect(list().getByText('#must-read')).toBeInTheDocument();
    }
  });

  it('picks the existing tag on enter instead of making a second one', async () => {
    onCreateTag.mockClear();
    const user = userEvent.setup();
    render(<Harness tags={many} />);
    await user.type(search(), 'Methods{Enter}');
    expect(onCreateTag).not.toHaveBeenCalled();
    expect(screen.getAllByText('#methods').length).toBeGreaterThan(0);
  });

  it('still offers a new name that only contains an existing one', async () => {
    const user = userEvent.setup();
    render(<Harness tags={few} />);
    await user.type(search(), 'must-read later');
    expect(screen.getByRole('button', { name: 'create #must-read later' })).toBeInTheDocument();
  });

  it('creates a tag under a chosen parent', async () => {
    const user = userEvent.setup();
    render(<Harness tags={few} />);
    await user.type(search(), 'sparse');
    await user.click(screen.getByRole('button', { name: 'parent tag' }));
    await user.click(await screen.findByRole('button', { name: '#topics' }));
    await user.click(screen.getByRole('button', { name: 'create #sparse' }));
    expect(onCreateTag).toHaveBeenLastCalledWith('sparse', 'topics');
  });

  it('adds a suggested tag with a click, and says why it is suggested', async () => {
    const user = userEvent.setup();
    const onToggleTag = vi.fn();
    render(
      <HierarchicalTagSelector
        tags={few} selectedTagIds={[]} onToggleTag={onToggleTag} onCreateTag={onCreateTag}
        suggestions={[{ tagId: 'attention', score: 0.8, reason: { kind: 'similar', count: 1 } }]}
      />,
    );
    const suggested = within(screen.getByRole('group', { name: 'suggested tags' }));
    expect(suggested.getByText('on 1 similar paper')).toBeInTheDocument();
    await user.click(suggested.getByRole('button', { name: '#attention' }));
    expect(onToggleTag).toHaveBeenCalledWith('attention');
  });
});
