import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Publication } from '@/types/database';
import { debug, warn, error as logError } from '@/lib/logger';
import { formatVaultPublication } from '@/lib/formatVaultPublication';
import { showToast } from '@/lib/toast';

interface RelatedPublication extends Publication {
  relation_type: string;
  relation_id: string;
  /** outgoing: this paper is the relation's subject ("this cites that"); incoming: the other is. */
  relation_direction: 'outgoing' | 'incoming';
}

export function usePublicationRelations(publicationId: string | null, userId: string | null) {
  const [relations, setRelations] = useState<RelatedPublication[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchRelations = useCallback(async () => {
    if (!publicationId) {
      setRelations([]);
      return;
    }

    setLoading(true);
    try {
      // Fetch relations where this publication is either the source or target (bidirectional)
      const { data: relationsData, error: relationsError } = await supabase
        .from('publication_relations')
        .select('*')
        .or(`publication_id.eq.${publicationId},related_publication_id.eq.${publicationId}`);

      if (relationsError) throw relationsError;

      if (!relationsData || relationsData.length === 0) {
        setRelations([]);
        return;
      }

      // Get IDs of related publications (these are vault_publications IDs)
      const relatedIds = relationsData.map((r: { publication_id: string; related_publication_id: string }) =>
        r.publication_id === publicationId ? r.related_publication_id : r.publication_id
      );

      // The related papers, as the caller may read them (readable_vault_publications, #463): on a
      // public vault's page that's a visitor, who can't read vault_publications itself.
      const { data: pubsData, error: pubsError } = await supabase
        .from('readable_vault_publications')
        .select('*')
        .in('id', relatedIds);

      if (pubsError) throw pubsError;

      // Each copy as the lists show a paper (formatVaultPublication), with its relation.
      const relatedPubs: RelatedPublication[] = (pubsData || []).map((vp) => {
        const relation = relationsData.find((r: { id: string; publication_id: string; related_publication_id: string; relation_type: string }) =>
          (r.publication_id === publicationId && r.related_publication_id === vp.id) ||
          (r.related_publication_id === publicationId && r.publication_id === vp.id)
        );
        return {
          ...formatVaultPublication(vp as Parameters<typeof formatVaultPublication>[0]),
          relation_type: relation?.relation_type || 'related',
          relation_id: relation?.id || '',
          relation_direction: relation?.publication_id === publicationId ? 'outgoing' : 'incoming',
        };
      });

      setRelations(relatedPubs);
    } catch (error) {
      logError('usePublicationRelations', 'Error fetching publication relations:', error);
    } finally {
      setLoading(false);
    }
  }, [publicationId]);

  useEffect(() => {
    fetchRelations();
  }, [fetchRelations]);

  const addRelation = async (relatedPublicationId: string, relationType: string, direction: 'outgoing' | 'incoming' = 'outgoing') => {
    if (!publicationId || !userId) {
      warn('usePublicationRelations', 'addRelation called without publicationId or userId', { publicationId, userId });
      return false;
    }

    try {
      // Guard: prevent self-reference
      if (publicationId === relatedPublicationId) {
        showToast({
          title: 'Cannot link paper to itself',
          description: 'Please select a different paper to link.',
          severity: 'error',
        });
        return false;
      }

      // Use vault_publications IDs directly — the FKs now reference vault_publications.
      // direction lets a caller say the OTHER paper is the citer (relationship
      // suggestions discovered via this paper's citations, not its references) —
      // every existing call site omits it and keeps today's outgoing-only behavior.
      const payload = direction === 'outgoing'
        ? { publication_id: publicationId, related_publication_id: relatedPublicationId, relation_type: relationType, created_by: userId }
        : { publication_id: relatedPublicationId, related_publication_id: publicationId, relation_type: relationType, created_by: userId };

      debug('usePublicationRelations', 'Inserting relation', { payload, userId });

      const { error } = await supabase
        .from('publication_relations')
        .insert(payload);

      if (error) {
        // Log full Supabase error for instrumentation
        warn('usePublicationRelations', 'Insert failed', {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
          payload,
        });

        // Check for duplicate
        if (error.code === '23505') {
          showToast({
            title: 'Relation already exists',
            description: 'These papers are already linked.',
            severity: 'error',
          });
          return false;
        }

        // RLS / permission error
        if (error.message?.includes('row-level security') || error.code === '42501') {
          showToast({
            title: 'Permission denied',
            description: "Can't link: you don't have permission to link papers in this vault. Contact the vault owner.",
            severity: 'error',
          });
          return false;
        }

        throw error;
      }

      await fetchRelations();
      showToast({ title: 'Papers linked ✨' });
      return true;
    } catch (error) {
      warn('usePublicationRelations', 'addRelation error', error);
      showToast({
        title: 'Error linking papers',
        description: (error as Error).message,
        severity: 'error',
      });
      return false;
    }
  };

  const removeRelation = async (relationId: string) => {
    try {
      const { error } = await supabase
        .from('publication_relations')
        .delete()
        .eq('id', relationId);

      if (error) throw error;

      await fetchRelations();
      showToast({ title: 'Link removed' });
      return true;
    } catch (error) {
      showToast({
        title: 'Error removing link',
        description: (error as Error).message,
        severity: 'error',
      });
      return false;
    }
  };

  return {
    relations,
    loading,
    addRelation,
    removeRelation,
    refreshRelations: fetchRelations,
  };
}
