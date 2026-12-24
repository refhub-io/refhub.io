/**
 * Git-like merge of two duplicate publications: pure conflict listing +
 * plan building, and a Supabase executor that applies the plan.
 * See docs/superpowers/specs/2026-07-17-dupe-check-and-latex-notes-design.md.
 */
import { supabase } from '@/integrations/supabase/client';
import { BIBLIOGRAPHIC_FIELDS, type BibliographicField } from '@/lib/publicationSync';
import type { Publication } from '@/types/database';
import { scorePair, type DupeCandidate, type DupeHeuristicConfig } from '@/lib/dupeDetection';
import { toJson } from '@/lib/json';

export type Side = 'left' | 'right';

export interface VaultCopyRef {
  id: string;
  vault_id: string;
  original_publication_id: string | null;
}

const comparable = (v: unknown): string => (Array.isArray(v) ? v.join('|') : v == null ? '' : String(v));
const isEmpty = (v: unknown): boolean =>
  v == null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);

export interface FieldConflict {
  field: BibliographicField;
  left: unknown;
  right: unknown;
}

/** fields where both sides have a value and they differ; one-sided values auto-fill and never conflict */
export function listFieldConflicts(left: Publication, right: Publication): FieldConflict[] {
  const out: FieldConflict[] = [];
  for (const field of BIBLIOGRAPHIC_FIELDS) {
    const l = left[field];
    const r = right[field];
    if (isEmpty(l) || isEmpty(r)) continue;
    if (comparable(l) !== comparable(r)) out.push({ field, left: l, right: r });
  }
  return out;
}

export interface VaultConflict {
  vault_id: string;
  leftCopy: VaultCopyRef;
  rightCopy: VaultCopyRef;
}

/** vaults that contain a copy of BOTH papers — the user must pick whose annotations survive */
export function listVaultConflicts(leftId: string, rightId: string, links: VaultCopyRef[]): VaultConflict[] {
  const byVault = new Map<string, { left?: VaultCopyRef; right?: VaultCopyRef }>();
  for (const link of links) {
    if (link.original_publication_id !== leftId && link.original_publication_id !== rightId) continue;
    const entry = byVault.get(link.vault_id) ?? {};
    if (link.original_publication_id === leftId) entry.left = link;
    else entry.right = link;
    byVault.set(link.vault_id, entry);
  }
  const out: VaultConflict[] = [];
  for (const [vault_id, entry] of byVault) {
    if (entry.left && entry.right) out.push({ vault_id, leftCopy: entry.left, rightCopy: entry.right });
  }
  return out;
}

export interface MergeDecisions {
  survivor: Side;
  fieldChoices: Partial<Record<BibliographicField, Side>>;
  /** keyed by vault_id for conflicted vaults; missing entries default to the survivor side */
  vaultChoices: Record<string, Side>;
}

export interface MergePlan {
  survivorId: string;
  loserId: string;
  survivorPatch: Partial<Publication>;
  repointCopyIds: string[];
  deleteCopyIds: string[];
  /** dropped vault copies whose publication_relations rows must be re-pointed to the kept copy before deletion */
  droppedCopyReplacements: Array<{ droppedCopyId: string; keptCopyId: string }>;
}

export function buildMergePlan(
  left: Publication,
  right: Publication,
  links: VaultCopyRef[],
  decisions: MergeDecisions,
): MergePlan {
  const survivor = decisions.survivor === 'left' ? left : right;
  const loser = decisions.survivor === 'left' ? right : left;

  const survivorPatch: Partial<Publication> = {};
  for (const field of BIBLIOGRAPHIC_FIELDS) {
    const l = left[field];
    const r = right[field];
    let value: unknown;
    if (isEmpty(l)) value = r;
    else if (isEmpty(r)) value = l;
    else if (comparable(l) === comparable(r)) value = l;
    else value = (decisions.fieldChoices[field] ?? decisions.survivor) === 'left' ? l : r;
    // Written unconditionally: the caller may pass a display-merged survivor
    // object (Dashboard borrows missing bibliographic fields from vault copies
    // for display) that already shows this value while the DB row doesn't —
    // diffing against it would silently drop the user's resolved choice.
    (survivorPatch as Record<string, unknown>)[field] = value;
  }

  const conflicts = listVaultConflicts(left.id, right.id, links);
  const conflictedVaultIds = new Set(conflicts.map((c) => c.vault_id));

  const repointCopyIds: string[] = [];
  const deleteCopyIds: string[] = [];
  const droppedCopyReplacements: Array<{ droppedCopyId: string; keptCopyId: string }> = [];
  for (const conflict of conflicts) {
    const keep = decisions.vaultChoices[conflict.vault_id] ?? decisions.survivor;
    const keptCopy = keep === 'left' ? conflict.leftCopy : conflict.rightCopy;
    const droppedCopy = keep === 'left' ? conflict.rightCopy : conflict.leftCopy;
    deleteCopyIds.push(droppedCopy.id);
    droppedCopyReplacements.push({ droppedCopyId: droppedCopy.id, keptCopyId: keptCopy.id });
    if (keptCopy.original_publication_id === loser.id) repointCopyIds.push(keptCopy.id);
  }
  for (const link of links) {
    if (link.original_publication_id !== loser.id) continue;
    if (conflictedVaultIds.has(link.vault_id)) continue;
    repointCopyIds.push(link.id);
  }

  return {
    survivorId: survivor.id,
    loserId: loser.id,
    survivorPatch,
    repointCopyIds,
    deleteCopyIds,
    droppedCopyReplacements,
  };
}

/**
 * The candidate list after a merge: pairs with the deleted paper go, and the kept paper shows its
 * merged fields. Its pairs are scored again, and dropped if they no longer reach the threshold.
 */
export function refreshCandidatesAfterMerge(
  candidates: DupeCandidate<Publication>[],
  plan: Pick<MergePlan, 'survivorId' | 'loserId' | 'survivorPatch'>,
  config: DupeHeuristicConfig,
): DupeCandidate<Publication>[] {
  let merged: Publication | null = null;
  const kept = (p: Publication) => {
    if (p.id !== plan.survivorId) return p;
    merged ??= { ...p, ...plan.survivorPatch } as Publication;
    return merged;
  };
  const out: DupeCandidate<Publication>[] = [];
  for (const candidate of candidates) {
    if (candidate.left.id === plan.loserId || candidate.right.id === plan.loserId) continue;
    if (candidate.left.id !== plan.survivorId && candidate.right.id !== plan.survivorId) {
      out.push(candidate);
      continue;
    }
    const left = kept(candidate.left);
    const right = kept(candidate.right);
    const result = scorePair(left, right, config);
    if (result.score >= config.threshold) out.push({ left, right, result });
  }
  return out;
}



/**
 * Applies a merge plan in one database call (merge_duplicate_papers): it all happens or none of
 * it does. It runs as the signed-in user, so row-level security decides as before; a step that
 * can't change every row it plans to raises, and nothing is changed.
 */
export async function executeMergePlan(plan: MergePlan): Promise<void> {
  const { error } = await supabase.rpc('merge_duplicate_papers', { p_plan: toJson({
    survivor_id: plan.survivorId,
    loser_id: plan.loserId,
    survivor_patch: plan.survivorPatch,
    repoint_copy_ids: plan.repointCopyIds,
    delete_copy_ids: plan.deleteCopyIds,
    dropped_copy_replacements: plan.droppedCopyReplacements.map((r) => ({ dropped_copy_id: r.droppedCopyId, kept_copy_id: r.keptCopyId })),
  }) });
  if (error) throw new Error(error.message);
}
