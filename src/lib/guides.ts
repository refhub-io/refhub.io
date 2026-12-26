// The public guides (#493): step-by-step articles with screenshots. Each guide is a JSON file in
// src/content/guides/, made by the guides capture scripts (refhub-promo/guides/to-app.py); its
// screenshots are public/assets/guides/<slug>/<shot>-<light|dark>.webp.
import categoriesJson from '@/content/guides/categories.json';

export type GuideTheme = 'light' | 'dark';

export interface GuideStep {
  title: string;
  /** The caption, with **bold** and `code` marks. */
  text: string;
  /** A screenshot's name, without theme or extension. */
  image?: string;
  /** A code or terminal block shown instead of a screenshot. */
  code?: string;
  /** Menu choices in another app, shown as a path, with a tip below. */
  menu?: { items: string[]; tip: string };
}

export interface Guide {
  slug: string;
  category: string;
  order: number;
  title: string;
  /** A sentence for search engines and link previews. */
  summary: string;
  intro: string;
  facts: string[];
  note: string;
  sections: { title: string; steps: GuideStep[] }[];
  /** Closing lists (what comes across, what doesn't, …). */
  lists?: { title: string; items: string[] }[];
}

export interface GuideCategory {
  id: string;
  title: string;
}

export const GUIDE_CATEGORIES: GuideCategory[] = categoriesJson;

const files = import.meta.glob<Guide>(['@/content/guides/*.json', '!@/content/guides/categories.json'], { eager: true, import: 'default' });

export const guides: Guide[] = Object.values(files).sort((a, b) => a.order - b.order);

export function guideBySlug(slug: string | undefined): Guide | undefined {
  return guides.find((guide) => guide.slug === slug);
}

/** The categories in order, each with its guides. */
export function guidesByCategory(): { category: GuideCategory; guides: Guide[] }[] {
  return GUIDE_CATEGORIES.map((category) => ({ category, guides: guides.filter((guide) => guide.category === category.id) }))
    .filter((group) => group.guides.length > 0);
}

export function guideImageSrc(slug: string, image: string, theme: GuideTheme): string {
  return `/assets/guides/${slug}/${image}-${theme}.webp`;
}

export function guideStepCount(guide: Guide): number {
  return guide.sections.reduce((n, section) => n + section.steps.length, 0);
}
