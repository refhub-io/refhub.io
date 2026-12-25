// A fork's sync from its original (#297): the button and the review.
export default {
  tests: [
    { name: 'a fork you own offers sync and opens the review', run: async (t) => {
      const response = await fetch(`${t.env.supabaseUrl}/rest/v1/vault_forks?select=forked_vault_id&forked_by=eq.${t.session.user.id}&original_vault_id=not.is.null&limit=1`, {
        headers: { apikey: t.env.anonKey, authorization: `Bearer ${t.session.access_token}` },
      });
      const [fork] = await response.json();
      if (!fork) t.skip('the demo user has no fork');
      await t.go(`/vault/${fork.forked_vault_id}`);
      await t.b.waitFor(`!!document.querySelector('[aria-label="sync from original"]')`, { label: 'the sync button' });
      await t.b.click(`document.querySelector('[aria-label="sync from original"]')`);
      await t.b.waitFor(`/apply \\d+ · reject \\d+|nothing new since your last sync/.test(document.body.innerText)`, { label: 'review or nothing new' });
      await t.b.key('Escape');
    } },
    { name: 'a vault that is not a fork has no sync button', run: async (t) => {
      await t.go('/vault/0b90b774-4aef-423d-ae3c-c592c4b43904');
      await t.see('items');
      t.expect(!(await t.b.evaluate(`!!document.querySelector('[aria-label="sync from original"]')`)), 'no sync button');
    } },
  ],
};
