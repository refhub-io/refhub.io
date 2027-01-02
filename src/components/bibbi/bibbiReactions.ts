// bibbi's reactions: one picture per mood, drawn on a tile by BibbiReaction. The pictures have no
// background of their own (refhub-assets: bibbi-reactions/transparent). Add a mood by putting its
// 640px WebP in public/assets/bibbi/reactions/ and running npm run images:build.
export const BIBBI_REACTIONS = {
  approval: '/assets/bibbi/reactions/approval.webp',
  'authentication-pin': '/assets/bibbi/reactions/authentication-pin.webp',
  celebrating: '/assets/bibbi/reactions/celebrating.webp',
  'coffee-and-checklist': '/assets/bibbi/reactions/coffee-and-checklist.webp',
  'connection-error': '/assets/bibbi/reactions/connection-error.webp',
  'delete-confirmation': '/assets/bibbi/reactions/delete-confirmation.webp',
  delighted: '/assets/bibbi/reactions/delighted.webp',
  'empty-vault': '/assets/bibbi/reactions/empty-vault.webp',
  'focused-on-laptop': '/assets/bibbi/reactions/focused-on-laptop.webp',
  'hugging-heart': '/assets/bibbi/reactions/hugging-heart.webp',
  'import-complete': '/assets/bibbi/reactions/import-complete.webp',
  'import-export': '/assets/bibbi/reactions/import-export.webp',
  'lab-experiment': '/assets/bibbi/reactions/lab-experiment.webp',
  'lightbulb-idea': '/assets/bibbi/reactions/lightbulb-idea.webp',
  microscope: '/assets/bibbi/reactions/microscope.webp',
  'overwhelmed-melting': '/assets/bibbi/reactions/overwhelmed-melting.webp',
  'reviewing-paper': '/assets/bibbi/reactions/reviewing-paper.webp',
  searching: '/assets/bibbi/reactions/searching.webp',
  sleepy: '/assets/bibbi/reactions/sleepy.webp',
  smiling: '/assets/bibbi/reactions/smiling.webp',
  tearful: '/assets/bibbi/reactions/tearful.webp',
  thinking: '/assets/bibbi/reactions/thinking.webp',
  warning: '/assets/bibbi/reactions/warning.webp',
  waving: '/assets/bibbi/reactions/waving.webp',
} as const;

export type BibbiMood = keyof typeof BIBBI_REACTIONS;

/** How big bibbi shows: never small. A splash or a section's picture, not an icon. */
export const BIBBI_SIZES = {
  md: { className: 'size-24', px: 96 },
  lg: { className: 'size-32', px: 128 },
  xl: { className: 'size-40', px: 160 },
  /** A page's main picture (the sign-in page). */
  hero: { className: 'size-80', px: 320 },
  /** Fills a hero frame that sizes itself with the screen (meet-bibbi), square. Only for large frames. */
  fill: { className: 'w-full aspect-square', px: 352 },
} as const;

/** The tile bibbi sits on, the same in both themes. The error screen draws it too, without React's image component. */
export const BIBBI_TILE = 'relative inline-flex shrink-0 overflow-hidden rounded-[30%] bg-[hsl(var(--blush))]';

/** The sizes the image build makes of a reaction (npm run images:build), for a plain <img srcset>. */
export const BIBBI_REACTION_WIDTHS = [96, 160, 240, 320, 480] as const;
