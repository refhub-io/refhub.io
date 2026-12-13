import type { Publication } from '@/types/database';

/** The paper dialog's form: the publication's editable fields, strings never null. */
export type PublicationForm = Partial<Publication>;

/** A new paper's form. */
export function emptyPublicationForm(): PublicationForm {
  return {
    title: '',
    authors: [],
    year: undefined,
    journal: '',
    volume: '',
    issue: '',
    pages: '',
    doi: '',
    url: '',
    abstract: '',
    pdf_url: '',
    bibtex_key: '',
    publication_type: 'article',
    notes: '',
    // Additional BibTeX fields
    booktitle: '',
    chapter: '',
    edition: '',
    editor: [],
    howpublished: '',
    institution: '',
    number: '',
    organization: '',
    publisher: '',
    school: '',
    series: '',
    type: '',
    eid: '',
    isbn: '',
    issn: '',
    keywords: [],
    reading_state: 'unread',
    important: false,
  };
}

/** The form for an existing paper: missing text becomes '', missing lists []. */
export function publicationToForm(publication: Publication): PublicationForm {
  return {
    id: publication.id, // for matching realtime updates to this paper
    title: publication.title,
    authors: publication.authors,
    year: publication.year,
    journal: publication.journal || '',
    volume: publication.volume || '',
    issue: publication.issue || '',
    pages: publication.pages || '',
    doi: publication.doi || '',
    url: publication.url || '',
    abstract: publication.abstract || '',
    pdf_url: publication.pdf_url || '',
    bibtex_key: publication.bibtex_key || '',
    publication_type: publication.publication_type || 'article',
    notes: publication.notes || '',
    // Additional BibTeX fields
    booktitle: publication.booktitle || '',
    chapter: publication.chapter || '',
    edition: publication.edition || '',
    editor: publication.editor || [],
    howpublished: publication.howpublished || '',
    institution: publication.institution || '',
    number: publication.number || '',
    organization: publication.organization || '',
    publisher: publication.publisher || '',
    school: publication.school || '',
    series: publication.series || '',
    type: publication.type || '',
    eid: publication.eid || '',
    isbn: publication.isbn || '',
    issn: publication.issn || '',
    keywords: publication.keywords || [],
    reading_state: publication.reading_state,
    important: publication.important,
  };
}

/**
 * The form after the paper changed elsewhere (another tab, a collaborator): every field the user
 * hasn't edited takes the paper's new value; edited ones keep the user's.
 */
export function mergeExternalChanges(form: PublicationForm, publication: Publication, modifiedFields: ReadonlySet<string>): PublicationForm {
  const incoming = publicationToForm(publication);
  const next: PublicationForm = { ...form };
  for (const key of Object.keys(incoming) as (keyof PublicationForm)[]) {
    if (key === 'id' || modifiedFields.has(key)) continue;
    (next as Record<string, unknown>)[key] = incoming[key];
  }
  return next;
}

/** A comma-separated list as typed (authors, editors, keywords), trimmed, without empty entries. */
export function splitCommaList(input: string): string[] {
  return input.split(',').map((item) => item.trim()).filter((item) => item.length > 0);
}

/** What the dialog saves: the form, with the comma-separated lists split. */
export function formToSaveData(form: PublicationForm, lists: { authors: string; editor: string; keywords: string }): PublicationForm {
  return {
    ...form,
    authors: splitCommaList(lists.authors),
    editor: splitCommaList(lists.editor),
    keywords: splitCommaList(lists.keywords),
  };
}
