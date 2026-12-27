// The consent page for chat apps (refhub-io/.netlify#102). claude.ai or ChatGPT sends the browser here
// from refhub's OAuth server; the signed-in user chooses what the app may do and on which vaults, and
// the app gets an API key with exactly that. The return host is the app's identity: its name is
// whatever it registered with, so a name is shown as verified only when the host is a known app's.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BadgeCheck, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { LoadingSpinner } from '@/components/ui/loading';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { AnimatedGradientBackdrop } from '@/components/layout/AnimatedGradientBackdrop';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Wordmark } from '@/components/branding/BrandMark';
import { storeRedirectAfterLogin } from '@/lib/authRedirect';
import { loadAccessibleVaults, type AccessibleVault } from '@/lib/accessibleVaults';
import { approveOAuthRequest, denyOAuthRequest, getOAuthRequest, OAuthConsentError, sendBrowserTo, type OAuthRequest } from '@/lib/oauthConsent';
import type { ApiKeyScope } from '@/lib/apiKeys';

type Pose = 'curious' | 'idea' | 'thinking' | 'laptop';
const BIBBI: Record<Pose, string> = {
  curious: 'bibbi the purple octopus, curious',
  idea: 'bibbi the purple octopus with an idea',
  thinking: 'bibbi the purple octopus, thinking',
  laptop: 'bibbi the purple octopus typing on a laptop',
};

type Phase =
  | { kind: 'loading' }
  | { kind: 'ready'; request: OAuthRequest }
  | { kind: 'problem'; code: string; message: string }
  | { kind: 'leaving'; approved: boolean; host: string };

const inFrame = () => {
  try { return window.top !== window.self; } catch { return true; }
};

export default function OAuthConsent() {
  const { user, session, loading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const requestId = params.get('request') ?? '';
  const framed = useMemo(inFrame, []);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [access, setAccess] = useState<'read' | 'write'>('read');
  const [manageVaults, setManageVaults] = useState(false);
  const [vaultMode, setVaultMode] = useState<'all' | 'chosen'>('all');
  const [chosen, setChosen] = useState<string[]>([]);
  const [vaults, setVaults] = useState<AccessibleVault[] | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const token = session?.access_token;

  useEffect(() => {
    if (framed || !token) return;
    if (!requestId) { setPhase({ kind: 'problem', code: 'request_not_found', message: 'This link is missing its sign-in request. Start connecting again from the app.' }); return; }
    let live = true;
    getOAuthRequest(token, requestId)
      .then((request) => {
        if (!live) return;
        if (request.status !== 'pending') {
          setPhase({ kind: 'problem', code: request.status === 'expired' ? 'request_expired' : 'request_answered', message: request.status === 'expired' ? 'This request timed out after 10 minutes. Start connecting again from the app.' : 'This request was already answered. Start again from the app if you need to.' });
        } else setPhase({ kind: 'ready', request });
      })
      .catch((error) => {
        if (!live) return;
        const code = error instanceof OAuthConsentError ? error.code : 'request_failed';
        setPhase({ kind: 'problem', code, message: error instanceof Error ? error.message : 'Something went wrong.' });
      });
    return () => { live = false; };
  }, [framed, token, requestId]);

  useEffect(() => {
    if (vaultMode !== 'chosen' || vaults || !user) return;
    loadAccessibleVaults(user.id, user.email).then(setVaults).catch((error: Error) => setVaultError(error.message));
  }, [vaultMode, vaults, user]);

  const scopes: ApiKeyScope[] = [
    'vaults:read',
    ...(access === 'write' ? (['vaults:write', 'vaults:export'] as const) : []),
    ...(manageVaults ? (['vaults:admin'] as const) : []),
  ];

  async function answer(approve: boolean) {
    if (phase.kind !== 'ready' || !token) return;
    setBusy(true);
    try {
      const url = approve
        ? await approveOAuthRequest(token, phase.request.id, { scopes, vaultIds: vaultMode === 'chosen' ? chosen : [] })
        : await denyOAuthRequest(token, phase.request.id);
      setPhase({ kind: 'leaving', approved: approve, host: phase.request.redirectHost });
      sendBrowserTo(url);
    } catch (error) {
      setPhase({ kind: 'problem', code: error instanceof OAuthConsentError ? error.code : 'request_failed', message: error instanceof Error ? error.message : 'Something went wrong.' });
    } finally {
      setBusy(false);
    }
  }

  const pose: Pose = !user ? 'laptop' : phase.kind === 'problem' || framed ? 'thinking' : phase.kind === 'leaving' && phase.approved ? 'idea' : 'curious';

  let body: React.ReactNode;
  if (framed) {
    body = <Message code="open_in_its_own_tab" text="For your safety, refhub only lets you connect apps on its own page, not inside another site." />;
  } else if (loading) {
    body = <div className="flex justify-center py-10"><LoadingSpinner size="md" /></div>;
  } else if (!user) {
    body = (
      <div className="space-y-5 text-center">
        <h1 className="text-2xl font-extrabold tracking-tight">connect an app to refhub</h1>
        <p className="text-sm text-muted-foreground">sign in first, then choose what the app may do. you’ll come straight back here.</p>
        <Button className="w-full font-mono" onClick={() => { storeRedirectAfterLogin(`/oauth/consent?request=${encodeURIComponent(requestId)}`); navigate('/auth'); }}>
          sign in to continue <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    );
  } else if (phase.kind === 'loading') {
    body = <div className="flex justify-center py-10"><LoadingSpinner size="md" /></div>;
  } else if (phase.kind === 'problem') {
    body = <Message code={phase.code} text={phase.message} />;
  } else if (phase.kind === 'leaving') {
    body = <Message code={phase.approved ? 'connected' : 'not_connected'} text={`${phase.approved ? 'connected.' : 'nothing was shared.'} taking you back to ${phase.host}…`} />;
  } else {
    const { request } = phase;
    const name = request.verified ? request.clientName : request.redirectHost;
    body = (
      <div className="space-y-6">
        <div className="space-y-3 text-center">
          <h1 className="text-2xl font-extrabold tracking-tight">connect {name} to refhub?</h1>
          <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-xs">
            <span className="text-muted-foreground">returns_to</span>
            <span className="rounded-md bg-secondary px-2 py-0.5 text-foreground">{request.redirectHost}</span>
            {request.verified
              ? <span className="inline-flex items-center gap-1 text-primary"><BadgeCheck className="h-3.5 w-3.5" />verified</span>
              : <span className="inline-flex items-center gap-1 text-amber-500"><ShieldAlert className="h-3.5 w-3.5" />unverified</span>}
          </div>
          {!request.verified && (
            <p className="text-xs text-muted-foreground">this app calls itself “{request.clientName}”. refhub can’t check that: only approve if you started this from {request.redirectHost}.</p>
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 font-mono text-xs text-primary">// what_it_may_do</legend>
          <Choice name="access" checked={access === 'read'} onChange={() => setAccess('read')} label="read only" hint="search and read your papers, tags, notes and pdfs" />
          <Choice name="access" checked={access === 'write'} onChange={() => setAccess('write')} label="read and write" hint="also add and edit papers, tags and links between papers, and export" />
          <div className="flex items-start gap-3 rounded-xl border border-border p-3">
            <Checkbox id="oauth-manage" checked={manageVaults} onCheckedChange={(v) => setManageVaults(v === true)} className="mt-0.5" />
            <Label htmlFor="oauth-manage" className="space-y-0.5">
              <span className="block text-sm">manage vaults</span>
              <span className="block text-xs font-normal text-muted-foreground">create vaults, arrange sections, share vaults and change who sees them. it still asks you before anything permanent.</span>
            </Label>
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-2 font-mono text-xs text-primary">// which_vaults</legend>
          <Choice name="vaults" checked={vaultMode === 'all'} onChange={() => setVaultMode('all')} label="every vault" hint="including ones shared with you later" />
          <Choice name="vaults" checked={vaultMode === 'chosen'} onChange={() => setVaultMode('chosen')} label="chosen vaults" hint="only the ones you tick" />
          {vaultMode === 'chosen' && (
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-border p-2 scrollbar-thin">
              {vaultError && <p className="p-2 font-mono text-xs text-destructive">{vaultError}</p>}
              {!vaults && !vaultError && <div className="flex justify-center p-3"><LoadingSpinner size="sm" /></div>}
              {vaults?.length === 0 && <p className="p-2 font-mono text-xs text-muted-foreground">// no_vaults_yet</p>}
              {vaults?.map((vault) => (
                <div key={vault.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-secondary">
                  <Checkbox id={`oauth-vault-${vault.id}`} checked={chosen.includes(vault.id)} onCheckedChange={(v) => setChosen((ids) => (v === true ? [...ids, vault.id] : ids.filter((id) => id !== vault.id)))} />
                  <Label htmlFor={`oauth-vault-${vault.id}`} className="flex-1 truncate text-sm font-normal">{vault.name}</Label>
                  <span className="font-mono text-[10px] text-muted-foreground">{vault.permission}</span>
                </div>
              ))}
            </div>
          )}
        </fieldset>

        <p className="text-xs text-muted-foreground">
          the app gets its own api key with exactly this. you can disconnect it any time under <Link to="/profile-edit?tab=api-keys" className="text-primary underline-offset-2 hover:underline">api keys</Link>.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" className="font-mono" disabled={busy} onClick={() => void answer(false)}>deny</Button>
          <Button className="font-mono" disabled={busy || (vaultMode === 'chosen' && chosen.length === 0)} onClick={() => void answer(true)}>
            {busy && <LoadingSpinner size="sm" />}approve
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="brand-page relative flex min-h-screen flex-col overflow-hidden bg-background px-4 sm:px-8">
      <AnimatedGradientBackdrop />
      <header className="relative mx-auto flex w-full max-w-[960px] items-center justify-between gap-3 py-5 sm:py-7">
        <Link to="/" className="rounded-xl"><Wordmark className="text-xl sm:text-2xl" /></Link>
        <ThemeToggle />
      </header>
      <main className="relative mx-auto grid w-full max-w-[960px] flex-1 items-center gap-8 pb-10 pt-2 md:grid-cols-[1fr_1.15fr] lg:gap-20">
        <div className="text-center">
          <ProgressiveImage src={`/assets/bibbi/${pose}.webp`} sizes="(min-width: 768px) 20rem, 9rem" alt={BIBBI[pose]} className="mx-auto block w-36 rounded-[44%_44%_30%_30%] md:w-4/5" />
          <p className="mt-6 hidden font-mono text-sm text-primary md:block">// bibbi_checks_who’s_asking</p>
        </div>
        <Card className="mx-auto w-full max-w-md rounded-3xl bg-card/95 shadow-xl shadow-primary/5">
          <CardHeader className="pb-2 text-center sm:pt-8">
            <CardDescription className="font-mono text-xs text-primary">// connect_an_app</CardDescription>
          </CardHeader>
          <CardContent className="px-4 pb-6 sm:px-8 sm:pb-8">{body}</CardContent>
        </Card>
      </main>
    </div>
  );
}

function Message({ code, text }: { code: string; text: string }) {
  return (
    <div className="space-y-3 py-4 text-center">
      <p className="font-mono text-sm text-foreground">// {code}</p>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function Choice({ name, checked, onChange, label, hint }: { name: string; checked: boolean; onChange: () => void; label: string; hint: string }) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-all duration-200 ${checked ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} aria-label={label} className="mt-0.5 size-4 shrink-0 cursor-pointer appearance-none rounded-full border border-input bg-background transition-all duration-200 checked:border-[5px] checked:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      <span className="space-y-0.5">
        <span className="block text-sm">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}
