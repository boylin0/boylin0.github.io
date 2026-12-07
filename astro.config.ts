import react from '@astrojs/react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://boylin0.github.io',
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    build: {
      // The three.js chunk is about 570 kB and loads only after the home page is idle.
      chunkSizeWarningLimit: 600,
    },
  },
})
