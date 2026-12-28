# refhub guide

refhub is a vault-based workspace for collecting papers, curating context, and sharing research collections.

questions about setup, sharing, markdown, api keys, github links and agent workflows are in the **faq** tab.

## vaults

a **vault** is a research collection. use vaults for a project, reading list, class, survey, lab theme, or public bibliography. a paper can appear in multiple vaults without losing the vault-specific notes, tags, and sharing context around it.

## adding and importing papers

use `add_paper` from `all_papers` or a vault to bring papers into refhub.

- **doi lookup** fetches publication details when a doi is available.
- **bibtex import** accepts pasted `.bib` text or uploaded bibtex files for bulk import.
- **url / manual entry** lets you add papers when structured metadata is incomplete.
- **existing papers** can be added into another vault without creating a duplicate library item.
- **pdfs** can be attached to papers. when google drive is connected, refhub can store saved pdfs in your managed drive folder.

## inbox

the **inbox** is a staging area for papers you want to capture now and file properly later, instead of committing every capture straight into a vault.

- capture by doi, bibtex, or manual entry — the same sources as `add_paper`, without picking a vault up front.
- each pending item gets a suggested vault and tags where refhub can infer them; you can change either before filing.
- refhub checks new captures against your existing library and flags likely duplicates so you don't file the same paper twice.
- triage each item: **accept** into a vault, **reject** to discard it, **merge** into the duplicate refhub found, or **postpone** to come back to it later.
- switch between card and list view; a full set of keyboard shortcuts drives the queue without touching the mouse (see the **keyboard** tab).
- the inbox stays in sync in real time — a capture from a script, an agent, or another tab shows up without a manual refresh.

## activity

**activity**, in the sidebar, lists your notifications: papers someone added to or removed from a vault you own or share, access requests and their answers, shares, forks, and favorites. the bell above a paper list shows the latest five.

- papers the same person adds to a vault within an hour are grouped into one notification until you read it. removals are grouped the same way.
- opening a paper change takes you to the vault; opening an access request takes you to the vault's settings, where you can approve or reject it.

## organizing papers

each paper has bibliographic metadata such as title, authors, year, venue, doi, url, abstract, and publication type. vaults add curation on top:

- **tags** organize papers inside a vault and can be hierarchical.
- **notes / comments** capture why a paper matters in this collection.
- **relationships** connect papers as references, citations, or related work — added manually, or from a suggestion (see **augmentation & analytics** below).
- **smart collections** are saved, named filter rules that pull matching papers live from across all of your vaults — a standing search rather than a fixed list, so newly added papers that match automatically show up. manage them from the **collections** page.

paper-level metadata should describe the publication itself. vault-specific metadata should describe how that paper is used in the current vault.

## augmentation & analytics

refhub can look outward (semantic scholar) and inward (your own vault data) to suggest connections and flag gaps, without changing anything until you approve it.

- **relationship suggestions** compare a paper's semantic scholar citation graph against your other papers and propose reference/citation links between ones you already have. run it on a single paper right after adding it, or scan an entire vault at once — a vault-wide scan is resumable, so it picks back up rather than restarting if it's interrupted. review each suggestion before it's added; nothing is linked automatically.
- **vault health check** scans a vault's papers for missing or incomplete metadata (title, authors, year, doi, abstract, and other fields), grouped by how much each gap matters, and rolls the result up into a vault health score. it can also run one-click enrichment (via semantic scholar) to fill in what it finds.
- see **semantic scholar tools** below for the per-paper enrich/discovery tools these features build on.

## semantic scholar tools

refhub uses semantic scholar where available to reduce manual metadata work and support discovery.

- **enrich / sync** checks a paper by doi and lets you review incoming metadata before applying it.
- **related papers, references, and citations** help expand a vault from a selected paper.
- **topic or empty-vault discovery** can seed a collection when you do not yet have papers.
- **queue and rate limits** are normal: discovery requests may be queued or slowed so refhub stays within upstream api limits.

## managing a vault

open vault settings from the vault gear or the `o` shortcut when a vault is active. settings cover:

- name, description, category, abstract, and color.
- visibility: private, protected, or public.
- public slug for shareable public vault urls.
- access requests and collaborator management when sharing is enabled.
- **curated sections** for public vaults: group papers into named, ordered sections and mark individual ones as featured with an optional note, instead of showing one flat list on the public page.
- **archive**: freezes a vault's content and settings so nothing about it can change again. archiving is irreversible — visibility and read access stay exactly as they were, and you can still delete an archived vault outright.

## sharing and access

vaults can stay private, be shared with collaborators, or become public entries in the codex.

- **protected vaults** require approved access.
- **public vaults** can be viewed through their public slug.
- **collaborators** can be invited or approved as viewers or editors.
- **viewers** can read. **editors** can help curate where permissions allow it.
- public viewers can request collaborator access when the vault allows it.

## export

use export from a vault, public vault, or selected papers to take data out of refhub. export supports bibliographic workflows such as bibtex and selected-field exports where available.

## the codex

the codex is refhub's public discovery surface. public vaults appear there so other researchers can browse, reuse, and request collaboration on curated collections.

- **topic pages** gather every public paper matching a tag, keyword, or topic across all public vaults, not just one — click a tag or search a topic to open one.
- each match shows **why it matched** (tag, keyword, note mention, or a citation link to another matching paper) and who curated it.
- a topic page also surfaces **related-via-citation** papers and **related topics** to keep browsing from, plus sort by relevance, recent, most forked/favorited, or most connected.
- from the codex you can **favorite** a vault to track it or **fork** it into your own account to build on.

## profile and settings

open profile/settings from the sidebar user menu.

- profile identity controls your display name, username, avatar, bio, and links.
- google drive connects storage for managed pdf assets.
- api keys let external tools access allowed refhub data.
- theme and account controls live alongside profile settings where applicable.

## api and external workflows

api keys are created from profile settings. give each key a clear label, choose scopes such as read/write/export, and optionally restrict access to selected vaults. copy the secret when it is created; only the prefix remains visible later.

refhub also supports browser-extension and integration workflows where enabled, so papers found elsewhere can be sent into your library or vaults without manual re-entry.
