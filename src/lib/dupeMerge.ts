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
  /** Whose stored pdf to keep when both sides have one; missing means the survivor's. */
  pdfSide?: Side;
}

export interface MergePlan {
  survivorId: string;
  loserId: string;
  survivorPatch: Partial<Publication>;
  repointCopyIds: string[];
  deleteCopyIds: string[];
  /** dropped vault copies whose publication_relations rows must be re-pointed to the kept copy before deletion */
  droppedCopyReplacements: Array<{ droppedCopyId: string; keptCopyId: string }>;
  /** both papers have a stored pdf and the duplicate's was picked: it replaces the kept paper's */
  takeLoserPdf?: boolean;
}

/**
 * The bibliographic fields the kept record ends with: empty sides take the other's value, equal ones
 * stay, and conflicting ones take the chosen side (the kept side by default).
 */
function chosenFields(left: Publication, right: Publication, survivor: Side, fieldChoices: Partial<Record<BibliographicField, Side>>): Partial<Publication> {
  const patch: Partial<Publication> = {};
  for (const field of BIBLIOGRAPHIC_FIELDS) {
    const l = left[field];
    const r = right[field];
    let value: unknown;
    if (isEmpty(l)) value = r;
    else if (isEmpty(r)) value = l;
    else if (comparable(l) === comparable(r)) value = l;
    else value = (fieldChoices[field] ?? survivor) === 'left' ? l : r;
    // Written unconditionally: the caller may pass a display-merged survivor
    // object (Dashboard borrows missing bibliographic fields from vault copies
    // for display) that already shows this value while the DB row doesn't —
    // diffing against it would silently drop the user's resolved choice.
    (patch as Record<string, unknown>)[field] = value;
  }
  return patch;
}

export function buildMergePlan(
  left: Publication,
  right: Publication,
  links: VaultCopyRef[],
  decisions: MergeDecisions,
): MergePlan {
  const survivor = decisions.survivor === 'left' ? left : right;
  const loser = decisions.survivor === 'left' ? right : left;

  const survivorPatch = chosenFields(left, right, decisions.survivor, decisions.fieldChoices);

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
    ...(decisions.pdfSide && decisions.pdfSide !== decisions.survivor ? { takeLoserPdf: true } : {}),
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
  const { error } = await supabase.rpc('merge_duplicate_papers', { p_plan: toJson(snakePlan(plan)) });
  if (error) throw new Error(error.message);
}

// ─── Inside a vault ───────────────────────────────────────────────────────────

/** Two copies in one vault, merged into one (merge_vault_copies). */
export interface VaultMergePlan {
  vaultId: string;
  keepCopyId: string;
  dropCopyId: string;
  /** the kept copy's bibliographic fields after the merge */
  copyPatch: Partial<Publication>;
  /** both copies have a stored pdf and the dropped copy's was picked: it replaces the kept copy's */
  takeDropPdf?: boolean;
}

/** Merging two copies of a vault (vault_publications rows, as Publication-shaped rows). */
export function buildVaultMergePlan(
  vaultId: string,
  left: Publication,
  right: Publication,
  decisions: Pick<MergeDecisions, 'survivor' | 'fieldChoices' | 'pdfSide'>,
): VaultMergePlan {
  const keep = decisions.survivor === 'left' ? left : right;
  const drop = decisions.survivor === 'left' ? right : left;
  return {
    vaultId, keepCopyId: keep.id, dropCopyId: drop.id, copyPatch: chosenFields(left, right, decisions.survivor, decisions.fieldChoices),
    ...(decisions.pdfSide && decisions.pdfSide !== decisions.survivor ? { takeDropPdf: true } : {}),
  };
}

/**
 * "Also merge in all_papers": the library merge of the two papers behind two copies, the kept copy's
 * paper surviving with the same chosen details. Null when it doesn't apply: a copy with no library
 * paper, both copies of the same paper, or papers that aren't the user's own (`originals` holds what
 * the user can read of the two). `links` are the library papers' vault copies; the dropped copy is
 * left out, since the vault merge removes it first.
 */
export function libraryMergeForCopies(
  left: Publication,
  right: Publication,
  survivor: Side,
  fieldChoices: Partial<Record<BibliographicField, Side>>,
  originals: Publication[],
  links: VaultCopyRef[],
  userId: string | undefined,
): MergePlan | null {
  const keep = survivor === 'left' ? left : right;
  const drop = survivor === 'left' ? right : left;
  const keepId = keep.original_publication_id;
  const dropId = drop.original_publication_id;
  if (!keepId || !dropId || keepId === dropId || !userId) return null;
  const kept = originals.find((p) => p.id === keepId);
  const gone = originals.find((p) => p.id === dropId);
  if (!kept || !gone || kept.user_id !== userId || gone.user_id !== userId) return null;
  // the library plan's left is the kept paper: choices made for the kept copy's side carry over
  const flip = (side: Side): Side => (side === survivor ? 'left' : 'right');
  const choices = Object.fromEntries(Object.entries(fieldChoices).map(([f, side]) => [f, flip(side as Side)])) as Partial<Record<BibliographicField, Side>>;
  return buildMergePlan(kept, gone, links.filter((l) => l.id !== drop.id), { survivor: 'left', fieldChoices: choices, vaultChoices: {} });
}

const snakePlan = (plan: MergePlan) => ({
  survivor_id: plan.survivorId,
  loser_id: plan.loserId,
  survivor_patch: plan.survivorPatch,
  repoint_copy_ids: plan.repointCopyIds,
  delete_copy_ids: plan.deleteCopyIds,
  dropped_copy_replacements: plan.droppedCopyReplacements.map((r) => ({ dropped_copy_id: r.droppedCopyId, kept_copy_id: r.keptCopyId })),
  ...(plan.takeLoserPdf ? { take_loser_pdf: true } : {}),
});

/**
 * Merges two copies in a vault, and with `library` the papers behind them too, in one database call
 * (merge_vault_copies): it all happens or none of it does.
 */
export async function executeVaultMergePlan(plan: VaultMergePlan, library?: MergePlan | null): Promise<void> {
  const { error } = await supabase.rpc('merge_vault_copies', { p_plan: toJson({
    vault_id: plan.vaultId,
    keep_copy_id: plan.keepCopyId,
    drop_copy_id: plan.dropCopyId,
    copy_patch: plan.copyPatch,
    ...(plan.takeDropPdf ? { take_drop_pdf: true } : {}),
    ...(library ? { library: snakePlan(library) } : {}),
  }) });
  if (error) throw new Error(error.message);
}

/**
 * For "also merge in all_papers": the library papers behind two copies (as far as the user can read
 * them) and every vault copy of them. Two reads; an error is thrown, never taken for "none".
 */
export async function loadLibraryForCopies(originalIds: string[]): Promise<{ originals: Publication[]; links: VaultCopyRef[] }> {
  if (originalIds.length === 0) return { originals: [], links: [] };
  const [papers, copies] = await Promise.all([
    supabase.from('publications').select('*').in('id', originalIds),
    supabase.from('vault_publications').select('id, vault_id, original_publication_id').in('original_publication_id', originalIds),
  ]);
  if (papers.error) throw new Error(papers.error.message);
  if (copies.error) throw new Error(copies.error.message);
  return { originals: (papers.data ?? []) as Publication[], links: copies.data ?? [] };
}

/** How many tags each paper has, from a list of tag links (library papers and vault copies alike). */
export function tagCounter(links: { publication_id: string | null; vault_publication_id: string | null }[] | undefined) {
  const counts = new Map<string, number>();
  for (const l of links ?? []) {
    const id = l.vault_publication_id ?? l.publication_id;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return (id: string) => counts.get(id) ?? 0;
}
