# Changelog

All notable changes to `refhub.io` are documented in this file.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this
project uses [Semantic Versioning](https://semver.org/). History prior to
1.4.2 was not tracked in this file.

## [3.37.0] - 2027-01-02

### Added
- **Vault expansion links to each paper** (#569): a card's title opens the paper in a new tab (its doi, else its openalex or semantic scholar page), so it can be read before adding.
- **The public vault's header folds** (#563): a fold button above the title and description keeps them out of the way, gliding shut and open, and the page remembers the choice.
- **Merging duplicates lets you pick which stored pdf stays** (#558): when both sides have one, choose it, with a link to open and compare each (the kept side's by default). When only the merged-away side has one, it carries over, and the dialog says so. Links that differ (pdf link, url) can be opened beside their choice too. `merge_vault_copies` and `merge_duplicate_papers` take the pick (`take_drop_pdf`, `take_loser_pdf`); without it they keep the kept side's, as before. The other file stays in your drive.
- **The own-key tip for semantic scholar** (#559): the vault health check (while filling in details) and the relationship scan suggest adding your own semantic scholar key when they are slowed by the shared one, like the openalex tip in vault expansion. Each tip is dismissed on its own.

### Changed
- **A merge in find duplicates updates the vault in place** (#558): the merged-away copy goes and the kept one takes its fields on screen, tags and relations follow, and only the counts refresh. It used to load the whole vault again (every paper and relation), which was slow on large vaults.
- **Find duplicates says less** (#558): short headings and labels, and rows empty on both cards are left out.
- **Find duplicates labels the two papers A and B throughout** (#558): the review list, the cards, every field choice and the pdf choice. Green marks what's kept or accepted, orange what's merged away, and the tints swap when you keep the other paper. Sizes follow one scale (titles 14px, text 12px, badges and links 11px), and the options have the same soft corners as the cards. The choices scroll with the dialog, and the merge buttons stay pinned at the bottom on every screen size.
- **The google drive storage panel shows its shape while loading** (#575): the card's title, description and skeletons the size of what loads, in place of a lone spinner.

### Fixed
- **Vault expansion's list holds still** (#569): adding a paper (or a collaborator adding one) no longer reorders the cards or puts an "n of m selected" row above them, and a paper both sources find keeps openalex's relatedness, so best match sorts by it.
- **After a merge, the kept copy shows the pdf the merge ended with right away** (#558), even when the merged-away copy's pdf wasn't loaded.
- **Vault expansion says when the search failed** (#569): when every source fails it no longer says "nothing found"; it says the services didn't answer (or that today's shared openalex budget is used up) and offers one retry.
- **Find duplicates fits on phones** (#558): the lists flow in the dialog's one scroll and the merge buttons stay at the bottom of the screen.
- **Back to top shows on phones in the workspace** (#560), above the safe area.
- **Dialogs on phones have no border** (#561): full-screen dialogs and alerts drop the frame that showed as a line around the screen.
- **The view settings' fields list fits the screen** (#563): on short screens it scrolls inside the popover instead of running off the edge.
- **The copyright year follows the calendar** (#574): the sidebar said © 2026; it and the footer now show the current year.

## [3.36.1] - 2027-01-02

### Changed
- **meet-bibbi's picture is bibbi doing a lab experiment**, on the pink tile like every other bibbi, filling the hero's frame (a new `fill` size: square, the frame's width), with the tilted outline following the tile. It matches the page's "preview" and was picked over the light bulb from an a/b render.

### Removed
- **The old `idea.webp` and `thinking.webp` pictures** and their responsive copies: nothing uses them since the bibbi reactions replaced them. The image component's test uses the remaining pictures instead.

## [3.36.0] - 2027-01-02

### Added
- **bibbi on the guides, support and faq:** reviewing a paper beside the guides heading, hugging a heart beside support's (the privacy and terms pages stay plain), thinking above the help center's faq. On phones bibbi sits above the heading, never in front of a `//`.

### Fixed
- **Onboarding's note no longer hides under its dialog:** on wide screens (1024 px and up) the dialog moves away from what it points at, gliding to the right when the highlight is on the left and to the left when it's on the right, and the note beside the highlight keeps clear of the dialog (right of the target, else left, below or above). It used to sit half under the centred dialog on screens narrower than about 1500 px.

## [3.35.0] - 2027-01-02

### Added
- **bibbi on the error screen:** melting when something breaks, a lightbulb when a new version is out, on the pink tile (the old thinking and idea pictures). Still a plain image of the static files, since the screen can show because code failed to load; the tile's style is shared with `BibbiReaction` (`BIBBI_TILE`). In a panel it's 96px, never smaller.
- **bibbi on the vault access screens:** connection-error when access couldn't be checked, coffee-and-checklist while a request waits, the keypad on a protected vault's request screen, the warning sign when access is denied (in place of the icon tiles).
- **Signing up shows bibbi at the keypad:** on the sign-in page, switching to create account crossfades the laptop into bibbi at the keypad in the same spot (a new `hero` size, 320px), and back. Nothing moves.
- **bibbi on the account pages:** waving above the confirm-email next steps, the keypad above reset password.
- **Onboarding and What's New open with a splash:** bibbi waving above `welcome_to_refhub()`, celebrating above `// whats_new`, centred (onboarding's small sparkles icon is gone).

## [3.34.0] - 2027-01-02

### Added
- **bibbi in dialogs, as a splash:** a 128px bibbi, centred above a centred title, when deleting papers (all_papers) or removing them from a vault (delete-confirmation), deleting a vault (delete-confirmation) and deleting the account (tearful); at the top of export (import-export; the `// export_references` title stays plain).
- **bibbi in the health check and duplicates:** a microscope while the health check scans, approval for a healthy vault, for no metadata changes and for no duplicates found, import-complete once changes are applied.
- **bibbi on more empty screens:** searching for a smart collection whose rules match nothing, a codex search, a help search and a missing guide, and when expand finds nothing; bibbi with the empty box for a codex topic with no papers and an empty codex; smiling for a researcher with no public vaults and for no connected apps (it was the old round bibbi).

### Changed
- **The help center's greeting:** bibbi waves above `// how_can_we_help()`, centred, on the same tile as everywhere else (it was the old picture, in front of the heading). While a search shows its results, it folds away (height and opacity glide over 300 ms, the search box following) and unfolds when the search is cleared, so a search that finds nothing shows one bibbi, the searching one, not two. The cards and popular answers fade back in.
- **bibbi arrives gently:** every reaction fades and scales in as it appears, and its picture sharpens from a blur as it loads. Reduced motion turns both off.
- **bibbi is never small:** the smallest reaction is 96px (`md`), so the inbox's "no matching papers" bibbi grows from 64px. The sizes live in `bibbiReactions.ts` with the moods.

## [3.33.0] - 2027-01-02

### Added
- **bibbi reacts on empty screens:** a new `BibbiReaction` component draws bibbi, from the new set of reactions with transparent backgrounds, on one soft pink tile with rounded corners, the same in both themes. The moods live in one list (`bibbiReactions.ts`) and go through the image build, so each holds its space and loads small.
  - an empty vault: bibbi with the empty box; a search or filter that finds nothing (vault, collections, researchers, inbox): bibbi searching
  - no smart collections yet: bibbi with a lightbulb; no researchers yet: bibbi smiling
  - the activity page with nothing yet: bibbi asleep (the dropdown stays plain)
  - an empty inbox, once it has loaded: bibbi delighted, with `// all_filed` (it used to show an empty list)
  - bibbi with no chat open: waving; an empty or vanished chat: thinking; setting up bibbi: at the laptop
- **404:** the 0 is bibbi lost in space.

## [3.32.0] - 2026-12-29

### Changed
- **`[` folds the sidebar and `]` unfolds it,** each only one way, so a key never does the opposite of what you meant. The rail's button says `]`, the fold button `[`.
- **The sidebar glides** both ways, with the page following on the same timing: folding, the full sidebar fades as it narrows and the icons come in once it settles; unfolding, the full sidebar is revealed as it widens, without its text rewrapping. Reduced motion switches at once.
- **What's New** introduces the folding sidebar.

### Fixed
- **What's New for cascading expansion** named the old buttons (`expand_vault`, `expand_from_selected`); it says `expand`, `expand_selected` and `e` now.

## [3.31.0] - 2026-12-29

### Added
- **Fold the sidebar to icons** (desktop): the button beside the logo, or `[`, folds it to a narrow rail and gives the page the room. Each place keeps its icon and its count (inbox, activity), vaults show as their colour (they open with a click and still take dropped papers), and the bottom keeps you, the theme, shortcuts, `whats_new()` and `sign_out()`. Every icon says its name on hover and to screen readers. The choice is remembered per person and read before the page draws, so nothing jumps on load. Phones keep the full menu. `[` is in the help overlay.

### Changed
- The sidebar's navigation links come from one list that both the full and the folded sidebar draw from.

## [3.30.0] - 2026-12-29

### Added
- **A relatedness slider in the expand view:** "relatedness ≥ 0.40" hides cards scoring below the threshold (unscored ones too, once it's above 0) and says how many show ("212 of 366 shown"). It starts at 0.
- **`e` expands the vault**, listed in the help overlay and on the header button.

### Changed
- **One expand button instead of two:** the header's `expand` becomes `expand_selected (N)` when papers are ticked and starts from them; with nothing ticked, from the whole vault. The selection bar's `expand_from_selected` button and the `r` shortcut are gone: `e` follows the same rule.
- **Shorter button labels across the app:** in a vault, `analytics`, `settings`, `duplicates`, `tags`, `expand` / `expand_selected (N)`, `+ paper` and `fields` (was `properties`; phones already said fields); elsewhere `back`, `create`, `new`, `save`, `archive`, `all_read`, `all_activity`, `tune`, `all_left` / `all_right`, `threshold`, `enrich`, `recheck`, `all` / `none`, `rescan`, `sort`, `update`, `exit`, `copy`, `copy_to`, `reset`, `tour`, `rules`, `link`, `open`, `shared` and `first paper`, `topic_search`. Labels where the full words prevent a mistake stay (`delete_vault`, `delete_account`, `not_a_dupe`). Help, FAQ and guide text follow.
- **The tip to add your own OpenAlex key** shows from the first expansion for people without one (it waited for the third), still with `don't show again`.

### Fixed
- **Sliders are announced with their label:** the shared slider put `aria-label` on its root, but screen readers read the thumb; the duplicate finder's weight sliders had no name.

## [3.29.0] - 2026-12-29

### Added
- **Check a paper in the inbox before filing it** (#551).
  - **Its DOI:** each item links its DOI on doi.org (from the item's DOI, or what a DOI capture kept), in a new tab, through the same check as every outside link.
  - **Its abstract:** two lines, with **show abstract** / **hide** for the rest, and `e` on the focused item. In the list, an opened item shows its abstract in a row of its own beneath it.
  - **Fetched when missing:** an item with a DOI but no abstract offers **fetch abstract** (opening it fetches too). refhub looks the DOI up and keeps the abstract in the item. It says `// no abstract found` when no provider has one, and offers **try again** when the lookup fails. Together with the API filling abstracts CrossRef lacks (refhub-io/.netlify#162), about 17 of 20 papers get one.
  - Help guide and the inbox guide's captions mention it.
## [3.28.0] - 2026-12-29

### Added
- **Cascading citation expansion replaces vault augmentation** (#549). One view expands a vault you own from its papers, round by round, instead of the multi-step augment dialog.
  - **Where:** `expand_vault` in the vault header, `expand_from_selected` with papers ticked (the `r` shortcut), a topic search in an empty vault. Smart collections expand into a vault you own. Owners only (forks you own included).
  - **Round 1** runs on open from the selection, else the vault: up to 50 papers, the providers' limit (`// max 50 per round (provider limits). expand again from your picks for more.`). The dialog says "N of M selected · change" when it uses fewer than the vault holds. **Round 2** runs on request from the papers added in round 1, in its own tab.
  - **One list per round** from three sources fetched in parallel from OpenAlex (the API's `POST /vaults/:vaultId/expand`, refhub-io/.netlify#161): references, citing (the most cited and the newest) and similar (related works). Cards arrive as each answers, with skeletons until then. Each card says how it was found (`cites`, `cited by`, `similar`), and a round-2 card names the round-1 paper that led to it (press it to jump back).
  - **One score, relatedness,** on every card as it arrives: from OpenAlex, the average of shared topics and shared references with your papers (the API computes it). Measured against Semantic Scholar's embeddings on two vaults: every card scored (embeddings reached 68–75%) and nothing off-topic at the top. Cards come most related first; the word (TF-IDF) match only breaks ties. Expansion makes no Semantic Scholar calls.
  - **Papers already in the vault** are marked `in vault`, can't be added and come last. A paper that **looks like yours** (its title holds nearly all of one of your papers' title words: a garbled record or another version) says so and comes after the new ones, still addable. Adding a paper saves its citation links to the papers that led to it, in one database call (`add_vault_paper_with_citations`).
  - **Phones:** full screen; filter chips scroll and the sort is an icon.
  - **Your own key, suggested in time:** people without their own OpenAlex key see a quiet tip from their third expansion (or as soon as the shared limits bite), linking **account settings → api_keys**, with `don't show again`. Never for people with a key.
- **The "discover papers" guide** walks through expanding a vault, with new screenshots; the help guide and FAQ describe it.

### Changed
- **The list starts closer under the keyboard hints** (12 px instead of 32 px above it on large screens).

### Fixed
- **The codex topic page's sort label hides on small screens again:** `SelectTrigger` line-clamps its direct child spans, which overrode `hidden`. The label sits one span deeper.
- **The shared provider limits' first call no longer races:** `take_openalex_budget()` and `take_semantic_scholar_rate_limit()` make their row before locking it. Two first calls at once used to collide on the primary key (23505), which read as "budget exhausted". It only happened on a database with no budget row yet.
- **Adding a found paper from a smart collection creates its library record too:** the old add wrote only the vault copy. It now uses the same database function as a vault page.

### Security
- **The provider limit functions and their tables are the service role's alone.** `take_openalex_budget()` and `take_semantic_scholar_rate_limit()` were callable by `anon` and `authenticated` through `/rpc`, so anyone could drain the shared OpenAlex budget or the Semantic Scholar limiter without signing in. The API calls them with the service role only.

### Changed
- **Calls on the shared Semantic Scholar key are paced, not counted:** new `take_semantic_scholar_slot()` books the next free slot (one about every second, shared by every API instance) instead of a 60-a-minute window that let bursts through. The API (refhub-io/.netlify#161) uses it once this migration is in, and the old limiter until then.

### Removed
- `VaultAugmentDialog` and the client code only it used: `getRecommendations` and its batch constants, `lookupPaperByTitle`, `lib/chunk.ts`, `findMatchingPublication` and `isAlreadyInVault`.
- `src/components/ui/avatar.tsx` (imported nowhere) and `@radix-ui/react-avatar`.

## [3.27.1] - 2026-12-28

### Fixed
- **The help center's ai workflows page gives the CLI's Node version as it is now:** `@refhub/cli` 4.0 needs Node 22.12 or newer, and `npm install -g @refhub/cli@3` covers Node 18 and 20. It said "node ≥ 18".

## [3.27.0] - 2026-12-28

### Added
- **`d` opens find_duplicates** (#543), like `a` for vault analytics and `t` for manage tags. It works in all_papers, and in a vault for owners and editors. It's shown on the button and in the help center. `Ctrl+D` stays "deselect all".

### Fixed
- **Hovering the analytics graph highlights the paper under the pointer, on large vaults too** (#514).
  - **Finding the hovered paper was already correct.** Measured paper by paper in Chrome and Firefox, at the initial fit and after zooming and panning, on a vault of 803 papers.
  - **The highlight lagged behind the pointer:** every redraw also painted all the relations onto the graph library's hidden hover canvas, thousands of lines that do nothing because relations can't be hovered. On large vaults the frame that shows the highlight was slow, so the highlight trailed the pointer and landed on papers it had already passed.
  - **Relations no longer take a hover area.** In headless Firefox on a 500-paper, 3,491-relation vault, the slowest frames went from 73–87 ms to 34–35 ms.
- **A hovered paper's labels no longer pile up.**
  - The hovered paper's label always shows.
  - Its neighbours' labels (best connected first) and the relation types follow, each left out where it would overlap one already placed.
  - The library's tooltip at the pointer, which repeated the label and covered a neighbour's, is off.

## [3.26.3] - 2026-12-28

### Changed
- **Dependencies:** `recharts` 2.15 → 3.11 (Dependabot #531). It draws the papers-per-year timeline in vault analytics, its only use.
  - **The chart is the same:** the same bars and axes, in both themes.
  - **One small visible change:** in light mode the dotted gridlines now fall on every axis value (0, 2, 4, 6, 8), where they were only at 0, 4 and 8. In dark mode they don't show, as before.

## [3.26.2] - 2026-12-28

### Changed
- **Dependencies: 36 minor and patch updates** (Dependabot #529), among them:
  - `@supabase/supabase-js` 2.121, `@tanstack/react-query` 5.108, the Radix UI packages and `react-router-dom` 7.18.8;
  - `katex` 0.19, `highlight.js` 11.13 and `sharp` 0.35;
  - the `supabase` CLI 3.8.
- **The generated database types are unchanged** under the 3.8 CLI.

### Fixed
- **Paper imports and vault creation or editing send only the table's columns.** supabase-js 2.121's types now reject properties a table doesn't have, and these writes passed whole app objects, which can carry fields the table lacks (a vault copy's fields, a vault's `forked_from_id`). PostgREST refuses unknown columns.
  - `publicationInsert` and `vaultWrite` (`src/lib/tableRows.ts`) pick the columns.
  - Their column lists are checked against the generated schema when the code compiles, so a new column fails the build until it's listed.
- **Creating a vault without a name** now gives a clear error, instead of sending a row with no name.

## [3.26.1] - 2026-12-28

### Fixed
- **The vault header no longer clips between 1024px and 1800px wide.** With the sidebar in view, the full labelled buttons (vault_analytics, vault_settings, manage_tags, find_duplicates) squeezed the vault's name, down to nothing at 1024–1100px, and cut add_paper off at the edge.
  - **1024–1800px:** the four buttons are icons, each with a tooltip giving its name and shortcut.
  - **1800px and wider:** they show their full labels.
  - **Below 1024px:** they're in the ⋮ menu, as before.
  - **Checked** for a vault you own and one you edit, at widths from 900 to 1920px.

## [3.26.0] - 2026-12-28

### Added
- **Help search marks what matched** in each result's title and snippet: the typed start of a word ("vau" in "vault"), or the whole word when it matched by its stem ("share" for "sharing"). It looks like a highlighter: purple in light mode, light orchid with dark text in dark mode.

### Changed
- **The help center's contents column is grouped:** each section heads a group, its subsections indented under a guide line, with space between groups.
- **On phones, "jump to" uses the app's own menu** instead of the browser's default dropdown. It's the width of its button, with subsections indented and long titles wrapping.
- **Vault analytics fills the screen on phones,** like the other full views.
- **Code blocks use brand colours that read in both themes:**
  - placeholders and variables (`<id>`, `$VARS`) were the error red, and are now pink;
  - strings were green, and are now blue;
  - commands are full-strength bold instead of faded;
  - a test pins every code colour at 4.5:1 or more on the code background, in light and dark.

### Fixed
- **The contents highlight reaches the last sections.** It only moved when a heading crossed the top 30% of the window, which the last sections never reach. The current section is now the last heading above the top quarter, or the last section once you're at the end.
- **Inline code no longer shows literal backticks** around its box (added by the typography styles).
- **e2e: the help center check waits for the dialog to finish zooming in before clicking the search box.** A click while it was still scaled could land beside the box and move focus away.

## [3.25.0] - 2026-12-28

### Added
- **find_duplicates in a vault** (owner and editors). Two copies of a paper in the vault merge into one there:
  - **details:** you pick which copy to keep, and the details where they differ;
  - **combined:** notes, tags and links of both stay. Notes are joined, the kept copy's first; a link between the two goes;
  - **star and reading state:** starred if either was, and the furthest reading state wins;
  - **section, featuring and stored pdf:** the kept copy's, or the other's if it has none.
- **"also merge in all_papers"**, a checkbox off by default, also merges the two library papers behind the copies in the same step, so every other vault holding either shows the kept one. It's available only when both copies come from two different papers in your own library, and says why when it isn't.
- **`merge_vault_copies()`** does it all in one transaction (engineering rule 2). It runs as the caller, so row-level security decides who may. SQL tests cover access (viewer, stranger), each rule, and the library option, including a failure rolling the vault merge back.

### Changed
- **all_papers' duplicate scan says how many papers it compares** ("1,140 of your papers"). It also explains that copies in vaults (shared with you, or with no paper in your library) aren't scanned there, and are merged by running find_duplicates in their vault. That's why its count differs from the dashboard's distinct papers.
- **Choosing which paper to keep shows both in detail,** in all_papers and in a vault. Two cards replace the title-only buttons:
  - each shows authors, year, venue, doi, when it was added, and what it carries (tags, notes, pdf, star, reading state);
  - in all_papers, also how many vaults it's in;
  - lines that differ are marked;
  - the chosen card is the one kept, and the field picks below reconcile the details that differ.
- **The merge step looks the same in both modes:** what the merge changes is shown in the same place, and the field list takes only the height it needs, without an empty gap.

### Fixed
- **The help center lists reading states as unread, skimmed and read** (it said "reading").

## [3.24.0] - 2026-12-28

### Added
- **Vault shortcuts:** `a` opens vault analytics and `t` opens manage tags. They're listed in the help center's shortcuts and shown on their buttons, and do nothing where there's nothing to open.

### Changed
- **Vault analytics and find duplicates open at once, with a loader,** instead of after the whole vault or library has loaded, which on a large vault felt like a broken button. The loading dialog has the real one's frame, so nothing moves when it's replaced (`LoadingDialog`).
- **all_papers no longer offers vault analytics** (it's a vault's tool, and it loaded the whole library).
- **A bigger qr code:** up to 400 px on desktop, and the full width on phones.
- **Dialogs look the same as the rest of the app:**
  - vault settings' tab strip (it used its own dark gray), the bibbi samples on /meet-bibbi and account settings now use the shared tabs style;
  - outline buttons have no fill of their own. They filled with the page colour, which showed as a block on a dialog, such as vault settings' cancel;
  - vault settings opens with the cursor in the name field, so the tab panel's focus ring no longer boxes the whole form;
  - a test guards the tab strips and the outline style.

### Fixed
- **The arrow keys move through the table again after Ctrl+K and Escape.** Leaving the search box handed the keys to the card list, so in table view the arrows did nothing (`j`/`k` kept working).
- **The add dialog's doi, bibtex and manual tabs keep their scrollbar off the inputs.**

## [3.23.2] - 2026-12-28

### Changed
- **One header and one footer on every public page:** /about, /walkthrough, /meet-bibbi, /guides and each guide, /support, /privacy, /tos and /auth. They used four kinds of header and two kinds of footer, and /meet-bibbi and /auth had no footer.
  - **Header:** about, guides, walkthrough, the codex (the current page marked), then the help center (`?`), theme and sign in (signed in: dashboard, which now goes straight to `/dashboard`). On phones, the links fold into a menu and the controls are icons.
  - **Footer:** help center, support, privacy, terms and the copyright. On phones, the links are icons, with their names kept for screen readers and on hover, and they leave room for the floating buttons.
  - **Same place on every page:** both sit at one width, so they don't move between pages, and the bug button no longer covers the walkthrough's footer.
  - The links live in one place (`src/config/siteNav.ts`). A test checks that every public page uses the shared header and footer and draws no other.
- The e2e help center step waits for the dialog's content to load before typing. It had failed once while the content was still loading.
## [3.23.1] - 2026-12-28

### Changed
- **The help center's content is up to date:**
  - **The guide** covers every current feature, including bibbi, reading states and stars, forks and sync, vault analytics, notifications, chat apps and agents, and the update button.
  - **The faq** has 33 answers in 7 topics: getting started, papers, vaults and sharing, discovery and the inbox, bibbi, apps and integrations, privacy and your data. New answers include who sees notes and reading states (a vault's members, not public visitors), what bibbi sends to your model provider, and how to delete your account.
  - **ai workflows** opens with "which one when": bibbi, a chat app or a coding agent.
- **"step-by-step guide →" links** now cover bibbi, smart collections, forks and chat apps too. A test checks that every link points at a section and a guide that exist.
- **/guides and /support point to the rest of the help:** the faq, guide, shortcuts and ai workflows (opening the help center right there), the step-by-step guides, the walkthrough and support. The help center works signed out too.

### Fixed
- **Help center titles keep their underscores** (`all_papers`, `update_available`). They were stripped as if they were emphasis, so those sections' links missed their headings.
- **Opening a help section no longer shifts the dialog sideways** when the page has a wide code block. Only the section's own scroll area moves, and the tab can't grow wider than the dialog.

## [3.23.0] - 2026-12-28

### Added
- **A help center with a home, search and navigation.** The `?` dialog is wider on desktop and full screen on phones.
  - **Home:** bibbi (curious) asks `// how_can_we_help()` above the search box. Below are six places to go (guides, faq, guide, shortcuts, ai agents, support), popular answers, and the version with what's new and the changelog. `?` opens here.
  - **Search** across the shortcuts, guide, faq, ai workflows and step-by-step guides, in the browser. Every word must match, word forms included ("share" finds "sharing"). Title matches come first. Arrow keys and Enter choose a result, which opens it in its tab. Escape clears the search, then closes the dialog. With no results, it points to the faq and support.
  - **Contents** for the guide and ai workflows tabs: a column on desktop and "jump to" on phones, following the section being read.
  - **An faq tab** (`src/content/faq.md`): questions grouped by topic, each opening in place.
  - **A guides tab:** the step-by-step guides by category. Guide sections with a matching guide get a "step-by-step guide →" link.
  - **Deep links:** `?help=<tab>#<section>` on any address opens the help center there, for pointing someone at an answer.

### Changed
- **The help center no longer loads with every page.** The `?` shortcut, deep links and the help button stay in the startup code; the content loads on first open and is fetched in the background once the page settles. The startup entry is 17.9 kB smaller compressed (72.4 → 54.5 kB).
- **It sits inside the router and what's new,** so its links open pages in the app, without reloading, and it can open what's new.
- **The faq moved out of the guide** into its own tab, with its questions unchanged. The content update follows separately.

## [3.22.0] - 2026-12-28

### Added
- **An open tab learns that refhub was updated.** Each production build writes `version.json` (`build/versionFile.ts`). The tab asks for it when it comes back into view and every 30 minutes, skipping the cache, and compares it with its own version (`src/lib/versionCheck.ts`).
  - When a newer build is deployed, the version pill at the bottom right becomes **update_available · reload**, and so does the "report_bug" row in the phone menu. The hover text names the new version.
  - On phones, where the bug button stays hidden so it doesn't cover cards, a taller **update** pill (the icon and one word) shows on its own until the reload.
  - It never reloads on its own, so nothing half-typed is lost. A failed check does nothing.
  - Why it's needed: a tab left open kept running the old code, because the background prefetch loads every page's code and the only other sign of a new build was a code file that had disappeared (`chunkReload.ts`). Production builds only; the dev server writes no `version.json`.
## [3.21.3] - 2026-12-28

### Changed
- **bibbi on the error screen** (#527): bibbi thinking above "something went wrong", and bibbi with an idea above "a new version is available". It's 144 px on the full screen and 64 px inside a panel. It's a plain image of the static file (the screen can show because code failed to load), with its size reserved so nothing moves when it arrives.

## [3.21.2] - 2026-12-28

### Security
- **A content security policy** (from the security audit). The production build's `index.html` carries it as a meta tag, since GitHub Pages can't send headers (`build/contentSecurityPolicy.ts`, added by a build-only Vite plugin). It limits what the page may load and where it may send data:
  - **Scripts:** only refhub's own code, index.html's two inline scripts (allowed by their exact hash) and GoatCounter. No `eval`, no other inline scripts.
  - **Requests:** only Supabase and its realtime socket, the API (both from the build's environment, so local builds allow the local ones), the QR generator, Google Drive uploads (they go from the browser straight to Google) and GoatCounter.
  - **Also:** no frames or plugins, `<base>` can't be changed, and forms only post to refhub. Images may come from any https address (avatars, link previews).
  - The dev server gets no policy, because its hot reload runs inline scripts.
  - Zod builds the profile form's schema without probing for `eval` (`jitless`), and the analytics script loads over https explicitly.
- **The QR code shows as an image.** The SVG from refhub-qr.netlify.app was inserted as markup, so anything in it ran in refhub's page; as an image nothing in it can. It's the same request with no conversion, and the PNG download is unchanged. The CSS for the old generator's markup matched nothing and is removed.

### Added
- **bibbi in the privacy policy:**
  - your own model key, checked with the provider, stored encrypted, only its last four characters shown;
  - what is sent to the provider you choose;
  - chats, their messages and proposals are deleted 7 days after the last message, and pdf text is kept 7 days;
  - nothing changes until you approve a proposal.
- **Dependabot** (`.github/dependabot.yml`): npm updates once a month, minor and patch grouped into one PR, majors on their own. The same config went to the API, CLI, extension and QR repos.
## [3.21.1] - 2026-12-28

### Fixed
- **Signing in no longer crashes the app** (3.21.0, #511). Signing in lands on `/`, which sits outside the app shell and drew the Dashboard itself; the Dashboard needs the shell, so the page showed "something went wrong" for everyone signed in. `/` now only redirects: signed out to `/about`, to profile setup if it isn't done, otherwise to `/dashboard`, inside the shell.

### Added
- **Checks that keep pages needing the shell inside it:**
  - `src/appShellRoutes.test.ts` reads the route table. It fails if a page that uses the shell (`useAppShell`, `useShellDropHandler`) is routed outside `<AppShell>`, or drawn by a page routed outside it. It fails on 3.21.0's code with "Index (outside the shell) draws Dashboard".
  - `src/pages/Index.test.tsx`: `/` sends someone signed in to `/dashboard`.
  - e2e (`dashboard` view): `/` signed in goes to the dashboard, with the sidebar. The earlier views opened `/dashboard` directly.

### Changed
- `package.json` is back past 3.21.0. 3.20.9 merged after 3.21.0, and its version was taken in the merge.

## [3.20.9] - 2026-12-28

### Security
- **Dependency advisories fixed** (`npm audit fix`, lockfile only):
  - parse5 7.3.0 → 8.1.1 (high: a denial of service with malformed text, [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84)). It parses the HTML inside markdown notes (rehype-raw, rehype-katex), so a crafted note in a shared vault could stall the reader's tab.
  - postcss-selector-parser 6.1.5 → 6.1.6 (moderate: slow parsing of crafted selectors, build-time only).
  - Through those: hast-util-from-html 2.1.0, hast-util-raw 9.2.2, entities 9.0.0.
  - `npm audit --omit=dev` now finds nothing.

## [3.21.0] - 2026-12-28

### Changed
- **One app shell keeps the sidebar across pages** (part of #511). The sidebar, the mobile menu, the vault and profile dialogs and drag-and-drop belonged to each page, which rebuilt them on every visit, so moving between pages redrew the sidebar and could shift the page. Now one layout route draws them once and pages draw only their content.
  - Signed out, pages draw full width; the sidebar's code isn't loaded at all.
  - Signed in, the sidebar's code loads at startup alongside the page's code, rather than one after the other.
  - The vault dialog (create, edit, delete, archive), the profile modal, `?createVault=1` and `?openVault=` work on every page.
  - Dragging a paper onto a sidebar vault works on every page that lists papers.
  - Public vault and codex topic pages show the menu button only when there's a sidebar to open.
- **Pages load faster on phones.** Measured with Lighthouse (devtools throttling, a slow phone), against main:
  - Merging the build's chunks under 20 kB: a vault page's code came as about 75 files (one per icon, one per small helper), each costing a round trip before the page could ask for its data. It now comes as about 50.
  - Other pages' code is fetched in the background only after the first interaction, or 10 s after load, instead of while the first page draws.
  - Result on a slow phone (score, then time until the main content shows): dashboard 58 → 81 (9.5 s → 4.5 s); codex 64 → 79 (5.9 s → 4.1 s); codex signed out 61 → 77 (6.1 s → 4.1 s). The vault and public vault pages are level with main (within a point). Desktop is level or better everywhere, and no page shifts (0.000).
- **Skeletons in the shape of the page while vault pages load.** Instead of a spinner, the vault and public vault pages show their own layout in shimmering placeholders until the vault arrives: the top bar, the title and toolbar, the keyboard hints row, then paper cards or table rows (whichever view you use). Each band has its real height, so the page doesn't move when the content replaces it. The paper list shows skeleton cards or rows while its papers load. The shimmer stands still for people who ask for less motion.

### Removed
- `PageLoadingShell` and `SidebarDndBoundary`: the app shell does their work.
## [3.20.8] - 2026-12-28

### Changed
- **Claude's listing link is the readable directory address**, `https://claude.ai/directory/connectors/refhub`, in the connected apps card's "add to claude" button and the help center's ai workflows guide. The button shows the address on hover, so people see where it goes.

## [3.20.7] - 2026-12-28

### Changed
- **refhub is in Claude's connector directory:** its plugin page is `https://claude.ai/plugins/id/plugin_01Tn6rr8j1Xy2cjEKbMCwgAq` (approved and published 2026-12-28; part of refhub-io/.netlify#102).
  - In connected apps, **add to claude** is now a link to the listing. **add to chatgpt** stays "pending review".
  - The claude.ai step of the "refhub in claude and chatgpt" guide (search for refhub in the directory) and the help center's ai workflows guide (a link to the plugin page) now start with the directory, with the custom connector as the other way in.

## [3.20.6] - 2026-12-28

### Added
- **A support page at `/support`** (part of refhub-io/.netlify#102). ChatGPT's plugin listing needs a support page on HTTPS, not an email address alone. It covers:
  - the support address as a link, and what to include (never a password or an API key);
  - the guides and the help center;
  - connecting or disconnecting claude.ai and ChatGPT;
  - bugs and ideas on GitHub;
  - security reports by email, not in public issues;
  - a pointer to the privacy policy.

  The landing and legal footers link to it. The legal page layout now takes paragraphs with links, and a support icon.
## [3.20.5] - 2026-12-27

### Fixed
- **The public vault page no longer shifts as its header fills in** (part of #512). The badges, counts, buttons and who updated the vault arrived separately, each re-wrapping the header row and pushing the papers down. The page now waits until access, the header's counts and fork info, and the last update are all known, then draws once. If the updater's name can't be loaded, it says when the vault was last synced instead of waiting. **cite_collection** is always shown (disabled for an empty vault), so it doesn't appear when the paper count arrives.

### Added
- **A stricter layout check** (`test/e2e/views/layout/stability.mjs`, #512):
  - **Two runs per page:** it measures the main pages a second time with sign-in arriving late on purpose. The stored session is expired, as for someone returning after an hour, and the token refresh is held back 2.5 s. Late sign-in is tested every run instead of by chance.
  - **New pages:** a researcher's profile, a codex topic and a public vault.
  - **Known shifts:** three that the app shell fixes are listed and skipped with that reason (#511): a researcher's profile, and a vault with late sign-in.
  - The e2e browser gains `on()` for browser events.
- **Engineering rule 12** (CONTRIBUTING, AGENTS.md): a section waits for its data or reserves its final size.

## [3.20.4] - 2026-12-27

### Fixed
- **The consent page says which choice covers sections:** arranging sections needs **manage vaults** (`vaults:admin`), not "read and write". The read-and-write hint no longer mentions sections, and the manage-vaults hint now does. The guide's text and screenshots match, and `OAuthConsent.test.tsx` checks the wording.

### Added
- **The ai workflows guide covers chat apps** (help center): a "chat apps: claude.ai and chatgpt" section with the connector address, what each choice allows, connected apps and disconnecting, and a link to the step-by-step guide. It also says when coding agents are better served by the skill and CLI. "the stack" lists the mcp server, and the resources tab says the API is also the mcp server.
- **Connected apps show refhub's chat-app directory listings:** **add to claude** and **add to chatgpt**. Both are under review, so they're disabled and marked "pending review". Each turns into a link when its address is set in `src/config/chatAppListings.ts`.

## [3.20.3] - 2026-12-27

### Changed
- **The privacy policy covers API keys and connected chat apps** (part of refhub-io/.netlify#102), ahead of listing refhub in Claude's connector directory.
  - **API keys and request logs:** keys are stored only as a hash. Each request made with a key is logged: what was asked, the result, the time, and the IP address and client. Who can see those records, and that they're detached when a key or account is deleted.
  - **Connected chat apps:** approving an app gives it its own key with only what you chose, and it never gets your password. What refhub stores about the app and its sign-ins, and that disconnecting revokes the key. What the app reads is handled by its provider, and refhub doesn't see your conversations.
  - Last updated: december 27, 2026. `PrivacyPolicy.test.tsx` checks both sections.

## [3.20.2] - 2026-12-27

### Fixed
- **Account settings no longer reload when you come back to the tab.** Returning to the tab refreshes the session token, and the API keys, provider keys and Google Drive panels reloaded on every new token, flashing their loading state. Like the language model keys panel, they now reload only when you sign in or out, and their requests always use the latest token. One hook, `src/hooks/useSessionToken.ts`, is shared by all four panels, and `tokenRefresh.test.tsx` pins it. Switching to another account still rebuilds each panel, since every one is keyed by the user, and the Drive panel ignores an answer that arrives after it has gone.
## [3.20.1] - 2026-12-27

### Added
- **Guide: "refhub in claude and chatgpt"** (`/guides/chat-apps`, part of refhub-io/.netlify#102). Nine steps:
  - adding refhub's MCP address as a custom connector in claude.ai (sign-in method oauth, automatic registration) and in ChatGPT (plugins → add custom mcp server), with each app's plan limits;
  - the consent page: who's asking, what it may do, and an app refhub can't verify;
  - example requests;
  - connected apps and disconnecting.

  The screenshots are in light and dark, from the local stack. The app's sign-in was played out locally, without reaching claude.ai.
- **A 256×256 refhub logo** (`public/assets/brand/refhub-logo-256.png`): the octopus mark on blush, square corners with room for a round mask, for connector and directory listings. A 32-colour PNG, 3.3 KB.

## [3.20.0] - 2026-12-27

### Added
- **Connect claude.ai and ChatGPT to refhub** (part of refhub-io/.netlify#102). Needs the API's OAuth server (refhub-io/.netlify#146).
  - **`/oauth/consent`:** a chat app sends you here to approve it. You choose read only or read and write (which includes export), optionally managing vaults, and every vault or chosen ones. The app gets its own API key with exactly that, and the page sends the browser back to the app.
    - **Who's asking:** the page shows the address the app returns to, which is its real identity. The name is marked verified only for known apps (claude.ai, chatgpt.com). Any other app is titled by its address and noted as "calls itself …", since anyone can register a name.
    - **Signed out:** you sign in first and come straight back. Expired, answered or unknown requests say to start again from the app.
    - It won't run inside another site's frame.
    - **Bibbi** checks who's asking: curious while you choose, an idea once you approve, thinking when something's off.
  - **Connected apps** on the API keys page: each app with its return host, access, vaults and last use, and **disconnect** (revokes its key). Keys replaced by re-approving stay hidden, and app keys no longer appear among your own keys. With none yet, bibbi shows refhub's MCP address to add as a connector.
- What's New: connecting chat apps.

### Changed
- The vaults you can limit a key to come from one function (`src/lib/accessibleVaults.ts`), shared by the API keys page and the consent page.

## [3.19.4] - 2026-12-27

### Added
- **`api_keys.oauth_client_id`** (part of refhub-io/.netlify#102): the chat app (claude.ai, ChatGPT) a key was made for when you approved it on refhub's consent page. The key is the app's access token from refhub's own OAuth server (see below).
  - One active key per user per app (a partial unique index). Revoked keys don't count, and ordinary keys (no app) aren't limited.
  - `test/sql/api-key-oauth-client.sql` covers the uniqueness rules, and that signed-in users still can't read keys directly.
- **Two tables for refhub's own OAuth server** (`20270108000001_oauth_server.sql`). Chat apps sign in to refhub, not to Supabase's OAuth server, so they never hold a Supabase token: their access token is the API key made on approval, which works only with refhub's API.
  - **`oauth_clients`:** apps that registered themselves, with a name and 1 to 10 exact redirect addresses. Public clients, no secret, PKCE.
  - **`oauth_requests`:** sign-ins in progress. Each holds the PKCE challenge, its status (`pending`, `approved`, `denied`, `exchanged`, valid for 10 minutes), and the approved user, scopes and vaults. The one-time code is stored only as a hash (unique), and the request is linked to the key it made.
  - Both have RLS on and no policies: the API's alone. Removing an app removes its sign-ins.
  - `test/sql/oauth-server.sql`, 8 checks.

## [3.19.3] - 2026-12-27

### Fixed
- **The codex, a codex topic and a public vault page no longer jump sideways when you're signed in.** They drew the signed-out layout until sign-in was known, then added the sidebar and moved everything right. When sign-in resolved late (a token refresh on a busy connection), you saw it, and the e2e layout check failed now and then on /codex (0.21).
  - Now they show the loading shell until sign-in is known, as researchers and profiles already did.
  - A test pins it for every page whose layout follows sign-in.
  - Checked by delaying only sign-in's token request: /codex went from a 0.2035 shift to none.
## [3.19.2] - 2026-12-27

### Fixed
- **Saving a paper's tags and reordering sections each happen in one go** (part of refhub-io/.netlify#102). Before, a failure part-way could leave a paper with only some of its tags, or none, and sections half reordered.
  - The paper dialog's tag save (vault papers), and tag edits on All papers (library papers), call `set_paper_tags`. That replaces separate delete and insert writes, and the client-side tag check, which the function now does.
  - Dragging sections into a new order calls `arrange_sections` once, instead of one write per section.
  - The page still updates at once and goes back if the save fails.

## [3.19.1] - 2026-12-27

### Fixed
- **Edge cases in the tag and section write functions** from 3.19.0's review (new migration `20270107000000_tag_section_writes_edge_cases.sql`; signatures unchanged).
  - **Overlapping calls on one vault now queue.** Each call holds the vault's write lock until its transaction ends; `set_paper_tags` on a library paper holds that paper's own lock. So two calls can't deadlock, and can't both create a tag whose names differ only in case. Locally, a two-session race used to make both "Race" and "race"; now it makes one.
  - `tag_papers` uses a tag that a plain tag create made in the meantime, instead of failing on the duplicate.
  - A missing paper id says so, rather than "a paper is given twice".
  - `arrange_sections`:
    - ids that aren't uuids, and fields of the wrong JSON type, are refused as bad input (22023). Before, they were a raw cast error or quietly kept.
    - sections can be removed without listing any;
    - papers of a removed section leave at position 0 and count as emptied.

## [3.19.0] - 2026-12-27

### Added
- **Three database functions that do a tag or section change in one go**, all or nothing (part of refhub-io/.netlify#102). Before, each took several writes, and a failure part-way left things half done. They run as the caller, so the usual access rules apply. The web app and the API move to them in their next releases.
  - `set_paper_tags`: gives a paper (a vault copy or a library paper) exactly these tags. Before, the old tags were deleted and the new ones inserted, so a failed insert left the paper with none.
  - `tag_papers`: adds and removes tags on up to 50 of a vault's papers. Tags can be given by name: a name matches the vault's tag in any case, and a missing one is created. A tag a paper already has is skipped. Before, attaching through the API added none of the tags when the paper already had one of them.
  - `arrange_sections`: the vault owner creates, renames, orders, fills and removes sections in one call (at most 12 sections and 300 papers; 300 papers take about 150 ms locally).
  - `test/sql/tag-section-writes.sql` covers access, refusals, and that a failure changes nothing.

## [3.18.2] - 2026-12-27

### Fixed
- **The sidebar's vault list no longer moves while a page loads.** new_vault, and whatever comes after the list, jumped down when the vaults arrived. There were three causes:
  - **Reported as not loading.** While the cache is restored, react-query holds the vault fetch and doesn't call that loading. The sidebar drew an empty list instead of holding its space. `useVaults().loading` is now true whenever you're signed in and the list isn't there yet.
  - **A guessed height in a new browser.** The space held while the list loads is its height from last time. A new browser has none, so the sidebar guessed 132 px. Now new_vault waits for the list there instead. The onboarding tour, which points at new_vault, opens once the list is in.
  - **The loading shell's sidebar had no vault settings buttons.** They appeared when the page replaced the shell, narrowing the names so some wrapped and every row grew. The shell now has the same settings action as the pages (open the vault from the dashboard).
- This also fixes the e2e layout check that failed now and then (dashboard, a vault or researchers). It starts each run with a fresh browser.

## [3.18.1] - 2026-12-27

### Security
- **A key limited to some vaults is revoked when the last of them is deleted** (migration `20270105000000_revoke_key_without_vaults.sql`).
  - A key's vault limits are rows in `api_key_vaults`, deleted along with their vault. The API read a key with no rows as unlimited.
  - So deleting a limited key's last vault turned the key, without notice, into one that reaches every vault you can read. For a vault shared with you, its owner deleting it did the same.
  - A trigger now revokes the key when its last limit goes, and it shows as revoked in your key list. Keys made without vault limits are untouched.
  - The trigger locks the key's row first. Otherwise two of a key's vaults deleted at the same moment would each still see the other's row, and neither would revoke the key (reproduced with two concurrent sessions; with the lock, the key is revoked).
  - Checked by `test/sql/api-key-vault-limits.sql` (8 checks): a single vault; two vaults deleted one at a time; a shared vault deleted by its owner; unlimited keys; a key already revoked keeps its time; deleting a key itself; the trigger function isn't callable by users.

### Fixed
- **The loading spinner doesn't move while it cycles.** Its text ("loading.", "fetching..") changed width every 400 ms, so a centred loader slid a few pixels each time, and the e2e layout check failed whenever a page took a moment to load.
  - The dots now always have a three-character slot, so text beside an inline spinner doesn't jitter.
  - Loaders centred on their own (`fixedWidth`: the page loader, sign-in, the codex and researchers lists while loading more, the paper picker) keep the width of the longest word.

## [3.18.0] - 2026-12-27

### Fixed
- **The papers table no longer reflows while you scroll.** It mounts only the rows on screen, and the browser sized each column from those, so title, authors, journal and tags grew and shrank as rows with longer content scrolled in and out (tags went from 158 px to 70 px and back). Every column now has a fixed width (`src/lib/tableColumns.ts`). Long content wraps or ends in "…" within it, and a paper still shows three tags and "+n" for the rest. When the columns add up to less than the table area, the title takes the rest.

### Added
- **Resizable columns.** Drag the edge of a column's header to resize it, or focus the edge and use the arrow keys (shift for bigger steps). Double-click the edge to put that column back to its default width; "reset_widths" in the properties menu (table view) puts back all of them. Widths are kept in this browser (`refhub-column-widths`, `src/hooks/useColumnWidths.ts`) and apply to every papers table: all papers, vaults, public vaults and the codex.
- The toolbar's shortcut hints all sit 4 px from their buttons: the view (v) and properties (p) hints were 8 px away, unlike filter, sort, select, discover and export.
## [3.17.1] - 2026-12-27

### Added
- **All papers in a vault scope** (part of refhub-io/.netlify#102): `list_library_papers` and `library_entries` take an optional `p_vault_ids` (migration `20270104000000_library_vault_scope.sql`). The API's coming search across everything you can read uses it for keys limited to some vaults: the list then holds only the copies in those vaults, never a library record (your own paper, with its notes and personal tags), and each entry's vaults, copies and tags name nothing outside them. No scope (the web app's All papers) works as before; an empty scope is nothing; a scope never adds a vault you can't read. Checked by `test/sql/library-scope.sql`.
- The API key form says so where you pick a key's vaults: searching all papers with that key covers only those vaults, and papers in no vault stay hidden.

### Changed
- The API key form's "only these vaults will be reachable" line is lowercase, like the rest of the ui.

## [3.17.0] - 2026-12-25

### Added
- **Guides at `/guides`** (part of #493): fifteen step-by-step articles with screenshots, grouped as start here (your first vault, the inbox, export and cite), organise and find (smart collections, discover papers), work together (sharing, favorite/fork/sync, curating the codex), ai and agents (bibbi, ai agents) and move to refhub (from zotero, mendeley, endnote, paperpile, jabref). Each step pairs a caption with a screenshot in the reader's theme; clicking one opens it enlarged. They're public, between the same header and footer as the walkthrough, and linked from the footer, the help center's guide tab (`?`) and what's new.
- Text lives in `src/content/guides/<slug>.json` and screenshots in `public/assets/guides/<slug>/`, both made by the scripted captures (refhub-promo/guides). `src/lib/guides.test.ts` checks every guide has its screenshots in both themes and lowercase ui copy. Captions render `**bold**` and `` `code` `` marks only, never html.
- `scripts/prerender.mjs` prerenders `/guides` (as `guides/index.html`) and every guide page, each with its own title and description.
- The migration guides now say that Mendeley tags and Paperpile labels come across as keywords (3.16.9).
## [3.16.11] - 2026-12-25

### Fixed
- **Keywords on separate lines import as separate keywords.** EndNote can write one keyword per line (`keywords = {interaction` / `taxonomy}`); refhub joined them into one keyword (`interaction taxonomy`). A line break in `keywords` or `mendeley-tags` now separates keywords like a comma or semicolon, Windows line breaks too, and a comma list wrapped after its commas reads the same as before. Pinned by three new cases in the shared `src/lib/bibtex-import-golden.json` (same in the API). Closes #492.

## [3.16.10] - 2026-12-25

### Added
- **The export dialog's bibtex tab shows a preview**, like the apa and csv tabs: the first three entries as they'll be written (citation keys, the chosen fields, tags as keywords and notes when those options are on), with `// 3 of 8 entries`. The download and copy still have every entry. (#498)
## [3.16.9] - 2026-12-25

### Fixed
- **BibTeX from other reference managers imports cleaner** (part of #492):
  - **Page ranges** are stored with an en dash: `921--928` (Zotero, Mendeley, Paperpile, JabRef) and `921-928` (EndNote) both become `921–928`. Cards show pages stored the old way with an en dash too, and BibTeX exports still write `--`.
  - **Keywords split on semicolons** as well as commas: Paperpile's `keywords = "thesis;design"` gives two keywords, not one.
  - **Mendeley's own tags** (`mendeley-tags`) are kept as keywords, merged with `keywords` without repeats; they used to be dropped.
  - **EndNote's `type`** (`Journal Article`, `Conference Proceedings`, …) is dropped when it only repeats the entry type, so refhub's `type` stays BibTeX's (a thesis or report kind).
- `src/lib/bibtexFields.ts` holds these rules. The new shared fixture `src/lib/bibtex-import-golden.json`, which uses samples in each manager's style, pins them for the web and the API (refhub-io/.netlify, same file), and `bibtex-golden.json` gained two page-range export cases.
## [3.16.8] - 2026-12-25

### Fixed
- **A public vault's app address works for visitors.** Opening `/vault/<id>` of a public vault while signed out showed an empty app page (a placeholder "User", "0 distinct papers", `no_papers_yet`). Links copied from the app by a signed-in owner land there. Visitors are now sent to the vault's public page, `/public/<slug>`. Private and protected vaults keep their not-found and request-access screens, and signed-in people stay on the app page. Covered by `src/lib/publicVaultRedirect.test.ts` and an end-to-end test in `test/e2e/views/public/vault-page.mjs`.

## [3.16.7] - 2026-12-25

### Fixed
- **No offer to create a tag that already exists.** Typing an existing tag's name in a paper's tag picker (in any case, with or without `#`) still offered `create #name`, which could only fail: tag names are unique within a vault. The picker now offers nothing to create when the name exists, and Enter picks the existing tag. In **manage_tags**, the add row says `// #name already exists` and its create button is disabled. A name that only contains an existing one can still be created. Renaming a tag to another tag's name is blocked the same way (`// #name already exists`, save disabled); changing only the case of its own name still works.

## [3.16.6] - 2026-12-25

### Changed
- **The ai workflows guide (help → `ai_workflows`) matches refhub-skill and refhub-paper-drafter.** It installs the skill in Claude Code, Codex, Pi and OpenCode, and puts every other harness (Cursor, Windsurf, Copilot, Gemini, …) under one "other harnesses" step pointing to `AGENTS.md` and the skill folder, with an invitation to open a pull request. It names the `/refhub <what to do>` and `/refhub paper <what to do>` commands (`$refhub` in Codex), and the paper drafter installs for Pi too. `src/content/aiWorkflows.test.ts` keeps it in line.
- The resources tab called refhub-skill an "mcp skill"; it's an agent skill.

## [3.16.5] - 2026-12-25

### Changed
- **`create_account` stays disabled until the password passes the checks** (at least 8 characters and "good" or better, the rule the form already enforced on submit), with a hint under the button saying so; it lights up once the password is good enough. Pressing it over and over with a weak password could run into the auth service's wait-before-retrying limit. Signing in is unchanged.

### Added
- `test/sql/readable-vault-publications.sql` covers protected vaults: signed-out visitors and strangers don't see their papers through `readable_vault_publications` (protected is not public), and the owner does. Checked to fail against a view that treated protected as public.

## [3.16.4] - 2026-12-25

### Fixed
- **Creating an account no longer shows "Auth session missing!"** With email confirmation on (production), sign-up succeeds and sends the email, but there is no session until the link is clicked. The page then asked for the signed-in user, got that error, showed it under the welcome toast, and stayed on the form instead of going on to "check your email". `signUp` now returns the user and session from the sign-up itself (`src/hooks/useAuth.tsx`), and the page uses them: no session goes on to `/signup-next-steps`. Reproduced and checked on the local stack with email confirmation turned on, through the confirmation link, profile setup and the library.

## [3.16.3] - 2026-12-25

### Changed
- **The landing page shows its picture sooner on phones.** On `/` the app draws the landing page only after its JavaScript runs, so the browser found the hero picture late: it was the slowest thing on a phone (Lighthouse LCP 3.9 s). `index.html` now asks for it with the page, signed out only (signed in, `/` is the dashboard), with the same sizes `ProgressiveImage` offers (pinned by `src/lib/heroPreload.test.ts`). Measured locally: LCP 3.9 s → 1.5–1.8 s.
- **A picture already loaded when it appears shows at once**, without the blur-in, instead of hiding for a frame and then animating.

### Fixed
- **Public vaults no longer jump while they load on phones** (layout shift 0.27 → 0.003). Signed out, the loading screen now shows the same top bar as the loaded page (`PublicVaultTopBar`), and the "last updated" line has its own row on phones from the start, so the updater's name arriving later can't wrap it.
- **New users go straight to their library after setting up their profile.** Sign-up opens profile setup; saving it used to leave them on account settings with only a toast and the back arrow. Saving from settings later still stays put.
- **Codex topic pages no longer jump while they load on phones** (layout shift up to 0.63 → 0). The summary and the paper list load in parallel; when the summary came first, the list was drawn and then the "why these matched" row appeared above it, pushing it down. The row now shows as soon as the total is known, and the "related via citation" section waits for the main list, which filling in used to push it down too.
- **Accessibility, from a Lighthouse sweep of every view (now 100 on all of them):** the dashboard, vault, public vault and codex topic pages mark their content as the main landmark; hidden headings keep heading order on the paper, inbox and researcher lists; the codex's `// related_topics` and `// why_these_matched` labels and the sidebar's "preview" pill are no longer faded below readable contrast.

## [3.16.2] - 2026-12-25

### Fixed
- **What's New no longer blinks on load.**
  - It lived in the sidebar, and a page's loading shell draws a sidebar of its own before the page draws another. Each one opened the newest entry, so the dialog opened, shut and opened again, which read as a quick reload.
  - What's New is now one app-level provider (`src/contexts/WhatsNewContext.tsx`) that renders the only dialog. The sidebar reads the unseen dot from it and opens it.

## [3.16.1] - 2026-12-25

### Fixed
- **One default picture for people without one: the generated face, everywhere.**
  - The sidebar and the profile dialog showed a generated face (`ProfileAvatar`), but the researchers page, profile pages, codex cards and the vault share list each drew their own initials circle.
  - All of them now use `ProfileAvatar`, seeded the same way (`src/lib/avatarSeed.ts`: display name, then username, then the email before @), so a person has the same face wherever they appear. Each place keeps its size and shape.
  - A guard test keeps initials fallbacks from coming back.

## [3.16.0] - 2026-12-25

### Added
- **`/walkthrough`: a four-minute narrated tour of refhub**, public, with only the site header and footer around it.
  - The video fills the space between them (16:9, as large as the screen allows) and plays with sound once you press play. It reuses the promo player, which gains `startMuted`.
  - It's self-hosted (`public/assets/promo/walkthrough/wide.mp4`, 27 MB). The poster loads blurred first, like the other promo videos, and there's a link to the same video on YouTube.
  - The page is prerendered with its own title and link preview.
- **The landing page points first-time visitors to it:** "→ first time, huh? watch the walkthrough", next to the promo video.
- What's New entry for signed-in users.

### Changed
- The landing page's header and footer are shared components (`SiteHeader`, `SiteFooter`), used by the landing page and `/walkthrough`.
- The end-to-end `layout` view checks `/walkthrough` too.

## [3.15.7] - 2026-12-25

### Fixed
- **Anchored toasts are centred.** An inline toast takes its anchor's width, up to 640 px. Where that's narrower than its container, it sat against the left edge: the vault's "User added" and bibbi's "Chat deleted". It's now centred (`margin-inline: auto` on the inline slot), and toasts that already fill their container don't move.

## [3.15.6] - 2026-12-24

### Fixed
- **Merging an inbox item into a paper that lives only in a vault now works.**
  - Forks and API imports make vault papers with no library record. The duplicate check found them, but the inbox could only store library records, so saving the match failed silently and merge did nothing.
  - New columns `duplicate_of_vault_publication_id` and `filed_vault_publication_id` (migration `20270103000000_inbox_copy_duplicates`) hold such a copy. Each pair holds one paper at most, and deleting the copy clears them.
  - Saving the inbox's suggestions now shows an error when it fails, instead of dropping it.
- The paper dialog's notes placeholder showed a literal `\n`. It now shares the full-screen editor's placeholder.
- The end-to-end fork-sync check waits for the sync button before clicking it. It only ran once the demo user owned a fork.

## [3.15.5] - 2026-12-24

### Changed
- **Every picture starts as a blurred placeholder and morphs into place when it has loaded.**
  - The app's own pictures go through `ProgressiveImage`: bibbi's illustrations, the logo, empty states, the 404 page, the setup guide, the chat avatar and the promo video posters.
  - Each one holds its exact shape from the first frame. A 16 px placeholder is inlined, and the blur, opacity and scale ease together over 700 ms. With reduced motion preferred, the picture simply appears.
  - Responsive sizes: a phone now fetches a 240 px copy of bibbi (about 6 KB) instead of the 1254 px original (116 KB).
  - The main picture of a page loads first; the rest load lazily.
  - A picture already shown in the session starts sharp, so bibbi doesn't refocus beside every chat message.
  - `scripts/build-images.mjs` (`npm run images:build`, with `sharp` as a dev dependency) writes the sizes and placeholders to `public/assets/responsive/` and `src/generated/image-manifest.json`. A test fails if a picture is missing from the manifest.
- **Avatars** (profile, researcher cards, codex cards, profile page) go through `ProgressiveRemoteImage`. The initials or generated avatar show blurred while the photo loads, then the photo morphs in. A broken URL leaves the fallback, sharp. Avatars load lazily, without sending the page address as referrer.
- **Video posters** show through `ProgressiveImage` until the video first plays. The promo videos themselves are unchanged.

### Fixed
- **Nothing on a page moves once it has drawn (no layout shift).**
  - The scrollbar's room is held (`scrollbar-gutter: stable`), so pages no longer shift sideways when they become scrollable. The sidebar does the same.
  - The sidebar holds the height its vault list took last time while vaults load on a first visit.
  - The dashboard's keyboard-hint row and select-all control are always there, invisible with no papers.
  - The codex topic row is one constant line that scrolls sideways (it used to wrap).
  - The inbox shows a known duplicate's banner and a disabled merge right away, keeps its selected-tags row in place (`// no_tags_selected`), and keeps its navigate hint.
  - Measured on a production build, desktop and phone: the dashboard went from 0.06 to 0, the codex from 0.003 to 0, and the researchers, inbox and bibbi pages to 0. Only a 0.0002 sub-pixel shift remains on the phone dashboard.
- **New `layout` view in the end-to-end suite:** the main pages must not shift by more than 0.001 while they load.
- The `ProgressiveImage` main-picture hint uses the `fetchpriority` attribute (React 18 warns on `fetchPriority`).

## [3.15.4] - 2026-12-24

### Fixed
- **Merging duplicate papers is one transaction.** The find_duplicates wizard used to apply a merge as about ten separate writes from the browser, so a failure part way could leave it half done: links re-pointed, copies deleted, the duplicate still there. `merge_duplicate_papers()` now does every step in one database call.
  - It runs as the signed-in user, so row-level security decides as before.
  - Any step that can't change every row it plans to raises, and nothing is changed.
  - The steps:
    1. the kept paper takes the chosen bibliographic fields;
    2. the dropped copies' links move to the kept copy (self-links and repeats go);
    3. the dropped copies go;
    4. the other copies follow the kept paper;
    5. tags and stored PDFs move;
    6. the duplicate goes.
  - The relation-rewrite logic moved from `dupeMerge.ts` into the function; `test/sql/dupe-merge.sql` covers it, along with rollback and permissions.
  - Migration `20270102000000_merge_duplicate_papers.sql` must be applied before this version is deployed.
  - Found by the post-audit review: same class as audit finding FE-7.
- The fork-fields pin test (3.15.2) now reads only a migration that creates `_fork_sync_fields()`. This migration's `GRANT` on it made the test read the wrong file.
## [3.15.3] - 2026-12-24

### Added
- **End-to-end suite** (`test/e2e/`, `npm run test:e2e`): the whole app in headless Chromium on the local stack, organised view → feature → test.
  - Views: auth, public vault and codex, dashboard, vault (papers, search, a paper, export via Ctrl+E with the BibTeX copied and checked, tags, analytics, fork sync), inbox, activity, researchers and profiles, smart collections, profile settings, bibbi (start screen, chat list with rename and delete, opening a chat).
  - It prints the tree, screenshots each failure, fails a test on any console error, and skips with a reason when the seed lacks the data.
  - `--view` and `--feature` run part of it.
- `npm run test:all` runs everything before a PR: typecheck, lint, vitest, the SQL tests, then the end-to-end suite. `CONTRIBUTING.md` asks for it, and `test/README.md` says how to add a test.
## [3.15.2] - 2026-12-24

### Changed
- **Engineering rules from the 2026-11 audit** are now written down: `CONTRIBUTING.md` → "Engineering rules" has the full list with reasons, and `AGENTS.md` §9 points agents to it. The rules: one source of truth, atomic writes checked by the database, no silent 1,000-row cut-off, errors never cached as data, types from the schema, access decided in the database, the API owns outside lookups, one UI API per concern, database functions measured at scale, tests where it can break, contracts across repos checked.
- One source of truth for bibbi's `[[item:…]]` marker: `src/lib/citations.ts`, used by the markdown, the cited-paper lookup, mentions, chat titles and copy answer. Before, five files each had their own copy.
- `jsonb` going to and from database functions goes through `src/lib/json.ts` (`fromJson` / `toJson`). The ad-hoc `as unknown as` casts in the data-loading code are gone. Library rows are typed as a library record or a vault copy, fork sync reads schema-typed rows, and `generateBibtexKey` takes only the fields it uses.
- New guard tests (`src/lib/sourceRules.test.ts`) fail if the marker pattern is defined again elsewhere, or if a cast comes back in `src/lib`, `src/hooks` or bibbi's components.
- Fork sync's field list (`_fork_sync_fields()`) is now pinned by a test to `BIBLIOGRAPHIC_FIELDS`, like the paper-sync list.

### Fixed
- Semantic Scholar lookups by DOI strip a `https://doi.org/` or `dx.doi.org` link with the shared helper. Before, they only stripped `doi:`, so a pasted link was sent as it was (audit FE-4 / C-3 leftover).

## [3.15.1] - 2026-12-24

### Changed
- The fork sync button reads `sync` instead of `sync_from_original` (#297). Its hint and screen-reader label still say "sync from original". The What's New text says `sync` too.

## [3.15.0] - 2026-12-24

### Added
- **Sync a fork from its original** (#297). On a fork you can edit, `sync_from_original` opens a review of what the original changed since your last sync:
  - **changed papers**: the 29 bibliographic fields, and tags added or removed on each paper;
  - **new papers** in the original, which come with their tags and their links to papers in your fork;
  - **removed papers**: unticked, so they stay in your fork as your own unless you tick them;
  - **relationships** between papers in your fork, added, removed or retyped.
- How decisions work:
  - Accept or reject each item, or a whole section at once. Only the fork is ever written.
  - A field you changed yourself is flagged "you changed this too" and left unticked.
  - Rejecting is remembered: an item comes back only when the original changes it again.
  - A change the original made after you opened the review is skipped as out of date, so a value you never saw is never written.
- How it's built:
  - A per-paper baseline (`fork_paper_baselines`) and per-fork sync state (`fork_sync_state`), both readable by the fork's editors only.
  - `init_fork_baselines()` and `apply_fork_sync()` check you can edit the fork and that the original is still readable. Apply re-reads the original's values itself, and goes in chunks of 500 decisions.
  - New forks record their baseline when made. Existing forks get one from their current values, so their first sync offers every difference and all of the original's tags and links (forks never copied them).
- Migration `20270101000000_fork_sync.sql` must be applied before this version is deployed.

### Changed
- The vault health check's field row is now a shared `FieldDiffRow`, also used by fork sync.
## [3.14.0] - 2026-12-24

### Added
- **Rename bibbi chats** (#447): a pencil next to the open chat's name in the header, and one on each chat in the list. Enter saves and Escape cancels; an empty or unchanged name saves nothing, and a failed save keeps the field open with an error. Names are 1–120 characters, and a chat you named keeps its name (needs API 3.11.0).

### Changed
- **Chats open faster.** Measured on the local stack:
  - The chat and the chat list now load alongside the key check (provider keys + bibbi settings), not after it. Neither needs the key.
  - The list is fetched once per visit, and again only when a turn ends, instead of on every chat switch and twice on load.
  - A chat made with "ask bibbi" or "new chat" opens without being fetched again (it's empty). "ask bibbi" starts making the chat at once.
  - Requests and waiting steps per route:

    | route | requests | waiting steps |
    |---|---|---|
    | "ask bibbi" | 7 → 4 | 4 → 1 |
    | open a chat link | 6 → 4 | 3 → 1 |
    | pick a chat | 2 → 1 | 2 → 1 |

  - On the live site each waiting step is a round trip to the API, roughly 0.3–0.6 s saved per open.
## [3.13.0] - 2026-12-24

### Added
- **bibbi's code blocks** (#447): syntax highlighting (latex, python, js/ts, bash, json, sql, r), a `// language` header and a `copy` button. LaTeX, BibTeX and plain blocks wrap their long lines; code scrolls.
- **`\cite{}` uses the vault's bibkey**: in a latex/tex/bibtex block, a `\cite{<paper id>}` shows and copies as the paper's bibkey (its stored `bibtex_key`, else the key the vault's BibTeX export makes up). The API now hands bibbi each paper's bibkey (API 3.10.0), so this is a safety net.
- **Copy answer**: a finished answer can be copied as markdown, with citations as "(Title, year, p.N)". The copy follows the chat's own rules: it's parsed with the same markdown parser, images become their alt text, only http(s) and email links are kept, and raw HTML is escaped. If anything a viewer could act on survives, it copies escaped plain text instead.
- **Tool calls panel**: every tool call in the chat sits in a panel on top of the message box, collapsed by default. Each call names its paper, query, section or pages and its result ("→ 4 papers"), or why it failed. Clicking one jumps to the message that made it.

### Changed
- The stop button that replaces send while bibbi works (it cancels the turn and any tool calls still to run; Escape does the same) is now filled purple like send, with a "stop (esc)" hint. It was a faint outline that was easy to miss.
- Each turn shows one tool line, its last call plus "· +N more", with the paper as its pill, instead of the list that disappeared once bibbi answered. Steps are labelled on the web from each call's arguments and results, so "reading_paper" now says which paper.

## [3.12.2] - 2026-12-23

### Fixed
- bibbi showed nothing while it worked with a model that doesn't share its thinking (qwen3-coder sends only its answer): the octopus thinking words only appeared inside the thinking block, which needs the model's reasoning. Now a working row cycles those words ("// mulling...", "// tentacling...") while bibbi waits for its first word and while it runs tools, above what it's doing, for every model. A model that shares its thinking still gets the thinking block, and the row goes as soon as the answer starts. With less motion preferred, it shows one word and doesn't pulse.

## [3.12.1] - 2026-12-23

### Changed
- A bibbi tags card for several papers (part of #447) says how many ("on 6 papers") and lists each paper: the first five, then all on request ("show all 6"), with "+n more" beyond the titles it carries. Needs refhub-io/.netlify#115, where bibbi proposes tags for several papers in one card. A card for one paper is unchanged.
## [3.12.0] - 2026-12-23

### Changed
- **Search by words, not one phrase.** A search used to match only as typed, so "trust uncertainty" found nothing unless those words sat side by side. The vault page's search, the library's and the codex topic filter now find papers with every word of the query somewhere in the title, abstract, authors, venue or keywords, in any order. Filler words ("and", "in", "the"…) are ignored, so a sentence works. A part of a word still matches as you type ("flash" finds FlashAttention).
- Migration `20261231000000_word_search.sql`:
  - `search_words` splits a query into words.
  - `paper_matches_patterns` is the matcher, and `paper_search_matches` keeps its signature on top of it.
  - The four searches that use it (`vault_paper_matches`, `library_paper_ids`, `list_library_papers`, `list_codex_topic_papers`) work the query's words out once per search, not once per paper. On a 20,000-paper vault a search takes 0.9 s, against about 0.75 s for the old phrase search, now covering abstracts and keywords too.
- `search_vault_paper_ids(vault, query)`, for bibbi's search through the API: the papers you may read with every word, or, when none has them all, those with the most words, best first.

### Fixed
- `test/sql/bibbi-chat.sql` starts from no saved provider keys, so it passes on a local database where the test user saved one.
- SQL tests: new `test/sql/word-search.sql` (10 checks).
## [3.11.0] - 2026-12-23

### Added
- **@ mentions in the bibbi chat** (part of #447, bibbi reads PDFs).
  - Typing `@` opens a list of your papers. It searches the chat's vault first (title, authors, venue), then the other vaults bibbi may use, by title, through `readable_vault_publications`. Up to 8 papers show, each with its year and vault.
  - Arrow keys and Enter or Tab pick one, and so do a click or a tap. Escape closes the list without stopping bibbi, and it stays closed while you keep typing that @ (a literal @handle, say).
  - A picked paper reads `@[its title]` in the box and shows as a chip above it, which you can remove. On send it becomes `[[item:<id>]]`, so bibbi knows exactly which paper you mean.
  - Your own messages show mentions as paper chips with their card. Mentioned papers are looked up like citations.
- The setup guide says that reading PDFs uses more of your key's tokens.
- What's New: "bibbi reads your pdfs (preview)".
- Needs the API from refhub-io/.netlify#113 (3.8.0) for bibbi's PDF tools.

### Changed
- Autocomplete results highlight in refhub's purple, not the green accent: bibbi's @ list, the model picker in bibbi's settings, the people search when sharing a vault, and the paper search when linking related papers. They share one set of classes (`src/lib/optionHighlight.ts`), and a test keeps the green accent out of them.

### Fixed
- A cited paper (or a mentioned one) could stay "[paper not in your vaults]" when bibbi's reply arrived while its lookup was running. The lookup was cancelled and never asked again. Now each id is asked once, and its answer is always kept. This was there since 3.9.0.
- A chat whose title holds a mention marker (named before the API named mentions) shows `@paper` in the chat list, not the marker.
## [3.10.6] - 2026-12-23

### Added
- Database: `bibbi_pdf_texts`, where bibbi keeps a paper's extracted PDF text for 7 days so follow-up questions don't download and parse the PDF again (part of #447, bibbi reads PDFs). One row per user, paper and source (your Drive copy or the paper's PDF link), with the source's version so a replaced file is extracted again. Like the other bibbi tables, it's the API's alone, and rows go with the paper and the account. Migration `20261230000000_bibbi_pdf_texts.sql`. Nothing uses it until the API PR lands. SQL tests: new `test/sql/bibbi-pdf-texts.sql` (6 checks). Types regenerated.

## [3.10.5] - 2026-12-23

### Fixed
- Forking a vault with more than 1,000 papers copied only the first 1,000, silently: the papers were read in one request, which PostgREST caps. The fork now reads them a page at a time, stops on a read error instead of making a partial fork, and inserts in batches of 500.
- A paper's details on a public vault showed an always-empty "notes" tab to visitors (notes are for the vault's members since #463). The tab only appears when the paper has notes.

### Removed
- The codex's "mentioned in notes" match reason, which the database no longer sends (#463).

### Changed
- `test/sql/user-provider-keys.sql` starts from no saved keys, so it passes on a local database where the test user saved one.

## [3.10.4] - 2026-12-23

### Security
- Database: a vault's papers are readable from `vault_publications` by its members only, its owner and anyone it's shared with (part of #463, step 2 of 2). Everyone else, a public vault's visitors included, reads papers through `readable_vault_publications` (3.10.2), where notes, reading state and stars are blank. This also closes the table's realtime feed to non-members. Migration `20261229200000_vault_publications_members_only.sql`. Apply it only after the web app from #466 and the API from refhub-io/.netlify#111 are live: older ones read public vaults from the table and would find them empty.
- SQL tests: `test/sql/vault-policies.sql` now expects outsiders to read a public vault's papers through the view only, and members to read the table.
## [3.10.3] - 2026-12-23

### Security
- The app reads papers outside your own vaults through `readable_vault_publications` (part of #463), so it keeps working once a vault's papers are readable only by its members (step 2). The public vault page's curated view, a fork's copy of the original's papers, copying a paper from a vault you only view, a paper's related papers, and bibbi's cited-paper lookup all read through it.
- Forks no longer copy notes: a fork's papers start without notes, unread and unstarred (as reading state and stars already did). Notes belong to the original vault's members.
- Needs #465's migration applied first. Types include the view (same as #465).

## [3.10.2] - 2026-12-23

### Security
- Database: a paper's notes, reading state and star are for its vault's members only (part of #463, step 1 of 2). The public page hid them, but people outside a public vault, signed out or signed in, could still get them from the database. Migration `20261229100000_readable_vault_publications.sql` adds `readable_vault_publications`: the papers you may read (your vaults, vaults shared with you, public vaults), with those three fields blank (no notes, unread, no star) unless you belong to the vault. The highlight note stays public. The vault page's paging, search and filters, the vault summary, codex topics and the codex vault list, and copying a paper into a vault read through it, so filtering a public vault on notes finds nothing for outsiders. Who can see a public vault's actors and relations reads through it too.
- Codex topics no longer match on notes: a paper is on a topic page by its tags and keywords only.
- This step only adds things, so its migration can be applied any time. Step 2, after the web app and the API read public vaults through the view, takes outsiders' access to the table itself away.
- SQL tests: new `test/sql/readable-vault-publications.sql` (15 checks); `test/sql/codex-topic-paging.sql` now expects notes not to match.
## [3.10.1] - 2026-12-23

### Security
- Database: two functions that anyone with the public key could call are locked down (part of #463). `create_user_profile()` returns the whole profile row, and a signed-out caller could use it to read another person's profile; only signed-in users may call it now, and only for themselves. `has_vault_access()` answered access questions about any user and nothing used it, so only the server can call it now. Sign-up still makes the profile. Migration `20261229000000_lock_down_profile_and_access_functions.sql`; no app change, and it can be applied whenever. SQL tests: new `test/sql/function-access.sql` (6 checks).

## [3.10.0] - 2026-12-22

### Added
- bibbi can suggest a vault's curated sections and who can see it, on vaults you own (part of #447). Needs refhub-io/.netlify#110.
  - A sections card shows the whole layout in order: each section's name, how many papers, its first titles, its description, what it renames ("renamed from …"), and in red what it removes.
  - A visibility card shows the change ("public → private"), with a red warning when going public that anyone will be able to find and read the vault in the codex.
  - A visibility change is never part of "approve all": it's approved on its own, and the group says so.
- What's New entry for bibbi curating vaults.
## [3.9.2] - 2026-12-22

### Changed
- In the bibbi chat, a cited paper's card also opens when the pointer rests on the paper (a fifth of a second), and stays open while the pointer moves onto the card, so its "open paper" link can be clicked. Clicking still opens it, and only then does the card take keyboard focus (part of #447).

## [3.9.1] - 2026-12-22

### Added
- Database: bibbi's proposals can be curated sections or a vault's visibility (part of #447). Migration `20261228000000_bibbi_proposals_sections_visibility.sql` widens `bibbi_proposals.kind` to add `sections` and `visibility`; each needs its vault. Nothing uses them until the API and web PRs land. SQL tests: 2 new checks in `test/sql/bibbi-proposals.sql`.

## [3.9.0] - 2026-12-22

### Changed
- In the bibbi chat, clicking a paper bibbi cited shows a card with its details (title, authors, year and venue, its tags in their colours, abstract, DOI) and an "open paper" button that opens it in a new tab, instead of leaving the chat (part of #447).
- The vault page opens a paper's details from its address: `/vault/<id>?paper=<paper id>` (the address then drops `?paper=`). It finds papers beyond the loaded page too.

### Fixed
- bibbi's citations showed as "[paper not in your vaults]" when the tool result they came from was long. The API cuts tool results over 12,000 characters when it stores them, which left them unreadable to the chat. A cited paper the chat doesn't recognise is now looked up in the vaults you can open, so it shows as a chip with its card; only a paper you really can't see stays unknown. The API side, which stops results being cut mid-way, is a separate .netlify PR.
## [3.8.0] - 2026-12-22

### Added
- bibbi can suggest changes, and nothing changes until you approve (part of #447). In the chat, each suggestion is a card under the reply that made it: tags to add or remove, a link between two papers, a paper for your inbox, a research note, or a star or reading status for one paper, several, or a whole vault. Approve or reject each, or "approve all" when a reply has two or more waiting; each card then shows how it went, including why one failed (for example a paper deleted since). Every card names the vault it changes. A note card shows the exact text that will be saved, unrendered, so an image or link in it can't hide. In a vault other members use (shared with you, or yours shared with specific people), notes, tags and links say members will see them, and a star or status card says the change is for everyone in that vault; a vault not in your list is treated as shared. Public visitors don't count: they never see notes, star or status. Needs the API from refhub-io/.netlify#108.
- What's New entry for bibbi's suggestions.
## [3.7.3] - 2026-12-22

### Fixed
- In a vault's settings on a phone, each person's role dropdown and remove button stay inside the dialog. A long email address kept the row from shrinking, so they were pushed past the edge; now the name and email shorten, and on narrow screens the dropdown and button sit on their own line.

## [3.7.2] - 2026-12-22

### Fixed
- In the vault graph, every paper can be hovered again in big, dense networks. Each paper's hover area was at least 6 pixels wide, and the graph hovers whichever area was drawn last. Zoomed out, a dot surrounded by neighbours could be completely covered by theirs: on a 600-paper test graph fitted to the screen, 455 to 554 papers couldn't be hovered at their centre. A hover area now stops at half the distance to the nearest paper (never smaller than the dot), worked out again after a drag.
## [3.7.1] - 2026-12-22

### Added
- `bibbi_proposals` (#447): changes bibbi suggests in a chat (tags, a relation, a paper for the inbox, a research note, a paper's star or reading status). Nothing changes until the user approves one, through the API. Only the API can read or write the table, and proposals are deleted with their chat. The approve and reject cards come with a later release.

## [3.7.0] - 2026-12-22

### Added
- **bibbi on shared vaults** (#447). A vault's owner can switch on "let members use bibbi" in the vault's settings, next to sharing. The help text says that members' questions, and the papers bibbi reads to answer, go to the member's own AI provider. Only the owner sees the switch.
  - Members (viewers and editors) of a vault that allows it get **ask bibbi** on the vault page, and the vault in bibbi's vault list and new-chat menu.
  - The first time a member opens a chat about a shared vault, a one-line notice says the owner allowed bibbi there and where their questions go. "got it" hides it for that vault.
  - A "What's New" entry.

## [3.6.2] - 2026-12-22

### Fixed
- bibbi fixes from hands-on testing that missed 3.5.0 (#447):
  - Answers appear at a steady typing pace, however unevenly the provider's chunks arrive, with no jump when an answer finishes. Everything shows at once for people who prefer reduced motion.
  - Switching back to the tab (a session refresh) no longer reloads the chat, the setup check or the key card.
  - The chat list says it's loading until it has loaded, instead of "no chats yet".
  - The provider, model and reasoning-effort pickers use the app's own styled dropdowns. The `ask bibbi` button shows the octopus.
## [3.6.1] - 2026-12-22

### Added
- `vaults.bibbi_allowed` (#447): a vault's owner can let the people it's shared with use bibbi on it. Off by default, and only the owner can switch it; members can see whether it's on. The switch itself comes in the app with the next release.

## [3.6.0] - 2026-12-22

### Added
- `/meet-bibbi` now has a short video of bibbi at work (#447): a refhub intro, then a question about a vault, the papers bibbi reads, an answer with citations, and a switch to your own model endpoint. It plays in the page's theme, wide on larger screens and 4:5 on phones, and starts paused and muted like the landing page video.

### Changed
- The landing page video has a new, more upbeat background track, set at the same quiet level under the narration as before.

## [3.5.1] - 2026-12-21

### Fixed
- bibbi's chat page, setup check and llm keys card now start fresh when a different account signs in on the same tab, so one account's chats, settings or keys can't stay on screen for the next (#447).

## [3.5.0] - 2026-12-21

### Added
- **bibbi, refhub's research assistant, in preview** (#447). Chat with your vaults on your own language model key at `/bibbi/chat` (signed in only).
  - bibbi searches and reads the papers in vaults you own and answers with citation chips that link to the papers.
  - Answers stream as they're written, and the tools bibbi uses show as activity lines.
  - When the model shares its thinking, it appears collapsed under the reply as `// <word> • <n>s`, with refhub's own octopus-flavoured words.
  - Chats are listed with when they're deleted (7 days after the last message), and can be exported as Markdown or JSON or deleted.
  - Until bibbi can run, the page shows bibbi and a step-by-step setup guide.
  - Replies render without images or raw HTML, so text planted in paper notes can't send anything anywhere.
- An `llm_provider_keys` card under api keys in settings.
  - It lists your saved keys. You add one by picking the provider from a dropdown (openai, mistral, deepseek, gemini), with a link to where to get that key.
  - You can also add one custom OpenAI-compatible endpoint (https only, key optional; a model on your own computer can't be reached).
  - Below the keys is the model picker: provider, model from the provider's list or typed, and reasoning effort, checked when saved.
- Stop cancels everything: the answer and any tool calls still running or queued. After a stop or a reload, your next message closes the pending tool calls as cancelled (API 3.3.0) instead of running them.
- The chat is one compact column: a slim bar with a `chats ▾` switcher (with each chat's expiry, delete and export) and `+ new` (pick the vault), and the send button inside the text box.
- A `bibbi` link with the octopus icon and a preview badge in the sidebar, an `ask bibbi` button on vaults you own, and bibbi's keys in the keyboard help.
- A "What's New" entry for bibbi.

### Changed
- The public intro moves from `/bibbi` to `/meet-bibbi`, now in preview, with an `open bibbi` link (or sign in). `/bibbi` forwards to the chat when you're signed in, and to `/meet-bibbi` when you're not.
- Artwork moves from `public/bibbi`, `public/chicken` and `public/promo` to `public/assets/`, so asset folders no longer clash with page addresses; the prerender's `/bibbi` folder workaround goes. `public/email` stays where it is, because sent emails load those images. A test guards the paths.

Needs API 3.3.0 (refhub-io/.netlify#106), which needs this repo's 3.4.3 migration (#448).
## [3.4.3] - 2026-12-21

### Added
- Tables for bibbi's chat (`bibbi_settings`, `bibbi_conversations`, `bibbi_messages`; refhub-io/refhub.io#447), readable by the API only, like `user_provider_keys`. Settings hold the provider, model and reasoning effort; messages can hold the model's reasoning; conversations are kept 7 days after their last message (the API deletes older ones). No visible change yet. Deploy before API 3.3.0.

## [3.4.2] - 2026-12-20

### Changed
- `user_provider_keys` accepts LLM providers (`openai`, `mistral`, `deepseek`, `gemini`), for bibbi's bring-your-own-key chat (refhub-io/.netlify#103). Only the provider CHECK changes; `anthropic` comes later. No visible change yet. Deploy this migration before API 3.2.0, which starts saving these keys.

## [3.4.1] - 2026-12-20

### Changed
- The inbox suggests a vault by topic, like it does tags (#434): how much the paper is like the vault's closest papers, and the vault's name and description. It used to take the vault of the paper closest in title, authors, year and venue. A large vault has no advantage over a small one, and a duplicate still goes with its original. When a fit is weak and another vault comes close, it leaves the choice to you.
- Comparing topics no longer ignores a word that all the papers share, which is often the topic itself in a small or focused vault. This affects tag suggestions slightly.

## [3.4.0] - 2026-12-20

### Added
- **Public vault links show their own preview image** in Slack, Discord and other apps (#197): the vault's name, description, color, author, number of papers and most used tags. The build takes the pictures with the Chrome it already uses, so there's no image service to run. A vault whose picture fails keeps the site's image.

### Changed
- The site rebuilds daily instead of weekly, so previews follow vaults that were published, renamed or made private within about a day.
## [3.3.1] - 2026-12-20

### Fixed
- Tooltips are no longer cut off at the edge of a dialog, such as a suggested tag's parents when editing a paper. Like menus, they're now drawn on top of the page instead of inside the dialog.

## [3.3.0] - 2026-12-20

### Added
- **Tag suggestions** in a paper's tags, inside a vault (#434). Up to five of the vault's own tags, each with the reason: it's named in the title, abstract or keywords, it's on papers with similar wording, or it's on linked papers. One click adds it, and they follow what you type. Everything is worked out in the browser.

### Changed
- The inbox suggests tags by topic, the same way. It used to take them from the paper closest in title, authors, year and venue, which favored papers from the same conference over papers on the same subject.

## [3.2.0] - 2026-12-20

### Added
- **Search and collapse tags** (#434), in a paper's tags, `manage_tags`, the inbox and the tag filter. Search finds any part of a name and shows the tags above it. With more than 20 tags, parents start closed, except those with a selected tag under them, and show how many tags they hide.
- A paper's tag search also creates: type a new name and press enter, or pick a parent for it first. This replaces the separate field for new tags.

### Fixed
- The inbox's tag list is sorted and nested like everywhere else, and scrolls instead of running off the screen.
- The tag filter shows which parent a tag is under, so tags with the same name can be told apart.
- `manage_tags` shows its edit and delete buttons on touch screens.

## [3.1.0] - 2026-12-20

### Added
- **Notifications when papers are added to or removed from a shared vault** (#188). The owner and everyone the vault is shared with are told, except whoever made the change. Papers changed by the same person in the same vault join one notification for up to an hour, until it's read, so a bulk import is one notification. Database triggers create them, so changes through the app, the API, the CLI and the extension all count. Needs the migration `20261223000000_notify_vault_paper_changes.sql`.
- **An `activity` page** in the sidebar, with an unread count (#224). It lists the latest 50 notifications, kept apart from the papers waiting in the inbox. The bell links to it.

### Changed
- Approved and rejected access requests have their own icons, and opening one goes to the vault (#188).
- Notifications in the bell show up to two lines of their message, their buttons are visible on touch screens, and they can be opened from the keyboard.

### Fixed
- Notifications about favorites, forks, shares and access requests no longer show a person's email when they have no display name. They show the username, or "Someone". An access request still shows the address sent with it. Needs the migration `20261223010000_notification_names_and_approvals.sql`.
- An approved access request sends one notification, "Access request approved". It used to send "New vault shared with you" as well.
## [3.0.3] - 2026-12-20

### Fixed
- The year labels on the timeline in `vault_analytics` no longer run into each other on phones: it shows as many evenly spaced years as fit.
- Vault augmentation says `semantic_scholar_request_failed` when every request failed. It used to say `semantic_scholar_partial_failure` even then.
- Opening an access request in `vault_settings` keeps the dialog's title and close button in view. It used to push them off the top and leave the lower half blank.
- The fields and panels in `vault_settings` have space between them again. On phones, the reject button stays inside its card and the name field for sharing gets a full row.

## [3.0.2] - 2026-12-20

### Fixed
- Vault augmentation works for six or more papers again. It asked for five related papers per selected paper in one request, and the API returns at most 25, so larger selections failed with "limit must be an integer between 1 and 25". It now sends the papers in queued batches of five, so every paper still gets its share of results. If a batch fails, the rest still show, and the papers that failed are named (#435).
- Relationship suggestions find vault papers that list only some of their authors and have no DOI, in the paper dialog, the add dialog and the vault-wide scan. Such a paper matches when the title is the same, the years are at most one apart, and every author it lists is on the other record. Duplicate detection is as strict as before (#430).
- The graph in `vault_analytics` fills its box on phones instead of shrinking to a clump in the middle, and fits itself again when the phone is rotated or the window is resized. On short screens the panels scroll instead of squeezing the graph (#431).

## [3.0.1] - 2026-12-19

### Added
- The refhub logo and four Bibbi pictures as PNG files in `public/email/`, for the account emails (sign-up, invite, login link, password reset). Email apps don't show SVG or WebP reliably. Sent emails keep loading them, so they must stay at these addresses.

## [3.0.0] - 2026-12-19

### Added
- Meet Bibbi at `/bibbi`. Three sample conversations preview the planned research agent for finding papers, drafting sections and using the refhub CLI. No API key is needed for the preview (#424).
- Search pending inbox papers by title, author, year, DOI, or source. On mobile, search stays at the top as you scroll through the inbox, all papers, vaults, smart collections, and the Codex (#424).

### Fixed
- Replaced the full-screen vault QR dialog with a compact panel. It requests a code in the active theme, explains who can open the vault and keeps the code beside its controls on landscape phones (#424).
- Aligned the profile, theme, and help controls beside the account name in the sidebar and mobile drawer (#424).
- Matched profile fields, buttons and account settings panels to the shared controls and raised cards in both themes. Mobile tabs have visible labels, long storage details wrap, and vault sharing sits beside the other vault actions. The fallback QR code uses dark ink on white for more reliable scanning (#424).
- Improved field borders, shortcut labels, reading controls, and keyboard focus in both themes. Tag names stay legible regardless of tag color. Restored mobile zoom and added accessible names for paper and vault actions (#424).

### Changed
- **Phone layouts** (#424). Search and filters stay visible above compact paper cards. Open view for sorting, layout, and fields. The navigation drawer scrolls through vaults, profile settings, and feedback without covering reading controls.
- **refhub has a new look** (#424). Night purple and orchid carry the dark theme, with cream and blush in light mode. New visits start in dark mode and saved preferences still apply. Soft highlights and shadows separate the sidebar, paper cards, and sticky header.
- **Meet Bibbi**, the refhub octopus. The new mark appears in the app, browser and home screen icons, and link preview. Bibbi illustrates the landing page, sign-in screen, empty libraries, and searches with no matches. On a missing page, Bibbi points you back home or to the relevant section.
- The keyboard focus outline on papers (table rows and cards), inbox items and sidebar vaults uses the theme's focus color (orchid in dark mode, violet in light) instead of the old neon blue.
- The demo video on `/about` is re-rendered in the new look, in both themes: Bibbi, the 3.0 palette, and fresh screenshots of the redesign. The phone-sized cut shows the app's mobile layout in a phone frame, instead of a shrunken desktop screen. The narration, music and timing are unchanged.
- Dialogs, side panels and confirmations dim the page in the theme's own background (night purple or cream) instead of plain black or white, and the onboarding spotlight dims it in night purple. The icons beside the back button on smart collection and codex topic pages use the new palette, and `all_papers` has a bookshelf icon instead of a lightning bolt.
- An open vault under `shared_with_me`, and the sharing and access request panels in vault settings, use the new purple instead of the old blue and violet, which was hard to read in light mode.

## [2.22.0] - 2026-12-19

### Added
- **The add dialog's relationship scan works when a paper goes into several vaults at once** (#222). In the `library` tab, selecting two or more vaults now offers `scan_N_vaults`. It checks the paper against each vault's papers, and lists each vault's suggestions under its name, with how many were found and staged. Approvals are staged per vault, and on add each vault's links are written against the paper's new copy in that vault. Deselecting a vault drops only its results; what you approved for the others stays. The paper's references and citations are fetched once for all the vaults, so scanning three costs the API what one did.
## [2.21.0] - 2026-12-19

### Added
- **Find a paper by its title in the add dialog's manual tab** (#308). `find_by_title` beside the title (or Enter in it) searches Semantic Scholar, with OpenAlex as the API's fallback, and lists the top five matches: title, first author, year, venue and DOI. Picking one takes its title, fills the other empty fields (authors, year, venue, DOI, link, abstract), then completes volume, issue and pages from its DOI, like `fill_from_doi`, with the same duplicate warning. Whatever you've typed into another field is kept. It searches once per click, never while you type, so typing a title costs the API nothing.

## [2.20.1] - 2026-12-19

### Fixed
- **The add dialog's `doi`, `bibtex` and `manual` tabs no longer start halfway down the dialog,** on desktop and mobile. The hidden `library` panel still took up half the dialog's height, and pushed the other tabs' content to the bottom: its `flex` class overrode the browser's `hidden` styling. Inactive tab panels are now hidden whatever their layout classes, everywhere tabs are used.
- **The cards/table toggle's active fill no longer pokes past its rounded corners,** and the filter button's active fill matches its corners.
- **The dots marking a changed view, sort, filter or column setting are no longer clipped** in the toolbar's scrolling row on small screens.
- **No more title case in the interface: everything is lowercase.** That covers:
  - the add dialog's tab tooltips (`lookup_paper_by_doi`, `paste_or_upload_bibtex`, `create_entry_by_hand`) and its labels and placeholders;
  - the paper table's and the inbox's column headers;
  - the filter and properties menus, with their field names;
  - paper types (`article`, `phd thesis`) and relation types (`cites`, `cited by`);
  - the keyboard hint bar and the shortcut groups;
  - export options;
  - every tooltip (`run vault health check`, `fork vault`).

  Toasts keep sentence case, as the style guide says.

## [2.20.0] - 2026-12-19

### Added
- **Each API key's recent requests, in the key panel** (#271). Under every key, `recent_activity` opens its latest 20 requests: method, path, response status (green for success, orange for client errors, red for server errors) and time, with how many the log holds and a refresh. It shows whether a key is in use, and any traffic you don't expect, before you revoke it. Nothing loads until a key is opened, so the panel adds no load on the API by default. Reads the API's request log for that key (`GET /api/v1/audit?key_id=`, refhub-io/.netlify 3.1.0).

## [2.19.37] - 2026-12-14

### Changed
- **DOI lookups and discovery go through the API only** (#268). `fetchDOIMetadata` called CrossRef, then OpenAlex, from the browser, and only then the API; it's now one call to the API's `/semantic-scholar/doi-metadata`, which asks the same providers in the same order and maps their records the same way (refhub-io/.netlify 2.19.0), volume, issue and pages included. Discovery (lookup, search, recommendations, references, citations) calls `/semantic-scholar/*` instead of the API's legacy root routes, which the API can now retire. The browser no longer talks to CrossRef, OpenAlex or Semantic Scholar itself. Needs API 2.19.0.

## [2.19.36] - 2026-12-14

### Changed
- **The whole app is strict TypeScript** (#269). `src/pages` joined the strict config (9 errors), after which everything in `src`, tests included, compiled under `"strict": true`; it's now set in `tsconfig.app.json`, `tsconfig.strict.json` is gone, and `npm run typecheck` is `tsc -b .`.
- **No `exhaustive-deps` or `no-explicit-any` suppressions are left** (#269). The seven hook dependency lists that left something out now name it; each missing dependency was stable (a state setter or a `useCallback`), so nothing runs more often. `CodexTopic`'s match builder is a pure function, and the `d3-force-3d` declarations are typed rather than `any`.
- **The whole vault lives in the React Query cache** (#265), the last piece of moving server state there. The vault page and the public vault page each kept the whole vault (every paper, for analytics, the health check, discovery, linking papers and exports) in component state with their own load promise, and the vault page kept a "last copy" to show while it reloaded. It's now one query per user and vault (`src/lib/wholeVaultQuery.ts`): a change to the vault marks it stale, and while something on the page needs it, it loads again with the last copy still showing. It isn't persisted to IndexedDB, being a second, complete copy of a vault.

### Fixed
- **A public vault without a color** had no colored border under its header, and its shadow was invalid CSS (`…24px -4px null66`), so the browser dropped it. It now uses the default vault color, as the sidebar does.
- The vault page could file a tag link with no paper under the key `"null"`; such links are skipped.
- Discovery's add handler took only the references, citations and related tabs while the dialog also sends topic results; it now takes every tab and links citations only for references and citations, as before (topic results carry no source papers).
- The edit dialog always gets its save and create-tag handlers. It only opens for editors, but if edit rights went while it was open, saving would have called a missing handler instead of failing in the database.

## [2.19.35] - 2026-12-14

### Changed
- **`src/components` compiles under strict TypeScript** (#269): it joins `tsconfig.strict.json`, after `src/lib`, `src/types`, `src/contexts` and `src/hooks`. The 53 errors were nearly all values the database allows to be null reaching code that assumed they weren't; `QRCodeDialog`'s `as any` cast on its vault update is gone too, now that the update type-checks.

### Fixed
- **A paper whose authors are null no longer crashes the dashboard.** The column defaults to an empty list but allows null; with one such paper in the library, the whole dashboard showed `// something_went_wrong`. Lists, cards, the table, related papers, the view dialog, search in sections and on public vaults, and the add-from-library picker now treat null authors as none.
- **An access request without a date no longer shows 1 January 1970** in vault settings; it shows no date.
- **Leaving fullscreen notes compares notes consistently.** The snapshot taken after a save is a string while the form's notes can be null, so a paper with no notes could look edited; both sides now count no notes as empty.
- The edit form's text fields get `''` rather than `null` for empty values, which React warns about, and null tag and vault colors are passed to styles as `undefined`. Nothing changes on screen.
## [2.19.34] - 2026-12-14

### Added
- **Rate-limit counters for the API** (refhub-io/.netlify#70). `take_api_rate_limit(bucket, max, window_ms)` counts one request in a bucket's fixed window, in `api_rate_limit_state`, and returns whether it's within the limit, the retry delay, and the count; the API uses one bucket per API key or signed-in user and cost class. It's a single `INSERT … ON CONFLICT` statement, so concurrent first requests for a new bucket can't collide (checked with 40 at once). The table and function are the API's alone: RLS on with no policy, and no privileges or `EXECUTE` for `anon` or `authenticated` (`test/sql/api-rate-limit.sql`). The generated types include both.

## [2.19.33] - 2026-12-13

### Changed
- **The domain types come from the generated database types** (#267). `Publication`, `Vault`, `Tag`, `VaultShare`, `Profile` and the rest in `src/types/database.ts`, and `RawVaultPublicationRow`, are now each a table's row as `Tables<'…'>` gives it, instead of hand-written copies; only deliberate narrowings are written by hand (reading state, the inbox's status and source, JSON columns with a known shape, and `Profile` without the hidden `email`). A paper now has separate types for a library record (`LibraryPaper`) and a vault copy (`VaultCopy`); `Publication`, what lists and dialogs show, is a library paper plus the fields a vault copy carries.
  - The hand-written types claimed some nullable columns were never null: a paper's `authors` and `publication_type`, a vault's and a tag's `color`, a vault copy's `created_by` and dates. The code that relied on that now handles null: the BibTeX key and author field, the paper form's author list, the health check's type-specific checks, the vault form's color, and the Codex's copy-to-paper conversion.
  - A cast added in 2.19.27 to bridge the two kinds of row is gone.

## [2.19.32] - 2026-12-13

### Changed
- **The Supabase CLI is pinned** (#267): `supabase@3.6.0` is an exact devDependency, and every script (`test/setup-local-db.sh`, `test/teardown.sh`, `test/dump-schema.sh`, `npm run types:gen`) and the SQL tests workflow run that copy through `npx supabase`, instead of `npx --yes supabase` fetching the latest release. The local stack, the migration history it records and the generated types now come from one known version, locally and in CI.

## [2.19.31] - 2026-12-13

### Changed
- **CI fails when the generated database types don't match the schema** (#267). The SQL tests workflow, which builds a fresh local database from `schema.sql` and the migrations, now regenerates `src/integrations/supabase/types.ts` from it (`npm run types:gen`) and fails if the committed file differs, whitespace aside. `CONTRIBUTING.md` and `test/README.md` say to regenerate the types with a migration.
- **The SQL tests workflow runs for every pull request, so it can be a required check.** One that changes nothing under `supabase/`, `test/`, `types.ts` or the workflow finishes in seconds without starting the stack; the others run the stack, the SQL tests and the types check. (A path filter on the trigger would leave such a pull request waiting forever for a required check.) Pushes to main stay filtered.

### Fixed
- **`types.ts` lacked the three access helper functions from 2.19.7** (`shared_vault_ids`, `member_vault_ids`, `editable_vault_ids`): regenerated. The check above found it.

## [2.19.30] - 2026-12-13

### Changed
- **Writes no longer guess which table a paper id is in** (#266). "All papers" lists a paper under its library record, or under a vault copy when the user can't read the record; the server says which with every entry (`is_library_record`), but the client dropped that and asked the database again before each edit, tag change, Drive link, sync and reading-state change. The list now keeps each entry's row (`rowsMap`), and the writes go straight to it.
  - `updatePublicationReadingState` takes the paper's row instead of looking it up; `findPaperRow` is gone.
  - `deletePapers` only removes a vault's copies (on a vault page), in one delete that names the vault, without a lookup first; "all papers" has deleted through `deletePlanned` since #338, so its library branch was unused.
  - The vault page's "last updated by" name looks the profile up by the account's id only. Its second guess, by the profile's own id, could never match: that id is a random key.

## [2.19.29] - 2026-12-13

### Changed
- **The dashboard's library logic is in hooks** (#266, splitting `Dashboard`). `useWholeLibrary` loads the whole library on first use (analytics, finding duplicates) and drops it after a change; `useLibraryPaperWrites` writes a listed paper's fields, tags, Drive link, sync changes and reading state to the row it's listed under (its library record, or a vault copy); `useLibraryDeletion` holds deleting from "all papers": leaving out papers from vaults shared with the user (with a note), reading which vaults the rest are in, and carrying out the chosen deletion.
  - The pending deletion is one list instead of a single paper and a bulk list.
  - The page no longer needs any `react-hooks/exhaustive-deps` exceptions (it had four), and a stale comment about `fetchData` is gone.
  - `Dashboard` goes from 617 to 465 lines.

## [2.19.28] - 2026-12-13

### Changed
- **The vault settings form is a hook of its own** (#266, third and last slice of splitting `VaultDialog`). `useVaultSettingsForm` holds the vault's name, category, tagline, abstract, color, visibility and public slug: it starts over from the vault (or empty, with a palette color, for a new one) each time the dialog opens, tracks whether anything is unsaved, checks the slug is free while typing, keeps a fork public, and builds what saving sends, with the next free slug for a public vault. `VaultVisibilityPicker` and `VaultPublicLinkField` are the visibility buttons and the public link. The dialog keeps the tabs, the save and close flow and its prompts.
  - The "copied" tick's timer is now cleared when the link field goes away.
  - `VaultDialog` goes from 823 to 488 lines; from 1,704 before this split.

## [2.19.27] - 2026-12-13

### Fixed
- **A forced relationship rescan no longer suggests a relationship you just approved.** The vault settings' relationships tab checks its scans against the vault's relations, loaded when the dialog opens; approving a suggestion added the relation but not to that list, so a force_rescan suggested the same pair again, and approving it then failed with "Already linked". An approved relation now joins the list.

### Changed
- **The vault settings' relationships tab is a hook of its own** (#266, second slice of splitting `VaultDialog`). `useVaultRelationshipScan` loads the vault's own papers and relations, runs the scan (progress, the force-rescan offer, the failed count, and the toasts saying why nothing new turned up), and approves and dismisses suggestions; it starts over for another vault or when the dialog closes. The dialog keeps the close prompts.
  - The vault's papers are fetched as the generated row type, not `any`.
  - `VaultDialog` goes from 1,024 to 823 lines.

## [2.19.26] - 2026-12-13

### Fixed
- **Handling access requests no longer saves the vault's settings.** In the vault settings dialog, the access requests' refresh, approve and reject buttons were plain buttons inside the settings form, so each click also submitted it: it saved the vault's settings, including any unsaved edits, and after an approval the request stayed listed. They're `type="button"` now.

### Changed
- **The vault settings' sharing is split out of `VaultDialog`** (#266, first slice of splitting `VaultDialog`). `useVaultShares` (who the vault is shared with; share, change role, remove), `useIncomingAccessRequests` (the owner's pending requests, live; approve, reject) and `useShareUserSearch` (the user suggestions) hold the logic; `VaultShareSection` and `VaultAccessRequestsSection` the two sections.
  - The share box's typed text, picked user and role now start empty each time the dialog opens, and adding a share no longer disables the dialog's save button while it runs.
  - `AccessRequest` is the generated `vault_access_requests` row plus its display name.
  - `VaultDialog` goes from 1,704 to 1,024 lines.

## [2.19.25] - 2026-12-13

### Changed
- **The paper dialog's form state is a hook of its own** (#266, fifth and last slice of splitting `PublicationDialog`). `usePublicationForm` holds the form's fields, the comma-separated lists as typed, the chosen tags and which fields the user has edited; takes a change made elsewhere into every field not edited here; and asks before leaving the page with edits. `src/lib/publicationForm.ts` has the pure parts: the empty form, a paper's form, merging a change from elsewhere, and splitting the lists.
  - The 33 form fields were written out three times (the empty form, the reset to a paper, and one `if` per field for changes from elsewhere), and the list splitting three times; each is written once now.
  - Saving, closing and the unsaved-changes and pending-suggestions prompts stay in the dialog. Its open/switch reset stays after the relationship suggestions hook, so their effects keep running in the same order.
  - Removed two refs that were written but never read (`isInitialLoadRef`, `publicationRef`).
  - `PublicationDialog` goes from 1,227 to 926 lines; from 1,833 before this split.

## [2.19.24] - 2026-12-13

### Fixed
- **Closing the paper dialog no longer looks up the paper's citations.** Closing clears the dialog's paper but not its form, and the effect that fetches a *new* paper's citations as soon as its DOI is typed took that for a new paper with a DOI: every close of a paper with a DOI sent a Semantic Scholar lookup through the API. When the paper was reopened, that result was turned into suggestions again, so relationship suggestions discarded at the "pending suggestions" prompt came back. The early fetch now only runs while the dialog is open.

### Changed
- **The paper dialog's relationship suggestions are a hook of their own** (#266, fourth slice of splitting `PublicationDialog`). `useRelationshipSuggestions` holds the suggestions, the check_relationships check, approving (adds the relation) and dismissing, and a new paper's early citation fetch matched once it's saved. The dialog resets it when it opens or switches paper, and clears it when the user discards pending suggestions.
  - `PublicationDialog` goes from 1,352 to 1,227 lines.

## [2.19.23] - 2026-12-13

### Changed
- **The paper dialog's fullscreen notes editor is a component of its own** (#266, third slice of splitting `PublicationDialog`). `FullscreenNotesEditor` holds the editor's header (last-saved time, save, exit), the write and preview tabs, and the timer that keeps "saved … ago" current. Saving, leaving with unsaved notes, and Ctrl+S stay in the dialog, which shares them with the main form. What the editor shows and does is unchanged.
  - `PublicationDialog` goes from 1,466 to 1,352 lines.

## [2.19.22] - 2026-12-13

### Changed
- **The paper dialog's Google Drive PDF field is a component of its own** (#266, second slice of splitting `PublicationDialog`). `DrivePdfField` holds the link input, the upload button and its progress, and the setup and error messages; `useGoogleDriveStatus` checks whether Drive is ready each time the dialog opens, as before (and not again when the fullscreen notes editor hands back to the dialog). The link stays in the dialog, which saves it with the paper. The link fields' open-in-new-tab button is `OpenLinkButton`.
  - The upload's "uploaded!" reset timer is now cleared when the field goes away.
  - `PublicationDialog` goes from 1,611 to 1,466 lines.

## [2.19.21] - 2026-12-13

### Changed
- **One copy of the paper forms' type-specific fields** (#266, first slice of splitting `PublicationDialog`). The edit dialog and the manual-entry form in `AddImportDialog` each spelled out the same 14 BibTeX fields that only some publication types have (editor, publisher, booktitle, school, issn…), each with its own list of types. `TYPE_FIELDS` in `src/lib/publicationTypeFields.ts` lists them once, and `PublicationTypeFields` renders them for both forms.
  - The manual-entry form's inputs now have labels tied to them (`manual-` ids), and its editor placeholder and the type field's hint match the edit dialog's.
  - `PublicationDialog` goes from 1,833 to 1,611 lines, `AddImportDialog` from 1,028 to 914.

## [2.19.20] - 2026-12-13

### Fixed
- **`supabase migration up` works on a local database set up by `test/setup-local-db.sh`.** The script loads `schema.sql` as a synthetic `00000000000000` migration and moves the migrations baked into it aside, but left the database's migration history that way: an entry with no file once the script finished, and the baked-in migrations not recorded. `migration up` then refused to run, so a new migration could only reach a local database by hand or by bootstrapping again (which wipes the seeded data). The script now records the history as the repo's once the files are back: every migration file applied, no synthetic entry. Local only; nothing in production changes.

### Changed
- **New migrations no longer have to be listed in `test/setup-local-db.sh`.** Every migration since the last production dump had to be added to `POST_DUMP_MIGRATIONS` by hand, or the local database silently lacked it. `schema.sql` now starts with the last migration it contains (`-- refhub: production schema through migration <version>`), and the script applies every later migration on top. Only the three migrations that create things outside the public schema, which a dump never holds, stay listed (`NON_PUBLIC_MIGRATIONS`).
- **`test/dump-schema.sh` refreshes `schema.sql` from production.** It runs `supabase db dump --remote` and writes that first line from production's migration history. It refuses if production has a migration the repo lacks, or if one is applied while it runs.

## [2.19.19] - 2026-12-13

### Fixed
- **Leaving a vault page closes its live connection** (#266). The vault content provider was mounted around the whole app and never let go of the last vault it opened, so that vault's realtime channels stayed subscribed on every other page for the rest of the session. The vault page now mounts the provider itself: leaving the page closes them, and switching vaults keeps the one provider, as before.
  - The provider opens on the page's vault, so a vault already in the cache shows on the first render, then loads once.

## [2.19.18] - 2026-12-12

### Changed
- **The vault page's content lives in the React Query cache** (#265, #266). `VaultContentContext` kept the vault, its loaded papers, tags, tag links, paging, shares and stored PDFs in its own state, and saved a copy to the query cache for return visits. They're now one thing: the content is read from the cache, per user and vault, and every change (loads, realtime events, edits and their rollbacks) is written to it.
  - Switching vaults no longer restores or clears a copy: each vault has its own entry, and a vault with none starts empty. A load, or a realtime event, for one vault can only change that vault's content.
  - Removing papers no longer drops the vault's cached content: it's the live content now, and the removal already updates it.
  - What the page shows and does is unchanged; return visits and reloads still show the vault at once.

## [2.19.17] - 2026-12-12

### Changed
- **One copy of the delete- and archive-vault confirmations** (#266, fourth slice). The vault page and the dashboard each had their own: the same two dialogs, each asking for the vault's name. `VaultRemovalDialogs` holds them; each page passes in what follows (the vault page leaves a vault it deleted, and refreshes its own vault when archived; the dashboard closes its settings dialog).
  - The vault page's delete confirmation now also lists "all shares, access requests, and collaborator permissions", as the dashboard's did.
  - `VaultDetail` goes from 1,037 to 930 lines, `Dashboard` from 737 to 617.

## [2.19.16] - 2026-12-12

### Changed
- **The vault page's paper and tag actions are a hook of their own** (#266, third slice of splitting `VaultDetail`). `useVaultPaperHandlers` holds what the page does to its papers and tags: reading state, saves, creating papers (by hand, from Semantic Scholar, by import), relationship suggestions, sync and health-check patches, removals, and tag edits. They write through the shared vault operations as before. `VaultDetail` goes from 1,255 to 1,037 lines; what each action does is unchanged.

## [2.19.15] - 2026-12-12

### Changed
- **A vault's header comes from one cached query, on both vault pages** (#266, second slice of splitting `VaultDetail`). The vault page and the public page each fetched the favorite and fork counts, the owner's name and the fork source themselves. `useVaultHeaderInfo` does it once per vault, cached: a return visit shows the header at once, and favoriting updates the count without asking again.
  - Opening another vault starts its header from nothing, instead of showing the last vault's counts until the new ones arrive.
  - On the public page, the last update's author is the owner's name from the header when it's the owner, as before.

## [2.19.14] - 2026-12-12

### Fixed
- **Someone whose access was removed after an approved request could never ask again, and saw the vault empty.** Approving a request adds a share and marks the request approved; removing the share left the request approved. A user has one request per vault, which only the owner can change. Meanwhile the vault page counted the approved request as access, so it opened the vault, without its papers, since the database reads them through shares.
  - Removing a share now clears that person's approved request (a trigger, so it holds for the app, the API and the CLI), and requests already left that way are cleared by the migration (`20261221000000_revoked_share_clears_request.sql`).
  - An approved request no longer counts as access on its own: access comes from the share, as the database decides.
  - After the share is removed, the person sees the request-access screen again (on a protected vault) and can ask again.
## [2.19.13] - 2026-12-12

### Changed
- **The vault page's access screens and access requests are their own parts** (#266, first slice of splitting `VaultDetail`).
  - `useVaultAccessRequest` holds whether the user has a request pending, for which role, and asking for access. The two request buttons (request access on a protected vault, request edit on a public one) were two copies of the same logic.
  - `VaultAccessScreens` holds the screens shown instead of a vault: the check failed, not found, request pending, request access, access denied.
  - `VaultDetail` goes from 1,560 to 1,293 lines. What the screens show and do is unchanged.

## [2.19.12] - 2026-12-12

### Changed
- **Strict TypeScript for `src/contexts` and `src/hooks`** (#269, phase 2a), with no `no-explicit-any` or `exhaustive-deps` disables left in either.
  - **Keyboard shortcuts** (`useHotkeys`) read their handlers when a key is pressed, so they always see the latest state, and register again only when the shortcuts themselves change. Callers no longer pass a dependency list.
  - **Related papers** are formatted with `formatVaultPublication`, the same as every other list, instead of a hand-copied field list.
  - **Realtime handlers** on the vault page type their records; an empty insert or update is skipped instead of throwing.
  - **The graph layout** also starts when its input first arrives, not only when the graph changes.

## [2.19.11] - 2026-12-12

### Removed
- **`pageCache`, the second cache** (#265). Its last user, the vault page's snapshot of what it last showed (`VaultContentContext`), now lives in the React Query cache, per user and vault (`src/lib/vaultContentCache.ts`).
  - Switching back to a vault still shows it at once while it fetches the current content.
  - A reload now shows it at once too: the persisted query cache keeps it, for the same user only.
  - Signing out or switching user clears one cache instead of two.

## [2.19.10] - 2026-12-12

### Changed
- **Vault access checks use the shared query cache** (#265). `useVaultAccess` kept its answer in its own state and in `pageCache`, with a ~275-line effect. The check is now a plain function (`checkVaultAccess`, same rules) behind a cached query keyed by the signed-in user and the vault.
  - Components showing one vault share a single check: the vault page and its content no longer check twice, and retrying one retries all.
  - A return visit shows the cached answer at once and checks again in the background, as before.
  - Another user, or another vault, starts from `loading`; a failed first check is an `error` with one toast, never cached; a failed background check keeps the answer shown; realtime changes to the vault, its shares or its requests check again.
  - `refresh()` now keeps the current answer on screen while it checks, instead of flashing the loader.
  - `pageCache` loses its `vault-access` entries.

## [2.19.9] - 2026-12-12

### Changed
- **The Codex and the researchers directory use the shared query cache** (#265). Each page kept its cards in its own state and saved the unfiltered first view to `pageCache`. They now read React Query: `useCodexVaults`, `useCodexTopicSuggestions` and `useResearchers`, cached by search, category or sort.
  - A return visit shows the cards at once and refreshes them in the background, for any search, not only the unfiltered view.
  - A new search keeps the cards shown until its own arrive.
  - A change to a public vault reloads the Codex pages shown, once things settle, as before.
  - `pageCache` loses its `codex` and `users` keys; the vault-access and vault-content entries are next.

## [2.19.8] - 2026-12-12

### Removed
- **Dead page-cache keys** (#265). The dashboard cleared its `pageCache` entry after edits and deletions, but nothing has written that entry since 2.19.2, when the dashboard moved to the shared query cache. The two calls and the unused `'dashboard'` and `'sidebar-vaults'` keys are gone; `clearPageCache` only deletes the entry, so nothing changes.
## [2.19.7] - 2026-12-12

### Changed
- **Vaults and their papers are cheaper to read** (#295 follow-up). Access rules, same as before, checked once per query instead of once per row:
  - `vaults`' "shared with you" policy called `user_can_access_vault()` for every vault row a query touched, and every other policy that looks at vaults paid for it. `vault_publications`' policies joined vaults and shares for each paper.
  - The vaults each rule allows are now worked out once per query by helpers whose conditions are the old policies' own (`shared_vault_ids()`, `member_vault_ids()`, `editable_vault_ids()`).
  - Checked for every one of the scale data's 1,506 users and a signed-out visitor: exactly the same vaults, readable papers and editable papers. `test/sql/vault-policies.sql` pins the rules, and passes against the old policies too.
- **`fill_display_fields()` is PL/pgSQL**, with the same results: it returns at once when a paper has no copies to fill from.
- On the scale data, as the demo user (median of 5): a vault's first page 149 to 34 ms; the dashboard's 504 to 373 ms; its tag counts 143 to 82 ms; a Codex topic's papers 274 to 143 ms and its summary 334 to 153 ms. In the browser, first rows: own vault 1.2 to 0.8 s, dashboard 1.3 to 1.1 s, Codex topic 1.2 to 0.9 s.

## [2.19.6] - 2026-12-12

### Changed
- **The dashboard shows its first papers sooner** (#295 follow-up). Measured on the scale data's 2,010-paper library, against a production build: first rows went from 1.7 to 1.2 s, and from 12 requests to 10.
  - `library_entries()` reads the copies once, and finds the library papers they copy with `= ANY (array)` instead of `IN (subquery)`. The subquery was planned as a nested loop over papers × copies (250 ms).
  - The tag counts, and "select all" with no search or filter, no longer build every paper's JSON, which nothing tests there. Tag counts went from 700 to 190 ms on the server.
  - `list_library_papers()` returns the page's stored Drive PDFs, as `list_vault_papers()` does. The dashboard used to fetch them in a second round of requests once the page had arrived.
- **Codex topic lists load alongside the topic's summary.** They waited for its totals, which held the first rows back by the summary's whole round trip. First rows: about 1.7 to 1.3 s.
- **The public vault page makes 11 requests, not 14.**
  - The last update comes from `get_vault_meta()`, which already returned it.
  - When the owner made the last update, the owner's name is reused instead of fetched again.
  - The access check uses the vault the page already read by its slug instead of reading it again by id (`useVaultAccess`'s new `knownVault`). Refreshes still read it.
- **Tighter performance budgets** for these pages (`test/perf/budgets.json`), re-measured with this release and 2.19.4: the dashboard needs 10 requests and 1.3 s to its first rows, a Codex topic 10 and 1.2 s, the signed-out public vault page 11 and 0.75 s.

### Fixed
- **`types.ts` listed a `zz_parity_fixture` table** that isn't in the schema: a local test table, picked up by a types regeneration in 2.16.0.

## [2.19.5] - 2026-12-12

### Removed
- **`get_library()`, `get_vault_content()` and `get_codex_topic()`** (#295, step 6). They loaded a whole library, vault or Codex topic in one call. Every list pages from the server now, and nothing in the app has called them since 2.15.1 and 2.16.0. The helpers they shared with the paging functions stay. Migration `20261218000000_drop_full_load_functions.sql`; `test/sql/full-load-functions-dropped.sql` checks it.

### Changed
- **Tighter performance budgets** (`test/perf/budgets.json`), re-measured on the scale data. The paged pages now send 4 to 26 KB over the wire, down from up to 575 KB: the dashboard went from 473 KB to 22 KB. Against #275's targets (about 10 requests, 500 KB and 1.5 s per page), every page is far under on size. Request counts are over on the vault pages (14 to 20), the dashboard (12), the inbox and Codex topics (11), explained in the budgets' notes. First rows take about 1.7 s on the dashboard and Codex topics, and 0.6 to 1.1 s elsewhere.
- **`npm run perf:check` measures a production build** (`vite preview`) instead of the dev server. Pages load on demand since 2.19.0, and the dev server compiles each page's code on its first visit, which added 0.5 to 1 s to the timings.
## [2.19.4] - 2026-12-12

### Changed
- **Notifications load once and stay current across pages** (#236). Every bell fetched the latest 50 notifications and opened its own realtime channel when it mounted, so each page change fetched them again and reopened the channel. The bell now reads a shared cached query (`['notifications', userId]`), kept current by one realtime channel per user that closes when no bell is left. A page change within 30 seconds doesn't fetch again. The unread count is worked out from the list instead of being tracked separately.

## [2.19.3] - 2026-12-12

### Removed
- **The browser's copies of the server's list rules** (#295, step 6). Every paper list now pages from the server: the vault page, the public page, all papers, smart collections, the inbox's candidates and Codex topics. The browser versions of the rules had no callers left:
  - `PublicationList`'s unpaged mode, with its search, `applyFilters` and `comparePublications`;
  - the "all papers" builders (`buildAllPublications`, the tag and vault map builders, `mergeMissingDisplayMetadata`);
  - the old Codex topic matching (`fetchCodexTopic`, `matchPublicationsForTopic`, `buildCodexCorpus`, `deriveRelatedTopics`, `applyTopicFacets`, `countNewInLastDays`);
  - `PublicationList`'s `onNeedsVaultMap`, unused since 2.15.0.

  About 1,000 lines go, with the tests of the removed rules; the server's SQL tests cover those rules now. `formatLibraryCopy`, `buildEntryIdResolver`, `sortTopicMatches` and the topic and slug helpers stay.

## [2.19.2] - 2026-12-07

### Fixed
- **The cached vaults, profile, inbox and tags weren't used after a reload** (#236). They're kept in IndexedDB, but the restore started after the first render, and every query had already fetched by the time it finished, so a reload fetched them all again. The app now holds queries until the restore is done (`PersistQueryClientProvider`). Reloading the dashboard went from 15 requests to 7.
- **The dashboard fetched the vaults twice.** It read the vaults, shares and tags itself as well as through the shared cached queries every other page uses. It now uses only the shared ones (`useLibraryScope`), whose vault actions already refresh them: 4 vault requests and 2 share requests on a first load became 2 and 1.

## [2.19.1] - 2026-12-07

### Changed
- **Paper lists load faster: the notes renderer loads when notes are shown** (#236). Markdown, LaTeX and code highlighting (about 240 KB compressed) came with every page that lists papers, though a card renders its notes only when expanded. The renderer now loads the first time notes are shown: an expanded card, a paper's view or edit dialog, or the help overlay. Until then the text shows as written (`LazyMarkdownRenderer`). On `main` before 2.19.0, the first load drops from 559 KB to 320 KB of compressed JavaScript; with 2.19.0's per-page loading, paper pages no longer carry it.

## [2.19.0] - 2026-12-07

### Changed
- **refhub opens about three times faster on a slow connection** (#236). Measured on a production build, throttled to "fast 3G" with a 4× slower CPU: the landing page and the Codex first paint after about 2.0 s, down from 5.8 s and 6.2 s.
  - **Each page loads its own code when opened.** Every visitor used to download all 21 pages first. The rest load in the background once the browser is idle, so moving between pages stays instant. A chunk gone after a deploy reloads the page, as for the other lazy parts.
  - **Markdown, LaTeX and code highlighting** came with the first load because the keyboard help overlay, on every page, imported the renderer. It now loads when the overlay opens, or with the pages that show notes.
  - **The charting library** had its own chunk that also took in small helpers the whole app shares, so every page loaded it. It now comes with the analytics timeline.
  - **Result:** the first load downloads about 200 KB of compressed JavaScript instead of about 800 KB (the entry chunk: 60 KB instead of 559 KB).
  - **Fonts** are linked from the page head with preconnects, instead of an `@import` in the stylesheet, so they start downloading with the page. The arcade font loads only when the easter egg opens.
## [2.18.1] - 2026-12-07

### Fixed
- **Relationship labels read wrong from the other end.** A paper's relationships tab (a paper opened from a public vault or the Codex, or a shared paper) built the reverse label as "is … by": `is cites by`, `is extends by`, `is builds on by`, `is related by`. Each type now has its own reverse reading: Cited by, Extended by, Built on by, Contradicted by, Reviewed by; "Related" reads the same both ways.
- **The paper edit dialog's related papers** showed only the type, so a paper that cites this one also read "Cites". Each row now reads from the paper you're editing, with the same labels.

## [2.18.0] - 2026-12-07

### Added
- **Detach a shared paper into a copy of your own** (#298). A copy in your vault of a paper someone else owns follows it: their edits reach your copy, and yours reach theirs.
  - **Where:** the paper's edit dialog now says so (`// synced_with <owner>`), and offers **detach**, after a confirmation.
  - **What detaching does:** the copy gets a library record of its own, so nothing syncs in either direction afterwards. Its tags, notes, relations and sections stay; a PDF you stored on the shared paper is copied onto it.
  - **Afterwards:** the card shows `detached <date>`.
  - **Offered only** in your own vaults, outside forks and archived vaults (`detach_vault_publication()`, migration `20261217000000_detach_vault_publication.sql`).
## [2.17.0] - 2026-12-07

### Changed
- **One loader everywhere.** Pages showed five different loading states: a full-screen phase list with a progress bar (all papers, vault pages), a full-screen spinner (app start), a section loader (researchers, profiles), a pulsing logo (public vaults) and a bare spinner (Codex, Codex topics, inbox, smart collections). Paper lists had a sixth. Now all of them show the same `PageLoader`: the cycling spinner and a `// loading_<what>` line.
  - **Signed in,** it shows in the page's content area, with the sidebar in place (`PageLoadingShell`). Signed out, or before sign-in is known, it fills the screen.
  - **All papers** shows its page once your vaults and tags are in; the papers load in the list. Vault pages show theirs once the vault is in.
  - **While loading,** headers say "…" instead of "0 distinct papers" or "0 collections".

### Removed
- `PhaseLoader`, `Loader`, `FullScreenLoader` and `useLoadingPhases`, and the dashboard's and vault page's progress animation.
## [2.16.1] - 2026-12-07

### Fixed
- **A paper list that failed to load said nothing.** The paging added in 2.11–2.15 (vault pages, the public vault page, all papers, smart collections, the inbox's duplicate check, the delete dialog) passed `silent` to `handleError`. A failed page only went to the console, and the list stayed empty or stopped growing. These now show the error, like the rest of the app.
## [2.16.0] - 2026-12-07

### Changed
- **Codex topic pages load a page at a time** (#295, step 6). A topic's page loaded the topic's whole slice of the public corpus (`get_codex_topic()`: about 4 MB and 850 papers for the largest topics on refhub.io), and worked out the matches in the browser.
  - **The matching runs on the server now,** with the same rules: a tag or keyword equal to the topic, or notes mentioning it, and the public papers related to those.
  - **Each list loads 100 at a time:** the direct matches and "related via citation". Their search, filters and sorts run on the server.
  - **The header** (related topics, new in the last 30 days, curators) comes from one small call (`get_codex_topic_summary()`).
  - **"Why these matched"** counts every match, lists the ones loaded so far, and says how many are left.
  - **Compared with the old matching** on 5 topics (local data with tag, keyword and notes matches, up to 734 papers), the results were identical. Opening the largest local topic went from 2.4 MB to 283 KB, at the same speed (about 150–200 ms per call).

### Added
- **`list_codex_topic_papers()`, `get_codex_topic_summary()` and `codex_topic_matches()`** (migration `20261216000000_codex_topic_paging.sql`), callable signed out.

## [2.15.1] - 2026-12-06

### Changed
- **The app no longer calls `get_library()` or `get_vault_content()`** (#295, step 6). The dashboard's analytics and find duplicates read the whole library from the "all papers" pages, 500 papers at a time (`fetchWholeLibrary`), when you open them. On a local 917-paper library, opening analytics loads 2.8 MB, down from 4.9 MB.
- **The dashboard's analytics show every relation and count each paper's tags once.**
  - **Relations:** most are made inside a vault, between vault copies. The graph skipped those, since the copies aren't the papers "all papers" lists. Each end now counts as its paper.
  - **Tags:** the treemap counted every tag link, so a paper tagged in two vaults counted twice.

### Removed
- **Dead code:** `useAllPublications`, `fetchAllPublicationsData`, `fetchLibrary` and `fetchVaultContentRows`, which no page used anymore. The database functions are dropped in a later release, once every open tab runs this version.

## [2.15.0] - 2026-12-06

### Changed
- **Adding papers no longer loads your whole library** (#295, step 5), on the vault page or on "all papers".
  - **Duplicate checks** (a DOI lookup, a BibTeX paste or file, filling a manual entry from its DOI) ask the server for candidates (`library_match_candidates()`, from 2.14.0) and score those with the same code. A BibTeX file is checked 100 entries at a time. If the check fails, the papers can still be added, unchecked, with a warning.
  - **The "library" tab** lists your papers 100 at a time, with "load more", and searches on the server. Which vaults a paper is already in comes with its page; that query used to put every paper's id in one URL.
  - **The vault page no longer loads your library at all.** The vault chips and the edit dialog's vaults were the last things it was for. Those only ever listed the vault itself, which the page already knows.
  - **Measured** on a local 917-paper library: opening the add dialog loads 171 KB instead of the whole library (about 4.9 MB).

### Fixed
- **A duplicate could go unflagged in a library of papers with similar titles.** `library_match_candidates()` ranked candidates sharing the same words in no particular order: an identical "scale paper 1" could fall past the 100 candidates among hundreds of "scale paper N". Ties now break on an identical title, then every shared word (numbers too), then the closer title length (migration `20261215000000_library_match_ranking.sql`).

## [2.14.0] - 2026-12-06

### Changed
- **The inbox no longer loads your whole library** (#295, step 5). To flag duplicates and suggest a vault and tags for new items, it loaded every paper and compared each item with all of them. Now the server finds each item's *candidates*: papers sharing its DOI, a title word or an author's last name. The same scoring runs over only those. All new items are looked up in one call.
  - **Duplicates:** compared with the whole-library scoring on 184 test items (the seeded inbox, 150 altered copies of library papers, 30 unrelated papers), they were identical.
  - **Vault and tag suggestions:** identical too, except where the only thing in common was the year and the venue, with titles under 25% alike: 2 of the 4 seeded inbox items, both against LLaMA (also arXiv 2023). Those now get no suggestion.
  - **A known duplicate's title** after a reload comes from a lookup by id.
  - **Measured** on a local 917-paper library: opening the inbox went from loading the whole library (about 4.9 MB) to 207 KB, and 18 KB once its items are scored.

### Fixed
- **New inbox items could be scored against an empty library.** Scoring ran as soon as the items arrived, often before the library had loaded, and saved "no duplicate, no suggestion" for good. It now waits for the vaults and asks the server per item.

### Added
- **`library_match_candidates(items, limit)`** (migration `20261214000000_library_match_candidates.sql`), with text helpers that normalize as the browser's duplicate detection does: `biblio_normalize`, `biblio_title_words`, `biblio_last_name(s)` and `doi_normalize`.

## [2.13.0] - 2026-12-06

### Changed
- **Smart collections no longer load your whole library** (#295, step 5).
  - **Collections page:** every collection's count, and the "papers matched" total, come from one server call. A paper in two collections counts once.
  - **A collection's page:**
    - its papers load 100 at a time, its rules applied on the server with the list's own search and filters on top;
    - its tag counts cover the collection's papers;
    - "discover related" loads the chosen vault's papers when you pick it.
  - **Rules dialog:** the match count, and each rule's "narrows to", are counted on the server as you edit, once you stop typing.
  - **Measured** on a local 917-paper library: the collections page loads 28 KB, a 408-paper collection 187 KB. Both used to load the whole library (about 4.9 MB).

### Added
- **`library_filter_counts(filter_sets)`** (migration `20261213000000_library_filter_counts.sql`) counts how many papers match each set of rules, and how many match any of them. In the same migration, **`library_tag_counts()`** takes optional rules.

## [2.12.0] - 2026-12-06

### Changed
- **"All papers" loads a page at a time** (#295, step 4), like vault pages since 2.11.0. The dashboard loaded your whole library (`get_library()`) before showing anything. Now it loads 100 papers with their tags, vaults, relation counts and Drive PDFs, and more as you scroll.
  - **On the server:** search, filters and sorting run over the whole library (`list_library_papers()`, from 2.11.3). Totals ("917 distinct papers") and the tag counts cover the whole library, not the loaded papers. Select all (button or Ctrl+A) loads the remaining matches first.
  - **The whole library when needed:** analytics, find duplicates and the add dialog's duplicate check load it when you open them, once, until a change to your papers.
  - **Deleting:** the delete dialog reads which vaults the papers are in when it opens, instead of from the whole library.
  - **Tags** in the sidebar and filters come from a query of their own: your personal tags and your vaults' tags, as before.
  - **Measured** on a local 917-paper library: opening the dashboard went from about 4.9 MB to 200 KB, uncompressed.

## [2.11.3] - 2026-12-06

### Added
- **Database functions to page "all papers"** (#295, step 2b). Not used by the app yet: the dashboard moves onto them in the next step.
  - **What they do:** `list_library_papers()` builds the same list the browser builds today from `get_library()` (`buildAllPublications`), then searches, filters, sorts and pages it on the server. `library_paper_ids()` and `library_tag_counts()` are the library's counterparts of the vault paging functions.
  - **The list:**
    - one entry per library paper, its empty fields filled from its vault copies;
    - for a paper in a shared vault whose library paper you can't read, its newest copy stands in;
    - with each entry's tags, vaults, copies and relation counts.
  - **Parity:** compared with the browser's list for two seeded users, over 8 sorts and 11 searches and filters. Order, fields, tags, vaults and relation counts were identical (916 and 13 entries).
  - **Speed:** about 300 ms for a page of a 900-paper library, locally. `get_library()` takes about 380 ms for the same library, before the browser builds the list.
  - **Tests:** `test/sql/library-paging.sql`, 12 checks.
- **Shared vaults in the local seed** (`test/seed-shares.mjs`, run by `test/seed.sh`):
  - alex's private vault is shared with priya;
  - marcus's private vault is shared with alex;
  - priya has her own copy of one of alex's shared papers.

### Fixed
- **`test/seed.sh` failed on current local stacks.** Its scripts used a fixed service key that newer Supabase CLI stacks refuse ("No suitable key or wrong key type"). `seed.sh` now passes the running stack's own key; the scripts fall back to the old one.

## [2.11.2] - 2026-12-06

### Fixed
- **Vault settings → sections: papers past the first 1,000 couldn't be put in a section.** The editor loaded the vault's papers with a plain query, which PostgREST stops at 1,000 rows, silently. It now loads every paper, 500 at a time (`fetchAllVaultPapers`).

### Added
- **Search in the sections editor.** A `search_papers...` box finds papers to assign by title, author or venue, among sectioned and unsectioned papers. Without a search, it lists the first 50 unsectioned papers and says how many there are, instead of rendering hundreds of rows.

## [2.11.1] - 2026-12-06

### Changed
- **The public vault page (`/public/…`) loads its papers a page at a time too** (#295, step 3b), with the same database functions and rules as the vault page.
  - **`all_papers`:** 100 papers at a time, more as you scroll. Search, filters and sorting run on the server, with totals and tag counts for the whole vault.
  - **Curated view:** loads only the papers in a section, with their tags.
  - **Whole vault when needed:** analytics, "cite collection" and a paper's related papers load the whole vault when you open them.
  - **Measured** on a local 900-paper public vault, signed out: opening it went from about 4.2 MB to 370 KB, uncompressed. `get_vault_content()` is no longer called from the app; it's dropped in the last step.

## [2.11.0] - 2026-12-06

### Changed
- **A vault page loads its papers a page at a time** (#295, step 3a). Opening a vault loaded every paper, tag link and relation it has. Now it loads 100 papers with their tags and relation counts, and more as you scroll.
  - **On the server:** search, filters and sorting run over the whole vault. Totals ("899 items") and tag counts cover the whole vault, not the loaded papers. Select all (button or Ctrl+A) loads the remaining matches first.
  - **Loaded when opened:** analytics, the health check, the discover dialog, and the edit dialog's related-paper picker need every paper, so they load the whole vault when you open them.
  - **Realtime:** a paper added elsewhere appears at the top when the list shows everything newest-first. Otherwise, and for deletions and tag changes, the totals and tag counts refresh.
  - **Measured** on a local 900-paper vault: the vault's own data on opening went from about 4.2 MB to 350 KB, uncompressed. Your library still loads with it until #370 is merged.
  - Migration `20261211000000_vault_meta_counts.sql`: `get_vault_meta()` also returns the vault's paper count and its latest update.
  - The public vault page (`/public/…`) moves next (step 3b).

## [2.10.2] - 2026-12-06

### Added
- **Database functions to page a vault's papers** (#295, step 2a), in migration `20261210000000_vault_paging.sql`. Nothing calls them yet; the vault page moves to them in the next step.
  - `list_vault_papers()`: one page (100 by default) of a vault's papers, with that page's tag links, relation counts and stored PDFs, the total, and a cursor for the next page. Search, filters and sorting run in the database over the whole vault, with the browser's rules.
  - `vault_paper_ids()`: every matching id, for select all, export and bulk actions.
  - `vault_tag_counts()`: per-tag paper counts over the whole vault.
  - `get_vault_meta()`: the vault, its tags and its shares.
  - A `(vault_id, created_at, id)` index for the default order.
  - All run with the caller's own access, as `get_vault_content()` does, and signed-out visitors can page public vaults.
  - Checked against the browser's filtering and sorting on a 900-paper vault: 19 filter and search cases and 16 sorts give the same papers in the same order.

### Changed
- **`src/integrations/supabase/types.ts` is generated from the database schema,** with the new `npm run types:gen`, instead of being edited by hand. Hand edits had let it drift: it lacked the `user_provider_keys` table, and `vault_forks.original_vault_id` wasn't marked nullable.
## [2.10.1] - 2026-12-06

### Changed
- **Opening a vault no longer downloads your whole library** (#295, step 1). A vault page loaded the vault, then your entire library, only for the add, import and edit dialogs and the cards' vault chips: about as much again as the vault. The library now loads when one of those dialogs opens, or when the list shows the vault property or filters by vault. Locally, opening a 900-paper vault went from 9.0 MB to 4.2 MB (uncompressed).

## [2.10.0] - 2026-12-06

### Added
- **Fill a manual entry from its DOI** (part of #308). The add dialog's `manual` tab has a `fill_from_doi` button (or press Enter in the DOI field). It looks the DOI up as the `doi` tab does (CrossRef, then OpenAlex, then Semantic Scholar) and fills only the empty fields (title, authors, year, venue, volume, issue, pages, URL, abstract), never what's been typed. It warns if the paper looks like one already in your library.

## [2.9.0] - 2026-12-06

### Added
- **Relationship suggestions when adding a discovered paper** (#309). Adding a paper from the vault's discover dialog (related, references, citations or topic) now looks up its references and citations, and suggests `cites` relations to papers already in the vault, as the manual add form does for a DOI. The suggestions appear at the top of the dialog with `approve`, `dismiss` and `approve_all`. Pairs that are already related are skipped, including the link to the source paper that adding from the references or citations tab creates. A failed lookup just means no suggestions. Viewers see none.

## [2.8.2] - 2026-12-06

### Fixed
- **A page opened before a deploy went black when it loaded more code** (reported in Firefox, opening vault analytics on a public vault). Each deploy replaces the app's code files. A tab opened earlier asks for the old ones, which are gone, and GitHub Pages answers with its 404 page, so the import fails ("error loading dynamically imported module", or a MIME type error in Firefox). Nothing caught the error, so the whole app unmounted.
  - **Reload once:** a code chunk from an older build reloads the page, which picks up the current build. If the chunk still fails within a minute, the page doesn't reload again, so it can't loop.
  - **No black screens:** an error boundary around the app, and around each analytics panel, shows a message with a reload button instead of an empty page.
  - **Graph layout worker:** if its file fails to load, the layout runs in the page instead of spinning forever.

## [2.8.1] - 2026-12-06

### Changed
- **Public pages have their own property defaults.** Public vault pages (curated and `all_papers`) no longer show reading state, favorite marks or the vault badge by default, since a visitor has none of their own on someone else's papers and every paper is in that vault. Codex topic pages also hide reading state and favorites, but keep the vault, since their papers come from many vaults. Visitors can still turn any property on in the properties menu.

### Fixed
- **The curated view ignored the properties menu.** Its cards showed every property whatever was chosen in `all_papers`. It now has the same properties menu, and both views share one choice.
- Public pages keep that choice apart from the one for your own library, so neither changes the other.
## [2.8.0] - 2026-12-06

### Changed
- **Deleting a paper from all papers removes it from your vaults too** (#338). It used to delete only the library record. The paper's copies in your vaults stayed, and came back in all papers after a reload as papers of their own, once per vault.
  - **The confirmation lists the vaults** the paper is in, all checked: `// this_will_delete "…" from all_papers and from 2 vaults`, then `delete_everywhere`. Uncheck a vault to keep the paper there: `remove_from_1_vault` removes only the checked copies and keeps the paper in all papers.
  - **Shared vaults:** a vault someone shared with you as editor is listed, marked as removing the paper for everyone in it. One shared as viewer keeps its copy, and is listed as `stays_in … (view_only)`.
  - **Bulk delete** uses the same list, with the number of selected papers in each vault.
  - **Order:** copies are deleted first, and the library record only once every copy you can delete is gone. A failure part-way leaves the paper in fewer vaults, never as copies without a record.
  - Removing a paper from a vault page is unchanged: it removes only that vault's copy.
## [2.7.5] - 2026-12-06

### Fixed
- **The notification bell showed to visitors who aren't signed in**, on a public vault's curated and `all_papers` views. It opened an empty list, since notifications belong to a signed-in user. The bell now renders only for a signed-in user.

## [2.7.4] - 2026-12-06

### Fixed
- **Vault analytics on public vault pages showed no tag treemap** ("// no tags assigned yet") when the vault's papers carry only nested tags. The public page keeps only the tags its papers use, leaving out their parents, so there were no top-level tags for the treemap to start from. It now keeps each used tag's parents, up to the top level.

## [2.7.3] - 2026-12-06

### Fixed
- **Keyboard hints, consistent across the app:**
  - **Search shortcut everywhere there's a search box.** Ctrl+K (⌘K on a Mac) is documented as a global "focus search", but only worked on paper lists and researchers. It now also focuses the search on the Codex, smart collections and a public vault's curated view. Every search box shows the same hint, from one config entry (`useFocusSearchShortcut`, `SearchKbdHint`).
  - **No more ⌘ on Linux and Windows.** The researchers page drew its own ⌘K badge on every platform; it now uses the standard hint (Ctrl+K, or ⌘K on a Mac). Hint tooltips showed the raw combo ("Meta+K"); they now match the hint.
  - **Bound keys without a hint now have one:** `o` (vault settings) on the `vault_settings` button, and `j`/`k` (navigate) in the inbox. The help button's `?` hover hint is now a standard key hint.
  - **Help center:** "copy shortcuts" copies keys as displayed (Ctrl+K), not raw combos (Meta+K). The papers footer shows `Del`, not `del`.
## [2.7.2] - 2026-12-06

### Fixed
- **Curated sections on a public vault page listed every tag in the vault under each paper.** The curated view passed the vault's whole tag list to every card as that paper's tags, so a paper with 3 tags in a vault with 280 showed all 280. Each card now shows only its own tags, as the `all_papers` view already did.

## [2.7.1] - 2026-12-06

### Fixed
- **Relationship suggestions listed relations the paper already had.** Two causes:
  - **Duplicate copies.** A vault can hold two copies of a paper, for example after a large import. A suggestion could match one copy while the existing relation pointed at the other, so the id check missed it. A suggestion now counts as existing if the paper is related to the same paper by id, DOI, or a strict title/author/year match (the app's duplicate rule).
  - **Stale list.** Suggestions were checked against the paper's relations only when built, and kept while the dialog stayed open. Relations that loaded later, or were added meanwhile, didn't remove them. The list is now checked against the current relations whenever they change. This also applies to the "unreviewed suggestions" prompt on close, and to `approve_all`.
  - The vault-wide relationship scan uses the same check.

## [2.7.0] - 2026-12-06

### Changed
- **Vault analytics graph on a dense vault** (800 papers, 4,000 relations), part of #213:
  - **A real layout.** The graph ran none: each connected group of papers was pinned to a small circle, so a large group stacked its papers on top of each other. Papers are now placed by a force-directed layout (many-body repulsion, link springs, collision avoidance). It's computed once, in a background worker with a `laying_out_n_papers` progress bar, then pinned, so panning and zooming do no layout work. The same graph reuses its layout for the rest of the session.
  - **Labels by zoom.** Paper labels appear as you zoom in, each from the zoom at which it can't overlap the label of a better-connected paper, and are drawn above nodes and edges. Relation-type labels show only for the hovered paper's edges, instead of all 4,000 at once.
  - **Hover** highlights a paper's neighbourhood, with its labels and arrowheads, and fades the rest.
  - **Node size** shows how many papers a paper is related to, and nodes no longer grow past that size as you zoom in.
  - **Relation-type filter:** click a type in the legend to hide or show its edges. The legend shows each type's count. Hiding a type keeps every paper where it is.
  - **Cost:** about half the main-thread work while zooming, and a quarter while panning. Edges are drawn in one stroke per colour instead of one draw call (and one label) each.
- **Timeline:** every bar is the same colour. The shading by count repeated what the bar's height already shows.

## [2.6.2] - 2026-12-06

### Fixed
- **Vault health check on a large vault** was slow to open, laggy to scroll, and froze while applying, with no sign of progress.
  - **Opening:** the scan blocked the page before the dialog appeared: 5.5 s for 900 real papers, and 37 s when they all share a year. The dialog now opens at once with `scanning_n_papers...`, and the report is ready in 0.5 s (1.1 s for one year). Duplicate detection skips pairs that can't reach the threshold, using exact bounds from the author and year scores and from the titles' character counts, before the costly edit distance. It finds exactly the same pairs as before. This also speeds up the duplicates dialog.
  - **Report:** it rendered every issue (7,223 rows for 900 papers). It now lists the first 50 papers per issue type, with `show_all`, and renders only the rows on screen.
  - **Applying:** 150 papers (900 fields) had saved only 100 after 15 minutes, with the page taking about 4 s to respond. The same 150 now save in 2 s, and 450 papers (2,700 fields) in 4 s, with the page responsive throughout. The scan no longer re-runs every time a saved paper changes the vault: it runs only for the report. Papers are saved four at a time, with one update to the vault page at the end. Realtime updates from a bulk edit are applied together, at most every 100 ms.
  - **Progress:** while applying, the dialog shows a progress bar and `applying_n_of_m_papers`. Close is disabled until it finishes.
  - **Review:** renders only the rows on screen (above 200 rows), and has `select_all` / `select_none`.

## [2.6.1] - 2026-12-06

### Changed
- **`researchers` and `smart_collections` now match the design of `the_codex` and `inbox`** (#235): a hero with a pill badge, a gradient title, a `//` subtitle and a stat row, in each page's sidebar colours (researchers rose→pink, smart collections purple→pink). Search and sort sit in a band under it.
  - **researchers:** cards have an accent strip, and the papers, vaults and public counts are colour-coded tiles.
  - **smart_collections:** each collection's card takes its own colour (strip, icon tile, match count), and its rules show as chips. The hero counts collections, rules and distinct papers matched. With no collections yet, the page explains them and offers `new_collection` instead of staying blank.
  - Matches are worked out once per change rather than on every render.

## [2.6.0] - 2026-12-06

### Added
- **Copy papers out of vaults you can only view** (#339). On a vault shared with you as viewer, or a public one:
  - the paper's view dialog has a `copy_to_vault` picker that lists only vaults you can add to (yours, and shared ones you edit);
  - paper cards can be dragged onto those vaults in the sidebar.
  
  The copy is a new paper of your own, made through `create_vault_publication()`: its bibliographic fields, no notes, tags or reading state, and nothing tied to the source owner's record, so their later edits or deletes never reach it. "Already in that vault" means the same DOI, or the same title without one. Copying from vaults you can edit is unchanged. New `test/sql/viewer-copy.sql`.

## [2.5.11] - 2026-12-05

### Fixed
- **The loading screen no longer cuts its phase list off halfway** (#347). The dashboard and vault page loaders now mark every phase green, fill the bar, and hold that for 400 ms before showing the page. On a fast load, the vault page's loader used to vanish with 2 of its 5 phases done, and the dashboard's flipped its last phase green in the same frame it disappeared. Cold loads take about 0.4 s longer; cached loads never show the loader.

## [2.5.10] - 2026-12-05

### Changed
- **Tag links' row-level security is much cheaper; the rules are unchanged.** Migration `20261208000000_publication_tags_rls_helpers.sql`.
  - **Before:** `publication_tags`' two policies checked each row with subqueries over `vault_publications`, `vaults`, `vault_shares`, `publications` and `vault_papers`. Those tables have row-level security of their own, so every row's check set off theirs too: over 2,300 subplans in one plan. A 900-paper vault with 11,000 tag links pushed parallel tag writes through the API past the 8 s statement timeout.
  - **After:** each branch of each policy calls a `SECURITY DEFINER` helper with the same condition (`publication_tag_canonical_readable`, `publication_tag_vault_paper_readable`, `publication_tag_canonical_writable`, `publication_tag_vault_paper_writable`, `publication_tag_tag_allowed`).
  - **Measured as the user, on a 900-paper vault:**
    - reading one paper's links: 26 ms → 1.5 ms;
    - deleting one paper's links: 61 ms → 8.6 ms;
    - the API's tag updates, 5 at a time: median 492 ms → about 200 ms, worst 1.65 s → about 0.3 s.
    
    Bulk reads of many papers' links are about the same: a policy still checks each row.
  - **Who may read or write a tag link is exactly as before.** New `test/sql/publication-tags-access.sql` pins the rules, and a row-by-row comparison of the old and new policies found no difference.

## [2.5.9] - 2026-12-05

### Fixed
- **BibTeX import kept only braced or quoted values.** `year = 2026`, `volume = 12`, `number = 3`, and macros such as `month = apr`, were dropped by the add dialog's `parse_bibtex` and inbox capture. `src/lib/bibtex.ts` now reads values braced, quoted or bare, joined with `#`, with nested braces and braces inside quotes, and still turns LaTeX accents into Unicode. Kept in step with the API's parser (refhub-io/.netlify 2.17.0), with the same test cases.
- **BibLaTeX names:** `date` gives the year when there's no `year`, `journaltitle` the journal, and an arXiv `eprint` the URL when there's no `url`.

### Added
- After parsing, the toast lists the fields refhub has no place for (`address`, `month`, `note`, ...) instead of dropping them silently (`parseBibtexWithSkipped`, `describeSkippedFields`).
## [2.5.8] - 2026-12-05

### Fixed
- **A vault page went blank** ("can't access property startsWith, e is null") when it held a paper tagged with a nested tag whose top-level tag had no colour. Tags made through the API or CLI can be saved without one, since `tags.color` is nullable, and the tag colour helpers assumed a string. A missing colour now shows the database's default (`#6366f1`) in tag badges, the tag picker, the tag manager and the analytics treemap.

## [2.5.7] - 2026-12-05

### Fixed
- **Vault editors can change and delete any of the vault's relations,** not only ones they created. Migration `20261207000000_relations_editor_writes.sql`. Until now, only a relation's creator could change its type, and only the creator or the vault owner could delete it. In the web app, an editor's change or delete on someone else's relation was silently ignored. The API allowed it, and now runs these writes under RLS (refhub-io/.netlify#49), so the database decides for both. Archived vaults stay read-only. An update can no longer change who created a relation (new `publication_relations_keep_created_by` trigger).

## [2.5.6] - 2026-12-05

### Fixed
- Profile settings → `api_keys`: the "API key revoked" and "API key deleted" toasts sat between the `active_keys` header and the list, sticking out past the card's padding. They now appear inside the list, lined up with the keys.

## [2.5.5] - 2026-12-05

### Added
- **Your own Semantic Scholar and OpenAlex keys** (refhub-io/.netlify#31): profile settings → `api_keys`, a new `discovery_provider_keys` section below refhub's own API keys.
  - Paste a key and refhub checks it with the provider before saving.
  - The section shows whether discovery is using your key or refhub's shared one, and why a saved key is failing (rejected, or at its own rate limit; the shared key covers in the meantime). Keys can be replaced or removed.
  - Only a key's last four characters are ever shown, and the field is a password input that's cleared after saving.
  - The API (`.netlify` 2.12.0, refhub-io/.netlify#69) uses the key for all your discovery requests, from the app, the CLI and your API keys.

### Deploy
- Apply migration `20261206000000_user_provider_keys.sql` **before** deploying API 2.12.0. It adds `user_provider_keys`, which only the API's service role can read: RLS is on with no policies, and `anon` and `authenticated` have no grants. `test/sql/user-provider-keys.sql` checks this, and runs in the SQL tests workflow.
- The section says "not available" until the API has `PROVIDER_KEY_SECRET`.

## [2.5.4] - 2026-12-05

### Changed
- Public vault pages (`/public/<slug>`) are served with a 200 and their own title, description and link-preview tags (#319). GitHub Pages used to answer them with `404.html` and a 404, and with the same title as every other page. The deploy writes one file per public vault (`scripts/prerender-meta.mjs`, `npm run prerender:meta`): the built shell with that vault's head, and an empty root, since the app renders the vault itself. Only the vault's name and description go into the file. It reads signed out, with the public key, so it writes exactly the vaults a signed-out visitor can open. If the database can't be reached, the deploy goes on with the 404 fallback.
- The site rebuilds weekly (Mondays, 04:00 UTC), so those files follow vaults published, renamed or made private since the last push. A vault made private keeps its name and description in its file until then.
- `/about` and `/codex`, prerendered since 2.4.6, get their own title and description.
- Public pages set the browser title as you navigate: a public vault, the Codex and its topics, `/about`, and a profile (`useDocumentTitle`). Leaving one puts back the default title.

### Not changed
- Profiles (`/profile/<username>`) keep the 404: they send signed-out visitors to the landing page, so they aren't public pages a crawler could index.

## [2.5.3] - 2026-12-05

### Security
- `minimatch` 11.0.9 → 11.0.10 through `npm audit fix` (low; development only, through `typescript-eslint`). `npm audit` reports no vulnerabilities. Only `package-lock.json` changes.

## [2.5.2] - 2026-12-05

Follow-ups from the duplicate finder's review (#310).

### Fixed
- An author written with a name particle counted as two people: "van Beethoven, Ludwig" compared as "van" and "Ludwig van Beethoven" as "beethoven". Last names are now the last word of the family name in either order, without a Jr/Sr/II–IV suffix.
- Display math written on one line (`$$…$$`) inside a list item rendered outside the list: making room for remark-math put its fences at the start of the line. They now keep the line's indentation.
- After a merge, the kept paper's other candidate pairs still showed its old fields and score. They now show the merged paper, scored again, and drop out if they no longer reach the threshold.
- The "Papers merged" confirmation never showed: it was anchored to the merge button, which leaves with the view. It's now centred.

### Changed
- Duplicate scoring caches each paper's normalized fields and skips the title and venue comparison for pairs whose lengths alone rule out the threshold. Results are unchanged; a test checks them against scoring every pair.
- The merge's relation re-pointing is a pure function, `planRelationRewrites`, with tests, and deletes redundant relations in one request. Behaviour is unchanged: a pair of papers holds one relation per direction (`unique_relation`), so the kept copy's relation wins over a dropped copy's.
- The accent-stripping regex spells its combining-mark range as escapes.
- `normalizeMathBlocks` moved from `MarkdownRenderer.tsx` to `src/lib/markdownMath.ts`, with its own tests.
## [2.5.1] - 2026-12-05

### Changed
- Dialog, alert and sheet backdrops follow the theme: white at 80% with a light blur in light mode, black at 80% in dark mode (#234). Light mode used the dark backdrop. The onboarding dialog keeps its transparent one.
- CI fails on lint warnings, and lints the whole repository (`npm run lint`, now with `--max-warnings 0`), not only `src/` (#304).
- The SQL permission tests (`test/sql/`) run in CI, in a new workflow, on pull requests and pushes that touch `supabase/` or `test/` (#306). It isn't a required check yet.
- `AGENTS.md` and `CONTRIBUTING.md` give `npm run typecheck` as the typecheck command (#305). The bare `npx tsc --noEmit` they gave checks no files, since the root `tsconfig.json` only lists project references.

### Fixed
- All 45 lint warnings (#304):
  - unused imports, variables and catch bindings removed;
  - `useInbox` memoizes its item list, so its callbacks keep their identity across renders;
  - `VaultDialog`'s relationship-scan effect depends only on the vault's id;
  - `ProfileDialog`'s unsaved-changes warning on leaving the page uses the `isDirty` it reads during render, which is what makes react-hook-form track it.

### Removed
- `QRCodeDialog` built a blob URL for every QR code it rendered and never used it.
- `useKeyboardNavigation`'s `containerRef` option and `AuthProviderBadge`'s `provider` prop, which did nothing.
- `suggestionKey` moved from `RelationshipSuggestionsList.tsx` to `src/lib/relationshipSuggestions.ts`, so the component file exports only components (React fast refresh).

## [2.5.0] - 2026-12-05

Phase 4 of the v2.5 milestone (#270), maintainability, is complete with this release, and with it v2.5: guardrails (2.2), correctness (2.3), performance (2.4) and maintainability (2.5). See 2.4.1 to 2.4.26.

- **Shared code for the dashboard and the vault page (#261):** tag creation, the vault dialog's actions, Semantic Scholar sync, paper import / add to vaults / delete, and saving a paper each live in one hook (`useTagActions`, `useVaultLifecycle`, `usePublicationSync`, `usePaperActions`, `useSavePublication`). Bringing the two copies together fixed the faults listed under 2.4.18 to 2.4.26.
- **One loader module, one toast API, one keyboard registry (#262):** see 2.4.13 to 2.4.15.

### Added
- A "What's New" note for 2.5: speed improvements and bug fixes, in general terms.

## [2.4.26] - 2026-12-04

### Fixed
- The add dialog's library tab on a vault page listed only papers with a library record, and was empty for anyone whose papers are all vault copies. It now lists what the dashboard lists, including papers from vaults shared with you and copies whose library paper was deleted. (Adding such a paper to a vault needs 2.4.24.)
- An error from Ctrl+S in the paper dialog was anchored to the save button, out of view when the form was scrolled up. It now shows by the button only when the button is in view, and in view otherwise.

### Removed
- The paper dialog's mode for creating a paper: its vault checkboxes, its `add_paper` button label and its duplicate warning. Every page opens the dialog on an existing paper, so none of it could show. New papers come from the add dialog, which keeps its own duplicate checks. The dialog's `allPublications` prop went with it.
- `useSharedVaultOperations.deleteVaultPublication`, which nothing called, and its test.
## [2.4.25] - 2026-12-04

### Changed
- `useSavePublication` saves the paper open in the paper dialog, for the dashboard and the vault page: its fields, then its tags and its Drive PDF link, with the feedback. Each page passes how it writes a paper: the dashboard writes the library record or the vault copy the paper is listed under (`src/lib/paperRows.ts`), and the vault page goes through `useSharedVaultOperations`. It replaces both pages' `handleSavePublication`.
- The two pages' branches for creating a paper from the paper dialog are gone: every place opens the dialog on an existing paper, so they couldn't run. New papers come from the add dialog.

### Fixed
- A failed save from the "unsaved changes" prompt closed the paper dialog and lost the edits (with two error toasts). Saves now throw after their toast, which keeps the dialog open with the changes; the dialog's own save and Ctrl+S settle quietly after the toast.
- On the dashboard, saving a paper that has no library record behind it (a vault copy whose library paper was deleted, or that never had one) failed at its tags with "new row violates row-level security policy for table publication_tags", even when the tags hadn't changed, after the fields had already been saved. Its tags were looked up and written as a library paper's. They're now a vault copy's.
- On the vault page, a failed tag change or Drive PDF link still said "Paper updated ✨"; the tag quietly went back. It now says "Paper saved, but not its tags" (or its Drive PDF link), and keeps the dialog open.
- The dashboard rewrote the paper's Drive PDF records on every manual save, adding a "removed" record for papers without a PDF. A link is now written only when it changed.
- On the dashboard, a failed lookup of whether the paper is a vault copy was ignored, so the save wrote to the library table instead. It now stops with the error.
## [2.4.24] - 2026-12-04

### Changed
- `usePaperActions` imports papers, adds them to vaults (from the paper dialog, the library picker or a drop on a sidebar vault) and deletes them, for the dashboard and the vault page. It replaces both pages' `handleBulkImport`, `handleAddToVaults`, `handleDropPublicationsOnVault`, `handleDeletePublication` and `handleBulkDeletePublications`. Each page keeps only its own follow-up: updating its list, refetching, logging the activity.
- Dropping several papers on a vault shows one toast ("Added 2 papers to the vault ✨") and refreshes once, instead of one of each per paper.

### Fixed
- A failed import closed the add dialog and emptied its preview, though the error said to review the preview. It now shows "Import failed" and keeps the dialog and the preview. A failed manual entry on the dashboard did the same, under "Could not import papers"; it now says "Could not create paper" and keeps the form.
- On the vault page, a manual entry showed nothing at all, whether it worked or not: both toasts were anchored inside the dialog as it closed. A failure also emptied the form. It now shows one toast either way and keeps the form on failure.
- A successful import on the dashboard showed no toast, for the same reason. The add dialog's success toasts are now centred.
- Dropping a paper on a vault it was already in said "Added to 1 vault ✨". It now says it's already there.
- On the vault page, a failed change to a paper's reading state or importance was undone without a word. It now shows an error.
- A bulk delete reported success for papers that row-level security kept; only the single delete checked. Both now count the rows actually deleted and say how many couldn't be.
- A failed lookup of whether an id is a vault copy was ignored when deleting, adding to vaults or changing the reading state, so the action went on against the wrong table. It now stops with the error.
- The vault page's delete tried the library's table for any id it didn't find in the vault. It now only ever removes this vault's copies, as its confirmation says.
- A paper with no library record behind it (a vault copy whose library paper was deleted, or that never had one) couldn't be added to another vault from the add dialog's library tab or by dropping it on a vault: the new copy named the vault copy as its library paper, which the database's foreign key refused. It's now copied as a paper of its own, and "already in that vault" goes by its DOI, or its title without one.
## [2.4.23] - 2026-12-04

### Changed
- `usePublicationSync` holds Semantic Scholar sync for the dashboard and the vault page: checking a paper (with its 10-second cooldown), the preview dialog's state, and applying the chosen fields, with their toasts. It replaces the copies of the sync state, the cooldown timer, `handleCheckPublicationSync` and `handleApplyPublicationSync` in both pages. Each page passes how a patch is written (the dashboard picks the vault copy or the canonical paper; the vault page writes the vault copy) and what follows (refetching, or logging the activity). Sync looks and behaves as before.
## [2.4.22] - 2026-12-04

### Changed
- Migration `20261204000000_vault_publications_authors_default.sql`: `vault_publications.authors` defaults to an empty list, as `publications.authors` does, and existing NULLs become one. The app and the API already send `authors: []`, so this covers only a copy created through the RPC without `authors`, and older rows. The column stays nullable, because a patch can still set it to null on purpose. The backfill keeps each row's `updated_by`.

### Fixed
- The SQL tests' `expect()` passed when a check came out NULL, not just true: `IF NOT p_ok` skips the error for NULL. Every file in `test/sql/` now uses `IF p_ok IS NOT TRUE`. All 76 checks still pass, so none had been passing vacuously.
## [2.4.21] - 2026-12-04

### Security
- Dependency updates for published advisories. `npm audit` reported 4 vulnerabilities (1 critical, 2 high, 1 moderate); it now reports none. Every update stays within the current major version, and only `package-lock.json` changes:
  - `react-router` and `react-router-dom` 7.18.2 → 7.18.7, and their `set-cookie-parser` 2.7.2 → 2.7.3;
  - `ws` 8.21.0 → 8.23.1, through `@supabase/realtime-js`;
  - `cross-spawn` 7.0.6 → 7.1.2, through `eslint`, which only runs in development.

## [2.4.20] - 2026-12-03

### Changed
- `useVaultLifecycle` creates, edits, archives and deletes vaults for every page with the vault dialog: the dashboard and the vault page, plus the eight pages with their own copy of `handleSaveVault` (Inbox, the Codex, a Codex topic, a public vault, smart collections and a smart collection, a user profile, researchers). Pages keep only their own follow-up: their lists, and navigation.
- Toasts name the vault ("Saved changes to “…”", "“…” was deleted."). The vault page no longer adds "and you were returned to the dashboard".

### Fixed
- A failed vault save on a page other than the dashboard and the vault page showed nothing and left an unhandled error in the console. It now shows "Could not save vault" and keeps the dialog open.
- On the dashboard and the vault page, a failed save from the dialog's "save and close" path closed the dialog as if it had worked. Saves now throw after their toast, which keeps the dialog open.
- A failed vault save on the dashboard said "Could not add to vaults — refhub could not add this paper to the selected vaults."
- Deleting a vault from the vault page went to the dashboard before the delete finished, so a failure left you on the dashboard with the vault still there. It now navigates after a successful delete.
- Deleting a vault went ahead when the fork check itself failed. It now stops and reports the error.
- A failed archive said only "Please try again." It now shows the error.
- The vault page decided what the vault dialog may do by whether you own the vault on screen, but the sidebar opens settings for any of your vaults. On a vault shared with you, your own vault's settings were read-only and couldn't be deleted or archived; on your own vault, saving another vault replaced the page's heading and details with it. It now goes by the vault in the dialog, and only navigates or updates the page when that vault is the one on screen.
- Saving a vault you don't own showed the database's "Cannot coerce the result to a single JSON object". It now says only the owner can change its settings.
- `/inbox` logged a React warning: `InboxQueue` passed `key` inside spread props. It now passes `key` directly.

## [2.4.19] - 2026-12-03

### Changed
- `useTagActions` creates tags for both the dashboard (personal tags) and the vault page (the vault's tags), replacing the two `handleCreateTag` copies. Each page passes the scope and how to add the new tag to its state.

### Fixed
- Creating a vault tag whose name already existed showed "Tag already exists" and then recoloured the existing tag: the vault page handed the existing tag back, and the tag manager applies its colour picker to whatever tag it gets. Duplicates now return nothing, as on the dashboard.
- The dashboard allowed personal tags that differ only in case ("ml" and "ML"). The duplicate check now ignores case on both pages and checks the loaded tags first, before the database lookup personal tags still need (they have no unique constraint).

### Removed
- `useSharedVaultOperations.createTag`, a third copy of tag creation that nothing called.
## [2.4.18] - 2026-12-03

### Fixed
- Semantic Scholar sync shows the same toasts on the dashboard and the vault page, from `src/lib/publicationSyncFeedback.ts`. Each has an explicit severity: "Paper is already up to date" used to read as a warning because of "already".
- A successful sync apply shows "Semantic Scholar updates applied", centred. On the vault page the success toast was anchored to the apply button and vanished with the dialog; the dashboard showed none.
- On the dashboard, a failed sync apply shows inside the sync dialog, as on the vault page.
- `ProfileDialog` anchors save and delete-account errors to the whole footer, so they get the full width above it. Anchored to the button group, a message wrapped one word per line.

### Removed
- `KeyboardContext`'s own chord machine, which had no chords and no way to get any. The lists keep theirs.
- Unused code: `cn` and `refetchProfile` in `Users.tsx`, and the `RefreshCw` import in `PublicationSyncDialog`.

### Changed
- `VaultDetail` lists `setLoadingPhases` in two effects' dependencies. Since 2.4.16 it comes from `useLoadingPhases`, so lint no longer knows it's stable.

## [2.4.17] - 2026-12-03

### Fixed
- **Dashboard sync failed with "you can't edit this paper"** for papers listed under a vault copy's id: those from vaults shared with you, and those a collaborator added. Applying Semantic Scholar updates now writes whichever row the id names, as saving a paper does.
- **Vault page sync toast appeared off screen.** Sync started from a card's or table row's menu anchored its toast to an empty wrapper element around the sync dialog, which renders in a portal. `PublicationSyncDialog` takes a `feedbackRef` for its list of fields: toasts from the menu are centred, as on the dashboard, and a failed apply shows inside the dialog, between the fields and the buttons.
- **Failed vault page sync showed two error toasts.** The vault page now saves silently and shows one toast itself.

## [2.4.16] - 2026-12-03

### Changed
- One tag colour palette, `TAG_COLORS` in `src/lib/tagColors.ts`, with `randomTagColor()`. The tag manager, the dashboard, the vault page and `useSharedVaultOperations` each had their own copy.
- A tag created without a chosen colour now gets one of all 16 palette colours, not one of the first 7.
- The dashboard and the vault page share `useLoadingPhases` (the phase loader's steps) and `useBibtexExport` (the BibTeX export dialog) instead of each defining them.

## [2.4.15] - 2026-12-03

### Changed
- Every keyboard shortcut goes through `KeyboardContext`, which now owns the only `keydown` listeners in the app.
  - Escape on the mobile sidebar, on the chicken easter egg and in fullscreen notes, and Ctrl+K on `/users`, are registered shortcuts. The context's priority and conflict handling now apply to them.
  - The chord feeder (`gg`), the list bootstrap that makes the first `j`/`k` work, and the CLUCK sequence watch keys through the new `registerKeyObserver`. Capture observers run right after shortcut dispatch, and bubble observers skip keys a component stopped, so each one sees keys at the same point as before.

## [2.4.14] - 2026-12-03

### Changed
- One toast API. The 197 direct `toast({ variant, feedbackSeverity, … })` calls in 21 files now go through `showToast` from `src/lib/toast.ts`, with `severity` instead of `variant` plus `feedbackSeverity`. Every toast keeps its text, severity and anchor.
- `showToast` leaves `severity` unset when the caller doesn't give one, so the toast still infers it from its text ("already…" reads as a warning), as the direct calls did. It used to force "success". It also returns the toast's handle, for callers that dismiss or update it.

### Fixed
- A failed account deletion shows an error toast instead of a browser `alert()`.

### Removed
- `useToast` and `withErrorHandling`, which nothing uses any more.

## [2.4.13] - 2026-12-03

### Changed
- One loader module: `src/components/ui/loader.tsx` is merged into `src/components/ui/loading.tsx`. The terminal-style `Loader` and the `SpinnerLoader` dots move over unchanged, so every loading screen looks the same as before.
- `FullScreenLoader` drops its `variant` and `progress` props. Only the plain spinner variant was ever used.

### Removed
- Unused loader exports: `LoadingButton`, `InlineLoader`, `CompactLoader`, `InlineLoaderCompat`, `useLoadingPhases`, and the old `Loader` alias, which rendered full-screen where the pages expected it to fill its container.
## [2.4.12] - 2026-12-03

### Changed
- `src/lib` and `src/types` compile under strict TypeScript, enforced in CI (#263). `tsconfig.strict.json` covers those two directories, and `npm run typecheck` checks it, so a null or implicit-`any` bug there fails CI. Other directories join as they're migrated.
- No `any` left in `src/lib` or `src/types`. The Supabase client types, the page cache, the publication sync patch and the test doubles are typed. `formatVaultPublication()` takes a typed partial row, and still leaves fields a realtime payload omits as `undefined` (#164).
- `src/types` and `src/lib` no longer import from components or hooks. The filter types (`PublicationFilter`, `FilterField`, `FilterOperator`) moved to `src/types/filters.ts`, and the sort types to `src/types/sorting.ts`.

## [2.4.11] - 2026-12-03

### Tests
- `test/sql/api-keys.sql` checks that a key whose scopes have a `NULL` element and no `vaults:read` is refused. `'vaults:read' = ANY (scopes)` is `NULL` for such an array, which a plain `CHECK` lets through; the migration's `IS TRUE` form, from review on #323, refuses it. The check fails against the plain form.

## [2.4.10] - 2026-12-03

### Changed
- Every API key includes `vaults:read`. The key form keeps it ticked and locked, marked `// always_included`. The API refuses a key request without it from refhub-io/.netlify 2.9.6, and the database now requires it.
- **Apply migration `20261203000000_api_keys_require_read.sql`.** It adds `vaults:read` to any existing key without it, then adds a constraint that requires it. It's safe to run again.

## [2.4.9] - 2026-12-02

### Changed
- The app calls itself refhub everywhere: error messages, the sign-in page, the API key panel, the logo's alt text and the issue template said "RefHub" in 57 places. Code names like `RefHubResource` keep their usual casing.

## [2.4.8] - 2026-12-01

### Changed
- Feedback messages are sentence case, and the identity guide now says so (#264). Toasts already were, on purpose: the toast layer turns a snake_case title into sentence case. The guide asked for lowercase everywhere, so it gets a rule for feedback messages instead of 200 changed titles. The ten titles written in title case now match: "Request already pending", "Access approved", "Edit access requested", "Request submitted" and "Welcome to refhub ✨".

## [2.4.7] - 2026-12-01

### Changed
- `supabase/schema.sql` is a fresh dump of production, taken after every migration through 2.4.5 was applied (#302). It matches the repo: the 26 functions those migrations define are identical, and every grant and policy is as they set it. `test/setup-local-db.sh` now applies only the three migrations a public-schema dump can't hold (the triggers on `auth.users` and the policy on `realtime.messages`), instead of 21.
- The local database's grants now match production's. The local stack grants every new function and table to `anon` and `authenticated`, and the dump only revokes from `PUBLIC`, so the local copy let signed-out users call service-role functions and read `profiles.email`. The setup script turns those defaults off while the dump loads.

## [2.4.6] - 2026-11-29

### Fixed
- `/about` and `/codex` load with a 200 and their content (#240). GitHub Pages answers every path it has no file for with the 404 page, which sends people on to the app but tells search engines the page doesn't exist. The deploy now renders both pages, signed out, in headless Chrome after the build, and saves them as `about.html` and `codex.html`, which GitHub Pages serves for those paths. The app starts on top as before, and replaces the codex's vault list, which is as of the deploy, with the current one. A page that doesn't render cleanly keeps the old fallback, with a warning in the deploy log. `/tos` and `/privacy` were already pages of their own.

## [2.4.5] - 2026-11-29

### Fixed
- Accepting an inbox item is one transaction (#225). The inbox page saved the paper, copied it into the vault, linked its tags and marked the item accepted in separate calls. A failure between them left the paper behind with the item still pending, and accepting the item again made a second paper. Now all of it is saved together or none of it is, and the error shows.

### Changed
- A personal tag picked for an inbox item is now linked to the filed paper, as the API already did. Only the vault's own tags were linked before. Another vault's tags still aren't.
- **Apply migration `20261129160000_accept_inbox_item_for_user.sql` before deploying.** It adds `accept_inbox_item()` for signed-in users. Without it, accepting an inbox item fails, and the item stays in the inbox.

## [2.4.4] - 2026-11-29

### Added
- `create_vault_publication_as()`, for the API. It creates a paper in one transaction for a given user, as the web app has since 2.3.17 (refhub-io/.netlify#52). Only the service role may call it. `create_vault_publication()` now calls it, so the two can't drift apart.
- **Apply migration `20261129150000_create_paper_as_user.sql`,** after 2.4.3's, and before deploying the API version that uses it.

## [2.4.3] - 2026-11-29

### Fixed
- A vault that someone has forked can be deleted (#303). Deleting it used to fail on a database constraint. The forks stay, and their pages show a `deleted_vault` badge where they named the original.
- **Apply migration `20261129140000_fork_original_deleted.sql`,** after 2.4.2's.

## [2.4.2] - 2026-11-29

### Security
- Three database permission rules are now exact. The app's own calls already keep to them:
  - `user_can_access_vault()` treats a public vault as viewable only. It also answered yes for editor and owner access, which no caller asks for today.
  - A new tag link must use a tag that fits the paper. A vault's copy takes that vault's tags or your own personal tags; your own paper takes your tags or those of a vault you can edit. Existing links stay as they are.
  - One rule for recording a fork instead of two overlapping ones, so a fork of your own vault can't be recorded, as the app already prevents.
- **Apply migration `20261129130000_permission_rules.sql`,** after 2.4.1's. The app doesn't change.

## [2.4.1] - 2026-11-29

### Security
- Tags and tag links follow the same write rule as papers (#242): only a vault's owner and editors may create, edit, link or delete a vault's tags. A vault's public visibility only grants reading, and a tag without a vault belongs to its creator.
- The researchers directory's database function is for signed-in users only, as the page is (#294).
- **Apply migration `20261129120000_tag_write_access.sql`.** The app doesn't change, so deploy order doesn't matter.

## [2.4.0] - 2026-11-29

Phase 3 of the v2.5 milestone (#270), performance, is complete with this release: pages load only what they show, writes are atomic, and live updates go only where they belong. See 2.3.4 to 2.3.17.

### Added
- A "What's New" note for 2.4: faster pages, and shared papers that stay in sync.

### Changed
- Live changes to a vault's tag links and relations reach only that vault's open pages (#259). An open vault page used to receive every change to tag links and relations that its user could see, in any vault, public ones included, and threw away all but its own. The database now sends each vault's changes to a private topic that only the vault's viewers can join.
- **Apply migration `20261129010000_vault_realtime_broadcast.sql` before deploying, after 2.3.17's.** It uses Supabase Realtime's broadcast from the database and adds a read policy on `realtime.messages`.

## [2.3.17] - 2026-11-29

### Changed
- Shared papers stay in sync, and forks are detached (#260):
  - **Collaborators' edits sync.** An edit to a paper's bibliographic fields, by its owner or by an editor of one of the owner's vaults that holds it, now reaches the paper's canonical record and every copy outside forks, including the copies collaborators keep in their own vaults. Open pages show it live. An editor's edit used to stop at the vault they edited.
  - **Forks are detached.** An edit in a forked vault stays in the fork, and edits to the original no longer reach forks.
  - **Notes, reading state and featured papers stay in the copy you edit,** as before.
  - **API edits follow the same rule.**

### Fixed
- Creating or editing a paper is one transaction. A failure no longer leaves a paper without its vault copy or its tags, or copies that disagree, and the error shows instead of passing unnoticed.
- **Apply migration `20261129000000_atomic_paper_writes.sql` before deploying, after 2.3.15's.**

## [2.3.16] - 2026-11-29

### Added
- A scale dataset and a performance budget check, for local testing (#275):
  - **`test/seed-scale.sh`** (`npm run seed:scale`) loads about 10,000 public papers, a 2,000-paper library, 100 small public vaults and 1,500 researchers on top of the demo data.
  - **`npm run perf:check`** loads each main page in headless Chromium. It checks the page's Supabase requests, their size over the wire and its time to first content against `test/perf/budgets.json`, and fails when a page goes over budget.

### Fixed
- The sidebar no longer downloads every favorited vault's papers, up to 1,000 rows, to count papers it doesn't show.
- A researcher's profile loads its data once per visit instead of three times: 9 requests instead of 21.

## [2.3.15] - 2026-11-29

### Changed
- The researchers directory pages from the server (#275). It loads 36 researchers at a time as you scroll, searched and sorted in the database, and draws only the rows on screen. With 1,356 researchers, it loads 59 KB instead of 1.4 MB, and shows the first cards after 0.95 s instead of 1.8 s.

### Fixed
- The researchers directory showed at most 1,000 researchers, and searched only those.
- A profile's vault cards counted at most 1,000 papers per vault. Each vault's paper ids were downloaded to count them, which stops at 1,000; the database now counts them.
- **Apply migration `20261128240000_researchers_page.sql` before deploying, after 2.3.14's.**

## [2.3.14] - 2026-11-28

### Changed
- Libraries and vaults load faster for signed-in users, the more relations they hold (#275). Checking access to each relation through the nested read policies cost about 0.7 ms per relation. Measured locally:
  - a 2,500-paper public vault you're not a member of: its papers show after 1.2 s instead of 2.2 s;
  - a library of 2,500 papers and 1,250 relations: 338 ms instead of 1.35 s, on the server.
  - **Apply migration `20261128230000_relations_through_helper.sql`, after 2.3.13's.** The results are the same; the app needs no change for it.

## [2.3.13] - 2026-11-28

### Changed
- The Codex asks the database instead of downloading the public corpus (#275):
  - **The grid pages.** It loads 36 vaults at a time as you scroll, searched, filtered and counted on the server, and draws only the rows on screen. With 109 public vaults and 10,000 public papers, it loads in 9 requests and 34 KB instead of 23 requests and 225 KB.
  - **Exact counts.** A vault's paper, favorite and fork counts came from downloading one row per item, which stops at 1,000 rows: a 2,500-paper vault showed "0_papers".
  - **Topic suggestions work at any size** and show the most common topics first. They used to put every public paper's id into one request, which failed with a few hundred public papers.
  - **A topic's page loads only that topic:** 0.8 s instead of 4.0 s, and 0.9 MB instead of 11.5 MB, for a topic with 336 papers. Topics that come from tags work again: with a few hundred public papers, they showed "no public papers match".
  - **Apply migration `20261128220000_codex_functions.sql` before deploying.**

## [2.3.12] - 2026-11-28

### Changed
- Vault pages load only what they show (#275):
  - **The vault page loads your library, not every public vault.** Its dialogs check your papers for duplicates and offer them to add, and its cards show which of your vaults a paper is in. To get these, it read the papers of every vault you can see, including every public vault on refhub.io. With 10,000 public papers, that was 16 requests and about 13 MB, uncompressed, on every vault visit. It now makes the dashboard's one `get_library()` call, after the vault itself has shown.
  - **A public vault's page asks for its content at once.** It fetched the papers, then their relations and tag links 50 at a time: 327 requests for a 2,500-paper vault when signed out. It now makes the vault page's one `get_vault_content()` call: 21 requests.
  - **Apply migration `20261128200000_public_vault_content.sql` before deploying.** It lets signed-out visitors make that call. Without it, public vault pages show signed-out visitors no papers.

## [2.3.11] - 2026-11-28

### Changed
- Paper lists only draw the papers on screen (#275): all papers, vaults, smart collections, public vaults and Codex topics. With 730 papers, the dashboard now shows your library in under a second instead of about 4.5 s, and stays responsive while you scroll. Keyboard navigation still reaches any paper. Uses `@tanstack/react-virtual`.

### Fixed
- The dashboard no longer waits for its loading animation to finish before showing your library.
- A failed dashboard load is retried once. If it fails again, the dashboard shows with an error instead of staying on the loader. Since 2.3.9, one failed load left the loader up until you reloaded the page.

## [2.3.10] - 2026-11-28

### Changed
- The vault page re-renders only for the content it shows (#258). A session token refresh, the live connection coming up, or a vault share arriving no longer re-render the whole page. A failed edit now undoes only itself, so changes other people made meanwhile stay on screen.

### Fixed
- Moving papers between sections in vault settings no longer makes the vault page drop papers added while settings were open, or revert other people's edits made in that time.
## [2.3.9] - 2026-11-28

### Fixed
- The dashboard no longer fails with "Could not load dashboard data" before loading your library a few seconds later (#287).
  - **One load per visit.** It loaded your library four times on every visit, all at once, and one of those loads could fail.
  - **Faster functions.** `get_library()` and `get_vault_content()` now filter through indexes, and check tag links once per vault instead of once per link. Before, their cost grew with the whole database, not just your library. Measured locally on a database of 8,000 papers: a 734-paper library loads in 253 ms instead of 556, and a 250-paper vault in 83 ms instead of 306.
  - **Apply migration `20261128180000_index_friendly_library_functions.sql`.** It can go in at any time: the results are the same, and the app needs no change for it.

## [2.3.8] - 2026-11-28

### Fixed
- An open vault no longer misses other people's changes (#285):
  - **After a dropped connection.** Changes made while the live connection was down used to stay missing until you opened the vault again. When the connection comes back, the vault now catches up.
  - **Around a session token refresh.** The live connection was closed and opened again on every token refresh, about hourly, and a change in between was lost. Since 2.3.5 nothing made up for it. The connection now stays open.
  - **When you're given access.** If someone shares a vault with you, or approves your request, while you're on its request screen, its papers now load straight away instead of after a reload.

## [2.3.7] - 2026-11-28

### Fixed
- "All papers" and smart collections now include the papers in vaults shared with you (#283). A paper added in the app points at a record owned by whoever added it, which only they can read, so papers from vaults shared with you were left out.
  - A blue share icon marks them. Its tooltip names the vault, and says `view_only` when you can't edit there.
  - They open read-only, with an edit button if you're an editor in that vault.
  - They can't be deleted from your library, so deleting in "all papers" can no longer remove a paper from someone else's vault.
  - Papers in your own vaults whose record you can't read, such as one a collaborator added, now show up too.
## [2.3.6] - 2026-11-28

### Fixed
- A vault shared with your email address now shows its papers, notes and tags, just as a vault shared with your account does (#281). Before, a share made through the API or the CLI, or to an address whose owner had no account yet, opened the vault with none of its papers, and the recipient's API key couldn't open it at all. Migration `20261128160000_link_email_shares.sql` links each such share to the account behind its address: when the share is made, when that account signs up or confirms the address, and once for every share that exists now. No app code changes, so the migration can be applied at any time.
## [2.3.5] - 2026-11-28

### Changed
- Vaults open in one request, through `get_vault_content()` in migration `20261128140000_get_vault_content.sql` (#258). **Apply the migration before this release goes live:** the new build calls the function. Opening a vault used to take an access check of its own, two dependent batches of queries and a third batch for stored PDFs. Now it's a single call, made alongside the page's own access check. At 100 ms of latency, a vault opens about 0.45 s sooner, both in-app and on a fresh load, with 8 fewer requests. The vault's content is also no longer fetched again every time your session token refreshes.

## [2.3.4] - 2026-11-28

### Fixed
- "All papers", smart collections and the inbox now show only your library: your papers, and the papers in vaults you own or that are shared with you (#275). They used to include every public paper in the system, cut off at 1,000 rows. On the seed data, a 10-paper library showed 25 papers; with a large public vault in the system, a smart collection showed 1,000 other people's papers and none of yours.
- A paper with no authors no longer blanks the dashboard.

### Changed
- Your library loads in one request, through `get_library()` in migration `20261128120000_get_library.sql`. **Apply the migration before this release goes live:** the new build calls the function. With another user's 3,000-paper public vault in the system, the dashboard downloads 99 KB instead of 11.8 MB.

## [2.3.3] - 2026-11-28

### Fixed
- Vaults open faster: measured at 100 ms of network latency, about 0.4 s sooner when opened from inside the app and 0.3 s sooner on a fresh load.
  - The page shows as soon as the vault's data is in. It used to wait for the loader's progress bar to finish animating, up to another second.
  - The vault's own row comes with the first batch of requests instead of after relations and tags.
  - The name in the "last update" line no longer holds the page back.
## [2.3.2] - 2026-11-28

### Fixed
- Switching between light and dark mode is smooth. Before, the page restyled at once and hundreds of elements then animated their colors separately, which stuttered. Where the browser supports view transitions, the page now crossfades as a whole, with element transitions off for the switch. Elsewhere, and with reduced motion, the switch is instant. Measured on the dashboard, main-thread work per switch is down by more than half.
## [2.3.1] - 2026-11-28

### Security
- Other users' email addresses are no longer readable. Profiles are readable by every signed-in user (the researcher directory), and some by visitors. Row-level security can't hide a column, so email was readable too, and the share dialog's user search matched it by substring.
  - Migration `20261128000000_hide_profile_emails.sql` grants clients every profile column except email, and takes profiles out of the realtime publication.
  - It adds `find_profile_by_email`, which returns the account behind a whole address, never an address.
  - The app selects public columns only. A user's own address comes from their session.
  - Sharing with someone by username no longer stores their email address.
  - Apply the migration only after this release is live. Earlier builds select `*` from profiles, which the migration makes fail.

## [2.3.0] - 2026-11-27

Phase 2 (correctness) of the v2.5 performance and maintainability milestone (#270).

### Fixed
- Relations no longer disappear from vault pages, public vaults and the Codex past 1,000 rows: they're filtered on the server and paged. The same silent cap is gone from the tag, paper and Codex corpus queries next to them (#249).
- A failed tag load no longer shows the vault as untagged, or caches it that way (#253).
- One account's vaults can no longer be shown to the next account on a shared browser (#250):
  - Client caches are cleared on sign-out and whenever a different user signs in, in every open tab. This includes React Query's 24-hour IndexedDB copy.
  - A vault page left open through a user switch checks access again instead of keeping the previous user's answer.
- A paper created on a vault page keeps its canonical id, so its first edit also updates the canonical copy (#252).
- A failed vault access check shows a retryable `couldnt_check_access` screen instead of `vault_not_found`, and a failed background re-check no longer locks you out of a vault you're viewing (#256). Two stale-state bugs in the vault page's cache are fixed too.
- Relations of type `related` (the database default, which the API and CLI create) now show a label and colour and can be edited (#255).
- The password-reset and sign-up pages send post-login redirects through the same-origin check (#254).
- BibTeX export: a value with unmatched braces can no longer break a `.bib` file, and line breaks become spaces (#251).

### Changed
- One duplicate rule for manual add, import, the inbox and vault augment (#257). The same DOI, in any form (`https://doi.org/…`, `doi:…`), blocks the save. A similar title and authors only warns, so such a paper can be saved on purpose; an exact title match used to block.
- BibTeX export: generated keys use `nd` for a missing year instead of `n.d.`, and stored keys drop characters a BibTeX key can't contain. Web and API exports now produce the same keys (#251, refhub-io/.netlify#43).

### Added
- A database CHECK that limits `publication_relations.relation_type` to the six types, in migration `20261127000000_relation_type_check.sql`. It's added `NOT VALID`, then validated if every existing row conforms; otherwise a NOTICE lists the offending values (#255).
## [2.2.1] - 2026-11-27

### Security
- Only http and https URLs become links. This covers profile links (GitHub, LinkedIn, Bluesky), paper URLs, and PDF, Drive and Semantic Scholar links, all of which can be shown to people other than whoever entered them. The profile form rejects other links and saves them trimmed and normalized. Migration `20261127120000_profile_links_http_only.sql` adds database CHECKs to the three profile link columns. Before adding them, it trims existing values and clears any value that isn't an http(s) URL.

## [2.2.0] - 2026-11-27

Phase 1 (guardrails) of the v2.5 performance and maintainability milestone (#270).

### Added
- CI: `.github/workflows/ci.yml` runs `npm run typecheck`, `eslint src`, the test suite and a production build on every pull request and every push to `main` (#247).

### Changed
- GitHub Pages deploys now run from the same workflow, only after the checks pass, and install with `npm ci` from `package-lock.json`. Before, every push to `main` deployed untested, through an unfrozen `bun install` (bun-version: latest) from a `bun.lockb` last committed in January 2025 (#247).
- Tests: a suite-wide 15 s timeout replaces scattered per-test overrides, and the two tests that kept timing out under full-suite load now query far less (#247).
- `@typescript-eslint/no-unused-vars` is on as a warning; what it found in the files touched here is fixed (#248).
- The remaining `console.warn`/`console.error` calls go through `src/lib/logger.ts` (#248).
- README and the identity guide document npm instead of bun.

### Removed
- `bun.lockb`, the old `deploy.yml` workflow, and the `deploy` script, which needed a `gh-pages` package that was never installed (#247).
- Dead code (#248): realtime-echo guards that could never fire and three realtime handlers nothing called; `DroppableVaultRow`; the arXiv and Semantic Scholar URL lookup helpers left over from the trimmed inbox capture tabs; never-read state and an unused handler in `Dashboard`; about 20 unused exports and types; and four chicken frame PNGs in the repo root that duplicated `public/chicken/`.

### Fixed
- The 3 ESLint errors in `PublicationDialog.test.tsx` (`as any` test props), which would have failed CI (#247).
- README told new setups to run `supabase/schema_consolidated.sql`, which no longer exists; it now names `supabase/schema.sql`.

## [2.1.3] - 2026-11-27

### Security
- Resolved all 26 `npm audit` findings (7 high, 15 moderate, 4 low), without the breaking downgrades `npm audit fix --force` proposes:
  - Non-breaking lockfile updates for `vite`, `vitest`/`@vitest/mocker`, `undici`, `js-yaml`, `brace-expansion`, `browserslist`, `source-map-js`, `@humanfs/node`, `baseline-browser-mapping` and `katex` (0.18.0 → 0.18.10).
  - For the `minimatch` and `glob` advisories published since October: `typescript-eslint` 8.38 → 8.74 and `sucrase` 3.35.0 → 3.35.1 (lint and build tooling only).
  - npm `overrides` point `rehype-katex`/`remark-math`'s nested `katex` at the project's patched 0.18.x, and `@tailwindcss/typography`'s pinned `postcss-selector-parser` at 6.1.5 (Tailwind output unchanged).
  - Upgraded `zod` 3 → 4 and `@hookform/resolvers` 3 → 5; the profile form accepts and rejects the same input as before. zod 4 adds about 12 KB gzipped to the main bundle.

### Fixed
- Math in notes rendered with mismatched KaTeX versions: `rehype-katex` produced KaTeX 0.16 markup while the page loaded the 0.18 stylesheet, whose rules use renamed classes. Superscripts, subscripts, limits and fractions rendered at full size, and accents such as `\vec` sat below their letter. Markup and stylesheet now both come from KaTeX 0.18.10.
- The profile form's display-name length rule has its own error message ("Display name must be at most 100 characters") instead of zod's default, whose wording changed in zod 4.

## [2.1.2] - 2026-11-26

### Fixed
- `src/integrations/supabase/types.ts` had been an empty stub (every table typed as `never`) since January, after a `supabase gen types` run against a disconnected project silently returned nothing — zero runtime impact, but total loss of autocomplete and compile-time safety on every Supabase query. Regenerated from the live production project (#203).
- `npx tsc --noEmit -p .` had been a no-op this whole time (the root `tsconfig.json`'s `files: []` + references-only setup skips diagnostics without `-b`); added a real `typecheck` script (#203).
- Fixed the real bugs that script surfaced: Codex discovery double-wrapped a paper's editors into a nested array; the vault-create optimistic UI set `slug` instead of `public_slug` so it never reflected the chosen slug until the server round-trip corrected it; accepting an inbox item with no title would have hit a raw DB constraint error instead of the graceful fallback the backend's own accept flow already has; a Semantic Scholar sync diff could have written raw author objects into a publication's `authors` field instead of plain names; the vault augment dialog's topic-search de-dup cache was silently a no-op, so repeat topic searches always re-fetched; notification click-handling for access-request/approved/rejected notifications was correct but untyped; a dead `onSave` prop on the profile dialog was removed.
- Fixed flaky timeouts in 4 `PublicationDialog` tests that raced vitest's default 5s timeout under full-suite CPU load — not a logic bug, confirmed via repeated isolated runs.

## [2.1.1] - 2026-11-25

### Added
- A local dev/test environment (`test/`): scripts to bootstrap a throwaway Docker Supabase stack from `supabase/schema.sql` + migrations and seed it with realistic demo data (6 users, 11 vaults across every visibility level, 42 papers, a citation graph, inbox items), so the app can be exercised locally — including authenticated views — without touching production.

### Fixed
- `supabase/schema.sql` was missing 4 already-shipped migrations (paper inbox, vault archiving, curated vault sections, `accept_inbox_item`); re-dumped from a verified production snapshot so it's an accurate reflection of the live schema again (#231).
- `handle_new_user()` had never been wired to a trigger on `auth.users` in version control — the wiring only ever existed directly on the live project. Added as a migration so a fresh bootstrap now auto-creates a `profiles` row on signup, matching production (#232).
- Backfilled two more already-live production changes that had no migration file recording them: a `service_role` bypass in `enforce_vault_section_owner_only()`, and `inbox_items`'s realtime/`REPLICA IDENTITY FULL` wiring.
- `.gitignore` listed `supabase/migrations`, so any new migration added normally (`git add`) was silently dropped from version control unless force-added — the likely root cause of the drift above. Recovered 13 migration files that existed on disk and were already applied in production but were never committed as a result.
- Hardened 3 RLS policies missing ownership/edit-access checks, found by security review while fixing the drift above: `vault_forks` INSERT didn't verify the caller owns `forked_vault_id`; `publication_relations` UPDATE skipped the vault edit-access check its own INSERT policy requires; `publication_pdf_assets` INSERT/UPDATE didn't verify the caller can edit the publication/vault copy a PDF asset is being attached to.
- The vault analytics dialog's tag panel (and the `manage_tags` sheet) only ever showed vault-scoped tags — a vault whose papers carried only personal, user-scoped tags showed "no tags yet" even with tags visibly attached in the main paper list. The vault-content fetch that feeds both only queried `tags` by `vault_id`, never including the signed-in user's own user-scoped tags (#233).

## [2.1.0] - 2026-11-25

### Added
- A product demo video on the `/about` landing page: a short, narrated tour of vaults, notes, tags, citation graphs, the inbox, smart collections, and the codex. Starts paused and muted, follows the visitor's dark/light mode, and switches to a portrait recording on mobile instead of cropping the widescreen one.

## [2.0.2] - 2026-10-27

### Fixed
- Fixed unreadable text in rendered markdown code blocks (help center, notes) in light mode: un-highlighted tokens inherited Tailwind Typography's light-gray `pre` text color (meant for its default dark background) on top of our `bg-muted` background. Code blocks now use the `foreground` theme token, so they read correctly in both light and dark modes.
- Darkened string tokens in light-mode code blocks: the `--accent` green was only ~1.9:1 against `bg-muted`; it now uses the same hue at 27% lightness (~4.8:1). Dark mode is unchanged.

### Changed
- Vitest now excludes `.claude/**`, so stale agent worktrees no longer get picked up as duplicate (failing) test suites.

## [2.0.1] - 2026-09-14

### Fixed
- Fixed a crash on the inbox: `Sidebar.tsx`'s pending-count pill and the Inbox page both subscribe to realtime updates for the same user at once, and each independently opened its own duplicate channel — the second one threw ("cannot add `postgres_changes` callbacks ... after `subscribe()`"). Now shares one ref-counted channel per user across every mounted consumer.

## [2.0.0] - 2026-09-14

refhub's official 2.0 release. Individual features below already shipped across the 1.x line (see their own entries further down) — this marks the milestone: refhub has grown from a personal reference manager into a full research platform, with public discovery, agent/CLI tooling, and a public API surface to match.

### Changed
- Major version bump: refhub is no longer just a personal library tool. Vaults can be public, curated, discovered, and forked; papers can be found by AI agents as easily as by their owners; and the whole write surface is available outside the browser via a versioned API, CLI, and Claude/Codex-compatible skill.

### Highlights since 1.x
- **Discovery & sharing**: the Codex (public vault discovery), topic/tag/keyword search with facets and citation-aware matching, researcher profiles, vault forking and favorites, public access requests and direct collaborator sharing, branded QR sharing.
- **Curation**: curated public-vault sections with featured papers, smart collections (saved cross-vault filters), reading state and priority tracking, vault health scoring with one-click enrichment, duplicate-resolution tooling.
- **Capture & triage**: the paper inbox (capture by DOI/BibTeX/manual entry, suggested vault/tags, duplicate detection, keyboard-driven accept/reject/merge/postpone triage, realtime sync), CSV/BibTeX/JSON export, Google Drive PDF storage, LaTeX-rendered notes.
- **Agentic & API access**: a versioned public API (`/api/v1`) covering vaults, items, tags, relations, sections, import, search, export, and audit; the `refhub` CLI; and a Claude Code / Codex-compatible agent skill documenting the full workflow surface.
- **Platform**: vault archiving, relationship-suggestion scanning against Semantic Scholar's citation graph, coordinated rate limiting and provider fallback for discovery, and a guided onboarding tour.

## [1.14.0] - 2026-09-14

### Added
- **Paper inbox**: a staging area for papers you've found but haven't decided where to file yet, at `/inbox` (sidebar entry above `all_papers`, with a pending-count pill). Capture by DOI, BibTeX, or manual title; each item is auto-scored against your existing library for a suggested vault, suggested tags, and possible duplicates, which you can accept, adjust, or override before filing. Supports both a card view and a sortable table/list view (toggle in the toolbar or press `v`), and full keyboard-driven triage (`j`/`k`/arrows to navigate, `a` accept, `x` reject, `m` merge into a detected duplicate, `s` postpone) — all documented in the "?" help overlay. Syncs in real time, so a capture from the CLI, an agent, or another tab shows up without a manual refresh.

### Fixed
- The inbox's vault/tag suggestions were computed with a separate, cruder similarity scorer than duplicate detection, so a paper correctly flagged as a duplicate could still get no vault or tag suggestion at all; both now share the same heuristic. Separately, the computed suggestion never actually reached the triage UI's vault/tag selects, which always initialized empty regardless of what had been computed — both are now fixed.
- `useInbox` is now backed by a shared react-query cache (matching `useVaults`/`useVaultFavorites`) instead of local per-instance state, so the sidebar's pending-count pill no longer goes stale after accepting/rejecting/merging an item elsewhere in the app.

## [1.13.1] - 2026-09-14

### Added
- `accept_inbox_item(p_inbox_item_id, p_target_vault_id, p_tag_ids, p_user_id)` Postgres function: atomically files a pending inbox item into a vault (creates the canonical publication, copies it into the vault, attaches tags, marks the item accepted) in one transaction. Backend-only — used by the new `.netlify` `/api/v1/inbox/:id/accept` route, not by this app's own `Inbox.tsx`, which still does the same three writes separately (tracked as #225).

## [1.13.0] - 2026-09-03

### Added
- Vault owners can now organize a public vault's papers into named, ordered sections, and mark individual papers as featured with an optional curator note (`VaultDialog`'s new "sections" tab, available once a vault is set to public). Visitors to `/public/:slug` see the curated view by default when sections exist, with a toggle to reach the full, unchanged paper list.

## [1.12.3] - 2026-09-03

### Fixed
- Loading a vault by URL (`/vault/:id`) while signed out — for a protected vault in particular — showed `vault_not_found` instead of the request-access screen. Root cause: `useVaultAccess` called `supabase.auth.getUser()`, which validates the session against the server and throws `AuthSessionMissingError` when there's no session at all (i.e. for every signed-out visitor), aborting the whole access check before it ever looked at vault visibility. Switched to `supabase.auth.getSession()`, which reads the local session without a network round trip and returns `null` gracefully — matching every other anonymous-safe auth check already in this codebase (`useAuth`, `pdfUpload`, `bibtex`, `semanticScholar`). Doesn't touch the private-vault/nonexistent-vault path, which already correctly shows `vault_not_found` either way.
- Fixing the above exposed a second, previously-unreachable bug in the same function: `isOwner` compared `user?.id === vaultData.user_id` without checking that `user` exists first. `get_vault_metadata` (the RLS-bypassing fallback used for protected vaults) never returns a `user_id` column, so for a signed-out visitor both sides of that comparison were `undefined` — `undefined === undefined` is `true`, so an anonymous visitor to a protected vault would have been granted owner-level access. This was never reachable before because the `getUser()` crash above always intercepted first for signed-out visitors. Now requires `user` to be truthy before comparing.
- The `get_vault_metadata` RPC's own error was fetched but never checked, so a genuine backend failure (network, outage) was indistinguishable from "this vault doesn't exist" and left no trace in the logs. Now logged, and surfaces a toast distinct from the silent private/nonexistent case.
- The "No Access" / "Request Access" / "Checking access..." labels on `VaultAccessBadge` were Title Case, inconsistent with the rest of the app's lowercase/snake_case convention (`owner`, `editor`, `viewer`, etc.) — now `no_access` / `request_access` / `checking_access...`.
- `AuthWrapper`'s "please sign in" gate reused the same cycling-loading-word `LoadingSpinner` shown during the actual loading state, even though nothing is loading at that point — it's a static, already-resolved "you need to sign in" screen. Replaced with the app's logo-gradient icon box (`bg-gradient-primary`, matching the pattern used on `vault_not_found`/empty-state screens) and a sign-in icon.
## [1.12.2] - 2026-09-03

### Fixed
- Public vault pages (`/public/:slug`) already exposed the filter panel to signed-out visitors, but its field list was the same one shown to signed-in owners — including `Vault` (meaningless with exactly one vault on the page) and the owner's private/personal fields (`Notes`, `Reading State`, `Important`). `FilterBuilder` now accepts an optional `filterableFields` prop to restrict the field picker; public vault pages pass a public-appropriate subset (title, authors, year, journal, tags, type, DOI). Every other call site (vault view, dashboard, smart collections) is unaffected — the prop defaults to the full field list.
- Codex topic page (`/codex/topic/:topicSlug`): the topic context panel (matching vaults, related topics, curators) rendered as 3+ stacked full-width rows on mobile, on top of the sort control and the collapsed "why these matched" section — pushing the actual paper list well below the fold before a visitor saw a single paper. It's now collapsed behind a `// context` disclosure toggle on mobile (closed by default, same pattern as "why these matched"); desktop keeps today's always-expanded layout.

## [1.12.1] - 2026-09-01

### Fixed
- Smart collections list header: the `new_collection` button had `shrink-0` but no responsive sizing, so on narrow screens it held its full width and forced the title/subtitle text down to a sliver, truncating both to a few characters. It now collapses to an icon-only button below the `sm` breakpoint, matching the icon-with-hidden-label pattern used elsewhere (e.g. the vault header's fork/health-check buttons).
- Codex topic page (`/codex/topic/:topicSlug`): rendered its own `MobileMenuButton`, fixed to the viewport's top-left corner, in addition to the one already provided by `PublicationList`'s own header further down the page — two menu buttons, with the fixed one visually overlapping the in-flow "back to codex" arrow at the same corner. Removed the redundant fixed button; a `PublicationList`-independent one now only appears in the empty "no matches" state, where `PublicationList` isn't rendered at all.

### Added
- Vaults can now be archived: an irreversible, owner-triggered action that makes a vault permanently read-only (no adding/removing papers, no metadata/tag/note edits, no collaborator changes) while leaving its visibility and everything already in it exactly as visible as before. Archived vaults show a badge in the sidebar, the vault header, and public vault pages, and can still be deleted outright by their owner.

## [1.11.8] - 2026-09-01

### Fixed
- `/public/:slug`'s sidebar still visibly reordered a second or two after load, even with the 1.11.7 fix. Real cause: its loading and not-found states rendered a bare `<Sidebar>` (no drag-reorder wrapper, so no saved order applied at all — vaults showed in raw alphabetical order), while the main content state rendered `<SidebarDndBoundary>` (which does apply the saved order). Once the vault's own fetch resolved, React swapped between these two different component types at that position in the tree, forcing a full remount at the exact moment the order visibly snapped from raw to correct. All three of this page's states now consistently use `SidebarDndBoundary`.

## [1.11.7] - 2026-09-01

### Fixed
- The sidebar's saved custom vault order (drag-to-reorder, for owned vaults, shared vaults, and favorites) would silently stop applying depending on which page you landed on. Root cause: `useVaultSidebarOrder`/`useVaultFavoritesOrder`/`useVaultSharedOrder` read the saved order from localStorage in a `useState` lazy initializer, which only runs once — but the signed-in user's id is frequently still `undefined` on that very first render (auth resolves asynchronously), so the saved order silently never loaded for the rest of that page visit whenever the timing landed that way. All three now re-read the saved order whenever the user id actually becomes available.

## [1.11.6] - 2026-09-01

### Fixed
- Renamed `Loader2` (its actual name in `lucide-react`) to `LoadingIcon` at every one of its 24 usage sites across 9 files, via import aliasing — didn't say what it was for at a glance. Also removed two dead `Loader2` imports found along the way (imported but never referenced).
- `/public/:slug` had the exact same sidebar bugs already fixed on 6 other pages in 1.11.3/1.11.4, just missed in that pass: its own duplicate vault-fetching code (migrated to `useVaults()`), and none of its three sidebar render states passed `onEditVault`, so the settings icon never rendered and rows came out shorter than everywhere else. Also fixed a dead link found in the same area — its "edit profile" action pointed at `/profile/edit`, which doesn't exist (the real route is `/profile-edit`).
- The Codex page's "loading_topics..." text now reads redundant next to the cycling-text spinner introduced in 1.11.5 ("fetching... loading_topics...") — dropped the spinner there, kept the more specific text.

## [1.11.5] - 2026-09-01

### Fixed
- Loading spinners could appear visually frozen mid-rotation while the page stayed fully responsive — a CSS `animate-spin` ring can stop getting composited under heavy paint/compositor load (this app uses `backdrop-blur` extensively across headers, sidebars, and buttons, which is one of the more compositor-expensive CSS properties there is) even though nothing on the main thread is actually blocked. Replaced `LoadingSpinner` with a cycling nerdy loading word (`fetching...`, `syncing...`, `indexing...`, etc.), driven by React state on the main thread rather than a CSS keyframe animation, so it can't visually stick the same way. Also removed the now-redundant spinner rings from `FullScreenLoader`/`Loader`'s terminal-style loading screens (they already show their own rotating status message) and switched the small icon-sized `SpinnerLoader` (used inline in buttons/status rows) from a spinning ring to bouncing dots, which read correctly even if briefly paused.

## [1.11.4] - 2026-09-01

### Fixed
- Dashboard's own initial data fetch had the identical blocking-wait problem fixed elsewhere in 1.11.2/1.11.3, in a third code path that hadn't been touched yet: `publication_tags` was awaited in the same batch as publications/vaults/vault_shares/vault_publications/relations/pdf_assets, so however long that single slowest, most failure-prone query took held up rendering everything else on the page. It's now fetched separately, non-blocking — the rest of the page renders as soon as the other six queries resolve.
- Vault rows in the sidebar rendered visibly shorter on SmartCollections, the smart collection detail page, and the Codex topic page than on every other page. Root cause: the per-vault settings/gear icon (taller than the row's other elements) only renders when an `onEditVault` handler is passed to the sidebar, and these three pages never wired one up — unlike Dashboard/TheCodex/VaultDetail/Users, which all do. All three now support editing a vault from the sidebar the same way.
- The sidebar's expanded/collapsed section state (my_vaults / shared_with_me / favorites) reset on every single page navigation — it was local component state with no persistence, and each page mounts a fresh sidebar instance. Now persisted to localStorage.
- The sidebar's "favorites" section had the exact same uncached-refetch-on-every-navigation problem `useVaults()`/`useProfile()` were built to fix, just never migrated: `useVaultFavorites()` was a plain `useState`/`useEffect` hook, refetching from empty state on every sidebar mount. Rewrote it the same way (react-query, external API unchanged) — its data now also stays cached across pages. It also had its own N+1 (2 queries per favorited vault); batched the same way as TheCodex's public vault listing.
- Smart collection cards showed a raw tag/vault UUID in their filter summary ("tags equals 90f79e1d-...") whenever `tags`/`vaults` hadn't finished loading yet (or the referenced one had since been deleted) — the fallback now never displays the id itself.
- The smart collections list page had no loading indicator at all for the collections-data fetch — the list area was simply blank until data arrived, with no spinner.

## [1.11.3] - 2026-09-01

### Fixed
- The sidebar's vault list and profile avatar visibly emptied and repopulated on every single page navigation, and pages felt slow to load. Root cause: 6 separate, independently-implemented fetches for "this user's owned+shared vaults" (Dashboard, The Codex, Users, VaultDetail, and `useAllPublications()` shared by 3 more pages) plus a `useProfile()` that refetched from empty state on every mount — nothing persisted across navigations. Introduced a shared, cached `useVaults()` hook (react-query, already installed and configured app-wide but never actually used anywhere) and rewrote `useProfile()` internally to use the same caching, migrating SmartCollections, SmartCollectionDetail, CodexTopic, Users, VaultDetail, and The Codex's sidebars onto them. Every vault create/rename/delete/fork now invalidates the shared cache so a change on one page shows up on another immediately, not after a stale refetch.
- The Codex's public-vault listing fired 5 separate queries *per public vault* (publication count, stats, favorites, forks, owner profile) — for N public vaults, 5N round trips. Batched into one query per data source across all vaults instead, grouping/counting client-side by vault id afterward — a constant 6 round trips regardless of vault count.
- Dashboard's own vault grid (a more delicate optimistic-update flow with temp IDs and rollback-on-error) was intentionally left on its own local state rather than migrated onto the shared cache, to avoid risking regressions in the app's most-used page — its mutations now also invalidate the shared cache so other pages stay in sync, even though Dashboard itself doesn't read from it.

## [1.11.2] - 2026-08-31

### Fixed
- `publication_tags` queries were timing out in production (Postgres error `57014`, "canceling statement due to statement timeout"), most likely from missing indexes on a table with no supporting index for either column it's looked up by. Added `idx_publication_tags_vault_publication_id` and `idx_publication_tags_tag_id`. **Requires running the new migration** (`supabase/migrations/20260831010000_publication_tags_perf_indexes.sql`).
- That timeout had a much bigger blast radius than just missing tags: `useAllPublications()` (used by smart collections and the Codex topic page's sidebar) fetched publications/vaults/vault_shares/vault_publications/publication_tags in one batch and discarded the *entire* batch — including vaults and publications that had already loaded fine — if any single one of those five queries failed. A slow tags query was silently wiping out sidebar vault lists and publication data on every affected page. Tags failing now degrades to an incomplete (rather than a discarded) result; only a failure in the other four still surfaces as an error, since those are needed for correct smart-collection matching.
- The Codex topic page's own discovery fetch had the identical failure mode one level up: a failed `publication_tags` lookup threw and took down the whole page ("could_not_load_this_topic") instead of just omitting tag-based match signals for that refresh.
- Smart collections, the smart collection detail page, and the Codex topic page never fetched or passed the signed-in user's profile to the sidebar, unlike every other authenticated page — the sidebar's avatar silently fell back to a placeholder instead of showing the real profile picture, and clicking it did nothing. All three now wire up `useProfile()` + the profile-edit dialog the same way Dashboard/The Codex/Users do.

## [1.11.1] - 2026-08-31

### Fixed
- `/collections` and `/collections/:id` had no auth gate at all — an anonymous visitor could browse to the smart collections UI shell. Both pages now redirect to `/` when signed out, matching every other authenticated page's pattern.
- The Codex topic page repeated its own topic name and item count above `PublicationList`'s own title/count header, reading as two stacked headers. Its own title/stat text is gone and the back link is now icon-only, matching the smart collection detail page's pattern — `PublicationList`'s header is the single place the name and count show.
- The Codex topic page never rendered the nav sidebar at all for signed-in users, unlike every other authenticated page (including its own parent, The Codex). Added it back. Also added the missing "the codex" icon next to the back button, and merged the back button, matching_vaults/related_topics/curators chips, and sort control into one row instead of two stacked ones.
- A publication added to a vault via "add to vault(s)" kept showing "not_in_any_vault" in its own edit dialog until a full page reload, since that action only refreshed vault access/metadata, never the separate map tracking which vaults each publication belongs to.
- The Codex page's topic/tag suggestion chips popped in with no loading state (and this isn't cached, so it happens on every visit). Added a small inline spinner while they load.
- Smart collections and their detail pages picked up the app's design system: gradient primary buttons, lowercase font-mono labels, and the shared vault color palette in the "new/edit collection" dialog, replacing generic purple accents.
- Smart collection cards showed raw tag/vault UUIDs (e.g. "tags equals 90f79e1d-...") instead of the tag/vault name.
- The smart collections list page had no description of what the feature is and no way to search collections by name; both are now present, matching the Codex/researchers-directory pattern.
- The smart collection detail page duplicated its title above `PublicationList`'s own header, leaving a large empty gap between the two; the page-level header is now a slim back/edit-rules bar only, matching how vault pages avoid this duplication.
- The smart collection detail page's content would intermittently vanish when switching away from and back to the browser tab. Root cause: `useAllPublications`/`useSmartCollections` re-fetched (with a brief `loading` flash to blank content) on every Supabase auth token refresh, which fires automatically when a backgrounded tab regains focus — not just on an actual sign-in/sign-out. Fixed by keying those effects off the user's id instead of the whole (frequently-recreated) user object, and added a loading spinner for genuine load transitions.
- Smart collection detail pages had no "discover related papers" action, unlike vault pages. Since a smart collection has no membership to add newly-found papers into, discovering now asks which of your vaults to add a match to, then reuses the same Semantic Scholar discovery flow vault pages already have.
- Clicking "new vault" from any page other than the dashboard navigated there without opening the create-vault dialog, requiring a second click once landed. It now opens immediately on arrival.
- Public vault pages never showed the vault's tagline (`description`) when an abstract was also set — the two fields were combined into one `abstract || description` block, so the tagline silently disappeared whenever an abstract existed. Both now render together (tagline above abstract) wherever a vault's text is shown, and the vault settings dialog's field is relabeled "tagline" to match.
- Public vault pages now show a subtle glow/border in the vault's own color, for a bit of per-vault visual identity.
- Fixed a `ReferenceError` crash on `/codex` (missing import introduced earlier in this same round).
- The sidebar's smart-collections highlight was a violet→purple (effectively monochrome) gradient, and the page's own icon was accent-green — neither matched the app's actual brand gradient (purple→pink) or each other. Both now use the same tokens as the rest of the app's branding.
- Brought smart collections' UI copy in line with this app's lowercase snake_case conventions (buttons, empty states, confirmations) — it had drifted to title-case/sentence-case English in a few places.
- Smart collections' sidebar entry and icon now use the logo's exact colors (`#A855F7` → `#EC4899`, read from the logo asset itself), moved to right after "all_papers" for easier access, and are styled as a flat tinted box like the sidebar's other nav icons (an earlier attempt used the literal glossy logo image, which stood out inconsistently next to the others).
- Codex vault cards now show a subtle border tinted with the vault's own color instead of a generic border.
- Dropped the "// tagline" / "// abstract" labels from vault description text — bold-vs-muted text hierarchy already conveys which is which.
- Smart collections list header's subtext no longer has a stray "//" prefix, matching how the researchers/all_papers pages format their subtitle line.
- The smart collections list page's H1 no longer carries an icon (icons belong on sidebar nav only) and is now prefixed with "// ", matching the all_papers/researchers pages.
- Both smart-collection pages' content wrapper was missing `min-w-0`, letting `PublicationList`'s table view stretch the whole page instead of scrolling horizontally inside its own container.
- The Codex topic page duplicated its title above `PublicationList`'s own header, used "//" as a mid-sentence stat separator instead of "•", used raw unstyled `<select>`/`<input>` elements for its facet/sort controls, and rendered paper titles in monospace inside "why these matched" (paper titles use the plain display font everywhere else). All fixed; facet/sort controls now match the app's actual `Select`/`Input` components.
- The Codex topic page's header, facet bar, and "matching_vaults"/"related_topics"/"curators" panel were stacked across many separately-bordered blocks, each wrapping onto its own line and wasting vertical space. The header now shares one row for the back-link, title, paper/vault counts, and sort control; the summary panel renders its groups as a single flex-wrap row instead of stacked sections.
- "Why these matched" is now a closed-by-default disclosure with a badge showing the match count, instead of always rendering every match's provenance in full — avoids dumping a wall of rows above the fold when a topic has many matches.
- Removed the Codex topic page's tag/author/venue/year filter inputs, which duplicated filtering `PublicationList`'s own toolbar already provides; kept the topic-specific sort modes (relevance/recent/popular/connected), which have no `PublicationList` equivalent.
- Fixed a "Rendered more hooks than during the previous render" crash on `/codex/topic/:topicSlug`, caused by a hook added after the component's early loading/error returns.

### Added
- Smart collections can now have an optional description, so a collection can carry its curatorial intent (e.g. "papers I still need to read for the visual storytelling survey") alongside its name and rules. Shown on list cards and the collection detail page. **Requires running the new migration** (`supabase/migrations/20260831000000_smart_collections_description.sql`).
- The smart collection dialog's rules are now a full inline form instead of a compact filter popover, with each rule showing a live, cumulative match count — how many papers match once that rule and every rule above it are applied together — so it's visible how each rule narrows the collection down.

## [1.11.0] - 2026-08-30

### Added
- Codex discovery mode: browse topics and tags directly at `/codex/topic/:topicSlug`, with transparent matching across tag names, keyword indices, notes, and citations. Each topic page shows related topics, topic curators, filterable results with facets and sort modes, and topic-chip suggestions on The Codex search bar.

## [1.10.2] - 2026-08-30

### Changed
- `AGENTS.md`: added two process items for coding agents working in this repo — always report stale/dead code, placeholders, and unrelated test failures encountered while working (without silently expanding scope to fix them), and always reference the GitHub issue(s) a PR relates to in its description, using closing keywords only when the PR fully resolves the issue.

## [1.10.1] - 2026-08-30

### Fixed
- The public vault page at `/public/:slug` never rendered a vault's description/abstract, even though the same fields are already shown on Codex browse cards and the abstract field's own hint says it's "shown on the codex when published." Visitors landing directly on a vault's page now see it, with a placeholder statement when neither field is set (#98).

## [1.10.0] - 2026-08-29

### Added
- Smart collections: save a filter rule set as a named, cross-vault view that stays current automatically as publications and metadata change, browsable from a new "Smart Collections" page linked in the sidebar (#92).

### Fixed
- `FilterBuilder`'s "Vault" filter field, which previously matched nothing (or everything, for "is empty") regardless of the vault selected.

## [1.9.3] - 2026-08-30

### Fixed
- Quoterm (toast) confirmations for page-level bulk actions — vault health check, vault fork, add-to-vaults, and other Dashboard/vault actions with no single relevant control to point at — were anchored to an invisible positioning marker at the top of the page. In `renderMode="inline"` that marker is a real DOM insertion point, so the toast pushed real layout into the page and caused it to jump/scroll on every health check, delete, or bulk update. These now pass an explicit `source: null` and render through Quoterm's no-anchor fallback instead, which is `position: fixed` and never touches document flow.
- That no-anchor fallback itself computed `top` by adding the page's scroll offset to a fixed-position element (a leftover from when it doubled as an absolutely-positioned marker), so it drifted downward out of view as the page was scrolled, and it hugged the top-right corner instead of being centered. It's now pinned `1rem` from the viewport top and horizontally centered, regardless of scroll position.
- Toasts anchored to a real control (a save button, a form, a dialog footer) kept the correct inline placement — this pass audited every anchored call site and left them as-is.
- About a third of all `toast(...)` calls app-wide (link/unlink actions, vault forking, keyboard-shortcut copy actions, and others) pass no `source` at all, so Quoterm anchored them to `document.activeElement`. That's a reasonable free anchor right after a click, but whenever nothing was actually focused — a background operation, a keyboard-only flow, focus lost after a dialog closed — `document.activeElement` is `document.body` itself, and Quoterm's inline mode inserted the toast as a DOM sibling of `<body>` inside `<html>`. RefHub's `toast()` wrapper now treats a `document.body` fallback as "no anchor" so it renders through the same centered hover treatment instead.
- Quoterm's default terminal theme (monospace font, hardcoded hex/hsl colors) didn't match the rest of the app and didn't adapt to the light/dark theme toggle for variant accent colors. Both anchored and no-anchor toasts now use RefHub's own font and `--popover`/`--border`/`--destructive`-etc. design tokens, so they read as a native part of the UI and switch instantly with the theme toggle.
- Vault health check's `apply_selected` button gave no feedback while applying changes beyond the standard disabled dimming — it kept showing the same label the whole time. It now shows `applying...`, matching the in-flight text swap the publication save button already uses.

## [1.9.2] - 2026-08-30

### Fixed
- The vault health check dialog's test suite (`VaultHealthCheckDialog.test.tsx`) was crashing on 7 of its 10 tests with `TypeError: Cannot read properties of undefined (reading 'filter')`. `runVaultHealthEnrichment` returns `{ results, skippedCount }`, but the tests' mocks were still resolving a bare `results` array — stale since an earlier release changed the function's return shape to also report a skipped-lookups count. The component's own behavior was correct throughout; only the test mocks needed updating to match the real function's contract.

## [1.9.1] - 2026-08-29

### Fixed
- The main content column picked up `position: relative` in the previous release (to anchor inline feedback toasts without reserving layout space). Since the sidebar is `position: fixed` and the content column's own box has always physically overlapped it under the `lg:pl-72` padding, making the column a positioned element caused it to stack above the sidebar and swallow every click meant for it — sidebar links and drag handles stopped responding on screens >= 1024px wide. The positioning anchor now lives on a small dedicated wrapper instead of the whole column.

## [1.9.0] - 2026-08-29

### Added
- Drag a paper card or table row from any list onto a vault in the sidebar to add it there, without opening a dialog. Only vaults you can edit accept the drop, and papers already in a vault are skipped automatically (#128).
- Drag-to-reorder for owned vaults, favorited vaults, and shared-with-me vaults in the sidebar, each with its own persisted order.
- Sidebar vault lists cap at 9 with a show-more toggle instead of growing unbounded.

### Fixed
- Owned-vault drag reordering silently did nothing on the Codex, researcher profile, and public vault pages — those pages never wrapped the sidebar in a DnD context.
- Shared-vault reordering was blocked for viewer-role vaults — dnd-kit's disabled-droppable flag removed them from collision detection entirely rather than just refusing paper drops.
- The drag preview stretched to the width of the dragged row instead of following the cursor, and lit up unrelated vaults while reordering.
- Consistency pass on primary (gradient) vs. destructive (red) button styling app-wide.
- Various mobile layout fixes: stray margins on vault pages, the publication toolbar wrapping when the export button appeared, and vault header controls wrapping onto their own line.

## [1.8.7] - 2026-08-21

### Added
- API key management: delete action now available on every key row (revoke: invalidates the key, keeping it in history; delete: revokes server-side and removes from the list). Revoke uses a distinct `ShieldOff` icon; delete uses `Trash2` — both are visually separate with a confirmation dialog (#176).
- Vault health check: DOI-check results are now cached in localStorage for 24 hours, so re-running health check skips papers checked recently and avoids burning Semantic Scholar quota. A `recheck_all` button bypasses the cache for a full refresh. Skipped-paper count is surfaced in the results panel (#178).

### Fixed
- Account settings feedback now anchors Quoterm messages to the relevant profile, password, email, API-key, or storage controls instead of falling back to the top of the viewport; saving the profile now emits one success message instead of two.

## [1.8.6] - 2026-08-21

### Fixed
- Vault settings: typing a collaborator email and pressing Enter submitted the vault settings form instead of adding the collaborator. Enter in the collaborator email field now triggers the add-collaborator action and no longer accidentally saves vault settings (#177).
- Delete vault and delete account dialogs now require typing the vault name (or "delete my account") before the delete button becomes enabled, and now call out that shared vault access/request state is removed with the deleted vault or account (#182, #183).
- Destructive account/vault confirmation dialogs now use clearer warning copy, cleaner typed-confirmation focus styling, and less decorative code-comment text.
- Export dialog field selector grids (BibTeX and CSV) are now always two columns instead of single-column on mobile, halving their height and eliminating the large empty gap between the format selector and the export options on narrow viewports (#179).
- Export dialog mobile panels now size to their content with bounded preview scrolling, avoiding dead empty scroll regions in BibTeX, CSV, and APA views.
- Account settings now refresh the displayed email after Supabase email-change verification flows and anchor password/email change feedback to the relevant settings action instead of the page fallback slot (#181, #180).

## [1.8.5] - 2026-08-02

### Fixed
- The background gradient on the /tos, /privacy, and /about pages was an edge-to-edge radial wash positioned relative to the initial viewport instead of the page, so it visually cut off partway down the page on scroll. It's now rendered as bounded, blurred blobs floating over the page's solid background color, which can't misalign or run out no matter how tall the page is.

### Changed
- The purple/green background blobs on /tos, /privacy, and /about now drift gently and continuously (CSS-only, no scroll-linked motion this time — that approach caused a hard-edged bar to appear near the top when scrolling). /about gets a faster, larger-amplitude drift for a livelier feel.

## [1.8.4] - 2026-08-01

### Fixed
- The public /about page kept showing "sign in" / "get_started" even when you were already signed in — it now shows "dashboard" / "go_to_dashboard" and links straight to the app instead of `/auth`.
- The /about page's hero eyebrow badge (a long unbroken snake_case string) had no natural word-break points and got silently clipped on narrow/mobile viewports; it now wraps.

## [1.8.3] - 2026-08-01

### Fixed
- CSV export preview: columns beyond what fit the dialog's width were silently clipped with no way to reach them, since the table was forced to exactly fit its container and `<ScrollArea>` only ships a vertical scrollbar by default. The preview table now sizes to its natural content width inside a horizontally-scrollable container.

## [1.8.2] - 2026-08-01

### Fixed
- Ctrl+A (select all), Ctrl+D (deselect all), and Ctrl+E (export) keyboard shortcuts were silently swallowed by the browser's own defaults (e.g. select-page-text) whenever the list wasn't already the active keyboard context — now app-wide like the app's other list shortcuts.

## [1.8.1] - 2026-08-01

### Changed
- CSV export: dropped the `refhub_id` column from the exportable field list.
- CSV export preview now renders as a table capped at 5 rows instead of dumping the full raw CSV text.

## [1.8.0] - 2026-07-31

### Added
- CSV export option alongside BibTeX and APA.
- Public /about landing page for signed-out visitors.
- Vault health check: scan for missing metadata and duplicates, with optional Semantic Scholar enrichment review.

## [1.7.1] - 2026-07-21

### Fixed
- Editing a publication inside a vault (e.g. toggling reading state or
  importance) could make its notes disappear from the screen until a page
  reload. Root cause: Postgres's logical replication omits unchanged
  large/TOASTed columns (like `notes`) from realtime update payloads unless
  the table's replica identity is `FULL`; the notes were never actually
  lost from the database, but the live view rebuilt itself from an
  incomplete payload. Fixed at both layers: `vault_publications` now has
  `REPLICA IDENTITY FULL` set, and the realtime update handler merges onto
  the existing record before applying a payload, so a field missing from
  one update can no longer clobber it locally either way.

## [1.7.0] - 2026-07-20

### Added
- Reading progress (`unread` / `skimmed` / `read`) and an orthogonal `important`
  star flag on every publication, with one-click quick controls in card and
  table views, filtering, and sorting. Both fields are independent per vault
  copy, like notes and tags — marking a paper read in one vault never affects
  another vault's copy of the same paper. (#94)

### Fixed
- Card-view sorting now supports ascending/descending for every field, not
  just the three previously-hardcoded presets.

## [1.6.2] - 2026-07-18

### Added
- ai_workflows tab in the help center: a full agent-workflows guide covering
  api key setup, cli install, per-harness skill install (claude code, codex,
  gemini cli, opencode, generic harnesses), and worked use cases — importing
  literature with notes and tags, vault administration, literature discovery,
  and grounded paper drafting — plus prompting tips and a `copy_guide` header
  action that copies the whole guide as markdown for agent contexts. (#161)
- Copy button on every fenced code block rendered through the markdown
  renderer; github.com links in the help-center tabs get a small GitHub icon.

### Fixed
- Fenced code blocks now get theme-aware syntax highlighting (token colors
  derive from the design-system palette; cli entry points like `refhub` and
  `claude` highlight as executable commands), no longer indent their first
  line, and long lines scroll inside the block instead of stretching the
  help dialog.

### Changed
- Resources tab: removed the empty `refhub-mcp` entry and renamed the
  `.netlify` listing to `refhub-api` (display only; url unchanged).

## [1.6.0] - 2026-07-18

### Added
- `find_duplicates` wizard in all_papers: configure a scoring heuristic
  (title/author/year/venue weights + threshold, DOI exact-match override),
  review scored candidate pairs, and resolve them git-style with
  field-by-field picks and per-vault annotation choices. (#143, #145)

### Changed
- Import-time duplicate warnings now use the same fuzzy scorer instead of
  exact DOI/title matching, so accent, punctuation, and LaTeX-markup
  variants of an existing paper are caught. (#143)
  
## [1.5.0] - 2026-07-17

### Added
- LaTeX math in Markdown notes: `$inline$` and `$$block$$` formulas now
  render via KaTeX everywhere notes are shown — editors, previews, and
  view dialogs. (#140)

## [1.4.5] - 2026-07-17

### Fixed
- Vault augmentation's "related" tab now requests a number of recommended
  papers proportional to how many papers were selected (5 per seed paper)
  instead of a fixed 20 regardless of batch size.
- Fixed the vault-augment dialog opening on its "topic" tab (with nothing
  to show) on the very first run of a session, even though the "related"
  tab already had results and its count was showing correctly. The active
  tab is initialized before the vault's papers finish loading, so it never
  got corrected once real seed papers arrived; the dialog now switches to
  the "related" tab as soon as it has seed papers to work with.

## [1.4.4] - 2026-07-17

### Added
- The Help Center gained a Resources tab listing RefHub's GitHub
  repositories with descriptions and links, and a placeholder AI Workflow
  Guides tab for upcoming content.
- The Help Center's guide tab now has a "restart_tour" action that replays
  the onboarding walkthrough from step 1, clearing the dismissal flag so it
  reopens immediately.

### Fixed
- Ctrl+S in the fullscreen notes editor no longer leaves a stale dirty flag
  that triggers a spurious "unsaved changes" prompt on exit. 1.4.3 only
  covered the save button; the global Ctrl+S shortcut used a separate code
  path that this release brings in line.
- The onboarding tour now always restarts at step 1 when reopened, instead
  of resuming wherever it was left off.
- Onboarding footer buttons (back/next/open app, skip, open guide) are now
  evenly sized and consistently positioned on both mobile and desktop.

## [1.4.3] - 2026-07-16

### Added
- A consolidated "What's New" entry covering the OpenAlex-backed discovery
  fallback, batched related-paper requests, and the coordinated global
  Semantic Scholar rate limit.

### Fixed
- A race condition in the vault-augment discovery dialog where a
  superseded fetch (related/references/citations/topic) could overwrite a
  newer one's results if two invocations overlapped.
- The account settings storage tab and toast notifications (quoterm) now
  respect light/dark theme instead of always rendering dark.
- Saving notes in the fullscreen editor via the save button no longer left
  a stale dirty flag that triggered a spurious "unsaved changes" prompt on
  exit (Ctrl+S was fixed separately in 1.4.4).
- The onboarding dialog's last-step button row now wraps instead of
  overflowing on narrow viewports.

## [1.4.2] - 2026-07-09

### Changed
- The vault "discovery" related-papers tab now fetches recommendations for
  the whole set of resolved seed papers in one batched request (chunked at
  20 seeds per call) instead of one request per paper, via the backend's
  batched `/recommendations` endpoint.

### Fixed
- Semantic Scholar sync and discovery were hitting rate limits almost
  constantly. The root cause was on the backend (see `.netlify`'s
  changelog): its per-user rate limiter let every user race the one shared
  Semantic Scholar API key independently. No frontend change was needed for
  that fix, but this release depends on the corresponding `.netlify` v2.2.0
  deploy.
