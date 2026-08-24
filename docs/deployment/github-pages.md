# GitHub Pages Deployment

## Live status

- Live URL: `https://mjy20021206.github.io/edict-of-the-realm/`
- Successful deployment: GitHub Actions run `32682177826` on `2026-08-24`, commit `bcc8321`.
- Published artifact: `github-pages`, 197 MB, SHA-256 `f123f25088b3e9a07e0d2a16e79f74c56dd0a76c903d00a3d2051021eabe96bd`.
- Browser acceptance: the root path rendered the game opening menu and reported no browser-console errors.

This proves the static client deployment only. The AI Gateway, provider keys and remote embedding/model services remain separate backend deployment work.

## What this deployment is

This is a static playable build of **Edict Of The Realm v1.0**. Players can open the GitHub Pages link and play the browser-side game without installing Node.

Available in the static build:

- opening flow, character selection and deterministic turn rules;
- local IndexedDB saves, settings, prompt, variable, worldbook and memory editors;
- local game media and UI sound;
- the existing browser-side model configuration where the player chooses to configure it locally.

Unavailable by design:

- `server/api` endpoints, including `/api/agent/*` and `/api/embeddings`;
- server-held API keys, remote embedding proxy and server model gateway;
- the strategy map and sandbox, which are visually marked as not open while the 3D grid implementation is rebuilt.

## Publish procedure for future releases

1. From `sgk-rpg/`, create a new Git repository named `edict-of-the-realm` and add the reviewed files.
2. Confirm `.env.local`, private reference assets and any unlicensed media remain ignored.
3. Push the `main` branch to GitHub.
4. In GitHub repository settings, set Pages source to **GitHub Actions**.
5. The committed workflow `.github/workflows/deploy-pages.yml` builds `dist/` and publishes it. Its deployment URL appears in the Actions run.

## Security and player data

Never add provider keys to the repository, GitHub Pages variables, browser source or a public issue. GitHub Pages serves JavaScript to every player, so any build-time secret is public.

Saves live in each player's browser IndexedDB. Clearing browser site data, using a different browser/device or private browsing starts with a separate local save set. A later cloud-save feature needs an explicit backend and account/privacy design.

## Pre-release checks

```bash
npm ci
npm run check
npm run build:pages
npm run pages:check
npm run release:preflight
npm run preview
```

`pages:check` verifies that `dist/index.html` only uses relative local references
for the Pages bundle and that every referenced favicon, JS, CSS and audio file
exists inside `dist/`. This catches the common “root path works locally but the
repository sub-path is blank” regression. It does not prove a remote Pages URL
or browser autoplay permission.

`npm run release:preflight` runs the public scan, media ledger check, Pages
build, Pages artifact check and verifies that a Git remote exists. It never
pushes. Use `npm run release:preflight:strict` when all media rights have been
confirmed; strict mode also requires every ledger entry to be `approved`.

Open the preview through a repository-like sub-path or inspect built asset URLs before publishing. Treat this document and the workflow as a deployment draft until the repository name, license status of media, and public/private release decision are reviewed.
