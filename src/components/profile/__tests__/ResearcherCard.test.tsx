import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ResearcherCard } from '../ResearcherCard';
import type { ResearcherCardData } from '@/lib/researchers';

const researcher = {
  id: 'profile-1',
  user_id: 'user-1',
  display_name: 'Priya Raman',
  username: 'priya_raman',
  avatar_url: null,
  bio: 'Graph drawing and layout.',
  github_url: null,
  linkedin_url: null,
  bluesky_url: null,
  is_setup: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  publication_count: 2509,
  vault_count: 3,
  public_vault_count: 2,
} as ResearcherCardData;

describe('ResearcherCard', () => {
  it('shows the name, handle, bio and counts', () => {
    render(<ResearcherCard researcher={researcher} onOpen={() => {}} />);
    expect(screen.getByText('Priya Raman')).toBeInTheDocument();
    expect(screen.getByText('@priya_raman')).toBeInTheDocument();
    expect(screen.getByText('Graph drawing and layout.')).toBeInTheDocument();
    expect(screen.getByText('2509')).toBeInTheDocument();
  });

  it('opens the profile from the card and from its button, once each', () => {
    const onOpen = vi.fn();
    render(<ResearcherCard researcher={researcher} onOpen={onOpen} />);
    fireEvent.click(screen.getByText('Priya Raman'));
    fireEvent.click(screen.getByText('view_profile →'));
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenCalledWith(researcher);
  });

  it('shows the generated face, like the sidebar, when the researcher has no picture (not initials)', () => {
    const { container } = render(<ResearcherCard researcher={researcher} onOpen={() => {}} />);
    expect(container.querySelector('svg[role="img"] mask')).toBeTruthy();
    expect(screen.queryByText('PR')).not.toBeInTheDocument();
  });
});
