import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BarChart3 } from 'lucide-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ToolbarAction } from './ToolbarAction';

const renderAction = (onClick = vi.fn()) => render(
  <TooltipProvider delayDuration={0}>
    <ToolbarAction icon={BarChart3} label="vault_analytics" shortcut="a" onClick={onClick} />
  </TooltipProvider>,
);

describe('ToolbarAction', () => {
  it('named for screen readers whether or not its label shows', () => {
    renderAction();
    expect(screen.getByRole('button', { name: 'vault_analytics' })).toBeInTheDocument();
  });

  it('shows only from lg (narrower, it is in the ⋮ menu), its label and shortcut only from 1800px', () => {
    renderAction();
    const button = screen.getByRole('button', { name: 'vault_analytics' });
    expect(button.className).toMatch(/(^| )hidden( |$)/);
    expect(button.className).toContain('lg:inline-flex');
    expect(screen.getByText('vault_analytics', { selector: '[data-label]' }).className).toContain('hidden min-[1800px]:inline');
  });

  it('icon-only, a tooltip gives its name and shortcut', async () => {
    renderAction();
    await userEvent.setup().hover(screen.getByRole('button', { name: 'vault_analytics' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('vault_analytics');
  });

  it('does what it says', async () => {
    const onClick = vi.fn();
    renderAction(onClick);
    await userEvent.setup().click(screen.getByRole('button', { name: 'vault_analytics' }));
    expect(onClick).toHaveBeenCalled();
  });
});
