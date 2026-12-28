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
  ],
};
