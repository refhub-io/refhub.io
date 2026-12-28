// The dashboard: your library and your vaults.
export default {
  tests: [
    // Signing in lands on "/", outside the app shell: it must send you to /dashboard, inside it. In
    // 3.21.0 it drew the Dashboard itself, which needs the shell, and the app crashed (#511).
    { name: '"/" signed in goes to the dashboard, with the sidebar', run: async (t) => {
      await t.go('/');
      await t.b.waitFor(`location.pathname === '/dashboard'`, { label: 'redirected to /dashboard' });
      await t.see('my_vaults');
      await t.b.waitFor(`!document.body.textContent.includes('useAppShell')`, { label: 'no shell error' });
    } },
    { name: 'shows your vaults in the sidebar', run: async (t) => {
      await t.go('/dashboard');
      await t.see('my_vaults');
      await t.see('transformer architectures');
    } },
    { name: 'lists papers', run: async (t) => {
      await t.b.waitFor(`document.querySelectorAll('h3').length > 3`, { label: 'paper cards' });
    } },
    // The help center (3.23.0): ? opens it on home, with bibbi and the search; a search finds the
    // faq answer, and choosing it opens it in the faq tab.
    { name: 'help center: ? opens home, a search opens the faq answer', run: async (t) => {
      await t.go('/dashboard');
      await t.see('my_vaults');
      await t.b.key('?');
      await t.b.waitFor(`!!document.querySelector('[role=dialog] img[src*="/assets/bibbi/curious"], [role=dialog] img[srcset*="curious"]')`, { label: 'bibbi on the home tab' });
      // the dialog's content loads on first open: wait for the box itself, then for it to take focus
      await t.b.waitFor(`!!document.querySelector('[role=dialog] input[aria-label="search help"]')`, { label: 'the search box' });
      // the dialog zooms in as it opens: a click while it's still scaled can land beside the box
      await t.b.waitFor(`document.querySelector('[role=dialog]')?.getAnimations().length === 0`, { label: 'the dialog settled' });
      await t.b.click(`document.querySelector('[role=dialog] input[aria-label="search help"]')`);
      await t.b.waitFor(`document.activeElement?.getAttribute('aria-label') === 'search help'`, { label: 'the search box focused' });
      await t.b.type('share a vault');
      await t.b.waitFor(`[...document.querySelectorAll('[role=dialog] [role=option]')].some((o) => o.textContent.includes('how do i share a vault?'))`, { label: 'the faq answer in the results' });
      await t.b.key('Enter');
      await t.b.waitFor(`document.querySelector('[role=dialog] button[aria-expanded="true"]')?.textContent.includes('how do i share a vault?')`, { label: 'the answer open in the faq tab' });
      await t.b.key('Escape');
    } },
  ],
};
