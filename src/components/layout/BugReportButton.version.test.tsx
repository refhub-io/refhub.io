import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const newVersion = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('@/hooks/useNewVersion', () => ({ useNewVersion: () => newVersion.value }));
import { BugReportButton } from './BugReportButton';

afterEach(() => { newVersion.value = null; vi.unstubAllGlobals(); });

describe('BugReportButton, the version pill', () => {
  it("shows this page's version while it's current", () => {
    render(<BugReportButton />);
    expect(screen.getByText(`v${__APP_VERSION__}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /update_available/ })).toBeNull();
  });

  it('turns into an update button when a newer build is deployed; it reloads only when pressed', () => {
    newVersion.value = '9.9.9';
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    render(<BugReportButton />);
    const button = screen.getByRole('button', { name: /update_available/ });
    expect(button).toHaveAttribute('title', expect.stringContaining('v9.9.9'));
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(reload).toHaveBeenCalled();
  });

  it('in the phone menu too', () => {
    newVersion.value = '9.9.9';
    render(<BugReportButton inline />);
    expect(screen.getByRole('button', { name: /update_available/ })).toBeInTheDocument();
  });

  it('marks the update pill and the bug button, so phones can show only the pill (index.css)', () => {
    newVersion.value = '9.9.9';
    render(<BugReportButton />);
    expect(screen.getByRole('button', { name: /update_available/ })).toHaveClass('update-available');
    expect(screen.getByRole('button', { name: /report a bug/i })).toHaveClass('bug-report-button');
  });
});
