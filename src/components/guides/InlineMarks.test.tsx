import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { InlineMarks } from './InlineMarks';

describe('InlineMarks', () => {
  it('renders **bold** and `code` marks', () => {
    const { container } = render(<p><InlineMarks text="press **add_paper**, then pick `a.bib`." /></p>);
    expect(container.querySelector('strong')?.textContent).toBe('add_paper');
    expect(container.querySelector('code')?.textContent).toBe('a.bib');
    expect(container.textContent).toBe('press add_paper, then pick a.bib.');
  });

  it('shows markup as text, never as html', () => {
    const { container } = render(<p><InlineMarks text={'<img src=x onerror="alert(1)"> **<b>bold</b>**'} /></p>);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toContain('<img src=x');
  });

  it('allows a single * inside bold', () => {
    const { container } = render(<p><InlineMarks text="pick **bibtex (*.bib)** and save" /></p>);
    expect(container.querySelector('strong')?.textContent).toBe('bibtex (*.bib)');
    expect(container.textContent).toBe('pick bibtex (*.bib) and save');
  });

  it('leaves an unclosed mark as written', () => {
    const { container } = render(<p><InlineMarks text="a ** b and ` c" /></p>);
    expect(container.textContent).toBe('a ** b and ` c');
  });
});
