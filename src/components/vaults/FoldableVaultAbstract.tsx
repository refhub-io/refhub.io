import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import VaultAbstractBlock from './VaultAbstractBlock';

const STORAGE_KEY = 'refhub_public_vault_header_folded';
const readFolded = () => { try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; } };

/**
 * A public vault's description and abstract, foldable out of the header (which stays on screen as you
 * read on wide screens): one button beside them, the fold gliding, the choice kept in this browser.
 */
export function FoldableVaultAbstract({ abstract, description }: { abstract?: string | null; description?: string | null }) {
  const [folded, setFolded] = useState(readFolded);
  const toggle = () => {
    setFolded((was) => {
      try { localStorage.setItem(STORAGE_KEY, was ? '0' : '1'); } catch { /* a convenience only */ }
      return !was;
    });
  };
  return (
    <div className="flex items-start gap-2">
      <div
        data-fold
        aria-hidden={folded || undefined}
        className={cn(
          'grid min-w-0 flex-1 motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-300 motion-safe:ease-out',
          folded ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
        )}
      >
        <div className="min-h-0 overflow-hidden"><VaultAbstractBlock abstract={abstract} description={description} /></div>
      </div>
      <button
        type="button"
        aria-expanded={!folded}
        aria-label={folded ? 'unfold the header' : 'fold the header'}
        title={folded ? 'show the description' : 'hide the description'}
        onClick={toggle}
        className={cn('ml-auto flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', folded && '-mt-1')}
      >
        <ChevronDown className={cn('size-4 motion-safe:transition-transform motion-safe:duration-300', !folded && 'rotate-180')} />
      </button>
    </div>
  );
}
