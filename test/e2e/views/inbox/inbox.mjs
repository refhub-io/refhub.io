export default { tests: [
  { name: 'loads', run: async (t) => { await t.go('/inbox'); await t.b.waitFor(`/inbox/i.test(document.body.innerText) && !/loading_inbox/.test(document.body.innerText)`, { label: 'inbox loaded' }); } },
] };
