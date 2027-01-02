/**
 * App changelog — add a new entry at the TOP of the array to trigger a "What's new" notification.
 * Increment `id` by 1 each time. The localStorage key stores the highest seen id.
 */

export type ChangelogTag = 'feature' | 'improvement' | 'fix';

export interface ChangelogFeature {
  tag: ChangelogTag;
  title: string;
  description: string;
  /** Optional in-app path to link this feature to (rendered by WhatsNewDialog). */
  href?: string;
  /** The link's text; "watch it" when left out. */
  linkLabel?: string;
}

export interface ChangelogEntry {
  /** Incrementing integer. Bump this to trigger the notification for all users. */
  id: number;
  date: string;
  title: string;
  features: ChangelogFeature[];
}

const changelog: ChangelogEntry[] = [
  {
    id: 43,
    date: '2027-01-02',
    title: 'the_library',
    features: [
      {
        tag: 'improvement',
        title: 'all_papers is now the_library',
        description:
          'same place in the sidebar, new name. switch between all papers, only yours, or only those shared with you; "mine" counts the same as your profile and the researchers tab.',
        href: '/dashboard',
        linkLabel: 'open the_library',
      },
    ],
  },
  {
    id: 42,
    date: '2026-12-29',
    title: 'a slimmer sidebar',
    features: [
      {
        tag: 'improvement',
        title: 'fold the sidebar to icons',
        description:
          'press [ (or the button beside the logo) and the sidebar glides down to a slim rail of icons, so your papers get the room. your vaults stay one click away as their colours, counts stay on inbox and activity, and every icon says its name on hover. press ] to glide it back open. it stays the way you left it.',
      },
    ],
  },
  {
    id: 41,
    date: '2026-12-29',
    title: 'expand a vault',
    features: [
      {
        tag: 'feature',
        title: 'cascading citation expansion',
        description:
          'in a vault you own, press expand (or tick papers and press expand_selected, or e): one list of the papers yours cite, the papers citing them and related papers, each saying how it was found and how related it is to yours. add the ones you want, with their citation links, then expand again from them for a second round.',
        href: '/guides/discover-papers',
        linkLabel: 'see the guide',
      },
    ],
  },
  {
    id: 40,
    date: '2026-12-27',
    title: 'refhub in claude and chatgpt',
    features: [
      {
        tag: 'feature',
        title: 'connect chat apps to your library',
        description:
          'add refhub as a connector in claude.ai or chatgpt, approve it here, and ask about your papers right in the chat: search, read pdfs, tag, arrange sections. you choose read only or read and write, and which vaults; it asks before anything permanent. disconnect any time from your api keys.',
        href: '/profile-edit?tab=api-keys',
        linkLabel: 'see connected apps',
      },
    ],
  },
  {
    id: 39,
    date: '2026-12-25',
    title: 'guides, step by step',
    features: [
      {
        tag: 'feature',
        title: 'fifteen guides with screenshots',
        description:
          'your first vault, the inbox, export and cite, smart collections, discovering papers, sharing, forking, curating the codex, bibbi, ai agents, and moving from zotero, mendeley, endnote, paperpile or jabref. click any screenshot to see it larger; they follow your light or dark theme.',
        href: '/guides',
        linkLabel: 'open the guides',
      },
    ],
  },
  {
    id: 38,
    date: '2026-12-25',
    title: 'a walkthrough of refhub',
    features: [
      {
        tag: 'feature',
        title: 'the whole tour in four minutes',
        description:
          'a narrated walkthrough of refhub, from capturing a paper to sharing a vault and asking bibbi. send it to anyone who asks what refhub does; it needs no account.',
        href: '/walkthrough',
      },
    ],
  },
  {
    id: 37,
    date: '2026-12-24',
    title: 'sync a fork from its original',
    features: [
      {
        tag: 'feature',
        title: 'keep a fork up to date, on your terms',
        description:
          "on a vault you forked, sync shows what the original changed since your last sync: edited fields, tags, new and removed papers, and links between papers. tick what you want and apply; nothing changes without your review, and only your fork is changed. a field you edited yourself is flagged and left unticked, and whatever you reject isn't asked again until the original changes it again.",
      },
    ],
  },
  {
    id: 36,
    date: '2026-12-23',
    title: 'bibbi reads your pdfs (preview)',
    features: [
      {
        tag: 'feature',
        title: 'bibbi reads the paper, not just the abstract',
        description:
          "ask about a paper's contribution, how it was built or evaluated, its future work or where it's applied. bibbi opens the pdf's outline and reads only the sections the question needs, citing the page. it uses your own google drive copy, or the paper's pdf link.",
        href: '/bibbi/chat',
        linkLabel: 'open bibbi',
      },
      {
        tag: 'feature',
        title: 'mention papers with @',
        description:
          'type @ in the chat to pick a paper (or several) by title or author. bibbi goes straight to those papers. without one, it narrows the papers down first, then reads their pdfs.',
      },
      {
        tag: 'feature',
        title: 'papers worth following up',
        description:
          'bibbi can list what a paper cites, say which ones are already in your vaults, and suggest the others for your inbox.',
      },
    ],
  },
  {
    id: 35,
    date: '2026-12-22',
    title: 'bibbi curates your vaults (preview)',
    features: [
      {
        tag: 'feature',
        title: 'curated sections, suggested by bibbi',
        description:
          "ask bibbi to lay out a vault's curated sections by its tags and themes, from scratch or by reworking the ones you made. it suggests the whole layout as one card: each section, its papers in order, what it renames and what it removes. nothing changes until you approve.",
        href: '/bibbi/chat',
        linkLabel: 'open bibbi',
      },
      {
        tag: 'feature',
        title: 'change who can see a vault',
        description:
          "ask bibbi to make a vault private, shared with specific people or public. it's always its own card, never part of approve all, and only for vaults you own.",
      },
    ],
  },
  {
    id: 34,
    date: '2026-12-22',
    title: 'bibbi can suggest changes (preview)',
    features: [
      {
        tag: 'feature',
        title: 'bibbi suggests, you approve',
        description:
          "bibbi can now suggest tags, links between papers, papers for your inbox, research notes, and stars or reading status (\"mark everything in this vault as read\"). each suggestion shows as a card in the chat, and nothing changes until you approve it, one at a time or with approve all.",
        href: '/bibbi/chat',
        linkLabel: 'open bibbi',
      },
      {
        tag: 'feature',
        title: "bibbi's research notes",
        description:
          "notes bibbi writes are added at the end of a paper's notes, under \"bibbi's research notes\". what you wrote stays exactly as it is.",
      },
    ],
  },
  {
    id: 33,
    date: '2026-12-22',
    title: 'bibbi on shared vaults (preview)',
    features: [
      {
        tag: 'feature',
        title: 'let your vault members use bibbi',
        description:
          "own a shared vault? switch on \"let members use bibbi\" in its settings, and the people you share it with can chat with bibbi about it. it's off until you turn it on, and what they ask goes to their own model provider under their own key.",
      },
      {
        tag: 'feature',
        title: 'ask bibbi about vaults shared with you',
        description:
          "when a vault's owner allows it, ask bibbi shows on that vault for you too, and it joins your vaults in the bibbi chat.",
        href: '/bibbi/chat',
        linkLabel: 'open bibbi',
      },
    ],
  },
  {
    id: 32,
    date: '2026-12-21',
    title: 'meet bibbi • your research octopus (preview)',
    features: [
      {
        tag: 'feature',
        title: 'chat with your vaults',
        description:
          "ask bibbi about the papers in your vaults: it searches them, reads what you've saved and answers with citations that link to the papers. it runs on your own openai, mistral, deepseek or gemini key, or any openai-compatible https endpoint, and shows its thinking when the model shares it. chats are kept for 7 days and can be exported.",
        href: '/bibbi/chat',
        linkLabel: 'open bibbi',
      },
      {
        tag: 'feature',
        title: 'bring your own model key',
        description:
          'add a language model key and choose a model and reasoning effort under api keys in your settings. keys are checked with the provider and stored encrypted. this is a preview: bibbi reads your own vaults and can\'t change anything yet.',
      },
    ],
  },
  {
    id: 31,
    date: '2026-12-20',
    title: 'tags • suggested for you, and easier to find',
    features: [
      {
        tag: 'feature',
        title: 'tags that fit the paper',
        description:
          "edit a paper in a vault and refhub suggests up to five of the vault's tags, each with the reason. click one to add it. nothing is added to the paper for you.",
      },
      {
        tag: 'improvement',
        title: 'search and collapse your tags',
        description:
          'search finds any part of a tag name and shows the tags above it. collapse a parent tag to hide the ones under it.',
      },
    ],
  },
  {
    id: 30,
    date: '2026-12-20',
    title: 'activity • see what changed in your shared vaults',
    features: [
      {
        tag: 'feature',
        title: 'know when papers come and go',
        description:
          'when someone adds papers to a vault you share, or removes them, you get a notification. a big import counts as one, not one per paper.',
        href: '/activity',
        linkLabel: 'open activity',
      },
      {
        tag: 'feature',
        title: 'a page for your notifications',
        description:
          'activity, in the sidebar, keeps paper changes, access requests, and shares in one place, apart from the papers waiting in your inbox.',
      },
    ],
  },
  {
    id: 29,
    date: '2026-12-18',
    title: 'refhub 3.0 • meet bibbi',
    features: [
      {
        tag: 'improvement',
        title: 'a new look for your library',
        description:
          'bibbi the octopus joins refhub. switch between night purple and warm cream with the theme button in the sidebar. your saved theme, vaults, and keyboard shortcuts are unchanged.',
        href: '/about',
        linkLabel: 'meet bibbi',
      },
      {
        tag: 'improvement',
        title: 'more room for papers on your phone',
        description:
          'search and filters stay in reach. tap view to sort papers, switch layouts, or pick fields. open the menu to reach your vaults, account, and feedback.',
      },
    ],
  },
  {
    id: 28,
    date: '2026-12-05',
    title: 'refhub 2.5: smoother all round',
    features: [
      {
        tag: 'improvement',
        title: 'faster, steadier, fewer surprises',
        description:
          'pages and dialogs do less work behind the scenes, and a long list of bugs is gone: saving, importing and organising papers now behave the same everywhere, and tell you clearly when something goes wrong.',
      },
    ],
  },
  {
    id: 27,
    date: '2026-11-29',
    title: 'refhub 2.4: faster, and in sync',
    features: [
      {
        tag: 'improvement',
        title: 'the codex, vaults and researchers load faster',
        description:
          'big vaults, the codex and the researchers directory now load only what they show, and paper counts are exact.',
        href: '/codex',
        linkLabel: 'open the codex',
      },
      {
        tag: 'feature',
        title: 'shared papers stay in sync',
        description:
          'edit a paper in a vault shared with you and the change reaches every copy of it, live. forks stay your own.',
      },
    ],
  },
  {
    id: 26,
    date: '2026-11-25',
    title: 'see refhub in action',
    features: [
      {
        tag: 'feature',
        title: 'a demo video on the landing page',
        description:
          'a short, narrated tour of vaults, notes, tags, citation graphs, the inbox, smart collections, and the codex — for whenever you want to show someone what refhub actually looks like.',
        href: '/about',
      },
    ],
  },
  {
    id: 25,
    date: '2026-09-14',
    title: 'refhub 2.0',
    features: [
      {
        tag: 'feature',
        title: 'organize • curate • share • cite',
        description:
          'refhub is officially 2.0. what started as a personal reference list is now a place to organize your papers, curate the ones worth sharing, put them in front of other researchers, and cite them without leaving the app — scroll down for everything that got us here.',
      },
    ],
  },
  {
    id: 24,
    date: '2026-09-11',
    title: 'paper inbox',
    features: [
      {
        tag: 'feature',
        title: 'capture now, file later',
        description:
          'found a paper but don\'t know which vault it belongs in yet? drop it in your inbox (doi, bibtex, or manual title) — refhub suggests a vault, tags, and flags likely duplicates against your existing library, so filing it is a couple clicks instead of a decision.',
      },
      {
        tag: 'feature',
        title: 'keyboard-driven triage',
        description:
          'switch between card and list view (press v), then triage entirely from the keyboard: j/k to move, a to accept, x to reject, m to merge into a detected duplicate, s to postpone.',
      },
    ],
  },
  {
    id: 23,
    date: '2026-09-03',
    title: 'curated vault sections',
    features: [
      {
        tag: 'feature',
        title: 'curate your public vault',
        description:
          'organize a public vault into named sections and feature your favorite papers with a short note, from the vault settings dialog. visitors see your curated picks first, with one click back to the full list.',
      },
    ],
  },
  {
    id: 22,
    date: '2026-09-01',
    title: 'archive vaults for good',
    features: [
      {
        tag: 'feature',
        title: 'archive a vault',
        description:
          'permanently freeze a vault as read-only from its settings dialog. content, tags, and sharing stay exactly as they are and stay visible per the vault\'s existing visibility — nothing more can be added, edited, or removed. this cannot be undone, but the vault can still be deleted outright.',
      },
    ],
  },
  {
    id: 21,
    date: '2026-08-30',
    title: 'codex discovery: topics, tags, and keyword search',
    features: [
      {
        tag: 'feature',
        title: 'codex discovery mode',
        description:
          'browse topics and tags directly from the codex with dedicated discovery pages at /codex/topic/:topicSlug. each topic shows related topics, curators, filterable results with facets and sort modes, and transparent matching across tag names, keywords, notes, and citations.',
      },
      {
        tag: 'feature',
        title: 'topic chip suggestions',
        description:
          'the codex search bar now suggests topic chips as you type, making it faster to jump straight to a topic discovery page.',
      },
    ],
  },
  {
    id: 20,
    date: '2026-08-29',
    title: 'smart collections',
    features: [
      {
        tag: 'feature',
        title: 'smart collections',
        description:
          'save a filter rule set as a named collection that stays current automatically, across every vault, no manual re-filing needed. find it in the sidebar under smart_collections.',
      },
      {
        tag: 'fix',
        title: 'vault filter, fixed',
        description:
          'filtering publications by vault in the filter builder now actually matches the selected vault instead of silently matching nothing.',
      },
    ],
  },
  {
    id: 19,
    date: '2026-08-29',
    title: 'drag papers straight into a vault',
    features: [
      {
        tag: 'feature',
        title: 'drag & drop into vaults',
        description:
          'drag a paper card or table row from any list onto a vault in the sidebar to add it there, without opening a dialog. only vaults you can edit accept the drop, and papers already in a vault are skipped automatically.',
      },
      {
        tag: 'feature',
        title: 'reorder your vaults',
        description:
          'drag the grip handle on your owned vaults in the sidebar to reorder them to your liking. the order is remembered per account on this device.',
      },
    ],
  },
  {
    id: 18,
    date: '2026-07-31',
    title: 'csv export, public landing page & vault health check',
    features: [
      {
        tag: 'feature',
        title: 'csv export',
        description:
          'export publications to csv format with all key metadata: title, authors, year, venue, doi, url, abstract, tags, and notes.',
      },
      {
        tag: 'feature',
        title: 'public landing page',
        description:
          'a new /about page explains what refhub is to signed-out visitors, with a clear path to sign in or explore the codex.',
      },
      {
        tag: 'feature',
        title: 'vault health check',
        description:
          'scan a vault for missing metadata and likely duplicates, then optionally enrich from semantic scholar and review every change before applying it.',
      },
    ],
  },
  {
    id: 17,
    date: '2026-07-20',
    title: 'track what you\'ve read',
    features: [
      {
        tag: 'feature',
        title: 'reading state & priority',
        description:
          'mark papers unread, skimmed, or read with a one-click control on every card and table row, and star the ones that matter most. filter and sort by either, independently per vault.',
      },
      {
        tag: 'fix',
        title: 'card-view sort direction',
        description:
          'sorting in card view now supports ascending and descending for every field, matching table view.',
      },
    ],
  },
  {
    id: 16,
    date: '2026-07-18',
    title: 'ai agent workflows guide',
    features: [
      {
        tag: 'feature',
        title: 'ai_workflows help tab',
        description:
          'the help center now walks you from zero to agent-operated refhub: api key setup, cli install, per-harness skill install, and worked use cases — importing literature with notes and tags, vault administration, literature discovery, and grounded paper drafting. copy_guide puts the whole guide on your clipboard for any agent session.',
      },
    ],
  },
  {
    id: 15,
    date: '2026-07-18',
    title: 'find duplicates, resolve them git-style',
    features: [
      {
        tag: 'feature',
        title: 'find_duplicates wizard',
        description:
          'scan all_papers with a tunable heuristic — weight title, authors, year, and venue similarity — then resolve each pair git-style: pick surviving fields and choose whose notes and tags win per vault.',
      },
      {
        tag: 'improvement',
        title: 'smarter import duplicate warnings',
        description:
          'importing now catches duplicates that differ only in accents, punctuation, or latex markup instead of requiring an exact title match.',
      },
     ],
  },
  {
    id: 14,
    date: '2026-07-17',
    title: 'latex math in notes',
    features: [
      {
        tag: 'feature',
        title: 'latex formulas in markdown notes',
        description:
          'write $inline$ or $$block$$ latex math in any note — formulas render beautifully via katex in editors, previews, and paper views.',
      },
    ],
  },
  {
    id: 13,
    date: '2026-07-17',
    title: 'help center: resources and restart tour',
    features: [
      {
        tag: 'feature',
        title: 'resources tab',
        description:
          'the help center now lists and links every refhub repository (cli, extensions, mcp server, and more) in a new resources tab.',
      },
      {
        tag: 'feature',
        title: 'restart the onboarding tour',
        description:
          'replay the interactive onboarding walkthrough anytime from the help center guide tab.',
      },
      {
        tag: 'fix',
        title: 'ctrl+s in fullscreen notes',
        description:
          'saving fullscreen notes with ctrl+s no longer triggers a false "unsaved changes" prompt when you exit right after.',
      },
    ],
  },
  {
    id: 12,
    date: '2026-07-15',
    title: 'faster, more resilient paper discovery',
    features: [
      {
        tag: 'improvement',
        title: 'smarter paper discovery',
        description:
          'related papers, references, citations, doi lookups, and topic search now try openalex first with automatic fallback to semantic scholar, and vault augmentation fetches recommendations in fewer, larger batched requests -- broader coverage, faster results, and steadier topic discovery for new vaults.',
      },
      {
        tag: 'fix',
        title: 'coordinated rate limiting',
        description:
          'semantic scholar requests now share one rate limit across the whole app instead of a per-session allowance, so discovery and paper sync see fewer unexpected slowdowns during heavy use.',
      },
    ],
  },
  {
    id: 11,
    date: '2026-06-19',
    title: 'semantic scholar queues and onboarding',
    features: [
      {
        tag: 'feature',
        title: 'guided onboarding',
        description:
          'new users now get a skippable onboarding stepper with highlighted app areas for vaults, papers, researchers, the codex, and sharing.',
      },
      {
        tag: 'feature',
        title: 'help center guide',
        description:
          'the ? menu now includes a scrollable guide tab alongside keyboard shortcuts, with concise explanations of core refhub workflows.',
      },
      {
        tag: 'improvement',
        title: 'semantic scholar queue polish',
        description:
          'semantic scholar augmentation now handles queued requests, rate limits, retry states, and completion feedback more clearly.',
      },
      {
        tag: 'fix',
        title: 'minor workflow fixes',
        description:
          'recent fixes improved collaborator lookup, new-vault redirects, edit-paper links, profile back navigation, and small onboarding details.',
      },
    ],
  },
  {
    id: 10,
    date: '2026-05-22',
    title: 'better vault sharing',
    features: [
      {
        tag: 'feature',
        title: 'branded qr codes',
        description:
          'vault share links now use custom refhub qr codes with a cleaner branded design and svg downloads.',
      },
      {
        tag: 'improvement',
        title: 'polished qr share dialog',
        description:
          'qr sharing now loads cleanly, avoids visual flicker, and fits better on mobile screens.',
      },
    ],
  },
  {
    id: 9,
    date: '2026-05-12',
    title: 'clearer all papers counts and vault context',
    features: [
      {
        tag: 'improvement',
        title: 'vault context in all papers',
        description:
          'the all_papers view now shows where each paper appears, including vault instance counts and aggregated tags.',
      },
      {
        tag: 'fix',
        title: 'consistent public paper counts',
        description:
          'public profile counts now match /all-papers by counting distinct publications instead of duplicate vault copies.',
      },
    ],
  },
  {
    id: 8,
    date: '2026-05-08',
    title: 'collaborate on public vaults',
    features: [
      {
        tag: 'feature',
        title: 'request editor access',
        description:
          'signed-in users can request editor access from public vault pages, and owners can review and approve requests in settings.',
      },
      {
        tag: 'improvement',
        title: 'public vault access requests',
        description:
          'access requests are now visible in public vault settings, with clearer pending-request indicators for vault owners.',
      },
      {
        tag: 'improvement',
        title: 'direct sharing for public vaults',
        description:
          'vault owners can grant or revoke editor access on public vaults directly from the sharing settings.',
      },
      {
        tag: 'fix',
        title: 'consistent vault settings access',
        description:
          'the vault settings gear now appears consistently across pages that render the sidebar.',
      },
    ],
  },
  {
    id: 7,
    date: '2026-05-08',
    title: 'smoother publication + vault saves',
    features: [
      {
        tag: 'fix',
        title: 'publication edits stay in place',
        description:
          'saving a publication no longer resets the form, so follow-up edits and metadata checks are less disruptive.',
      },
      {
        tag: 'improvement',
        title: 'faster vault settings saves',
        description:
          'vault settings now save in place with keyboard shortcut support and clearer button styling.',
      },
      {
        tag: 'improvement',
        title: 'cleaner collaboration discovery',
        description:
          'collaborator autocomplete is more reliable, and researcher discovery focuses on completed profiles.',
      },
      {
        tag: 'fix',
        title: 'correct version and extension links',
        description:
          'bug reports now include the live app version, and extension links point to the current browser store listing.',
      },
    ],
  },
  {
    id: 6,
    date: '2026-04-19',
    title: 'agentic reference management',
    features: [
      {
        tag: 'feature',
        title: 'refhub skill for claude code',
        description:
          'manage vaults from claude code by searching papers, adding references, and querying vault content directly.',
      },
      {
        tag: 'feature',
        title: 'refhub cli',
        description:
          'a command-line interface is now available for searching papers, managing vaults, and automating reference workflows.',
      },
    ],
  },
  {
    id: 5,
    date: '2026-04-08',
    title: 'drive pdf links + browser store installs',
    features: [
      {
        tag: 'feature',
        title: 'google drive pdf links',
        description:
          'pdfs saved by the extension now appear across vault cards, tables, and publication dialogs with quick-open actions.',
      },
      {
        tag: 'feature',
        title: 'browser extensions live',
        description:
          'the chrome and firefox extensions are now available from the official browser stores for saving papers from the page.',
      },
    ],
  },
  {
    id: 4,
    date: '2026-03-28',
    title: 'browser extensions are here',
    features: [
      {
        tag: 'feature',
        title: 'chrome and firefox extensions',
        description:
          'the refhub browser extensions are available from github releases, with browser store submissions underway.',
      },
    ],
  },
  {
    id: 3,
    date: '2026-03-27',
    title: 'codex is live + semantic scholar integration',
    features: [
      {
        tag: 'feature',
        title: 'codex launched',
        description:
          'the codex page now supports browsing public vaults with search, filters, graph previews, and keyboard navigation.',
      },
      {
        tag: 'feature',
        title: 'semantic scholar discovery',
        description:
          'related works, citation paths, and referenced-by graphs now use semantic scholar data for richer paper discovery.',
      },
      {
        tag: 'feature',
        title: 'vault forking and favorites',
        description:
          'public vaults can now be forked into your workspace and favorited for faster access from the dashboard.',
      },
      {
        tag: 'improvement',
        title: 'general ux polish',
        description:
          'auth, vault lists, reader mode, focus states, buttons, shortcuts, and notifications received small usability improvements.',
      },
    ],
  },
  {
    id: 2,
    date: '2026-03-23',
    title: 'researcher profiles + graph fixes + mobile polish',
    features: [
      {
        tag: 'feature',
        title: 'researcher profile pages',
        description:
          'researchers now have public profile pages with bio, stats, and a grid of their public vaults.',
      },
      {
        tag: 'fix',
        title: 'accurate researcher counts',
        description:
          'researcher directory vault and paper counts now display correctly for profiles beyond the current user.',
      },
      {
        tag: 'improvement',
        title: 'steadier relationship graph',
        description:
          'disconnected paper clusters now stay positioned instead of drifting around the graph canvas.',
      },
      {
        tag: 'improvement',
        title: 'organized keyboard shortcuts',
        description:
          'the keyboard help overlay now groups shortcuts by task, making paper and dialog actions easier to scan.',
      },
      {
        tag: 'improvement',
        title: 'mobile toolbar polish',
        description:
          'toolbar keyboard hints are hidden on narrow screens, reducing overflow on mobile.',
      },
    ],
  },
  {
    id: 1,
    date: '2026-03-22',
    title: 'vault augmentation + semantic scholar',
    features: [
      {
        tag: 'feature',
        title: 'semantic scholar vault augmentation',
        description:
          'select papers and discover related references, citations, and recommendations directly from semantic scholar.',
      },
      {
        tag: 'feature',
        title: 'automatic citation links',
        description:
          'adding papers from references or cited_by results now creates the matching citation relationship automatically.',
      },
      {
        tag: 'improvement',
        title: 'forward and backward search',
        description:
          'discovery now separates papers a work cites from papers that cite it, making citation trails easier to follow.',
      },
      {
        tag: 'improvement',
        title: 'abstract previews in discovery',
        description:
          'discovered papers now show abstracts, authors, and source links before you add them to a vault.',
      },
      {
        tag: 'improvement',
        title: 'keyboard shortcut for discovery',
        description:
          'press r with selected papers to open vault augmentation without leaving the keyboard.',
      },
    ],
  },
];

export default changelog;
