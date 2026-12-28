/** The width the header and footer sit in on every public page, so they don't move between pages. */
export const SITE_BAND = 'relative z-10 mx-auto w-full max-w-[1216px] px-5 sm:px-10 lg:px-14';

// The public pages' links, in one place: the header's (SiteHeader) and the footer's (SiteFooter).
export const SITE_HEADER_LINKS = [
  { to: '/about', label: 'about' },
  { to: '/guides', label: 'guides' },
  { to: '/walkthrough', label: 'walkthrough' },
  { to: '/codex', label: 'the codex' },
] as const;

/** After the help center button. */
export const SITE_FOOTER_LINKS = [
  { to: '/support', label: 'support', icon: 'support' },
  { to: '/privacy', label: 'privacy', icon: 'privacy' },
  { to: '/tos', label: 'terms', icon: 'terms' },
] as const;
