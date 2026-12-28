# ai agent workflows

refhub is built to be operated by ai agents as well as humans. this guide unfolds from zero — creating an api key and setting up the environment — through worked use cases: importing literature with notes and tags, administrating vaults, running literature discovery, and drafting a paper section grounded in your vault.

## the stack

the pieces fit together like this:

- **refhub api** — the canonical surface. everything below adapts it; nothing invents behavior the api does not support.
- **api key** — created in profile/settings, scoped and optionally vault-restricted. this is how agents authenticate.
- **[refhub cli](https://github.com/refhub-io/refhub-cli)** (`@refhub/cli`) — the execution layer. agents run `refhub ...` commands instead of raw http calls: consistent auth, json output, and error handling.
- **[refhub-skill](https://github.com/refhub-io/refhub-skill)** — an agent skill that teaches claude code, codex, pi, opencode and other harnesses the refhub workflows and exact route contracts. once installed, `/refhub <what to do>` runs a refhub task and `/refhub paper <what to do>` runs the paper drafter (in codex: `$refhub …`).
- **[refhub-paper-drafter](https://github.com/refhub-io/refhub-paper-drafter)** — a skill on top of both for drafting hci/visualization research papers from a vault and local notes.
- **mcp server** (`https://refhub-api.netlify.app/mcp`) — refhub's tools for chat apps such as claude.ai and chatgpt, and any other mcp client. you approve each app on refhub and it gets its own key; see below.

the **resources** tab in this help center links every refhub repository.

## which one when

three ways to work with refhub through ai, from least to most setup:

- **bibbi**, inside refhub: ask about one vault, with your own model key. it reads your papers and pdfs, cites them, and suggests tags, stars, notes and links for you to approve. nothing to install. see **bibbi** in the guide tab.
- **a chat app** (claude.ai, chatgpt): ask about your library where you already chat. it searches and reads across your vaults and, if you allow it, adds, tags and arranges papers. nothing to install or copy; you approve it once on refhub (below).
- **a coding agent** (claude code, codex, pi, opencode): for bigger jobs and files on your computer: importing a bibtex file, uploading pdfs, scripted clean-ups, drafting a paper section from a vault with the paper drafter. it needs a key and a short setup (from **setup** on).

each works only with the access you give it. chat apps and agents each get their own key, so their requests are listed under **api_keys** and you can switch any of them off at once.

## chat apps: claude.ai and chatgpt

in claude.ai, refhub is in the connector directory: [refhub in claude](https://claude.ai/directory/connectors/refhub). in chatgpt and other apps that connect mcp servers, there is nothing to install and no key to copy either: add refhub as a custom connector with the address `https://refhub-api.netlify.app/mcp` (in claude.ai, choose oauth and **automatic registration (dcr)**). the app sends you to refhub to approve it, and you choose:

- **read only**, or **read and write** (add and edit papers, tags and links between papers, and export);
- **manage vaults**, to also create vaults, arrange sections and change sharing;
- every vault, or only the ones you tick.

the app gets its own api key with exactly that. it asks before changes, and refhub asks again before anything permanent. you'll find it under **api keys → connected_apps**, where **disconnect** stops it at once. step by step, with screenshots: [refhub in claude and chatgpt](/guides/chat-apps).

coding agents can connect the same way if they support mcp sign-in, but the setup below does more for them: the `/refhub` command, the paper drafter, and the cli, which can also read files on your computer (pdf uploads, bibtex imports) that a remote connector can't reach.

## setup

### 1. create an api key

open profile/settings from the sidebar user menu, then **api keys**. create a key with:

- a clear label per workflow, for example `claude_literature_agent`.
- only the scopes needed: `vaults:read` for retrieval, `vaults:write` for adding/updating papers, tags, and relations, `vaults:export` for export workflows, `vaults:admin` only for vault management.
- an optional expiration and optional vault restrictions.

copy the secret when it is created — refhub only shows the key prefix later. a lost secret should be revoked and replaced.

### 2. install the cli

requires node 22.12 or newer. on node 18 or 20, install the last 3.x instead: `npm install -g @refhub/cli@3`.

```bash
npm install -g @refhub/cli
refhub --help
```

output is json by default (pipe-friendly, e.g. into `jq`); add `--table` for human-readable tables. every command and subcommand answers `--help`.

### 3. give the key to the environment — not the chat

store the key in a local env file and let tools read `REFHUB_API_KEY` from the environment. never paste live keys into prompts, notes, or repositories.

```bash
mkdir -p ~/.config/refhub
cat > ~/.config/refhub/env <<'EOF'
export REFHUB_API_KEY='rhk_REPLACE_ME'
EOF
chmod 600 ~/.config/refhub/env
```

optional: wrap your agent launcher so the key loads automatically:

```bash
mkdir -p ~/.local/bin
cat > ~/.local/bin/claude-refhub <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
source "$HOME/.config/refhub/env"
exec claude "$@"
EOF
chmod +x ~/.local/bin/claude-refhub
```

start the agent with `claude-refhub` (the same pattern works for `codex` or any other cli agent) and the key never appears in chat history.

### 4. install the refhub skill

[refhub-skill](https://github.com/refhub-io/refhub-skill) teaches the agent the workflows and route contracts.

**claude code**

```bash
claude plugin marketplace add https://github.com/refhub-io/refhub-skill
claude plugin install refhub-skill@refhub-skill
```

available in the next session; invoked automatically when you ask claude to work with refhub vaults or papers, or run `/refhub <what to do>`. the explicit https url matters: github shorthand clones over ssh, which fails on machines without a github ssh key.

**codex** — add to `~/.agents/plugins/marketplace.json` (or the project-level `.agents/plugins/marketplace.json`):

```json
{
  "name": "refhub-skill",
  "source": { "source": "github", "repo": "refhub-io/refhub-skill" },
  "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" },
  "category": "Productivity"
}
```

then run `$refhub <what to do>` (codex plugins can't add slash commands; `$` mentions a skill).

**pi**

```bash
pi install git:github.com/refhub-io/refhub-skill
```

then `/refhub <what to do>`. add `-l` to install it for the current project only.

**opencode** — the skill, plus the `/refhub` command:

```bash
mkdir -p ~/.config/opencode/skills/refhub-skill ~/.config/opencode/commands
curl -o ~/.config/opencode/skills/refhub-skill/SKILL.md \
  https://raw.githubusercontent.com/refhub-io/refhub-skill/main/skills/refhub-skill/SKILL.md
curl -o ~/.config/opencode/commands/refhub.md \
  https://raw.githubusercontent.com/refhub-io/refhub-skill/main/opencode/commands/refhub.md
```

**other harnesses** — anything else (cursor, windsurf, copilot, gemini, …) gets the generic setup: copy the repo's `AGENTS.md` into your project root or your agent's rules/settings ui, or copy `skills/refhub-skill/` into its skills folder if it reads agent skills.

```bash
curl -O https://raw.githubusercontent.com/refhub-io/refhub-skill/main/AGENTS.md
```

using a harness you'd like supported properly? open a pull request on [refhub-skill](https://github.com/refhub-io/refhub-skill).

### 5. verify

```bash
refhub vaults list
```

exit codes: `0` success · `1` api error · `2` bad arguments · `3` auth error. a `3` means the key is missing or invalid — check the env file and that your launcher sources it.

## use case: add literature, notes, and tags

ask the agent:

> add these three dois to my visual-analytics vault, tag them evaluation > user-study, and note why each one matters for the related work section.

with the skill installed, the agent resolves the vault and runs commands like:

```bash
refhub vaults list                                  # find the vault id
refhub import doi --vault <id> --doi 10.1109/TVCG.2023.3327195
refhub tags create --vault <id> --name evaluation
refhub tags create --vault <id> --name user-study --parent <evaluationTagId>
refhub tags attach --vault <id> --item <itemId> --tags <tagId>
refhub items update --vault <id> <itemId> --notes "anchors the deep-dive comparison in related work"
```

bulk import works from bibtex or urls too: `refhub import bibtex --vault <id> --file refs.bib`.

afterwards, fill metadata gaps from semantic scholar:

```bash
refhub enrich --vault <id> --dry-run   # preview what would change
refhub enrich --vault <id>             # patch missing titles/authors/years/abstracts
```

**gotcha:** `items update --tags` fully replaces the item's tag list. use `tags attach` / `tags detach` to add or remove tags without clobbering the rest.

## use case: create and administrate vaults

> create a protected vault for the eurovis submission, invite my co-author as editor, and export the current bibliography.

```bash
refhub vaults create --name "eurovis-2027" --description "submission reading list" --visibility protected
refhub vaults shares add <vaultId> --email coauthor@university.edu --role editor
refhub export --vault <vaultId> --format bibtex > eurovis-2027.bib
refhub audit --vault <vaultId> --since 2026-07-01T00:00:00Z   # who changed what, when
```

when the collection is ready for the codex:

```bash
refhub vaults visibility <vaultId> --visibility public --slug eurovis-2027
```

destructive commands are guarded: `vaults delete` and `items delete` require `--confirm` and are hard deletes with no undo.

## use case: literature search and discovery

semantic scholar search and lookup run through refhub with just `vaults:read`; the final `discover add` step writes to the vault, so the key also needs `vaults:write`:

> find recent papers on progressive visual analytics, show me the ten most relevant, and add the ones i pick to my vault.

```bash
refhub discover search --query "progressive visual analytics" --limit 10
refhub discover recommendations --paper DOI:10.1109/TVCG.2019.2934283 --limit 10
refhub discover references --paper <paperId>     # what a paper cites
refhub discover cited-by --paper <paperId>       # who cites it
```

results are json; save the picks and upsert them into the vault:

```bash
refhub discover search --query "progressive visual analytics" | jq .data > picks.json
refhub discover add --vault <id> --file picks.json
```

open-access pdf links are mapped automatically where present. discovery requests may be queued or slowed — refhub stays within semantic scholar's rate limits, so this is normal. finish with `refhub enrich --vault <id>` to round out metadata.

## use case: write my section / paper

[refhub-paper-drafter](https://github.com/refhub-io/refhub-paper-drafter) drafts hci and visualization manuscripts from a refhub vault plus local notes. every claim traces to a source; nothing is invented.

**prerequisites:** the cli and refhub-skill installed and authenticated (setup above). minimum scopes: `vaults:read`, plus `vaults:export` if using `refhub export`.

**install:**

```bash
# claude code
claude plugin marketplace add https://github.com/refhub-io/refhub-paper-drafter
claude plugin install refhub-paper-drafter@refhub-paper-drafter

# pi
pi install git:github.com/refhub-io/refhub-paper-drafter
```

codex, opencode and other harnesses: see the [drafter's readme](https://github.com/refhub-io/refhub-paper-drafter#-install).

then invoke it, through refhub-skill's command or its own:

> /refhub paper draft the related work section for my eurovis paper from the eurovis-2027 vault and the notes in ./notes/.

(`/refhub-paper-drafter …` works too; in codex, `$refhub paper …`.)

the skill works in phases:

1. **collect** — reads local note files + queries the vault by tag hierarchy → builds a source map.
2. **scaffold** — interactive back-and-forth to lock framing, contributions, and argument structure before writing.
3. **draft** — prose from the source map only; ungrounded sentences are flagged `[NEEDS SOURCE: <claim>]`, never silently filled.
4. **quality** — strips ai giveaways, hollow intensifiers, filler transitions, and vague claims.
5. **review** — adversarial "reviewer 2" loop with severity-rated critiques (minor / major / fatal) and revision.
6. **output** — markdown or functional latex → session, local file, or overleaf via git bridge.

citations use each item's `bibtex_key`, and the exported `.bib` uses the same keys referenced by `\cite{}`. a manuscript is only marked submission-ready when the readiness gates pass: zero unresolved `[NEEDS SOURCE]` markers, no unresolved fatal reviewer findings, ethics/consent status, ai-use disclosure, reproducibility statement, and a figure/table inventory with alt text.

## prompting tips

- **name the vault.** "add this to my `eurovis-2027` vault" beats "add this paper" — the agent skips a discovery round-trip and cannot guess wrong.
- **ask for a preview before writes.** "show me what you'd import first" maps to `items preview`, `enrich --dry-run`, and reviewing `discover` results before `discover add`. cheap insurance against bulk mistakes.
- **spell out tag hierarchies.** "tag as `evaluation > user-study`, creating missing parents" gets the structure you meant; "tag appropriately" gets whatever the agent invents.
- **say why a paper matters.** notes written from "note that this anchors the related-work comparison" capture your framing; without it you get restated abstracts.
- **work in small batches.** import → review → tag → next batch. easier to audit, and mistakes stay small.
- **keep deletions in your hands.** ask the agent to print the exact `refhub ... delete --confirm` command for you to run instead of running it itself.
- **end with an audit.** "summarize what you changed" plus `refhub audit --vault <id> --since <ISO date>` gives a reviewable trail of the session.
- **no skill installed? paste this guide.** the copy_guide button above copies this whole page as markdown — drop it into any agent session as instant context.

## good practices

- one dedicated key per workflow, minimal scopes, vault restrictions where possible. revoke and rotate from profile/settings when a workflow is retired or a secret may have leaked.
- keep bibliographic fixes on the publication; tags, notes, and collection-specific context belong in the vault.
- pdf upload (`refhub pdf upload --vault <id> --item <id> --file paper.pdf`) requires google drive connected in profile/settings → storage first; files up to 26 mb.
- pipe json output for scripting: `refhub items search --vault <id> --q "attention" | jq '.data[].title'`.
- see the **resources** tab for every refhub repository, and the **guide** tab's faq for api key and google drive setup details.
