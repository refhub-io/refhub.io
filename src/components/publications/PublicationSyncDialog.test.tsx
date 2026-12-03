import { describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import { PublicationSyncDialog } from './PublicationSyncDialog';

const diffs = [{ field: 'year' as const, label: 'year', current: 2016, incoming: 2017 }];

describe('PublicationSyncDialog', () => {
  it('points feedbackRef at the list of fields, inside the dialog, which renders in a portal', () => {
    const feedbackRef = createRef<HTMLDivElement>();
    const { container } = render(
      <div>
        <PublicationSyncDialog open onOpenChange={vi.fn()} diffs={diffs} onApply={vi.fn()} feedbackRef={feedbackRef} />
      </div>,
    );
    const dialog = screen.getByRole('dialog');
    expect(feedbackRef.current).not.toBeNull();
    expect(dialog.contains(feedbackRef.current)).toBe(true);
    expect(feedbackRef.current).toHaveTextContent('year');
    // A toast slot goes in after the anchor, so the anchor must not be the dialog itself.
    expect(feedbackRef.current).not.toBe(dialog);
    // What the vault page used to anchor to: the wrapper stays empty.
    expect(container.firstElementChild?.childElementCount).toBe(0);
  });

  it('leaves feedbackRef empty while closed', () => {
    const feedbackRef = createRef<HTMLDivElement>();
    render(<PublicationSyncDialog open={false} onOpenChange={vi.fn()} diffs={diffs} onApply={vi.fn()} feedbackRef={feedbackRef} />);
    expect(feedbackRef.current).toBeNull();
  });
});
