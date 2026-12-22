import { describe, expect, it } from 'vitest';
import { normalizeTopic, topicToSlug, slugToTopic, sortTopicMatches, type TopicMatch } from './codexDiscovery';
import type { Publication, Vault } from '@/types/database';

describe('normalizeTopic', () => {
  it('lowercases, trims, and collapses internal whitespace', () => {
    expect(normalizeTopic('  Graph   Drawing  ')).toBe('graph drawing');
  });

  it('treats different-cased/whitespaced variants as the same topic', () => {
    expect(normalizeTopic('Visual Storytelling')).toBe(normalizeTopic('visual   storytelling'));
  });

  it('treats a hyphen as a word separator, same as whitespace', () => {
    expect(normalizeTopic('covid-19')).toBe('covid 19');
    expect(normalizeTopic('Eye-Tracking')).toBe('eye tracking');
    expect(normalizeTopic('multi-touch')).toBe('multi touch');
  });

  it('normalizes a hyphenated source term the same as its space-separated slug form', () => {
    // This is the crux of the bug: a slug is produced from a topic that has
    // already had its hyphens normalized to spaces, so re-deriving a topic
    // from a slug (spaces <- hyphens) must land on the exact same string as
    // normalizing the original hyphenated source text.
    expect(normalizeTopic('covid-19')).toBe(normalizeTopic('covid 19'));
    expect(normalizeTopic('eye-tracking')).toBe(normalizeTopic('eye tracking'));
  });
});

describe('topicToSlug / slugToTopic', () => {
  it('round-trips a simple topic through slug and back', () => {
    const topic = normalizeTopic('graph drawing');
    const slug = topicToSlug(topic);
    expect(slug).toBe('graph-drawing');
    expect(slugToTopic(slug)).toBe('graph drawing');
  });

  it('slugifies a single-word topic without hyphens', () => {
    expect(topicToSlug(normalizeTopic('uncertainty'))).toBe('uncertainty');
  });

  it('round-trips a hyphenated topic through slug and back', () => {
    const topic = normalizeTopic('covid-19');
    const slug = topicToSlug(topic);
    expect(slugToTopic(slug)).toBe(topic);
  });

  it('URL-encodes characters that would otherwise break the single-segment route', () => {
    const topic = normalizeTopic('HCI/CSCW');
    const slug = topicToSlug(topic);
    expect(slug).not.toContain('/');
    expect(slugToTopic(slug)).toBe(topic);
  });
});

const makeVault = (id: string): Vault => ({
  id,
  user_id: 'owner-1',
  name: `Vault ${id}`,
  description: null,
  color: '#000000',
  visibility: 'public',
  public_slug: id,
  category: null,
  abstract: null,
  bibbi_allowed: false, archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});

const makePublication = (id: string, overrides: Partial<Publication> = {}): Publication => ({
  id,
  user_id: 'owner-1',
  title: `Paper ${id}`,
  authors: ['A. Author'],
  year: 2026,
  journal: null,
  volume: null,
  issue: null,
  pages: null,
  doi: null,
  url: null,
  abstract: null,
  pdf_url: null,
  bibtex_key: null,
  publication_type: 'article',
  notes: null,
  booktitle: null,
  chapter: null,
  edition: null,
  editor: null,
  howpublished: null,
  institution: null,
  number: null,
  organization: null,
  publisher: null,
  school: null,
  series: null,
  type: null,
  eid: null,
  isbn: null,
  issn: null,
  keywords: null,
  reading_state: 'unread',
  important: false,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...overrides,
});

const makeMatch = (id: string, overrides: Partial<Publication> = {}): TopicMatch => ({
  publication: makePublication(id, overrides),
  vault: makeVault('v1'),
  signals: [{ type: 'tag', value: 'graph drawing' }],
});

describe('sortTopicMatches', () => {
  it('ranks direct matches above citation-only matches under relevance', () => {
    const direct = makeMatch('p1');
    const citationOnly: TopicMatch = { ...makeMatch('p2'), signals: [{ type: 'citation', viaPublicationId: 'p1' }] };
    const sorted = sortTopicMatches([citationOnly, direct], 'relevance', {}, {});
    expect(sorted.map((m) => m.publication.id)).toEqual(['p1', 'p2']);
  });

  it('sorts by most recent created_at', () => {
    const older = makeMatch('p1', { created_at: '2026-01-01T00:00:00Z' });
    const newer = makeMatch('p2', { created_at: '2026-06-01T00:00:00Z' });
    expect(sortTopicMatches([older, newer], 'recent', {}, {}).map((m) => m.publication.id)).toEqual(['p2', 'p1']);
  });

  it('sorts by vault popularity (favorites + forks)', () => {
    const inQuiet = makeMatch('p1');
    const inPopular: TopicMatch = { ...makeMatch('p2'), vault: makeVault('v2') };
    const popularity = { v1: { favorites: 0, forks: 0 }, v2: { favorites: 10, forks: 5 } };
    expect(sortTopicMatches([inQuiet, inPopular], 'popular', popularity, {}).map((m) => m.publication.id)).toEqual(['p2', 'p1']);
  });

  it('sorts by citation connection count', () => {
    const lessConnected = makeMatch('p1');
    const moreConnected = makeMatch('p2');
    const relationCounts = { p1: 1, p2: 4 };
    expect(sortTopicMatches([lessConnected, moreConnected], 'connected', {}, relationCounts).map((m) => m.publication.id)).toEqual(['p2', 'p1']);
  });
});
