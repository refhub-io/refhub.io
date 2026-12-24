import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FieldDiffRow } from './FieldDiffRow';

describe('FieldDiffRow', () => {
  it('shows the field, both values with their labels, an optional note, and toggles', () => {
    const onToggle = vi.fn();
    render(<FieldDiffRow compositeKey="p1:title" label="title" current="Old" incoming={['A', 'B']} checked={false} onToggle={onToggle}
      currentLabel="yours" incomingLabel="original" note="you changed this too" />);
    expect(screen.getByText('title')).toBeTruthy();
    expect(screen.getByText('yours')).toBeTruthy();
    expect(screen.getByText('original')).toBeTruthy();
    expect(screen.getByText('Old')).toBeTruthy();
    expect(screen.getByText('A, B')).toBeTruthy();
    expect(screen.getByText('// you changed this too')).toBeTruthy();
    fireEvent.click(screen.getByText('title'));
    expect(onToggle).toHaveBeenCalledWith('p1:title');
  });

  it("defaults to the health check's labels", () => {
    render(<FieldDiffRow compositeKey="k" label="year" current={null} incoming={2020} checked onToggle={() => {}} />);
    expect(screen.getByText('current')).toBeTruthy();
    expect(screen.getByText('incoming')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
  });
});
