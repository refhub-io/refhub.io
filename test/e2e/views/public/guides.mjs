// The guides (#493), as a visitor sees them.
export default {
  auth: 'signed-out',
  tests: [
    { name: 'lists the guides by category', run: async (t) => {
      await t.go('/guides');
      await t.see('move to refhub');
      await t.b.waitFor(`document.querySelectorAll('a[href^="/guides/"]').length >= 15`, { label: 'a card per guide' });
    } },
    { name: 'opens a guide with its screenshots', run: async (t) => {
      await t.go('/guides/first-vault');
      await t.see('your first vault');
      await t.b.waitFor(`[...document.images].some((i) => i.src.includes('/assets/guides/first-vault/') && i.complete && i.naturalWidth > 0)`, { label: 'a loaded screenshot' });
    } },
    { name: 'enlarges a screenshot when clicked', run: async (t) => {
      await t.b.click(`document.querySelector('button[aria-label^="enlarge screenshot"]')`);
      await t.b.waitFor(`!!document.querySelector('[role=dialog] img')`, { label: 'the enlarged screenshot' });
    } },
  ],
};
