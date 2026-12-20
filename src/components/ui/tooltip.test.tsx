import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip';

describe('TooltipContent', () => {
  it('is drawn outside its container, so a scrolling dialog cannot cut it off', () => {
    render(
      <div data-testid="dialog" style={{ overflow: 'hidden' }}>
        <TooltipProvider>
          <Tooltip open>
            <TooltipTrigger>#attention</TooltipTrigger>
            <TooltipContent>architecture</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>,
    );

    expect(screen.getByTestId('dialog')).not.toContainElement(screen.getByRole('tooltip'));
  });
});
