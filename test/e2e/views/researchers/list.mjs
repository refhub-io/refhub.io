export default { tests: [
  { name: 'lists researchers', run: async (t) => { await t.go('/users'); await t.see('Alex Chen'); } },
  { name: 'opens a profile', run: async (t) => {
    await t.go('/profile/alex_chen');
    await t.see('Alex Chen');
  } },
] };
