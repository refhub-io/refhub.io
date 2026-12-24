export default { tests: [
  { name: 'opens profile settings', run: async (t) => { await t.go('/profile-edit'); await t.b.waitFor(`!!document.querySelector('input')`, { label: 'profile fields' }); } },
  { name: 'shows the api keys tab', run: async (t) => { await t.go('/profile-edit?tab=api-keys'); await t.see('api'); } },
] };
