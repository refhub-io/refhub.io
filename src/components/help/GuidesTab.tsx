import { ArrowRight } from 'lucide-react';
import { guidesByCategory, guideStepCount } from '@/lib/guides';

/** The step-by-step guides by category, each opening its page in the app. */
export function GuidesTab({ onNavigate }: { onNavigate: (href: string) => void }) {
  return (
    <div className="space-y-7 px-6 py-5">
      {guidesByCategory().filter(({ guides }) => guides.length > 0).map(({ category, guides }) => (
        <section key={category.id} aria-labelledby={`guides-${category.id}`}>
          <h4 id={`guides-${category.id}`} className="mb-3 font-mono text-xs font-bold uppercase tracking-[0.15em] text-primary">
            {category.title}
          </h4>
          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {guides.map((guide) => {
              const href = `/guides/${guide.slug}`;
              return (
                <li key={guide.slug}>
                  <a
                    href={href}
                    onClick={(event) => { event.preventDefault(); onNavigate(href); }}
                    className="group flex h-full items-start justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-4 py-3 transition-colors hover:border-primary/50 hover:bg-primary/5"
                  >
                    <span className="min-w-0">
                      <span className="block font-mono text-sm font-semibold text-foreground">{guide.title}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{guideStepCount(guide)} steps</span>
                    </span>
                    <ArrowRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
