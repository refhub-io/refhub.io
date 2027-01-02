# refhub guide

refhub is a workspace for research papers: collect them into vaults, read and organise them, share collections with collaborators or the public, and ask bibbi, refhub's research assistant, about them.

answers to common questions are in the **faq** tab; step-by-step walkthroughs with screenshots are in the **guides** tab.

## getting around

the sidebar holds everything: **inbox**, **bibbi**, **activity**, **the_library** (your papers, and those shared with you), **smart_collections**, **the_codex**, **researchers**, and your vaults under **my_vaults**. on a phone, the menu button opens it. on a wider screen, the button beside the logo (or `[`) folds it to icons, with each name on hover; the button at the top of the icons (or `]`) unfolds it. it stays the way you left it.

- **search**: `ctrl+k` (`⌘k` on a mac) jumps to the search box of the list you're in.
- **keyboard**: most of refhub works from the keyboard. press `?` for this help center; the **shortcuts** tab lists every key, and you can switch them off at the bottom.
- **vault by number**: `1`–`9` open your first nine vaults, in sidebar order (drag vaults to reorder them).
- **cards or a table**: `v` switches a list between cards and a table; the table's columns can be chosen and resized.
- **updates**: when a newer version of refhub is out, the version pill at the bottom right turns into **update_available · reload** (on a phone, a small **update** button). nothing reloads until you press it.

## vaults

a **vault** is a collection of papers for one project, topic, class or reading group. a paper can be in several vaults; each vault keeps its own tags, notes and links for it, so the same paper can mean different things in different collections.

- **the_library** shows every paper once, across vaults: **all**, only **mine**, or only those **shared** with you.
- create a vault with **new_vault** in the sidebar; give it a name, a colour, a description and, if it's public, a category and abstract.

## adding and importing papers

use **+ paper** in a vault or in **the_library**:

- **doi**: paste a doi and refhub fills in the details.
- **search by title**: the manual tab finds a paper by its title, or fills a manual entry from its doi.
- **bibtex**: paste `.bib` text or upload a file to bring in many papers at once (that's how you move over from zotero, mendeley, endnote, paperpile or jabref; see the **guides** tab).
- **existing papers**: add a paper you already have to another vault without making a copy.
- **pdfs**: attach a pdf link, or upload the file to your google drive when it's connected.

every import is checked against your library: likely duplicates are flagged before anything is added, and you choose what comes in. papers also arrive from the **browser extension**, the **cli** and ai agents, usually through the inbox.

## inbox

the **inbox** holds papers you capture now and file later.

- capture by doi, bibtex or manual entry, without choosing a vault first; the extension, the cli and agents send papers here too.
- each paper gets a suggested vault and tags, and likely duplicates are flagged with the paper they match.
- check a paper before filing it: its **doi** links to doi.org, and its abstract shows in two lines (**show abstract** for the rest). a paper with a doi but no abstract can **fetch abstract**; refhub looks it up and keeps it.
- triage each one: **accept** it into a vault, **reject** it, **merge** it into the duplicate, or **postpone** it to the end of the queue. on the keyboard: `j`/`k` to move, `a`, `x`, `m`, `s`, and `e` for the abstract.
- it updates live: a paper captured elsewhere appears without a refresh.

## reading and organising papers

each paper has its bibliographic details (title, authors, year, venue, doi, abstract, type). on top, in each vault:

- **reading state**: unread, skimmed or read, set from the buttons on a paper's card.
- **star**: mark the papers that matter most (the star on a card; filter on **important**).
- **tags**: organise papers inside a vault, nested as deeply as you like (`#methods/surveys`). tag suggestions offer up to five of the vault's own tags for a paper, each with its reason; search and collapse tags in the tag manager (**tags**).
- **notes**: write why a paper matters here, in markdown, math included.
- **links**: connect papers as references, citations or related work, by hand or from suggestions (see **discovery and enrichment**).
- **filter and sort**: `f` opens filters (title, authors, year, journal, tags, doi, notes, type, reading state, important), `s` sorting, `p` the fields shown.
- **duplicates**: the **duplicates** button looks for the same paper entered twice and merges them.

## smart collections

a **smart collection** is a saved filter across all your vaults, such as "unread papers on transformers since 2020" or "papers without a doi". it's worked out again each time you open it, so new papers that match show up on their own. a paper has to match every rule. manage them under **smart_collections**.

## bibbi, the research assistant

**bibbi** answers questions about a vault: it searches and reads your papers (abstracts, and pdfs where you've attached them) and replies with citations you can click. it's in preview.

- **your own model**: bibbi runs on a language model key of yours, from openai, mistral, deepseek, gemini, or any openai-compatible endpoint. add it in **account settings → api_keys → llm_provider_keys**; refhub checks it, stores it encrypted, and pays nothing on your behalf.
- **a chat is about one vault**: press **ask bibbi** in a vault, or open **bibbi** in the sidebar. type `@` to mention any paper you can read, from any vault.
- **see what it did**: **// tool calls** shows each search and each paper it read.
- **suggestions, not changes**: ask it to tag, star, add notes or link papers and it answers with cards; nothing changes until you **approve**, and then it's done as you. in a shared vault, approved changes are seen by everyone in it.
- **your chats**: rename or delete them; they're deleted 7 days after their last message. what you send goes to your model provider under your key and its terms.

## discovery and enrichment

refhub asks **semantic scholar** and **openalex** for what it doesn't know.

- **expand a vault** (your own vaults): one list of papers found from up to 50 of the vault's papers at once: their references, the papers citing them, and similar papers. each shows how related it is to your papers (one score: shared topics and references) and how it was found (`cites`, `cited by`, `similar`); papers already in the vault are marked, and papers that look like one of yours say so. add the ones you want, then **expand again from the papers you added** for a second round. one button and one key, **e**: with papers ticked it starts from them, otherwise from the whole vault. a **relatedness** slider hides what scores below a threshold.
- **start from a topic** when a vault is empty: its results are the first round.
- **link suggestions** compare papers' citations with the rest of the vault and propose links between papers you already have; a whole vault can be scanned, and the scan picks up where it left off. nothing is linked until you approve it.
- **enrich / sync** checks a paper's details against the source and shows what would change before you apply it.
- **health check** scores a vault's completeness (missing dois, abstracts, years and more) and can fill the gaps.
- **your own keys**: add your semantic scholar or openalex key in **account settings → api_keys** for higher limits. without them, discovery may queue to stay within the shared limits.

## vault analytics

**analytics** shows a vault at a glance: a **graph** of how its papers link, a **timeline** of when they were published, and a **treemap** of its tags.

## managing a vault

open **settings** from the gear by the vault's name, or press `o`:

- name, description, colour, category and abstract;
- visibility: **private**, **protected** or **public**, and the public address (its slug);
- members and access requests;
- **sections** (public vaults): group papers into ordered sections and feature the essential ones with a curator note;
- **archive**: freezes a vault for good (it can still be read, and deleted). archiving can't be undone.

## sharing and access

- **private**: only you.
- **protected**: the people you add, by name, username or email. others can ask for access.
- **public**: anyone, without an account, can read its papers, tags and links (not your notes or reading state), cite it, favourite it or fork it. it appears in the codex.
- **roles**: a **viewer** reads; an **editor** also adds, edits and organises papers. change a role or remove someone at any time.
- papers in a vault you can only view can be **copied** into one of your own vaults; a shared paper can be **detached** into your own copy.

## favorites, forks and sync

- **favorite** a public vault to keep it one click away.
- **fork** it to get your own copy to edit; it shows where it came from.
- **sync**: when the original changes, a fork shows what's new and lets you take in what you want.

## the codex and public vaults

**the codex** is where people browse public vaults: by category, by search, or by **topic**.

- a **topic page** gathers every public paper on a tag, keyword or topic, across all public vaults, says why each one matched and who curated it, and suggests related topics and papers linked by citation.
- a public vault's page shows its sections and featured papers; visitors can **cite_collection**, favourite or fork it.
- its link shows a preview image when shared, and the **qr** button gives a qr code to print or show.

## export and citing

export a whole vault, a selection or one paper as **bibtex** (for latex and overleaf, with a preview, the fields you choose and tags as keywords), **apa 7** references, or **csv**.

## notifications and activity

**activity** lists what happened around you: papers added to or removed from vaults you share, access requests and their answers, shares, forks and favourites. papers one person adds within an hour are grouped. the bell above a paper list shows the latest.

## profile and settings

open **account settings** from the menu under your name:

- **profile**: name, username, picture, bio and links (they show on your researcher page);
- **api_keys**: keys for scripts and agents, connected chat apps, your model keys for bibbi, and your semantic scholar and openalex keys;
- **google drive**: where uploaded pdfs are stored;
- theme and keyboard shortcuts; deleting your account is under **delete_account** in the profile dialog.

## chat apps and agents

refhub works with ai tools beyond bibbi:

- **claude.ai and chatgpt** connect to refhub's mcp server: you approve each app on refhub and choose what it may do and on which vaults.
- **coding agents** (claude code, codex, pi, opencode) use the refhub skill and cli with a key of their own.
- every key's requests are listed under **api_keys**, and any key can be switched off at once.

the **ai_workflows** tab has the setup and worked examples.
