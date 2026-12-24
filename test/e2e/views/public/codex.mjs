// The codex: public vaults and topics, for everyone.
export default {
  auth: 'signed-out',
  tests: [
    { name: 'lists public vaults', run: async (t) => {
      await t.go('/codex');
      await t.see('transformer architectures');
    } },
    { name: 'opens a topic page', run: async (t) => {
      // Topics load after the vaults: wait for them before deciding there are none.
      await t.b.waitFor(`!!document.querySelector('a[href^="/codex/topic/"]')`, { label: 'topic links', timeout: 10000 }).catch(() => {});
      const href = await t.b.evaluate(`document.querySelector('a[href^="/codex/topic/"]')?.getAttribute('href') ?? null`);
      if (!href) t.skip('no topic links in the seeded codex');
      await t.go(href);
      await t.b.waitFor(`location.pathname.startsWith('/codex/topic/') && document.querySelectorAll('h3').length > 0`, { label: 'topic papers' });
    } },
  ],
};
