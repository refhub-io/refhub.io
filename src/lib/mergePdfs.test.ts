import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: db }));
const { loadStoredPdfs, pdfAfterMerge } = await import('./mergePdfs');

const query = (result: { data: unknown; error: unknown }) => {
  const q = { select: vi.fn(() => q), in: vi.fn(() => q), eq: vi.fn(() => Promise.resolve(result)) };
  return q;
};

beforeEach(() => db.from.mockReset());

describe('loadStoredPdfs: the stored pdf of each of the two sides of a merge', () => {
  it('reads vault copies by vault_publication_id, stored ones only, as id → url', async () => {
    const q = query({ data: [{ vault_publication_id: 'k', publication_id: null, stored_pdf_url: 'https://drive.example/k.pdf' }], error: null });
    db.from.mockReturnValue(q);
    expect(await loadStoredPdfs(['k', 'd'], 'vault')).toEqual({ k: 'https://drive.example/k.pdf' });
    expect(db.from).toHaveBeenCalledWith('publication_pdf_assets');
    expect(q.in).toHaveBeenCalledWith('vault_publication_id', ['k', 'd']);
    expect(q.eq).toHaveBeenCalledWith('status', 'stored');
  });
  it('reads library papers by publication_id', async () => {
    const q = query({ data: [{ vault_publication_id: null, publication_id: 'l', stored_pdf_url: 'https://drive.example/l.pdf' }], error: null });
    db.from.mockReturnValue(q);
    expect(await loadStoredPdfs(['s', 'l'], 'library')).toEqual({ l: 'https://drive.example/l.pdf' });
    expect(q.in).toHaveBeenCalledWith('publication_id', ['s', 'l']);
  });
  it('an error is thrown, never taken for "no pdfs"', async () => {
    db.from.mockReturnValue(query({ data: null, error: { message: 'permission denied' } }));
    await expect(loadStoredPdfs(['k', 'd'], 'vault')).rejects.toThrow('permission denied');
  });
  it('a url that is not http(s) is left out, never linked', async () => {
    db.from.mockReturnValue(query({ data: [{ vault_publication_id: 'k', publication_id: null, stored_pdf_url: 'javascript:alert(1)' }], error: null }));
    expect(await loadStoredPdfs(['k', 'd'], 'vault')).toEqual({});
  });
});

describe('pdfAfterMerge: the kept side\'s pdf once the merge is done', () => {
  const urls = { k: 'https://drive.example/k.pdf', d: 'https://drive.example/d.pdf' };
  it('only the merged-away side has one: it carries over', () => {
    expect(pdfAfterMerge({ d: urls.d }, 'k', 'd', undefined)).toBe(urls.d);
  });
  it('both have one: the picked side\'s; with no pick, the kept side\'s', () => {
    expect(pdfAfterMerge(urls, 'k', 'd', 'd')).toBe(urls.d);
    expect(pdfAfterMerge(urls, 'k', 'd', 'k')).toBe(urls.k);
    expect(pdfAfterMerge(urls, 'k', 'd', undefined)).toBe(urls.k);
  });
  it('neither has one: nothing to say (undefined: the page leaves its pdfs alone)', () => {
    expect(pdfAfterMerge({}, 'k', 'd', undefined)).toBeUndefined();
  });
});
