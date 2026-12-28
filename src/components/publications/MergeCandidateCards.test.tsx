import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Publication } from '@/types/database';
import { MergeCandidateCards } from './MergeCandidateCards';

const paper = (over: Record<string, unknown>) => ({
  id: 'a', title: 'Attention Is All You Need', authors: ['Ashish Vaswani', 'Noam Shazeer', 'Niki Parmar'], year: 2017,
  journal: 'NeurIPS', doi: '10.48550/arXiv.1706.03762', created_at: '2026-12-19T10:00:00Z', notes: null, pdf_url: null,
  important: false, reading_state: 'unread', ...over,
}) as unknown as Publication;
const left = paper({ id: 'k', notes: 'why it matters', important: true, reading_state: 'read', pdf_url: 'https://x/a.pdf' });
const right = paper({ id: 'd', title: 'Attention is all you need', journal: null, created_at: '2026-12-28T10:00:00Z' });

describe('MergeCandidateCards', () => {
  it('shows each paper in enough detail to choose: authors, year, venue, doi, when it was added, what it carries', () => {
    render(<MergeCandidateCards left={left} right={right} survivor="left" onChoose={vi.fn()} tagCount={(id) => (id === 'k' ? 3 : 1)} />);
    const keep = screen.getByRole('radio', { name: /Attention Is All You Need/ });
    expect(keep).toHaveAttribute('aria-checked', 'true');
    expect(within(keep).getByText(/Ashish Vaswani, Noam Shazeer, Niki Parmar · 2017/)).toBeInTheDocument();
    expect(within(keep).getByText('NeurIPS')).toBeInTheDocument();
    expect(within(keep).getByText(/10\.48550\/arXiv\.1706\.03762/)).toBeInTheDocument();
    expect(within(keep).getByText(/added 19 dec 2026/)).toBeInTheDocument();
    expect(within(keep).getByText(/3 tags · notes · pdf · starred · read/)).toBeInTheDocument();
    const other = screen.getByRole('radio', { name: /Attention is all you need/ });
    expect(within(other).getByText(/1 tag · unread/)).toBeInTheDocument();
  });

  it('marks the lines that differ between the two', () => {
    render(<MergeCandidateCards left={left} right={right} survivor="left" onChoose={vi.fn()} />);
    const keep = screen.getByRole('radio', { name: /Attention Is All You Need/ });
    expect(within(keep).getByText('NeurIPS').closest('[data-differs]')).toHaveAttribute('data-differs', 'true');
    expect(within(keep).getByText(/· 2017/).closest('[data-differs]')).toHaveAttribute('data-differs', 'false');
  });

  it('in all_papers, how many vaults each is in', () => {
    render(<MergeCandidateCards left={left} right={right} survivor="right" onChoose={vi.fn()} vaultCount={(id) => (id === 'k' ? 2 : 1)} />);
    expect(screen.getByText('in 2 vaults')).toBeInTheDocument();
    expect(screen.getByText('in 1 vault')).toBeInTheDocument();
  });

  it('choosing a card keeps that paper', () => {
    const onChoose = vi.fn();
    render(<MergeCandidateCards left={left} right={right} survivor="left" onChoose={onChoose} />);
    fireEvent.click(screen.getByRole('radio', { name: /Attention is all you need/ }));
    expect(onChoose).toHaveBeenCalledWith('right');
  });
});
