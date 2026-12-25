import { useState, useRef, useEffect } from 'react';
import { Tag } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { countDescendants, getHierarchicalColor, type HierarchicalTag } from '@/lib/tagHierarchy';
import { useTagTree } from '@/hooks/useTagTree';
import { ParentTagPicker } from './ParentTagPicker';
import { TagTree } from './TagTree';
import { 
  Pencil, 
  Trash2, 
  Tags,
  Plus,
  Check,
  X,
} from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { TAG_COLORS, randomTagColor } from '@/lib/tagColors';

interface TagManagerProps {
  tags: Tag[];
  canEdit: boolean;
  onUpdateTag: (tagId: string, updates: Partial<Tag>) => Promise<Tag | null>;
  onDeleteTag: (tagId: string) => Promise<{ success: boolean; error?: Error }>;
  onCreateTag?: (name: string, parentId?: string) => Promise<Tag | null>;
  tagUsageCounts?: Map<string, number>;
}

export function TagManager({
  tags,
  canEdit,
  onUpdateTag,
  onDeleteTag,
  onCreateTag,
  tagUsageCounts,
}: TagManagerProps) {
  // Inline edit state
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const editInputRef = useRef<HTMLInputElement>(null);

  // Delete confirm state
  const [deletingTag, setDeletingTag] = useState<HierarchicalTag | null>(null);

  // Inline add state
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(TAG_COLORS[0]);
  const [newParentId, setNewParentId] = useState<string | null>(null);
  const addInputRef = useRef<HTMLInputElement>(null);

  const [isProcessing, setIsProcessing] = useState(false);

  const tree = useTagTree(tags);

  // Auto-focus when editing starts
  useEffect(() => {
    if (editingTagId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingTagId]);

  useEffect(() => {
    if (isAdding && addInputRef.current) {
      addInputRef.current.focus();
    }
  }, [isAdding]);

  const handleStartEdit = (tag: Tag) => {
    setEditingTagId(tag.id);
    setEditName(tag.name);
    setEditColor(tag.color ?? '');
  };

  const handleCancelEdit = () => {
    setEditingTagId(null);
    setEditName('');
    setEditColor('');
  };

  // A rename can't take another tag's name (in any case); changing only the case of its own is fine.
  const renameClash = editingTagId && editName.trim()
    ? tags.find((t) => t.id !== editingTagId && t.name.trim().toLowerCase() === editName.trim().toLowerCase())?.name
    : undefined;

  const handleSaveEdit = async () => {
    if (!editingTagId || renameClash || isProcessing) return;
    const tag = tags.find(t => t.id === editingTagId);
    if (!tag) return;

    const updates: Partial<Tag> = {};
    if (editName.trim() && editName.trim() !== tag.name) {
      updates.name = editName.trim();
    }
    if (editColor && editColor !== tag.color) {
      updates.color = editColor;
    }
    if (Object.keys(updates).length === 0) {
      handleCancelEdit();
      return;
    }

    setIsProcessing(true);
    const result = await onUpdateTag(editingTagId, updates);
    setIsProcessing(false);

    if (result) {
      handleCancelEdit();
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTag || isProcessing) return;

    setIsProcessing(true);
    const result = await onDeleteTag(deletingTag.id);
    setIsProcessing(false);

    if (result.success) {
      setDeletingTag(null);
    }
  };

  // Tag names are unique within a vault (in any case to a reader): name the one that exists instead.
  const existingName = newName.trim()
    ? tags.find((t) => t.name.trim().toLowerCase() === newName.trim().toLowerCase())?.name
    : undefined;

  const handleCreate = async () => {
    if (!newName.trim() || existingName || isProcessing || !onCreateTag) return;

    setIsProcessing(true);
    const tag = await onCreateTag(newName.trim(), newParentId ?? undefined);
    setIsProcessing(false);

    if (tag) {
      // If we created with a custom color that differs from default, update it
      if (newColor !== tag.color) {
        await onUpdateTag(tag.id, { color: newColor });
      }
      setNewName('');
      setNewColor(randomTagColor());
      // Show where it went.
      tree.open(newParentId);
      setNewParentId(null);
      // Keep add row open for rapid entry
    }
  };

  const deletingChildCount = deletingTag ? countDescendants(deletingTag) : 0;

  return (
    <div className="space-y-2">
      {/* Tag count header */}
      {tree.all.length > 0 && (
        <div className="flex items-center justify-between px-1 pb-1">
          <p className="text-xs text-muted-foreground font-mono">
            {tree.all.length} tag{tree.all.length !== 1 ? 's' : ''}
          </p>
          {canEdit && onCreateTag && !isAdding && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 font-mono text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setIsAdding(true)}
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              add
            </Button>
          )}
        </div>
      )}

      {/* Tag list */}
      {tree.all.length === 0 && !isAdding && (
        <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
          <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center mb-3">
            <Tags className="w-6 h-6 opacity-50" />
          </div>
          <p className="font-mono text-sm">// no_tags_yet</p>
          <p className="text-xs text-muted-foreground mt-1">create your first tag to organize papers</p>
          {canEdit && onCreateTag && (
            <Button
              variant="outline"
              size="sm"
              className="mt-4 font-mono text-xs"
              onClick={() => setIsAdding(true)}
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              create_tag()
            </Button>
          )}
        </div>
      )}

      {tree.all.length > 0 && (
        <TagTree
          tree={tree}
          renderTag={(tag) => {
            if (editingTagId === tag.id) {
              return (
                <div className="flex flex-1 min-w-0 flex-col gap-1">
                <div className="flex flex-1 min-w-0 items-center gap-2 py-1 px-2 rounded-lg bg-primary/5 border border-primary/20 ring-1 ring-primary/10">
                  <ColorPicker color={editColor} onChange={setEditColor} />
                  <Input
                    ref={editInputRef}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    aria-label="tag name"
                    aria-invalid={renameClash ? true : undefined}
                    className="h-8 font-mono text-sm flex-1 min-w-0"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveEdit();
                      }
                      if (e.key === 'Escape') {
                        handleCancelEdit();
                      }
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-green-500 hover:text-green-600 hover:bg-green-500/10"
                    aria-label="save tag"
                    onClick={handleSaveEdit}
                    disabled={isProcessing || !!renameClash}
                  >
                    <Check className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    aria-label="cancel editing"
                    onClick={handleCancelEdit}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                {renameClash && (
                  <p className="text-[11px] text-muted-foreground font-mono px-2">{`// #${renameClash} already exists`}</p>
                )}
                </div>
              );
            }

            const usageCount = tagUsageCounts?.get(tag.id) ?? 0;
            return (
              <div className="group flex flex-1 min-w-0 items-center justify-between gap-2 py-1 px-2 rounded-lg hover:bg-muted/60 transition-colors">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-3 h-3 rounded-md shrink-0 ring-1 ring-black/10 dark:ring-white/10"
                    style={{ backgroundColor: getHierarchicalColor(tag, tags) }}
                  />
                  <span className="font-mono text-sm truncate">{tag.name}</span>
                  {usageCount > 0 && (
                    <span className="text-[11px] text-muted-foreground font-mono tabular-nums bg-muted/80 px-1.5 py-0.5 rounded-md">
                      {usageCount}
                    </span>
                  )}
                </div>

                {canEdit && (
                  // Shown on hover or focus where there is a mouse; always on touch screens, which have no hover.
                  <div className="flex items-center gap-1 transition-opacity [@media(hover:hover)]:opacity-0 group-hover:!opacity-100 focus-within:!opacity-100">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      onClick={() => handleStartEdit(tag)}
                      title="edit tag"
                      aria-label={`edit ${tag.name}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      onClick={() => setDeletingTag(tag)}
                      title="delete tag"
                      aria-label={`delete ${tag.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            );
          }}
        />
      )}

      {/* Inline add row */}
      {canEdit && onCreateTag && isAdding && (
        <div className="mt-3 p-3 rounded-lg border-2 border-dashed border-primary/20 bg-primary/5 space-y-2.5">
          <div className="flex items-center gap-2">
            <ColorPicker color={newColor} onChange={setNewColor} />
            <Input
              ref={addInputRef}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="tag_name"
              className="h-8 font-mono text-sm flex-1 min-w-0"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCreate();
                }
                if (e.key === 'Escape') {
                  setIsAdding(false);
                  setNewName('');
                }
              }}
            />
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-green-500 hover:text-green-600 hover:bg-green-500/10"
              onClick={handleCreate}
              disabled={!newName.trim() || !!existingName || isProcessing}
              aria-label="create tag"
            >
              <Check className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              onClick={() => { setIsAdding(false); setNewName(''); }}
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
          <ParentTagPicker tags={tags} parentId={newParentId} onChange={setNewParentId} className="w-full" />
          <p className="text-[11px] text-muted-foreground font-mono px-0.5">
            {existingName ? `// #${existingName} already exists` : '// press enter to create • escape to cancel'}
          </p>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deletingTag} onOpenChange={(open) => !open && setDeletingTag(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-mono">delete_tag()</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  Are you sure you want to delete <span className="font-mono font-semibold">#{deletingTag?.name}</span>?
                </p>
                {deletingChildCount > 0 && (
                  <p className="text-amber-600 dark:text-amber-400">
                    This will also delete {deletingChildCount} child tag{deletingChildCount > 1 ? 's' : ''}.
                  </p>
                )}
                <p className="text-sm text-muted-foreground">
                  Publications will be untagged but not deleted.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isProcessing}>cancel()</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={isProcessing}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isProcessing ? 'deleting...' : 'delete()'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Color Picker control ────────────────────────────────────────────────────

function ColorPicker({ color, onChange }: { color: string; onChange: (c: string) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="w-7 h-7 rounded-md border-2 border-border shrink-0 hover:ring-2 hover:ring-ring hover:ring-offset-1 hover:ring-offset-background transition-all shadow-sm"
          style={{ backgroundColor: color }}
          title="pick color"
        />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-3" align="start" sideOffset={8}>
        <p className="text-[11px] text-muted-foreground font-mono mb-2">// pick_color</p>
        <div className="grid grid-cols-8 gap-1.5">
          {TAG_COLORS.map(c => (
            <button
              key={c}
              type="button"
              className={cn(
                'w-6 h-6 rounded-md border transition-all hover:scale-110',
                c === color ? 'ring-2 ring-ring ring-offset-1 ring-offset-background' : 'border-transparent'
              )}
              style={{ backgroundColor: c }}
              onClick={() => onChange(c)}
            />
          ))}
        </div>
        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-border">
          <input
            type="color"
            value={color}
            onChange={(e) => onChange(e.target.value)}
            className="w-6 h-6 rounded cursor-pointer border-0 p-0"
          />
          <Input
            value={color}
            onChange={(e) => {
              if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value) || e.target.value === '') {
                onChange(e.target.value);
              }
            }}
            className="h-7 font-mono text-xs flex-1"
            placeholder="#000000"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
