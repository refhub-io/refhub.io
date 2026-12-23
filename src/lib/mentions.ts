// Mentioning papers in the bibbi chat with @ (refhub-io/refhub.io#447, bibbi reads PDFs). In the
// composer a picked paper reads @[its title]; on send it becomes [[item:<id>]], the marker bibbi's
// answers already use, so the model knows exactly which paper is meant.

export interface Mention {
  id: string;
  label: string;
}

/** The longest @ query the composer looks up (a title fragment, spaces allowed). */
const MAX_QUERY = 60;

/**
 * The @ query the caret is in: an @ at the start or after a space, then text up to the caret with
 * no new line and no "[" (a finished mention). Null when the caret isn't in one.
 */
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.length > MAX_QUERY || /[\n[\]]/.test(query)) return null;
  return { start: at, query };
}

/** A title as a mention's label: square brackets would end the mention early. */
export function mentionLabel(title: string): string {
  return title.replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim();
}

/** The text with the @ query (start to caret) replaced by @[label] and a space; the caret after it. */
export function insertMention(text: string, start: number, caret: number, title: string): { text: string; caret: number } {
  const token = `@[${mentionLabel(title)}] `;
  return { text: text.slice(0, start) + token + text.slice(caret), caret: start + token.length };
}

/** The message as sent: each @[label] of a picked paper becomes [[item:<id>]]; anything else stays. */
export function encodeMentions(text: string, mentions: Mention[]): string {
  const byLabel = new Map(mentions.map((m) => [m.label, m.id]));
  return text.replace(/@\[([^\]]+)\]/g, (whole, label: string) => {
    const id = byLabel.get(label);
    return id ? `[[item:${id}]]` : whole;
  });
}

/** The picked papers still in the text (a mention whose @[label] was deleted is dropped). */
export function mentionsIn(text: string, mentions: Mention[]): Mention[] {
  return mentions.filter((m, i) => text.includes(`@[${m.label}]`) && mentions.findIndex((o) => o.label === m.label) === i);
}
