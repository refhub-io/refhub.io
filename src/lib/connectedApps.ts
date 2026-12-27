// A connected app's key is labelled "<name> via <return host> (connected app)" by the API's OAuth
// server (refhub-io/.netlify#102); the web app shows the two parts.
/** "Claude via claude.ai (connected app)" → name and host. */
export function describeConnectedApp(label: string) {
  const bare = label.replace(/\s*\(connected app\)$/, '');
  const at = bare.lastIndexOf(' via ');
  return at === -1 ? { name: bare, host: null } : { name: bare.slice(0, at), host: bare.slice(at + 5) };
}
