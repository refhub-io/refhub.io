/**
 * What bibbi's thinking row says (refhub-io/refhub.io#447): present tense while the model thinks,
 * past tense once it's done. refhub's own list, octopus-flavoured, all lowercase.
 */
export const THINKING_WORDS: [present: string, past: string][] = [
  ['thinking', 'thought'],
  ['pondering', 'pondered'],
  ['mulling', 'mulled'],
  ['ruminating', 'ruminated'],
  ['noodling', 'noodled'],
  ['percolating', 'percolated'],
  ['untangling', 'untangled'],
  ['inking', 'inked'],
  ['tentacling', 'tentacled'],
  ['sifting', 'sifted'],
  ['cross-referencing', 'cross-referenced'],
  ['annotating', 'annotated'],
  ['skimming', 'skimmed'],
  ['marinating', 'marinated'],
  ['connecting the dots', 'connected the dots'],
  ['deep diving', 'deep dived'],
  ['squiggling', 'squiggled'],
  ['footnoting', 'footnoted'],
  ['reeling it in', 'reeled it in'],
  ['wiggling', 'wiggled'],
];

/** A stable word for a message, so it doesn't change on every render. */
export function wordFor(seed: string): [string, string] {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return THINKING_WORDS[hash % THINKING_WORDS.length];
}
