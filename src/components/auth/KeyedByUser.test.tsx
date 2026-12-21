import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

const auth = vi.hoisted(() => ({ value: { user: { id: 'u1' } as { id: string } | null } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth.value }));
import { KeyedByUser } from './KeyedByUser';

function Counter() {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>count {n}</button>;
}

describe('KeyedByUser', () => {
  it("drops everything inside when another account signs in, so nothing of the last one's shows", () => {
    const { rerender } = render(<KeyedByUser><Counter /></KeyedByUser>);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').textContent).toBe('count 1');
    rerender(<KeyedByUser><Counter /></KeyedByUser>);
    expect(screen.getByRole('button').textContent).toBe('count 1');
    auth.value = { user: { id: 'u2' } };
    rerender(<KeyedByUser><Counter /></KeyedByUser>);
    expect(screen.getByRole('button').textContent).toBe('count 0');
  });
});
