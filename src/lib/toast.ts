import { toast, type FeedbackSeverity } from "@/hooks/use-toast";
import { logger } from '@/lib/logger';

type ToastSeverity = FeedbackSeverity;

interface ShowToastOptions {
  title: string;
  description?: string;
  severity?: ToastSeverity;
  duration?: number;
  source?: EventTarget | Element | { current: Element | null } | null;
}

type ShowToastSource = Pick<ShowToastOptions, "duration" | "source">;

/**
 * Centralized inline feedback helper for local, CLI-style user-facing feedback.
 * The existing toast API now renders near the triggering source instead of as a global toaster.
 * Without a `severity`, the toast infers one from its text ("already…" reads as a warning,
 * anything else as success). Returns the handle, so a caller can dismiss or update it.
 */
export function showToast({
  title,
  description,
  severity,
  duration,
  source,
}: ShowToastOptions) {
  return toast({
    title,
    description,
    feedbackSeverity: severity,
    duration,
    source,
  });
}

/**
 * Show success toast
 */
export function showSuccess(title: string, description?: string, options: ShowToastSource = {}) {
  showToast({ title, description, severity: "success", ...options });
}

/**
 * Show error toast - use for operation failures
 */
export function showError(title: string, description?: string, options: ShowToastSource = {}) {
  showToast({ title, description, severity: "error", ...options });
}

/**
 * Show warning toast - use for non-blocking issues
 */
export function showWarning(title: string, description?: string, options: ShowToastSource = {}) {
  showToast({ title, description, severity: "warning", ...options });
}

/**
 * Handle and display Supabase/network errors with user-friendly messages
 * @param error - The error object from a catch block
 * @param context - What operation failed (e.g., "loading vault", "saving publication")
 * @param silent - If true, only log to console, don't show toast (for background operations)
 */
export function handleError(
  error: unknown,
  context: string,
  silent = false
): string {
  let message = "An unexpected error occurred";
  
  if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === "string") {
    message = error;
  } else if (error && typeof error === "object" && "message" in error) {
    message = String((error as { message: unknown }).message);
  }
  
  // Map common Supabase error codes to user-friendly messages
  const friendlyMessages: Record<string, string> = {
    "PGRST116": "The requested data was not found.",
    "PGRST301": "You don't have permission to access this resource.",
    "23505": "This item already exists.",
    "23503": "Cannot delete - this item is referenced elsewhere.",
    "JWT expired": "Your session has expired. Please sign in again.",
    "Failed to fetch": "Network error. Please check your connection.",
    "NetworkError": "Network error. Please check your connection.",
  };
  
  // Check if any known error code/message is in the error
  for (const [key, friendly] of Object.entries(friendlyMessages)) {
    if (message.includes(key)) {
      message = friendly;
      break;
    }
  }
  
  // Log to console for debugging
  logger.error(context, error);
  
  // Show toast unless silent
  if (!silent) {
    showError(`Error ${context}`, message);
  }
  
  return message;
}
