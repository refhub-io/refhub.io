import { useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { guideImageSrc } from '@/lib/guides';

const WIDTH = 1400;
const HEIGHT = 900;

/** Both themes' screenshot; CSS shows the one matching the page's theme. */
function ThemedImages({ slug, image, alt, eager, className }: { slug: string; image: string; alt: string; eager: boolean; className: string }) {
  const loading = eager ? 'eager' : 'lazy';
  return (
    <>
      <img src={guideImageSrc(slug, image, 'light')} alt={alt} width={WIDTH} height={HEIGHT} loading={loading} decoding="async" className={`${className} dark:hidden`} />
      <img src={guideImageSrc(slug, image, 'dark')} alt={alt} width={WIDTH} height={HEIGHT} loading="lazy" decoding="async" className={`${className} hidden dark:block`} />
    </>
  );
}

/** A guide step's screenshot; clicking it opens it as large as the screen allows. */
export function GuideScreenshot({ slug, image, title, eager = false }: { slug: string; image: string; title: string; eager?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <figure className="m-0">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`enlarge screenshot: ${title}`}
        className="group relative block w-full cursor-zoom-in overflow-hidden rounded-xl border border-border bg-card shadow-lg shadow-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ThemedImages slug={slug} image={image} alt={title} eager={eager} className="block h-auto w-full" />
        <span aria-hidden="true" className="absolute right-2 top-2 rounded-md bg-background/80 p-1.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Maximize2 className="size-4" />
        </span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[95svh] w-[min(96vw,1400px)] max-w-none gap-2 overflow-auto p-2 sm:p-3">
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <DialogDescription className="sr-only">the screenshot, enlarged</DialogDescription>
          <ThemedImages slug={slug} image={image} alt={title} eager className="block h-auto w-full rounded-lg" />
        </DialogContent>
      </Dialog>
    </figure>
  );
}
