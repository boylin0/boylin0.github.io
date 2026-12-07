# Archived FlappyDuck and LiveABC

This folder keeps the source code of the FlappyDuck and LiveABC pages for reference only. Both pages are no longer maintained, and their source is excluded from the site's build, lint, and type check.

The site serves prebuilt static files from `public/flappybird/` and `public/liveabc/`. Deployment copies both folders as they are, served at `/flappybird/` and `/liveabc/`.

## What is in this folder

| Path | Contents |
| :--- | :--- |
| `src/` | Source of both pages, with the components and styles they use |
| `flappybird/`, `liveabc/` | HTML entry and React entry point of each page |
| `liveabc/public/` | LiveABC tutorial video |
| `design/flappybird/` | Photoshop sources of the FlappyDuck images |
| `vite.config.ts` | Build configuration |

## Package versions used for the build

The static files were built with these versions:

| Package | Version |
| :--- | :--- |
| `react`, `react-dom` | 19.3.1 |
| `pixi.js` | 8.23.0 |
| `javascript-obfuscator` | 5.11.0 |
| `sonner` | 2.0.8 |
| `radix-ui` | 1.8.2 |
| `lucide-react` | 1.88.0 |
| `class-variance-authority` | 0.7.1 |
| `cn` | 0.5.2 |
| `tailwindcss`, `@tailwindcss/vite` | 4.3.5 |
| `tw-animate-css` | 1.4.0 |
| `shadcn` | 4.24.1 |
| `@fontsource-variable/geist` | 5.3.0 |
| `vite` | 8.4.1 |
| `@vitejs/plugin-react` | 6.3.1 |

## How to rebuild

**You normally do not need to rebuild.** Rebuild only if the static files are damaged.

1. Install the packages from the table above in the repository root. The site itself no longer depends on some of them.

   ```sh
   pnpm add -D pixi.js@8.23.0 javascript-obfuscator@5.11.0 sonner@2.0.8
   ```

2. Build each page. The output overwrites the matching folder under `public/`.

   ```sh
   pnpm exec vite build --config legacy/vite.config.ts --mode flappybird
   pnpm exec vite build --config legacy/vite.config.ts --mode liveabc
   ```

3. Remove the packages installed in step 1.

   ```sh
   pnpm remove pixi.js javascript-obfuscator sonner
   ```
