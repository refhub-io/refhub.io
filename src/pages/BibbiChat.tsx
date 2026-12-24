import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { KeyRound, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MobileMenuButton } from '@/components/layout/MobileMenuButton';
import { PageLoadingShell } from '@/components/layout/PageLoadingShell';
import { SidebarDndBoundary } from '@/components/layout/SidebarDndBoundary';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { BibbiSetupGuide } from '@/components/bibbi/BibbiSetupGuide';
import { ChatComposer } from '@/components/bibbi/ChatComposer';
import { ChatMessages } from '@/components/bibbi/ChatMessages';
import { ChatGone } from '@/components/bibbi/ChatGone';
import { SharedVaultNotice } from '@/components/bibbi/SharedVaultNotice';
import { ChatSwitcher } from '@/components/bibbi/ChatSwitcher';
import { NewChatMenu } from '@/components/bibbi/NewChatMenu';
import { BrandMark } from '@/components/branding/BrandMark';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/loading';
import { useAuth } from '@/hooks/useAuth';
import { useBibbiChat } from '@/hooks/useBibbiChat';
import { useBibbiSetup } from '@/hooks/useBibbiSetup';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useProfile } from '@/hooks/useProfile';
import { useVaults } from '@/hooks/useVaults';
import { bibbiVaults, vaultAudiences } from '@/lib/bibbiVaults';
import { createConversation, deleteConversation, downloadConversation, seedNewConversation } from '@/lib/bibbi';
import { useBibbiChatList } from '@/hooks/useBibbiChatList';
import { showError, showSuccess } from '@/lib/toast';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';

const SUGGESTIONS = ["what's in this vault?", 'which papers compare methods?', 'summarize the most cited papers'];
const KEY_ERRORS = new Set(['llm_key_rejected', 'bibbi_not_set_up', 'llm_rate_limited']);

/** bibbi's chat (refhub-io/refhub.io#447): signed in only (the route wraps it in AuthWrapper). */
export default function BibbiChat() {
  useDocumentTitle('bibbi');
  const { conversationId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, session } = useAuth();
  const token = session?.access_token;
  // Session refreshes change the token; read the latest without re-running anything.
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const { profile } = useProfile();
  const { ownedVaults, sharedVaults } = useVaults();
  const setup = useBibbiSetup(token);
  // The chat and the list load alongside the key check, not after it: neither needs the key.
  const chat = useBibbiChat(token, conversationId ?? null);
  const chatList = useBibbiChatList(token, chat.status);
  const { conversations, add: addChat, remove: removeChat, rename: renameInList } = chatList;
  const [deleting, setDeleting] = useState<string | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [panelSlot, setPanelSlot] = useState<HTMLDivElement | null>(null);
  // the user's own vaults, then shared ones whose owner allowed bibbi
  const vaults = bibbiVaults(ownedVaults, sharedVaults);
  const audiences = useMemo(() => vaultAudiences(ownedVaults, sharedVaults), [ownedVaults, sharedVaults]);
  const { decide, approveAll } = chat;
  const decideProposal = useCallback((id: string, decision: 'approve' | 'reject') => {
    decide(id, decision).catch((error: Error) => showError(decision === 'approve' ? 'Could not approve the suggestion' : 'Could not reject the suggestion', error.message, { source: feedbackRef }));
  }, [decide]);
  const approveAllProposals = useCallback((ids: string[]) => {
    approveAll(ids).catch((error: Error) => showError('Could not approve the suggestions', error.message, { source: feedbackRef }));
  }, [approveAll]);

  useEffect(() => { bottomRef.current?.scrollIntoView?.({ block: 'end' }); }, [chat.messages.length, chat.streamingText, chat.finishedCallIds.length]);

  const startChat = useCallback(async (vaultId: string | null) => {
    if (!tokenRef.current) return;
    try {
      const created = await createConversation(tokenRef.current, vaultId);
      addChat(created);
      // it's empty: the chat opens without fetching it again
      seedNewConversation(created);
      navigate(`/bibbi/chat/${created.id}`);
    } catch (error) {
      showError('Could not start a chat', (error as Error).message, { source: feedbackRef });
    }
  }, [navigate, addChat]);

  // "ask bibbi" on a vault page: /bibbi/chat?vault=<id> starts a chat about it.
  const askVault = searchParams.get('vault');
  // It starts at once, alongside the key check (making a chat doesn't need the key); once per link.
  const askedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!askVault || !token || askedRef.current === askVault) return;
    askedRef.current = askVault;
    setSearchParams({}, { replace: true });
    void startChat(askVault);
  }, [askVault, token, setSearchParams, startChat]);

  const renameChat = useCallback(async (id: string, title: string) => {
    try {
      await renameInList(id, title);
    } catch (error) {
      showError('Could not rename the chat', (error as Error).message, { source: feedbackRef });
      throw error;
    }
  }, [renameInList]);

  const confirmDelete = async () => {
    if (!token || !deleting) return;
    const id = deleting;
    setDeleting(null);
    try {
      await deleteConversation(token, id);
      removeChat(id);
      if (id === conversationId) navigate('/bibbi/chat');
      showSuccess('Chat deleted', undefined, { source: feedbackRef });
    } catch (error) {
      showError('Could not delete chat', (error as Error).message, { source: feedbackRef });
    }
  };

  const exportChat = async (format: 'markdown' | 'json') => {
    if (!token || !conversationId) return;
    try { await downloadConversation(token, conversationId, format); } catch (error) { showError('Could not export chat', (error as Error).message, { source: feedbackRef }); }
  };

  if (!user) return null;
  if (setup.loading) return <PageLoadingShell message="waking_bibbi" />;
  const busy = chat.status === 'streaming' || chat.status === 'running_tools';
  const scope = vaults.find((v) => v.id === chat.conversation?.vault_id);
  const scopeName = scope?.name;

  return (
    <div className="flex min-h-screen bg-background">
      <SidebarDndBoundary
        vaults={ownedVaults}
        sharedVaults={sharedVaults}
        selectedVaultId={null}
        onSelectVault={(vaultId) => navigate(vaultId ? `/vault/${vaultId}` : '/dashboard')}
        onCreateVault={() => navigate('/dashboard?createVault=1')}
        isMobileOpen={isMobileSidebarOpen}
        onMobileClose={() => setIsMobileSidebarOpen(false)}
        profile={profile}
        onEditProfile={() => setIsProfileDialogOpen(true)}
        onEditVault={(vault) => navigate(`/dashboard?openVault=${vault.id}`)}
      />
      <main className="flex h-screen min-w-0 flex-1 flex-col lg:pl-72">
        {/* one slim bar: bibbi, the chat switcher, a new chat, the model in use */}
        <header className="flex shrink-0 items-center gap-2 border-b border-border bg-background/80 px-3 py-2 pl-14 backdrop-blur sm:px-4 lg:pl-4">
          {!isMobileSidebarOpen && <MobileMenuButton onClick={() => setIsMobileSidebarOpen(true)} className="absolute left-2 top-2 z-10" />}
          <span className="hidden items-center gap-1.5 sm:inline-flex">
            <BrandMark alt="" className="size-6" />
            <span className="font-mono text-sm font-semibold">bibbi</span>
            <span className="rounded-full border border-primary/30 px-1.5 font-mono text-[10px] leading-4 text-primary">preview</span>
          </span>
          {setup.ready && (
            <>
              <ChatSwitcher conversations={conversations} activeId={conversationId ?? null} vaults={vaults} onDelete={setDeleting} onExport={(f) => void exportChat(f)} onRename={renameChat} />
              <div className="ml-auto flex items-center gap-2">
                {setup.settings && (
                  <span className="hidden max-w-[16rem] truncate font-mono text-[11px] text-muted-foreground md:inline">
                    {setup.settings.provider} • {setup.settings.model}{setup.settings.reasoning_effort ? ` • ${setup.settings.reasoning_effort}` : ''}
                  </span>
                )}
                <NewChatMenu vaults={vaults} onNew={(id) => void startChat(id)} />
              </div>
            </>
          )}
        </header>
        <div ref={feedbackRef} />

        {!setup.ready ? (
          <div className="min-h-0 flex-1 overflow-y-auto"><BibbiSetupGuide rejectedProvider={setup.rejectedProvider} /></div>
        ) : !conversationId ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <ProgressiveImage src="/assets/bibbi/idea.webp" sizes="112px" alt="" className="size-28 rounded-[45%_30%_42%_33%]" />
            <p className="font-mono text-sm text-muted-foreground">// start a chat about one of your vaults</p>
            <div className="flex max-w-xl flex-wrap justify-center gap-2">
              {vaults.slice(0, 6).map((v) => (
                <Button key={v.id} variant="outline" size="sm" onClick={() => void startChat(v.id)}>{v.name}</Button>
              ))}
            </div>
          </div>
        ) : chat.status === 'loading' ? (
          <PageLoader message="loading_chat" />
        ) : chat.error?.code === 'conversation_not_found' && !chat.conversation ? (
          <ChatGone />
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto w-full max-w-3xl px-4 py-5">
                {scopeName !== undefined || chat.conversation ? (
                  <p className="mb-4 font-mono text-xs text-muted-foreground">{scopeName ? `// about ${scopeName}` : '// all my vaults'}</p>
                ) : null}
                {scope?.shared && <div className="mb-4"><SharedVaultNotice key={scope.id} vaultId={scope.id} vaultName={scope.name} /></div>}
                {chat.messages.length === 0 && !chat.pendingUserText ? (
                  <div className="flex flex-col items-center gap-3 py-8 text-center">
                    <ProgressiveImage src="/assets/bibbi/thinking.webp" sizes="80px" alt="" className="size-20 rounded-full" />
                    <p className="font-mono text-xs text-muted-foreground">// ask bibbi something</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {SUGGESTIONS.map((s) => (
                        <Button key={s} variant="outline" size="sm" onClick={() => void chat.send(s)}>{s}</Button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <ChatMessages
                    messages={chat.messages}
                    pendingUserText={chat.pendingUserText}
                    streamingText={chat.streamingText}
                    streamingReasoning={chat.streamingReasoning}
                    streamingMessageId={chat.streamingMessageId}
                    onSettled={chat.settle}
                    status={chat.status}
                    finishedCallIds={chat.finishedCallIds}
                    panelTarget={panelSlot}
                    thinkingSeconds={chat.thinkingSeconds}
                    proposals={chat.proposals}
                    vaults={audiences}
                    deciding={chat.deciding}
                    onDecide={decideProposal}
                    onApproveAll={approveAllProposals}
                  />
                )}
                {chat.error && (
                  <div role="alert" className="mt-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
                    <p className="font-mono text-xs text-destructive">
                      {chat.error.code === 'stream_cut' ? '// bibbi was cut off — try again' : `// ${chat.error.message}`}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {KEY_ERRORS.has(chat.error.code) && (
                        <Button asChild size="sm" variant="outline" className="font-mono"><Link to="/profile-edit?tab=api-keys#bibbi-keys"><KeyRound className="mr-1 size-4" />open key settings</Link></Button>
                      )}
                      {(chat.error.code === 'stream_cut' || chat.error.code === 'turn_too_long' || chat.error.code === 'llm_unreachable') && (
                        <Button size="sm" variant="outline" className="font-mono" onClick={() => void chat.continueTurn()}><RotateCcw className="mr-1 size-4" />try again</Button>
                      )}
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            </div>
            <div className="shrink-0 border-t border-border bg-background px-4 pb-3 pt-3 sm:pr-20">
              <div className="mx-auto w-full max-w-3xl">
                <div ref={setPanelSlot} />
                <ChatComposer busy={busy} onSend={(text) => void chat.send(text)} onStop={chat.stop} mentionScope={{ scopeVaultId: chat.conversation?.vault_id ?? null, vaults: vaults.map(({ id, name }) => ({ id, name })) }} />
                <p className="mt-1.5 px-1 font-mono text-[11px] text-muted-foreground">
                  // goes to {setup.settings?.provider === 'custom' ? 'your endpoint' : setup.settings?.provider ?? 'your provider'} under your key and its terms • chats are deleted 7 days after the last message
                </p>
              </div>
            </div>
          </>
        )}
      </main>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-mono">delete this chat?</AlertDialogTitle>
            <AlertDialogDescription>it's gone for good; export it first if you want to keep it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono">cancel</AlertDialogCancel>
            <AlertDialogAction className="font-mono" onClick={() => void confirmDelete()}>delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ProfileDialog open={isProfileDialogOpen} onOpenChange={setIsProfileDialogOpen} />
    </div>
  );
}
