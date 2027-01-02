import { Link } from 'react-router-dom';
import { GuidesLayout } from '@/components/guides/GuidesLayout';
import { guideImageSrc, guidesByCategory, guideStepCount, type Guide } from '@/lib/guides';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { InlineMarks } from '@/components/guides/InlineMarks';
import { MoreHelp } from '@/components/help/MoreHelp';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

function firstImage(guide: Guide): string | undefined {
  return guide.sections.flatMap((section) => section.steps).find((step) => step.image)?.image;
}

function GuideCard({ guide }: { guide: Guide }) {
  const image = firstImage(guide);
  return (
    <Link
      to={`/guides/${guide.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card/70 shadow-sm backdrop-blur-sm transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {image && (
        <div aria-hidden="true" className="aspect-[14/9] overflow-hidden border-b border-border bg-muted">
          <img src={guideImageSrc(guide.slug, image, 'light')} alt="" width={1400} height={900} loading="lazy" decoding="async" className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02] dark:hidden" />
          <img src={guideImageSrc(guide.slug, image, 'dark')} alt="" width={1400} height={900} loading="lazy" decoding="async" className="hidden h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02] dark:block" />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="font-mono text-base font-semibold text-foreground group-hover:text-primary">{guide.title}</h3>
        <p className="line-clamp-3 text-sm text-muted-foreground"><InlineMarks text={guide.intro} /></p>
        <p className="mt-auto pt-1 font-mono text-xs text-muted-foreground">{`// ${guide.facts[0]} · ${guideStepCount(guide)} steps`}</p>
      </div>
    </Link>
  );
}

/** Every guide, by category. Public: linked from the footer, the help center and what's new. */
export default function Guides() {
  useDocumentTitle('guides');
  return (
    <GuidesLayout>
      <div className="flex flex-col-reverse gap-6 pb-8 pt-6 sm:pt-10 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="font-mono text-xs font-medium text-primary sm:text-sm">// guides</p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">guides</h1>
          <p className="mt-4 max-w-2xl text-muted-foreground">step by step, with screenshots: your first vault, working with others, finding papers, bibbi and agents, and moving over from another reference manager.</p>
        </div>
        <BibbiReaction mood="reviewing-paper" size="lg" priority />
      </div>
      <div className="space-y-12">
        {guidesByCategory().map(({ category, guides }) => (
          <section key={category.id} aria-labelledby={`guides-${category.id}`}>
            <h2 id={`guides-${category.id}`} className="mb-4 font-mono text-sm font-semibold text-primary">
              <span aria-hidden="true">// </span>{category.title}
            </h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {guides.map((guide) => <GuideCard key={guide.slug} guide={guide} />)}
            </div>
          </section>
        ))}
      </div>

      <section aria-labelledby="guides-more-help" className="mt-14 border-t border-border/60 pt-8">
        <h2 id="guides-more-help" className="mb-4 font-mono text-sm font-semibold text-primary">// more_help</h2>
        <MoreHelp exclude="guides" />
      </section>
    </GuidesLayout>
  );
}
