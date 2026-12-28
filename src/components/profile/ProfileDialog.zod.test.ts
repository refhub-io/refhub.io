// The content security policy forbids eval. Zod 4 otherwise probes for it (new Function("")) when a
// schema is built, which the browser refuses and reports on every page; jitless skips the probe.
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

describe('ProfileDialog', () => {
  it('builds its form schema without zod probing for eval', async () => {
    await import('./ProfileDialog');
    expect(z.config().jitless).toBe(true);
  });
});
