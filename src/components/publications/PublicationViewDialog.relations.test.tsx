import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PublicationViewDialog } from './PublicationViewDialog';
import type { Publication, PublicationRelation } from '@/types/database';

const paper = (id: string, title: string) => ({
  id, user_id: 'u', title, authors: ['A'], year: 2020, journal: null, volume: null, issue: null, pages: null,
  doi: null, url: null, abstract: null, pdf_url: null, bibtex_key: null, publication_type: 'article', notes: null,
  booktitle: null, chapter: null, edition: null, editor: null, howpublished: null, institution: null, number: null,
  organization: null, publisher: null, school: null, series: null, type: null, eid: null, isbn: null, issn: null,
  keywords: null, reading_state: 'unread', important: false, created_at: '', updated_at: '',
}) as Publication;
const relation = (id: string, from: string, to: string, type: string) =>
  ({ id, publication_id: from, related_publication_id: to, relation_type: type, created_at: '', created_by: 'u' }) as PublicationRelation;

describe('PublicationViewDialog relationships', () => {
  it('reads each relation from the open paper: "Cites" one way, "Cited by" the other, never "is … by"', () => {
    const open = paper('p-1', 'The Open Paper');
    render(
      <PublicationViewDialog
        open
        onOpenChange={() => {}}
        publication={open}
        tags={[]}
        allTags={[]}
        publications={[open, paper('p-2', 'Cited One'), paper('p-3', 'Citing One'), paper('p-4', 'Built Upon')]}
        relations={[relation('r-1', 'p-1', 'p-2', 'cites'), relation('r-2', 'p-3', 'p-1', 'cites'), relation('r-3', 'p-4', 'p-1', 'builds_on')]}
      />,
    );
    expect(screen.getByText('Cites')).toBeInTheDocument();
    expect(screen.getByText('Cited by')).toBeInTheDocument();
    expect(screen.getByText('Built on by')).toBeInTheDocument();
    expect(screen.queryByText(/^is .* by$/)).toBeNull();
  });
});
