import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MatchProvenanceList from './MatchProvenanceList';

const renderList = (props: Partial<Parameters<typeof MatchProvenanceList>[0]>) =>
  render(<MemoryRouter><MatchProvenanceList matches={[]} curatorsByOwnerId={{}} onOpenPublication={() => {}} {...props} /></MemoryRouter>);

describe('MatchProvenanceList', () => {
  it('holds its row while the papers load, once the total is known (the list below must not jump)', () => {
    renderList({ matches: [], total: 5 });
    expect(screen.getByText('// why_these_matched')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('draws nothing when there is nothing to explain', () => {
    const { container } = renderList({ matches: [], total: 0 });
    expect(container).toBeEmptyDOMElement();
  });
});
