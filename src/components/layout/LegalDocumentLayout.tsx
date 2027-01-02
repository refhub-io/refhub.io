import { BibbiReaction } from "@/components/bibbi/BibbiReaction";
import type { BibbiMood } from "@/components/bibbi/bibbiReactions";
import { SiteHeader } from '@/components/landing/SiteHeader';
import { SITE_BAND } from '@/config/siteNav';
import { SiteFooter } from '@/components/landing/SiteFooter';
import type { ReactNode } from "react";
import { FileText, LifeBuoy, Scale, Shield } from "lucide-react";

import { AnimatedGradientBackdrop } from "@/components/layout/AnimatedGradientBackdrop";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface LegalSection {
  heading: string;
  /** Paragraphs: text, or text with links (the support page). */
  body: readonly ReactNode[];
}

interface LegalDocumentLayoutProps {
  title: string;
  eyebrow: string;
  summary: string;
  lastUpdated: string;
  icon: "privacy" | "terms" | "support";
  sections: LegalSection[];
  /** A bibbi beside the heading (support); the legal pages stay plain. */
  bibbi?: BibbiMood;
}

export function LegalDocumentLayout({
  title,
  eyebrow,
  summary,
  lastUpdated,
  icon,
  sections,
  bibbi,
}: LegalDocumentLayoutProps) {
  const DocumentIcon = icon === "privacy" ? Shield : icon === "support" ? LifeBuoy : Scale;

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-background text-foreground">
      <AnimatedGradientBackdrop />

      <div className={SITE_BAND}><SiteHeader /></div>
      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 sm:px-6 lg:px-8">

        <main className="flex-1 pb-6">
          <Card className="border border-border/60 bg-card/80 shadow-2xl shadow-black/15 backdrop-blur-xl">
            <CardContent className="p-0">
              <div className={cn("border-b border-border/60 px-6 py-8 sm:px-10", bibbi && "flex flex-col-reverse gap-6 md:flex-row md:items-start md:justify-between")}>
                <div>
                <div className="mb-4 inline-flex items-center gap-3 rounded-full border border-primary/20 bg-primary/10 px-4 py-2 text-xs font-mono tracking-wide text-primary">
                  <DocumentIcon className="h-4 w-4" />
                  {eyebrow}
                </div>

                <div className="space-y-4">
                  <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
                    {title}
                  </h1>
                  <p className="max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg">
                    {summary}
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-background/60 px-3 py-1.5 font-mono">
                    <FileText className="h-3.5 w-3.5" />
                    v1 • last_updated: {lastUpdated}
                  </span>
                </div>
                </div>
                {bibbi && <BibbiReaction mood={bibbi} size="lg" priority />}
              </div>

              <div className="px-6 py-8 sm:px-10">
                <div className="space-y-8">
                  {sections.map((section) => (
                    <section key={section.heading} className="space-y-3">
                      <h2
                        className={cn(
                          "text-xl font-semibold tracking-tight sm:text-2xl",
                          "text-foreground"
                        )}
                      >
                        {section.heading}
                      </h2>
                      <div className="space-y-3 text-sm leading-7 text-muted-foreground sm:text-base">
                        {section.body.map((paragraph, index) => (
                          <p key={index}>{paragraph}</p>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </main>

      </div>
      <div className={SITE_BAND}><SiteFooter /></div>
    </div>
  );
}
