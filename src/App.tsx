import { KeyedByUser } from '@/components/auth/KeyedByUser';
import { Suspense, useEffect, useState } from "react";
import { InlineFeedbackHost } from "@/components/ui/inline-feedback";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { BugReportButton } from "@/components/layout/BugReportButton";
import { ScrollToTopButton } from "@/components/layout/ScrollToTopButton";
import { queryClient, queryPersistOptions } from "@/lib/queryClient";
import { KeyboardProvider } from "@/contexts/KeyboardContext";
import { KeyboardHelpOverlay } from "@/components/ui/KeyboardHelpOverlay";
import { OnboardingWelcomeDialog } from "@/components/ui/OnboardingWelcomeDialog";
import { useKeyboardAnalytics } from "@/hooks/useKeyboardAnalytics";
import { useOnboarding } from "@/hooks/useOnboarding";
import { useKeyboardContext } from "@/contexts/KeyboardContext";
import { useAuth } from "@/hooks/useAuth";
import Index from "./pages/Index";
import AuthWrapper from "@/components/layout/AuthWrapper";
import { PageLoader } from "@/components/ui/loading";
import { pages, prefetchPages } from "./pages/lazyPages";
import { WhatsNewProvider } from "./contexts/WhatsNewContext";
import { useCluckEasterEgg } from "@/hooks/useCluckEasterEgg";
import { ChickenOverlay } from "@/components/easter-egg/ChickenOverlay";

const { Activity, Auth, AuthCallback, OAuthConsent, Bibbi, BibbiChat, BibbiRedirect, CodexTopic, Dashboard, Inbox, Landing, NotFound, OpenGraphPreview, PrivacyPolicy, Support, ProfileEdit, PublicVault, ResetPassword, SignupNextSteps, SmartCollectionDetail, SmartCollections, TermsOfService, TheCodex, UserProfile, Users, VaultDetail, Walkthrough, Guides, Guide } = pages;

/** Activates keyboard shortcut analytics tracking. Must be inside KeyboardProvider. */
function KeyboardAnalyticsTracker() {
  useKeyboardAnalytics();
  return null;
}

function OnboardingWelcome() {
  const { user, loading } = useAuth();
  const { open, onOpenChange, dismiss } = useOnboarding(user, loading);
  const { openHelpOverlay } = useKeyboardContext();

  const handleOpenGuide = () => {
    dismiss();
    openHelpOverlay('guide');
  };

  return (
    <OnboardingWelcomeDialog
      open={open}
      onOpenChange={onOpenChange}
      onOpenGuide={handleOpenGuide}
    />
  );
}

function CluckEasterEgg() {
  const { isOpen, close } = useCluckEasterEgg();
  return isOpen ? <ChickenOverlay onClose={close} /> : null;
}

const App = () => {
  // The cached vaults, profile, inbox and tags from IndexedDB (#236). The provider holds queries
  // until they're restored, so a reload shows them without fetching them again.
  const [persistOptions] = useState(queryPersistOptions);

  // The other pages' code, in the background once the first page is up.
  useEffect(() => prefetchPages(), []);

  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <AuthProvider>
        <KeyboardProvider>
          <KeyboardAnalyticsTracker />
          <TooltipProvider>
            <InlineFeedbackHost
              commandName="refhub feedback"
              renderMode="inline"
              showCommandChrome={false}
              maxWidth={640}
              inlineWidth={{ min: 280, max: 640, sourceScale: 1 }}
            />
            <ScrollToTopButton />
            <BugReportButton />
            <CluckEasterEgg />
            <KeyboardHelpOverlay />
            <OnboardingWelcome />
            <BrowserRouter>
              <WhatsNewProvider>
              <Suspense fallback={<PageLoader message="loading_refhub" fullScreen />}>
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/auth/callback" element={<AuthCallback />} />
                <Route path="/oauth/consent" element={<OAuthConsent />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/inbox" element={<Inbox />} />
                <Route path="/activity" element={<Activity />} />
                <Route path="/codex" element={<TheCodex />} />
                <Route path="/codex/topic/:topicSlug" element={<CodexTopic />} />
                <Route path="/users" element={<Users />} />
                <Route path="/collections" element={<SmartCollections />} />
                <Route path="/collections/:id" element={<SmartCollectionDetail />} />
                <Route path="/profile/:username" element={<UserProfile />} />
                <Route path="/public/:slug" element={<PublicVault />} />
                <Route path="/vault/:id" element={<VaultDetail />} />
                <Route path="/opengraphpreview/:vaultId?" element={<OpenGraphPreview />} />
                <Route path="/profile-edit" element={<AuthWrapper><ProfileEdit /></AuthWrapper>} />
                <Route path="/signup-next-steps" element={<SignupNextSteps />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/about" element={<Landing />} />
                <Route path="/meet-bibbi" element={<Bibbi />} />
                <Route path="/walkthrough" element={<Walkthrough />} />
                <Route path="/guides" element={<Guides />} />
                <Route path="/guides/:slug" element={<Guide />} />
                <Route path="/bibbi" element={<BibbiRedirect />} />
                <Route path="/bibbi/chat" element={<AuthWrapper><KeyedByUser><BibbiChat /></KeyedByUser></AuthWrapper>} />
                <Route path="/bibbi/chat/:conversationId" element={<AuthWrapper><KeyedByUser><BibbiChat /></KeyedByUser></AuthWrapper>} />
                <Route path="/privacy" element={<PrivacyPolicy />} />
                <Route path="/tos" element={<TermsOfService />} />
                <Route path="/support" element={<Support />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
              </Suspense>
              </WhatsNewProvider>
            </BrowserRouter>
          </TooltipProvider>
        </KeyboardProvider>
      </AuthProvider>
    </PersistQueryClientProvider>
  );
};

export default App;
