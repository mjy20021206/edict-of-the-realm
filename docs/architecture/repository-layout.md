# Repository Layout and Publishing Boundary

## Publishing unit

`sgk-rpg/` is the complete, publishable application root. Create the future GitHub repository from this directory only; the parent `E:\ST_project` remains a private development workspace containing source references, ST guides, raw assets and SAN14 research.

This boundary prevents reference material, local database experiments, credentials and unrelated historical changes from entering a public repository.

## Directory ownership

```text
edict-of-the-realm/
├─ .github/       GitHub Actions for static Pages deployment
├─ docs/          architecture, product decisions and test evidence
├─ public/        browser assets copied unchanged during build
├─ scripts/       local development, test and verification commands
├─ server/        optional Node API; never deployed to GitHub Pages
├─ src/
│  ├─ app/        application composition and global navigation
│  ├─ content/    static scenarios, SAN14-derived data and prompt content
│  ├─ engine/     deterministic rules, LLM orchestration, memory and agent logic
│  ├─ lib/        shared framework-neutral helpers
│  ├─ storage/    IndexedDB persistence and commit contracts
│  └─ ui/         React screens, components, commands, hooks and view models
└─ design-references/ (future optional rename of the current `UI/` input folder)
```

Current `UI/` is already an English-named, non-runtime design-input directory. It is intentionally kept in place until its contents are separately reviewed; no runtime code imports it. Any future rename to `design-references/` is a documentation-only asset move and must be checked before publishing.

## Dependency direction

```text
app -> ui -> engine/content -> storage
server/api -> server/services
```

`engine` must not depend on React or IndexedDB. `ui` renders projections and dispatches commands; it does not become a second persistence owner. `server` owns provider credentials and never ships with the browser bundle.

## Static hosting boundary

GitHub Pages deploys `dist/` from `npm run build:pages`. It supports the playable browser shell, deterministic rules, IndexedDB saves, prompt/variable/worldbook editors and local memory fallback. The Node API endpoints for agent generation and remote embeddings are excluded, because Pages cannot execute Node or keep server credentials secret.

All public assets must be resolved with `assetUrl()` or Vite's `%BASE_URL%` HTML token. This keeps the same build functional at `/` locally and beneath `/<repository-name>/` on GitHub Pages.
