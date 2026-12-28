import { AnimatedGradientBackdrop } from '@/components/layout/AnimatedGradientBackdrop';
import { SITE_BAND } from '@/config/siteNav';
import { PromoVideoPlayer } from '@/components/landing/PromoVideoPlayer';
import { SiteFooter } from '@/components/landing/SiteFooter';
import { SiteHeader } from '@/components/landing/SiteHeader';
import { ExternalLink } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

/** The same video on youtube (with chapters), for sharing and for people who'd rather watch there. */
const YOUTUBE_URL = 'https://youtu.be/FIbWd0iM79I';

/**
 * The walkthrough video, as large as the screen allows, with only the public header and footer
 * around it. Public: first-time visitors come here from the landing page's promo video.
 */
export default function Walkthrough() {
  useDocumentTitle('walkthrough');
  return (
    <div className="brand-page relative flex min-h-svh flex-col overflow-hidden bg-background text-foreground">
      <AnimatedGradientBackdrop />
      <div className={SITE_BAND}><SiteHeader /></div>
      <div className="relative mx-auto flex w-full max-w-[1600px] flex-1 flex-col px-5 sm:px-10">
        <main className="flex flex-1 flex-col items-center justify-center pb-4">
          <h1 className="sr-only">refhub walkthrough</h1>
          {/* 16:9, as wide as the screen's height allows below the header and above the footer */}
          <div className="w-full max-w-[calc((100svh-14.5rem)*16/9)] overflow-hidden rounded-3xl border border-border shadow-xl shadow-primary/10">
            <PromoVideoPlayer
              src="/assets/promo/walkthrough/wide.mp4"
              poster="/assets/promo/walkthrough/wide-poster.jpg"
              startMuted={false}
              className="aspect-video w-full"
            />
          </div>
          <a href={YOUTUBE_URL} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-1.5 rounded-md font-mono text-sm text-muted-foreground transition-colors hover:text-foreground">
            watch on youtube <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        </main>
      </div>
      <div className={SITE_BAND}><SiteFooter /></div>
    </div>
  );
}
