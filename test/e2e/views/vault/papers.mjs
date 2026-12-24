// A vault you own: its papers, search, and a paper's details.
const VAULT = '/vault/0b90b774-4aef-423d-ae3c-c592c4b43904'; // transformer architectures (test/seed.sh)
const cards = `document.querySelectorAll('h3').length`;
export default {
  tests: [
    { name: 'lists the papers', run: async (t) => {
      await t.go(VAULT);
      await t.see('items');
      await t.b.waitFor(`${cards} > 3`, { label: 'paper cards' });
    } },
    { name: 'search narrows the list', run: async (t) => {
      const before = await t.b.evaluate(cards);
      await t.b.click(`document.querySelector('input[placeholder^="search_papers"]')`);
      await t.b.type('attention');
      await t.b.waitFor(`${cards} > 0 && ${cards} < ${before}`, { label: 'fewer cards after searching' });
    } },
    { name: 'opens a paper', run: async (t) => {
      await t.b.click(`document.querySelector('h3')`);
      await t.b.waitFor(`!!document.querySelector('[role=dialog]')`, { label: 'paper dialog' });
      await t.b.key('Escape');
    } },
  ],
};
