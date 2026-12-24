import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ChatSwitcher } from './ChatSwitcher';

const conversations = [
  { id: 'c1', title: 'maps vs charts', vault_id: null, created_at: '', last_message_at: '', expires_at: new Date(Date.now() + 3 * 86400000).toISOString() },
  { id: 'c2', title: 'older chat', vault_id: null, created_at: '', last_message_at: '', expires_at: new Date(Date.now() + 5 * 86400000).toISOString() },
];
const switcher = (onRename = vi.fn().mockResolvedValue(undefined)) => {
  render(<MemoryRouter><ChatSwitcher conversations={conversations} activeId="c1" vaults={[]} onDelete={() => {}} onExport={() => {}} onRename={onRename} /></MemoryRouter>);
  return onRename;
};

describe('renaming a chat', () => {
  it('renames the open chat from the header: enter saves the trimmed name', async () => {
    const onRename = switcher();
    await userEvent.click(screen.getByRole('button', { name: 'rename this chat' }));
    const field = screen.getByRole('textbox', { name: 'chat name' }) as HTMLInputElement;
    expect(field.value).toBe('maps vs charts');
    await userEvent.clear(field);
    await userEvent.type(field, '  attention papers  {Enter}');
    expect(onRename).toHaveBeenCalledWith('c1', 'attention papers');
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'chat name' })).toBeNull());
  });

  it('cancels on escape, and an empty or unchanged name saves nothing', async () => {
    const onRename = switcher();
    await userEvent.click(screen.getByRole('button', { name: 'rename this chat' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'chat name' }), ' more{Escape}');
    expect(screen.queryByRole('textbox', { name: 'chat name' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'rename this chat' }));
    await userEvent.clear(screen.getByRole('textbox', { name: 'chat name' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'chat name' }), '   {Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'rename this chat' })).catch(() => {});
    await userEvent.type(screen.getByRole('textbox', { name: 'chat name' }), '{Enter}');
    expect(onRename).not.toHaveBeenCalled();
  });

  it('renames any chat from the list', async () => {
    const onRename = switcher();
    fireEvent.click(screen.getByRole('button', { name: /maps vs charts/ }));
    await userEvent.click(screen.getByRole('button', { name: 'rename chat older chat' }));
    const field = screen.getByRole('textbox', { name: 'chat name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'first look{Enter}');
    expect(onRename).toHaveBeenCalledWith('c2', 'first look');
  });

  it('keeps the field open with the name typed when saving fails', async () => {
    const onRename = switcher(vi.fn().mockRejectedValue(new Error('nope')));
    await userEvent.click(screen.getByRole('button', { name: 'rename this chat' }));
    const field = screen.getByRole('textbox', { name: 'chat name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'new name{Enter}');
    expect(onRename).toHaveBeenCalled();
    expect((screen.getByRole('textbox', { name: 'chat name' }) as HTMLInputElement).value).toBe('new name');
  });
});
