import { fileURLToPath } from 'node:url'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { build } from 'vite'
import { buildSnapshot } from './pages-data.mjs'

const root = new URL('../', import.meta.url)
const data = new URL('data/', root)
const out = new URL('dist-pages/', root)
const { catalog, history, covers } = buildSnapshot()
const json = JSON.stringify(catalog)
if (
  /\/api\/youdian\/|\/\.local\/|[?&](Policy|Signature|Key-Pair-Id)=|localhost:\d+|127\.0\.0\.1:/i.test(json)
)
  throw new Error('Private paths or signed media URLs found in the public snapshot')
await build({
  root: fileURLToPath(root),
  base: './',
  mode: 'pages',
  build: { outDir: fileURLToPath(out), emptyOutDir: true, copyPublicDir: false },
})
await mkdir(new URL('hero/', out), { recursive: true })
for (const path of ['duoplay.svg', 'hero/silk.webp', 'hero/botw.webp', 'hero/stardew.webp'])
  await copyFile(new URL('public/' + path, root), new URL(path, out))
await mkdir(new URL('boxart/', out), { recursive: true })
for (const { art } of covers.values()) await copyFile(new URL(art, data), new URL(art, out))
await writeFile(new URL('.nojekyll', out), '')
await writeFile(new URL('CNAME', out), 'duoplay.top\n')
await writeFile(new URL('catalog.json', out), json)
await writeFile(new URL('history.json', out), JSON.stringify(history))
console.log(
  'DuoPlay Pages',
  catalog.games.length,
  'games,',
  catalog.overview.variants,
  'adaptations,',
  covers.size,
  'covers,',
  history.entries.length,
  'history records',
)
