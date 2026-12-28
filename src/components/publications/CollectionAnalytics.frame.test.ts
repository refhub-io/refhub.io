import { describe, expect, it } from 'vitest';
import { ANALYTICS_DIALOG_FRAME } from './CollectionAnalytics';

describe('vault analytics frame', () => {
  const classes = ANALYTICS_DIALOG_FRAME.split(/\s+/);
  it('fills the screen on phones, like the other full views', () => {
    expect(classes).toEqual(expect.arrayContaining(['w-full', 'max-w-none', 'h-[100dvh]', 'max-h-[100dvh]', 'border-0', 'rounded-none']));
  });
  it('a large window from sm up', () => {
    expect(classes).toEqual(expect.arrayContaining(['sm:w-[95vw]', 'sm:h-[92vh]', 'sm:border-2', 'sm:rounded-2xl']));
  });
});
