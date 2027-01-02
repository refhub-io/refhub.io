// bibbi's reactions: one picture per mood, drawn on a tile by BibbiReaction. The pictures have no
// background of their own (refhub-assets: bibbi-reactions/transparent). Add a mood by putting its
// 640px WebP in public/assets/bibbi/reactions/ and running npm run images:build.
export const BIBBI_REACTIONS = {
  delighted: '/assets/bibbi/reactions/delighted.webp',
  'empty-vault': '/assets/bibbi/reactions/empty-vault.webp',
  'focused-on-laptop': '/assets/bibbi/reactions/focused-on-laptop.webp',
  'lightbulb-idea': '/assets/bibbi/reactions/lightbulb-idea.webp',
  searching: '/assets/bibbi/reactions/searching.webp',
  sleepy: '/assets/bibbi/reactions/sleepy.webp',
  smiling: '/assets/bibbi/reactions/smiling.webp',
  thinking: '/assets/bibbi/reactions/thinking.webp',
  waving: '/assets/bibbi/reactions/waving.webp',
} as const;

export type BibbiMood = keyof typeof BIBBI_REACTIONS;
