import { Link } from 'react-router-dom';

/** The public pages' footer (landing, walkthrough, guides). */
export function SiteFooter() {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 py-6 text-sm text-muted-foreground">
      <p>&copy; 2026 refhub.io</p>
      <div className="flex items-center gap-4">
        <Link to="/guides" className="transition-colors hover:text-foreground">guides</Link>
        <Link to="/privacy" className="transition-colors hover:text-foreground">privacy</Link>
        <Link to="/tos" className="transition-colors hover:text-foreground">terms</Link>
        <Link to="/support" className="transition-colors hover:text-foreground">support</Link>
        <Link to="/codex" className="transition-colors hover:text-foreground">the codex</Link>
      </div>
    </footer>
  );
}
