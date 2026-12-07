# BOYLIN0's Github Pages

Source of the personal site at https://boylin0.github.io.

FlappyDuck and LiveABC are no longer maintained. The site serves their prebuilt static files from `public/flappybird/` and `public/liveabc/`, and their source is archived in [`legacy/`](legacy/README.md).

## Tech stack

| Area            | Used                                                                         |
| :-------------- | :--------------------------------------------------------------------------- |
| Framework       | Astro static output, with React 19 and TypeScript for interactive components |
| Pages           | `src/pages/`, each file builds into one HTML page                            |
| Styling         | Tailwind CSS, shadcn/ui                                                      |
| 3D              | three.js                                                                     |
| Lint and format | Biome                                                                        |

Every page is rendered to complete HTML at build time. A React component that needs interaction gets `client:load`, `client:idle`, or `client:visible` in its `.astro` page, and only those components load JavaScript in the browser. Components without a directive output HTML only.

## Project structure

| Path                   | Contents                                                                                           |
| :--------------------- | :------------------------------------------------------------------------------------------------- |
| `src/pages/`           | One `.astro` file per page; the file path is the URL                                               |
| `src/layouts/`         | The layout shared by every page                                                                    |
| `src/features/<page>/` | Sections and scenes used by one page only: `home`, `story`, `not-found`                            |
| `src/components/`      | UI shared by several pages; `layout/` holds the header, and shadcn/ui adds its components to `ui/` |
| `src/hooks/`           | React hooks, one per file                                                                          |
| `src/lib/`             | Framework-free helpers; `scene/` is the three.js stage that the hero and story scenes build on     |
| `src/scripts/`         | Client scripts that pages load without React                                                       |
| `src/styles/`          | `global.css` for Tailwind and shadcn/ui, `site.css` for the site's palette and motion              |
| `scripts/`             | Node scripts run by `pnpm` commands                                                                |
| `public/`              | Files served as they are                                                                           |
| `legacy/`              | Archived source of FlappyDuck and LiveABC                                                          |
| `design/`              | Design source files, not part of the build                                                         |

Code used by one page lives in that page's feature folder. Move it to `src/components/`, `src/hooks/`, or `src/lib/` once a second page needs it.

## How to develop locally

You need Node.js 24 and pnpm 11.

```sh
pnpm install
pnpm dev
```

## Commands

| Command               | Purpose                                            |
| :-------------------- | :------------------------------------------------- |
| `pnpm dev`            | Start the dev server                               |
| `pnpm build`          | Build to `dist/`                                   |
| `pnpm preview`        | Preview the build locally                          |
| `pnpm lint`           | Check lint and formatting                          |
| `pnpm lint:fix`       | Fix lint and formatting                            |
| `pnpm typecheck`      | Type check                                         |
| `pnpm stats`          | Generate the GitHub stats images for the home page |
| `pnpm flappy-preview` | Regenerate the animated FlappyBird card image      |

## How to measure performance

```sh
pnpm perf
```

The command builds the site, serves `dist/` locally, and runs Lighthouse CI three times per page on mobile and on desktop. It ends with a table of the median run of each page, followed by the paths of the HTML reports in `.lighthouse/`.

Pages, runs, and score thresholds are set in `lighthouserc.json`. A score below its threshold prints a warning and does not fail the command.

Scores depend on the machine running them. Compare runs on the same machine, and use PageSpeed Insights for the deployed site.

## How to deploy

After a push to `main`, GitHub Actions runs lint, type check, and build, then deploys to GitHub Pages. The repository's Pages source must be set to GitHub Actions.

## How to generate the GitHub stats images

`pnpm stats` generates the images for the GitHub Activity section into `public/github-stats/`. The deploy workflow runs it once a day, and the site hides any image that fails to generate.

| Image                                                          | Source                                |
| :------------------------------------------------------------- | :------------------------------------ |
| 3D contribution calendar, rainbow palette on a dark background | yoshi389111/github-profile-3d-contrib |
| Snake contribution graph                                       | Platane/snk, requires Docker          |
| Stats and top languages cards                                  | github-readme-stats                   |
| Profile overview, isometric calendar, three-year calendar      | lowlighter/metrics, requires Docker   |

Every image uses the home page's dark palette. The colors live in `THEME` in `scripts/generate-github-stats.ts`; update them together with the color tokens in `src/styles/site.css`.

A full run takes about 5 minutes.

The images need a classic personal access token with the `repo` and `read:user` scopes. Fine-grained tokens do not work.

- **Deployment**: store the token as the repository secret `STATS_TOKEN`. Without it, the workflow falls back to its built-in token, which counts public activity only and skips the lowlighter/metrics images.
- **Local development**: copy `.env.example` to `.env.local`, fill in `STATS_TOKEN`, then run:

  ```sh
  cp .env.example .env.local
  pnpm stats
  pnpm dev
  ```

## How to add a shadcn/ui component

```sh
pnpm dlx shadcn@latest add <component>
```

The component is generated in `src/components/ui/`.
