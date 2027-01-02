import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { NotFoundMessage } from './NotFoundMessage';

describe('NotFoundMessage', () => {
  it('the 0 of 404 is bibbi lost in space', () => {
    const { container } = render(<NotFoundMessage subject="page"><a href="/">home</a></NotFoundMessage>);
    expect(container.querySelector('img[src="/assets/bibbi/lost-in-space.webp"]')).not.toBeNull();
    expect(container.querySelector('img[src="/assets/bibbi/thinking.webp"]')).toBeNull();
  });
});
