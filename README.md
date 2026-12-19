<div align="center">
  <img src="public/og-image.png" alt="refhub.io" width="100%" />
</div>

# refhub.io

> // organize_papers • build_collections • map_citations

reference management for the command-line generation. organize papers into vaults, tag them hierarchically, map citation relationships, and share collections with collaborators. bibtex import/export, keyboard-first, dark by default.

[watch the demo](https://refhub.io/about) · [get the browser extension](https://github.com/refhub-io/refhub-extensions) · [use the cli](https://github.com/refhub-io/refhub-cli) · [changelog](CHANGELOG.md)

[![live](https://img.shields.io/badge/demo-live-green)](https://refhub.io)
[![typescript](https://img.shields.io/badge/TypeScript-5.x-blue)](https://www.typescriptlang.org/)
[![react](https://img.shields.io/badge/React-18.x-61DAFB)](https://reactjs.org/)
[![supabase](https://img.shields.io/badge/Supabase-Powered-3ECF8E)](https://supabase.com/)

---

## // stack

```
frontend:     react 18 + typescript + vite 7
ui:           tailwind css + shadcn/ui (radix primitives + cva)
backend:      supabase (postgresql + rls + auth + realtime)
state:        tanstack query v5 + context api
routing:      react router v7
forms:        react hook form + zod
graphs:       react-force-graph-2d
charts:       recharts
fonts:        plus jakarta sans • jetbrains mono
```

---

## // setup

**prerequisites:** node 24 (npm) · supabase account

```sh
git clone https://github.com/refhub-io/refhub.io.git
cd refhub.io
npm install
```

set up supabase:
1. create a project at [supabase.com](https://supabase.com)
2. run `supabase/schema.sql` in your supabase sql editor (or, for a local docker stack with demo data, see `test/README.md`)
3. copy your project url and anon key

configure env:

```sh
# .env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_anon_key
```

start dev server:

```sh
npm run dev
# → http://localhost:8080
```

---

## // build

```sh
npm run build       # production build → dist/
npm run typecheck   # tsc -b .
npm run lint        # eslint
npm test            # vitest
```

output in `dist/` — deploy to any static host. ci (`.github/workflows/ci.yml`) runs the same checks on every pull request, and deploys `main` to github pages once they pass.

---

## // structure

```
src/
├── components/
│   ├── ui/             # shadcn/ui primitives
│   ├── layout/         # shell components (sidebar, vault layout, theme toggle)
│   ├── publications/   # publication components
│   ├── tags/           # tag management
│   ├── vaults/         # vault management
│   ├── notifications/
│   └── profile/
├── contexts/           # react context providers (VaultContentContext, KeyboardContext)
├── hooks/              # custom hooks (useAuth, useInbox, ...)
├── integrations/       # supabase client and queries
├── lib/                # utilities (bibtex, export, ...)
├── pages/              # route-level page components
├── types/              # typescript type definitions
└── config/             # kbd.config.ts — keybinding source of truth
supabase/               # schema and migrations
public/                 # static assets
```

---

## // contributing

1. fork the repo
2. create a feature branch: `git checkout -b feature/your_feature`
3. commit: `git commit -m 'feat: description'`
4. push: `git push origin feature/your_feature`
5. open a pull request

see [CONTRIBUTING.md](CONTRIBUTING.md) for the checks a change needs.

---

## // license

open source under [gplv3](LICENSE.md).

built with [shadcn/ui](https://ui.shadcn.com/) · powered by [supabase](https://supabase.com/) · icons from [lucide](https://lucide.dev/)
