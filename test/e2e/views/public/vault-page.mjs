// A public vault, as a visitor sees it.
export default {
  auth: 'signed-out',
  tests: [
    { name: 'shows the vault and its papers', run: async (t) => {
      await t.go('/public/transformer-architectures');
      await t.see('transformer architectures');
      await t.b.waitFor(`document.querySelectorAll('h3').length > 3`, { label: 'paper cards' });
    } },
    { name: 'offers cite_collection and fork', run: async (t) => {
      await t.see('cite_collection');
      await t.see('fork');
    } },
  ],
};
