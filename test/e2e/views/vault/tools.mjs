// A vault's tools: export, tags, analytics.
const VAULT = '/vault/0b90b774-4aef-423d-ae3c-c592c4b43904';
const noDialog = `!document.querySelector('[role=dialog]')`;
// The exact accessible name first (short labels like "tags" turn up inside other buttons' text).
const button = (label) => `([...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === ${JSON.stringify(label)}) ?? [...document.querySelectorAll('button')].find((b) => b.textContent.trim().includes(${JSON.stringify(label)})))`;
export default {
  tests: [
    { name: 'exports bibtex', run: async (t) => {
      await t.go(VAULT);
      await t.see('items');
      await t.b.key('e', { ctrl: true }); // the export shortcut (KeyboardContext)
      await t.see('export_references');
      await t.b.click(button('copy'));
      const bib = await t.b.evaluate(`navigator.clipboard.readText().catch(() => '')`);
      t.expect(/@\w+\{[^,]+,/.test(bib), 'BibTeX entries on the clipboard');
      await t.b.key('Escape');
      await t.b.waitFor(noDialog, { label: 'export closed' });
    } },
    { name: 'opens tags (the tag manager)', run: async (t) => {
      await t.b.click(button('tags'));
      await t.b.waitFor(`!!document.querySelector('[role=dialog]')`, { label: 'tag manager' });
      await t.b.key('Escape');
      await t.b.waitFor(noDialog, { label: 'tag manager closed' });
    } },
    { name: 'opens analytics', run: async (t) => {
      await t.b.click(button('analytics'));
      await t.see('// vault_analytics');
      await t.b.key('Escape');
    } },
  ],
};
