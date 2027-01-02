import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { GuidesLayout } from '@/components/guides/GuidesLayout';
import { GuideScreenshot } from '@/components/guides/GuideScreenshot';
import { InlineMarks } from '@/components/guides/InlineMarks';
import { GUIDE_CATEGORIES, guideBySlug, type Guide as GuideData, type GuideStep } from '@/lib/guides';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

const anchor = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const backLink = (
  <Link to="/guides" className="inline-flex items-center gap-1.5 rounded-md font-mono text-sm text-muted-foreground transition-colors hover:text-foreground">
    <ArrowLeft className="size-3.5" aria-hidden="true" /> all guides
  </Link>
);

function StepMedia({ guide, step, eager }: { guide: GuideData; step: GuideStep; eager: boolean }) {
  if (step.image) return <GuideScreenshot slug={guide.slug} image={step.image} title={step.title} eager={eager} />;
  if (step.code) {
    return (
      <pre className="m-0 self-start max-h-[32rem] overflow-auto rounded-xl border border-border bg-card p-4 font-mono text-xs leading-relaxed text-foreground shadow-lg shadow-primary/10">
        {step.code}
      </pre>
    );
  }
  if (step.menu) {
    return (
      <div className="self-start rounded-xl border border-border bg-card p-4 shadow-lg shadow-primary/10">
        <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 font-mono text-xs">
          {step.menu.items.map((item, i) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              {i > 0 && <ChevronRight className="size-3 text-muted-foreground" aria-hidden="true" />}
              <span className="rounded-md border border-border bg-muted/60 px-2 py-1 text-foreground">{item}</span>
            </li>
          ))}
        </ol>
        <p className="mb-0 mt-3 text-sm text-muted-foreground"><InlineMarks text={step.menu.tip} /></p>
      </div>
    );
  }
  return null;
}

/** One guide: its steps, each with a caption and a screenshot you can enlarge. */
export default function Guide() {
  const { slug } = useParams();
  const guide = guideBySlug(slug);
  useDocumentTitle(guide ? guide.title : 'guide not found');

  if (!guide) {
    return (
      <GuidesLayout>
        <div className="py-20 text-center">
          <BibbiReaction mood="searching" size="lg" className="mb-4" />
          <p className="font-mono text-sm text-muted-foreground">// guide_not_found</p>
          <p className="mt-2 text-muted-foreground">there's no guide at this address.</p>
          <div className="mt-6">{backLink}</div>
        </div>
      </GuidesLayout>
    );
  }

  const category = GUIDE_CATEGORIES.find((c) => c.id === guide.category);
  let n = 0;
  return (
    <GuidesLayout>
      <article>
        <header className="pb-8 pt-4 sm:pt-8">
          {backLink}
          <p className="mt-6 font-mono text-xs font-medium text-primary sm:text-sm">{`// guides · ${category?.title ?? ''}`}</p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">{guide.title}</h1>
          <p className="mt-4 max-w-3xl text-lg text-muted-foreground"><InlineMarks text={guide.intro} /></p>
          <ul className="mt-5 flex list-none flex-wrap gap-2 p-0">
            {guide.facts.map((fact) => (
              <li key={fact} className="rounded-full border border-border bg-card/70 px-3 py-1 font-mono text-xs text-muted-foreground">{fact}</li>
            ))}
          </ul>
          <nav aria-label="sections" className="mt-6">
            <ul className="flex list-none flex-wrap gap-2 p-0">
              {guide.sections.map((section) => (
                <li key={section.title}>
                  <a href={`#${anchor(section.title)}`} className="inline-block rounded-full border border-border bg-card px-3 py-1.5 text-sm transition-colors hover:border-primary">{section.title}</a>
                </li>
              ))}
              {guide.lists && (
                <li><a href="#what-comes-across" className="inline-block rounded-full border border-border bg-card px-3 py-1.5 text-sm transition-colors hover:border-primary">what comes across</a></li>
              )}
            </ul>
          </nav>
        </header>

        {guide.sections.map((section) => (
          <section key={section.title} aria-labelledby={anchor(section.title)} className="scroll-mt-6">
            <h2 id={anchor(section.title)} className="scroll-mt-6 border-b border-border pb-2 pt-6 font-mono text-sm font-semibold text-primary">
              <span aria-hidden="true">// </span>{section.title}
            </h2>
            <ol className="m-0 list-none p-0">
              {section.steps.map((step) => {
                n += 1;
                return (
                  <li key={step.title} id={anchor(step.title)} className="grid scroll-mt-6 gap-5 border-b border-border/60 py-8 last:border-b-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-8">
                    <div>
                      <span aria-hidden="true" className="inline-flex size-8 items-center justify-center rounded-full bg-primary font-mono text-sm font-semibold text-primary-foreground">{n}</span>
                      <h3 className="mt-3 text-xl font-bold">{step.title}</h3>
                      <p className="mt-2 text-muted-foreground"><InlineMarks text={step.text} /></p>
                    </div>
                    <StepMedia guide={guide} step={step} eager={n <= 2} />
                  </li>
                );
              })}
            </ol>
          </section>
        ))}

        {guide.lists && (
          <section aria-labelledby="what-comes-across" className="pt-6">
            <h2 id="what-comes-across" className="scroll-mt-6 border-b border-border pb-2 font-mono text-sm font-semibold text-primary">
              <span aria-hidden="true">// </span>what comes across
            </h2>
            <div className="grid gap-5 pt-6 md:grid-cols-3">
              {guide.lists.map((list) => (
                <div key={list.title} className="rounded-xl border border-border bg-card/70 p-4">
                  <h3 className="font-mono text-sm font-semibold">{list.title}</h3>
                  <ul className="mt-2 space-y-1.5 pl-4 text-sm text-muted-foreground">
                    {list.items.map((item) => <li key={item}><InlineMarks text={item} /></li>)}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        <p className="mt-10 rounded-xl border border-border bg-card/70 p-4 text-sm text-muted-foreground"><InlineMarks text={guide.note} /></p>
        <div className="mt-8">{backLink}</div>
      </article>
    </GuidesLayout>
  );
}
