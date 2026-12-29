# faq

## getting started

### what is a vault, and how is it different from all_papers?

a **vault** is one collection: a project, a topic, a class or a reading group, with its own tags, notes, links and members. **all_papers** is your whole library, each paper once, whichever vaults it's in. a paper can be in several vaults and mean something different in each, because tags, notes and links belong to the vault.

### how do i move my library over from zotero, mendeley or another manager?

export the collection as a bibtex (`.bib`) file, make a vault for it, and use **add_paper → bibtex** to import the file. refhub reads every paper, flags the ones already in your library, and lets you choose what comes in. the **guides** tab has a step-by-step guide for zotero, mendeley, endnote, paperpile and jabref.

### where do i find step-by-step guides?

in the **guides** tab of this help center, or at [/guides](/guides). each guide walks through one task with screenshots: your first vault, sharing, discovery, bibbi, chat apps and agents, and moving from another reference manager.

### how do i get help or report a bug?

search this help center first (it covers the guide, the faq, the shortcuts and the ai workflows). to report a bug, press the bug button at the bottom right (on a phone, **report_bug** in the menu); it opens a github issue with your version filled in. for anything else, see the [support page](/support).

### what does the update_available button mean?

a newer version of refhub has been released since you opened the page. press **update_available · reload** (on a phone, **update**) to load it. nothing reloads on its own, so you won't lose anything you're typing.

## papers

### how do i add a paper?

press **add_paper** in a vault or in **all_papers**, then paste a **doi**, search by title, paste or upload **bibtex**, or enter it by hand. you can also add a paper you already have to another vault without making a copy, or capture it into the **inbox** to file later. the browser extension, the cli and ai agents can add papers too.

### what happens when i add a paper i already have?

refhub checks every new paper against your library. an import flags likely duplicates (an orange **dupe** label) and you choose what comes in; in the inbox, a duplicate can be **merged** into the paper it matches. to find duplicates already in a vault, use **find_duplicates**.

### how do tags work?

tags are managed where the papers live.

- in `all_papers`, tags are personal tags on your library items.
- inside a vault, tags are the vault's own curation; they can differ from the same paper's tags in another vault.
- tags can be nested: create a parent tag, then child tags under it.
- wherever you pick or manage tags, search finds any part of a name and shows the tags above it. the arrow beside a parent opens or closes it; with more than 20 tags, parents start closed.
- in a paper's tags, type a new name and press enter to create it; pick a parent beside the create button to nest it.
- inside a vault, refhub suggests up to five of the vault's tags for a paper and says why: the tag is named in its title, abstract or keywords, or it's on similar or linked papers. nothing is added until you click it.
- **manage_tags** renames or deletes tags. deleting a tag removes the label from papers; it doesn't delete the papers.

tags and keywords are also how a paper shows up on **the codex**'s topic pages.

### what do reading state and the star do?

**reading state** (unread, skimmed, read) tracks how far you are with a paper; the **star** marks the papers that matter most. set both from the buttons on a paper's card. in a vault they belong to that vault, so its members see and share them; in **all_papers** they're your own. visitors to a public vault don't see them. filter on them, or build a smart collection such as "unread and starred".

### how do i attach a pdf?

in a paper's details, add a link to its pdf, or upload the file. uploads go to your google drive once it's connected (see **how do i connect google drive?**), into a folder refhub manages. bibbi can then read the pdf to answer questions.

### what markdown is supported in notes and help content?

notes use github-flavoured markdown:

- headings, paragraphs, links, images, lists, blockquotes and horizontal rules;
- task lists such as `- [ ] screen papers` and `- [x] export bibtex`;
- tables, footnotes (`paper note[^1]` with `[^1]: longer context` later), and math (`$e = mc^2$`, or `$$` blocks);
- inline code and fenced code blocks with syntax highlighting, for example <code>```json</code>;
- line breaks are kept as you type them.

raw html is sanitised before it's shown, so prefer markdown for notes that travel well.

## vaults and sharing

### how do i share a vault?

open the vault and press the gear by its name (or `o`) for **vault_settings**, then choose a visibility:

- **private** keeps it to you.
- **protected** shares it with the people you add, by name, username or email; others can ask for access.
- **public** lets anyone read it, without an account, at its public address, and lists it in the codex.

add members and answer access requests in the same place, as viewers or editors. step by step: the **sharing** guide in the guides tab.

### what's the difference between a viewer and an editor?

a **viewer** can read the vault: its papers, tags, links and notes. an **editor** can also add, edit and organise papers. the owner manages the vault's settings, members and sections. change a member's role or remove them at any time in **vault_settings**.

### what do visitors see in a public vault?

its papers, tags and links, its sections and featured papers with their curator notes, and its description. they don't see your notes or your reading state. they can cite the whole collection (**cite_collection**), favourite it, or fork their own copy, and they can ask to collaborate if you allow it.

### what's the difference between favoriting and forking a vault?

**favorite** keeps a public vault one click away, as it is, without copying anything. **fork** makes your own copy that you can edit, tag and add to; it shows where it came from, and you can later take in what changed in the original.

### how does syncing a fork work?

when the original vault changes after you forked it, your fork shows what's new: papers added or removed, and details that changed. you review the changes and take in the ones you want; nothing changes in your fork until you do.

### what does archiving a vault do?

it freezes the vault for good: its papers, settings and visibility can't change again, but it can still be read by whoever could read it before, and it can still be deleted. archiving can't be undone, so only archive a collection that's finished.

## discovery and the inbox

### how does the inbox decide what to suggest?

when refhub can work out a likely vault or tags for a captured paper, it fills them in on the card, by topic; you can change either before accepting. likely duplicates are flagged with the paper they match, and **merge** is offered only once a duplicate is found. nothing is filed or merged automatically.

### how do relationship suggestions get reviewed?

a suggestion scan, for one paper or a whole vault, never links anything by itself. it compares papers' citations (from semantic scholar) with the rest of the vault and proposes reference and citation links between papers you already have; each waits for you to approve or dismiss it. a vault-wide scan picks up where it left off if it's interrupted.

### how do i find related papers?

in a vault you own, use **expand vault**: refhub looks at up to 50 of its papers at once and lists their references, the papers citing them and similar papers, found through openalex. each card shows how related it is to your papers (shared topics and references) and how it was found; papers already in the vault are marked. add the ones you want, then expand again from them for a second round. an empty vault starts from a topic. step by step: the **discover papers** guide.

### what is a smart collection?

a saved filter across all your vaults, for example "unread papers on transformers since 2020" or "papers without a doi". it's worked out again each time you open it, so new papers that match appear on their own. a paper must match every rule. make one under **smart_collections**.

## bibbi

### what do i need to use bibbi?

a language model key of your own, from openai, mistral, deepseek or gemini, or any openai-compatible endpoint. add it in **account settings → api_keys → llm_provider_keys** and choose a model. you pay the provider directly for what you use; refhub doesn't. then press **ask bibbi** in a vault, or open **bibbi** in the sidebar.

### what does bibbi send to my model provider, and how long are chats kept?

your questions, and the paper details bibbi reads to answer them (such as titles, authors, abstracts, notes and tags, and sections of a pdf when it opens one), go to the provider you chose, under its terms. chats, their messages and bibbi's suggestions are deleted 7 days after the last message. your key is stored encrypted, and refhub only ever shows its last four characters.

### why does bibbi suggest changes instead of making them?

so nothing in your vault changes without you. when you ask bibbi to tag, star, add notes or link papers, it answers with cards saying what would change and where. **approve** makes the change as you, as if you'd done it by hand; **reject** drops it. in a shared vault, an approved change is seen by everyone in it.

### can bibbi read my pdfs?

yes, when a paper has one attached: your google drive copy or its pdf link. bibbi reads a pdf a section at a time and keeps the extracted text for 7 days, so the next question doesn't download it again. a question that reads pdfs sends more text to your provider, so it uses more of your key's tokens.

## apps, agents and integrations

### where do i get an api key?

open **account settings** from the menu under your name, then **api_keys**. create a key with:

- a clear label and an optional description;
- scopes such as `vaults:read`, `vaults:write`, `vaults:export` or `vaults:admin`;
- an optional expiry;
- optionally, only the vaults it may reach.

copy the secret when it's created: refhub shows only its prefix afterwards, so a lost secret should be revoked and replaced. each key's recent requests are listed with it.

### how do i connect claude.ai or chatgpt?

in claude.ai, add refhub from the connector directory: [refhub in claude](https://claude.ai/directory/connectors/refhub). in chatgpt and other apps, add a custom connector with the address `https://refhub-api.netlify.app/mcp`. the app sends you to refhub to approve it: choose read only, read and write, or manage vaults, and which vaults. it gets its own key, listed under **api_keys → connected_apps**, where **disconnect** stops it at once. step by step: the **refhub in claude and chatgpt** guide.

### how do i set up the browser extension?

install it from the [chrome web store](https://chromewebstore.google.com/detail/refhub/ggoophlbadcgkmcpnbnfjacknccpkmgc?authuser=0&hl=en) (chrome and edge) or [firefox add-ons](https://addons.mozilla.org/en-US/firefox/addon/refhub/). it sends the paper on the page you're reading into refhub, usually to your inbox. when it asks for access, give it an api key with the narrowest scopes and vaults that fit. the code is in the [refhub extensions repository](https://github.com/refhub-io/refhub-extensions).

### how do i connect google drive?

open **account settings**, then **storage**, and connect google drive. refhub asks only for the `drive.file` scope (the files it creates), keeps the google credentials on its server, and writes pdfs into a folder it manages. once the folder is ready, paper dialogs can upload pdfs there or link a drive pdf to a paper.

### how do i integrate agent or script workflows?

give each workflow its own api key, with only the scopes it needs and only the vaults it should touch, and keep the secret in the tool's environment, never in a prompt, a note or a repository. for coding agents (claude code, codex, pi, opencode), install the refhub skill and the cli (`npm i @refhub/cli`): the agent then runs `/refhub <what to do>`. the **ai_workflows** tab has the full setup and worked examples. revoke a key in **api_keys** when you're done with it.

### where can i find the refhub repositories?

in the **resources** tab of this help center: the web app, the api and mcp server, the cli, the agent skill, the paper drafter, the browser extensions and the qr generator, each with a link.

## privacy and your data

### who can see my notes and reading state?

in a vault, notes, reading states and stars belong to the vault, so its members (viewers and editors) see them. in **all_papers**, your own library, they're yours alone. visitors to a public vault see its papers, tags and links, but not its notes or reading states. the full details are in the [privacy policy](/privacy).

### how do i export my papers?

from any vault, a selection or one paper: **export** gives **bibtex** (for latex and overleaf, with the fields you choose), **apa 7** references to paste, or **csv** for a spreadsheet. export each vault to keep a full copy of your library. step by step: the **export and cite** guide.

### how do i delete my account?

open the profile dialog from the menu under your name and press **delete_account**, then type `delete my account` to confirm. it permanently deletes your account, vaults, papers, profile and saved settings, and it can't be undone, so export anything you want to keep first.
