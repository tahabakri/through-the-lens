import { defineConfig } from 'vite'

// Relative base so the build works under the GitHub Pages project subpath
// (https://<user>.github.io/through-the-lens/).
export default defineConfig({
  base: './',
})
