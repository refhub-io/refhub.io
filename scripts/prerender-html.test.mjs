import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { failureMatters, metaDescription, pageFile, publicVaultFile, renderProblem, withPageMeta, withRenderedRoot } from './prerender-html.mjs';

const template = '<!doctype html><html><head><title>t</title></head><body><div id="root"></div><script type="module" src="/assets/index.js"></script></body></html>';

describe('pageFile', () => {
  it('names the file GitHub Pages serves for the path', () => {
    expect(pageFile('/about')).toBe('about.html');
    expect(pageFile('/codex/')).toBe('codex.html');
  });

  it('refuses the root, whose index.html is the shell every route boots from', () => {
    expect(() => pageFile('/')).toThrow();
  });
});

describe('withRenderedRoot', () => {
  it('puts the rendered page inside the root and keeps the rest of the shell', () => {
    expect(withRenderedRoot(template, '<main>hi</main>')).toBe(
      '<!doctype html><html><head><title>t</title></head><body><div id="root"><main>hi</main></div><script type="module" src="/assets/index.js"></script></body></html>',
    );
  });

  it('refuses a template without exactly one empty root', () => {
    expect(() => withRenderedRoot('<div id="app"></div>', 'x')).toThrow();
    expect(() => withRenderedRoot(template.replace('<div id="root"></div>', '<div id="root"><p>old</p></div>'), 'x')).toThrow();
  });
});

describe('renderProblem', () => {
  it('accepts a page that rendered with every request answered', () => {
    expect(renderProblem({ text: 'about refhub', html: '<main>about refhub</main>', failed: [] })).toBeNull();
  });

  it('rejects an empty render, the not-found page, and failed requests', () => {
    expect(renderProblem({ text: '', html: '', failed: [] })).toMatch(/empty/);
    expect(renderProblem({ text: '404 // page_not_found', html: '<h1>404</h1>', failed: [] })).toMatch(/not.found/);
    expect(renderProblem({ text: 'codex', html: '<main>codex</main>', failed: ['500 /rest/v1/rpc/get_codex'] })).toMatch(/500 \/rest\/v1\/rpc\/get_codex/);
  });
});

describe('failureMatters', () => {
  it('counts the requests the content comes from', () => {
    for (const type of ['Document', 'Script', 'Stylesheet', 'Fetch', 'XHR', 'Preflight']) expect(failureMatters(type)).toBe(true);
  });

  it('ignores media, which Chrome aborts as it streams, and images and fonts', () => {
    for (const type of ['Media', 'Image', 'Font']) expect(failureMatters(type)).toBe(false);
  });
});

describe('withPageMeta', () => {
  const index = readFileSync('index.html', 'utf8'); // tests run from the repo root
  const meta = { title: 'graph drawing | refhub.io', description: 'Layouts & "stability" <b>', url: 'https://refhub.io/public/graph-drawing' };

  it('sets the title, description and link-preview tags of the real index.html, escaped', () => {
    const html = withPageMeta(index, meta);
    expect(html).toContain('<title>graph drawing | refhub.io</title>');
    expect(html).toContain('<meta name="description" content="Layouts &amp; &quot;stability&quot; &lt;b&gt;" />');
    expect(html).toContain('<meta property="og:url" content="https://refhub.io/public/graph-drawing" />');
    expect(html).toContain('<meta property="og:title" content="graph drawing | refhub.io" />');
    expect(html).toContain('<meta name="twitter:description" content="Layouts &amp; &quot;stability&quot; &lt;b&gt;" />');
    expect(html).not.toContain('your_research_organized');
  });

  it('keeps everything else, the empty root included', () => {
    const html = withPageMeta(index, meta);
    expect(html.split('<div id="root"></div>')).toHaveLength(2);
    expect(html).toContain('og-image.png');
  });

  it('uses the page\'s own preview image when it has one', () => {
    const html = withPageMeta(index, { ...meta, image: 'https://refhub.io/og/graph-drawing.jpg?v=1' });
    expect(html).toContain('<meta property="og:image" content="https://refhub.io/og/graph-drawing.jpg?v=1" />');
    expect(html).toContain('<meta name="twitter:image" content="https://refhub.io/og/graph-drawing.jpg?v=1" />');
    expect(html).not.toContain('og-image.png');
  });

  it('refuses a shell missing one of the tags, rather than shipping a half-changed head', () => {
    expect(() => withPageMeta(template, meta)).toThrow(/no tag matching/);
  });
});

describe('metaDescription', () => {
  it('flattens to one line and shortens to 160 characters', () => {
    expect(metaDescription('a\n\n  b', 'x')).toBe('a b');
    const long = metaDescription('word '.repeat(60), 'x');
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long.endsWith('…')).toBe(true);
  });

  it('falls back when empty', () => {
    expect(metaDescription('  ', 'fallback')).toBe('fallback');
    expect(metaDescription(null, 'fallback')).toBe('fallback');
  });
});

describe('publicVaultFile', () => {
  it('names a public vault\'s file', () => {
    expect(publicVaultFile('graph-drawing')).toBe('public/graph-drawing.html');
  });

  it('refuses anything the app couldn\'t have made, path tricks included', () => {
    for (const bad of ['../index', 'a/b', '', 'Graph-Drawing', '-x', 'x-', 'a--b', '%2e%2e', 'a.b', null]) {
      expect(publicVaultFile(bad)).toBeNull();
    }
  });
});
