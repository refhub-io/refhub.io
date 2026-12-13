import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Link2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { showToast } from '@/lib/toast';

/** A public vault's link: the slug to type, whether it's free, and the full URL to copy. */
export function VaultPublicLinkField({ slug, onSlugChange, available, checking }: {
  slug: string;
  onSlugChange: (typed: string) => void;
  /** Free (true), taken (false), or not checked yet (null). */
  available: boolean | null;
  checking: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const copyButtonRef = useRef<HTMLDivElement>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current); }, []);
  const publicUrl = `${window.location.origin}/public/${slug}`;

  const copy = () => {
    void navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
    showToast({ title: 'Link copied', source: copyButtonRef });
  };

  return (
    <div className="space-y-3 p-4 rounded-xl border-2 border-neon/30 bg-neon/5">
      <Label className="text-xs font-mono text-muted-foreground">public_url_slug</Label>
      <div className="relative">
        <Input
          value={slug}
          onChange={(e) => onSlugChange(e.target.value)}
          placeholder="my-research-vault"
          className={`font-mono text-sm pr-10 ${
            available === false ? 'border-destructive focus-visible:ring-destructive' :
            available === true ? 'border-neon focus-visible:ring-neon' : ''
          }`}
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2">
          {checking ? (
            <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
          ) : available === true ? (
            <Check className="w-4 h-4 text-neon" />
          ) : available === false ? (
            <X className="w-4 h-4 text-destructive" />
          ) : null}
        </div>
      </div>
      {available === false && (
        <p className="text-xs text-destructive font-mono">
          // slug_already_taken - please choose another
        </p>
      )}
      {available === true && slug && (
        <p className="text-xs text-neon font-mono">
          // slug_available ✨
        </p>
      )}
      <div className="flex items-center gap-2 p-2 rounded-lg bg-background/50 border border-border">
        <Link2 className="w-4 h-4 text-muted-foreground shrink-0" />
        <code className="text-xs text-muted-foreground truncate flex-1">
          {publicUrl}
        </code>
        <div ref={copyButtonRef} className="flex shrink-0 flex-col gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Copy public link"
            className="h-7 w-7 shrink-0"
            onClick={copy}
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-neon" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
