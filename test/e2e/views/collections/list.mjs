export default { tests: [
  { name: 'loads smart collections', run: async (t) => { await t.go('/collections'); await t.b.waitFor(`/smart_collections|collections/i.test(document.body.innerText) && document.body.innerText.length > 200`, { label: 'collections page' }); } },
] };
