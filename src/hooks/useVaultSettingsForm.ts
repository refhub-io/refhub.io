import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { createVaultPublicSlugCandidate, normalizeVaultPublicSlug } from '@/lib/vaultSlug';
import type { Vault } from '@/types/database';

export type VaultVisibility = 'private' | 'protected' | 'public';

export const VAULT_COLORS = [
  '#a855f7', // Purple
  '#ec4899', // Pink
  '#f43f5e', // Rose
  '#ef4444', // Red
  '#f97316', // Orange
  '#eab308', // Yellow
  '#22c55e', // Green
  '#14b8a6', // Teal
  '#06b6d4', // Cyan
  '#3b82f6', // Blue
];

interface FormValues {
  name: string;
  description: string;
  color: string;
  category: string;
  abstract: string;
  visibility: VaultVisibility;
  publicSlug: string;
  /** The owner lets the vault's members use bibbi on it (refhub-io/refhub.io#447). */
  bibbiAllowed: boolean;
}

/** The form for a vault, or for a new one (with a random color). */
function valuesFor(vault: Vault | null | undefined): FormValues {
  if (!vault) {
    return {
      name: '', description: '', color: VAULT_COLORS[Math.floor(Math.random() * VAULT_COLORS.length)],
      category: '', abstract: '', visibility: 'private', publicSlug: '', bibbiAllowed: false,
    };
  }
  return {
    name: vault.name,
    description: vault.description || '',
    color: vault.color ?? VAULT_COLORS[0],
    category: vault.category || '',
    abstract: vault.abstract || '',
    visibility: vault.visibility || 'private',
    publicSlug: vault.public_slug || createVaultPublicSlugCandidate(vault.name),
    bibbiAllowed: vault.bibbi_allowed ?? false,
  };
}

/** The first free public slug from `desired` on (adding -2, -3…), or the vault's own. */
async function freePublicSlug(desired: string, fallbackName: string, vaultId: string | undefined): Promise<string> {
  const base = normalizeVaultPublicSlug(desired) || createVaultPublicSlugCandidate(fallbackName);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = attempt === 0 ? '' : `-${attempt + 1}`;
    const candidate = `${base.slice(0, 50 - suffix.length)}${suffix}`;
    const { data, error } = await supabase.from('vaults').select('id').eq('public_slug', candidate).maybeSingle();
    if (error) throw error;
    if (!data || data.id === vaultId) return candidate;
  }
  return `${base.slice(0, 41)}-${Date.now().toString(36)}`;
}

/**
 * The vault settings form: name, category, tagline, abstract, color, visibility, public slug and
 * whether members may use bibbi.
 * It starts over from the vault (or empty, for a new one) each time the dialog opens; tracks
 * whether it differs from what's saved; checks the slug is free while typing; and keeps a forked
 * vault public, as forks always are.
 */
export function useVaultSettingsForm(vault: Vault | null | undefined, open: boolean) {
  const [values, setValues] = useState<FormValues>(() => valuesFor(null));
  const [isForkedVault, setIsForkedVault] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
  const [checkingSlug, setCheckingSlug] = useState(false);
  const savedRef = useRef<FormValues | null>(null);
  const isInitialLoadRef = useRef(true);
  const { name, description, color, category, abstract, visibility, publicSlug, bibbiAllowed } = values;

  const set = useCallback(<K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
  }, []);

  // Each open, and another vault: start over from what's saved.
  const vaultId = vault?.id;
  const vaultRef = useRef(vault);
  vaultRef.current = vault;
  useEffect(() => {
    isInitialLoadRef.current = true;
    setHasUnsavedChanges(false);
    setIsForkedVault(false);
    const initial = valuesFor(vaultRef.current);
    setValues(initial);
    savedRef.current = initial;
  }, [vaultId, open]);

  // Whether the vault is a fork: forks are always public.
  useEffect(() => {
    if (!vault || !open) {
      setIsForkedVault(false);
      return;
    }
    let cancelled = false;
    supabase
      .from('vault_forks')
      .select('id')
      .eq('forked_vault_id', vault.id)
      .maybeSingle()
      .then(({ data }) => { if (!cancelled) setIsForkedVault(Boolean(data)); });
    return () => { cancelled = true; };
  }, [vault, open]);
  useEffect(() => {
    if (isForkedVault && visibility !== 'public') set('visibility', 'public');
  }, [isForkedVault, visibility, set]);

  // Unsaved: any field differs from what's saved (not counting the reset itself).
  useEffect(() => {
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return;
    }
    const saved = savedRef.current;
    if (!saved) return;
    setHasUnsavedChanges((Object.keys(saved) as (keyof FormValues)[]).some((key) => values[key] !== saved[key]));
  }, [values]);

  // Whether the public slug is free, half a second after typing stops.
  useEffect(() => {
    if (!publicSlug || visibility !== 'public') {
      setSlugAvailable(null);
      setCheckingSlug(false);
      return;
    }
    setCheckingSlug(true);
    const timer = setTimeout(async () => {
      try {
        const { data, error } = await supabase.from('vaults').select('id').eq('public_slug', publicSlug).maybeSingle();
        if (error) throw error;
        // Taken by this vault itself counts as free.
        setSlugAvailable(data ? vaultId === data.id : true);
      } catch (error) {
        logger.error('VaultDialog', 'Error checking slug:', error);
        setSlugAvailable(null);
      } finally {
        setCheckingSlug(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [publicSlug, visibility, vaultId]);

  /** A typed slug: normalized, and unchecked until the next check. */
  const setPublicSlug = useCallback((typed: string) => {
    set('publicSlug', normalizeVaultPublicSlug(typed));
    setSlugAvailable(null);
  }, [set]);

  /**
   * What saving sends. A public vault (or a fork) gets a free slug: the typed one, or the next free
   * one after it, which the form then shows.
   */
  const buildSavePayload = useCallback(async (): Promise<Partial<Vault>> => {
    const shouldHavePublicSlug = isForkedVault || visibility === 'public';
    const resolvedPublicSlug = shouldHavePublicSlug ? await freePublicSlug(publicSlug || name, name, vaultId) : null;
    if (shouldHavePublicSlug && resolvedPublicSlug !== publicSlug) set('publicSlug', resolvedPublicSlug as string);
    return {
      name,
      description: description || null,
      color,
      category: category || null,
      abstract: abstract || null,
      visibility: isForkedVault ? 'public' : visibility,
      public_slug: resolvedPublicSlug,
      bibbi_allowed: bibbiAllowed,
    };
  }, [abstract, bibbiAllowed, category, color, description, isForkedVault, name, publicSlug, visibility, vaultId, set]);

  /** The form is saved as it stands. */
  const markSaved = useCallback(() => {
    savedRef.current = {
      ...values,
      visibility: isForkedVault ? 'public' : visibility,
      publicSlug: (isForkedVault || visibility === 'public') ? (publicSlug || createVaultPublicSlugCandidate(name)) : '',
    };
    setHasUnsavedChanges(false);
  }, [values, isForkedVault, visibility, publicSlug, name]);

  /** The user chose to drop their changes. */
  const discardChanges = useCallback(() => setHasUnsavedChanges(false), []);

  return {
    ...values,
    setName: useCallback((v: string) => set('name', v), [set]),
    setDescription: useCallback((v: string) => set('description', v), [set]),
    setColor: useCallback((v: string) => set('color', v), [set]),
    setCategory: useCallback((v: string) => set('category', v), [set]),
    setAbstract: useCallback((v: string) => set('abstract', v), [set]),
    setVisibility: useCallback((v: VaultVisibility) => set('visibility', v), [set]),
    setBibbiAllowed: useCallback((v: boolean) => set('bibbiAllowed', v), [set]),
    setPublicSlug,
    isForkedVault, hasUnsavedChanges, slugAvailable, checkingSlug,
    buildSavePayload, markSaved, discardChanges,
  };
}
