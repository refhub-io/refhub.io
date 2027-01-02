// bibbi's reactions: one picture per mood, drawn on a tile by BibbiReaction. The pictures have no
// background of their own (refhub-assets: bibbi-reactions/transparent). Add a mood by putting its
// 640px WebP in public/assets/bibbi/reactions/ and running npm run images:build.
export const BIBBI_REACTIONS = {
  approval: '/assets/bibbi/reactions/approval.webp',
  'delete-confirmation': '/assets/bibbi/reactions/delete-confirmation.webp',
  delighted: '/assets/bibbi/reactions/delighted.webp',
  'empty-vault': '/assets/bibbi/reactions/empty-vault.webp',
  'focused-on-laptop': '/assets/bibbi/reactions/focused-on-laptop.webp',
  'import-complete': '/assets/bibbi/reactions/import-complete.webp',
  'import-export': '/assets/bibbi/reactions/import-export.webp',
  'lightbulb-idea': '/assets/bibbi/reactions/lightbulb-idea.webp',
  microscope: '/assets/bibbi/reactions/microscope.webp',
  searching: '/assets/bibbi/reactions/searching.webp',
  sleepy: '/assets/bibbi/reactions/sleepy.webp',
  smiling: '/assets/bibbi/reactions/smiling.webp',
  tearful: '/assets/bibbi/reactions/tearful.webp',
  thinking: '/assets/bibbi/reactions/thinking.webp',
  waving: '/assets/bibbi/reactions/waving.webp',
} as const;

export type BibbiMood = keyof typeof BIBBI_REACTIONS;

/** How big bibbi shows: never small. A splash or a section's picture, not an icon. */
export const BIBBI_SIZES = {
  md: { className: 'size-24', px: 96 },
  lg: { className: 'size-32', px: 128 },
  xl: { className: 'size-40', px: 160 },
} as const;
