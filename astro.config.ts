import react from '@astrojs/react'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://boylin0.github.io',
  integrations: [
    react(),
    sitemap({
      // The archived tools are static files in public/, so Astro does not see them as pages.
      customPages: ['https://boylin0.github.io/flappybird/', 'https://boylin0.github.io/liveabc/'],
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    build: {
      // The three.js chunk is about 570 kB and loads only after the home page is idle.
      chunkSizeWarningLimit: 600,
    },
  },
})
