import { useRef, useState, useMemo } from 'react';
import { SITE_BAND } from '@/config/siteNav';
import { SiteHeader } from '@/components/landing/SiteHeader';
import { SiteFooter } from '@/components/landing/SiteFooter';
import { logger } from '@/lib/logger';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingSpinner } from '@/components/ui/loading';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Mail, Lock, User, ArrowRight, Check, X, Eye, EyeOff, Github } from 'lucide-react';
import { AnimatedGradientBackdrop } from '@/components/layout/AnimatedGradientBackdrop';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { ensureProfileExists } from '@/lib/profile';
import { resolvePostAuthRedirect } from '@/lib/authRedirect';
import { AuthProviderBadge } from '@/components/auth/AuthProviderBadge';
import { getPersistedLastLoginProvider, getAuthProviderLabel, type SupportedAuthProvider, type SupportedOAuthProvider } from '@/lib/authProviders';
import { showToast } from '@/lib/toast';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { BibbiReaction } from '@/components/bibbi/BibbiReaction';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none">
      <path
        d="M20 12.18c0 4.62-3.1 7.82-7.67 7.82A8 8 0 1 1 12 4a7.8 7.8 0 0 1 5.48 2.14l-2.22 2.14A4.67 4.67 0 0 0 12 6.92a5.08 5.08 0 0 0 0 10.16c2.95 0 4.06-2.12 4.24-3.22H12v-2.68h7.81c.11.41.19.87.19 1.5Z"
        className="stroke-current"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GitHubIcon() {
  return <Github className="h-4 w-4" aria-hidden="true" />;
}

function OAuthButton({
  provider,
  onClick,
  disabled,
  loading,
  isLastUsed,
  buttonRef,
}: {
  provider: SupportedOAuthProvider;
  onClick: () => void;
  disabled: boolean;
  loading: boolean;
  isLastUsed: boolean;
  buttonRef?: React.RefObject<HTMLButtonElement>;
}) {
  const Icon = provider === 'google' ? GoogleIcon : GitHubIcon;

  return (
    <div className="relative">
      {isLastUsed && (
        <AuthProviderBadge className="absolute -top-3 right-4 z-10" />
      )}
      <Button
        ref={buttonRef}
        type="button"
        variant="outline"
        className={cn(
          'h-12 w-full justify-between rounded-xl bg-transparent px-3 font-mono text-xs hover:border-primary sm:text-sm',
          isLastUsed && 'border-primary'
        )}
        onClick={onClick}
        disabled={disabled}
      >
        <span className="flex items-center gap-3">
          <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Icon />
          </span>
          {loading ? `connecting_${provider}...` : `continue_with_${provider}`}
        </span>
        <ArrowRight className="h-4 w-4 text-muted-foreground" />
      </Button>
    </div>
  );
}

interface PasswordStrength {
  score: number;
  label: string;
  color: string;
  checks: {
    minLength: boolean;
    hasUpperCase: boolean;
    hasLowerCase: boolean;
    hasNumber: boolean;
    hasSpecialChar: boolean;
  };
}

function calculatePasswordStrength(password: string): PasswordStrength {
  const checks = {
    minLength: password.length >= 8,
    hasUpperCase: /[A-Z]/.test(password),
    hasLowerCase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecialChar: /[!@#$%^&*(),.?":{}|<>]/.test(password),
  };

  const passedChecks = Object.values(checks).filter(Boolean).length;
  
  let score = 0;
  let label = '';
  let color = '';

  if (password.length === 0) {
    return { score: 0, label: '', color: '', checks };
  }

  if (passedChecks <= 2) {
    score = 1;
    label = 'weak';
    color = 'bg-red-500';
  } else if (passedChecks === 3) {
    score = 2;
    label = 'fair';
    color = 'bg-orange-500';
  } else if (passedChecks === 4) {
    score = 3;
    label = 'good';
    color = 'bg-yellow-500';
  } else {
    score = 4;
    label = 'strong';
    color = 'bg-green-500';
  }

  return { score, label, color, checks };
}

export default function Auth() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [credentialLoading, setCredentialLoading] = useState(false);
  const [oauthProviderLoading, setOauthProviderLoading] = useState<SupportedOAuthProvider | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const { signIn, signUp, signInWithGoogle, signInWithGitHub } = useAuth();
  const navigate = useNavigate();
  const authFormRef = useRef<HTMLFormElement>(null);
  const passwordFeedbackRef = useRef<HTMLDivElement>(null);
  const googleButtonRef = useRef<HTMLButtonElement>(null);
  const githubButtonRef = useRef<HTMLButtonElement>(null);
  const passwordStrength = useMemo(() => calculatePasswordStrength(password), [password]);
  const lastLoginProvider = useMemo<SupportedAuthProvider | null>(() => getPersistedLastLoginProvider(), []);
  const isBusy = credentialLoading || oauthProviderLoading !== null;
  // The same rule handleSubmit enforces. Holding the button until it passes stops repeated attempts,
  // which run into the auth service's wait-before-retrying limit.
  const passwordReady = password.length >= 8 && passwordStrength.score >= 3;
  const createBlocked = isSignUp && !passwordReady;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Password strength validation for sign up
    if (isSignUp) {
      if (password.length < 8) {
        showToast({
          title: 'Password is too short',
          description: 'Use at least 8 characters before creating your refhub account.',
          severity: 'error',
          source: passwordFeedbackRef,
        });
        return;
      }
      if (passwordStrength.score < 3) {
        showToast({
          title: 'Password is not strong enough',
          description: 'Use a stronger mix of uppercase letters, lowercase letters, numbers, and special characters.',
          severity: 'error',
          source: passwordFeedbackRef,
        });
        return;
      }
    }

    setCredentialLoading(true);

    try {
      if (isSignUp) {
        const { error, user, session } = await signUp(email, password, displayName);
        if (error) {
          if (error.message.includes('already registered')) {
            showToast({
              title: 'Account already exists',
              description: 'This email is already registered. Switch to sign in, or reset your password if you cannot access it.',
              severity: 'error',
              source: authFormRef,
            });
          } else {
            throw error;
          }
        } else {
          showToast({
            title: 'Welcome to refhub ✨',
            description: 'Your account has been created successfully.',
            source: authFormRef,
          });
          // Signed in straight away only when email confirmation is off; otherwise there is no session
          // yet (asking for the user then fails with "Auth session missing") and the next step is the email.
          if (user && session) {
            const profile = await ensureProfileExists(user);
            navigate(resolvePostAuthRedirect(profile), { replace: true });
          } else {
            navigate('/signup-next-steps');
          }
        }
      } else {
        const { error } = await signIn(email, password);
        if (error) {
          showToast({
            title: 'Sign in failed',
            description: 'The email and password did not match a refhub account. Check both fields and try again.',
            severity: 'error',
            source: authFormRef,
          });
        } else {
          // Get current user from Supabase Auth
          const {
            data: { user },
            error: userError
          } = await supabase.auth.getUser();
          if (userError || !user) {
            navigate('/');
            return;
          }
          const profile = await ensureProfileExists(user);

          if (!profile) {
            logger.error('Auth', 'Failed to create or fetch profile');
            navigate('/');
          } else {
            navigate(resolvePostAuthRedirect(profile), { replace: true });
          }
        }
      }
    } catch (error) {
      showToast({
        title: 'Authentication error',
        description: (error as Error).message || 'refhub could not complete authentication. Please try again.',
        severity: 'error',
        source: authFormRef,
      });
    } finally {
      setCredentialLoading(false);
    }
  };

  const handleOAuthSignIn = async (provider: SupportedOAuthProvider) => {
    setOauthProviderLoading(provider);

    try {
      const action = provider === 'google' ? signInWithGoogle : signInWithGitHub;
      const { error } = await action();

      if (error) {
        showToast({
          title: `${getAuthProviderLabel(provider)} sign in failed`,
          description: error.message || `Unable to connect ${getAuthProviderLabel(provider)} right now.`,
          severity: 'error',
          source: provider === 'google' ? googleButtonRef : githubButtonRef,
        });
        setOauthProviderLoading(null);
      }
    } catch (error) {
      showToast({
        title: `${getAuthProviderLabel(provider)} sign in failed`,
        description: (error as Error).message || `Unable to connect ${getAuthProviderLabel(provider)} right now.`,
        severity: 'error',
        source: provider === 'google' ? googleButtonRef : githubButtonRef,
      });
      setOauthProviderLoading(null);
    }
  };

  return (
    <div className="brand-page relative flex min-h-screen flex-col overflow-hidden bg-background">
      <AnimatedGradientBackdrop />
      <div className={SITE_BAND}><SiteHeader /></div>

      <main className="relative mx-auto grid w-full max-w-[960px] flex-1 px-4 sm:px-8 items-center gap-8 pb-10 pt-2 md:grid-cols-[1fr_1.15fr] lg:gap-20">
        <div className="hidden text-center md:block">
          {/* signing in, bibbi at the laptop; signing up, bibbi at the keypad: they crossfade in one spot, so nothing moves */}
          <div className="relative mx-auto size-80">
            <div data-hero aria-hidden={isSignUp || undefined} className={cn('absolute inset-0 motion-safe:transition-opacity motion-safe:duration-300', isSignUp ? 'opacity-0' : 'opacity-100')}>
              <ProgressiveImage src="/assets/bibbi/laptop.webp" sizes="320px" alt="" className="size-full rounded-[44%_44%_30%_30%]" />
            </div>
            <div data-hero aria-hidden={!isSignUp || undefined} className={cn('absolute inset-0 motion-safe:transition-opacity motion-safe:duration-300', isSignUp ? 'opacity-100' : 'opacity-0')}>
              <BibbiReaction mood="authentication-pin" size="hero" />
            </div>
          </div>
          <p className="mt-8 font-mono text-sm text-primary">// your_research_organized</p>
        </div>
        <Card className="mx-auto w-full max-w-md rounded-3xl bg-card/95 shadow-xl shadow-primary/5">
          <CardHeader className="space-y-2 pb-5 text-center sm:pt-8">
            <h1 className="text-3xl font-extrabold tracking-tight">
              {isSignUp ? 'create account' : 'welcome back'}
            </h1>
            <CardDescription className="font-mono text-xs text-primary">
              {isSignUp ? '// start_your_library' : '// sign_in_to_your_library'}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4 sm:px-8">
            <form ref={authFormRef} onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-3">
                <OAuthButton
                  provider="google"
                  buttonRef={googleButtonRef}
                  onClick={() => handleOAuthSignIn('google')}
                  disabled={isBusy}
                  loading={oauthProviderLoading === 'google'}
                  isLastUsed={lastLoginProvider === 'google'}
                />
                <OAuthButton
                  provider="github"
                  buttonRef={githubButtonRef}
                  onClick={() => handleOAuthSignIn('github')}
                  disabled={isBusy}
                  loading={oauthProviderLoading === 'github'}
                  isLastUsed={lastLoginProvider === 'github'}
                />
              </div>

              <div className="flex items-center gap-3 py-1">
                <div className="h-px flex-1 bg-border/60" />
                <span className="text-xs font-mono text-muted-foreground">
                  or_use_email
                </span>
                <div className="h-px flex-1 bg-border/60" />
              </div>

              {isSignUp && (
                <div className="space-y-2">
                  <Label htmlFor="displayName" className="text-sm font-semibold font-mono">display_name</Label>
                  <div className="relative">
                    <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="displayName"
                      type="text"
                      placeholder="your name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="pl-11"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Label htmlFor="email" className="text-sm font-semibold font-mono">email</Label>
                  {lastLoginProvider === 'email' && (
                    <AuthProviderBadge />
                  )}
                </div>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="pl-11"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password" className="text-sm font-semibold font-mono">password</Label>
                <div ref={passwordFeedbackRef} className="flex flex-col gap-2">
                  <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={isSignUp ? 8 : 6}
                    className="pl-11 pr-11"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-primary transition-colors"
                    tabIndex={0}
                  >
                    {showPassword ? (
                      <EyeOff className="w-5 h-5" />
                    ) : (
                      <Eye className="w-5 h-5" />
                    )}
                  </button>
                  </div>
                </div>

                {/* Password strength indicator for sign up */}
                {isSignUp && password.length > 0 && (
                  <div className="space-y-3 pt-2">
                    {/* Strength bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono text-muted-foreground">strength:</span>
                        <span className={cn(
                          "text-xs font-mono font-semibold",
                          passwordStrength.score === 1 && "text-red-700 dark:text-red-300",
                          passwordStrength.score === 2 && "text-neon-orange",
                          passwordStrength.score === 3 && "text-yellow-800 dark:text-yellow-300",
                          passwordStrength.score === 4 && "text-neon-green"
                        )}>
                          {passwordStrength.label}
                        </span>
                      </div>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4].map((level) => (
                          <div
                            key={level}
                            className={cn(
                              "h-1 flex-1 rounded-full transition-all duration-300",
                              level <= passwordStrength.score
                                ? passwordStrength.color
                                : "bg-muted"
                            )}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Requirements checklist */}
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center gap-2">
                        {passwordStrength.checks.minLength ? (
                          <Check className="w-3 h-3 text-neon-green" />
                        ) : (
                          <X className="w-3 h-3 text-muted-foreground" />
                        )}
                        <span className={cn(
                          "font-mono",
                          passwordStrength.checks.minLength ? "text-neon-green" : "text-muted-foreground"
                        )}>
                          at_least_8_characters
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {passwordStrength.checks.hasUpperCase ? (
                          <Check className="w-3 h-3 text-neon-green" />
                        ) : (
                          <X className="w-3 h-3 text-muted-foreground" />
                        )}
                        <span className={cn(
                          "font-mono",
                          passwordStrength.checks.hasUpperCase ? "text-neon-green" : "text-muted-foreground"
                        )}>
                          uppercase_letter_(a-z)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {passwordStrength.checks.hasLowerCase ? (
                          <Check className="w-3 h-3 text-neon-green" />
                        ) : (
                          <X className="w-3 h-3 text-muted-foreground" />
                        )}
                        <span className={cn(
                          "font-mono",
                          passwordStrength.checks.hasLowerCase ? "text-neon-green" : "text-muted-foreground"
                        )}>
                          lowercase_letter_(a-z)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {passwordStrength.checks.hasNumber ? (
                          <Check className="w-3 h-3 text-neon-green" />
                        ) : (
                          <X className="w-3 h-3 text-muted-foreground" />
                        )}
                        <span className={cn(
                          "font-mono",
                          passwordStrength.checks.hasNumber ? "text-neon-green" : "text-muted-foreground"
                        )}>
                          number_(0-9)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {passwordStrength.checks.hasSpecialChar ? (
                          <Check className="w-3 h-3 text-neon-green" />
                        ) : (
                          <X className="w-3 h-3 text-muted-foreground" />
                        )}
                        <span className={cn(
                          "font-mono",
                          passwordStrength.checks.hasSpecialChar ? "text-neon-green" : "text-muted-foreground"
                        )}>
                          special_character_(!@#$...)
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <Button
                type="submit"
                variant="glow"
                className="h-11 w-full font-mono"
                disabled={isBusy || createBlocked}
                aria-describedby={createBlocked ? 'create-account-hint' : undefined}
              >
                  {credentialLoading ? (
                    <span className="flex items-center gap-2">
                      <LoadingSpinner size="xs" variant="inverted" />
                      {isSignUp ? 'creating...' : 'signing in...'}
                    </span>
                  ) : (
                  <span className="flex items-center gap-2">
                    {isSignUp ? 'create_account' : 'sign_in'}
                    <ArrowRight className="w-4 h-4" />
                  </span>
                )}
              </Button>
              {createBlocked && (
                <p id="create-account-hint" className="-mt-2 text-center text-xs font-mono text-muted-foreground">
                  // pass the password checks above to create your account
                </p>
              )}

            </form>
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={() => setIsSignUp(!isSignUp)}
                className="text-sm text-muted-foreground hover:text-primary transition-colors"
                disabled={isBusy}
              >
                {isSignUp
                  ? 'already have an account? sign in'
                  : "don't have an account? sign up"}
              </button>
            </div>
            <div className="mt-3 text-center">
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-primary transition-colors font-mono font-bold bg-transparent border-0 p-0 cursor-pointer"
                onClick={() => navigate('/reset-password')}
                disabled={isBusy}
              >
                forgot_password
              </button>
            </div>

            <div className="mt-5 border-t border-border/60 pt-4 text-center">
              <p className="text-xs text-muted-foreground">
                by continuing, you agree to the{' '}
                <Link to="/tos" className="text-primary transition-colors hover:text-primary/80 hover:underline">
                  terms of service
                </Link>{' '}
                and{' '}
                <Link to="/privacy" className="text-primary transition-colors hover:text-primary/80 hover:underline">
                  privacy policy
                </Link>
                .
              </p>
            </div>
          </CardContent>
        </Card>
      </main>
      <div className={SITE_BAND}><SiteFooter /></div>
    </div>
  );
}
