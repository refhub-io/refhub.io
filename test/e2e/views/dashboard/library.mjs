// The dashboard: your library and your vaults.
export default {
  tests: [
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
