/**
 * Brings a help center section into view and briefly highlights it. Only its own scroll area moves,
 * and only vertically: scrollIntoView also scrolled the dialog sideways when a wide code block made
 * the content wider than it. `offset` leaves room for the sticky search above the content.
 */
export function scrollToSection(el: Element | null, { offset = 88 }: { offset?: number } = {}) {
  if (!el) return;
  const area = el.closest<HTMLElement>('[data-help-scroll]');
  if (area) area.scrollTop += el.getBoundingClientRect().top - area.getBoundingClientRect().top - offset;
  el.setAttribute('data-help-flash', '');
  window.setTimeout(() => el.removeAttribute('data-help-flash'), 1200);
}
