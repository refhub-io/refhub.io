import { Link } from 'react-router-dom';
import { FileText, HelpCircle, LifeBuoy, Shield, type LucideIcon } from 'lucide-react';
import { useKeyboardContext } from '@/contexts/KeyboardContext';
import { SITE_FOOTER_LINKS } from '@/config/siteNav';
import { copyrightLine } from '@/lib/copyright';

const ICONS: Record<(typeof SITE_FOOTER_LINKS)[number]['icon'], LucideIcon> = { support: LifeBuoy, privacy: Shield, terms: FileText };
const ITEM = 'inline-flex min-h-10 min-w-9 items-center justify-center gap-1.5 rounded-lg transition-colors hover:text-foreground sm:min-h-0 sm:min-w-0';

/**
 * The public pages' footer, the same on every one: the help center, support, privacy, terms, and the
 * copyright. On phones the links are icons (their names stay for screen readers and on hover).
 */
export function SiteFooter() {
  const { openHelpOverlay } = useKeyboardContext();
  return (
    <footer className="mt-auto flex items-center justify-between gap-x-6 gap-y-3 border-t border-border/60 py-5 pr-14 text-sm text-muted-foreground sm:py-6 lg:pr-0">
      <p className="whitespace-nowrap">{copyrightLine()}</p>
      <div className="flex items-center gap-0.5 sm:gap-5">
        <button type="button" onClick={() => openHelpOverlay('home')} title="help center" className={ITEM}>
          <HelpCircle aria-hidden="true" className="size-4 sm:hidden" />
          <span className="sr-only sm:not-sr-only">help center</span>
        </button>
        {SITE_FOOTER_LINKS.map((link) => {
          const Icon = ICONS[link.icon];
          return (
            <Link key={link.to} to={link.to} title={link.label} className={ITEM}>
              <Icon aria-hidden="true" className="size-4 sm:hidden" />
              <span className="sr-only sm:not-sr-only">{link.label}</span>
            </Link>
          );
        })}
      </div>
    </footer>
  );
}
