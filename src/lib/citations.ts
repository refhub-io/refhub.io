/**
 * bibbi's paper marker, `[[item:<id>]]` or `[[item:<id>|p.6]]` (refhub-io/refhub.io#447): in its
 * answers (citations, the part after | says where) and in the user's messages (papers mentioned
 * with @). Group 1 is the paper id, group 2 the place, if any. The one definition: everything
 * that reads markers imports it (src/lib/sourceRules.test.ts checks).
 */
const CITATION = /\[\[item:([0-9a-zA-Z-]+)(?:\|([^\]]{1,40}))?\]\]/g;

/** A fresh global matcher each call, so no caller shares lastIndex with another. */
export function citationPattern(): RegExp {
  return new RegExp(CITATION.source, 'g');
}

/** The paper ids marked in a text, in order, with repeats. */
export function citedItemIds(text: string): string[] {
  return [...text.matchAll(citationPattern())].map((match) => match[1]);
}
