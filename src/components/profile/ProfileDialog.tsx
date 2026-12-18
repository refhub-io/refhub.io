import { useState, useEffect, useRef, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Github, Linkedin, AtSign, User, FileText, Camera, Trash2, Settings, X, Check } from 'lucide-react';
import { Bluesky } from '@/components/icons/Bluesky';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { UnsavedChangesDialog } from '@/components/ui/unsaved-changes-dialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { ProfileAvatar } from './ProfileAvatar';
import { useProfile, Profile } from '@/hooks/useProfile';
import { useAuth } from '@/hooks/useAuth';
import { getValidHttpUrl } from '@/lib/safeUrl';
import { showError } from '@/lib/toast';

// Profile links show as clickable links on public profiles, so only http(s) URLs are accepted.
const profileLinkField = z
  .string()
  .refine((value) => !value || getValidHttpUrl(value) !== null, 'use an http:// or https:// link')
  .optional();

const profileSchema = z.object({
  display_name: z.string().min(1, 'display_name_required').max(100, 'Display name must be at most 100 characters'),
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Only letters, numbers, and underscores allowed')
    .optional()
    .or(z.literal('')),
  bio: z.string().max(500, 'Bio must be at most 500 characters').optional().or(z.literal('')),
  github_url: profileLinkField,
  linkedin_url: profileLinkField,
  bluesky_url: profileLinkField,
  avatar_url: z.string().url('Invalid URL').optional().or(z.literal('')),
});

type ProfileFormData = z.infer<typeof profileSchema>;

interface ProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ProfileDialog({ open, onOpenChange }: ProfileDialogProps) {
  const { user, signOut } = useAuth();
  const { profile, updateProfile, checkUsernameAvailable } = useProfile();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteAccountInput, setDeleteAccountInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const footerFeedbackRef = useRef<HTMLDivElement>(null);

  const form = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      display_name: '',
      username: '',
      bio: '',
      github_url: '',
      linkedin_url: '',
      bluesky_url: '',
      avatar_url: '',
    },
  });

  useEffect(() => {
    isInitialLoadRef.current = true; // Reset on dialog open
    if (profile && open) {
      form.reset({
        display_name: profile.display_name || '',
        username: profile.username || '',
        bio: profile.bio || '',
        github_url: profile.github_url || '',
        linkedin_url: profile.linkedin_url || '',
        bluesky_url: profile.bluesky_url || '',
        avatar_url: profile.avatar_url || '',
      });
      setUsernameStatus('idle');
    }
  }, [profile, open, form]);

  const watchedUsername = form.watch('username');
  const watchedAvatarUrl = form.watch('avatar_url');
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const isInitialLoadRef = useRef(true);

  // Reset state when dialog opens
  useEffect(() => {
    if (open) {
      isInitialLoadRef.current = true;
    }
  }, [open]);

  // Read during render: react-hook-form only tracks isDirty once something subscribes to it, and
  // the unload warning below depends on it.
  const isDirty = form.formState.isDirty;

  // Handle beforeunload when dialog is open and dirty
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (open && isDirty) {
        e.preventDefault();
        e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [open, isDirty]);

  useEffect(() => {
    if (!watchedUsername || watchedUsername.length < 3) {
      setUsernameStatus('idle');
      return;
    }

    if (watchedUsername === profile?.username) {
      setUsernameStatus('available');
      return;
    }

    const timeoutId = setTimeout(async () => {
      setUsernameStatus('checking');
      const available = await checkUsernameAvailable(watchedUsername);
      setUsernameStatus(available ? 'available' : 'taken');
    }, 500);

    return () => clearTimeout(timeoutId);
  }, [watchedUsername, profile?.username, checkUsernameAvailable]);

  const onSubmit = async (data: ProfileFormData) => {
    if (usernameStatus === 'taken') {
      form.setError('username', { message: 'Username is already taken' });
      return;
    }

    setIsSubmitting(true);
    try {
      const updates: Partial<Profile> = {
        display_name: data.display_name,
        username: data.username || null,
        bio: data.bio || null,
        github_url: getValidHttpUrl(data.github_url),
        linkedin_url: getValidHttpUrl(data.linkedin_url),
        bluesky_url: getValidHttpUrl(data.bluesky_url),
        avatar_url: data.avatar_url || null,
      };

      const { error } = await updateProfile(updates, { source: footerFeedbackRef });
      if (!error) {
        form.reset({
          display_name: updates.display_name || '',
          username: updates.username || '',
          bio: updates.bio || '',
          github_url: updates.github_url || '',
          linkedin_url: updates.linkedin_url || '',
          bluesky_url: updates.bluesky_url || '',
          avatar_url: updates.avatar_url || '',
        });
        onOpenChange(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle dialog close with unsaved changes check
  // Dialog calls onOpenChange(false) when user clicks X or outside
  const handleDialogClose = useCallback((open: boolean) => {
    if (open) {
      // Dialog is opening, just pass through
      onOpenChange(true);
      return;
    }
    
    // Dialog wants to close
    if (form.formState.isDirty) {
      setShowUnsavedDialog(true);
    } else {
      onOpenChange(false);
    }
  }, [form.formState.isDirty, onOpenChange]);

  // Handle discard changes
  const handleDiscardChanges = useCallback(() => {
    setShowUnsavedDialog(false);
    form.reset(); // Reset form to clear dirty state
    onOpenChange(false);
  }, [onOpenChange, form]);

  // Handle save and close
  const handleSaveAndClose = useCallback(async () => {
    const isValid = await form.trigger();
    if (!isValid || usernameStatus === 'taken') {
      setShowUnsavedDialog(false);
      return;
    }
    
    setIsSubmitting(true);
    try {
      const data = form.getValues();
      const updates: Partial<Profile> = {
        display_name: data.display_name,
        username: data.username || null,
        bio: data.bio || null,
        github_url: getValidHttpUrl(data.github_url),
        linkedin_url: getValidHttpUrl(data.linkedin_url),
        bluesky_url: getValidHttpUrl(data.bluesky_url),
        avatar_url: data.avatar_url || null,
      };

      const { error } = await updateProfile(updates, { source: footerFeedbackRef });
      if (!error) {
        form.reset({
          display_name: updates.display_name || '',
          username: updates.username || '',
          bio: updates.bio || '',
          github_url: updates.github_url || '',
          linkedin_url: updates.linkedin_url || '',
          bluesky_url: updates.bluesky_url || '',
          avatar_url: updates.avatar_url || '',
        });
        setShowUnsavedDialog(false);
        onOpenChange(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [form, usernameStatus, updateProfile, onOpenChange]);

  const handleDeleteAccount = async () => {
    if (!user) return;
    
    setIsDeleting(true);
    try {
      // Call the database function to delete user and all data
      const { error } = await supabase.rpc('delete_user');
      
      if (error) throw error;
      
      // Sign out and redirect
      await signOut();
      window.location.href = '/auth';
    } catch (error) {
      // The footer, not the focused element: that was in the confirm dialog, which closes.
      showError('Error deleting account', (error as Error).message, { source: footerFeedbackRef });
      setIsDeleting(false);
      setShowDeleteConfirm(false);
      setDeleteAccountInput('');
    }
  };

  const displayName = form.watch('display_name') || user?.email?.split('@')[0] || 'User';

  return (
    <>
      <UnsavedChangesDialog
        open={showUnsavedDialog}
        onDiscard={handleDiscardChanges}
        onCancel={() => setShowUnsavedDialog(false)}
        onSave={handleSaveAndClose}
        saving={isSubmitting}
        title="Unsaved Changes"
        description="You have unsaved changes to your profile. Would you like to save them before closing?"
      />
      <Dialog open={open} onOpenChange={handleDialogClose}>
        <DialogContent className="dialog-mobile max-w-[100vw] sm:rounded-2xl sm:h-auto sm:w-[95vw] sm:max-w-3xl sm:max-h-[90vh] border-2 bg-card/95 backdrop-blur-xl overflow-hidden flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 pt-[max(env(safe-area-inset-top),1.5rem)] sm:pt-6 pb-4">
          <DialogTitle className="text-xl sm:text-2xl font-bold font-mono">// edit_profile</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6">
            <div className="space-y-5 py-3 sm:py-6 [overflow-wrap:anywhere]">
            {/* Avatar Section */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <ProfileAvatar
                name={displayName}
                avatarUrl={watchedAvatarUrl}
                size={80}
                className="shrink-0"
              />
              <FormField
                control={form.control}
                name="avatar_url"
                render={({ field }) => (
                  <FormItem className="w-full min-w-0 flex-1">
                    <FormLabel className="flex items-center gap-2 font-mono">
                      <Camera className="w-4 h-4" />
                      avatar_url
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="https://example.com/avatar.jpg"
                        {...field}
                        className="border-2 focus:border-primary font-mono"
                      />
                    </FormControl>
                    <FormDescription className="text-xs font-mono">
                      // leave_empty_for_generated_avatar
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Display Name */}
            <FormField
              control={form.control}
              name="display_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2 font-mono">
                    <User className="w-4 h-4" />
                    display_name
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="your_name"
                      {...field}
                      className="border-2 focus:border-primary font-mono"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Username */}
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2 font-mono">
                    <AtSign className="w-4 h-4" />
                    username
                  </FormLabel>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">@</span>
                    <FormControl>
                      <Input
                        placeholder="username"
                        {...field}
                        className="border-2 focus:border-primary pl-8 pr-24 font-mono"
                      />
                    </FormControl>
                    {usernameStatus !== 'idle' && (
                      <span role="status" className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono">
                        {usernameStatus === 'checking' && (
                          <span className="text-muted-foreground">checking...</span>
                        )}
                        {usernameStatus === 'available' && (
                          <span className="text-neon-green">available</span>
                        )}
                        {usernameStatus === 'taken' && (
                          <span className="text-destructive dark:text-rose-300">taken</span>
                        )}
                      </span>
                    )}
                  </div>
                  <FormDescription className="text-xs font-mono">
                    // letters, numbers, underscores only
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Bio */}
            <FormField
              control={form.control}
              name="bio"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2 font-mono">
                    <FileText className="w-4 h-4" />
                    bio
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="few_words_about_yourself..."
                      {...field}
                      className="border-2 focus:border-primary resize-none font-mono"
                      rows={3}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Social Links */}
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider font-mono">
                socials
              </h3>

              <FormField
                control={form.control}
                name="github_url"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-center gap-2 text-sm font-mono">
                      <Github className="w-4 h-4" />
                      github
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="https://github.com/username"
                        {...field}
                        className="border-2 focus:border-primary text-sm"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="linkedin_url"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-center gap-2 text-sm font-mono">
                      <Linkedin className="w-4 h-4" />
                      linkedin
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="https://linkedin.com/in/username"
                        {...field}
                        className="border-2 focus:border-primary text-sm"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="bluesky_url"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-center gap-2 text-sm font-mono">
                      <Bluesky className="w-4 h-4" />
                      bluesky
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="https://bsky.app/profile/username"
                        {...field}
                        className="border-2 focus:border-primary text-sm"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            </div>
            </div>

            {/* Feedback anchors to the whole footer, so a toast gets the full width above it: inline
                toasts are inserted next to their anchor, and the button group alone left them one word wide. */}
            <div ref={footerFeedbackRef} data-quoterm-anchor="profile-dialog-save" className="shrink-0 flex items-center justify-between gap-2 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] sm:py-3 px-4 sm:px-6 border-t border-border">
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="h-10 text-destructive dark:text-rose-300 hover:text-destructive dark:hover:text-rose-200 hover:bg-destructive/10 font-mono"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span className="sr-only sm:not-sr-only sm:ml-1.5">delete_account</span>
                </Button>
                <Button asChild variant="outline" size="sm" className="h-10 font-mono">
                  <Link to="/profile-edit" onClick={() => onOpenChange(false)}>
                    <Settings className="w-4 h-4 shrink-0" />
                    <span className="sm:hidden">settings</span>
                    <span className="hidden sm:inline">account_settings</span>
                  </Link>
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleDialogClose(false)}
                  className="px-3 sm:px-4 font-mono"
                >
                  <X className="w-4 h-4 sm:hidden" />
                  <span className="sr-only sm:not-sr-only">cancel</span>
                </Button>
                <Button
                  type="submit"
                  variant="glow"
                  disabled={isSubmitting || usernameStatus === 'taken'}
                  className="px-3 sm:px-4 font-mono"
                >
                  <Check className="w-4 h-4 sm:hidden" />
                  <span className="sr-only sm:not-sr-only">{isSubmitting ? 'saving...' : 'save_profile'}</span>
                </Button>
              </div>
            </div>
          </form>
        </Form>
      </DialogContent>

      <AlertDialog open={showDeleteConfirm} onOpenChange={(open) => { setShowDeleteConfirm(open); if (!open) setDeleteAccountInput(''); }}>
        <AlertDialogContent className="border-2 bg-card/95 backdrop-blur-xl">
          <AlertDialogHeader className="overflow-visible">
            <AlertDialogTitle className="text-xl font-bold text-destructive dark:text-rose-300">
              delete account?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-sm space-y-3">
                <p className="text-foreground">
                  This permanently deletes your account, vaults, papers, profile, and saved settings.
                </p>
                <p>
                  Shared vault access and pending requests connected to your account will also be removed.
                </p>
                <p className="text-destructive dark:text-rose-300 font-semibold">
                  This action cannot be undone.
                </p>
                <div className="space-y-1 pt-1">
                  <p className="text-muted-foreground">
                    Type <span className="text-foreground font-semibold font-mono">delete my account</span> to confirm.
                  </p>
                  <input
                    type="text"
                    value={deleteAccountInput}
                    onChange={(e) => setDeleteAccountInput(e.target.value)}
                    placeholder="delete my account"
                    className="h-10 w-full rounded-md border border-destructive/50 bg-background px-3 py-2 text-sm font-mono outline-none overflow-hidden transition-colors placeholder:text-muted-foreground hover:border-destructive/50 focus:border-destructive focus:ring-2 focus:ring-destructive/20 focus:ring-offset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/20 focus-visible:ring-offset-0"
                  />
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting} className="font-mono">cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAccount}
              disabled={isDeleting || deleteAccountInput !== 'delete my account'}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-mono disabled:opacity-40"
            >
              {isDeleting ? 'deleting...' : 'delete account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
    </>
  );
}
