import type { Side } from '@/lib/dupeMerge';

/** The two papers of a duplicate pair are A (left) and B (right) everywhere in the dialog. */
export const letterOf = (side: Side): 'A' | 'B' => (side === 'left' ? 'A' : 'B');

/** Green for what's kept or accepted, orange for what's merged away. */
export const TINT = {
  keep: 'border-neon-green/70 bg-neon-green/10',
  merge: 'border-neon-orange/60 bg-neon-orange/10',
} as const;
export type TintRole = keyof typeof TINT;

/** The letter badge's colours for each role; neutral where a paper has no role (the review list). */
export const LETTER_TINT: Record<TintRole | 'neutral', string> = {
  keep: 'border-neon-green/70 bg-neon-green/15 text-neon-green',
  merge: 'border-neon-orange/60 bg-neon-orange/15 text-neon-orange',
  neutral: 'border-border bg-muted text-muted-foreground',
};
