import { describe, expect, it, vi } from 'vitest';
import { updatePublicationReadingState } from './publicationReadingState';

function makeSupabaseMock(updateError: { message: string } | null = null) {
  const updateEqSpy = vi.fn().mockResolvedValue({ error: updateError });
  const update = vi.fn(() => ({ eq: updateEqSpy }));
  const from = vi.fn(() => ({ update }));
  return { supabase: { from } as unknown as Parameters<typeof updatePublicationReadingState>[0], from, update, updateEqSpy };
}

describe('updatePublicationReadingState', () => {
  it("updates a vault copy's own row, without looking anything up", async () => {
    const { supabase, from, update, updateEqSpy } = makeSupabaseMock();
    const result = await updatePublicationReadingState(supabase, { id: 'vp-1', vaultCopy: true }, { reading_state: 'read' });
    expect(result.error).toBeNull();
    expect(from.mock.calls).toEqual([['vault_publications']]);
    expect(update).toHaveBeenCalledWith({ reading_state: 'read' });
    expect(updateEqSpy).toHaveBeenCalledWith('id', 'vp-1');
  });

  it("updates a library paper's row", async () => {
    const { supabase, from } = makeSupabaseMock();
    const result = await updatePublicationReadingState(supabase, { id: 'p-1', vaultCopy: false }, { important: true });
    expect(result.error).toBeNull();
    expect(from.mock.calls).toEqual([['publications']]);
  });

  it('returns the error when the update fails', async () => {
    const { supabase } = makeSupabaseMock({ message: 'boom' });
    const result = await updatePublicationReadingState(supabase, { id: 'p-1', vaultCopy: false }, { reading_state: 'skimmed' });
    expect(result.error?.message).toBe('boom');
  });
});
