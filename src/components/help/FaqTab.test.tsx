import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { FaqTab } from './FaqTab';

const md = '## vaults and sharing\n\n### how do i share a vault?\n\nopen **vault settings** and invite people.\n\n### can i fork a vault?\n\nyes.\n\n## bibbi\n\n### which keys work?\n\nopenai and others.';

describe('FaqTab', () => {
  it('bibbi, thinking, above the questions', () => {
    render(<FaqTab markdown={md} />);
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('thinking');
  });

  it('groups the questions under their topics, collapsed', () => {
    render(<FaqTab markdown={md} />);
    expect(screen.getByRole('heading', { name: 'vaults and sharing' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'bibbi' })).toBeInTheDocument();
    const q = screen.getByRole('button', { name: 'how do i share a vault?' });
    expect(q).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/invite people/)).toBeNull();
  });

  it('opens an answer when its question is pressed', async () => {
    render(<FaqTab markdown={md} />);
    fireEvent.click(screen.getByRole('button', { name: 'how do i share a vault?' }));
    expect(screen.getByRole('button', { name: 'how do i share a vault?' })).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText(/invite people/)).toBeInTheDocument();
  });

  it('opens the question a link points to, with its slug as its id', async () => {
    const { container } = render(<FaqTab markdown={md} openId="can-i-fork-a-vault" />);
    expect(screen.getByRole('button', { name: 'can i fork a vault?' })).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('#can-i-fork-a-vault')).not.toBeNull();
  });
});

// The questions of the guide's faq before it moved to faq.md (3.23.0): none may be lost.
const MOVED = [
  "### how do i share a vault?",
  "### how do tags work?",
  "### what markdown is supported in notes and help content?",
  "### how does the inbox decide what to suggest?",
  "### how do relationship suggestions get reviewed?",
  "### where do i get an api key?",
  "### how do i connect google drive?",
  "### how do i set up the browser extension?",
  "### where can i find the refhub repositories?",
  "### how do i integrate agent or script workflows?"
];

describe('faq.md', () => {
  it("keeps every question the guide's faq had", () => {
    const faq = readFileSync('src/content/faq.md', 'utf8');
    for (const q of MOVED) expect(faq).toContain(q);
  });
});
