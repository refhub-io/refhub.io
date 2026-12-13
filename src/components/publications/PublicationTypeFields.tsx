import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Publication } from '@/types/database';
import { typeFieldsFor, type TypeField, type TypeFieldKey } from '@/lib/publicationTypeFields';

interface PublicationTypeFieldsProps {
  publicationType: Publication['publication_type'] | null | undefined;
  values: Partial<Publication>;
  /** The editor list as typed: comma-separated, split on save. */
  editorInput: string;
  onEditorInputChange: (value: string) => void;
  onFieldChange: (key: TypeFieldKey, value: string) => void;
  /** Prefixes the inputs' ids, so labels stay tied to their own form. */
  idPrefix?: string;
  /** The edit dialog's sizing, or the manual-entry form's. */
  variant?: 'edit' | 'manual';
}

const STYLES = {
  edit: {
    field: 'space-y-1 sm:space-y-2 w-full box-border overflow-hidden',
    pair: 'grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4 w-full box-border overflow-hidden',
    label: 'font-semibold font-mono text-sm block',
    hint: 'text-muted-foreground font-mono text-xs',
    input: 'font-mono w-full text-xs sm:text-sm break-words h-9 sm:h-10 box-border',
  },
  manual: {
    field: 'space-y-2',
    pair: 'grid grid-cols-2 gap-4',
    label: 'font-semibold font-mono',
    hint: 'text-muted-foreground text-xs',
    input: 'font-mono text-sm',
  },
} as const;

/**
 * The BibTeX fields only some publication types have (editor, publisher, booktitle, school…),
 * for the publication's current type. Shared by the edit dialog and the manual-entry form.
 */
export function PublicationTypeFields({
  publicationType, values, editorInput, onEditorInputChange, onFieldChange, idPrefix = '', variant = 'edit',
}: PublicationTypeFieldsProps) {
  const styles = STYLES[variant];
  const fields = typeFieldsFor(publicationType);

  const renderField = (field: TypeField) => {
    const id = `${idPrefix}${field.key === 'type' ? 'type_field' : field.key}`;
    const value = field.key === 'editor' ? editorInput : (values[field.key] ?? '');
    return (
      <div key={field.key} className={styles.field}>
        <Label htmlFor={id} className={styles.label}>
          {field.label}
          {field.hint && <> <span className={styles.hint}>{field.hint}</span></>}
        </Label>
        <Input
          id={id}
          value={value}
          onChange={(e) => (field.key === 'editor' ? onEditorInputChange(e.target.value) : onFieldChange(field.key, e.target.value))}
          placeholder={field.placeholder}
          className={styles.input}
        />
      </div>
    );
  };

  // Half-width fields next to each other go side by side.
  const rows: TypeField[][] = [];
  for (const field of fields) {
    const last = rows[rows.length - 1];
    if (field.half && last?.length === 1 && last[0].half) last.push(field);
    else rows.push([field]);
  }

  return (
    <>
      {rows.map((row) => (row.length === 2
        ? <div key={row[0].key} className={styles.pair}>{row.map(renderField)}</div>
        : renderField(row[0])))}
    </>
  );
}
