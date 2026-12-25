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
    { name: "the vault's app address goes to its public page (#494)", run: async (t) => {
      const response = await fetch(`${t.env.supabaseUrl}/rest/v1/vaults?select=id&public_slug=eq.transformer-architectures`, { headers: { apikey: t.env.anonKey } });
      const [vault] = await response.json();
      t.expect(Boolean(vault?.id), 'the public vault is readable signed out');
      await t.go(`/vault/${vault.id}`);
      await t.b.waitFor(`location.pathname === '/public/transformer-architectures'`, { label: 'redirect to /public/<slug>' });
      await t.see('transformer architectures');
    } },
  ],
};
