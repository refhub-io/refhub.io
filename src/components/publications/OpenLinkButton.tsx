import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getValidHttpUrl } from '@/lib/safeUrl';

/** Opens a link field's value in a new tab; disabled unless it's a valid http(s) URL. */
export function OpenLinkButton({ value, label }: { value: string | null | undefined; label: string }) {
  const href = getValidHttpUrl(value);
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      disabled={!href}
      aria-label={`Open ${label} in a new tab`}
      title={href ? `Open ${label}` : `Enter a valid http(s) URL to open ${label}`}
      onClick={() => {
        if (!href) return;
        window.open(href, '_blank', 'noopener,noreferrer');
      }}
      className="shrink-0"
    >
      <ExternalLink className="w-3.5 h-3.5" />
    </Button>
  );
}
