import { useRef } from 'react';

/**
 * The session token for a settings panel's requests, without reloading on every refresh: coming back
 * to the tab (and every hour) refreshes the token, but only signing in or out should reload what a
 * panel shows. Read `tokenRef.current` when making a request; depend on `hasToken` in effects.
 */
export function useSessionToken(accessToken: string | undefined) {
  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;
  return { tokenRef, hasToken: Boolean(accessToken) };
}
