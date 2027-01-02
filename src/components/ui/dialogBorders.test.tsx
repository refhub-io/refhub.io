import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Dialog, DialogContent, DialogTitle } from './dialog';
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from './alert-dialog';

// On phones dialogs have no border (they fill the screen, or sit on the overlay); from sm up, their own.
describe('dialogs on phones', () => {
  it('a dialog drops its border on phones, even one that asks for border-2', () => {
    render(<Dialog open><DialogContent className="border-2 sm:rounded-2xl"><DialogTitle>t</DialogTitle></DialogContent></Dialog>);
    const d = screen.getByRole('dialog');
    expect(d.className).toContain('max-sm:border-0');
    expect(d.className).toContain('border-2');
  });

  it('so does a confirmation', () => {
    render(<AlertDialog open><AlertDialogContent className="border-2"><AlertDialogTitle>t</AlertDialogTitle></AlertDialogContent></AlertDialog>);
    const a = screen.getByRole('alertdialog');
    expect(a.className).toContain('max-sm:border-0');
    // it sits on the overlay (not full screen), so on phones its corners are rounded
    expect(a.className).toContain('max-sm:rounded-2xl');
  });
});
