import { Link, useLocation } from 'react-router-dom';
import { HelpCircle, LayoutDashboard, LogIn, Menu } from 'lucide-react';
import { Wordmark } from '@/components/branding/BrandMark';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAuth } from '@/hooks/useAuth';
import { useKeyboardContext } from '@/contexts/KeyboardContext';
import { SITE_HEADER_LINKS } from '@/config/siteNav';
import { cn } from '@/lib/utils';

/**
 * The public pages' header, the same on every one: the wordmark home; about, guides, walkthrough and
 * the codex (the current page marked); then the help center, theme and sign in. On phones the links
 * fold into a menu.
 */
export function SiteHeader() {
  const { user } = useAuth();
  const { openHelpOverlay } = useKeyboardContext();
  const { pathname } = useLocation();
  const current = (to: string) => pathname === to || pathname.startsWith(`${to}/`);
  return (
    <header className="flex items-center justify-between gap-3 py-5 sm:py-7">
      <Link to="/" className="rounded-xl">
        <Wordmark className="text-xl sm:text-2xl" />
      </Link>
      <div className="flex items-center gap-1.5 text-sm font-semibold sm:gap-3">
        <nav aria-label="site" className="mr-2 hidden items-center gap-6 md:flex lg:mr-4 lg:gap-7">
          {SITE_HEADER_LINKS.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              aria-current={current(link.to) ? 'page' : undefined}
              className={cn('transition-colors hover:text-foreground', current(link.to) ? 'text-foreground' : 'text-muted-foreground')}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="menu" className="size-10 md:hidden">
              <Menu className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44 font-semibold">
            {SITE_HEADER_LINKS.map((link) => (
              <DropdownMenuItem key={link.to} asChild className="min-h-10">
                <Link to={link.to} aria-current={current(link.to) ? 'page' : undefined}>{link.label}</Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon" aria-label="help center" title="help center (?)" onClick={() => openHelpOverlay('home')} className="size-10 text-muted-foreground hover:text-foreground">
          <HelpCircle className="size-5" />
        </Button>
        <ThemeToggle />
        {/* on phones an icon, from sm the words */}
        <Button asChild variant="outline" className="ml-1 size-10 rounded-full bg-card/60 p-0 sm:w-auto sm:px-5">
          <Link to={user ? '/dashboard' : '/auth'} aria-label={user ? 'dashboard' : 'sign in'}>
            {user ? <LayoutDashboard className="size-4 sm:hidden" /> : <LogIn className="size-4 sm:hidden" />}
            <span className="hidden sm:inline">{user ? 'dashboard' : 'sign in'}</span>
          </Link>
        </Button>
      </div>
    </header>
  );
}
