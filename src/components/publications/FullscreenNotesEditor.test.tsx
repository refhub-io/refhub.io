import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useState } from 'react';
import { FullscreenNotesEditor, type NotesTab } from './FullscreenNotesEditor';

vi.mock('@/components/ui/LazyMarkdownRenderer', () => ({
  LazyMarkdownRenderer: ({ children }: { children: string }) => <div data-testid="markdown">{children}</div>,
}));

function Editor(props: Partial<Parameters<typeof FullscreenNotesEditor>[0]>) {
  const [notes, setNotes] = useState('');
  const [tab, setTab] = useState<NotesTab>('write');
  return (
    <FullscreenNotesEditor
      notes={notes}
      onNotesChange={setNotes}
      tab={tab}
      onTabChange={setTab}
      lastSavedAt={null}
      saving={false}
      onSave={() => {}}
      onExit={() => {}}
      saveFeedbackRef={createRef()}
      saveButtonRef={createRef()}
      textareaRef={createRef()}
      {...props}
    />
  );
}

afterEach(() => vi.useRealTimers());

describe('FullscreenNotesEditor', () => {
  it('writes notes, and previews them as markdown', () => {
    render(<Editor />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '**bold** idea' } });
    fireEvent.click(screen.getByRole('button', { name: 'preview' }));
    expect(screen.getByTestId('markdown')).toHaveTextContent('**bold** idea');
    fireEvent.click(screen.getByRole('button', { name: 'write' }));
    expect(screen.getByRole('textbox')).toHaveValue('**bold** idea');
  });

  it('previews empty notes as none yet', () => {
    render(<Editor tab="preview" onTabChange={() => {}} />);
    expect(screen.getByText('// no_notes_yet')).toBeInTheDocument();
  });

  it('saves and exits through the dialog, and holds saves while one runs', () => {
    const onSave = vi.fn();
    const onExit = vi.fn();
    const { rerender } = render(<Editor onSave={onSave} onExit={onExit} />);
    fireEvent.click(screen.getByRole('button', { name: /save/ }));
    fireEvent.click(screen.getByRole('button', { name: /exit_fullscreen/ }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledTimes(1);
    rerender(<Editor onSave={onSave} onExit={onExit} saving />);
    expect(screen.getByRole('button', { name: /saving\.\.\./ })).toBeDisabled();
  });

  it('keeps the last-saved time current', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
    const { rerender } = render(<Editor />);
    expect(screen.getByText('not saved yet')).toBeInTheDocument();
    rerender(<Editor lastSavedAt={new Date('2026-12-13T12:00:00Z')} />);
    expect(screen.getByText('just now')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(15_000); });
    expect(screen.getByText('15s ago')).toBeInTheDocument();
  });
});
