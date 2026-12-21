import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { Wordmark } from '@/components/branding/BrandMark';
import { useVaultHeaderInfo } from '@/hooks/useVaultHeaderInfo';
import { supabase } from '@/integrations/supabase/client';
import { fetchVaultMeta, fetchVaultTagCounts } from '@/lib/vaultPaging';

const MAX_TAGS = 3;

/** The 1200 × 630 frame that's captured as a social preview. */
function PreviewFrame({ id, children }: { id: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted">
      <div data-preview={id} className="dark flex h-[630px] w-[1200px] shrink-0 items-center justify-between bg-background px-20 text-foreground">
        {children}
      </div>
    </main>
  );
}

function SitePreview() {
  return (
    <PreviewFrame id="site">
      <div>
        <Wordmark className="text-4xl" />
        <h1 className="my-12 text-[74px] font-extrabold leading-[1.08] tracking-[-0.05em]">
          your research,<br />
          <span className="text-primary">organized.</span>
        </h1>
        <p className="font-mono text-2xl text-muted-foreground">// collect • link • share • cite</p>
      </div>
      <img src="/assets/bibbi/reading.webp" width={464} height={464} alt="" className="rounded-[36%_46%_26%_32%]" />
    </PreviewFrame>
  );
}

/** A vault's card. scripts/prerender-meta.mjs captures it, signed out, for each public vault. */
function VaultPreview({ vaultId }: { vaultId: string }) {
  const { data } = useQuery({
    queryKey: ['vault-preview', vaultId],
    queryFn: async () => {
      const [meta, tagCounts] = await Promise.all([fetchVaultMeta(supabase, vaultId), fetchVaultTagCounts(supabase, vaultId)]);
      const topTags = meta.tags
        .filter((tag) => tagCounts[tag.id])
        .sort((a, b) => tagCounts[b.id] - tagCounts[a.id] || a.name.localeCompare(b.name))
        .slice(0, MAX_TAGS);
      return { ...meta, topTags };
    },
  });
  const { owner } = useVaultHeaderInfo(data?.vault ?? null);
  if (!data?.vault) return null;
  const { vault, paperCount, topTags } = data;
  const ownerName = owner?.display_name || owner?.username;
  const byline = [ownerName && `by ${ownerName}`, paperCount > 0 && `${paperCount} ${paperCount === 1 ? 'paper' : 'papers'}`].filter(Boolean).join(' • ');

  return (
    <PreviewFrame id={vault.id}>
      <div className="min-w-0 flex-1 pr-14">
        <Wordmark className="text-4xl" />
        <div className="my-10 border-l-8 pl-7" style={{ borderColor: vault.color ?? undefined }}>
          <h1 className="line-clamp-3 pb-2 text-[60px] font-extrabold leading-[1.1] tracking-[-0.04em] [overflow-wrap:anywhere]">{vault.name}</h1>
          {vault.description && (
            <p className="mt-3 line-clamp-2 text-[28px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{vault.description}</p>
          )}
        </div>
        <p className="truncate font-mono text-2xl text-primary">{byline}</p>
        {topTags.length > 0 && (
          // One line: the tags that fit.
          <p className="mt-2 flex h-8 flex-wrap gap-x-5 overflow-hidden font-mono text-2xl text-muted-foreground">
            {topTags.map((tag) => <span key={tag.id} className="max-w-full truncate">#{tag.name}</span>)}
          </p>
        )}
      </div>
      <img src="/assets/bibbi/reading.webp" width={320} height={320} alt="" className="shrink-0 rounded-[36%_46%_26%_32%]" />
    </PreviewFrame>
  );
}

export default function OpenGraphPreview() {
  const { vaultId } = useParams();
  return vaultId ? <VaultPreview vaultId={vaultId} /> : <SitePreview />;
}
