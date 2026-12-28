/**
 * Which section is being read: the last heading above the top quarter of the window, or the last
 * section once the text is scrolled to its end (its heading may never get that far up).
 * `tops` are the headings' offsets from the top of the scrolled text, in order.
 */
export function currentSection(
  tops: { id: string; top: number }[],
  { scrollTop, clientHeight, scrollHeight }: { scrollTop: number; clientHeight: number; scrollHeight: number },
): string | undefined {
  if (!tops.length) return undefined;
  if (scrollTop + clientHeight >= scrollHeight - 2) return tops[tops.length - 1].id;
  const line = scrollTop + clientHeight * 0.25;
  let current = tops[0].id;
  for (const t of tops) if (t.top <= line) current = t.id;
  return current;
}
