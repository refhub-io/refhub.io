export default { tests: [
  { name: 'loads', run: async (t) => { await t.go('/activity'); await t.b.waitFor(`/activity/i.test(document.body.innerText) && !/loading_activity/.test(document.body.innerText)`, { label: 'activity loaded' }); } },
] };
