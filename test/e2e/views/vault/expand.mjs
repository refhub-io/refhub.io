// Cascading citation expansion (the header's expand): offered to the vault's owner, opens with cards on
// their way (skeletons) or already there. It doesn't wait for the outside providers.
export default {
  tests: [
    { name: 'the owner gets expand, and it opens with skeletons or cards', run: async (t) => {
      await t.go('/vault/0b90b774-4aef-423d-ae3c-c592c4b43904');
      await t.see('items');
      await t.b.waitFor(`!!document.querySelector('button[aria-label="expand"], button[title="expand"]') || [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'expand')`, { label: 'the expand_vault button' });
      await t.b.click(`document.querySelector('button[aria-label="expand"]') || [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'expand')`);
      await t.see('// expand_vault()');
      await t.b.waitFor(`!!document.querySelector('[data-testid="cascade-skeleton"], [data-testid^="cascade-card-"], [data-testid="source-references"]')`, { label: 'skeletons or cards' });
      await t.b.key('Escape');
    } },
    { name: 'a vault shared with you, not yours, has no expand', run: async (t) => {
      const response = await fetch(`${t.env.supabaseUrl}/rest/v1/vault_shares?select=vault_id&shared_with_user_id=eq.${t.session.user.id}&limit=1`, {
        headers: { apikey: t.env.anonKey, authorization: `Bearer ${t.session.access_token}` },
      });
      const rows = response.ok ? await response.json() : [];
      if (!rows[0]) t.skip('the demo user has no vault shared with them');
      await t.go(`/vault/${rows[0].vault_id}`);
      await t.see('items');
      t.expect(!(await t.b.evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'expand' || b.getAttribute('aria-label') === 'expand')`)), 'no expand_vault button');
    } },
  ],
};
