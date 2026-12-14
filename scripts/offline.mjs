import { writeFile } from 'node:fs/promises'
import { build } from 'vite'

// Run `node scripts/offline.mjs` to rebuild the double-clickable game.
const { output } = await build({
  build: { write: false, assetsInlineLimit: Infinity, modulePreload: false },
})
const html = output.find((file) => file.fileName === 'index.html')
const scripts = output.filter((file) => file.type === 'chunk')
const styles = output.filter((file) => file.fileName.endsWith('.css'))
if (!html || scripts.length !== 1 || styles.length !== 1 || output.length !== 3) {
  throw new Error('Expected one page, one script and one stylesheet with all assets embedded.')
}
const page = html.source
  .replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/, () =>
    `<script type="module">${scripts[0].code.replace(/<\/script/gi, '<\\/script')}</script>`)
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${styles[0].source}</style>`)
if (!page.includes('<style>') || !page.includes('<script type="module">')) {
  throw new Error('Could not embed the game assets.')
}
await writeFile('Lubianka.html', page)
