import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/branding/BrandMark';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';

/** A link in the public pages' header: an in-page anchor (href) or a route (to). */
export type SiteHeaderLink = { label: string } & ({ href: string; to?: never } | { to: string; href?: never });

/** The public pages' header (landing, walkthrough): the wordmark home, a few links, theme, sign in. */
export function SiteHeader({ links }: { links: SiteHeaderLink[] }) {
  const { user } = useAuth();
  return (
    <header className="flex items-center justify-between gap-3 py-5 sm:py-7">
      <Link to="/" className="rounded-xl">
        <Wordmark className="text-xl sm:text-2xl" />
      </Link>
      <nav className="flex items-center gap-3 text-sm font-semibold sm:gap-7">
        {links.map((link) => (link.to !== undefined
          ? <Link key={link.label} to={link.to} className="hidden text-muted-foreground hover:text-foreground sm:block">{link.label}</Link>
          : <a key={link.label} href={link.href} className="hidden text-muted-foreground hover:text-foreground sm:block">{link.label}</a>))}
        <ThemeToggle />
        <Button asChild variant="outline" className="rounded-full bg-card/60 px-5">
          <Link to={user ? '/' : '/auth'}>{user ? 'dashboard' : 'sign in'}</Link>
        </Button>
      </nav>
    </header>
  );
}
