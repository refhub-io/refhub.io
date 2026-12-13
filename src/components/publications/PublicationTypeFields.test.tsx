import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PublicationTypeFields } from './PublicationTypeFields';

function renderFields(props: Partial<Parameters<typeof PublicationTypeFields>[0]> = {}) {
  const onFieldChange = vi.fn();
  const onEditorInputChange = vi.fn();
  render(
    <PublicationTypeFields
      publicationType="inbook"
      values={{ publisher: 'Springer', chapter: null }}
      editorInput="Ada Lovelace"
      onEditorInputChange={onEditorInputChange}
      onFieldChange={onFieldChange}
      {...props}
    />,
  );
  return { onFieldChange, onEditorInputChange };
}

describe('PublicationTypeFields', () => {
  it("shows the type's fields with their values, an empty one for a missing value", () => {
    renderFields();
    expect(screen.getByLabelText(/^editor/)).toHaveValue('Ada Lovelace');
    expect(screen.getByLabelText('publisher')).toHaveValue('Springer');
    expect(screen.getByLabelText('chapter')).toHaveValue('');
    expect(screen.queryByLabelText('school')).toBeNull();
  });

  it('reports edits: the editor list as typed, other fields by key', () => {
    const { onFieldChange, onEditorInputChange } = renderFields();
    fireEvent.change(screen.getByLabelText(/^editor/), { target: { value: 'Ada Lovelace, Alan Turing' } });
    fireEvent.change(screen.getByLabelText('booktitle'), { target: { value: 'Collected Works' } });
    expect(onEditorInputChange).toHaveBeenCalledWith('Ada Lovelace, Alan Turing');
    expect(onFieldChange).toHaveBeenCalledWith('booktitle', 'Collected Works');
  });

  it("labels the type field, and prefixes ids so two forms don't share them", () => {
    renderFields({ publicationType: 'techreport', idPrefix: 'manual-' });
    expect(screen.getByLabelText(/^type/)).toHaveAttribute('id', 'manual-type_field');
    expect(screen.getByLabelText('institution')).toHaveAttribute('id', 'manual-institution');
  });

  it("puts an article's issn and eid side by side", () => {
    renderFields({ publicationType: 'article' });
    const issn = screen.getByLabelText('issn');
    expect(issn.closest('.grid')).toBe(screen.getByLabelText('eid').closest('.grid'));
  });
});
