// What the full sidebar and the folded one (SidebarRail) both draw from.
import type { ReactNode } from 'react';

/** One place in the sidebar's navigation, drawn as a row (open) or an icon (folded). */
export interface SidebarNavItem {
  to: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  onClick?: () => void;
  /** A count beside it (inbox items, unread activity). */
  badge?: number;
  /** Something after the label in the full sidebar (bibbi's "preview"). */
  extra?: ReactNode;
  onboardingTarget?: string;
}

export const badgeText = (count: number) => (count > 9 ? '9+' : String(count));
