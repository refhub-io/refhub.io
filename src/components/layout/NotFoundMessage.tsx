import type { ReactNode } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';

interface NotFoundMessageProps {
  subject: 'page' | 'vault' | 'researcher' | 'smart collection';
  children: ReactNode;
}

export function NotFoundMessage({ subject, children }: NotFoundMessageProps) {
  useDocumentTitle(`404 • ${subject} not found`);

  return (
    <div className="mx-auto max-w-full px-4 py-10 text-center">
      <div aria-hidden="true" className="flex items-center justify-center gap-[0.08em] text-[clamp(5rem,27vw,13rem)] font-extrabold leading-none text-primary">
        4
        <ProgressiveImage
          src="/assets/bibbi/lost-in-space.webp"
          sizes="(min-width: 640px) 220px, 30vw"
          alt=""
          className="size-[1.08em] -rotate-6 rounded-full"
          priority
        />
        4
      </div>
      <h1 className="mt-9 break-words font-mono text-base font-bold sm:text-2xl">
        <span className="sr-only">404 • {subject} not found</span>
        <span aria-hidden="true">// {subject.replace(' ', '_')}_not_found</span>
      </h1>
      <figure className="mt-5">
        <blockquote className="mx-auto max-w-xs text-lg font-medium leading-relaxed sm:text-xl">
          “i’ve got eight arms and i still can’t find it.”
        </blockquote>
        <figcaption className="mt-2 font-mono text-sm text-muted-foreground">— bibbi</figcaption>
      </figure>
      <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div>
    </div>
  );
}
