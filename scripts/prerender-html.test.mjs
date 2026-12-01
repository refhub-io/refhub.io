import { describe, expect, it } from 'vitest';
import { failureMatters, pageFile, renderProblem, withRenderedRoot } from './prerender-html.mjs';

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
