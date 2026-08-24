# Edict Of The Realm

> v1.0 draft · A browser-based Three Kingdoms narrative strategy RPG.

**Release status:** private review candidate. The source-code license is present,
but public redistribution remains blocked until every bundled media asset has a
confirmed provenance and license. See [media provenance review](docs/deployment/media-provenance-review.md).

`Edict Of The Realm` combines a deterministic strategy layer with a player-directed narrative layer. It is built as an independent React application: saved state, formula settlement, prompt assembly, worldbook editing, memory retrieval and the strategist assistant each have explicit frontend boundaries rather than relying on a SillyTavern runtime.

## Current playable scope

- Start a scenario as a ruler, officer or custom character.
- Manage a local playthrough with deterministic money, grain, city, military and turn state.
- Use the narrative screen, prompt studio, variable studio, worldbook editor and memory studio.
- Save and restore playthroughs with IndexedDB.
- Access the strategist assistant through its floating in-game phone shell.
- Inspect SAN14-derived officer abilities and tactic descriptions.

The strategic map and sandbox are deliberately shown as **not open** in v1.0 while the 3D hex-grid implementation is rebuilt. The source prototype is retained but has no public player entry point.

## Technology

| Area | Choice |
| --- | --- |
| Web client | React 19, TypeScript, Vite, Tailwind CSS |
| Game domain | deterministic TypeScript rules, command/receipt flow, schema-driven state |
| Persistence | browser IndexedDB with revision-aware save contracts |
| Memory / RAG | committed summary pipeline plus Chroma vector index, scope filters and optional remote embeddings |
| Strategist | LangChain tools, LangGraph orchestration, structured proposal and explicit state commit |
| Optional API | Node.js compatibility proxy plus Python FastAPI AI Gateway |
| 3D research | Three.js, React Three Fiber, Drei, `@loyalj/hex-world` |

## Local development

Requires Node.js 22+ and npm 10+.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173/`. The development command starts Vite and the optional Node API at `127.0.0.1:8787`.

Copy `.env.example` to `.env.local` only when testing a remote embedding or strategist model provider. Do not commit `.env.local`, provider keys or player data.

## Quality checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run check
```

`npm run check` is the local merge gate: lint, frontend/server type checks, core tests and a production build. With server-side strategist variables configured, `npm run verify:agent:model` performs a separate real-provider acceptance check without writing player saves.

## Python AI Gateway

`services/ai-gateway` is a standalone FastAPI service used to demonstrate production-facing AI API practices: Pydantic contracts, async `httpx` provider calls, request IDs, input limits, retries, timeouts and normalized errors. It is a derived-data boundary and does not own or mutate game saves.

```powershell
cd services/ai-gateway
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
pytest
uvicorn app.main:app --host 127.0.0.1 --port 8790
```

See [AI Gateway notes](services/ai-gateway/README.md), [engineering checklist](docs/engineering/AI_ENGINEERING_CHECKLIST.md) and [learning note](docs/learning/01-ai-gateway.md). `npm run test:gateway` runs the Python tests after the first local setup.

The RAG index is intentionally derived data. Generate the current worldbook/SAN14 corpus with `npm run rag:export`, then run `npm run rag:bootstrap:offline` for an offline structural demo or use the configured Embedding provider for semantic-quality indexing. See the [RAG data contract](docs/engineering/RAG_DATA_CONTRACT.md).

The existing strategist uses LangGraph orchestration and LangChain/Zod tools, while all state-changing advice remains a player-confirmed proposal. Its current JSON planner is documented honestly as distinct from provider-native Function Calling in the [tool calling contract](docs/engineering/TOOL_CALLING_CONTRACT.md). Container boundaries and deployment limits are in the [AI Gateway deployment guide](docs/deployment/ai-gateway.md).

For the full local path, run Node on `8787` and FastAPI on `8790`, then set `AI_GATEWAY_URL=http://127.0.0.1:8790` in `.env.local`. The browser still calls same-origin `/api/*`; Node forwards only model and embedding requests to Python, which owns provider calls and derived Chroma storage. Without this variable, the existing Node provider path remains active.

## GitHub Pages draft

The project is prepared for a static GitHub Pages deployment:

```bash
npm run build:pages
npm run preview
```

The Pages workflow is in `.github/workflows/deploy-pages.yml`. It publishes only the static browser build, so it cannot run the Node API or keep remote provider keys. Browser-side play, local saves, deterministic rules and editor screens remain playable; agent model proxy and remote embedding endpoints require a separately deployed backend.

Before creating the public repository, review the exact procedure and release limits in [GitHub Pages draft](docs/deployment/github-pages.md).

Use `npm run public:check` before every public push. It scans tracked and unignored new files, rejects key-shaped values and sensitive filenames, then flags oversized release candidates for review; it complements but does not replace the [open-source release checklist](docs/deployment/open-source-release-checklist.md).

Run `npm run media:provenance:check` during normal development to verify that
the rights ledger still matches the media hashes. Run
`npm run media:provenance:strict` only for a release candidate; it must fail
until every bundled asset has an owner-confirmed redistribution decision.

## Source layout

The GitHub repository boundary is this directory, not the larger research workspace. See [repository layout](docs/architecture/repository-layout.md) for ownership, English folder naming and dependency direction. Existing system design records remain in [architecture](docs/architecture/).

## License boundary

Source code is released under the MIT License in [LICENSE](LICENSE). That file
does not clear bundled portraits, backgrounds, audio, video, or SAN14-derived
data for redistribution. Each asset must be confirmed in the [provenance
ledger](docs/deployment/media-provenance-review.json) before a public release.

## Release notes

**v1.0 (draft for review)**

- Project identity renamed to `Edict Of The Realm`.
- Static hosting path handling added for GitHub Pages.
- Map and sandbox locked until the 3D hex-grid rewrite is ready.
- Deployment workflow and public-release documentation added.

## Review items

- Choose the public GitHub repository name and visibility.
- Confirm license/provenance for every included art, audio and SAN14-derived data asset.
- Decide whether v1.0 is a public playtest or a private demonstration.
- Choose the later hosting target for Node API, remote embeddings and the strategist model gateway.
