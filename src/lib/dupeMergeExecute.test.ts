import { describe, expect, it, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: db }));
const { executeMergePlan } = await import('./dupeMerge');

const plan = {
  survivorId: 's', loserId: 'l', survivorPatch: { doi: '10.1/x' },
  repointCopyIds: ['lb'], deleteCopyIds: ['la'], droppedCopyReplacements: [{ droppedCopyId: 'la', keptCopyId: 'sa' }],
};

beforeEach(() => { db.rpc.mockReset(); db.from.mockReset(); });

describe('executeMergePlan', () => {
  it('applies the whole merge in one database call, never table by table', async () => {
    db.rpc.mockResolvedValue({ data: null, error: null });
    await executeMergePlan(plan);
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith('merge_duplicate_papers', { p_plan: {
      survivor_id: 's', loser_id: 'l', survivor_patch: { doi: '10.1/x' },
      repoint_copy_ids: ['lb'], delete_copy_ids: ['la'], dropped_copy_replacements: [{ dropped_copy_id: 'la', kept_copy_id: 'sa' }],
    } });
    expect(db.from).not.toHaveBeenCalled();
  });

  it('picking the duplicate\'s stored pdf sends take_loser_pdf; otherwise nothing', async () => {
    db.rpc.mockResolvedValue({ data: null, error: null });
    await executeMergePlan({ ...plan, takeLoserPdf: true });
    expect(db.rpc.mock.calls[0][1].p_plan).toMatchObject({ survivor_id: 's', take_loser_pdf: true });
  });

  it("throws the database's reason when the merge can't finish (nothing was changed)", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'removing dropped vault copies: expected 2, removed 1' } });
    await expect(executeMergePlan(plan)).rejects.toThrow('removing dropped vault copies: expected 2, removed 1');
  });
});
