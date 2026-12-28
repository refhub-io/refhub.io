import type { ReactNode } from 'react';
import { SITE_BAND } from '@/config/siteNav';
import { AnimatedGradientBackdrop } from '@/components/layout/AnimatedGradientBackdrop';
import { SiteFooter } from '@/components/landing/SiteFooter';
import { SiteHeader } from '@/components/landing/SiteHeader';

/** The guides' frame: the public header and footer (as on the walkthrough page) around them. */
export function GuidesLayout({ children }: { children: ReactNode }) {
  return (
    <div className="brand-page relative flex min-h-svh flex-col overflow-x-clip bg-background text-foreground">
      <AnimatedGradientBackdrop />
      <div className={SITE_BAND}><SiteHeader /></div>
      <div className="relative mx-auto flex w-full max-w-[1200px] flex-1 flex-col px-5 sm:px-10">
        <main className="flex-1 pb-12">{children}</main>
      </div>
      <div className={SITE_BAND}><SiteFooter /></div>
    </div>
  );
}
