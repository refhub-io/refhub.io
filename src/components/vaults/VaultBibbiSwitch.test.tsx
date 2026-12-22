import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VaultBibbiSwitch } from './VaultBibbiSwitch';

it("explains what members' bibbi use sends where, and switches", async () => {
  const onCheckedChange = vi.fn();
  render(<VaultBibbiSwitch checked={false} onCheckedChange={onCheckedChange} />);
  const toggle = screen.getByRole('switch', { name: 'let members use bibbi' });
  expect(toggle).not.toBeChecked();
  expect(screen.getByText(/go to their own AI provider under their key/)).toBeInTheDocument();
  await userEvent.setup().click(toggle);
  expect(onCheckedChange).toHaveBeenCalledWith(true);
});
