// bibbi's chat page (#447). Needs the demo user's bibbi key set up; skips when it isn't.
const composer = `document.querySelector('[aria-label="message bibbi"]')`;
export default {
  tests: [
    { name: 'opens, offering a chat about each vault', run: async (t) => {
      await t.go('/bibbi/chat');
      await t.b.waitFor(`/start a chat about one of your vaults|set up bibbi|connect a model/i.test(document.body.innerText)`, { label: 'start screen or setup guide' });
      if (!(await t.b.evaluate(`/start a chat about one of your vaults/.test(document.body.innerText)`))) t.skip('bibbi is not set up for the demo user');
      await t.see('transformer architectures');
    } },
    { name: 'lists chats, each with rename and delete', run: async (t) => {
      await t.b.click(`document.querySelector('header button[aria-haspopup="dialog"]:not([aria-label])')`);
      await t.b.waitFor(`/chats • deleted 7 days/.test(document.body.innerText)`, { label: 'chat list' });
      const any = await t.b.evaluate(`!!document.querySelector('[aria-label^="rename chat "]')`);
      if (!any) t.skip('the demo user has no chats');
      t.expect(await t.b.evaluate(`!!document.querySelector('[aria-label^="delete chat "]')`), 'a delete button');
    } },
    { name: 'opens a chat with its messages', run: async (t) => {
      // chats go after 7 days: a demo database older than that has none to open
      if (!(await t.b.evaluate(`!!document.querySelector('[role=dialog] li a')`))) t.skip('the demo user has no chats');
      await t.b.click(`document.querySelector('[role=dialog] li a')`);
      await t.b.waitFor(`location.pathname.startsWith('/bibbi/chat/') && !!${composer}`, { label: 'chat opened' });
      await t.b.waitFor(`document.querySelectorAll('[id^="bibbi-msg-"], .prose').length > 0 || /ask bibbi something/.test(document.body.innerText)`, { label: 'messages or empty chat' });
    } },
  ],
};
