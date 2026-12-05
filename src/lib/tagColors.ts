/**
 * The tag colour palette: the colour picker in the tag manager offers these, and a tag created
 * without a chosen colour gets a random one of them.
 */
export const TAG_COLORS: readonly string[] = [
  '#a855f7', '#ec4899', '#f43f5e', '#22c55e', '#06b6d4',
  '#3b82f6', '#f97316', '#eab308', '#14b8a6', '#8b5cf6',
  '#d946ef', '#6366f1', '#0ea5e9', '#84cc16', '#ef4444',
  '#f59e0b',
];

/** tags.color's database default: what a tag without a colour (one made through the API or CLI) shows. */
export const DEFAULT_TAG_COLOR = '#6366f1';

export function randomTagColor(): string {
  return TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)];
}
