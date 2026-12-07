import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** The page to build, `flappybird` or `liveabc`, passed as `--mode`. */
export default defineConfig(({ mode }) => {
  if (mode !== 'flappybird' && mode !== 'liveabc') {
    throw new Error(`unknown page "${mode}": pass --mode flappybird or --mode liveabc`)
  }
  return {
    root: path.resolve(import.meta.dirname, mode),
    base: `/${mode}/`,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': path.resolve(import.meta.dirname, 'src') },
    },
    build: {
      outDir: path.resolve(import.meta.dirname, '../public', mode),
      emptyOutDir: true,
      // The javascript-obfuscator chunk of LiveABC is about 1.7 MB.
      chunkSizeWarningLimit: 1700,
    },
  }
})
