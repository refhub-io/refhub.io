// Signing in, and what a signed-out visitor gets on members-only pages.
export default {
  auth: 'signed-out',
  tests: [
    { name: 'the sign-in page has an email field', run: async (t) => {
      await t.go('/auth');
      await t.b.waitFor(`!!document.querySelector('input[type=email]')`, { label: 'email field' });
    } },
    { name: 'bibbi asks a signed-out visitor to sign in', run: async (t) => {
      await t.go('/bibbi/chat');
      await t.see('// authentication_required');
    } },
    { name: 'the about page loads', run: async (t) => {
      await t.go('/about');
      await t.b.waitFor(`document.body.innerText.length > 200`, { label: 'about content' });
    } },
  ],
};
