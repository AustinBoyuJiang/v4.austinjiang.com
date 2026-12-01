// Fills the built site with real HTML, so its text is there before (and without)
// JavaScript. Runs as the last step of `npm run build`, after Vite has built the
// browser bundle into dist/ and the renderer (src/entry-server.jsx) into dist-ssr/.
//
// Writes:
//   dist/index.html            the home page
//   dist/writing/<id>.html     each markdown post, served at /writing/<id>
//
// Each page carries the site data (public/data/*.json) inline, so React hydrates
// it straight away instead of fetching. The data and markdown are read at build
// time: a change to them shows up on the site with the next build, as before.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
// Plain modules the app shares with this script
import { parseMarkdown } from '../src/utils/markdown.js'
import { getCurrentTheme, getThemeVariables } from '../src/utils/theme.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const SERVER_DIR = path.join(ROOT, 'dist-ssr')
const PUBLIC = path.join(ROOT, 'public')
const SITE_URL = 'https://austinjiang.com'
const DATA_FILES = ['profile', 'projects', 'research', 'posts', 'anime', 'settings']
// Must match MARKDOWN_FILE in src/components/AboutSection.jsx
const ABOUT_MARKDOWN = '/posts/about/about.md'
const POST_PATH_PREFIX = '/writing/'

const { render } = await import(pathToFileURL(path.join(SERVER_DIR, 'entry-server.js')).href)

// Site paths like '/posts/about/about.md' live under public/
const readPublic = (sitePath) => fs.readFile(path.join(PUBLIC, sitePath), 'utf8')

const data = Object.fromEntries(
  await Promise.all(
    DATA_FILES.map(async name => [name, JSON.parse(await readPublic(`/data/${name}.json`))])
  )
)
const template = await fs.readFile(path.join(DIST, 'index.html'), 'utf8')

const escapeAttribute = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

// JSON inside a <script>, with '<' escaped so no string in it can close the tag
const scriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c')

// Replace exactly one match, inserting `replacement` literally (a string
// replacement would expand any "$&" or "$1" that happens to be in the page text)
const replaceOnce = (html, pattern, replacement) => {
  let found = 0
  const result = html.replace(pattern, (...match) => {
    found++
    return typeof replacement === 'function' ? replacement(...match) : replacement
  })
  if (found !== 1) throw new Error(`prerender: expected one ${pattern} in index.html, found ${found}`)
  return result
}

// The theme from settings.json, applied to <html> and <body> up front, as App does once it runs
const theme = getCurrentTheme(data.settings)
const themeStyle = Object.entries(getThemeVariables(theme?.colors))
  .map(([name, value]) => `${name}: ${value}`)
  .join('; ')
const themeClass = data.settings?.theme?.current ? `theme-${data.settings.theme.current}` : null

// Which <meta> tags in index.html carry a page's title, description and URL
const META_TAGS = {
  title: ['og:title', 'twitter:title'],
  description: ['description', 'og:description', 'twitter:description'],
  url: ['og:url', 'twitter:url'],
}

const setMeta = (html, values) => {
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${escapeAttribute(values.title)}</title>`)
  for (const [key, names] of Object.entries(META_TAGS)) {
    for (const name of names) {
      const pattern = new RegExp(`(<meta (?:name|property)="${name}" content=")[^"]*(")`)
      if (!pattern.test(html)) {
        console.warn(`prerender: index.html has no ${name} meta tag to set`)
        continue
      }
      html = replaceOnce(html, pattern, (_, start, end) => `${start}${escapeAttribute(values[key])}${end}`)
    }
  }
  return html
}

const buildPage = async ({ route, markdownFiles, meta }) => {
  const markdown = {}
  for (const file of markdownFiles) {
    markdown[file] = parseMarkdown(await readPublic(file), file)
  }
  const pageData = { ...data, path: route }
  let appHtml = await render(route, pageData, markdown)
  // React opens with preload hints for the first images; they go in <head>,
  // outside the tree React hydrates
  let hints = ''
  appHtml = appHtml.replace(/^(?:<link [^>]*>)+/, (links) => {
    hints = links
    return ''
  })

  let html = template
  if (hints) html = replaceOnce(html, /<\/head>/, `  ${hints}\n  </head>`)
  if (themeStyle) html = replaceOnce(html, /<html lang="en">/, `<html lang="en" style="${escapeAttribute(themeStyle)}">`)
  if (themeClass) html = replaceOnce(html, /<body>/, `<body class="${themeClass}">`)
  html = replaceOnce(
    html,
    /<div id="root"><\/div>/,
    `<div id="root">${appHtml}</div>\n    <script type="application/json" id="site-data">${scriptJson(pageData)}</script>`
  )
  if (meta) html = setMeta(html, meta)
  return html
}

const writePage = async (file, html) => {
  const target = path.join(DIST, file)
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, html)
  console.log(`prerender: ${path.relative(ROOT, target)} (${(Buffer.byteLength(html) / 1024).toFixed(1)} kB)`)
}

// Home page. Its About text is the one markdown file it shows.
await writePage('index.html', await buildPage({ route: '/', markdownFiles: [ABOUT_MARKDOWN] }))

// Markdown posts. External posts link off-site and have no page here.
const markdownPosts = data.posts.filter(post => (post.type === 'markdown' || !post.type) && post.markdownFile)
for (const post of markdownPosts) {
  // Ids become file names; anything unusual falls back to the home page's HTML,
  // which still opens the post once JavaScript runs
  if (!/^[\w-]+$/.test(post.id || '')) {
    console.warn(`prerender: skipping post with id ${JSON.stringify(post.id)}`)
    continue
  }
  const route = `${POST_PATH_PREFIX}${post.id}`
  const html = await buildPage({
    route,
    markdownFiles: [post.markdownFile],
    meta: {
      title: `${post.title} | Austin Jiang`,
      description: post.excerpt || '',
      url: `${SITE_URL}${route}`,
    },
  })
  await writePage(`${route.slice(1)}.html`, html)
}

await fs.rm(SERVER_DIR, { recursive: true, force: true })
