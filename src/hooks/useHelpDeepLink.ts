import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useKeyboardContext } from '@/contexts/KeyboardContext';
import { isHelpTab } from '@/lib/helpTabs';

/**
 * Opens the help center from a link: `?help=<tab>` with an optional `#<section-id>`, on any page (to
 * point someone at an answer). The parameter and the hash are removed once used; an unknown tab opens
 * the home tab.
 */
export function useHelpDeepLink() {
  const location = useLocation();
  const navigate = useNavigate();
  const { openHelpOverlay } = useKeyboardContext();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has('help')) return;
    const tab = params.get('help');
    const section = location.hash.replace(/^#/, '') || undefined;
    openHelpOverlay(isHelpTab(tab) ? tab : 'home', isHelpTab(tab) ? section : undefined);
    params.delete('help');
    const rest = params.toString();
    navigate({ pathname: location.pathname, search: rest ? `?${rest}` : '', hash: '' }, { replace: true });
  }, [location.search, location.hash, location.pathname, navigate, openHelpOverlay]);
}
