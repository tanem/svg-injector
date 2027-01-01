import { defineConfig } from 'vite'

export default defineConfig({
  // This example points at a deliberately missing SVG. Vite's default SPA
  // fallback would answer that with index.html and a 200.
  appType: 'mpa',
  // The built examples are served from a shared static server under
  // <example>/dist/, so asset URLs have to be relative to the page.
  base: './',
})
